import asyncio
from datetime import datetime, timezone
import json
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional
import uuid
import httpx
from langchain_core.runnables import RunnableConfig
from app.core.config import get_settings
from app.graph.workflow import get_evaluation_graph
from app.schemas.evaluation import (
    BatchEvaluateRequest,
    BatchEvaluationResponse,
    EvaluateCandidateRequest,
    EvaluationRubric,
    EvaluationRunStatusResponse,
    FinalEvaluationResult,
)
from app.services.resume_fetcher import fetch_authorized_resume_bytes

logger = logging.getLogger("smarthire.ai.evaluation")


class EvaluationRunStore:
    """Thread/async-safe store persisting evaluation run status and results."""

    def __init__(self, persist_path: str | None = None):
        settings = get_settings()
        base_dir = Path(settings.chroma_persist_dir).resolve().parent
        self.file_path = Path(persist_path) if persist_path else base_dir / "evaluation_runs.json"
        self._runs: Dict[str, Dict[str, Any]] = {}
        self._load()

    def _load(self) -> None:
        if self.file_path.exists():
            try:
                self._runs = json.loads(self.file_path.read_text(encoding="utf-8"))
            except Exception:
                self._runs = {}

    def _save(self) -> None:
        try:
            self.file_path.parent.mkdir(parents=True, exist_ok=True)
            self.file_path.write_text(json.dumps(self._runs, indent=2), encoding="utf-8")
        except Exception as exc:
            logger.warning("Unable to persist evaluation_runs.json: %s", exc)

    def upsert(self, run_id: str, record: Dict[str, Any]) -> None:
        self._runs[run_id] = record
        self._save()

    def get(self, run_id: str) -> Optional[Dict[str, Any]]:
        return self._runs.get(run_id)


_run_store: EvaluationRunStore | None = None
_global_semaphore: asyncio.Semaphore | None = None


def get_run_store() -> EvaluationRunStore:
    global _run_store
    if _run_store is None:
        _run_store = EvaluationRunStore()
    return _run_store


def _get_global_semaphore() -> asyncio.Semaphore:
    global _global_semaphore
    if _global_semaphore is None:
        settings = get_settings()
        _global_semaphore = asyncio.Semaphore(max(1, settings.evaluation_max_concurrency))
    return _global_semaphore


def _build_initial_state(
    req: EvaluateCandidateRequest,
    *,
    resume_bytes: Optional[bytes],
    default_rubric: Optional[EvaluationRubric] = None,
) -> Dict[str, Any]:
    settings = get_settings()
    active_rubric = req.rubric or default_rubric or EvaluationRubric(
        demonstrated=settings.rubric_demonstrated_score,
        mentioned_only=settings.rubric_mentioned_score,
        not_found=settings.rubric_not_found_score,
        uncertain=None,
    )

    return {
        "application_id": req.applicationId,
        "candidate_id": req.candidateId,
        "job_id": req.job.jobId,
        "job_title": req.job.title,
        "job_description": req.job.description,
        "min_years_experience": req.job.minYearsExperience,
        "experience_level": req.job.experienceLevel,
        "required_skills": [sw.skill for sw in req.job.skillWeights],
        "skill_weights": [sw.model_dump() for sw in req.job.skillWeights],
        "rubric": active_rubric.model_dump(),
        "resume_bytes": resume_bytes,
        "filename": req.resumeReference.originalName if req.resumeReference else "resume.pdf",
        "mime_type": req.resumeReference.mimeType if req.resumeReference else None,
        "max_retries": (
            req.maxRetries if req.maxRetries is not None else settings.evaluation_max_retries
        ),
        "retry_count": 0,
        "validation_errors": [],
        "node_trace": [],
    }


async def run_single_evaluation(
    req: EvaluateCandidateRequest,
    *,
    configurable: Optional[Dict[str, Any]] = None,
    default_rubric: Optional[EvaluationRubric] = None,
) -> FinalEvaluationResult:
    settings = get_settings()
    resume_bytes: Optional[bytes] = None
    if req.resumeReference is not None:
        resume_bytes = await fetch_authorized_resume_bytes(req.resumeReference)

    initial_state = _build_initial_state(
        req,
        resume_bytes=resume_bytes,
        default_rubric=default_rubric,
    )
    graph = get_evaluation_graph()
    run_config: RunnableConfig = {"configurable": configurable or {}}

    final_state = await asyncio.to_thread(graph.invoke, initial_state, run_config)
    result_dict = final_state.get("final_result")
    if not result_dict:
        return FinalEvaluationResult(
            success=False,
            applicationId=req.applicationId,
            candidateId=req.candidateId,
            jobId=req.job.jobId,
            evaluationStatus="failed",
            rubricUsed=EvaluationRubric(
                demonstrated=settings.rubric_demonstrated_score,
                mentioned_only=settings.rubric_mentioned_score,
                not_found=settings.rubric_not_found_score,
                uncertain=None,
            ),
            evaluatedAt=datetime.now(timezone.utc).isoformat(),
            error="LangGraph workflow finished without producing final_result.",
        )

    return FinalEvaluationResult.model_validate(result_dict)


