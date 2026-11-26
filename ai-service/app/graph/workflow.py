from functools import lru_cache
from langgraph.graph import END, START, StateGraph
from app.graph.nodes import (
    candidate_evaluation_node,
    final_evaluation_node,
    output_validation_node,
    resume_extraction_node,
    resume_processing_node,
    scoring_node,
)
from app.graph.state import EvaluationGraphState


def route_after_processing(state: EvaluationGraphState) -> str:
    if state.get("error_code"):
        return "final_evaluation"
    return "resume_extraction"


def route_after_validation(state: EvaluationGraphState) -> str:
    if state.get("validation_passed"):
        return "scoring"
    if state.get("manual_review_required"):
        return "final_evaluation"
    return "candidate_evaluation"


def build_evaluation_graph():
    """Compile the real 6-node LangGraph workflow with conditional validation/retry edges."""
    builder = StateGraph(EvaluationGraphState)

    builder.add_node("resume_processing", resume_processing_node)
    builder.add_node("resume_extraction", resume_extraction_node)
    builder.add_node("candidate_evaluation", candidate_evaluation_node)
    builder.add_node("output_validation", output_validation_node)
    builder.add_node("scoring", scoring_node)
    builder.add_node("final_evaluation", final_evaluation_node)

    builder.add_edge(START, "resume_processing")
    builder.add_conditional_edges(
        "resume_processing",
        route_after_processing,
        {
            "resume_extraction": "resume_extraction",
            "final_evaluation": "final_evaluation",
        },
    )
    builder.add_edge("resume_extraction", "candidate_evaluation")
    builder.add_edge("candidate_evaluation", "output_validation")
    builder.add_conditional_edges(
        "output_validation",
        route_after_validation,
        {
            "scoring": "scoring",
            "candidate_evaluation": "candidate_evaluation",
            "final_evaluation": "final_evaluation",
        },
    )
    builder.add_edge("scoring", "final_evaluation")
    builder.add_edge("final_evaluation", END)

    return builder.compile()


@lru_cache(maxsize=1)
def get_evaluation_graph():
    return build_evaluation_graph()
