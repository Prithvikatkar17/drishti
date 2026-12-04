from typing import List, Set, Optional
import os
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    GITHUB_TOKEN: Optional[str] = None
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
    ]
    GITHUB_API_BASE: str = "https://api.github.com"
    EXCLUDED_DIRECTORIES: Set[str] = {
        "node_modules",
        ".git",
        "dist",
        "build",
        ".next",
        ".turbo",
        "__pycache__",
        ".venv",
        "venv",
        ".idea",
        ".vscode",
        "coverage",
        ".gradle",
        "vendor",
        "target",
        ".pytest_cache",
        "out",
    }
    MAX_PREVIEW_ITEMS: int = 1500
    MAX_FILES_PER_EXTRACTION: int = 50   # Phase 3: max files per /api/repositories/files call
    MAX_FILE_SIZE_BYTES: int = 524288    # Phase 3: 512 KB per file
    MAX_CHUNK_LINES: int = 150           # Phase 5A: max lines per code chunk
    MAX_CHUNKS_PER_FILE: int = 200       # Phase 5A: chunk cap per file
    MAX_TOTAL_CHUNKS: int = 1000         # Phase 5A: chunk cap per request

    # Phase 5B: Local Embedding Generation settings
    EMBEDDING_MODEL_NAME: str = "jinaai/jina-embeddings-v2-base-code"
    EMBEDDING_DIMENSION: int = 768
    EMBEDDING_DEVICE: str = "cpu"
    EMBEDDING_BATCH_SIZE: int = 8
    EMBEDDING_CACHE_ENABLED: bool = True
    EMBEDDING_CACHE_DIR: str = ".cache/embeddings"

    # Phase 5C: Local FAISS Vector Storage settings
    VECTOR_STORE_DIR: str = ".cache/vector_store"
    VECTOR_STORE_DIMENSION: int = 768
    VECTOR_STORE_MODEL_NAME: str = "jinaai/jina-embeddings-v2-base-code"

    # Phase 6B: Gemini RAG & LLM settings
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_FALLBACK_MODEL: Optional[str] = "gemini-2.5-flash-lite"
    LLM_TIMEOUT_SECONDS: float = 30.0
    RAG_MAX_CONTEXT_CHARS: int = 24000

    @property
    def gemini_api_key(self) -> Optional[str]:
        return self.GEMINI_API_KEY

    @property
    def gemini_model(self) -> str:
        return self.GEMINI_MODEL

    @property
    def llm_timeout_seconds(self) -> float:
        return self.LLM_TIMEOUT_SECONDS

    @property
    def rag_max_context_chars(self) -> int:
        return self.RAG_MAX_CONTEXT_CHARS



settings = Settings()

