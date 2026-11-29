"""
Unit tests for Semantic Code Search (Phase 5D-1) service components:
- EmbeddingService.embed_query
- VectorStoreService.search_vectors
"""

import math
import tempfile
import shutil
import pytest
import numpy as np
from unittest.mock import MagicMock, patch

from app.services.embedding_service import EmbeddingService
from app.services.vector_store_service import (
    VectorStoreService,
    RepositoryNotIndexedError,
)
from app.models.repository import ChunkEmbedding, CodeChunk


def _make_unit_vector(dim: int = 768, seed: int = 42) -> list[float]:
    rng = np.random.default_rng(seed)
    vec = rng.standard_normal(dim).astype(np.float32)
    norm = np.linalg.norm(vec)
    if norm > 0:
        vec = vec / norm
    return vec.tolist()


def _make_chunk_and_emb(
    chunk_id: str,
    file_path: str,
    language: str,
    name: str,
    code: str,
    vec: list[float],
    owner: str = "org",
    repo: str = "repo",
) -> tuple[CodeChunk, ChunkEmbedding]:
    chunk = CodeChunk(
        chunk_id=chunk_id,
        chunk_type="function",
        symbol_name=name,
        file_path=file_path,
        start_line=1,
        end_line=10,
        source_code=code,
        language=language,
        content_hash=f"hash_{chunk_id}",
        repo_owner=owner,
        repo_name=repo,
        repo_ref="main",
    )
    emb = ChunkEmbedding(
        chunk_id=chunk_id,
        file_path=file_path,
        chunk_type="function",
        symbol_name=name,
        parent_symbol=None,
        start_line=1,
        end_line=10,
        language=language,
        content_hash=f"hash_{chunk_id}",
        embedding=vec,
        model_name="jinaai/jina-embeddings-v2-base-code",
        dimensions=len(vec),
    )
    return chunk, emb


class TestEmbeddingServiceEmbedQuery:
    @pytest.mark.asyncio
    async def test_embed_query_empty_or_whitespace_raises_value_error(self):
        service = EmbeddingService()
        with pytest.raises(ValueError, match="Query text cannot be empty"):
            await service.embed_query("")

        with pytest.raises(ValueError, match="Query text cannot be empty"):
            await service.embed_query("   \n\t  ")

    @pytest.mark.asyncio
    async def test_embed_query_success_mocked(self):
        service = EmbeddingService()
        dummy_768 = _make_unit_vector(768, seed=1)

        with patch.object(service, "_embed_single_text_sync", return_value=dummy_768) as mock_sync:
            result = await service.embed_query("find user authentication function")
            assert len(result) == 768
            assert all(math.isfinite(x) for x in result)
            norm = math.sqrt(sum(x * x for x in result))
            assert math.isclose(norm, 1.0, abs_tol=1e-4)
            mock_sync.assert_called_once_with("find user authentication function")

    def test_embed_single_text_sync_normalizes_and_validates(self):
        service = EmbeddingService()
        raw_vec = [2.0, 0.0] + [0.0] * 766

        mock_model = MagicMock()
        mock_model.encode.return_value = [raw_vec]

        with patch.object(service, "get_model", return_value=mock_model):
            result = service._embed_single_text_sync("test query")
            assert len(result) == 768
            assert math.isclose(result[0], 1.0, abs_tol=1e-5)
            assert result[1] == 0.0
            mock_model.encode.assert_called_once()


