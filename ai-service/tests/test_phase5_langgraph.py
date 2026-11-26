import asyncio
from io import BytesIO
import os
import tempfile
import pymupdf as fitz
import pytest

TEMP_CHROMA_P5 = tempfile.mkdtemp(prefix="smarthire-chroma-p5-")
os.environ["INTERNAL_API_KEY"] = "test-internal-key"
os.environ["CHROMA_PERSIST_DIR"] = TEMP_CHROMA_P5
os.environ["CHROMA_COLLECTION_NAME"] = "resume_evidence_p5"
os.environ["GROQ_API_KEY"] = ""

from app.core.config import get_settings  # noqa: E402
get_settings.cache_clear()

from app.schemas.application import ExtractedCandidateProfile  # noqa: E402
from app.schemas.evaluation import (  # noqa: E402
    BatchEvaluateRequest,
    EvaluateCandidateRequest,
    EvaluationRubric,
    JobRequirementsInput,
    SkillWeightInput,
)
from app.services.evaluation_runner import run_batch_evaluations, run_single_evaluation  # noqa: E402
from app.services.vector_store import ResumeVectorStore  # noqa: E402
import app.services.vector_store as vector_store_module  # noqa: E402


def _make_pdf(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text, fontsize=11)
    raw = doc.tobytes()
    doc.close()
    return raw


class StubExtractionChain:
    def invoke(self, inputs):
        return ExtractedCandidateProfile(skills=["Python", "React"], projects=[], education=[], experience=[], certifications=[])


class ScriptedEvalChain:
    """Testable LangChain-compatible runnable returning scripted outputs per invocation."""

    def __init__(self, handler):
        self.handler = handler
        self.calls = 0

    def invoke(self, inputs):
        self.calls += 1
        return self.handler(inputs, self.calls)


@pytest.fixture(autouse=True)
def isolated_vector_store():
    vector_store_module._store_instance = ResumeVectorStore(
        persist_dir=TEMP_CHROMA_P5,
        collection_name="resume_evidence_p5",
    )
    return vector_store_module._store_instance


def _job_input() -> JobRequirementsInput:
    return JobRequirementsInput(
        jobId="job-p5-1",
        title="Full-Stack Engineer",
        description="Build React, Node.js, and Docker applications.",
        minYearsExperience=2,
        experienceLevel="mid",
        skillWeights=[
            SkillWeightInput(skill="React", weight=40),
            SkillWeightInput(skill="Node.js", weight=30),
            SkillWeightInput(skill="Docker", weight=30),
        ],
    )


def _index_resume(store: ResumeVectorStore, app_id: str, cand_id: str, job_id: str, text: str):
    from app.services.chunker import chunk_parsed_resume
    from app.services.embeddings import embed_texts
    from app.services.parser import parse_resume_bytes

    pdf = _make_pdf(text)
    parsed = parse_resume_bytes(pdf, f"{cand_id}.pdf", "application/pdf")
    chunks = chunk_parsed_resume(parsed, application_id=app_id, candidate_id=cand_id, job_id=job_id)
    vecs = embed_texts([c.text for c in chunks])
    store.upsert_resume_chunks(application_id=app_id, chunks=chunks, embeddings=vecs)


