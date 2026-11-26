from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Environment-driven configuration for SmartHire AI Service."""

    app_name: str = "SmartHire AI Service"
    app_version: str = "1.0.0"
    environment: str = "development"
    host: str = "0.0.0.0"
    port: int = 8000
    cors_origins: str = "http://localhost:5000,http://127.0.0.1:5000,http://localhost:5173"

    # Internal service-to-service auth & SSRF guard
    internal_api_key: str = ""
    allowed_resume_hosts: str = "127.0.0.1,localhost"
    max_resume_size_bytes: int = 5 * 1024 * 1024

    # Embeddings & ChromaDB RAG settings
    embedding_model_name: str = "sentence-transformers/all-MiniLM-L6-v2"
    chroma_mode: str = "persistent"  # persistent | http | cloud
    chroma_persist_dir: str = "./data/chroma"
    chroma_host: str = ""
    chroma_port: int = 8000
    chroma_ssl: bool = True
    chroma_api_key: str = ""
    chroma_tenant: str = "default_tenant"
    chroma_database: str = "default_database"
    chroma_collection_name: str = "resume_evidence"
    chunk_size: int = 700
    chunk_overlap: int = 120

    # LLM & LangGraph configuration
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    openai_api_key: str = ""
    langgraph_tracing: bool = False

    # Phase 5 Evaluation Rubric & Concurrency
    rubric_demonstrated_score: int = 100
    rubric_mentioned_score: int = 40
    rubric_not_found_score: int = 0
    evaluation_max_retries: int = 2
    evaluation_max_concurrency: int = 4

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def allowed_resume_host_list(self) -> List[str]:
        return [
            host.strip().lower()
            for host in self.allowed_resume_hosts.split(",")
            if host.strip()
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()
