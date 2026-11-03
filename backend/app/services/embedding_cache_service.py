"""
embedding_cache_service.py
==========================
Cache service for Phase 5B code embeddings.

Guarantees:
  - Cache key is a combination of (model_name, content_hash).
  - Code changes change content_hash -> cache miss.
  - Different models do not share cached embeddings.
  - Separate from embedding generation logic.
  - Thread-safe with in-memory fast tier and optional SQLite local persistent storage.
  - No vector database introduced.
"""
from __future__ import annotations

import json
import logging
import os
import sqlite3
import threading
from typing import Dict, List, Optional, Tuple

from app.config import settings

logger = logging.getLogger(__name__)


class EmbeddingCacheService:
    """
    Manages cached embedding vectors keyed by (model_name, content_hash).
    """

    def __init__(
        self,
        enabled: Optional[bool] = None,
        cache_dir: Optional[str] = None,
    ) -> None:
        self.enabled = enabled if enabled is not None else getattr(settings, "EMBEDDING_CACHE_ENABLED", True)
        self.cache_dir = cache_dir or getattr(settings, "EMBEDDING_CACHE_DIR", ".cache/embeddings")
        self._lock = threading.Lock()
        self._memory_cache: Dict[str, List[float]] = {}
        self._db_path: Optional[str] = None

        if self.enabled:
            self._init_persistent_storage()

    def _init_persistent_storage(self) -> None:
        """Initialize SQLite cache database on disk."""
        try:
            os.makedirs(self.cache_dir, exist_ok=True)
            self._db_path = os.path.join(self.cache_dir, "embeddings.db")
            with sqlite3.connect(self._db_path) as conn:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS embedding_cache (
                        cache_key TEXT PRIMARY KEY,
                        model_name TEXT NOT NULL,
                        content_hash TEXT NOT NULL,
                        dimensions INTEGER NOT NULL,
                        vector_json TEXT NOT NULL
                    )
                    """
                )
                conn.commit()
        except Exception as exc:
            logger.warning("Could not initialize persistent embedding cache at %s: %s", self.cache_dir, exc)
            self._db_path = None

    @staticmethod
    def compute_cache_key(model_name: str, content_hash: str) -> str:
        """Derives composite cache key."""
        return f"{model_name.strip()}::{content_hash.strip()}"

    def get(self, model_name: str, content_hash: str) -> Optional[List[float]]:
        """
        Retrieve cached embedding vector. Returns None on cache miss or when disabled.
        """
        if not self.enabled:
            return None

        key = self.compute_cache_key(model_name, content_hash)

        with self._lock:
            # 1. Fast in-memory lookup
            if key in self._memory_cache:
                return list(self._memory_cache[key])

        # 2. Persistent storage lookup
        if self._db_path and os.path.exists(self._db_path):
            try:
                with sqlite3.connect(self._db_path) as conn:
                    cursor = conn.execute(
                        "SELECT vector_json FROM embedding_cache WHERE cache_key = ?",
                        (key,),
                    )
                    row = cursor.fetchone()
                    if row:
                        vector = json.loads(row[0])
                        with self._lock:
                            self._memory_cache[key] = vector
                        return vector
            except Exception as exc:
                logger.debug("Failed reading from persistent cache: %s", exc)

        return None

    def set(self, model_name: str, content_hash: str, embedding: List[float]) -> None:
        """
        Store embedding vector in cache.
        """
        if not self.enabled:
            return

        key = self.compute_cache_key(model_name, content_hash)
        vector_copy = list(embedding)

        with self._lock:
            self._memory_cache[key] = vector_copy

        if self._db_path:
            try:
                vector_json = json.dumps(vector_copy)
                with sqlite3.connect(self._db_path) as conn:
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO embedding_cache (cache_key, model_name, content_hash, dimensions, vector_json)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (key, model_name, content_hash, len(embedding), vector_json),
                    )
                    conn.commit()
            except Exception as exc:
                logger.debug("Failed writing to persistent cache: %s", exc)

    def has(self, model_name: str, content_hash: str) -> bool:
        """Check whether an embedding is cached."""
        return self.get(model_name, content_hash) is not None

    def clear(self) -> None:
        """Clear all cached entries from memory and disk."""
        with self._lock:
            self._memory_cache.clear()

        if self._db_path and os.path.exists(self._db_path):
            try:
                with sqlite3.connect(self._db_path) as conn:
                    conn.execute("DELETE FROM embedding_cache")
                    conn.commit()
            except Exception as exc:
                logger.warning("Failed to clear persistent cache: %s", exc)

    def size(self) -> int:
        """Returns the number of entries in persistent cache (or memory)."""
        if self._db_path and os.path.exists(self._db_path):
            try:
                with sqlite3.connect(self._db_path) as conn:
                    cursor = conn.execute("SELECT COUNT(*) FROM embedding_cache")
                    return int(cursor.fetchone()[0])
            except Exception:
                pass
        return len(self._memory_cache)

