from typing import List, Optional
from pydantic import BaseModel, Field, HttpUrl


class ResumeReference(BaseModel):
    """Authorized remote reference to fetch candidate resume bytes (no raw OS paths)."""

    downloadUrl: HttpUrl
    authToken: Optional[str] = None
    originalName: str = Field(..., min_length=1, max_length=255)
    mimeType: Optional[str] = None


class ProcessApplicationRequest(BaseModel):
    applicationId: str = Field(..., min_length=1)
    candidateId: str = Field(..., min_length=1)
    jobId: str = Field(..., min_length=1)
    resumeReference: ResumeReference


class ProjectItem(BaseModel):
    name: str = ""
    description: str = ""
    technologies: List[str] = Field(default_factory=list)


class EducationItem(BaseModel):
    institution: str = ""
    degree: str = ""
    field: str = ""
    year: str = ""


class ExperienceItem(BaseModel):
    role: str = ""
    company: str = ""
    duration: str = ""
    highlights: List[str] = Field(default_factory=list)


class ExtractedCandidateProfile(BaseModel):
    """Validated structured JSON extracted strictly from resume text."""

    skills: List[str] = Field(default_factory=list)
    projects: List[ProjectItem] = Field(default_factory=list)
    education: List[EducationItem] = Field(default_factory=list)
    experience: List[ExperienceItem] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)


class ChunkMetadataPreview(BaseModel):
    application_id: str
    candidate_id: str
    job_id: str
    page_number: int
    section: str
    chunk_index: int


class ProcessApplicationResponse(BaseModel):
    success: bool = True
    status: str = "processed"
    applicationId: str
    candidateId: str
    jobId: str
    fileType: str
    pageCount: int
    chunkCount: int
    collectionName: str
    extractionStatus: str
    extractionWarning: Optional[str] = None
    extractedProfile: ExtractedCandidateProfile
    chunksPreview: List[ChunkMetadataPreview] = Field(default_factory=list)


class RagQueryRequest(BaseModel):
    candidateId: str = Field(..., min_length=1)
    jobId: str = Field(..., min_length=1)
    applicationId: Optional[str] = None
    query: str = Field(..., min_length=2, max_length=1000)
    topK: int = Field(default=5, ge=1, le=20)


class RagEvidenceChunk(BaseModel):
    id: str
    text: str
    distance: Optional[float] = None
    metadata: ChunkMetadataPreview


class RagQueryResponse(BaseModel):
    success: bool = True
    candidateId: str
    jobId: str
    applicationId: Optional[str] = None
    query: str
    count: int
    results: List[RagEvidenceChunk]
