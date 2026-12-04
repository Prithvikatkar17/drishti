"""
test_code_extraction.py
=======================
Unit tests for CodeExtractionService.
All GitHub API calls are mocked — no network access is needed.
Tests cover: successful extraction, binary skip, size limit, missing files,
rate limit errors, encoding errors, API errors, and empty repositories.
"""
import base64
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.services.code_extraction_service import (
    CodeExtractionService,
    ExtractionStatus,
)


def _make_github_response(content_str: str, size: int, status_code: int = 200):
    """Build a mock httpx response for the GitHub Contents API."""
    encoded = base64.b64encode(content_str.encode("utf-8")).decode("ascii")
    mock = MagicMock()
    mock.status_code = status_code
    mock.headers = {"x-ratelimit-remaining": "55"}
    mock.json.return_value = {
        "path": "src/main.py",
        "type": "file",
        "size": size,
        "encoding": "base64",
        "content": encoded + "\n",  # GitHub adds trailing newline
    }
    return mock


# ---------------------------------------------------------------------------
# Python file extraction
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_extract_python_file_success():
    source = "def hello():\n    print('Hello, DRISHTI!')\n"
    mock_response = _make_github_response(source, len(source.encode()))

    svc = CodeExtractionService()
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_response):
        results = await svc.extract_files("owner", "repo", ["src/main.py"])

    assert len(results) == 1
    r = results[0]
    assert r.status == ExtractionStatus.SUCCESS
    assert r.language == "Python"
    assert r.content == source
    assert r.is_successful is True


# ---------------------------------------------------------------------------
# Java file extraction
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_extract_java_file_success():
    source = "public class Main {\n    public static void main(String[] args) {}\n}\n"
    mock_response = _make_github_response(source, len(source.encode()))

    svc = CodeExtractionService()
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_response):
        results = await svc.extract_files("owner", "repo", ["src/Main.java"])

    assert len(results) == 1
    r = results[0]
    assert r.status == ExtractionStatus.SUCCESS
    assert r.language == "Java"


# ---------------------------------------------------------------------------
# Unsupported file extension — no network call expected
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_unsupported_extension_skipped():
    svc = CodeExtractionService()
    # No mock needed; classification runs before any HTTP call
    results = await svc.extract_files("owner", "repo", ["data/dump.xyz"])

    assert len(results) == 1
    r = results[0]
    assert r.status == ExtractionStatus.SKIPPED_UNSUPPORTED
    assert r.content is None


# ---------------------------------------------------------------------------
# Binary file — no network call expected
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_binary_file_skipped():
    svc = CodeExtractionService()
    results = await svc.extract_files("owner", "repo", ["assets/logo.png"])

    assert len(results) == 1
    r = results[0]
    assert r.status == ExtractionStatus.SKIPPED_BINARY
    assert r.content is None


# ---------------------------------------------------------------------------
# Oversized file — network call is made but size check blocks extraction
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_oversized_file_skipped():
    huge_size = 600 * 1024  # 600 KB — beyond 512 KB limit
    mock_response = _make_github_response("x" * 100, huge_size)

    svc = CodeExtractionService(max_file_size_bytes=512 * 1024)
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_response):
        results = await svc.extract_files("owner", "repo", ["src/large.py"])

    assert len(results) == 1
    r = results[0]
    assert r.status == ExtractionStatus.SKIPPED_TOO_LARGE
    assert r.content is None


# ---------------------------------------------------------------------------
# Missing file — GitHub returns 404
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_missing_file_returns_error():
    mock_response = MagicMock()
    mock_response.status_code = 404
    mock_response.headers = {"x-ratelimit-remaining": "55"}

    svc = CodeExtractionService()
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_response):
        results = await svc.extract_files("owner", "repo", ["src/nonexistent.py"])

    assert len(results) == 1
    r = results[0]
    assert r.status == ExtractionStatus.ERROR_NOT_FOUND
    assert r.content is None


# ---------------------------------------------------------------------------
# GitHub API rate limit — 403 with ratelimit-remaining: 0
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_rate_limit_returns_error():
    mock_response = MagicMock()
    mock_response.status_code = 403
    mock_response.headers = {"x-ratelimit-remaining": "0"}

    svc = CodeExtractionService()
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_response):
        results = await svc.extract_files("owner", "repo", ["src/app.py"])

    assert len(results) == 1
    r = results[0]
    assert r.status == ExtractionStatus.ERROR_RATE_LIMIT


# ---------------------------------------------------------------------------
# GitHub API error — unexpected 500
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_api_error_on_500():
    mock_response = MagicMock()
    mock_response.status_code = 500
    mock_response.headers = {"x-ratelimit-remaining": "55"}

    svc = CodeExtractionService()
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_response):
        results = await svc.extract_files("owner", "repo", ["src/app.py"])

    assert len(results) == 1
    assert results[0].status == ExtractionStatus.ERROR_API


# ---------------------------------------------------------------------------
# Empty repository / file list
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_empty_file_list():
    svc = CodeExtractionService()
    results = await svc.extract_files("owner", "repo", [])
    assert results == []


# ---------------------------------------------------------------------------
# File count cap — requests beyond limit are truncated
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_file_count_capped():
    source = "# hello"
    mock_response = _make_github_response(source, len(source.encode()))

    svc = CodeExtractionService(max_files_per_request=3)
    paths = [f"src/file_{i}.py" for i in range(10)]

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_response):
        results = await svc.extract_files("owner", "repo", paths)

    # Only 3 should be processed
    assert len(results) == 3


# ---------------------------------------------------------------------------
# Excluded directory — no network call expected
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_excluded_directory_skipped():
    svc = CodeExtractionService()
    results = await svc.extract_files("owner", "repo", ["node_modules/lodash/index.js"])

    assert len(results) == 1
    assert results[0].status == ExtractionStatus.SKIPPED_EXCLUDED_DIR


@pytest.mark.asyncio
async def test_extract_files_preserves_order_with_concurrent_gather():
    import asyncio

    delays = {
        "src/a.py": 0.03,
        "src/b.py": 0.005,
        "src/c.py": 0.015,
        "src/d.py": 0.001,
    }

    async def fake_get(url, **kwargs):
        for path, delay in delays.items():
            if path in str(url):
                await asyncio.sleep(delay)
                code = f"# {path}"
                return _make_github_response(code, len(code.encode()))
        raise AssertionError(f"Unexpected URL: {url}")

    svc = CodeExtractionService()
    ordered_paths = ["src/a.py", "src/b.py", "src/c.py", "src/d.py"]

    with patch("httpx.AsyncClient.get", side_effect=fake_get):
        results = await svc.extract_files("owner", "repo", ordered_paths)

    assert [r.path for r in results] == ordered_paths
    assert [r.content for r in results] == [f"# {p}" for p in ordered_paths]

