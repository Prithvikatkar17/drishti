"""
embedding_service.py
====================
Local embedding generation service for DRISHTI (Phase 5B).

Uses jinaai/jina-embeddings-v2-base-code:
  - 768-dimensional normalized vectors.
  - Up to 8192 tokens input sequence.
  - Local execution on CPU (or configured device).
  - Lazy loading: model is loaded on-demand, never at startup.
  - Reuses a single shared model instance across requests.
  - Batch inference with asyncio thread offloading.
  - Full integration with EmbeddingCacheService using Phase 5A content_hash.
  - Safe error handling and partial failure tolerance.
"""
from __future__ import annotations

import asyncio
import logging
import math
import threading
import time
from typing import Any, List, Optional, Sequence, Tuple

import numpy as np

from app.config import settings
from app.models.repository import (
    ChunkEmbedding,
    CodeChunk,
    EmbeddingStats,
)
from app.services.embedding_cache_service import EmbeddingCacheService

logger = logging.getLogger(__name__)


class ModelLoadingError(Exception):
    """Raised when the embedding model cannot be loaded."""
    pass


class EmbeddingService:
    """
    Generates local vector embeddings for code chunks using the Jina Code model.
    """

    # Class-level shared model cache to prevent repeated loading across service instances
    _shared_model: Optional[Any] = None
    _shared_model_name: Optional[str] = None
    _model_lock = threading.Lock()

    def __init__(
        self,
        model_name: Optional[str] = None,
        dimensions: Optional[int] = None,
        device: Optional[str] = None,
        batch_size: Optional[int] = None,
        cache_service: Optional[EmbeddingCacheService] = None,
    ) -> None:
        self.model_name = model_name or getattr(settings, "EMBEDDING_MODEL_NAME", "jinaai/jina-embeddings-v2-base-code")
        self.dimensions = dimensions or getattr(settings, "EMBEDDING_DIMENSION", 768)
        self.device = device or getattr(settings, "EMBEDDING_DEVICE", "cpu")
        self.batch_size = batch_size or getattr(settings, "EMBEDDING_BATCH_SIZE", 8)
        self.cache = cache_service or EmbeddingCacheService()

    # ------------------------------------------------------------------
    # Model Lifecycle
    # ------------------------------------------------------------------

    def is_model_loaded(self) -> bool:
        """Check if the shared model is currently loaded in memory."""
        return EmbeddingService._shared_model is not None and EmbeddingService._shared_model_name == self.model_name

    def get_model(self) -> Any:
        """
        Lazily load and return the shared embedding model instance.
        Thread-safe singleton pattern.
        """
        if self.is_model_loaded():
            return EmbeddingService._shared_model

        with EmbeddingService._model_lock:
            # Double-check lock
            if EmbeddingService._shared_model is not None and EmbeddingService._shared_model_name == self.model_name:
                return EmbeddingService._shared_model

            logger.info(
                "Loading embedding model '%s' on device '%s' (trust_remote_code=True)...",
                self.model_name,
                self.device,
            )
            try:
                import torch
                if self.device == "cpu":
                    torch.set_num_threads(4)

                from transformers import AutoModel

                model = AutoModel.from_pretrained(
                    self.model_name,
                    trust_remote_code=True,
                )
                if hasattr(model, "to"):
                    model = model.to(self.device)
                if hasattr(model, "eval"):
                    model.eval()

                EmbeddingService._shared_model = model
                EmbeddingService._shared_model_name = self.model_name
                logger.info("Successfully loaded embedding model '%s'.", self.model_name)
                return EmbeddingService._shared_model
            except Exception as exc:
                logger.error("Failed to load embedding model '%s': %s", self.model_name, exc, exc_info=True)
                raise ModelLoadingError(f"Could not load embedding model '{self.model_name}': {str(exc)}") from exc

    @classmethod
    def set_shared_model_for_testing(cls, model: Any, model_name: str) -> None:
        """Inject a test/mock model instance."""
        with cls._model_lock:
            cls._shared_model = model
            cls._shared_model_name = model_name

    @classmethod
    def reset_shared_model(cls) -> None:
        """Clear cached model instance."""
        with cls._model_lock:
            cls._shared_model = None
            cls._shared_model_name = None

    # ------------------------------------------------------------------
    # Public Embedding API
    # ------------------------------------------------------------------

    async def embed_chunks(
        self,
        chunks: List[CodeChunk],
    ) -> Tuple[List[ChunkEmbedding], EmbeddingStats]:
        """
        Generate embeddings for a list of code chunks asynchronously.
        Uses cached vectors where available and runs batched inference in a background thread.

        Parameters
        ----------
        chunks:
            List of CodeChunk objects produced by Phase 5A chunking service.

        Returns
        -------
        Tuple of (List of ChunkEmbedding, EmbeddingStats).
        """
        t0 = time.perf_counter()

        if not chunks:
            stats = EmbeddingStats(
                total_chunks=0,
                successful_embeddings=0,
                failed_chunks=0,
                cache_hits=0,
                cache_misses=0,
                model_name=self.model_name,
                embedding_dimensions=self.dimensions,
                processing_time_ms=0.0,
            )
            return [], stats

        # Run CPU-bound batch processing in a thread pool to avoid blocking the event loop
        embeddings, stats = await asyncio.to_thread(self._process_chunks_sync, chunks)

        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        stats.processing_time_ms = elapsed_ms
        return embeddings, stats

    async def embed_query(self, query_text: str) -> List[float]:
        """
        Generates a normalized embedding vector for a single query text asynchronously.
        Executes model inference off the main event loop via asyncio.to_thread.
        """
        if query_text is None:
            raise ValueError("Query text cannot be None.")
        clean_query = query_text.strip()
        if not clean_query:
            raise ValueError("Query text cannot be empty or whitespace.")

        vector = await asyncio.to_thread(self._embed_single_text_sync, clean_query)
        return vector

    def _embed_single_text_sync(self, text: str) -> List[float]:
        """Synchronously encode and normalize a single text string."""
        model = self.get_model()
        vectors = self._encode_batch(model, [text])
        if not vectors or len(vectors) != 1:
            raise ModelLoadingError("Model failed to produce embedding for query text.")
        raw_vec = vectors[0]
        norm_vec = self.normalize_vector(raw_vec)
        if len(norm_vec) != self.dimensions:
            raise ValueError(f"Expected {self.dimensions} dimensions, got {len(norm_vec)}")
        if not all(math.isfinite(x) for x in norm_vec):
            raise ValueError("Embedding vector contains non-finite values.")
        return norm_vec

    def _process_chunks_sync(
        self,
        chunks: List[CodeChunk],
    ) -> Tuple[List[ChunkEmbedding], EmbeddingStats]:
        """Synchronous batch processing and cache coordination."""
        total_chunks = len(chunks)
        results: List[Optional[ChunkEmbedding]] = [None] * total_chunks

        cache_hits = 0
        cache_misses = 0
        failed_count = 0

        # Indices and items needing model inference
        pending_indices: List[int] = []
        pending_texts: List[str] = []

        # 1. Check cache for each chunk
        for i, chunk in enumerate(chunks):
            # Check cache with (model_name, content_hash)
            cached_vector = self.cache.get(self.model_name, chunk.content_hash)
            if cached_vector is not None:
                cache_hits += 1
                results[i] = self._create_chunk_embedding(chunk, cached_vector)
            else:
                cache_misses += 1
                source = chunk.source_code if chunk.source_code and chunk.source_code.strip() else ""
                pending_indices.append(i)
                pending_texts.append(source)

        # 2. Run batched model inference for cache misses
        if pending_indices:
            model = self.get_model()

            # Process in batches
            for b_start in range(0, len(pending_indices), self.batch_size):
                b_end = min(b_start + self.batch_size, len(pending_indices))
                batch_idxs = pending_indices[b_start:b_end]
                batch_texts = pending_texts[b_start:b_end]

                try:
                    batch_vectors = self._encode_batch(model, batch_texts)
                    for idx, vec in zip(batch_idxs, batch_vectors):
                        chunk = chunks[idx]
                        norm_vec = self.normalize_vector(vec)
                        # Store in cache
                        self.cache.set(self.model_name, chunk.content_hash, norm_vec)
                        results[idx] = self._create_chunk_embedding(chunk, norm_vec)
                except Exception as exc:
                    logger.warning("Batch encoding failed for %d chunks: %s", len(batch_idxs), exc)
                    # Attempt individual fallback for chunks in this batch
                    for idx in batch_idxs:
                        try:
                            single_vec = self._encode_batch(model, [chunks[idx].source_code])[0]
                            norm_vec = self.normalize_vector(single_vec)
                            self.cache.set(self.model_name, chunks[idx].content_hash, norm_vec)
                            results[idx] = self._create_chunk_embedding(chunks[idx], norm_vec)
                        except Exception as inner_exc:
                            logger.error(
                                "Failed encoding individual chunk %s: %s",
                                chunks[idx].chunk_id,
                                inner_exc,
                            )
                            failed_count += 1

        # 3. Assemble final list of successful embeddings
        successful_embeddings: List[ChunkEmbedding] = [r for r in results if r is not None]
        successful_count = len(successful_embeddings)

        stats = EmbeddingStats(
            total_chunks=total_chunks,
            successful_embeddings=successful_count,
            failed_chunks=failed_count,
            cache_hits=cache_hits,
            cache_misses=cache_misses,
            model_name=self.model_name,
            embedding_dimensions=self.dimensions,
            processing_time_ms=0.0,
        )

        return successful_embeddings, stats

    # ------------------------------------------------------------------
    # Inference & Normalization Helpers
    # ------------------------------------------------------------------

    def _encode_batch(self, model: Any, texts: List[str]) -> List[List[float]]:
        """
        Executes model inference on a list of texts.
        Supports both Jina's model.encode() and standard Transformer models.
        """
        if not texts:
            return []

        # Handle empty/whitespace texts safely by passing fallback single space
        safe_texts = [t if t and t.strip() else " " for t in texts]

        # 1. Jina models have a direct .encode() method
        if hasattr(model, "encode"):
            try:
                raw_out = model.encode(safe_texts, max_length=512)
            except TypeError:
                raw_out = model.encode(safe_texts)

            if hasattr(raw_out, "cpu"):
                raw_out = raw_out.cpu().detach().numpy()
            elif isinstance(raw_out, (list, tuple)):
                raw_out = np.array(raw_out, dtype=np.float32)

            return [list(map(float, vec)) for vec in raw_out]

        # 2. Fallback for generic callable model or pipeline
        if callable(model):
            out = model(safe_texts)
            if hasattr(out, "cpu"):
                out = out.cpu().detach().numpy()
            return [list(map(float, vec)) for vec in out]

        raise ModelLoadingError("Loaded model does not provide an encode method or callable inference.")

    @staticmethod
    def normalize_vector(vector: Sequence[float]) -> List[float]:
        """
        Performs L2 normalization to ensure unit length ||v|| = 1.0.
        """
        arr = np.array(vector, dtype=np.float32)
        norm = np.linalg.norm(arr)
        if norm > 1e-12:
            arr = arr / norm
        else:
            # Handle all-zero vector gracefully
            arr = np.zeros_like(arr)
        return [float(x) for x in arr]

    def _create_chunk_embedding(self, chunk: CodeChunk, vector: List[float]) -> ChunkEmbedding:
        """Builds the ChunkEmbedding Pydantic model preserving chunk metadata."""
        return ChunkEmbedding(
            chunk_id=chunk.chunk_id,
            content_hash=chunk.content_hash,
            model_name=self.model_name,
            dimensions=len(vector),
            embedding=vector,
            normalized=True,
            file_path=chunk.file_path,
            language=chunk.language,
            chunk_type=chunk.chunk_type,
            symbol_name=chunk.symbol_name,
            parent_symbol=chunk.parent_symbol,
            start_line=chunk.start_line,
            end_line=chunk.end_line,
        )

