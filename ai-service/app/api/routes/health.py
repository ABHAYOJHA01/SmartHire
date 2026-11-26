from datetime import datetime, timezone
import importlib.util
import platform
from fastapi import APIRouter
from app.core.config import get_settings

router = APIRouter(tags=["Health"])


@router.get("/health")
async def health_check() -> dict:
    """Return service health and Phase 1 runtime readiness metadata."""
    settings = get_settings()
    langgraph_installed = importlib.util.find_spec("langgraph") is not None

    return {
        "status": "ok",
        "service": "smarthire-ai-service",
        "name": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "runtime": {
            "python": platform.python_version(),
            "langgraphReady": langgraph_installed,
        },
        "llmConfigured": bool(settings.groq_api_key or settings.openai_api_key),
    }
