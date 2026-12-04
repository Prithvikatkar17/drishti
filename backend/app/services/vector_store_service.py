"""
vector_store_service.py
=======================
Persistent local vector storage service for DRISHTI (Phase 5C).

Responsibilities:
- Create and manage local FAISS indexes (inner product for L2-normalized cosine similarity).
- Validate vector dimensions, numerical finiteness (rejecting NaN, Inf, invalid types).
- Persist vectors in FAISS and detailed chunk metadata in SQLite.
- Maintain atomic 1-to-1 synchronization between FAISS vector IDs and SQLite primary keys.
- Ensure strict multi-repository isolation (partitioned by repository and embedding model).
- Support deduplication: skip unchanged vectors, update modified vectors, insert new vectors.
- Support safe deletion of repository vectors without affecting other repositories.
- Thread-safe in-memory caching and atomic file replacement on disk.
"""
from __future__ import annotations

import asyncio
import datetime
import json
import logging
import os
import re
import shutil
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import faiss
import numpy as np

from app.config import settings
from app.models.repository import (
    ChunkEmbedding,
    CodeChunk,
    RepositoryVectorInfo,
    StoreVectorsStats,
    VectorStatsResponse,
)

logger = logging.getLogger(__name__)


class VectorValidationError(ValueError):
    """Raised when an embedding vector fails dimension or numerical validation."""
    pass


class RepositoryNotIndexedError(Exception):
    """Raised when attempting to search a repository that has not been indexed."""
    pass