async def run_batch_evaluations(
    req: BatchEvaluateRequest,
    *,
    configurable: Optional[Dict[str, Any]] = None,
) -> BatchEvaluationResponse:
    settings = get_settings()
    concurrency = req.maxConcurrency or settings.evaluation_max_concurrency
    semaphore = asyncio.Semaphore(max(1, concurrency))

    async def _evaluate_one(item: EvaluateCandidateRequest) -> FinalEvaluationResult:
        async with semaphore:
            try:
                return await run_single_evaluation(
                    item,
                    configurable=configurable,
                    default_rubric=req.rubric,
                )
            except Exception as exc:
                logger.exception("Batch evaluation failed for %s", item.applicationId)
                return FinalEvaluationResult(
                    success=False,
                    applicationId=item.applicationId,
                    candidateId=item.candidateId,
                    jobId=item.job.jobId,
                    evaluationStatus="failed",
                    rubricUsed=req.rubric or EvaluationRubric(),
                    evaluatedAt=datetime.now(timezone.utc).isoformat(),
                    error=str(exc),
                )

    raw_results = await asyncio.gather(*[_evaluate_one(c) for c in req.candidates])
    # Sort deterministically: highest finalScore first, preserving candidateId tie-break
    sorted_results = sorted(
        raw_results,
        key=lambda r: (
            r.finalScore is not None,
            r.finalScore if r.finalScore is not None else -1.0,
            r.candidateId,
        ),
        reverse=True,
    )

    completed_count = sum(1 for r in sorted_results if r.evaluationStatus == "completed")
    manual_count = sum(1 for r in sorted_results if r.evaluationStatus == "manual_review")
    failed_count = sum(1 for r in sorted_results if r.evaluationStatus == "failed")

    return BatchEvaluationResponse(
        success=True,
        jobId=req.job.jobId,
        totalCandidates=len(sorted_results),
        completedCount=completed_count,
        manualReviewCount=manual_count,
        failedCount=failed_count,
        results=sorted_results,
    )


async def _deliver_callback(req: EvaluateCandidateRequest, result: FinalEvaluationResult) -> None:
    if not req.callbackUrl:
        return
    settings = get_settings()
    headers = {"X-AI-Service-Key": settings.internal_api_key}
    if req.callbackToken:
        headers["X-Evaluation-Token"] = req.callbackToken

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            await client.post(str(req.callbackUrl), json=result.model_dump(), headers=headers)
    except Exception as exc:
        logger.warning("Failed to deliver evaluation callback for %s: %s", req.applicationId, exc)


async def _background_evaluate_task(run_id: str, req: EvaluateCandidateRequest) -> None:
    store = get_run_store()
    semaphore = _get_global_semaphore()
    settings = get_settings()

    async with semaphore:
        store.upsert(
            run_id,
            {
                "evaluationRunId": run_id,
                "applicationId": req.applicationId,
                "status": "in_progress",
                "result": None,
            },
        )
        try:
            result = await run_single_evaluation(req)
            store.upsert(
                run_id,
                {
                    "evaluationRunId": run_id,
                    "applicationId": req.applicationId,
                    "status": result.evaluationStatus,
                    "result": result.model_dump(),
                },
            )
        except Exception as exc:
            logger.exception("Background evaluation failed for %s", req.applicationId)
            result = FinalEvaluationResult(
                success=False,
                applicationId=req.applicationId,
                candidateId=req.candidateId,
                jobId=req.job.jobId,
                evaluationStatus="failed",
                rubricUsed=req.rubric
                or EvaluationRubric(
                    demonstrated=settings.rubric_demonstrated_score,
                    mentioned_only=settings.rubric_mentioned_score,
                    not_found=settings.rubric_not_found_score,
                    uncertain=None,
                ),
                evaluatedAt=datetime.now(timezone.utc).isoformat(),
                error=str(exc),
            )
            store.upsert(
                run_id,
                {
                    "evaluationRunId": run_id,
                    "applicationId": req.applicationId,
                    "status": "failed",
                    "result": result.model_dump(),
                },
            )

        await _deliver_callback(req, result)


def schedule_evaluation_run(req: EvaluateCandidateRequest) -> str:
    run_id = str(uuid.uuid4())
    store = get_run_store()
    store.upsert(
        run_id,
        {
            "evaluationRunId": run_id,
            "applicationId": req.applicationId,
            "status": "queued",
            "result": None,
        },
    )
    asyncio.create_task(_background_evaluate_task(run_id, req))
    return run_id


def get_evaluation_run_status(run_id: str) -> Optional[EvaluationRunStatusResponse]:
    record = get_run_store().get(run_id)
    if not record:
        return None
    result_obj = (
        FinalEvaluationResult.model_validate(record["result"]) if record.get("result") else None
    )
    return EvaluationRunStatusResponse(
        success=True,
        evaluationRunId=record["evaluationRunId"],
        applicationId=record["applicationId"],
        status=record["status"],
        result=result_obj,
    )
