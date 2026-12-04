"""
test_routes_vector_store.py
===========================
Integration tests for Phase 5C vector storage endpoints:
- POST /api/repositories/store-vectors
- GET /api/repositories/vector-stats
- DELETE /api/repositories/vectors
All GitHub API and model calls are mocked.
"""
import base64
import tempfile
import shutil
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

import numpy as np

from app.models.repository import ChunkEmbedding, EmbeddingStats
from app.services.vector_store_service import VectorStoreService


def _b64(text: str) -> str:
    return base64.b64encode(text.encode()).decode() + "\n"


def _mock_inspect_side_effect():
    meta = MagicMock()
    meta.status_code = 200
    meta.headers = {"x-ratelimit-remaining": "59"}
    meta.json.return_value = {
        "name": "vectorrepo",
        "full_name": "org/vectorrepo",
        "owner": {"login": "org"},
        "description": "Repo for vector storage test",
        "language": "Python",
        "stargazers_count": 42,
        "forks_count": 5,
        "default_branch": "main",
        "created_at": "2025-01-01T00:00:00Z",
        "updated_at": "2025-01-02T00:00:00Z",
        "pushed_at": "2025-01-03T00:00:00Z",
        "visibility": "public",
        "private": False,
        "open_issues_count": 0,
        "size": 320,
        "topics": [],
        "html_url": "https://github.com/org/vectorrepo",
    }

    tree = MagicMock()
    tree.status_code = 200
    tree.headers = {"x-ratelimit-remaining": "58"}
    tree.json.return_value = {
        "truncated": False,
        "tree": [
            {"path": "src/core.py", "type": "blob", "size": 300},
        ],
    }
    return [meta, tree]


def _mock_file_content(text: str, size: int) -> MagicMock:
    m = MagicMock()
    m.status_code = 200
    m.headers = {"x-ratelimit-remaining": "57"}
    m.json.return_value = {
        "type": "file",
        "encoding": "base64",
        "size": size,
        "name": "core.py",
        "path": "src/core.py",
        "content": _b64(text),
        "sha": "abc123sha",
    }
    return m


@pytest.fixture
def mock_temp_vector_store():
    d = tempfile.mkdtemp(prefix="test_routes_vector_store_")
    with patch("app.routes.repository.VectorStoreService") as mock_cls:
        service = VectorStoreService(storage_dir=d, dimension=768)
        mock_cls.return_value = service
        yield service
    shutil.rmtree(d, ignore_errors=True)


@pytest.mark.asyncio
async def test_store_vectors_endpoint_success(async_client, mock_temp_vector_store):
    code_text = "def calculate_sum(a: int, b: int) -> int:\n    return a + b\n"
    responses = _mock_inspect_side_effect() + [_mock_file_content(code_text, len(code_text))]

    # Mock embedding service to avoid downloading model during tests
    async def mock_embed(chunks):
        embs = []
        for c in chunks:
            vec = [0.1] * 768
            # normalize
            vec_arr = np.array(vec, dtype=np.float32)
            vec_arr /= np.linalg.norm(vec_arr)
            embs.append(
                ChunkEmbedding(
                    chunk_id=c.chunk_id,
                    file_path=c.file_path,
                    chunk_type=c.chunk_type,
                    symbol_name=c.symbol_name,
                    parent_symbol=c.parent_symbol,
                    start_line=c.start_line,
                    end_line=c.end_line,
                    language=c.language,
                    content_hash=c.content_hash,
                    embedding=vec_arr.tolist(),
                    model_name="jinaai/jina-embeddings-v2-base-code",
                    dimensions=768,
                )
            )
        stats = EmbeddingStats(
            total_chunks=len(chunks),
            successful_embeddings=len(chunks),
            failed_chunks=0,
            cache_hits=0,
            cache_misses=len(chunks),
            model_name="jinaai/jina-embeddings-v2-base-code",
            embedding_dimensions=768,
            processing_time_ms=10.0,
        )
        return embs, stats

    with patch("httpx.AsyncClient.get", side_effect=responses), \
         patch("app.routes.repository.EmbeddingService.embed_chunks", side_effect=mock_embed):

        resp = await async_client.post(
            "/api/repositories/store-vectors",
            json={"url": "https://github.com/org/vectorrepo"},
        )

        assert resp.status_code == 200
        data = resp.json()
        assert data["success"] is True
        assert data["owner"] == "org"
        assert data["repo"] == "vectorrepo"
        assert data["stats"]["new_vectors_inserted"] > 0
        assert data["stats"]["total_vectors_stored"] > 0
        # Check raw vectors are not leaked in response
        assert "embeddings" not in data
        assert "embedding" not in data

        # Re-run on unchanged chunks -> should skip unchanged instead of wiping
        responses_2 = _mock_inspect_side_effect() + [_mock_file_content(code_text, len(code_text))]
        with patch("httpx.AsyncClient.get", side_effect=responses_2), \
             patch("app.routes.repository.EmbeddingService.embed_chunks", side_effect=mock_embed):
            resp2 = await async_client.post(
                "/api/repositories/store-vectors",
                json={"url": "https://github.com/org/vectorrepo"},
            )
            assert resp2.status_code == 200
            data2 = resp2.json()
            assert data2["stats"]["unchanged_vectors_skipped"] > 0
            assert data2["stats"]["new_vectors_inserted"] == 0

        # Re-run with force_rebuild=True -> should wipe and re-insert
        responses_3 = _mock_inspect_side_effect() + [_mock_file_content(code_text, len(code_text))]
        with patch("httpx.AsyncClient.get", side_effect=responses_3), \
             patch("app.routes.repository.EmbeddingService.embed_chunks", side_effect=mock_embed):
            resp3 = await async_client.post(
                "/api/repositories/store-vectors",
                json={"url": "https://github.com/org/vectorrepo", "force_rebuild": True},
            )
            assert resp3.status_code == 200
            data3 = resp3.json()
            assert data3["stats"]["new_vectors_inserted"] > 0
            assert data3["stats"]["unchanged_vectors_skipped"] == 0


@pytest.mark.asyncio
async def test_store_vectors_invalid_url(async_client):
    resp = await async_client.post(
        "/api/repositories/store-vectors",
        json={"url": "invalid://not-github"},
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_store_vectors_repo_not_found(async_client):
    m = MagicMock()
    m.status_code = 404
    m.headers = {"x-ratelimit-remaining": "50"}

    with patch("httpx.AsyncClient.get", return_value=m):
        resp = await async_client.post(
            "/api/repositories/store-vectors",
            json={"url": "https://github.com/org/notfound"},
        )
        assert resp.status_code == 404


@pytest.mark.asyncio
async def test_get_vector_stats_endpoint(async_client, mock_temp_vector_store):
    resp = await async_client.get("/api/repositories/vector-stats")
    assert resp.status_code == 200
    data = resp.json()
    assert "total_vectors" in data
    assert "repository_count" in data
    assert "index_type" in data
    assert "embedding_dimensions" in data
    assert data["embedding_dimensions"] == 768


@pytest.mark.asyncio
async def test_delete_vectors_endpoint(async_client, mock_temp_vector_store):
    # Missing owner
    resp = await async_client.request(
        "DELETE",
        "/api/repositories/vectors",
        json={"owner": "", "repo": "testrepo"},
    )
    assert resp.status_code == 400

    # Valid delete
    resp = await async_client.request(
        "DELETE",
        "/api/repositories/vectors",
        json={"owner": "org", "repo": "vectorrepo"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert data["deleted_vectors"] == 0  # Was empty
    assert data["repository_identifier"] == "org/vectorrepo"
