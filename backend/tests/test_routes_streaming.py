"""
API route tests for SSE streaming endpoints (Phase 8B):
- POST /api/repositories/ask/stream
- POST /api/repositories/explain/stream
"""
import json
from unittest.mock import AsyncMock, patch

import pytest

from app.services.code_extraction_service import ExtractedFile, ExtractionStatus
from app.services.llm_service import LLMNotConfiguredError, LLMProviderError


def _parse_sse_frames(body: str) -> list[tuple[str, dict]]:
    """Parse raw SSE text into a list of (event_name, parsed_json_data) tuples."""
    frames: list[tuple[str, dict]] = []
    for block in body.split("\n\n"):
        block = block.strip()
        if not block:
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line[len("event:"):].strip()
            elif line.startswith("data:"):
                data_lines.append(line[len("data:"):].strip())
        if data_lines:
            frames.append((event_name, json.loads("\n".join(data_lines))))
    return frames


SAMPLE_PYTHON_FILE = """import os

def helper_add(a: int, b: int) -> int:
    \"\"\"Add two integers.\"\"\"
    return a + b
"""


@pytest.mark.asyncio
async def test_ask_stream_success(async_client):
    fake_vector = [0.0] * 768
    fake_vector[0] = 1.0

    mock_search_results = [
        (
            0.92,
            {
                "chunk_id": "chk_auth_1",
                "file_path": "backend/auth.py",
                "chunk_type": "function",
                "language": "python",
                "start_line": 15,
                "end_line": 35,
                "symbol_name": "verify_token",
                "parent_symbol": "AuthService",
                "source_code": "def verify_token(token):\n    return decode(token)",
                "content_hash": "hash_auth",
            },
        )
    ]

    async def fake_stream_answer(**kwargs):
        yield ("Token verification ", "gemini-2.5-flash")
        yield ("uses `verify_token`.", "gemini-2.5-flash")

    with patch("app.services.embedding_service.EmbeddingService.embed_query", new_callable=AsyncMock, return_value=fake_vector), \
         patch("app.services.vector_store_service.VectorStoreService.search_vectors", return_value=mock_search_results), \
         patch("app.services.llm_service.LLMService.stream_repository_answer", side_effect=fake_stream_answer):

        response = await async_client.post(
            "/api/repositories/ask/stream",
            json={
                "url": "https://github.com/octocat/Hello-World",
                "question": "How is token verification done?",
                "top_k": 5,
                "min_similarity": 0.3,
            },
        )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    frames = _parse_sse_frames(response.text)
    event_names = [name for name, _ in frames]
    assert event_names == ["metadata", "token", "token", "done"]

    meta = frames[0][1]
    assert meta["owner"] == "octocat"
    assert meta["repo"] == "Hello-World"
    assert len(meta["sources"]) == 1
    assert meta["sources"][0]["file_path"] == "backend/auth.py"

    assert frames[1][1]["text"] == "Token verification "
    assert frames[2][1]["text"] == "uses `verify_token`."

    done = frames[3][1]
    assert done["model"] == "gemini-2.5-flash"
    assert done["latency_ms"] >= 0.0


@pytest.mark.asyncio
async def test_ask_stream_provider_error(async_client):
    fake_vector = [0.0] * 768
    fake_vector[0] = 1.0

    mock_search_results = [
        (
            0.9,
            {
                "chunk_id": "chk_1",
                "file_path": "backend/app.py",
                "chunk_type": "function",
                "language": "python",
                "start_line": 1,
                "end_line": 5,
                "symbol_name": "run",
                "parent_symbol": None,
                "source_code": "def run(): pass",
                "content_hash": "hash_1",
            },
        )
    ]

    async def failing_stream(**kwargs):
        raise LLMProviderError("Upstream Gemini 503")
        yield  # pragma: no cover

    with patch("app.services.embedding_service.EmbeddingService.embed_query", new_callable=AsyncMock, return_value=fake_vector), \
         patch("app.services.vector_store_service.VectorStoreService.search_vectors", return_value=mock_search_results), \
         patch("app.services.llm_service.LLMService.stream_repository_answer", side_effect=failing_stream):

        response = await async_client.post(
            "/api/repositories/ask/stream",
            json={
                "url": "https://github.com/octocat/Hello-World",
                "question": "How does run work?",
            },
        )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    frames = _parse_sse_frames(response.text)
    assert frames[0][0] == "metadata"
    assert frames[-1][0] == "error"
    assert frames[-1][1]["status_code"] == 502
    assert "Upstream Gemini 503" in frames[-1][1]["detail"]


@pytest.mark.asyncio
async def test_explain_stream_success(async_client):
    extracted = ExtractedFile(
        path="src/sample.py",
        language="Python",
        size_bytes=len(SAMPLE_PYTHON_FILE),
        content=SAMPLE_PYTHON_FILE,
        status=ExtractionStatus.SUCCESS,
    )

    async def fake_stream_explain(**kwargs):
        yield ("## Purpose\n", "gemini-2.5-flash")
        yield ("Adds two integers.", "gemini-2.5-flash")

    with patch("app.services.code_extraction_service.CodeExtractionService.extract_files", new_callable=AsyncMock, return_value=[extracted]), \
         patch("app.services.llm_service.LLMService.stream_code_explanation", side_effect=fake_stream_explain):

        response = await async_client.post(
            "/api/repositories/explain/stream",
            json={
                "url": "https://github.com/octocat/Hello-World",
                "file_path": "src/sample.py",
                "detail_level": "brief",
            },
        )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    frames = _parse_sse_frames(response.text)
    assert [name for name, _ in frames] == ["metadata", "token", "token", "done"]

    meta = frames[0][1]
    assert meta["owner"] == "octocat"
    assert meta["repo"] == "Hello-World"
    assert meta["file_path"] == "src/sample.py"
    assert meta["language"] == "Python"
    assert meta["detail_level"] == "brief"

    assert frames[1][1]["text"] == "## Purpose\n"
    assert frames[2][1]["text"] == "Adds two integers."
    assert frames[3][1]["model"] == "gemini-2.5-flash"
    assert frames[3][1]["latency_ms"] >= 0.0


@pytest.mark.asyncio
async def test_explain_stream_not_configured_error(async_client):
    extracted = ExtractedFile(
        path="src/sample.py",
        language="Python",
        size_bytes=len(SAMPLE_PYTHON_FILE),
        content=SAMPLE_PYTHON_FILE,
        status=ExtractionStatus.SUCCESS,
    )

    async def unconfigured_stream(**kwargs):
        raise LLMNotConfiguredError("GEMINI_API_KEY is not configured")
        yield  # pragma: no cover

    with patch("app.services.code_extraction_service.CodeExtractionService.extract_files", new_callable=AsyncMock, return_value=[extracted]), \
         patch("app.services.llm_service.LLMService.stream_code_explanation", side_effect=unconfigured_stream):

        response = await async_client.post(
            "/api/repositories/explain/stream",
            json={
                "url": "https://github.com/octocat/Hello-World",
                "file_path": "src/sample.py",
                "detail_level": "brief",
            },
        )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    frames = _parse_sse_frames(response.text)
    assert frames[0][0] == "metadata"
    assert frames[-1][0] == "error"
    assert frames[-1][1]["status_code"] == 503
    assert "GEMINI_API_KEY" in frames[-1][1]["detail"]
