import pytest
from unittest.mock import patch, MagicMock, AsyncMock
import base64


@pytest.mark.asyncio
async def test_health_endpoint(async_client):
    response = await async_client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "drishti-backend"
    assert "version" in data


@pytest.mark.asyncio
async def test_inspect_invalid_url(async_client):
    response = await async_client.post("/api/repositories/inspect", json={"url": "not-a-valid-url"})
    assert response.status_code == 400
    data = response.json()
    assert "detail" in data
    assert "Invalid GitHub repository identifier" in data["detail"]


@pytest.mark.asyncio
async def test_inspect_repository_success(async_client):
    mock_repo_payload = {
        "name": "drishti-core",
        "full_name": "test-org/drishti-core",
        "owner": {"login": "test-org"},
        "description": "Test repository description",
        "language": "Python",
        "stargazers_count": 120,
        "forks_count": 25,
        "default_branch": "main",
        "created_at": "2026-01-01T00:00:00Z",
        "updated_at": "2026-01-02T00:00:00Z",
        "pushed_at": "2026-01-03T00:00:00Z",
        "visibility": "public",
        "private": False,
        "open_issues_count": 4,
        "size": 512,
        "topics": ["code-analysis", "python"],
        "html_url": "https://github.com/test-org/drishti-core",
    }

    mock_tree_payload = {
        "sha": "abc123456",
        "truncated": False,
        "tree": [
            {"path": "README.md", "type": "blob", "size": 1200},
            {"path": "src", "type": "tree"},
            {"path": "src/main.py", "type": "blob", "size": 3400},
            {"path": "node_modules/bad.js", "type": "blob", "size": 999},  # Excluded
            {"path": ".git/config", "type": "blob", "size": 100},          # Excluded
        ],
    }

    mock_meta_response = MagicMock()
    mock_meta_response.status_code = 200
    mock_meta_response.headers = {"x-ratelimit-remaining": "59"}
    mock_meta_response.json.return_value = mock_repo_payload

    mock_tree_response = MagicMock()
    mock_tree_response.status_code = 200
    mock_tree_response.headers = {"x-ratelimit-remaining": "58"}
    mock_tree_response.json.return_value = mock_tree_payload

    with patch("httpx.AsyncClient.get") as mock_get:
        mock_get.side_effect = [mock_meta_response, mock_tree_response]

        response = await async_client.post("/api/repositories/inspect", json={"url": "test-org/drishti-core"})
        assert response.status_code == 200
        data = response.json()

        assert data["metadata"]["name"] == "drishti-core"
        assert data["metadata"]["owner"] == "test-org"
        assert data["metadata"]["language"] == "Python"
        assert data["metadata"]["stars"] == 120

        # Tree exclusions check:
        assert data["structure"]["total_files"] == 2  # README.md and src/main.py
        assert data["structure"]["total_directories"] == 1  # src
        assert ".py" in data["structure"]["extension_breakdown"]
        assert ".md" in data["structure"]["extension_breakdown"]
        paths = [item["path"] for item in data["structure"]["items"]]
        assert "node_modules/bad.js" not in paths
        assert ".git/config" not in paths


@pytest.mark.asyncio
async def test_inspect_repository_not_found(async_client):
    mock_response = MagicMock()
    mock_response.status_code = 404
    mock_response.headers = {"x-ratelimit-remaining": "55"}

    with patch("httpx.AsyncClient.get") as mock_get:
        mock_get.return_value = mock_response

        response = await async_client.post("/api/repositories/inspect", json={"url": "nonexistent/does-not-exist-12345"})
        assert response.status_code == 404
        assert "not found on GitHub" in response.json()["detail"]


@pytest.mark.asyncio
async def test_inspect_repository_rate_limited(async_client):
    mock_response = MagicMock()
    mock_response.status_code = 403
    mock_response.headers = {"x-ratelimit-remaining": "0"}

    with patch("httpx.AsyncClient.get") as mock_get:
        mock_get.return_value = mock_response

        response = await async_client.post("/api/repositories/inspect", json={"url": "facebook/react"})
        assert response.status_code == 429
        assert "rate limit exceeded" in response.json()["detail"]
