"""
API route tests for POST /api/repositories/explain (Phase 7A).
"""
import pytest
from httpx import AsyncClient, ASGITransport
from unittest.mock import AsyncMock, patch

from app.main import app
from app.services.code_extraction_service import ExtractedFile, ExtractionStatus
from app.services.llm_service import LLMNotConfiguredError


@pytest.fixture
def anyio_backend():
    return "asyncio"


SAMPLE_PYTHON_FILE = """import os

def helper_add(a: int, b: int) -> int:
    \"\"\"Add two integers.\"\"\"
    return a + b

class Greeter:
    def greet(self, name: str) -> str:
        return f"Hello, {name}"
"""


@pytest.mark.asyncio
async def test_explain_full_file_success():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        extracted = ExtractedFile(
            path="src/sample.py",
            language="Python",
            size_bytes=len(SAMPLE_PYTHON_FILE),
            content=SAMPLE_PYTHON_FILE,
            status=ExtractionStatus.SUCCESS,
        )

        with patch("app.services.code_extraction_service.CodeExtractionService.extract_files", new_callable=AsyncMock, return_value=[extracted]), \
             patch("app.services.llm_service.LLMService.explain_code", new_callable=AsyncMock) as mock_explain:

            mock_explain.return_value = ("## Purpose\nProvides math and greeting utilities.", "gemini-3.5-flash-lite")

            response = await client.post(
                "/api/repositories/explain",
                json={
                    "url": "https://github.com/octocat/Hello-World",
                    "file_path": "src/sample.py",
                    "detail_level": "brief",
                },
            )

            assert response.status_code == 200
            data = response.json()
            assert data["owner"] == "octocat"
            assert data["repo"] == "Hello-World"
            assert data["file_path"] == "src/sample.py"
            assert data["language"] == "Python"
            assert data["symbol_name"] is None
            assert data["symbol_kind"] is None
            assert data["start_line"] == 1
            assert data["end_line"] == len(SAMPLE_PYTHON_FILE.splitlines())
            assert data["detail_level"] == "brief"
            assert data["model"] == "gemini-3.5-flash-lite"
            assert "## Purpose" in data["explanation"]
            assert data["processing_time_ms"] >= 0.0

            mock_explain.assert_awaited_once()
            _, kwargs = mock_explain.call_args
            assert kwargs["detail_level"] == "brief"
            assert "import os" in kwargs["imports"]


@pytest.mark.asyncio
async def test_explain_symbol_success_slices_lines():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        extracted = ExtractedFile(
            path="src/sample.py",
            language="Python",
            size_bytes=len(SAMPLE_PYTHON_FILE),
            content=SAMPLE_PYTHON_FILE,
            status=ExtractionStatus.SUCCESS,
        )

        with patch("app.services.code_extraction_service.CodeExtractionService.extract_files", new_callable=AsyncMock, return_value=[extracted]), \
             patch("app.services.llm_service.LLMService.explain_code", new_callable=AsyncMock) as mock_explain:

            mock_explain.return_value = ("## Purpose\nAdds two integers.", "gemini-3.5-flash-lite")

            response = await client.post(
                "/api/repositories/explain",
                json={
                    "url": "octocat/Hello-World",
                    "file_path": "src/sample.py",
                    "symbol_name": "helper_add",
                    "detail_level": "beginner",
                },
            )

            assert response.status_code == 200
            data = response.json()
            assert data["symbol_name"] == "helper_add"
            assert data["symbol_kind"] == "function"
            assert data["start_line"] == 3
            assert data["end_line"] == 5
            assert data["detail_level"] == "beginner"

            _, kwargs = mock_explain.call_args
            assert "def helper_add(a: int, b: int) -> int:" in kwargs["source_code"]
            assert "class Greeter" not in kwargs["source_code"]


@pytest.mark.asyncio
async def test_explain_missing_symbol_returns_404():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        extracted = ExtractedFile(
            path="src/sample.py",
            language="Python",
            size_bytes=len(SAMPLE_PYTHON_FILE),
            content=SAMPLE_PYTHON_FILE,
            status=ExtractionStatus.SUCCESS,
        )

        with patch("app.services.code_extraction_service.CodeExtractionService.extract_files", new_callable=AsyncMock, return_value=[extracted]):
            response = await client.post(
                "/api/repositories/explain",
                json={
                    "url": "octocat/Hello-World",
                    "file_path": "src/sample.py",
                    "symbol_name": "nonexistent_func",
                },
            )

            assert response.status_code == 404
            detail = response.json()["detail"]
            assert "nonexistent_func" in detail
            assert "helper_add" in detail


@pytest.mark.asyncio
async def test_explain_path_traversal_returns_400():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            "/api/repositories/explain",
            json={
                "url": "octocat/Hello-World",
                "file_path": "../secret.py",
            },
        )
        assert response.status_code == 400
        assert "Invalid file path" in response.json()["detail"]


@pytest.mark.asyncio
async def test_explain_llm_not_configured_returns_503():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        extracted = ExtractedFile(
            path="src/sample.py",
            language="Python",
            size_bytes=len(SAMPLE_PYTHON_FILE),
            content=SAMPLE_PYTHON_FILE,
            status=ExtractionStatus.SUCCESS,
        )

        with patch("app.services.code_extraction_service.CodeExtractionService.extract_files", new_callable=AsyncMock, return_value=[extracted]), \
             patch("app.services.llm_service.LLMService.explain_code", new_callable=AsyncMock, side_effect=LLMNotConfiguredError("GEMINI_API_KEY missing")):

            response = await client.post(
                "/api/repositories/explain",
                json={
                    "url": "octocat/Hello-World",
                    "file_path": "src/sample.py",
                },
            )

            assert response.status_code == 503
            assert "GEMINI_API_KEY missing" in response.json()["detail"]


@pytest.mark.asyncio
async def test_explain_invalid_detail_level_returns_422():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            "/api/repositories/explain",
            json={
                "url": "octocat/Hello-World",
                "file_path": "src/sample.py",
                "detail_level": "expert_only",
            },
        )
        assert response.status_code == 422
