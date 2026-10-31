"""
test_routes_files.py
====================
Integration-level tests for POST /api/repositories/files.
All GitHub network calls are mocked.
"""
import base64
import pytest
from unittest.mock import AsyncMock, MagicMock, patch


def _b64(text: str) -> str:
    return base64.b64encode(text.encode()).decode() + "\n"


def _mock_inspect_side_effect():
    """
    Build the two mock responses used by inspect_repository:
    1. GET /repos/{owner}/{repo}   → metadata
    2. GET /repos/{owner}/{repo}/git/trees/main?recursive=1 → tree
    """
    meta = MagicMock()
    meta.status_code = 200
    meta.headers = {"x-ratelimit-remaining": "59"}
    meta.json.return_value = {
        "name": "testrepo",
        "full_name": "testowner/testrepo",
        "owner": {"login": "testowner"},
        "description": "Test",
        "language": "Python",
        "stargazers_count": 10,
        "forks_count": 2,
        "default_branch": "main",
        "created_at": "2025-01-01T00:00:00Z",
        "updated_at": "2025-01-02T00:00:00Z",
        "pushed_at": "2025-01-03T00:00:00Z",
        "visibility": "public",
        "private": False,
        "open_issues_count": 0,
        "size": 100,
        "topics": [],
        "html_url": "https://github.com/testowner/testrepo",
    }

    tree = MagicMock()
    tree.status_code = 200
    tree.headers = {"x-ratelimit-remaining": "58"}
    tree.json.return_value = {
        "truncated": False,
        "tree": [
            {"path": "src/app.py", "type": "blob", "size": 800},
            {"path": "src/utils.py", "type": "blob", "size": 400},
            {"path": "assets/logo.png", "type": "blob", "size": 10000},  # binary — filtered
            {"path": "node_modules/pkg/index.js", "type": "blob", "size": 200},  # excluded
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


# ---------------------------------------------------------------------------
# POST /api/repositories/files — auto-select source files (no paths given)
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_files_endpoint_auto_select(async_client):
    app_py = "def main():\n    pass\n"
    utils_py = "def helper():\n    return 42\n"

    inspect_responses = _mock_inspect_side_effect()
    file_responses = [
        _mock_file_content(app_py, len(app_py.encode())),
        _mock_file_content(utils_py, len(utils_py.encode())),
    ]

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.side_effect = inspect_responses + file_responses

        response = await async_client.post(
            "/api/repositories/files",
            json={"url": "testowner/testrepo"},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["owner"] == "testowner"
    assert data["repo"] == "testrepo"
    assert data["total_extracted"] == 2
    # Binary + excluded should not appear
    paths = [f["path"] for f in data["files"]]
    assert "assets/logo.png" not in paths
    assert "node_modules/pkg/index.js" not in paths


# ---------------------------------------------------------------------------
# POST /api/repositories/files — specific paths provided
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_files_endpoint_specific_paths(async_client):
    source = "print('hello')\n"
    inspect_responses = _mock_inspect_side_effect()
    file_response = _mock_file_content(source, len(source.encode()))

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.side_effect = inspect_responses + [file_response]

        response = await async_client.post(
            "/api/repositories/files",
            json={"url": "testowner/testrepo", "file_paths": ["src/app.py"]},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["total_requested"] == 1
    assert data["files"][0]["status"] == "success"
    assert data["files"][0]["content"] == source
    assert data["files"][0]["language"] == "Python"


# ---------------------------------------------------------------------------
# POST /api/repositories/files — invalid URL → 400
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_files_endpoint_invalid_url(async_client):
    response = await async_client.post(
        "/api/repositories/files",
        json={"url": "not-a-repo"},
    )
    assert response.status_code == 400
    assert "Invalid GitHub repository identifier" in response.json()["detail"]


# ---------------------------------------------------------------------------
# POST /api/repositories/files — path traversal rejected by Pydantic → 422
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_files_endpoint_path_traversal_rejected(async_client):
    response = await async_client.post(
        "/api/repositories/files",
        json={"url": "testowner/testrepo", "file_paths": ["../../etc/passwd"]},
    )
    assert response.status_code == 422  # Pydantic validation error


# ---------------------------------------------------------------------------
# POST /api/repositories/files — repository not found → 404
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_files_endpoint_repo_not_found(async_client):
    mock_response = MagicMock()
    mock_response.status_code = 404
    mock_response.headers = {"x-ratelimit-remaining": "55"}

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_response):
        response = await async_client.post(
            "/api/repositories/files",
            json={"url": "testowner/does-not-exist-xyz"},
        )

    assert response.status_code == 404