class TestVectorStoreServiceSearchVectors:
    @pytest.fixture
    def temp_store(self):
        d = tempfile.mkdtemp(prefix="test_search_vectors_")
        service = VectorStoreService(storage_dir=d, dimension=768)
        yield service
        shutil.rmtree(d, ignore_errors=True)

    def test_search_vectors_unindexed_repo_raises_exception(self, temp_store):
        query_vec = _make_unit_vector(768, seed=10)
        with pytest.raises(RepositoryNotIndexedError, match="has no indexed vectors"):
            temp_store.search_vectors(
                repo_owner="nonexistent",
                repo_name="repo",
                query_vector=query_vec,
            )

    def test_search_vectors_empty_index_raises_exception(self, temp_store):
        owner, repo = "org", "empty-repo"
        temp_store.get_or_create_index(owner, repo)
        query_vec = _make_unit_vector(768, seed=11)
        with pytest.raises(RepositoryNotIndexedError, match="has no indexed vectors"):
            temp_store.search_vectors(
                repo_owner=owner,
                repo_name=repo,
                query_vector=query_vec,
            )

    def test_search_vectors_invalid_query_vector(self, temp_store):
        with pytest.raises(ValueError, match="Expected 768 dimensions"):
            temp_store.search_vectors(
                repo_owner="org",
                repo_name="repo",
                query_vector=[0.1, 0.2],  # wrong dimension
            )

        with pytest.raises(ValueError, match="Vector contains NaN values"):
            temp_store.search_vectors(
                repo_owner="org",
                repo_name="repo",
                query_vector=[float("nan")] + [0.0] * 767,
            )

    @pytest.mark.asyncio
    async def test_search_vectors_ranking_exact_match(self, temp_store):
        owner, repo = "org", "test-repo"

        vec1 = _make_unit_vector(768, seed=1)
        vec2 = _make_unit_vector(768, seed=2)
        vec3 = _make_unit_vector(768, seed=3)

        c1, e1 = _make_chunk_and_emb("c1", "src/auth.py", "python", "login", "def login(): pass", vec1, owner, repo)
        c2, e2 = _make_chunk_and_emb("c2", "src/db.py", "python", "Database", "class Database: pass", vec2, owner, repo)
        c3, e3 = _make_chunk_and_emb("c3", "src/util.ts", "typescript", "formatDate", "function formatDate() {}", vec3, owner, repo)

        await temp_store.store_vectors(owner, repo, "main", [e1, e2, e3], [c1, c2, c3])

        # Search with exact vector of vec1
        results = temp_store.search_vectors(
            repo_owner=owner,
            repo_name=repo,
            query_vector=vec1,
            top_k=2,
        )

        assert len(results) == 2
        top_score, top_meta = results[0]
        assert top_meta["chunk_id"] == "c1"
        assert math.isclose(top_score, 1.0, abs_tol=1e-4)
        assert top_meta["symbol_name"] == "login"
        assert top_meta["file_path"] == "src/auth.py"
        assert top_meta["source_code"] == "def login(): pass"

    @pytest.mark.asyncio
    async def test_search_vectors_filters_min_similarity_and_language(self, temp_store):
        owner, repo = "org", "filter-repo"

        vec1 = _make_unit_vector(768, seed=10)
        vec2 = _make_unit_vector(768, seed=20)

        c1, e1 = _make_chunk_and_emb("c-py", "backend/main.py", "Python", "py_func", "def py_func(): pass", vec1, owner, repo)
        c2, e2 = _make_chunk_and_emb("c-ts", "frontend/app.ts", "TypeScript", "ts_func", "function ts_func() {}", vec2, owner, repo)

        await temp_store.store_vectors(owner, repo, "main", [e1, e2], [c1, c2])

        # Filter by language (case-insensitive)
        results = temp_store.search_vectors(
            repo_owner=owner,
            repo_name=repo,
            query_vector=vec1,
            language_filter="python",
        )
        assert len(results) == 1
        assert results[0][1]["chunk_id"] == "c-py"

        # Filter by file path substring (case-insensitive)
        results_fp = temp_store.search_vectors(
            repo_owner=owner,
            repo_name=repo,
            query_vector=vec2,
            file_path_filter="FRONTEND",
        )
        assert len(results_fp) == 1
        assert results_fp[0][1]["chunk_id"] == "c-ts"

        # Filter with min_similarity higher than orthogonal/random score
        high_sim_results = temp_store.search_vectors(
            repo_owner=owner,
            repo_name=repo,
            query_vector=vec2,
            min_similarity=0.99,
        )
        assert len(high_sim_results) == 1
        assert high_sim_results[0][1]["chunk_id"] == "c-ts"

