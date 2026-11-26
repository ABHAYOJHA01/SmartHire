from datetime import datetime, timezone
from io import BytesIO
from typing import List
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from app.schemas.report import ExcelReportRequest, ReportCandidateRow

HEADER_FILL = PatternFill(start_color="312E81", end_color="312E81", fill_type="solid")
HEADER_FONT = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
BODY_FONT = Font(name="Calibri", size=10, color="0F172A")
BOLD_FONT = Font(name="Calibri", size=10, bold=True, color="0F172A")
ZEBRA_FILL = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
HIGHLIGHT_FILL = PatternFill(start_color="EEF2FF", end_color="EEF2FF", fill_type="solid")
THIN_BORDER = Border(
    left=Side(style="thin", color="CBD5E1"),
    right=Side(style="thin", color="CBD5E1"),
    top=Side(style="thin", color="CBD5E1"),
    bottom=Side(style="thin", color="CBD5E1"),
)


def _style_table_sheet(ws, headers: List[str], *, wrap_cols: set[int] | None = None) -> None:
    ws.freeze_panes = "A2"
    ws.row_dimensions[1].height = 24
    wrap_cols = wrap_cols or set()

    for col_idx, header in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=col_idx, value=header)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = THIN_BORDER

    max_row = ws.max_row
    max_col = len(headers)

    for row_idx in range(2, max_row + 1):
        fill = ZEBRA_FILL if row_idx % 2 == 1 else None
        for col_idx in range(1, max_col + 1):
            cell = ws.cell(row=row_idx, column=col_idx)
            cell.font = BODY_FONT
            cell.border = THIN_BORDER
            if fill:
                cell.fill = fill
            cell.alignment = Alignment(
                vertical="top",
                wrap_text=(col_idx in wrap_cols),
            )

    if max_row >= 1 and max_col >= 1:
        last_col_letter = get_column_letter(max_col)
        ws.auto_filter.ref = f"A1:{last_col_letter}{max_row}"

    for col_idx in range(1, max_col + 1):
        max_len = len(str(headers[col_idx - 1]))
        for row_idx in range(2, max_row + 1):
            val = ws.cell(row=row_idx, column=col_idx).value
            if val is not None:
                line_max = max(len(line) for line in str(val).splitlines() or [""])
                max_len = max(max_len, line_max)
        width = min(max(max_len + 4, 14), 48)
        ws.column_dimensions[get_column_letter(col_idx)].width = width


def _skill_score_lookup(cand: ReportCandidateRow) -> dict[str, int | str]:
    mapping: dict[str, int | str] = {}
    for item in cand.skillEvaluation:
        mapping[item.skill.strip().lower()] = (
            item.score if item.score is not None else "Manual Review"
        )
    return mapping


def _build_candidate_rows(
    ws,
    candidates: List[ReportCandidateRow],
    required_skills: List[str],
) -> None:
    headers = [
        "Rank",
        "Candidate ID",
        "Application ID",
        "Candidate Name",
        "Email",
        "Overall Score",
        "Evaluation Status",
        "HR Shortlist Decision",
        "Submitted At",
        *[f"{skill} Score" for skill in required_skills],
    ]
    ws.append(headers)

    for cand in candidates:
        skill_scores = _skill_score_lookup(cand)
        row = [
            cand.rank if cand.rank is not None else "Unranked",
            cand.candidateId,
            cand.applicationId,
            cand.candidateName,
            cand.candidateEmail,
            cand.overallScore if cand.overallScore is not None else "N/A",
            cand.evaluationStatus,
            cand.hrDecision,
            cand.submittedAt or "",
            *[skill_scores.get(s.strip().lower(), "N/A") for s in required_skills],
        ]
        ws.append(row)
        row_num = ws.max_row
        score_cell = ws.cell(row=row_num, column=6)
        if isinstance(score_cell.value, (int, float)):
            score_cell.number_format = "0.00"

    _style_table_sheet(ws, headers)