def test_strong_resume_scores_100_and_executes_all_6_nodes(isolated_vector_store):
    resume_text = (
        "Projects\n"
        "Built a task management application using React and TypeScript.\n"
        "Developed scalable REST APIs in Node.js and Express.\n"
        "Containerized all microservices using Docker and Compose."
    )
    _index_resume(isolated_vector_store, "app-strong", "cand-strong", "job-p5-1", resume_text)

    eval_chain = ScriptedEvalChain(
        lambda inputs, _call: {
            "candidate_id": inputs["candidate_id"],
            "skill_evaluation": [
                {
                    "skill": "React",
                    "status": "demonstrated",
                    "evidence": "Built a task management application using React and TypeScript.",
                    "reason": "Concrete project deliverable using React.",
                    "score": 100,
                    "source": {"page": 1, "section": "projects"},
                },
                {
                    "skill": "Node.js",
                    "status": "demonstrated",
                    "evidence": "Developed scalable REST APIs in Node.js and Express.",
                    "reason": "Practical API engineering experience in Node.js.",
                    "score": 100,
                    "source": {"page": 1, "section": "projects"},
                },
                {
                    "skill": "Docker",
                    "status": "demonstrated",
                    "evidence": "Containerized all microservices using Docker and Compose.",
                    "reason": "Hands-on containerization experience.",
                    "score": 100,
                    "source": {"page": 1, "section": "projects"},
                },
            ],
        }
    )

    req = EvaluateCandidateRequest(
        applicationId="app-strong",
        candidateId="cand-strong",
        job=_job_input(),
    )
    res = asyncio.run(
        run_single_evaluation(
            req,
            configurable={
                "vector_store": isolated_vector_store,
                "extraction_chain": StubExtractionChain(),
                "evaluation_chain": eval_chain,
            },
        )
    )

    assert res.evaluationStatus == "completed"
    assert res.manualReviewRequired is False
    assert res.finalScore == 100.0
    assert res.nodeTrace == [
        "resume_processing",
        "resume_extraction",
        "candidate_evaluation",
        "output_validation",
        "scoring",
        "final_evaluation",
    ]
    assert len(res.skillEvaluation) == 3


def test_weak_resume_mentioned_only_and_missing_skill_deterministic_score(isolated_vector_store):
    resume_text = (
        "Skills\nReact, Docker\n\n"
        "Projects\nBuilt a customer portal using React."
    )
    _index_resume(isolated_vector_store, "app-mixed", "cand-mixed", "job-p5-1", resume_text)

    # React=demonstrated (100 * 40/100 = 40), Docker=mentioned_only (40 * 30/100 = 12), Node.js=not_found (0) => 52.0
    eval_chain = ScriptedEvalChain(
        lambda inputs, _call: {
            "candidate_id": inputs["candidate_id"],
            "skill_evaluation": [
                {
                    "skill": "React",
                    "status": "demonstrated",
                    "evidence": "Built a customer portal using React.",
                    "reason": "Practical React project.",
                    "score": 100,
                    "source": {"page": 1, "section": "projects"},
                },
                {
                    "skill": "Node.js",
                    "status": "not_found",
                    "evidence": "No evidence found in resume.",
                    "reason": "Node.js is not mentioned anywhere in the resume.",
                    "score": 0,
                    "source": {"page": None, "section": None},
                },
                {
                    "skill": "Docker",
                    "status": "mentioned_only",
                    "evidence": "Skills React, Docker",
                    "reason": "Listed under Skills without project or experience proof.",
                    "score": 40,
                    "source": {"page": 1, "section": "skills"},
                },
            ],
        }
    )

    req = EvaluateCandidateRequest(
        applicationId="app-mixed",
        candidateId="cand-mixed",
        job=_job_input(),
    )
    res = asyncio.run(
        run_single_evaluation(
            req,
            configurable={
                "vector_store": isolated_vector_store,
                "extraction_chain": StubExtractionChain(),
                "evaluation_chain": eval_chain,
            },
        )
    )

    assert res.evaluationStatus == "completed"
    assert res.finalScore == 52.0
    by_skill = {item.skill: item for item in res.skillEvaluation}
    assert by_skill["React"].weightedContribution == 40.0
    assert by_skill["Docker"].weightedContribution == 12.0
    assert by_skill["Node.js"].weightedContribution == 0.0


