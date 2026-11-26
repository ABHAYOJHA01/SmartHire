import json
from langchain_core.prompts import ChatPromptTemplate
from langchain_groq import ChatGroq
from app.core.config import get_settings
from app.schemas.evaluation import SkillEvaluationLLMOutput

EVALUATION_SYSTEM_PROMPT = """You are a rigorous technical recruiter AI evaluating a candidate resume against explicit job requirements.
Follow the scoring rubric strictly and evaluate EVERY required skill individually.

Rubric:
- "demonstrated" (score: {demonstrated_score}): Clear practical proof of using the skill in work experience, projects, or concrete deliverables in the retrieved evidence.
- "mentioned_only" (score: {mentioned_score}): Skill name appears in a skills list or summary without concrete project/experience proof in the resume.
- "not_found" (score: {not_found_score}): Skill is absent from the candidate resume and evidence.
- "uncertain" (score: null): Evidence is ambiguous, contradictory, or insufficient to determine cleanly (triggers manual review).

Strict Rules:
1. NEVER assume a skill is "demonstrated" simply because its name appears in a skills list.
2. You MUST include EVERY skill from required_skills once in `skill_evaluation`.
3. Every "demonstrated" or "mentioned_only" item MUST quote verbatim or closely grounded `evidence` from the candidate's resume chunks and MUST provide exact `source.page` (integer >= 1) and `source.section`.
4. For "not_found", set `evidence` to "No evidence found in resume.", `score` to {not_found_score}, and `source` to {{"page": null, "section": null}}.
5. For "uncertain", set `score` to null.
6. Do NOT invent an aggregate final score; return only per-skill evaluations."""


def build_skill_evaluation_chain(llm=None):
    settings = get_settings()
    if llm is None:
        if not settings.groq_api_key.strip():
            raise RuntimeError("GROQ_API_KEY is not configured for LLM candidate evaluation.")
        llm = ChatGroq(
            api_key=settings.groq_api_key.strip(),
            model=settings.groq_model,
            temperature=0,
        )

    prompt = ChatPromptTemplate.from_messages(
        [
            ("system", EVALUATION_SYSTEM_PROMPT),
            (
                "human",
                "Candidate ID: {candidate_id}\n"
                "Job Title: {job_title}\n"
                "Job Description: {job_description}\n"
                "Experience Requirement: {experience_requirement}\n"
                "Required Skills & Weights: {skill_weights_json}\n"
                "Extracted Candidate Profile: {extracted_profile_json}\n"
                "Retrieved Evidence by Skill (ChromaDB): {evidence_json}\n"
                "{retry_feedback}",
            ),
        ]
    )
    structured_llm = llm.with_structured_output(SkillEvaluationLLMOutput)
    return prompt | structured_llm


def format_evaluation_prompt_inputs(state: dict) -> dict:
    rubric = state.get("rubric") or {"demonstrated": 100, "mentioned_only": 40, "not_found": 0}
    validation_errors = state.get("validation_errors") or []
    retry_feedback = ""
    if validation_errors:
        retry_feedback = (
            "\nPREVIOUS OUTPUT FAILED VALIDATION. Fix all of these errors:\n- "
            + "\n- ".join(validation_errors)
        )

    exp_parts = []
    if state.get("min_years_experience") is not None:
        exp_parts.append(f"{state['min_years_experience']}+ years")
    if state.get("experience_level"):
        exp_parts.append(str(state["experience_level"]))

    return {
        "candidate_id": state["candidate_id"],
        "job_title": state.get("job_title", ""),
        "job_description": (state.get("job_description") or "")[:3000],
        "experience_requirement": ", ".join(exp_parts) or "Not specified",
        "skill_weights_json": json.dumps(state.get("skill_weights") or []),
        "extracted_profile_json": json.dumps(state.get("extracted_profile") or {}),
        "evidence_json": json.dumps(state.get("evidence_by_skill") or {}),
        "demonstrated_score": rubric.get("demonstrated", 100),
        "mentioned_score": rubric.get("mentioned_only", 40),
        "not_found_score": rubric.get("not_found", 0),
        "retry_feedback": retry_feedback,
    }
