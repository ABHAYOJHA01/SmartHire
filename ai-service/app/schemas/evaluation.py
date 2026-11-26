from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, HttpUrl
from app.schemas.application import ExtractedCandidateProfile, ResumeReference


class SkillStatus(str, Enum):
    DEMONSTRATED = "demonstrated"
    MENTIONED_ONLY = "mentioned_only"
    NOT_FOUND = "not_found"
    UNCERTAIN = "uncertain"


class EvaluationRubric(BaseModel):
    demonstrated: int = Field(default=100, ge=0, le=100)
    mentioned_only: int = Field(default=40, ge=0, le=100)
    not_found: int = Field(default=0, ge=0, le=100)
    uncertain: Optional[int] = Field(default=None)


class SkillWeightInput(BaseModel):
    skill: str = Field(..., min_length=1)
    weight: float = Field(..., gt=0, le=100)


class JobRequirementsInput(BaseModel):
    jobId: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    description: str = Field(default="")
    minYearsExperience: Optional[float] = None
    experienceLevel: Optional[str] = None
    skillWeights: List[SkillWeightInput] = Field(..., min_length=1)


class SourceReference(BaseModel):
    page: Optional[int] = None
    section: Optional[str] = None


class SkillEvaluationItem(BaseModel):
    skill: str
    status: SkillStatus
    evidence: str
    reason: str
    score: Optional[int] = None
    weightedContribution: Optional[float] = None
    source: SourceReference = Field(default_factory=SourceReference)


class SkillEvaluationLLMOutput(BaseModel):
    """Structured LLM output schema returned by Candidate Evaluation Node."""

    candidate_id: str
    skill_evaluation: List[SkillEvaluationItem]


class EvaluateCandidateRequest(BaseModel):
    applicationId: str = Field(..., min_length=1)
    candidateId: str = Field(..., min_length=1)
    job: JobRequirementsInput
    resumeReference: Optional[ResumeReference] = None
    rubric: Optional[EvaluationRubric] = None
    callbackUrl: Optional[HttpUrl] = None
    callbackToken: Optional[str] = None
    maxRetries: Optional[int] = Field(default=None, ge=0, le=5)


class BatchEvaluateRequest(BaseModel):
    job: JobRequirementsInput
    candidates: List[EvaluateCandidateRequest] = Field(..., min_length=1)
    maxConcurrency: Optional[int] = Field(default=None, ge=1, le=20)
    rubric: Optional[EvaluationRubric] = None


class FinalEvaluationResult(BaseModel):
    success: bool = True
    applicationId: str
    candidateId: str
    jobId: str
    evaluationStatus: str  # completed | manual_review | failed
    finalScore: Optional[float] = None
    manualReviewRequired: bool = False
    manualReviewReason: Optional[str] = None
    rubricUsed: EvaluationRubric
    skillEvaluation: List[SkillEvaluationItem] = Field(default_factory=list)
    extractedProfile: ExtractedCandidateProfile = Field(default_factory=ExtractedCandidateProfile)
    retryCount: int = 0
    validationErrors: List[str] = Field(default_factory=list)
    nodeTrace: List[str] = Field(default_factory=list)
    evaluatedAt: str
    error: Optional[str] = None


class BatchEvaluationResponse(BaseModel):
    success: bool = True
    jobId: str
    totalCandidates: int
    completedCount: int
    manualReviewCount: int
    failedCount: int
    results: List[FinalEvaluationResult]


class StartEvaluationResponse(BaseModel):
    success: bool = True
    evaluationRunId: str
    applicationId: str
    status: str = "queued"
    message: str


class EvaluationRunStatusResponse(BaseModel):
    success: bool = True
    evaluationRunId: str
    applicationId: str
    status: str
    result: Optional[FinalEvaluationResult] = None
    details: Optional[Dict[str, Any]] = None
