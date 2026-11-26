from dataclasses import dataclass
import re
from typing import List
from app.services.parser import ParsedResume

SECTION_PATTERNS = [
    ("summary", re.compile(r"^(professional\s+)?(summary|profile|objective|about(\s+me)?)\b", re.I)),
    (
        "experience",
        re.compile(r"^(work\s+|professional\s+)?(experience|employment(\s+history)?|career)\b", re.I),
    ),
    ("projects", re.compile(r"^(key\s+|selected\s+|personal\s+)?projects?\b", re.I)),
    ("skills", re.compile(r"^(technical\s+|core\s+)?(skills|competencies|technologies|tech\s+stack)\b", re.I)),
    ("education", re.compile(r"^(education|academic(\s+background)?|qualifications)\b", re.I)),
    ("certifications", re.compile(r"^(certifications?|licenses?|awards?)\b", re.I)),
]


@dataclass
class ResumeChunk:
    id: str
    text: str
    application_id: str
    candidate_id: str
    job_id: str
    page_number: int
    section: str
    chunk_index: int

    def to_metadata(self) -> dict:
        return {
            "application_id": self.application_id,
            "candidate_id": self.candidate_id,
            "job_id": self.job_id,
            "page_number": self.page_number,
            "section": self.section,
            "chunk_index": self.chunk_index,
        }


def _detect_section_heading(line: str) -> str | None:
    cleaned = line.strip().rstrip(":").strip()
    if not cleaned or len(cleaned) > 48 or len(cleaned.split()) > 5:
        return None
    for section_name, pattern in SECTION_PATTERNS:
        if pattern.match(cleaned):
            return section_name
    return None


def _split_section_blocks(page_text: str, initial_section: str) -> tuple[List[tuple[str, str]], str]:
    blocks: List[tuple[str, List[str]]] = []
    current_section = initial_section
    current_lines: List[str] = []

    for raw_line in page_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue

        detected = _detect_section_heading(line)
        if detected:
            if current_lines:
                blocks.append((current_section, current_lines))
                current_lines = []
            current_section = detected
            current_lines.append(line)
        else:
            current_lines.append(line)

    if current_lines:
        blocks.append((current_section, current_lines))

    return ([(sec, "\n".join(lines)) for sec, lines in blocks], current_section)


def _slice_with_overlap(text: str, chunk_size: int, overlap: int) -> List[str]:
    if len(text) <= chunk_size:
        return [text]

    slices: List[str] = []
    start = 0
    step_floor = max(1, chunk_size // 3)

    while start < len(text):
        end = min(len(text), start + chunk_size)
        if end < len(text):
            newline_break = text.rfind("\n", start + step_floor, end)
            space_break = text.rfind(" ", start + step_floor, end)
            if newline_break != -1:
                end = newline_break
            elif space_break != -1:
                end = space_break

        piece = text[start:end].strip()
        if piece:
            slices.append(piece)

        if end >= len(text):
            break
        start = max(start + 1, end - overlap)

    return slices


def chunk_parsed_resume(
    parsed_resume: ParsedResume,
    *,
    application_id: str,
    candidate_id: str,
    job_id: str,
    chunk_size: int = 700,
    chunk_overlap: int = 120,
) -> List[ResumeChunk]:
    """Split parsed resume into section-aware overlapping chunks with full metadata."""
    chunks: List[ResumeChunk] = []
    running_section = "general"
    chunk_index = 0

    for page in parsed_resume.pages:
        section_blocks, running_section = _split_section_blocks(page.text, running_section)
        for section, block_text in section_blocks:
            for piece in _slice_with_overlap(block_text, chunk_size, chunk_overlap):
                chunks.append(
                    ResumeChunk(
                        id=f"{application_id}_chunk_{chunk_index}",
                        text=piece,
                        application_id=application_id,
                        candidate_id=candidate_id,
                        job_id=job_id,
                        page_number=page.page_number,
                        section=section,
                        chunk_index=chunk_index,
                    )
                )
                chunk_index += 1

    return chunks
