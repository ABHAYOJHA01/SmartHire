from io import BytesIO
import os
from pathlib import Path
import tempfile
import pymupdf as fitz
from docx import Document
from fastapi.testclient import TestClient
import pytest

# Configure isolated test environment before importing app
TEMP_CHROMA_DIR = tempfile.mkdtemp(prefix="smarthire-chroma-test-")
os.environ["INTERNAL_API_KEY"] = "test-internal-key"
os.environ["CHROMA_PERSIST_DIR"] = TEMP_CHROMA_DIR
os.environ["CHROMA_COLLECTION_NAME"] = "resume_evidence_test"
os.environ["GROQ_API_KEY"] = ""

from app.core.config import get_settings  # noqa: E402
get_settings.cache_clear()

from app.main import create_app  # noqa: E402
from app.schemas.application import ExtractedCandidateProfile  # noqa: E402
from app.services.extractor import extract_candidate_profile  # noqa: E402
from app.services.vector_store import ResumeVectorStore  # noqa: E402
import app.services.vector_store as vector_store_module  # noqa: E402


def _build_pdf_bytes(pages: list[str]) -> bytes:
    doc = fitz.open()
    for text in pages:
        page = doc.new_page()
        page.insert_text((72, 72), text, fontsize=11)
    raw = doc.tobytes()
    doc.close()
    return raw


def _build_scanned_pdf_bytes() -> bytes:
    # 1x1 PNG raster embedded in PDF with zero selectable text
    pix = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, 20, 20), 0)
    pix.set_rect(pix.irect, (255, 255, 255))
    doc = fitz.open()
    page = doc.new_page()
    page.insert_image(fitz.Rect(50, 50, 250, 250), pixmap=pix)
    raw = doc.tobytes()
    doc.close()
    return raw


def _build_docx_bytes(paragraphs: list[str], table_rows: list[list[str]] | None = None) -> bytes:
    doc = Document()
    for para in paragraphs:
        doc.add_paragraph(para)
    if table_rows:
        table = doc.add_table(rows=len(table_rows), cols=len(table_rows[0]))
        for r_idx, row in enumerate(table_rows):
            for c_idx, val in enumerate(row):
                table.cell(r_idx, c_idx).text = val
    buf = BytesIO()
    doc.save(buf)
    return buf.getvalue()


@pytest.fixture(scope="module")
def client():
    vector_store_module._store_instance = ResumeVectorStore(
        persist_dir=TEMP_CHROMA_DIR,
        collection_name="resume_evidence_test",
    )
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client


HEADERS = {"X-AI-Service-Key": "test-internal-key"}


def test_internal_auth_and_ssrf_protection(client: TestClient):
    # Missing key -> 401
    unauth = client.post(
        "/api/v1/rag/query",
        json={"candidateId": "c1", "jobId": "j1", "query": "React"},
    )
    assert unauth.status_code == 401

    # Unrestricted filesystem path (file://) rejected
    bad_url = client.post(
        "/api/v1/applications/process",
        headers=HEADERS,
        json={
            "applicationId": "app-bad",
            "candidateId": "cand-bad",
            "jobId": "job-bad",
            "resumeReference": {
                "downloadUrl": "file:///etc/passwd",
                "originalName": "resume.pdf",
            },
        },
    )
    assert bad_url.status_code == 422  # Pydantic HttpUrl rejects file:// scheme


