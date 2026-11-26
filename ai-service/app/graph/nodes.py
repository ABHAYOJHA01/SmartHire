from datetime import datetime, timezone
import json
import re
from typing import Any, Dict, List
from langchain_core.runnables import RunnableConfig
from pydantic import ValidationError
from app.core.config import get_settings
from app.graph.evaluator import build_skill_evaluation_chain, format_evaluation_prompt_inputs
from app.graph.state import EvaluationGraphState
from app.schemas.evaluation import (
    EvaluationRubric,
    FinalEvaluationResult,
    SkillEvaluationItem,
    SkillEvaluationLLMOutput,
    SkillStatus,
)
from app.services.chunker import chunk_parsed_resume
from app.services.embeddings import embed_query, embed_texts
from app.services.extractor import extract_candidate_profile
from app.services.parser import ResumeParseError, parse_resume_bytes
from app.services.vector_store import get_vector_store


def _append_trace(state: EvaluationGraphState, node_name: str) -> List[str]:
    return [*(state.get("node_trace") or []), node_name]


def _normalize_text(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def _is_evidence_grounded(evidence: str, parsed_text: str, page_chunks: List[Dict[str, Any]]) -> bool:
    """Verify evidence text actually appears in the candidate's resume (anti-hallucination guard)."""
    norm_evidence = _normalize_text(evidence)
    if len(norm_evidence) < 4:
        return False

    norm_full = _normalize_text(parsed_text)
    if norm_evidence in norm_full:
        return True

    # Token overlap check against resume text (allows minor punctuation/whitespace normalization)
    ev_tokens = [tok for tok in norm_evidence.split() if len(tok) > 2]
    if not ev_tokens:
        return norm_evidence in norm_full

    full_token_set = set(norm_full.split())
    overlap_ratio = sum(1 for tok in ev_tokens if tok in full_token_set) / len(ev_tokens)
    if overlap_ratio >= 0.65:
        return True

    chunk_text_joined = _normalize_text(" ".join(c.get("text", "") for c in page_chunks))
    chunk_tokens = set(chunk_text_joined.split())
    chunk_overlap = sum(1 for tok in ev_tokens if tok in chunk_tokens) / len(ev_tokens)
    return chunk_overlap >= 0.65


def resume_processing_node(state: EvaluationGraphState, config: RunnableConfig) -> Dict[str, Any]:
    """Node 1: Parse resume, chunk with metadata, embed, and upsert into ChromaDB."""
    settings = get_settings()
    trace = _append_trace(state, "resume_processing")
    configurable = (config or {}).get("configurable") or {}
    vector_store = configurable.get("vector_store") or get_vector_store()

    resume_bytes = state.get("resume_bytes")
    application_id = state["application_id"]
    candidate_id = state["candidate_id"]
    job_id = state["job_id"]

    if resume_bytes is not None:
        try:
            parsed = parse_resume_bytes(
                content=resume_bytes,
                filename=state.get("filename") or "resume.pdf",
                mime_type=state.get("mime_type"),
            )
        except ResumeParseError as exc:
            is_ocr = exc.code == "OCR_REQUIRED"
            return {
                "node_trace": trace,
                "error_code": exc.code,
                "error_message": exc.message,
                "manual_review_required": is_ocr,
                "manual_review_reason": exc.message if is_ocr else None,
                "evaluation_status": "manual_review" if is_ocr else "failed",
            }

        chunks = chunk_parsed_resume(
            parsed,
            application_id=application_id,
            candidate_id=candidate_id,
            job_id=job_id,
            chunk_size=settings.chunk_size,
            chunk_overlap=settings.chunk_overlap,
        )
        embeddings = embed_texts([c.text for c in chunks])
        stored_count = vector_store.upsert_resume_chunks(
            application_id=application_id,
            chunks=chunks,
            embeddings=embeddings,
        )

        chunk_dicts = [{"id": c.id, "text": c.text, **c.to_metadata()} for c in chunks]
        return {
            "node_trace": trace,
            "parsed_text": parsed.full_text,
            "page_count": parsed.page_count,
            "chunks": chunk_dicts,
            "chunk_count": stored_count,
            "error_code": None,
            "error_message": None,
        }

    # Reuse already-indexed chunks from ChromaDB if resume_bytes wasn't re-transmitted
    existing = vector_store.collection.get(
        where={
            "$and": [
                {"application_id": application_id},
                {"candidate_id": candidate_id},
                {"job_id": job_id},
            ]
        },
        include=["documents", "metadatas"],
    )
    docs = existing.get("documents") or []
    metas = existing.get("metadatas") or []
    ids = existing.get("ids") or []

    if not docs:
        return {
            "node_trace": trace,
            "error_code": "MISSING_RESUME",
            "error_message": "Neither resume bytes nor indexed ChromaDB chunks were found.",
            "evaluation_status": "failed",
        }

    paired = sorted(
        zip(ids, docs, metas),
        key=lambda item: (int(item[2].get("page_number", 1)), int(item[2].get("chunk_index", 0))),
    )
    chunk_dicts = [{"id": doc_id, "text": doc_text, **meta} for doc_id, doc_text, meta in paired]
    max_page = max(int(m.get("page_number", 1)) for _, _, m in paired)
    full_text = "\n\n".join(doc_text for _, doc_text, _ in paired)

    return {
        "node_trace": trace,
        "parsed_text": full_text,
        "page_count": max_page,
        "chunks": chunk_dicts,
        "chunk_count": len(chunk_dicts),
        "error_code": None,
        "error_message": None,
    }


def resume_extraction_node(state: EvaluationGraphState, config: RunnableConfig) -> Dict[str, Any]:
    """Node 2: Extract structured profile & retrieve skill-specific RAG evidence from ChromaDB."""
    trace = _append_trace(state, "resume_extraction")
    configurable = (config or {}).get("configurable") or {}
    vector_store = configurable.get("vector_store") or get_vector_store()
    extraction_chain = configurable.get("extraction_chain")

    parsed_text = state.get("parsed_text") or ""
    profile, _status, _warn = extract_candidate_profile(parsed_text, chain=extraction_chain)

    evidence_by_skill: Dict[str, List[Dict[str, Any]]] = {}
    for skill in state.get("required_skills") or []:
        query_text = f"{skill} experience projects implementation {state.get('job_title', '')}"
        query_vec = embed_query(query_text)
        matches = vector_store.query_evidence(
            candidate_id=state["candidate_id"],
            job_id=state["job_id"],
            application_id=state["application_id"],
            query_embedding=query_vec,
            top_k=3,
        )
        evidence_by_skill[skill] = [
            {
                "text": m["text"],
                "page": m["metadata"].get("page_number"),
                "section": m["metadata"].get("section"),
                "distance": m.get("distance"),
            }
            for m in matches
        ]

    return {
        "node_trace": trace,
        "extracted_profile": profile.model_dump(),
        "evidence_by_skill": evidence_by_skill,
    }


def candidate_evaluation_node(state: EvaluationGraphState, config: RunnableConfig) -> Dict[str, Any]:
    """Node 3: Invoke LLM to evaluate every required skill separately against the rubric."""
    trace = _append_trace(state, "candidate_evaluation")
    configurable = (config or {}).get("configurable") or {}
    evaluation_chain = configurable.get("evaluation_chain")
    retry_count = int(state.get("retry_count") or 0)

    try:
        active_chain = evaluation_chain or build_skill_evaluation_chain()
        prompt_inputs = format_evaluation_prompt_inputs(state)
        prompt_inputs["retry_count"] = retry_count
        raw_output = active_chain.invoke(prompt_inputs)
        return {
            "node_trace": trace,
            "raw_llm_output": raw_output,
        }
    except Exception as exc:
        return {
            "node_trace": trace,
            "raw_llm_output": None,
            "validation_errors": [f"Evaluator invocation error: {exc}"],
        }


def output_validation_node(state: EvaluationGraphState) -> Dict[str, Any]:
    """Node 4: Validate JSON schema, skills coverage, rubric mapping, and evidence grounding."""
    trace = _append_trace(state, "output_validation")
    settings = get_settings()
    max_retries = (
        state["max_retries"]
        if state.get("max_retries") is not None
        else settings.evaluation_max_retries
    )
    current_retries = int(state.get("retry_count") or 0)
    rubric = state.get("rubric") or {
        "demonstrated": settings.rubric_demonstrated_score,
        "mentioned_only": settings.rubric_mentioned_score,
        "not_found": settings.rubric_not_found_score,
        "uncertain": None,
    }
    required_skills = state.get("required_skills") or []
    page_count = int(state.get("page_count") or 1)
    parsed_text = state.get("parsed_text") or ""
    all_chunks = state.get("chunks") or []
    raw_output = state.get("raw_llm_output")

    errors: List[str] = []

    if raw_output is None:
        errors.extend(state.get("validation_errors") or ["LLM returned empty output."])
    else:
        parsed_payload = raw_output
        if isinstance(raw_output, str):
            try:
                parsed_payload = json.loads(raw_output)
            except json.JSONDecodeError as exc:
                errors.append(f"Invalid JSON output: {exc}")
                parsed_payload = None

        validated_model: SkillEvaluationLLMOutput | None = None
        if parsed_payload is not None:
            try:
                if isinstance(parsed_payload, SkillEvaluationLLMOutput):
                    validated_model = parsed_payload
                else:
                    validated_model = SkillEvaluationLLMOutput.model_validate(parsed_payload)
            except ValidationError as exc:
                errors.append(f"Schema validation failed: {exc.errors()[0].get('msg', str(exc))}")

        if validated_model is not None:
            expected_map = {s.lower(): s for s in required_skills}
            seen_skills = set()

            for item in validated_model.skill_evaluation:
                key = item.skill.strip().lower()
                if key not in expected_map:
                    errors.append(f"Unexpected skill '{item.skill}' not in required_skills.")
                    continue
                if key in seen_skills:
                    errors.append(f"Duplicate evaluation for required skill '{item.skill}'.")
                    continue
                seen_skills.add(key)

                # Score-to-status rubric validation
                expected_score = rubric.get(item.status.value)
                if item.status == SkillStatus.UNCERTAIN:
                    if item.score is not None:
                        errors.append(
                            f"Skill '{item.skill}' has status 'uncertain' so score must be null."
                        )
                elif item.score != expected_score:
                    errors.append(
                        f"Skill '{item.skill}' has status '{item.status.value}' requiring score {expected_score}, got {item.score}."
                    )

                # Evidence & source reference checks
                if item.status in {SkillStatus.DEMONSTRATED, SkillStatus.MENTIONED_ONLY}:
                    if not item.evidence or item.evidence.strip().lower() in {
                        "none",
                        "n/a",
                        "not found",
                        "no evidence",
                        "no evidence found in resume.",
                    }:
                        errors.append(
                            f"Skill '{item.skill}' requires concrete evidence for status '{item.status.value}'."
                        )
                    else:
                        page_chunks = [
                            c
                            for c in all_chunks
                            if item.source.page is None or c.get("page_number") == item.source.page
                        ] or all_chunks
                        if not _is_evidence_grounded(item.evidence, parsed_text, page_chunks):
                            errors.append(
                                f"Unsupported evidence statement for '{item.skill}': not grounded in resume text."
                            )

                    if item.source.page is None or item.source.page < 1 or item.source.page > page_count:
                        errors.append(
                            f"Skill '{item.skill}' has invalid source page {item.source.page} (resume has {page_count} page(s))."
                        )
                    if not item.source.section or not item.source.section.strip():
                        errors.append(f"Skill '{item.skill}' is missing source section reference.")

            for key, original_skill in expected_map.items():
                if key not in seen_skills:
                    errors.append(f"Missing evaluation for required skill '{original_skill}'.")

            if not errors:
                canonical_items = []
                for item in validated_model.skill_evaluation:
                    canonical_name = expected_map[item.skill.strip().lower()]
                    canonical_items.append(
                        item.model_copy(update={"skill": canonical_name}).model_dump()
                    )
                return {
                    "node_trace": trace,
                    "validation_passed": True,
                    "validation_errors": [],
                    "validated_skill_evaluation": canonical_items,
                }

    # Validation failed: decide retry vs manual review
    if current_retries < max_retries:
        return {
            "node_trace": trace,
            "validation_passed": False,
            "retry_count": current_retries + 1,
            "validation_errors": errors,
        }

    return {
        "node_trace": trace,
        "validation_passed": False,
        "retry_count": current_retries,
        "validation_errors": errors,
        "manual_review_required": True,
        "manual_review_reason": (
            f"Evaluation failed output validation after {current_retries} retry/retries: "
            + "; ".join(errors)
        ),
        "evaluation_status": "manual_review",
    }


def scoring_node(state: EvaluationGraphState) -> Dict[str, Any]:
    """Node 5: Deterministic weighted aggregate score: SUM((Skill Score * Skill Weight) / 100)."""
    trace = _append_trace(state, "scoring")
    weight_map = {
        sw["skill"].strip().lower(): float(sw["weight"])
        for sw in (state.get("skill_weights") or [])
    }

    items = [SkillEvaluationItem.model_validate(i) for i in (state.get("validated_skill_evaluation") or [])]
    uncertain_skills: List[str] = []
    scored_items: List[Dict[str, Any]] = []
    total_score = 0.0

    for item in items:
        weight = weight_map[item.skill.strip().lower()]
        if item.status == SkillStatus.UNCERTAIN or item.score is None:
            uncertain_skills.append(item.skill)
            scored_items.append(item.model_copy(update={"weightedContribution": None}).model_dump())
        else:
            contribution = round((float(item.score) * weight) / 100.0, 4)
            total_score += contribution
            scored_items.append(
                item.model_copy(update={"weightedContribution": contribution}).model_dump()
            )

    if uncertain_skills:
        return {
            "node_trace": trace,
            "validated_skill_evaluation": scored_items,
            "final_score": None,
            "manual_review_required": True,
            "manual_review_reason": (
                "Manual review required due to uncertain skill evidence: "
                + ", ".join(uncertain_skills)
            ),
            "evaluation_status": "manual_review",
        }

    return {
        "node_trace": trace,
        "validated_skill_evaluation": scored_items,
        "final_score": round(total_score, 2),
        "manual_review_required": False,
        "manual_review_reason": None,
        "evaluation_status": "completed",
    }


def final_evaluation_node(state: EvaluationGraphState) -> Dict[str, Any]:
    """Node 6: Assemble final structured evaluation result with status and audit trace."""
    trace = _append_trace(state, "final_evaluation")
    rubric_dict = state.get("rubric") or {"demonstrated": 100, "mentioned_only": 40, "not_found": 0}
    status_val = state.get("evaluation_status") or "failed"

    result = FinalEvaluationResult(
        success=status_val in {"completed", "manual_review"},
        applicationId=state["application_id"],
        candidateId=state["candidate_id"],
        jobId=state["job_id"],
        evaluationStatus=status_val,
        finalScore=state.get("final_score"),
        manualReviewRequired=bool(state.get("manual_review_required")),
        manualReviewReason=state.get("manual_review_reason"),
        rubricUsed=EvaluationRubric(**rubric_dict),
        skillEvaluation=[
            SkillEvaluationItem.model_validate(item)
            for item in (state.get("validated_skill_evaluation") or [])
        ],
        extractedProfile=state.get("extracted_profile") or {},
        retryCount=int(state.get("retry_count") or 0),
        validationErrors=list(state.get("validation_errors") or []),
        nodeTrace=trace,
        evaluatedAt=datetime.now(timezone.utc).isoformat(),
        error=state.get("error_message"),
    )

    return {
        "node_trace": trace,
        "final_result": result.model_dump(),
    }