def test_ambiguous_evidence_triggers_manual_review(isolated_vector_store):
    resume_text = "Experience\nAssisted infrastructure team with container tooling."
    _index_resume(isolated_vector_store, "app-ambig", "cand-ambig", "job-p5-1", resume_text)

    eval_chain = ScriptedEvalChain(
        lambda inputs, _call: {
            "candidate_id": inputs["candidate_id"],
            "skill_evaluation": [
                {
                    "skill": "React",
                    "status": "not_found",
                    "evidence": "No evidence found in resume.",
                    "reason": "Not present.",
                    "score": 0,
                    "source": {"page": None, "section": None},
                },
                {
                    "skill": "Node.js",
                    "status": "not_found",
                    "evidence": "No evidence found in resume.",
                    "reason": "Not present.",
                    "score": 0,
                    "source": {"page": None, "section": None},
                },
                {
                    "skill": "Docker",
                    "status": "uncertain",
                    "evidence": "Assisted infrastructure team with container tooling.",
                    "reason": "Mentions container tooling ambiguously without naming Docker.",
                    "score": None,
                    "source": {"page": 1, "section": "experience"},
                },
            ],
        }
    )

    req = EvaluateCandidateRequest(
        applicationId="app-ambig",
        candidateId="cand-ambig",
        job=_job_input(),
    )
    res = asyncio.run(
        run_single_evaluation(
            req,
            configurable={
                "vector_store": isolated_vector_store,
                "extraction_chain": StubExtractionChain(),
                "evaluation_chain": eval_chain,
            },
        )
    )

    assert res.evaluationStatus == "manual_review"
    assert res.manualReviewRequired is True
    assert res.finalScore is None
    assert "Docker" in (res.manualReviewReason or "")


def test_invalid_llm_output_retries_and_recovers_or_marks_manual_review(isolated_vector_store):
    resume_text = (
        "Projects\nBuilt React dashboard.\n"
        "Developed Node.js worker.\n"
        "Deployed with Docker."
    )
    _index_resume(isolated_vector_store, "app-retry", "cand-retry", "job-p5-1", resume_text)

    # Case A: Attempt 1 returns invalid rubric score & hallucinated evidence; Attempt 2 fixes it
    def flaky_handler(inputs, call_num):
        if call_num == 1:
            return {
                "candidate_id": inputs["candidate_id"],
                "skill_evaluation": [
                    {
                        "skill": "React",
                        "status": "demonstrated",
                        "evidence": "Invented React NASA satellite system not in resume",
                        "reason": "Hallucinated.",
                        "score": 75,  # Invalid rubric score!
                        "source": {"page": 9, "section": "projects"},  # Invalid page!
                    }
                ],
            }
        return {
            "candidate_id": inputs["candidate_id"],
            "skill_evaluation": [
                {
                    "skill": "React",
                    "status": "demonstrated",
                    "evidence": "Built React dashboard.",
                    "reason": "Verified React project.",
                    "score": 100,
                    "source": {"page": 1, "section": "projects"},
                },
                {
                    "skill": "Node.js",
                    "status": "demonstrated",
                    "evidence": "Developed Node.js worker.",
                    "reason": "Verified Node.js worker.",
                    "score": 100,
                    "source": {"page": 1, "section": "projects"},
                },
                {
                    "skill": "Docker",
                    "status": "demonstrated",
                    "evidence": "Deployed with Docker.",
                    "reason": "Verified Docker deployment.",
                    "score": 100,
                    "source": {"page": 1, "section": "projects"},
                },
            ],
        }

    flaky_chain = ScriptedEvalChain(flaky_handler)
    req_retry = EvaluateCandidateRequest(
        applicationId="app-retry",
        candidateId="cand-retry",
        job=_job_input(),
        maxRetries=2,
    )
    res_recovered = asyncio.run(
        run_single_evaluation(
            req_retry,
            configurable={
                "vector_store": isolated_vector_store,
                "extraction_chain": StubExtractionChain(),
                "evaluation_chain": flaky_chain,
            },
        )
    )
    assert res_recovered.evaluationStatus == "completed"
    assert res_recovered.retryCount == 1
    assert res_recovered.finalScore == 100.0
    assert res_recovered.nodeTrace.count("candidate_evaluation") == 2

    # Case B: Persistent invalid JSON exhausts retries -> manual_review
    broken_chain = ScriptedEvalChain(lambda _inputs, _call: "{not valid json!!!")
    req_fail = EvaluateCandidateRequest(
        applicationId="app-retry",
        candidateId="cand-retry",
        job=_job_input(),
        maxRetries=1,
    )
    res_manual = asyncio.run(
        run_single_evaluation(
            req_fail,
            configurable={
                "vector_store": isolated_vector_store,
                "extraction_chain": StubExtractionChain(),
                "evaluation_chain": broken_chain,
            },
        )
    )
    assert res_manual.evaluationStatus == "manual_review"
    assert res_manual.manualReviewRequired is True
    assert res_manual.retryCount == 1
    assert res_manual.finalScore is None
    assert len(res_manual.validationErrors) >= 1


