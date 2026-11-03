"""
test_embedding.py
=================
Comprehensive unit tests for Phase 5B Local Embedding Generation.
All model inference is mocked — no external downloads or model loading during tests.

Coverage:
  1. Correct embedding dimensions (768-D).
  2. Vector L2 normalization (norm == 1.0).
  3. Empty input handling (returns empty list without error).
  4. Batch processing (batches according to batch_size).
  5. Cache hits (content_hash matching reuses vector, skips model).
  6. Cache misses after source changes (new content_hash causes cache miss).
  7. Different models using separate cache entries.
  8. Invalid / empty source chunk handling.
  9. Model-loading error handling (raises ModelLoadingError gracefully).
  10. Partial failures (individual chunk failure does not crash whole batch).
  11. Cache service operations (size, has, clear).
"""
import hashlib
import math
from unittest.mock import MagicMock, patch
import numpy as np
import pytest

from app.models.repository import CodeChunk
from app.services.embedding_cache_service import EmbeddingCacheService
from app.services.embedding_service import EmbeddingService, ModelLoadingError


def _make_chunk(name: str, code: str, file_path: str = "app/main.py", occurrence: int = 0) -> CodeChunk:
    """Helper to build test CodeChunk with valid Phase 5A SHA-256 content_hash."""
    chash = hashlib.sha256(code.encode("utf-8")).hexdigest()
    cid_mat = f"owner/repo/{file_path}:function::{name}:{occurrence}"
    cid = f"chk_{hashlib.sha256(cid_mat.encode()).hexdigest()[:16]}"
    return CodeChunk(
        chunk_id=cid,
        repo_owner="owner",
        repo_name="repo",
        repo_ref="main",
        file_path=file_path,
        language="Python",
        chunk_type="function",
        symbol_name=name,
        parent_symbol=None,
        start_line=1,
        end_line=len(code.splitlines()) or 1,
        source_code=code,
        content_hash=chash,
    )


class DummyMockModel:
    """Deterministic mock model simulating Jina Code Embeddings."""

    def __init__(self, dim: int = 768) -> None:
        self.dim = dim
        self.call_count = 0
        self.last_texts = []

    def encode(self, texts, max_length=8192):
        self.call_count += 1
        self.last_texts = list(texts)
        res = []
        for text in texts:
            # Generate deterministic pseudo-vector based on text length and content
            seed = sum(ord(c) for c in text) if text else 1
            rng = np.random.RandomState(seed % (2**31 - 1))
            raw = rng.randn(self.dim).astype(np.float32)
            res.append(raw)
        return np.array(res, dtype=np.float32)


@pytest.fixture
def mock_model():
    return DummyMockModel(dim=768)


@pytest.fixture
def cache_service(tmp_path):
    # Use temporary sqlite/in-memory cache for isolation
    cache_dir = str(tmp_path / "embedding_cache")
    return EmbeddingCacheService(enabled=True, cache_dir=cache_dir)


@pytest.fixture
def embedding_service(mock_model, cache_service):
    EmbeddingService.reset_shared_model()
    svc = EmbeddingService(
        model_name="jinaai/jina-embeddings-v2-base-code",
        dimensions=768,
        batch_size=4,
        cache_service=cache_service,
    )
    EmbeddingService.set_shared_model_for_testing(mock_model, svc.model_name)
    yield svc
    EmbeddingService.reset_shared_model()


