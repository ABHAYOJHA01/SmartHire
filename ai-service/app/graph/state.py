from typing import Any, Dict, List, Optional, TypedDict


class EvaluationGraphState(TypedDict, total=False):
    # Inputs
    application_id: str
    candidate_id: str
    job_id: str
    job_title: str
    job_description: str
    min_years_experience: Optional[float]
    experience_level: Optional[str]
    required_skills: List[str]
    skill_weights: List[Dict[str, Any]]
    rubric: Dict[str, Optional[int]]
    resume_bytes: Optional[bytes]
    filename: str
    mime_type: Optional[str]
    max_retries: int

    # Processing & Extraction intermediates
    parsed_text: str
    page_count: int
    chunks: List[Dict[str, Any]]
    chunk_count: int
    extracted_profile: Dict[str, Any]
    evidence_by_skill: Dict[str, List[Dict[str, Any]]]

    # Evaluation & Validation loop state
    raw_llm_output: Any
    validated_skill_evaluation: List[Dict[str, Any]]
    retry_count: int
    validation_passed: bool
    validation_errors: List[str]

    # Scoring & Final outputs
    final_score: Optional[float]
    manual_review_required: bool
    manual_review_reason: Optional[str]
    evaluation_status: str
    error_code: Optional[str]
    error_message: Optional[str]
    node_trace: List[str]
    final_result: Dict[str, Any]
