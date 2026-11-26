from fastapi import APIRouter, Depends, Response
from app.core.security import verify_internal_api_key
from app.schemas.report import ExcelReportRequest
from app.services.excel_report import generate_recruitment_excel

router = APIRouter(
    prefix="/api/v1/reports",
    tags=["Excel Reports"],
    dependencies=[Depends(verify_internal_api_key)],
)


@router.post("/excel")
async def create_excel_report(payload: ExcelReportRequest) -> Response:
    """Generate and return a 4-sheet XLSX recruitment evaluation report."""
    xlsx_bytes = generate_recruitment_excel(payload)
    safe_slug = (payload.job.slug or payload.job.jobId or "job").replace('"', "")
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_slug}-evaluations-report.xlsx"'
        },
    )