def test_parallel_batch_evaluation_equal_scores_and_ranking(isolated_vector_store):
    # Prepare 4 candidates: two equal scores (40.0), one strong (100.0), one weak (0.0)
    resumes = {
        "cand-1": ("app-1", "Projects\nBuilt React app, Node.js API, and Docker setup."),
        "cand-2": ("app-2", "Projects\nBuilt React e-commerce storefront."),
        "cand-3": ("app-3", "Projects\nBuilt React analytics portal."),
        "cand-4": ("app-4", "Experience\nManaged retail store operations and payroll."),
    }
    for cand_id, (app_id, txt) in resumes.items():
        _index_resume(isolated_vector_store, app_id, cand_id, "job-p5-1", txt)

    def batch_handler(inputs, _call):
        cid = inputs["candidate_id"]
        if cid == "cand-1":
            return {
                "candidate_id": cid,
                "skill_evaluation": [
                    {"skill": "React", "status": "demonstrated", "evidence": "Built React app", "reason": "Proof", "score": 100, "source": {"page": 1, "section": "projects"}},
                    {"skill": "Node.js", "status": "demonstrated", "evidence": "Node.js API", "reason": "Proof", "score": 100, "source": {"page": 1, "section": "projects"}},
                    {"skill": "Docker", "status": "demonstrated", "evidence": "Docker setup", "reason": "Proof", "score": 100, "source": {"page": 1, "section": "projects"}},
                ],
            }
        if cid in {"cand-2", "cand-3"}:
            ev = "Built React e-commerce storefront." if cid == "cand-2" else "Built React analytics portal."
            return {
                "candidate_id": cid,
                "skill_evaluation": [
                    {"skill": "React", "status": "demonstrated", "evidence": ev, "reason": "Proof", "score": 100, "source": {"page": 1, "section": "projects"}},
                    {"skill": "Node.js", "status": "not_found", "evidence": "No evidence found in resume.", "reason": "Missing", "score": 0, "source": {"page": None, "section": None}},
                    {"skill": "Docker", "status": "not_found", "evidence": "No evidence found in resume.", "reason": "Missing", "score": 0, "source": {"page": None, "section": None}},
                ],
            }
        return {
            "candidate_id": cid,
            "skill_evaluation": [
                {"skill": "React", "status": "not_found", "evidence": "No evidence found in resume.", "reason": "Missing", "score": 0, "source": {"page": None, "section": None}},
                {"skill": "Node.js", "status": "not_found", "evidence": "No evidence found in resume.", "reason": "Missing", "score": 0, "source": {"page": None, "section": None}},
                {"skill": "Docker", "status": "not_found", "evidence": "No evidence found in resume.", "reason": "Missing", "score": 0, "source": {"page": None, "section": None}},
            ],
        }

    job = _job_input()
    batch_req = BatchEvaluateRequest(
        job=job,
        maxConcurrency=2,
        candidates=[
            EvaluateCandidateRequest(applicationId=app_id, candidateId=cid, job=job)
            for cid, (app_id, _txt) in resumes.items()
        ],
    )

    batch_res = asyncio.run(
        run_batch_evaluations(
            batch_req,
            configurable={
                "vector_store": isolated_vector_store,
                "extraction_chain": StubExtractionChain(),
                "evaluation_chain": ScriptedEvalChain(batch_handler),
            },
        )
    )

    assert batch_res.totalCandidates == 4
    assert batch_res.completedCount == 4
    scores = {r.candidateId: r.finalScore for r in batch_res.results}
    assert scores["cand-1"] == 100.0
    assert scores["cand-2"] == 40.0
    assert scores["cand-3"] == 40.0
    assert scores["cand-4"] == 0.0
    assert batch_res.results[0].candidateId == "cand-1"
    assert batch_res.results[-1].candidateId == "cand-4"
