"""
test_routes_embed.py
====================
Integration tests for POST /api/repositories/embed endpoint.
All GitHub API responses and model inference calls are mocked.
"""
import base64
import numpy as np
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.services.embedding_service import EmbeddingService, ModelLoadingError


def _b64(text: str) -> str:
    return base64.b64encode(text.encode()).decode() + "\n"


def _mock_inspect_side_effect():
    meta = MagicMock()
    meta.status_code = 200
    meta.headers = {"x-ratelimit-remaining": "59"}
    meta.json.return_value = {
        "name": "embedrepo",
        "full_name": "org/embedrepo",
        "owner": {"login": "org"},
        "description": "Repo for local embeddings",
        "language": "Python",
        "stargazers_count": 88,
        "forks_count": 12,
        "default_branch": "main",
        "created_at": "2025-01-01T00:00:00Z",
        "updated_at": "2025-01-02T00:00:00Z",
        "pushed_at": "2025-01-03T00:00:00Z",
        "visibility": "public",
        "private": False,
        "open_issues_count": 0,
        "size": 320,
        "topics": [],
        "html_url": "https://github.com/org/embedrepo",
    }

    tree = MagicMock()
    tree.status_code = 200
    tree.headers = {"x-ratelimit-remaining": "58"}
    tree.json.return_value = {
        "truncated": False,
        "tree": [
            {"path": "src/core.py", "type": "blob", "size": 300},
            {"path": "src/utils.py", "type": "blob", "size": 200},
        ],
    }
    return [meta, tree]


def _mock_file_content(text: str, size: int) -> MagicMock:
    m = MagicMock()
    m.status_code = 200
    m.headers = {"x-ratelimit-remaining": "57"}
    m.json.return_value = {
        "type": "file",
        "size": size,
        "content": _b64(text),
        "encoding": "base64",
    }
    return m


class MockInferenceModel:
    def encode(self, texts, **kwargs):
        res = []
        for _ in texts:
            vec = np.ones(768, dtype=np.float32)
            vec /= np.linalg.norm(vec)
            res.append(vec)
        return np.array(res, dtype=np.float32)


@pytest.fixture(autouse=True)
def setup_mock_model():
    mock = MockInferenceModel()
    EmbeddingService.set_shared_model_for_testing(mock, "jinaai/jina-embeddings-v2-base-code")
    yield mock
    EmbeddingService.reset_shared_model()


@pytest.mark.asyncio
async def test_embed_endpoint_success(async_client):
    core_py = (
        "import sys\n\n"
        "class AppEngine:\n"
        "    def run(self):\n"
        "        return 'ok'\n"
    )
    utils_py = (
        "def format_str(s: str) -> str:\n"
        "    return s.strip().lower()\n"
    )

    inspect_responses = _mock_inspect_side_effect()
    file_responses = [
        _mock_file_content(core_py, len(core_py.encode())),
        _mock_file_content(utils_py, len(utils_py.encode())),
    ]

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.side_effect = inspect_responses + file_responses

        response = await async_client.post(
            "/api/repositories/embed",
            json={"url": "org/embedrepo"},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["owner"] == "org"
    assert data["repo"] == "embedrepo"
    assert data["ref"] == "main"

    # Validate statistics
    stats = data["stats"]
    assert stats["total_chunks"] >= 3
    assert stats["successful_embeddings"] == stats["total_chunks"]
    assert stats["failed_chunks"] == 0
    assert stats["model_name"] == "jinaai/jina-embeddings-v2-base-code"
    assert stats["embedding_dimensions"] == 768
    assert stats["processing_time_ms"] >= 0

    # Validate embeddings
    embeddings = data["embeddings"]
    assert len(embeddings) == stats["successful_embeddings"]

    first = embeddings[0]
    assert "chunk_id" in first
    assert "content_hash" in first
    assert "file_path" in first
    assert "language" in first
    assert "chunk_type" in first
    assert "embedding" in first
    assert len(first["embedding"]) == 768
    assert first["dimensions"] == 768
    assert first["normalized"] is True
    # Ensure source_code is NOT duplicated in the response
    assert "source_code" not in first


@pytest.mark.asyncio
async def test_embed_endpoint_specific_files(async_client):
    utils_py = "def single_tool(): return 42\n"

    inspect_responses = _mock_inspect_side_effect()
    file_responses = [
        _mock_file_content(utils_py, len(utils_py.encode())),
    ]

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.side_effect = inspect_responses + file_responses

        response = await async_client.post(
            "/api/repositories/embed",
            json={"url": "org/embedrepo", "file_paths": ["src/utils.py"]},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["stats"]["total_chunks"] >= 1
    assert any(e["file_path"] == "src/utils.py" for e in data["embeddings"])


@pytest.mark.asyncio
async def test_embed_endpoint_invalid_url(async_client):
    response = await async_client.post(
        "/api/repositories/embed",
        json={"url": "invalid://not-a-repo"},
    )
    assert response.status_code == 400


@pytest.mark.asyncio
async def test_embed_endpoint_repo_not_found(async_client):
    mock_404 = MagicMock()
    mock_404.status_code = 404
    mock_404.headers = {}
    mock_404.json.return_value = {"message": "Not Found"}

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_404):
        response = await async_client.post(
            "/api/repositories/embed",
            json={"url": "owner/nonexistent-repo"},
        )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_embed_endpoint_model_loading_failure(async_client):
    # Simulate ModelLoadingError during inference
    inspect_responses = _mock_inspect_side_effect()
    file_responses = [
        _mock_file_content("def fail(): pass\n", 20),
    ]

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.side_effect = inspect_responses + file_responses
        with patch.object(EmbeddingService, "embed_chunks", side_effect=ModelLoadingError("Weights unavailable")):
            response = await async_client.post(
                "/api/repositories/embed",
                json={"url": "org/embedrepo", "file_paths": ["src/core.py"]},
            )

    assert response.status_code == 500
    data = response.json()
    assert "Embedding model failure" in data["detail"]
