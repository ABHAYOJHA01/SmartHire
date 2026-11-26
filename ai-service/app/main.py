from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes.health import router as health_router
from app.api.routes.applications import router as applications_router
from app.api.routes.evaluations import router as evaluations_router
from app.api.routes.reports import router as reports_router
from app.core.config import get_settings

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("smarthire.ai")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    logger.info(
        "Starting %s (%s) on %s:%s",
        settings.app_name,
        settings.environment,
        settings.host,
        settings.port,
    )
    yield
    logger.info("Shutting down %s", settings.app_name)


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="SmartHire AI Python FastAPI & LangGraph microservice",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/", tags=["Root"])
    async def root() -> dict:
        return {
            "service": "smarthire-ai-service",
            "status": "running",
            "healthEndpoint": "/health",
        }

    app.include_router(health_router)
    app.include_router(applications_router)
    app.include_router(evaluations_router)
    app.include_router(reports_router)
    return app


app = create_app()