class TestEmbeddingService:

    @pytest.mark.asyncio
    async def test_embedding_dimensions(self, embedding_service):
        """1. Verify output vector dimension is exactly 768."""
        chunks = [
            _make_chunk("add", "def add(a, b): return a + b\n"),
            _make_chunk("sub", "def sub(a, b): return a - b\n"),
        ]
        embeddings, stats = await embedding_service.embed_chunks(chunks)

        assert len(embeddings) == 2
        assert stats.successful_embeddings == 2
        for emb in embeddings:
            assert len(emb.embedding) == 768
            assert emb.dimensions == 768
            assert emb.model_name == "jinaai/jina-embeddings-v2-base-code"

    @pytest.mark.asyncio
    async def test_vector_normalization(self, embedding_service):
        """2. Verify output vector is unit L2-normalized (norm == 1.0)."""
        chunk = _make_chunk("compute", "def compute(): return 42\n")
        embeddings, _ = await embedding_service.embed_chunks([chunk])

        assert len(embeddings) == 1
        vec = embeddings[0].embedding
        norm = math.sqrt(sum(x * x for x in vec))
        assert math.isclose(norm, 1.0, rel_tol=1e-5), f"Vector norm {norm} is not unit length."
        assert embeddings[0].normalized is True

    @pytest.mark.asyncio
    async def test_empty_input_handling(self, embedding_service, mock_model):
        """3. Verify empty input returns empty list and zero stats safely."""
        embeddings, stats = await embedding_service.embed_chunks([])

        assert embeddings == []
        assert stats.total_chunks == 0
        assert stats.successful_embeddings == 0
        assert stats.failed_chunks == 0
        assert stats.cache_hits == 0
        assert stats.cache_misses == 0
        # Model should not even be invoked
        assert mock_model.call_count == 0

    @pytest.mark.asyncio
    async def test_batch_processing(self, embedding_service, mock_model):
        """4. Verify batching slices items according to batch_size."""
        # 10 chunks with batch_size=4 => 3 batches (4 + 4 + 2)
        chunks = [
            _make_chunk(f"func_{i}", f"def func_{i}(): return {i}\n")
            for i in range(10)
        ]
        embeddings, stats = await embedding_service.embed_chunks(chunks)

        assert len(embeddings) == 10
        assert stats.successful_embeddings == 10
        assert stats.cache_misses == 10
        assert mock_model.call_count == 3  # ceil(10 / 4) = 3 batches

    @pytest.mark.asyncio
    async def test_cache_hits(self, embedding_service, mock_model):
        """5. Verify content_hash reuse results in 100% cache hits and skips model inference."""
        chunks = [
            _make_chunk("calc", "def calc(): return 100\n"),
            _make_chunk("render", "def render(): pass\n"),
        ]

        # First pass: Cache miss
        emb_1, stats_1 = await embedding_service.embed_chunks(chunks)
        assert stats_1.cache_hits == 0
        assert stats_1.cache_misses == 2
        assert mock_model.call_count == 1

        # Second pass: Cache hit
        emb_2, stats_2 = await embedding_service.embed_chunks(chunks)
        assert stats_2.cache_hits == 2
        assert stats_2.cache_misses == 0
        # Model call count should remain 1 (model not called during cache hits)
        assert mock_model.call_count == 1

        # Check vectors are identical
        assert emb_1[0].embedding == emb_2[0].embedding
        assert emb_1[1].embedding == emb_2[1].embedding

    @pytest.mark.asyncio
    async def test_cache_miss_after_source_change(self, embedding_service, mock_model):
        """6. Changing code changes content_hash and triggers cache miss."""
        chunk_v1 = _make_chunk("greet", "def greet(): return 'hello'\n")
        emb_v1, stats_v1 = await embedding_service.embed_chunks([chunk_v1])
        assert stats_v1.cache_misses == 1

        # Version 2 with modified body
        chunk_v2 = _make_chunk("greet", "def greet(): return 'hi there'\n")
        assert chunk_v1.content_hash != chunk_v2.content_hash

        emb_v2, stats_v2 = await embedding_service.embed_chunks([chunk_v2])
        assert stats_v2.cache_misses == 1
        assert stats_v2.cache_hits == 0
        assert emb_v1[0].embedding != emb_v2[0].embedding

    @pytest.mark.asyncio
    async def test_different_models_separate_cache(self, cache_service, mock_model):
        """7. Verify different models do not share cached embeddings."""
        chunk = _make_chunk("test", "def test(): pass\n")

        svc_model_a = EmbeddingService(
            model_name="model_alpha",
            dimensions=768,
            cache_service=cache_service,
        )
        EmbeddingService.set_shared_model_for_testing(mock_model, "model_alpha")
        _, stats_a = await svc_model_a.embed_chunks([chunk])
        assert stats_a.cache_misses == 1

        # Query same chunk with model_beta
        svc_model_b = EmbeddingService(
            model_name="model_beta",
            dimensions=768,
            cache_service=cache_service,
        )
        EmbeddingService.set_shared_model_for_testing(mock_model, "model_beta")
        _, stats_b = await svc_model_b.embed_chunks([chunk])
        # Must be a cache miss for model_beta!
        assert stats_b.cache_misses == 1
        assert stats_b.cache_hits == 0

    @pytest.mark.asyncio
    async def test_invalid_and_empty_chunk_handling(self, embedding_service):
        """8. Verify chunk with whitespace or unusual text is handled safely."""
        chunk_blank = _make_chunk("blank", "   \n\t  \n")
        embeddings, stats = await embedding_service.embed_chunks([chunk_blank])

        assert len(embeddings) == 1
        assert stats.successful_embeddings == 1
        assert len(embeddings[0].embedding) == 768

    def test_model_loading_error_handling(self):
        """9. Verify ModelLoadingError is raised when model fails to load."""
        EmbeddingService.reset_shared_model()
        svc = EmbeddingService(model_name="nonexistent/fake-model-1234")

        with patch("transformers.AutoModel.from_pretrained", side_effect=RuntimeError("Download timeout")):
            with pytest.raises(ModelLoadingError) as exc_info:
                svc.get_model()
            assert "Could not load embedding model" in str(exc_info.value)

    @pytest.mark.asyncio
    async def test_partial_failures(self, embedding_service):
        """10. Verify individual chunk failure does not crash the entire batch."""
        # Create a model where the 2nd text raises an exception
        class FlakyModel:
            def encode(self, texts, **kwargs):
                if len(texts) > 1:
                    raise RuntimeError("Batch crash simulation")
                if "crash" in texts[0]:
                    raise ValueError("Bad token")
                return np.ones((len(texts), 768), dtype=np.float32)

        EmbeddingService.set_shared_model_for_testing(FlakyModel(), embedding_service.model_name)

        chunks = [
            _make_chunk("good1", "def good1(): return 1\n"),
            _make_chunk("bad", "def crash(): return None\n"),
            _make_chunk("good2", "def good2(): return 2\n"),
        ]

        embeddings, stats = await embedding_service.embed_chunks(chunks)

        # 2 successful, 1 failed
        assert stats.successful_embeddings == 2
        assert stats.failed_chunks == 1
        assert stats.total_chunks == 3
        assert len(embeddings) == 2
        assert [e.symbol_name for e in embeddings] == ["good1", "good2"]

    def test_cache_service_operations(self, cache_service):
        """11. Verify cache size, has, and clear operations."""
        assert cache_service.size() == 0
        cache_service.set("m1", "hash1", [0.1] * 768)
        cache_service.set("m1", "hash2", [0.2] * 768)

        assert cache_service.has("m1", "hash1") is True
        assert cache_service.has("m1", "hash_nonexistent") is False
        assert cache_service.size() == 2

        cache_service.clear()
        assert cache_service.size() == 0
        assert cache_service.has("m1", "hash1") is False

