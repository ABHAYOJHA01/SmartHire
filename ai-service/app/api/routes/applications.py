from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from app.core.config import get_settings
from app.core.security import verify_internal_api_key
from app.schemas.application import (
    ChunkMetadataPreview,
    ProcessApplicationRequest,
    ProcessApplicationResponse,
    RagEvidenceChunk,
    RagQueryRequest,
    RagQueryResponse,
)
from app.services.chunker import chunk_parsed_resume
from app.services.embeddings import embed_query, embed_texts
from app.services.extractor import extract_candidate_profile
from app.services.parser import ResumeParseError, parse_resume_bytes
from app.services.resume_fetcher import fetch_authorized_resume_bytes
from app.services.vector_store import get_vector_store

router = APIRouter(
    prefix="/api/v1",
    tags=["Resume Processing & RAG"],
    dependencies=[Depends(verify_internal_api_key)],
)


def _run_pipeline(
    *,
    application_id: str,
    candidate_id: str,
    job_id: str,
    filename: str,
    mime_type: str | None,
    content: bytes,
) -> ProcessApplicationResponse:
    settings = get_settings()

    try:
        parsed = parse_resume_bytes(content=content, filename=filename, mime_type=mime_type)
    except ResumeParseError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={
                "code": exc.code,
                "message": exc.message,
                "status": "ocr_required" if exc.code == "OCR_REQUIRED" else "failed",
            },
        ) from exc

    chunks = chunk_parsed_resume(
        parsed,
        application_id=application_id,
        candidate_id=candidate_id,
        job_id=job_id,
        chunk_size=settings.chunk_size,
        chunk_overlap=settings.chunk_overlap,
    )

    embeddings = embed_texts([c.text for c in chunks])
    vector_store = get_vector_store()
    stored_count = vector_store.upsert_resume_chunks(
        application_id=application_id,
        chunks=chunks,
        embeddings=embeddings,
    )

    extracted_profile, extraction_status, extraction_warning = extract_candidate_profile(
        parsed.full_text
    )

    return ProcessApplicationResponse(
        success=True,
        status="processed",
        applicationId=application_id,
        candidateId=candidate_id,
        jobId=job_id,
        fileType=parsed.file_type,
        pageCount=parsed.page_count,
        chunkCount=stored_count,
        collectionName=vector_store.collection_name,
        extractionStatus=extraction_status,
        extractionWarning=extraction_warning,
        extractedProfile=extracted_profile,
        chunksPreview=[ChunkMetadataPreview(**c.to_metadata()) for c in chunks[:10]],
    )


@router.post("/applications/process", response_model=ProcessApplicationResponse)
async def process_application(payload: ProcessApplicationRequest) -> ProcessApplicationResponse:
    """Fetch authorized resume reference, parse, chunk, embed, store in ChromaDB, and extract JSON."""
    content = await fetch_authorized_resume_bytes(payload.resumeReference)
    return _run_pipeline(
        application_id=payload.applicationId,
        candidate_id=payload.candidateId,
        job_id=payload.jobId,
        filename=payload.resumeReference.originalName,
        mime_type=payload.resumeReference.mimeType,
        content=content,
    )


@router.post("/applications/process-upload", response_model=ProcessApplicationResponse)
async def process_application_upload(
    applicationId: str = Form(...),
    candidateId: str = Form(...),
    jobId: str = Form(...),
    resume: UploadFile = File(...),
) -> ProcessApplicationResponse:
    """Secure multipart alternative for direct service testing (gated by X-AI-Service-Key)."""
    settings = get_settings()
    content = await resume.read()
    if len(content) > settings.max_resume_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail={"code": "FILE_TOO_LARGE", "message": "Uploaded resume exceeds max size."},
        )

    return _run_pipeline(
        application_id=applicationId,
        candidate_id=candidateId,
        job_id=jobId,
        filename=resume.filename or "resume.pdf",
        mime_type=resume.content_type,
        content=content,
    )


@router.post("/rag/query", response_model=RagQueryResponse)
async def query_candidate_evidence(payload: RagQueryRequest) -> RagQueryResponse:
    """Retrieve candidate-specific and job-specific resume evidence chunks from ChromaDB."""
    vector_store = get_vector_store()
    query_vec = embed_query(payload.query)
    raw_results = vector_store.query_evidence(
        candidate_id=payload.candidateId,
        job_id=payload.jobId,
        query_embedding=query_vec,
        application_id=payload.applicationId,
        top_k=payload.topK,
    )

    evidence = [
        RagEvidenceChunk(
            id=item["id"],
            text=item["text"],
            distance=item["distance"],
            metadata=ChunkMetadataPreview(**item["metadata"]),
        )
        for item in raw_results
    ]

    return RagQueryResponse(
        success=True,
        candidateId=payload.candidateId,
        jobId=payload.jobId,
        applicationId=payload.applicationId,
        query=payload.query,
        count=len(evidence),
        results=evidence,
    )