class VectorStoreService:
    """
    Manages persistent FAISS vector indexes and SQLite metadata storage.
    """

    _indices_lock = threading.RLock()
    _db_lock = threading.Lock()

    def __init__(
        self,
        storage_dir: Optional[str] = None,
        dimension: Optional[int] = None,
        model_name: Optional[str] = None,
    ) -> None:
        self.storage_dir = Path(storage_dir or getattr(settings, "VECTOR_STORE_DIR", ".cache/vector_store")).resolve()
        self.dimension = dimension or getattr(settings, "VECTOR_STORE_DIMENSION", 768)
        self.model_name = model_name or getattr(settings, "VECTOR_STORE_MODEL_NAME", "jinaai/jina-embeddings-v2-base-code")

        self.storage_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.storage_dir / "metadata.db"

        # In-memory index cache: key is (repo_key, model_name, dimension)
        self._indices: Dict[str, faiss.IndexIDMap2] = {}

        # Initialize SQLite metadata schema
        self._init_sqlite()

    # ------------------------------------------------------------------
    # Database Initialization & Helpers
    # ------------------------------------------------------------------

    def _get_connection(self) -> sqlite3.Connection:
        """Create a thread-safe connection to SQLite metadata database."""
        conn = sqlite3.connect(
            str(self.db_path),
            timeout=30.0,
            check_same_thread=False,
        )
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA synchronous = NORMAL;")
        return conn

    def _init_sqlite(self) -> None:
        """Create the metadata table and indexes if they do not exist, and apply schema migrations."""
        with self._db_lock, self._get_connection() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS vector_metadata (
                    vector_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    repo_owner TEXT NOT NULL,
                    repo_name TEXT NOT NULL,
                    repo_ref TEXT NOT NULL,
                    chunk_id TEXT NOT NULL,
                    content_hash TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    language TEXT NOT NULL,
                    chunk_type TEXT NOT NULL,
                    symbol_name TEXT,
                    parent_symbol TEXT,
                    start_line INTEGER NOT NULL,
                    end_line INTEGER NOT NULL,
                    model_name TEXT NOT NULL,
                    dimensions INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    source_code TEXT DEFAULT '',
                    UNIQUE(repo_owner, repo_name, chunk_id, model_name)
                );
            """)
            conn.execute("""
                CREATE INDEX IF NOT EXISTS idx_vm_repo
                ON vector_metadata (repo_owner, repo_name);
            """)
            conn.execute("""
                CREATE INDEX IF NOT EXISTS idx_vm_content_hash
                ON vector_metadata (content_hash);
            """)

            conn.execute("""
                CREATE TABLE IF NOT EXISTS repository_analyses (
                    repo_owner TEXT NOT NULL,
                    repo_name TEXT NOT NULL,
                    branch TEXT NOT NULL,
                    analysis_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (repo_owner, repo_name, branch)
                );
            """)

            conn.execute("""
                CREATE TABLE IF NOT EXISTS repository_architectures (
                    repo_owner TEXT NOT NULL,
                    repo_name TEXT NOT NULL,
                    branch TEXT NOT NULL,
                    diagram_type TEXT NOT NULL DEFAULT 'system',
                    architecture_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (repo_owner, repo_name, branch, diagram_type)
                );
            """)

            # Safe schema migration: add diagram_type PK to existing repository_architectures
            cur = conn.cursor()
            cur.execute("PRAGMA table_info(repository_architectures);")
            arch_cols = [col["name"] for col in cur.fetchall()]
            if arch_cols and "diagram_type" not in arch_cols:
                conn.execute("""
                    CREATE TABLE repository_architectures_new (
                        repo_owner TEXT NOT NULL,
                        repo_name TEXT NOT NULL,
                        branch TEXT NOT NULL,
                        diagram_type TEXT NOT NULL DEFAULT 'system',
                        architecture_json TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        PRIMARY KEY (repo_owner, repo_name, branch, diagram_type)
                    );
                """)
                conn.execute("""
                    INSERT INTO repository_architectures_new (
                        repo_owner, repo_name, branch, diagram_type, architecture_json, updated_at
                    )
                    SELECT repo_owner, repo_name, branch, 'system', architecture_json, updated_at
                    FROM repository_architectures;
                """)
                conn.execute("DROP TABLE repository_architectures;")
                conn.execute("ALTER TABLE repository_architectures_new RENAME TO repository_architectures;")
                logger.info("Migrated repository_architectures schema: added diagram_type primary key.")

            # Safe schema migration: check if source_code column exists in existing database
            cur.execute("PRAGMA table_info(vector_metadata);")
            columns = [col["name"] for col in cur.fetchall()]
            if "source_code" not in columns:
                conn.execute("ALTER TABLE vector_metadata ADD COLUMN source_code TEXT DEFAULT '';")
                logger.info("Migrated vector_metadata schema: added source_code column.")

            conn.commit()

    # ------------------------------------------------------------------
    # Index Management & Persistence
    # ------------------------------------------------------------------

    @staticmethod
    def _sanitize_key(key: str) -> str:
        """Convert repository or model names into filesystem-safe strings."""
        return re.sub(r"[^a-zA-Z0-9_\-\.]", "_", key)

    def _get_index_dir(self, repo_owner: str, repo_name: str) -> Path:
        """Directory path for a specific repository's vector index."""
        repo_key = f"{self._sanitize_key(repo_owner.lower())}__{self._sanitize_key(repo_name.lower())}"
        path = self.storage_dir / "indexes" / repo_key
        path.mkdir(parents=True, exist_ok=True)
        return path

    def _get_index_file_path(self, repo_owner: str, repo_name: str, model_name: Optional[str] = None, dim: Optional[int] = None) -> Path:
        """File path for a repository's FAISS index."""
        m_name = model_name or self.model_name
        d = dim or self.dimension
        model_key = self._sanitize_key(m_name)
        idx_dir = self._get_index_dir(repo_owner, repo_name)
        return idx_dir / f"index_{model_key}_{d}.faiss"

    def _get_index_cache_key(self, repo_owner: str, repo_name: str, model_name: Optional[str] = None, dim: Optional[int] = None) -> str:
        m_name = model_name or self.model_name
        d = dim or self.dimension
        return f"{repo_owner.lower()}/{repo_name.lower()}:{m_name}:{d}"

    def get_or_create_index(
        self,
        repo_owner: str,
        repo_name: str,
        model_name: Optional[str] = None,
        dim: Optional[int] = None,
    ) -> faiss.IndexIDMap2:
        """
        Thread-safe retrieval or creation of a FAISS IndexIDMap2(IndexFlatIP).
        Loads from disk if available; creates a new empty index otherwise.
        """
        m_name = model_name or self.model_name
        d = dim or self.dimension
        cache_key = self._get_index_cache_key(repo_owner, repo_name, m_name, d)

        with self._indices_lock:
            if cache_key in self._indices:
                return self._indices[cache_key]

            file_path = self._get_index_file_path(repo_owner, repo_name, m_name, d)
            if file_path.exists():
                try:
                    logger.info("Loading FAISS index from %s", file_path)
                    raw_index = faiss.read_index(str(file_path))
                    # Ensure loaded index is an IndexIDMap2
                    if isinstance(raw_index, faiss.IndexIDMap2):
                        index = raw_index
                    else:
                        index = faiss.IndexIDMap2(raw_index)
                    self._indices[cache_key] = index
                    return index
                except Exception as exc:
                    logger.warning("Failed to load FAISS index at %s: %s. Creating new index.", file_path, exc)

            # Create new empty inner product index with ID mapping
            logger.info("Creating new FAISS IndexIDMap2(IndexFlatIP(%d)) for %s", d, cache_key)
            flat_index = faiss.IndexFlatIP(d)
            index = faiss.IndexIDMap2(flat_index)
            self._indices[cache_key] = index
            return index

    def _persist_index(
        self,
        repo_owner: str,
        repo_name: str,
        model_name: Optional[str] = None,
        dim: Optional[int] = None,
    ) -> None:
        """Atomically persist in-memory FAISS index to disk."""
        m_name = model_name or self.model_name
        d = dim or self.dimension
        cache_key = self._get_index_cache_key(repo_owner, repo_name, m_name, d)

        with self._indices_lock:
            index = self._indices.get(cache_key)
            if index is None:
                return

            file_path = self._get_index_file_path(repo_owner, repo_name, m_name, d)
            tmp_path = file_path.with_suffix(".faiss.tmp")

            try:
                faiss.write_index(index, str(tmp_path))
                # Atomic file replacement
                os.replace(str(tmp_path), str(file_path))
                logger.debug("Successfully saved FAISS index to %s (ntotal=%d)", file_path, index.ntotal)
            except Exception as exc:
                if tmp_path.exists():
                    tmp_path.unlink(missing_ok=True)
                logger.error("Failed to persist FAISS index to %s: %s", file_path, exc)
                raise

    # ------------------------------------------------------------------
    # Vector Validation
    # ------------------------------------------------------------------

    @staticmethod
    def validate_vector(vector: Any, expected_dim: int) -> np.ndarray:
        """
        Validates that a vector is a 1D numeric array of length expected_dim
        containing finite numbers (no NaN, no Inf). Returns float32 numpy array.
        """
        if vector is None:
            raise VectorValidationError("Vector cannot be None.")

        if not isinstance(vector, (list, tuple, np.ndarray)):
            raise VectorValidationError(f"Invalid vector type: {type(vector).__name__}")

        try:
            arr = np.array(vector, dtype=np.float32)
        except (ValueError, TypeError) as exc:
            raise VectorValidationError(f"Could not convert vector to float32: {exc}") from exc

        if arr.ndim != 1:
            raise VectorValidationError(f"Expected 1D vector, got {arr.ndim}D array with shape {arr.shape}")

        if arr.shape[0] != expected_dim:
            raise VectorValidationError(f"Expected {expected_dim} dimensions, got {arr.shape[0]}")

        if not np.all(np.isfinite(arr)):
            if np.isnan(arr).any():
                raise VectorValidationError("Vector contains NaN values.")
            if np.isinf(arr).any():
                raise VectorValidationError("Vector contains Infinite values.")
            raise VectorValidationError("Vector contains non-finite values.")

        return arr

    # ------------------------------------------------------------------
    # Core Operations: Store, Retrieve, Delete
    # ------------------------------------------------------------------

    async def store_vectors(
        self,
        repo_owner: str,
        repo_name: str,
        repo_ref: str,
        embeddings: List[ChunkEmbedding],
        chunks: List[CodeChunk],
        model_name: Optional[str] = None,
        dim: Optional[int] = None,
    ) -> StoreVectorsStats:
        """
        Asynchronously store or update embeddings and chunk metadata.
        Runs heavy computation and I/O off the event loop.
        """
        return await asyncio.to_thread(
            self._store_vectors_sync,
            repo_owner,
            repo_name,
            repo_ref,
            embeddings,
            chunks,
            model_name,
            dim,
        )

    def _store_vectors_sync(
        self,
        repo_owner: str,
        repo_name: str,
        repo_ref: str,
        embeddings: List[ChunkEmbedding],
        chunks: List[CodeChunk],
        model_name: Optional[str] = None,
        dim: Optional[int] = None,
    ) -> StoreVectorsStats:
        """Synchronous implementation of vector and metadata storage."""
        t0 = time.perf_counter()
        m_name = model_name or self.model_name
        d = dim or self.dimension
        repo_id = f"{repo_owner}/{repo_name}"

        stats = StoreVectorsStats(
            total_chunks=len(chunks),
            new_vectors_inserted=0,
            existing_vectors_updated=0,
            unchanged_vectors_skipped=0,
            failed_vectors=0,
            total_vectors_stored=0,
            repository_identifier=repo_id,
            model_name=m_name,
            embedding_dimensions=d,
            processing_time_ms=0.0,
        )

        if not chunks or not embeddings:
            index = self.get_or_create_index(repo_owner, repo_name, m_name, d)
            stats.total_vectors_stored = index.ntotal
            stats.processing_time_ms = round((time.perf_counter() - t0) * 1000, 2)
            return stats

        # Map chunks by chunk_id
        chunk_map: Dict[str, CodeChunk] = {c.chunk_id: c for c in chunks}
        index = self.get_or_create_index(repo_owner, repo_name, m_name, d)

        # Vectors to insert/update: lists of (vector_id, validated_vector)
        to_add_ids: List[int] = []
        to_add_vectors: List[np.ndarray] = []
        to_remove_ids: List[int] = []

        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()

        with self._db_lock, self._get_connection() as conn:
            cur = conn.cursor()

            for emb in embeddings:
                chunk = chunk_map.get(emb.chunk_id)
                if not chunk:
                    stats.failed_vectors += 1
                    continue

                # 1. Validate vector
                try:
                    vec_arr = self.validate_vector(emb.embedding, d)
                except VectorValidationError as val_err:
                    logger.warning("Vector validation failed for chunk %s: %s", emb.chunk_id, val_err)
                    stats.failed_vectors += 1
                    continue

                # 2. Query SQLite for existing chunk record
                cur.execute(
                    """
                    SELECT vector_id, content_hash, source_code
                    FROM vector_metadata
                    WHERE repo_owner = ? AND repo_name = ? AND chunk_id = ? AND model_name = ?;
                    """,
                    (repo_owner, repo_name, chunk.chunk_id, m_name),
                )
                row = cur.fetchone()

                chunk_src = getattr(chunk, "source_code", None) or ""

                if row is not None:
                    existing_vector_id = row["vector_id"]
                    existing_hash = row["content_hash"]
                    existing_src = row["source_code"] if "source_code" in row.keys() else ""

                    if existing_hash == chunk.content_hash:
                        # Identical code chunk -> check if we need to backfill source_code
                        if (not existing_src or not existing_src.strip()) and chunk_src.strip():
                            cur.execute(
                                """
                                UPDATE vector_metadata
                                SET source_code = ?, updated_at = ?
                                WHERE vector_id = ?;
                                """,
                                (chunk_src, now_iso, existing_vector_id),
                            )
                            logger.debug("Backfilled source_code for vector_id %s (%s)", existing_vector_id, chunk.chunk_id)
                        stats.unchanged_vectors_skipped += 1
                        continue

                    # Code modified -> update vector and metadata
                    to_remove_ids.append(existing_vector_id)
                    to_add_ids.append(existing_vector_id)
                    to_add_vectors.append(vec_arr)

                    cur.execute(
                        """
                        UPDATE vector_metadata
                        SET content_hash = ?, repo_ref = ?, file_path = ?, language = ?,
                            chunk_type = ?, symbol_name = ?, parent_symbol = ?,
                            start_line = ?, end_line = ?, updated_at = ?, source_code = ?
                        WHERE vector_id = ?;
                        """,
                        (
                            chunk.content_hash,
                            repo_ref,
                            chunk.file_path,
                            chunk.language,
                            chunk.chunk_type,
                            chunk.symbol_name,
                            chunk.parent_symbol,
                            chunk.start_line,
                            chunk.end_line,
                            now_iso,
                            chunk_src,
                            existing_vector_id,
                        ),
                    )
                    stats.existing_vectors_updated += 1
                else:
                    # New chunk -> insert record to generate new vector_id
                    cur.execute(
                        """
                        INSERT INTO vector_metadata (
                            repo_owner, repo_name, repo_ref, chunk_id, content_hash,
                            file_path, language, chunk_type, symbol_name, parent_symbol,
                            start_line, end_line, model_name, dimensions,
                            created_at, updated_at, source_code
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                        """,
                        (
                            repo_owner,
                            repo_name,
                            repo_ref,
                            chunk.chunk_id,
                            chunk.content_hash,
                            chunk.file_path,
                            chunk.language,
                            chunk.chunk_type,
                            chunk.symbol_name,
                            chunk.parent_symbol,
                            chunk.start_line,
                            chunk.end_line,
                            m_name,
                            d,
                            now_iso,
                            now_iso,
                            chunk_src,
                        ),
                    )
                    new_vector_id = cur.lastrowid
                    to_add_ids.append(new_vector_id)
                    to_add_vectors.append(vec_arr)
                    stats.new_vectors_inserted += 1

            # 3. Synchronize with FAISS index
            with self._indices_lock:
                if to_remove_ids:
                    remove_arr = np.array(to_remove_ids, dtype=np.int64)
                    index.remove_ids(remove_arr)

                if to_add_ids and to_add_vectors:
                    add_ids_arr = np.array(to_add_ids, dtype=np.int64)
                    add_vecs_arr = np.vstack(to_add_vectors).astype(np.float32)
                    index.add_with_ids(add_vecs_arr, add_ids_arr)

            # Commit SQLite transaction
            conn.commit()

        # 4. Persist updated index to disk
        if to_remove_ids or to_add_ids:
            self._persist_index(repo_owner, repo_name, m_name, d)

        with self._indices_lock:
            stats.total_vectors_stored = index.ntotal
        stats.processing_time_ms = round((time.perf_counter() - t0) * 1000, 2)
        return stats

    def get_vector_by_id(
        self,
        repo_owner: str,
        repo_name: str,
        vector_id: int,
        model_name: Optional[str] = None,
        dim: Optional[int] = None,
    ) -> Optional[np.ndarray]:
        """
        Reconstruct and return the stored vector array for a specific vector ID.
        Returns None if not found or if the index cannot reconstruct it.
        """
        m_name = model_name or self.model_name
        d = dim or self.dimension
        index = self.get_or_create_index(repo_owner, repo_name, m_name, d)

        try:
            with self._indices_lock:
                vec = index.reconstruct(int(vector_id))
            return np.array(vec, dtype=np.float32)
        except Exception:
            return None

    def get_metadata_by_id(self, vector_id: int) -> Optional[Dict[str, Any]]:
        """Retrieve chunk metadata associated with a given vector_id."""
        with self._db_lock, self._get_connection() as conn:
            cur = conn.cursor()
            cur.execute("SELECT * FROM vector_metadata WHERE vector_id = ?;", (vector_id,))
            row = cur.fetchone()
            if row is None:
                return None
            return dict(row)

    def search_vectors(
        self,
        repo_owner: str,
        repo_name: str,
        query_vector: Sequence[float],
        top_k: int = 10,
        min_similarity: float = 0.0,
        file_path_filter: Optional[str] = None,
        language_filter: Optional[str] = None,
        model_name: Optional[str] = None,
        dim: Optional[int] = None,
    ) -> List[Tuple[float, Dict[str, Any]]]:
        """
        Executes inner-product vector similarity search over a repository's FAISS index.
        Applies metadata filtering and returns top-k matching chunk metadata dictionaries
        sorted by descending similarity score.
        """
        m_name = model_name or self.model_name
        d = dim or self.dimension

        # 1. Validate query vector
        q_arr = self.validate_vector(query_vector, d)
        norm = float(np.linalg.norm(q_arr))
        if norm > 1e-12:
            q_arr = (q_arr / norm).astype(np.float32)
        else:
            raise VectorValidationError("Query vector cannot be all zeros.")

        # 2. Check if repository index exists and contains vectors
        file_path = self._get_index_file_path(repo_owner, repo_name, m_name, d)
        cache_key = self._get_index_cache_key(repo_owner, repo_name, m_name, d)

        with self._indices_lock:
            has_cached = cache_key in self._indices and self._indices[cache_key].ntotal > 0

        if not file_path.exists() and not has_cached:
            raise RepositoryNotIndexedError(
                f"Repository '{repo_owner}/{repo_name}' has no indexed vectors. Please index or store vectors first."
            )

        with self._indices_lock:
            index = self.get_or_create_index(repo_owner, repo_name, m_name, d)
            if index.ntotal == 0:
                raise RepositoryNotIndexedError(
                    f"Repository '{repo_owner}/{repo_name}' has no indexed vectors. Please index or store vectors first."
                )

            # 3. Determine fetch depth (over-fetch if filtering is requested)
            has_filter = bool(
                (file_path_filter and file_path_filter.strip()) or
                (language_filter and language_filter.strip())
            )
            if has_filter:
                fetch_k = min(index.ntotal, max(top_k * 5, 50))
            else:
                fetch_k = min(index.ntotal, top_k)

            # 4. Search FAISS index
            distances, ids = index.search(q_arr.reshape(1, -1), fetch_k)

        # 5. Filter out sentinel IDs (-1) and clamp scores
        valid_matches: List[Tuple[int, float]] = []
        for score, vec_id in zip(distances[0], ids[0]):
            if vec_id == -1:
                continue
            # Clamp similarity score to [-1.0, 1.0] for floating point safety
            clamped_score = max(-1.0, min(1.0, float(score)))
            valid_matches.append((int(vec_id), clamped_score))

        if not valid_matches:
            return []

        # 6. Fetch matching rows from SQLite vector_metadata in a single batched query
        id_to_score = {vec_id: score for vec_id, score in valid_matches}
        vec_ids = list(id_to_score.keys())

        placeholders = ",".join("?" for _ in vec_ids)
        query_sql = f"SELECT * FROM vector_metadata WHERE vector_id IN ({placeholders});"

        with self._db_lock, self._get_connection() as conn:
            cur = conn.cursor()
            cur.execute(query_sql, vec_ids)
            rows = cur.fetchall()

        results: List[Tuple[float, Dict[str, Any]]] = []
        clean_path_filter = file_path_filter.strip().lower() if file_path_filter and file_path_filter.strip() else None
        clean_lang_filter = language_filter.strip().lower() if language_filter and language_filter.strip() else None

        for row in rows:
            meta = dict(row)
            v_id = meta["vector_id"]
            score = id_to_score.get(v_id, 0.0)

            # Filter by min_similarity
            if score < min_similarity:
                continue

            # Substring case-insensitive match on file_path
            if clean_path_filter and clean_path_filter not in meta["file_path"].lower():
                continue

            # Exact case-insensitive match on language
            if clean_lang_filter and clean_lang_filter != meta["language"].lower():
                continue

            results.append((score, meta))

        # 7. Sort descending by similarity score and truncate to top_k
        results.sort(key=lambda x: x[0], reverse=True)
        return results[:top_k]

    def delete_repository_vectors(
        self,
        repo_owner: str,
        repo_name: str,
        model_name: Optional[str] = None,
        dim: Optional[int] = None,
    ) -> int:
        """
        Deletes all stored vectors and SQLite metadata for the specified repository.
        Removes the FAISS index file on disk and resets in-memory index.
        Returns the number of deleted vectors.
        """
        m_name = model_name or self.model_name
        d = dim or self.dimension
        cache_key = self._get_index_cache_key(repo_owner, repo_name, m_name, d)
        deleted_count = 0

        # 1. Delete rows from SQLite
        with self._db_lock, self._get_connection() as conn:
            cur = conn.cursor()
            cur.execute(
                """
                SELECT COUNT(*) as cnt
                FROM vector_metadata
                WHERE repo_owner = ? AND repo_name = ? AND model_name = ?;
                """,
                (repo_owner, repo_name, m_name),
            )
            deleted_count = cur.fetchone()["cnt"]

            cur.execute(
                """
                DELETE FROM vector_metadata
                WHERE repo_owner = ? AND repo_name = ? AND model_name = ?;
                """,
                (repo_owner, repo_name, m_name),
            )
            conn.commit()

        # 2. Reset in-memory index and delete FAISS file
        with self._indices_lock:
            if cache_key in self._indices:
                del self._indices[cache_key]

            file_path = self._get_index_file_path(repo_owner, repo_name, m_name, d)
            if file_path.exists():
                file_path.unlink(missing_ok=True)

            # Also check if directory is empty
            idx_dir = self._get_index_dir(repo_owner, repo_name)
            if idx_dir.exists() and not any(idx_dir.iterdir()):
                shutil.rmtree(idx_dir, ignore_errors=True)

        logger.info("Deleted %d vectors for %s/%s (%s)", deleted_count, repo_owner, repo_name, m_name)
        return deleted_count

    def prune_stale_chunks(
        self,
        repo_owner: str,
        repo_name: str,
        active_chunk_ids: set[str],
        model_name: Optional[str] = None,
        dim: Optional[int] = None,
    ) -> int:
        """
        Remove stale vectors for (repo_owner, repo_name, model_name) whose
        chunk_id is not in active_chunk_ids. Keeps unchanged chunks intact.
        """
        m_name = model_name or self.model_name
        d = dim or self.dimension

        with self._db_lock, self._get_connection() as conn:
            cur = conn.cursor()
            cur.execute(
                """
                SELECT vector_id, chunk_id
                FROM vector_metadata
                WHERE repo_owner = ? AND repo_name = ? AND model_name = ?;
                """,
                (repo_owner, repo_name, m_name),
            )
            rows = cur.fetchall()
            stale_ids = [
                int(row["vector_id"])
                for row in rows
                if row["chunk_id"] not in active_chunk_ids
            ]

            if not stale_ids:
                return 0

            with self._indices_lock:
                index = self.get_or_create_index(repo_owner, repo_name, m_name, d)
                index.remove_ids(np.array(stale_ids, dtype=np.int64))

            placeholders = ",".join("?" for _ in stale_ids)
            cur.execute(
                f"DELETE FROM vector_metadata WHERE vector_id IN ({placeholders});",
                stale_ids,
            )
            conn.commit()

        self._persist_index(repo_owner, repo_name, m_name, d)
        logger.info(
            "Pruned %d stale vectors for %s/%s (%s)",
            len(stale_ids),
            repo_owner,
            repo_name,
            m_name,
        )
        return len(stale_ids)

    # ------------------------------------------------------------------
    # Repository AST Analysis & Architecture Caches (Phase 8A)
    # ------------------------------------------------------------------

    def get_cached_analysis(
        self,
        repo_owner: str,
        repo_name: str,
        branch: str,
    ) -> Optional[Dict[str, Any]]:
        """Retrieve cached AnalyzeRepoResponse dict for (repo_owner, repo_name, branch)."""
        with self._db_lock, self._get_connection() as conn:
            cur = conn.cursor()
            cur.execute(
                """
                SELECT analysis_json
                FROM repository_analyses
                WHERE repo_owner = ? AND repo_name = ? AND branch = ?;
                """,
                (repo_owner.lower(), repo_name.lower(), branch),
            )
            row = cur.fetchone()
            if row is None:
                return None
            try:
                return json.loads(row["analysis_json"])
            except Exception:
                return None

    def save_cached_analysis(
        self,
        repo_owner: str,
        repo_name: str,
        branch: str,
        analysis_data: Dict[str, Any],
    ) -> None:
        """Persist AnalyzeRepoResponse dict for (repo_owner, repo_name, branch)."""
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
        payload_json = json.dumps(analysis_data)
        with self._db_lock, self._get_connection() as conn:
            conn.execute(
                """
                INSERT INTO repository_analyses (
                    repo_owner, repo_name, branch, analysis_json, updated_at
                ) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(repo_owner, repo_name, branch) DO UPDATE SET
                    analysis_json = excluded.analysis_json,
                    updated_at = excluded.updated_at;
                """,
                (repo_owner.lower(), repo_name.lower(), branch, payload_json, now_iso),
            )
            conn.commit()

    def get_cached_architecture(
        self,
        repo_owner: str,
        repo_name: str,
        branch: str,
        diagram_type: str = "system",
    ) -> Optional[Dict[str, Any]]:
        """Retrieve cached architecture JSON dict for (repo_owner, repo_name, branch, diagram_type)."""
        with self._db_lock, self._get_connection() as conn:
            cur = conn.cursor()
            cur.execute(
                """
                SELECT architecture_json
                FROM repository_architectures
                WHERE repo_owner = ? AND repo_name = ? AND branch = ? AND diagram_type = ?;
                """,
                (repo_owner.lower(), repo_name.lower(), branch, diagram_type),
            )
            row = cur.fetchone()
            if row is None:
                return None
            try:
                return json.loads(row["architecture_json"])
            except Exception:
                return None

    def save_cached_architecture(
        self,
        repo_owner: str,
        repo_name: str,
        branch: str,
        architecture_data: Dict[str, Any],
        diagram_type: str = "system",
    ) -> None:
        """Persist architecture JSON dict for (repo_owner, repo_name, branch, diagram_type)."""
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
        payload_json = json.dumps(architecture_data)
        with self._db_lock, self._get_connection() as conn:
            conn.execute(
                """
                INSERT INTO repository_architectures (
                    repo_owner, repo_name, branch, diagram_type, architecture_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(repo_owner, repo_name, branch, diagram_type) DO UPDATE SET
                    architecture_json = excluded.architecture_json,
                    updated_at = excluded.updated_at;
                """,
                (repo_owner.lower(), repo_name.lower(), branch, diagram_type, payload_json, now_iso),
            )
            conn.commit()

    def get_stats(
        self,
        repo_owner: Optional[str] = None,
        repo_name: Optional[str] = None,
    ) -> VectorStatsResponse:
        """
        Returns comprehensive vector storage statistics across all repositories
        or for a specific target repository.
        """
        with self._db_lock, self._get_connection() as conn:
            cur = conn.cursor()

            # Global or specific counts
            if repo_owner and repo_name:
                cur.execute(
                    """
                    SELECT repo_owner, repo_name, repo_ref, model_name, dimensions,
                           COUNT(*) as total_vectors, MAX(updated_at) as last_updated
                    FROM vector_metadata
                    WHERE repo_owner = ? AND repo_name = ?
                    GROUP BY repo_owner, repo_name, model_name, dimensions;
                    """,
                    (repo_owner, repo_name),
                )
            else:
                cur.execute(
                    """
                    SELECT repo_owner, repo_name, repo_ref, model_name, dimensions,
                           COUNT(*) as total_vectors, MAX(updated_at) as last_updated
                    FROM vector_metadata
                    GROUP BY repo_owner, repo_name, model_name, dimensions;
                    """
                )

            rows = cur.fetchall()

            repositories: List[RepositoryVectorInfo] = []
            total_vectors = 0

            for r in rows:
                owner = r["repo_owner"]
                name = r["repo_name"]
                cnt = r["total_vectors"]
                total_vectors += cnt
                repositories.append(
                    RepositoryVectorInfo(
                        repository_identifier=f"{owner}/{name}",
                        owner=owner,
                        repo=name,
                        ref=r["repo_ref"],
                        total_vectors=cnt,
                        model_name=r["model_name"],
                        dimensions=r["dimensions"],
                        last_updated=r["last_updated"],
                    )
                )

            return VectorStatsResponse(
                total_vectors=total_vectors,
                repository_count=len(repositories),
                repositories=repositories,
                model_name=self.model_name,
                embedding_dimensions=self.dimension,
                index_type="IndexIDMap2(IndexFlatIP)",
                storage_dir=str(self.storage_dir),
            )