def generate_recruitment_excel(report_req: ExcelReportRequest) -> bytes:
    """Generate a professionally formatted 4-sheet XLSX report using openpyxl."""
    wb = Workbook()

    required_skills = report_req.job.requiredSkills or [
        sw.skill for sw in report_req.job.skillWeights
    ]

    # Sheet 1: Selected Candidates
    ws_selected = wb.active
    ws_selected.title = "Selected Candidates"
    selected_candidates = [
        c
        for c in report_req.candidates
        if c.applicationStatus == "shortlisted" or c.hrDecision.lower() == "shortlisted"
    ]
    _build_candidate_rows(ws_selected, selected_candidates, required_skills)

    # Sheet 2: All Evaluations
    ws_all = wb.create_sheet(title="All Evaluations")
    _build_candidate_rows(ws_all, report_req.candidates, required_skills)

    # Sheet 3: Skill-wise Evaluation
    ws_skills = wb.create_sheet(title="Skill-wise Evaluation")
    skill_headers = [
        "Candidate ID",
        "Application ID",
        "Candidate Name",
        "Evaluation Status",
        "HR Shortlist Decision",
        "Skill",
        "Weight (%)",
        "Skill Status",
        "Skill Score",
        "Weighted Contribution",
        "Resume Evidence",
        "AI Explanation",
        "Source Page",
        "Source Section",
    ]
    ws_skills.append(skill_headers)
    weight_map = {sw.skill.strip().lower(): sw.weight for sw in report_req.job.skillWeights}

    for cand in report_req.candidates:
        for se in cand.skillEvaluation:
            weight_val = se.weight if se.weight is not None else weight_map.get(se.skill.strip().lower())
            ws_skills.append(
                [
                    cand.candidateId,
                    cand.applicationId,
                    cand.candidateName,
                    cand.evaluationStatus,
                    cand.hrDecision,
                    se.skill,
                    weight_val if weight_val is not None else "",
                    se.status,
                    se.score if se.score is not None else "Manual Review",
                    se.weightedContribution if se.weightedContribution is not None else "N/A",
                    se.evidence,
                    se.reason,
                    se.sourcePage if se.sourcePage is not None else "",
                    se.sourceSection or "",
                ]
            )
            r = ws_skills.max_row
            if isinstance(ws_skills.cell(row=r, column=10).value, (int, float)):
                ws_skills.cell(row=r, column=10).number_format = "0.00"

    _style_table_sheet(ws_skills, skill_headers, wrap_cols={11, 12})

    # Sheet 4: Recruitment Summary
    ws_summary = wb.create_sheet(title="Recruitment Summary")
    ws_summary.append(["Metric / Field", "Value"])
    for col_idx in (1, 2):
        cell = ws_summary.cell(row=1, column=col_idx)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = THIN_BORDER
    ws_summary.row_dimensions[1].height = 24

    weights_str = ", ".join(
        f"{sw.skill} ({sw.weight}%)" for sw in report_req.job.skillWeights
    )
    summary_rows = [
        ("Job Title", report_req.job.title),
        ("Job ID", report_req.job.jobId),
        ("Application Slug", report_req.job.slug),
        ("Job Status", report_req.job.status),
        ("Experience Requirement", report_req.job.experienceSummary or "Not specified"),
        ("Opening Date", report_req.job.openingDate or ""),
        ("Closing Date", report_req.job.closingDate or ""),
        ("Required Skills & Weights", weights_str),
        ("Total Applications", report_req.summary.totalApplications),
        ("Evaluated Candidates", report_req.summary.evaluatedCount),
        ("Pending Evaluations", report_req.summary.pendingCount),
        ("Manual Review Required", report_req.summary.manualReviewCount),
        ("Failed Evaluations", report_req.summary.failedCount),
        ("Shortlisted Candidates", report_req.summary.shortlistedCount),
        (
            "Shortlist Cutoff Score",
            report_req.summary.cutoffScore
            if report_req.summary.cutoffScore is not None
            else "N/A",
        ),
        ("Tie Detected at Cutoff", "Yes" if report_req.summary.hadTieAtCutoff else "No"),
        ("HR Decision Notes", report_req.summary.hrNotes or "None"),
        ("Report Generated At (UTC)", datetime.now(timezone.utc).isoformat()),
    ]
    for metric, val in summary_rows:
        ws_summary.append([metric, val])
        r = ws_summary.max_row
        c1 = ws_summary.cell(row=r, column=1)
        c2 = ws_summary.cell(row=r, column=2)
        c1.font = BOLD_FONT
        c1.fill = HIGHLIGHT_FILL
        c2.font = BODY_FONT
        c1.border = THIN_BORDER
        c2.border = THIN_BORDER
        c2.alignment = Alignment(wrap_text=True)

    ws_summary.column_dimensions["A"].width = 30
    ws_summary.column_dimensions["B"].width = 64
    ws_summary.freeze_panes = "A2"
    ws_summary.auto_filter.ref = f"A1:B{ws_summary.max_row}"

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
