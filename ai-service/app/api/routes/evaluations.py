from fastapi import APIRouter, Depends, HTTPException, status
from app.core.security import verify_internal_api_key
from app.schemas.evaluation import (
    BatchEvaluateRequest,
    BatchEvaluationResponse,
    EvaluateCandidateRequest,
    EvaluationRunStatusResponse,
    FinalEvaluationResult,
    StartEvaluationResponse,
)
from app.services.evaluation_runner import (
    get_evaluation_run_status,
    run_batch_evaluations,
    run_single_evaluation,
    schedule_evaluation_run,
)

router = APIRouter(
    prefix="/api/v1/evaluations",
    tags=["LangGraph Evaluations"],
    dependencies=[Depends(verify_internal_api_key)],
)


@router.post("/run", response_model=FinalEvaluationResult)
async def execute_evaluation_sync(payload: EvaluateCandidateRequest) -> FinalEvaluationResult:
    """Execute the 6-node LangGraph evaluation workflow for one candidate and return structured output."""
    return await run_single_evaluation(payload)


@router.post(
    "/start",
    response_model=StartEvaluationResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def start_evaluation_async(payload: EvaluateCandidateRequest) -> StartEvaluationResponse:
    """Non-blocking endpoint to queue & run a candidate evaluation in the background."""
    run_id = schedule_evaluation_run(payload)
    return StartEvaluationResponse(
        success=True,
        evaluationRunId=run_id,
        applicationId=payload.applicationId,
        status="queued",
        message="Candidate evaluation queued for LangGraph processing.",
    )


@router.post("/batch", response_model=BatchEvaluationResponse)
async def execute_batch_evaluation(payload: BatchEvaluateRequest) -> BatchEvaluationResponse:
    """Evaluate multiple candidates in parallel with controlled asyncio concurrency."""
    return await run_batch_evaluations(payload)


@router.get("/{evaluation_run_id}", response_model=EvaluationRunStatusResponse)
async def get_evaluation_status(evaluation_run_id: str) -> EvaluationRunStatusResponse:
    """Retrieve status and persisted output for a background evaluation run."""
    record = get_evaluation_run_status(evaluation_run_id)
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "EVALUATION_RUN_NOT_FOUND",
                "message": f"Evaluation run '{evaluation_run_id}' not found.",
            },
        )
    return record
