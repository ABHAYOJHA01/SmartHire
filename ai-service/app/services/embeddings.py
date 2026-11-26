from functools import lru_cache
from typing import List
from sentence_transformers import SentenceTransformer
from app.core.config import get_settings


@lru_cache(maxsize=1)
def get_embedding_model(model_name: str | None = None) -> SentenceTransformer:
    settings = get_settings()
    resolved_name = model_name or settings.embedding_model_name
    try:
        # Prefer cached local model first to avoid redundant HuggingFace Hub network round-trips
        return SentenceTransformer(resolved_name, local_files_only=True)
    except Exception:
        return SentenceTransformer(resolved_name)


def embed_texts(texts: List[str]) -> List[List[float]]:
    if not texts:
        return []
    model = get_embedding_model()
    vectors = model.encode(texts, normalize_embeddings=True, convert_to_numpy=True)
    return vectors.tolist()


def embed_query(query: str) -> List[float]:
    model = get_embedding_model()
    vector = model.encode([query], normalize_embeddings=True, convert_to_numpy=True)[0]
    return vector.tolist()