def test_pdf_parsing_error_cases(client: TestClient):
    # 1. Corrupt PDF
    corrupt_res = client.post(
        "/api/v1/applications/process-upload",
        headers=HEADERS,
        data={"applicationId": "app-corrupt", "candidateId": "c1", "jobId": "j1"},
        files={"resume": ("broken.pdf", b"not-a-pdf", "application/pdf")},
    )
    assert corrupt_res.status_code == 422
    assert corrupt_res.json()["detail"]["code"] == "CORRUPT_FILE"

    # 2. Empty DOCX
    empty_docx = _build_docx_bytes([])
    empty_res = client.post(
        "/api/v1/applications/process-upload",
        headers=HEADERS,
        data={"applicationId": "app-empty", "candidateId": "c1", "jobId": "j1"},
        files={
            "resume": (
                "empty.docx",
                empty_docx,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert empty_res.status_code == 422
    assert empty_res.json()["detail"]["code"] == "EMPTY_DOCUMENT"

    # 3. Unsupported format
    txt_res = client.post(
        "/api/v1/applications/process-upload",
        headers=HEADERS,
        data={"applicationId": "app-txt", "candidateId": "c1", "jobId": "j1"},
        files={"resume": ("resume.txt", b"hello world", "text/plain")},
    )
    assert txt_res.status_code == 400
    assert txt_res.json()["detail"]["code"] == "UNSUPPORTED_FORMAT"

    # 4. Scanned PDF -> explicit OCR_REQUIRED status
    scanned_pdf = _build_scanned_pdf_bytes()
    ocr_res = client.post(
        "/api/v1/applications/process-upload",
        headers=HEADERS,
        data={"applicationId": "app-ocr", "candidateId": "c1", "jobId": "j1"},
        files={"resume": ("scanned.pdf", scanned_pdf, "application/pdf")},
    )
    assert ocr_res.status_code == 422
    assert ocr_res.json()["detail"]["code"] == "OCR_REQUIRED"
    assert ocr_res.json()["detail"]["status"] == "ocr_required"


def test_pdf_and_docx_chunking_embeddings_and_candidate_isolation(client: TestClient):
    pdf_bytes = _build_pdf_bytes(
        [
            (
                "Summary\nSenior Backend & DevOps Engineer with 5 years of distributed systems work.\n\n"
                "Skills\nPython, FastAPI, Kubernetes, Terraform, PostgreSQL, Docker\n\n"
                "Experience\nPlatform Engineer at CloudScale (2022-2026)\n"
                "Built Kubernetes autoscaling pipelines and Terraform IaC modules."
            ),
            (
                "Projects\nKubeDeployer - Automated zero-downtime Kubernetes rollouts.\n\n"
                "Education\nB.Tech in Computer Science, IIT Delhi (2021)\n\n"
                "Certifications\nCKA - Certified Kubernetes Administrator"
            ),
        ]
    )

    docx_bytes = _build_docx_bytes(
        [
            "Summary",
            "Frontend Architect focused on accessible React design systems.",
            "Skills",
            "React, TypeScript, GraphQL, Tailwind CSS, Figma",
            "Experience",
            "Lead UI Engineer at PixelCraft (2021-2026): Built GraphQL + React analytics studio.",
            "Projects",
            "DesignKit - Component library used across 14 enterprise web apps.",
            "Education",
            "B.S. Software Engineering, State University (2020)",
        ],
        table_rows=[
            ["Certifications", "AWS Certified Cloud Practitioner"],
        ],
    )

    res_a = client.post(
        "/api/v1/applications/process-upload",
        headers=HEADERS,
        data={"applicationId": "app-a", "candidateId": "cand-a", "jobId": "job-1"},
        files={"resume": ("alice_platform.pdf", pdf_bytes, "application/pdf")},
    )
    assert res_a.status_code == 200
    body_a = res_a.json()
    assert body_a["status"] == "processed"
    assert body_a["fileType"] == "pdf"
    assert body_a["pageCount"] == 2
    assert body_a["chunkCount"] >= 2
    assert any(c["page_number"] == 2 for c in body_a["chunksPreview"])
    assert all(
        c["application_id"] == "app-a"
        and c["candidate_id"] == "cand-a"
        and c["job_id"] == "job-1"
        for c in body_a["chunksPreview"]
    )
    assert any(c["section"] in {"skills", "experience", "projects"} for c in body_a["chunksPreview"])

    res_b = client.post(
        "/api/v1/applications/process-upload",
        headers=HEADERS,
        data={"applicationId": "app-b", "candidateId": "cand-b", "jobId": "job-1"},
        files={
            "resume": (
                "bob_frontend.docx",
                docx_bytes,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert res_b.status_code == 200
    body_b = res_b.json()
    assert body_b["status"] == "processed"
    assert body_b["fileType"] == "docx"
    assert body_b["chunkCount"] >= 1

    # Query Candidate A for Kubernetes -> returns ONLY Candidate A chunks
    q_a = client.post(
        "/api/v1/rag/query",
        headers=HEADERS,
        json={
            "candidateId": "cand-a",
            "jobId": "job-1",
            "query": "Kubernetes Terraform infrastructure",
            "topK": 5,
        },
    )
    assert q_a.status_code == 200
    qa_data = q_a.json()
    assert qa_data["count"] >= 1
    assert all(r["metadata"]["candidate_id"] == "cand-a" for r in qa_data["results"])
    assert any("Kubernetes" in r["text"] for r in qa_data["results"])
    assert not any("Figma" in r["text"] for r in qa_data["results"])

    # Query Candidate B for Kubernetes -> MUST NOT retrieve Candidate A's resume!
    q_b = client.post(
        "/api/v1/rag/query",
        headers=HEADERS,
        json={
            "candidateId": "cand-b",
            "jobId": "job-1",
            "query": "Kubernetes Terraform",
            "topK": 5,
        },
    )
    assert q_b.status_code == 200
    qb_data = q_b.json()
    assert all(r["metadata"]["candidate_id"] == "cand-b" for r in qb_data["results"])
    assert not any("Kubernetes" in r["text"] for r in qb_data["results"])

    # Query Candidate B for AWS table certification -> retrieves Candidate B table text ONLY
    q_b_table = client.post(
        "/api/v1/rag/query",
        headers=HEADERS,
        json={
            "candidateId": "cand-b",
            "jobId": "job-1",
            "query": "AWS Certified Cloud Practitioner",
            "topK": 5,
        },
    )
    assert q_b_table.status_code == 200
    assert any("AWS Certified Cloud Practitioner" in r["text"] for r in q_b_table.json()["results"])

    # Job-specific isolation: Candidate A under a different jobId returns 0 results
    q_wrong_job = client.post(
        "/api/v1/rag/query",
        headers=HEADERS,
        json={
            "candidateId": "cand-a",
            "jobId": "job-999",
            "query": "Kubernetes",
            "topK": 5,
        },
    )
    assert q_wrong_job.status_code == 200
    assert q_wrong_job.json()["count"] == 0


def test_structured_extraction_with_mocked_langchain_chain_and_no_hallucination():
    class MockChain:
        def invoke(self, inputs):
            assert "FastAPI" in inputs["resume_text"]
            return ExtractedCandidateProfile(
                skills=["Python", "FastAPI", "Docker"],
                projects=[
                    {
                        "name": "SmartHire AI",
                        "description": "RAG pipeline for resume screening",
                        "technologies": ["FastAPI", "ChromaDB"],
                    }
                ],
                education=[
                    {
                        "institution": "IIT Delhi",
                        "degree": "B.Tech",
                        "field": "Computer Science",
                        "year": "2021",
                    }
                ],
                experience=[
                    {
                        "role": "Backend Engineer",
                        "company": "CloudScale",
                        "duration": "2022-2026",
                        "highlights": ["Built Python microservices"],
                    }
                ],
                certifications=["CKA"],
            )

    profile, status_str, warning = extract_candidate_profile(
        "Skills: Python, FastAPI, Docker",
        chain=MockChain(),
    )
    assert status_str == "completed"
    assert warning is None
    assert profile.skills == ["Python", "FastAPI", "Docker"]
    assert profile.certifications == ["CKA"]

    # Without GROQ_API_KEY configured, returns empty profile without inventing data
    empty_profile, skipped_status, skipped_warning = extract_candidate_profile(
        "Skills: Python, FastAPI"
    )
    assert skipped_status == "skipped_unconfigured"
    assert skipped_warning is not None
    assert empty_profile.skills == []
    assert empty_profile.projects == []
