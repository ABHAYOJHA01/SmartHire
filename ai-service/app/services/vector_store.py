import logging
from pathlib import Path
from typing import List, Optional
import chromadb
from app.core.config import get_settings
from app.services.chunker import ResumeChunk

logger = logging.getLogger("smarthire.ai.chroma")


class ResumeVectorStore:
    """ChromaDB wrapper supporting persistent disk, HTTP server, or Chroma Cloud."""

    def __init__(self, persist_dir: str | None = None, collection_name: str | None = None):
        settings = get_settings()
        self.collection_name = collection_name or settings.chroma_collection_name
        mode = (settings.chroma_mode or "persistent").strip().lower()

        if persist_dir is not None or mode == "persistent":
            resolved_dir = Path(persist_dir or settings.chroma_persist_dir).resolve()
            resolved_dir.mkdir(parents=True, exist_ok=True)
            if settings.environment == "production" and not str(resolved_dir).startswith("/var/data"):
                logger.warning(
                    "Production ChromaDB is using local path '%s'. Ensure a Render Persistent Disk is mounted or set CHROMA_MODE=http/cloud.",
                    resolved_dir,
                )
            self.client = chromadb.PersistentClient(path=str(resolved_dir))
        elif mode == "cloud":
            self.client = chromadb.CloudClient(
                api_key=settings.chroma_api_key,
                tenant=settings.chroma_tenant,
                database=settings.chroma_database,
            )
        elif mode == "http":
            headers = {"X-Chroma-Token": settings.chroma_api_key} if settings.chroma_api_key else None
            self.client = chromadb.HttpClient(
                host=settings.chroma_host,
                port=settings.chroma_port,
                ssl=settings.chroma_ssl,
                headers=headers,
                tenant=settings.chroma_tenant,
                database=settings.chroma_database,
            )
        else:
            raise ValueError(f"Unsupported CHROMA_MODE: {mode}")

        self.collection = self.client.get_or_create_collection(
            name=self.collection_name,
            metadata={"hnsw:space": "cosine"},
        )

    def upsert_resume_chunks(
        self,
        *,
        application_id: str,
        chunks: List[ResumeChunk],
        embeddings: List[List[float]],
    ) -> int:
        if len(chunks) != len(embeddings):
            raise ValueError("Chunks and embeddings lengths must match.")
        if not chunks:
            return 0

        # Remove any prior vectors for this application_id before inserting fresh chunks
        self.collection.delete(where={"application_id": application_id})

        self.collection.upsert(
            ids=[chunk.id for chunk in chunks],
            documents=[chunk.text for chunk in chunks],
            embeddings=embeddings,
            metadatas=[chunk.to_metadata() for chunk in chunks],
        )
        return len(chunks)

    def query_evidence(
        self,
        *,
        candidate_id: str,
        job_id: str,
        query_embedding: List[float],
        application_id: Optional[str] = None,
        top_k: int = 5,
    ) -> List[dict]:
        if not candidate_id or not job_id:
            raise ValueError("Both candidate_id and job_id are required for RAG retrieval.")

        conditions: List[dict] = [
            {"candidate_id": candidate_id},
            {"job_id": job_id},
        ]
        if application_id:
            conditions.append({"application_id": application_id})

        where_filter = {"$and": conditions}

        raw = self.collection.query(
            query_embeddings=[query_embedding],
            n_results=top_k,
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        ids = (raw.get("ids") or [[]])[0]
        docs = (raw.get("documents") or [[]])[0]
        metas = (raw.get("metadatas") or [[]])[0]
        dists = (raw.get("distances") or [[]])[0]

        results: List[dict] = []
        for idx, doc_id in enumerate(ids):
            meta = metas[idx] if idx < len(metas) else {}
            # Defense-in-depth isolation check: never leak another candidate's or job's evidence
            if meta.get("candidate_id") != candidate_id or meta.get("job_id") != job_id:
                continue
            if application_id and meta.get("application_id") != application_id:
                continue

            results.append(
                {
                    "id": doc_id,
                    "text": docs[idx] if idx < len(docs) else "",
                    "distance": dists[idx] if idx < len(dists) else None,
                    "metadata": meta,
                }
            )

        return results


_store_instance: ResumeVectorStore | None = None


def get_vector_store() -> ResumeVectorStore:
    global _store_instance
    if _store_instance is None:
        _store_instance = ResumeVectorStore()
    return _store_instance
