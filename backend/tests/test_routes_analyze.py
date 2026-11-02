"""
test_routes_analyze.py
======================
Integration tests for POST /api/repositories/analyze endpoint.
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
        "name": "analyzerepo",
        "full_name": "org/analyzerepo",
        "owner": {"login": "org"},
        "description": "Repo for AST analysis",
        "language": "Python",
        "stargazers_count": 50,
        "forks_count": 5,
        "default_branch": "main",
        "created_at": "2025-01-01T00:00:00Z",
        "updated_at": "2025-01-02T00:00:00Z",
        "pushed_at": "2025-01-03T00:00:00Z",
        "visibility": "public",
        "private": False,
        "open_issues_count": 0,
        "size": 250,
        "topics": [],
        "html_url": "https://github.com/org/analyzerepo",
    }

    tree = MagicMock()
    tree.status_code = 200
    tree.headers = {"x-ratelimit-remaining": "58"}
    tree.json.return_value = {
        "truncated": False,
        "tree": [
            {"path": "app/main.py", "type": "blob", "size": 300},
            {"path": "app/utils.py", "type": "blob", "size": 200},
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
async def test_analyze_endpoint_success(async_client):
    main_py = "from app.utils import add\n\nclass App:\n    def run(self):\n        return add(1, 2)\n"
    utils_py = "def add(a, b):\n    return a + b\n"

    inspect_responses = _mock_inspect_side_effect()
    file_responses = [
        _mock_file_content(main_py, len(main_py.encode())),
        _mock_file_content(utils_py, len(utils_py.encode())),
    ]

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.side_effect = inspect_responses + file_responses

        response = await async_client.post(
            "/api/repositories/analyze",
            json={"url": "org/analyzerepo"},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["owner"] == "org"
    assert data["repo"] == "analyzerepo"
    assert data["analyzed_files_count"] == 2
    assert data["summary"]["total_classes"] >= 1
    assert data["summary"]["total_functions"] >= 1
    assert data["summary"]["total_methods"] >= 1
    assert len(data["file_symbols"]) == 2
    assert len(data["dependency_graph"]["dependencies"]) >= 1


@pytest.mark.asyncio
async def test_analyze_endpoint_invalid_url(async_client):
    response = await async_client.post(
        "/api/repositories/analyze",
        json={"url": "not-valid-url"},
    )
    assert response.status_code == 400


@pytest.mark.asyncio
async def test_analyze_endpoint_repo_not_found(async_client):
    mock_response = MagicMock()
    mock_response.status_code = 404
    mock_response.headers = {"x-ratelimit-remaining": "50"}

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_response):
        response = await async_client.post(
            "/api/repositories/analyze",
            json={"url": "org/does-not-exist"},
        )
    assert response.status_code == 404

