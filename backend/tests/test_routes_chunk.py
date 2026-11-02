"""
test_routes_chunk.py
====================
Integration tests for POST /api/repositories/chunk endpoint.
All GitHub API responses and network calls are mocked.
"""
import base64
import pytest
from unittest.mock import AsyncMock, MagicMock, patch


def _b64(text: str) -> str:
    return base64.b64encode(text.encode()).decode() + "\n"


def _mock_inspect_side_effect():
    meta = MagicMock()
    meta.status_code = 200
    meta.headers = {"x-ratelimit-remaining": "59"}
    meta.json.return_value = {
        "name": "chunkrepo",
        "full_name": "org/chunkrepo",
        "owner": {"login": "org"},
        "description": "Repo for code chunking",
        "language": "Python",
        "stargazers_count": 42,
        "forks_count": 3,
        "default_branch": "main",
        "created_at": "2025-01-01T00:00:00Z",
        "updated_at": "2025-01-02T00:00:00Z",
        "pushed_at": "2025-01-03T00:00:00Z",
        "visibility": "public",
        "private": False,
        "open_issues_count": 0,
        "size": 180,
        "topics": [],
        "html_url": "https://github.com/org/chunkrepo",
    }

    tree = MagicMock()
    tree.status_code = 200
    tree.headers = {"x-ratelimit-remaining": "58"}
    tree.json.return_value = {
        "truncated": False,
        "tree": [
            {"path": "app/service.py", "type": "blob", "size": 350},
            {"path": "app/models.py", "type": "blob", "size": 250},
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


@pytest.mark.asyncio
async def test_chunk_endpoint_success(async_client):
    service_py = (
        "import os\n"
        "\n"
        "class WorkerService:\n"
        "    def run(self):\n"
        "        return True\n"
    )
    models_py = (
        "def create_model(name: str):\n"
        "    return {'name': name}\n"
    )

    inspect_responses = _mock_inspect_side_effect()
    file_responses = [
        _mock_file_content(service_py, len(service_py.encode())),
        _mock_file_content(models_py, len(models_py.encode())),
    ]

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.side_effect = inspect_responses + file_responses

        response = await async_client.post(
            "/api/repositories/chunk",
            json={"url": "org/chunkrepo"},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["owner"] == "org"
    assert data["repo"] == "chunkrepo"
    assert data["ref"] == "main"
    assert data["total_files_analyzed"] == 2
    assert data["total_chunks"] >= 3
    assert "chunks_by_type" in data["summary"]
    assert len(data["chunks"]) == data["total_chunks"]

    # Check chunk schema fields
    first_chunk = data["chunks"][0]
    assert "chunk_id" in first_chunk
    assert "repo_owner" in first_chunk
    assert "file_path" in first_chunk
    assert "language" in first_chunk
    assert "chunk_type" in first_chunk
    assert "content_hash" in first_chunk
    assert "source_code" in first_chunk


@pytest.mark.asyncio
async def test_chunk_endpoint_specific_files(async_client):
    models_py = "def single_model(): pass\n"

    inspect_responses = _mock_inspect_side_effect()
    file_responses = [
        _mock_file_content(models_py, len(models_py.encode())),
    ]

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.side_effect = inspect_responses + file_responses

        response = await async_client.post(
            "/api/repositories/chunk",
            json={"url": "org/chunkrepo", "file_paths": ["app/models.py"]},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["total_files_analyzed"] == 1
    assert any(c["symbol_name"] == "single_model" for c in data["chunks"])


@pytest.mark.asyncio
async def test_chunk_endpoint_invalid_url(async_client):
    response = await async_client.post(
        "/api/repositories/chunk",
        json={"url": "not-a-valid-github-url"},
    )
    assert response.status_code == 400


@pytest.mark.asyncio
async def test_chunk_endpoint_path_traversal(async_client):
    response = await async_client.post(
        "/api/repositories/chunk",
        json={"url": "org/chunkrepo", "file_paths": ["../../etc/passwd"]},
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_chunk_endpoint_repo_not_found(async_client):
    mock_404 = MagicMock()
    mock_404.status_code = 404
    mock_404.headers = {}
    mock_404.json.return_value = {"message": "Not Found"}

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_404):
        response = await async_client.post(
            "/api/repositories/chunk",
            json={"url": "owner/nonexistent"},
        )
    assert response.status_code == 404

