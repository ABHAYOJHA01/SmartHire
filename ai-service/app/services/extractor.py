import logging
from typing import Tuple
from langchain_core.prompts import ChatPromptTemplate
from langchain_groq import ChatGroq
from app.core.config import get_settings
from app.schemas.application import ExtractedCandidateProfile

logger = logging.getLogger("smarthire.ai.extractor")

EXTRACTION_SYSTEM_PROMPT = """You are a precise HR resume information extractor.
Extract ONLY facts that are explicitly written in the resume text below.
Rules:
1. Never invent, guess, extrapolate, or infer skills, projects, degrees, companies, dates, or certifications.
2. If a category has no explicit entries in the resume, return an empty list [].
3. Keep extracted text concise and faithful to the resume wording."""


def build_extraction_chain(llm=None):
    settings = get_settings()
    if llm is None:
        if not settings.groq_api_key.strip():
            raise RuntimeError("GROQ_API_KEY is not configured.")
        llm = ChatGroq(
            api_key=settings.groq_api_key.strip(),
            model=settings.groq_model,
            temperature=0,
        )

    prompt = ChatPromptTemplate.from_messages(
        [
            ("system", EXTRACTION_SYSTEM_PROMPT),
            ("human", "Resume text:\n\n{resume_text}"),
        ]
    )
    structured_llm = llm.with_structured_output(ExtractedCandidateProfile)
    return prompt | structured_llm


def extract_candidate_profile(
    resume_text: str,
    *,
    chain=None,
) -> Tuple[ExtractedCandidateProfile, str, str | None]:
    """
    Extract structured candidate profile via LangChain + Groq.
    Returns (profile, extraction_status, warning_message).
    """
    if not resume_text or not resume_text.strip():
        return ExtractedCandidateProfile(), "skipped", "Resume text is empty."

    settings = get_settings()
    if chain is None and not settings.groq_api_key.strip():
        return (
            ExtractedCandidateProfile(),
            "skipped_unconfigured",
            "GROQ_API_KEY is not configured; skipped LLM extraction without inventing data.",
        )

    try:
        active_chain = chain or build_extraction_chain()
        result = active_chain.invoke({"resume_text": resume_text[:18000]})
        if isinstance(result, ExtractedCandidateProfile):
            validated = result
        else:
            validated = ExtractedCandidateProfile.model_validate(result)
        return validated, "completed", None
    except Exception as exc:
        logger.warning("Structured extraction failed: %s", exc)
        return (
            ExtractedCandidateProfile(),
            "failed",
            f"LLM extraction failed: {exc}",
        )
