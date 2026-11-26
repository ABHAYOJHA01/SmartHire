from dataclasses import dataclass
from io import BytesIO
import os
from typing import List
import zipfile
import pymupdf as fitz
from docx import Document

PDF_MIME = "application/pdf"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


class ResumeParseError(Exception):
    """Structured error raised when a resume cannot be parsed."""

    def __init__(self, code: str, message: str, status_code: int = 422):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


@dataclass
class ParsedPage:
    page_number: int
    text: str


@dataclass
class ParsedResume:
    file_type: str
    page_count: int
    pages: List[ParsedPage]
    full_text: str


def _detect_file_type(filename: str, mime_type: str | None, content: bytes) -> str:
    ext = os.path.splitext(filename or "")[1].lower()
    if ext not in {".pdf", ".docx"}:
        raise ResumeParseError(
            "UNSUPPORTED_FORMAT",
            f"Unsupported resume format '{ext or 'unknown'}'. Only PDF and DOCX are supported.",
            status_code=400,
        )

    if mime_type and mime_type not in {PDF_MIME, DOCX_MIME, "application/octet-stream"}:
        raise ResumeParseError(
            "UNSUPPORTED_FORMAT",
            f"Unsupported MIME type '{mime_type}'. Only PDF and DOCX are supported.",
            status_code=400,
        )

    if ext == ".pdf":
        if not content.startswith(b"%PDF-"):
            raise ResumeParseError(
                "CORRUPT_FILE",
                "File has .pdf extension but invalid PDF header signature.",
                status_code=422,
            )
        return "pdf"

    if not content.startswith(b"PK\x03\x04"):
        raise ResumeParseError(
            "CORRUPT_FILE",
            "File has .docx extension but invalid DOCX/ZIP container signature.",
            status_code=422,
        )
    return "docx"


def _parse_pdf(content: bytes) -> ParsedResume:
    try:
        doc = fitz.open(stream=content, filetype="pdf")
    except Exception as exc:
        raise ResumeParseError(
            "CORRUPT_FILE",
            f"Unable to open PDF document: {exc}",
            status_code=422,
        ) from exc

    try:
        if doc.page_count == 0:
            raise ResumeParseError(
                "EMPTY_DOCUMENT",
                "The uploaded PDF contains zero pages.",
                status_code=422,
            )

        pages: List[ParsedPage] = []
        image_count = 0

        for idx, page in enumerate(doc, start=1):
            image_count += len(page.get_images(full=True))
            blocks = page.get_text("blocks") or []
            # Sort top-to-bottom, left-to-right for reading order
            blocks_sorted = sorted(blocks, key=lambda b: (round(b[1], 1), round(b[0], 1)))
            text_parts = [
                str(b[4]).strip()
                for b in blocks_sorted
                if len(b) >= 5 and str(b[4]).strip()
            ]
            page_text = "\n".join(text_parts).strip()
            if page_text:
                pages.append(ParsedPage(page_number=idx, text=page_text))

        full_text = "\n\n".join(p.text for p in pages).strip()
        non_ws_len = len("".join(full_text.split()))

        if non_ws_len < 30 and image_count > 0:
            raise ResumeParseError(
                "OCR_REQUIRED",
                "Scanned PDF detected: no extractable selectable text found. OCR is required and not enabled.",
                status_code=422,
            )

        if non_ws_len == 0:
            raise ResumeParseError(
                "EMPTY_DOCUMENT",
                "The uploaded PDF contains no extractable text.",
                status_code=422,
            )

        return ParsedResume(
            file_type="pdf",
            page_count=doc.page_count,
            pages=pages,
            full_text=full_text,
        )
    finally:
        doc.close()


def _parse_docx(content: bytes) -> ParsedResume:
    try:
        doc = Document(BytesIO(content))
    except (zipfile.BadZipFile, Exception) as exc:
        raise ResumeParseError(
            "CORRUPT_FILE",
            f"Unable to open DOCX document: {exc}",
            status_code=422,
        ) from exc

    lines: List[str] = []
    for para in doc.paragraphs:
        text = para.text.strip()
        if text:
            lines.append(text)

    for table in doc.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                lines.append(" | ".join(cells))

    full_text = "\n".join(lines).strip()
    if len("".join(full_text.split())) == 0:
        raise ResumeParseError(
            "EMPTY_DOCUMENT",
            "The uploaded DOCX document contains no text.",
            status_code=422,
        )

    return ParsedResume(
        file_type="docx",
        page_count=1,
        pages=[ParsedPage(page_number=1, text=full_text)],
        full_text=full_text,
    )


def parse_resume_bytes(content: bytes, filename: str, mime_type: str | None = None) -> ParsedResume:
    """Validate and extract text from PDF or DOCX bytes."""
    if not content:
        raise ResumeParseError("EMPTY_DOCUMENT", "Uploaded resume file is empty.", status_code=422)

    file_type = _detect_file_type(filename, mime_type, content)
    if file_type == "pdf":
        return _parse_pdf(content)
    return _parse_docx(content)
