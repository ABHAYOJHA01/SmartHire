from io import BytesIO
import os
from fastapi.testclient import TestClient
from openpyxl import load_workbook

os.environ["INTERNAL_API_KEY"] = "test-internal-key"

from app.core.config import get_settings  # noqa: E402
get_settings.cache_clear()

from app.main import create_app  # noqa: E402


def test_excel_report_requires_internal_key_and_builds_four_formatted_sheets():
    app = create_app()
    with TestClient(app) as client:
        sample_payload = {
            "job": {
                "jobId": "job-1",
                "title": "Senior Full-Stack Engineer",
                "slug": "senior-fullstack",
                "status": "published",
                "openingDate": "2026-12-01T09:00:00Z",
                "closingDate": "2026-12-31T23:59:59Z",
                "experienceSummary": "3-6 yrs (senior)",
                "requiredSkills": ["React", "Node.js"],
                "skillWeights": [
                    {"skill": "React", "weight": 60},
                    {"skill": "Node.js", "weight": 40},
                ],
            },
            "summary": {
                "totalApplications": 3,
                "evaluatedCount": 2,
                "pendingCount": 0,
                "manualReviewCount": 0,
                "failedCount": 1,
                "shortlistedCount": 1,
                "cutoffScore": 100.0,
                "hadTieAtCutoff": False,
                "hrNotes": "Selected top candidate.",
            },
            "candidates": [
                {
                    "applicationId": "app-1",
                    "candidateId": "cand-1",
                    "candidateName": "Ananya Sharma",
                    "candidateEmail": "ananya@example.com",
                    "overallScore": 100.0,
                    "rank": 1,
                    "evaluationStatus": "completed",
                    "applicationStatus": "shortlisted",
                    "hrDecision": "Shortlisted",
                    "submittedAt": "2026-12-02T10:00:00Z",
                    "skillEvaluation": [
                        {
                            "skill": "React",
                            "weight": 60,
                            "status": "demonstrated",
                            "score": 100,
                            "weightedContribution": 60.0,
                            "evidence": "Built React portal.",
                            "reason": "Direct project evidence.",
                            "sourcePage": 1,
                            "sourceSection": "projects",
                        },
                        {
                            "skill": "Node.js",
                            "weight": 40,
                            "status": "demonstrated",
                            "score": 100,
                            "weightedContribution": 40.0,
                            "evidence": "Built Express APIs.",
                            "reason": "Direct API experience.",
                            "sourcePage": 1,
                            "sourceSection": "experience",
                        },
                    ],
                },
                {
                    "applicationId": "app-2",
                    "candidateId": "cand-2",
                    "candidateName": "Vikram Rao",
                    "candidateEmail": "vikram@example.com",
                    "overallScore": 60.0,
                    "rank": 2,
                    "evaluationStatus": "completed",
                    "applicationStatus": "submitted",
                    "hrDecision": "Not Shortlisted",
                    "submittedAt": "2026-12-02T11:00:00Z",
                    "skillEvaluation": [
                        {
                            "skill": "React",
                            "weight": 60,
                            "status": "demonstrated",
                            "score": 100,
                            "weightedContribution": 60.0,
                            "evidence": "React dashboard.",
                            "reason": "Proven.",
                            "sourcePage": 1,
                            "sourceSection": "projects",
                        },
                        {
                            "skill": "Node.js",
                            "weight": 40,
                            "status": "not_found",
                            "score": 0,
                            "weightedContribution": 0.0,
                            "evidence": "No evidence found in resume.",
                            "reason": "Absent.",
                            "sourcePage": None,
                            "sourceSection": None,
                        },
                    ],
                },
                {
                    "applicationId": "app-3",
                    "candidateId": "cand-3",
                    "candidateName": "Failed Resume",
                    "candidateEmail": "failed@example.com",
                    "overallScore": None,
                    "rank": None,
                    "evaluationStatus": "failed",
                    "applicationStatus": "submitted",
                    "hrDecision": "Not Shortlisted",
                    "submittedAt": "2026-12-02T12:00:00Z",
                    "skillEvaluation": [],
                },
            ],
        }

        # Unauthorized check
        unauth = client.post("/api/v1/reports/excel", json=sample_payload)
        assert unauth.status_code == 401

        res = client.post(
            "/api/v1/reports/excel",
            headers={"X-AI-Service-Key": "test-internal-key"},
            json=sample_payload,
        )
        assert res.status_code == 200
        assert (
            res.headers["content-type"]
            == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
        assert res.content.startswith(b"PK\x03\x04")

        wb = load_workbook(BytesIO(res.content))
        assert wb.sheetnames == [
            "Selected Candidates",
            "All Evaluations",
            "Skill-wise Evaluation",
            "Recruitment Summary",
        ]

        # Sheet 1: Selected Candidates (1 shortlisted + header = 2 rows)
        ws_sel = wb["Selected Candidates"]
        assert ws_sel.max_row == 2
        assert ws_sel["D2"].value == "Ananya Sharma"
        assert ws_sel["F2"].value == 100.0
        assert ws_sel["H2"].value == "Shortlisted"
        assert ws_sel.freeze_panes == "A2"
        assert ws_sel.auto_filter.ref is not None

        # Sheet 2: All Evaluations (3 candidates + header = 4 rows; failed has N/A, never 0)
        ws_all = wb["All Evaluations"]
        assert ws_all.max_row == 4
        assert ws_all["A4"].value == "Unranked"
        assert ws_all["F4"].value == "N/A"
        assert ws_all["J2"].value == 100  # React score for Ananya
        assert ws_all["K3"].value == 0    # Node.js score for Vikram

        # Sheet 3: Skill-wise Evaluation (4 skill rows + header = 5 rows)
        ws_skill = wb["Skill-wise Evaluation"]
        assert ws_skill.max_row == 5
        assert ws_skill["F2"].value == "React"
        assert ws_skill["K2"].value == "Built React portal."

        # Sheet 4: Recruitment Summary
        ws_sum = wb["Recruitment Summary"]
        summary_dict = {
            ws_sum.cell(row=r, column=1).value: ws_sum.cell(row=r, column=2).value
            for r in range(2, ws_sum.max_row + 1)
        }
        assert summary_dict["Job Title"] == "Senior Full-Stack Engineer"
        assert summary_dict["Total Applications"] == 3
        assert summary_dict["Failed Evaluations"] == 1
        assert summary_dict["Shortlisted Candidates"] == 1
