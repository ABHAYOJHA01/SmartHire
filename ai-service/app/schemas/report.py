from typing import List, Optional
from pydantic import BaseModel, Field


class ReportSkillWeight(BaseModel):
    skill: str
    weight: float


class ReportJobInfo(BaseModel):
    jobId: str
    title: str
    slug: str = ""
    status: str = ""
    openingDate: Optional[str] = None
    closingDate: Optional[str] = None
    experienceSummary: str = ""
    requiredSkills: List[str] = Field(default_factory=list)
    skillWeights: List[ReportSkillWeight] = Field(default_factory=list)


class ReportSummaryInfo(BaseModel):
    totalApplications: int = 0
    evaluatedCount: int = 0
    pendingCount: int = 0
    manualReviewCount: int = 0
    failedCount: int = 0
    shortlistedCount: int = 0
    cutoffScore: Optional[float] = None
    hadTieAtCutoff: bool = False
    hrNotes: str = ""


class ReportSkillItem(BaseModel):
    skill: str
    weight: Optional[float] = None
    status: str = ""
    score: Optional[int] = None
    weightedContribution: Optional[float] = None
    evidence: str = ""
    reason: str = ""
    sourcePage: Optional[int] = None
    sourceSection: Optional[str] = None


class ReportCandidateRow(BaseModel):
    applicationId: str
    candidateId: str
    candidateName: str
    candidateEmail: str = ""
    overallScore: Optional[float] = None
    rank: Optional[int] = None
    evaluationStatus: str = "pending"
    applicationStatus: str = "submitted"
    hrDecision: str = "Not Shortlisted"
    submittedAt: Optional[str] = None
    skillEvaluation: List[ReportSkillItem] = Field(default_factory=list)


class ExcelReportRequest(BaseModel):
    job: ReportJobInfo
    summary: ReportSummaryInfo
    candidates: List[ReportCandidateRow] = Field(default_factory=list)
