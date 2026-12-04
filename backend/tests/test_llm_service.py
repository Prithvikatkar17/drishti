"""
Unit tests for LLMService (Phase 6B-1).
"""
import pytest
import httpx
from unittest.mock import AsyncMock, patch

from app.config import settings
from app.services.llm_service import (
    LLMService,
    LLMNotConfiguredError,
    LLMProviderError,
)


def test_build_context_formatting_and_truncation():
    chunks = [
        {
            "file_path": "src/auth.py",
            "start_line": 10,
            "end_line": 20,
            "symbol_name": "login",
            "chunk_type": "function",
            "source_code": "def login():\n    return True",
        },
        {
            "file_path": "src/db.py",
            "start_line": 1,
            "end_line": 30,
            "symbol_name": "Database",
            "chunk_type": "class",
            "source_code": "class Database:\n    pass",
        },
        {
            "file_path": "src/empty.py",
            "start_line": 1,
            "end_line": 2,
            "symbol_name": "empty",
            "chunk_type": "file",
            "source_code": "   \n  ",  # empty, should be skipped
        },
    ]

    context = LLMService.build_context(chunks, max_chars=1000)
    assert "src/auth.py (Lines 10-20)" in context
    assert "Symbol: login (function)" in context
    assert "def login():" in context
    assert "src/db.py (Lines 1-30)" in context
    assert "src/empty.py" not in context

    # Test truncation
    truncated = LLMService.build_context(chunks, max_chars=80)
    assert "src/auth.py" in truncated
    assert "src/db.py" not in truncated


@pytest.mark.asyncio
async def test_llm_service_missing_api_key_raises_error(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    service = LLMService(api_key=None)
    with pytest.raises(LLMNotConfiguredError, match="Gemini API key is not configured"):
        await service.generate_answer(
            repo_identifier="octocat/Hello-World",
            question="What does this do?",
            chunks=[{"file_path": "a.py", "source_code": "code"}],
        )

    service_empty = LLMService(api_key="   ")
    with pytest.raises(LLMNotConfiguredError):
        await service_empty.generate_answer(
            repo_identifier="octocat/Hello-World",
            question="What does this do?",
            chunks=[{"file_path": "a.py", "source_code": "code"}],
        )


@pytest.mark.asyncio
async def test_llm_service_success_mocked():
    fake_api_key = "AIzaSyFakeKey123"
    service = LLMService(api_key=fake_api_key, model="gemini-3.8-flash")

    mock_gemini_response = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": "The function `login` in [src/auth.py:10-20] authenticates the user."
                        }
                    ]
                }
            }
        ]
    }

    chunks = [
        {
            "file_path": "src/auth.py",
            "start_line": 10,
            "end_line": 20,
            "symbol_name": "login",
            "chunk_type": "function",
            "source_code": "def login():\n    return True",
        }
    ]

    mock_response = httpx.Response(
        status_code=200,
        json=mock_gemini_response,
        request=httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent"),
    )

    with patch("httpx.AsyncClient.post", new_callable=AsyncMock, return_value=mock_response) as mock_post:
        answer, model = await service.generate_answer(
            repo_identifier="test/repo",
            question="How does login work?",
            chunks=chunks,
        )

        assert "The function `login` in [src/auth.py:10-20]" in answer
        assert model == "gemini-3.8-flash"

        # Verify endpoint and header
        mock_post.assert_called_once()
        call_args, call_kwargs = mock_post.call_args
        called_url = call_args[0]
        called_headers = call_kwargs["headers"]

        # API key MUST be in headers, NEVER in query params
        assert "key=" not in called_url
        assert called_headers.get("x-goog-api-key") == fake_api_key


@pytest.mark.asyncio
async def test_llm_service_http_500_raises_provider_error():
    service = LLMService(api_key="AIzaSyFakeKey123", model="gemini-3.8-flash")

    mock_response = httpx.Response(
        status_code=500,
        text="Internal Server Error at Gemini Gateway",
        request=httpx.Request("POST", "https://generativelanguage.googleapis.com"),
    )

    with patch("httpx.AsyncClient.post", new_callable=AsyncMock, return_value=mock_response):
        with pytest.raises(LLMProviderError, match="Gemini API returned status 500"):
            await service.generate_answer(
                repo_identifier="test/repo",
                question="query",
                chunks=[{"file_path": "a.py", "source_code": "pass"}],
            )


@pytest.mark.asyncio
async def test_llm_service_timeout_raises_provider_error():
    service = LLMService(api_key="AIzaSyFakeKey123", timeout_seconds=1.0)

    with patch("httpx.AsyncClient.post", new_callable=AsyncMock, side_effect=httpx.TimeoutException("Read timed out")):
        with pytest.raises(LLMProviderError, match="timed out after 1.0s"):
            await service.generate_answer(
                repo_identifier="test/repo",
                question="query",
                chunks=[{"file_path": "a.py", "source_code": "pass"}],
            )


@pytest.mark.asyncio
async def test_llm_service_retry_transient_503_success():
    service = LLMService(api_key="AIzaSyFakeKey123", model="gemini-3.5-flash-lite")

    resp_503 = httpx.Response(
        status_code=503,
        text="The model is overloaded. Please try again later.",
        request=httpx.Request("POST", "https://generativelanguage.googleapis.com"),
    )
    resp_200 = httpx.Response(
        status_code=200,
        json={
            "candidates": [
                {
                    "content": {
                        "parts": [{"text": "Recovered answer from retry."}]
                    }
                }
            ]
        },
        request=httpx.Request("POST", "https://generativelanguage.googleapis.com"),
    )

    with patch("httpx.AsyncClient.post", new_callable=AsyncMock, side_effect=[resp_503, resp_200]) as mock_post, \
         patch("asyncio.sleep", new_callable=AsyncMock) as mock_sleep:

        answer, model = await service.generate_answer(
            repo_identifier="test/repo",
            question="query",
            chunks=[{"file_path": "a.py", "source_code": "pass"}],
        )

        assert answer == "Recovered answer from retry."
        assert model == "gemini-3.5-flash-lite"
        assert mock_post.call_count == 2
        mock_sleep.assert_awaited_once_with(1.0)


@pytest.mark.asyncio
async def test_llm_service_fallback_model_on_503(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_FALLBACK_MODEL", "gemini-2.5-flash-lite")
    service = LLMService(api_key="AIzaSyFakeKey123", model="gemini-3.5-flash-lite")

    resp_503 = httpx.Response(
        status_code=503,
        text="Primary model overloaded.",
        request=httpx.Request("POST", "https://generativelanguage.googleapis.com"),
    )
    resp_200 = httpx.Response(
        status_code=200,
        json={
            "candidates": [
                {
                    "content": {
                        "parts": [{"text": "Answer served by fallback model."}]
                    }
                }
            ]
        },
        request=httpx.Request("POST", "https://generativelanguage.googleapis.com"),
    )

    with patch(
        "httpx.AsyncClient.post",
        new_callable=AsyncMock,
        side_effect=[resp_503, resp_503, resp_503, resp_200],
    ) as mock_post, patch("asyncio.sleep", new_callable=AsyncMock) as mock_sleep:
        answer, model = await service.generate_answer(
            repo_identifier="test/repo",
            question="query",
            chunks=[{"file_path": "a.py", "source_code": "pass"}],
        )

    assert answer == "Answer served by fallback model."
    assert model == "gemini-2.5-flash-lite"
    assert mock_post.call_count == 4
    assert "gemini-2.5-flash-lite:generateContent" in mock_post.call_args_list[-1].args[0]
    assert mock_sleep.await_count == 2


@pytest.mark.asyncio
async def test_explain_code_missing_api_key_raises_error(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    service = LLMService(api_key="")
    with pytest.raises(LLMNotConfiguredError, match="Gemini API key is not configured"):
        await service.explain_code(
            repo_identifier="octocat/Hello-World",
            file_path="app.py",
            language="Python",
            source_code="def hello(): pass",
        )


@pytest.mark.asyncio
async def test_explain_code_prompt_formatting_and_truncation():
    fake_api_key = "AIzaSyFakeKey123"
    service = LLMService(
        api_key=fake_api_key,
        model="gemini-3.5-flash-lite",
        max_context_chars=40,
    )

    mock_response = httpx.Response(
        status_code=200,
        json={
            "candidates": [
                {
                    "content": {
                        "parts": [{"text": "## Purpose\nExplains the target function."}]
                    }
                }
            ]
        },
        request=httpx.Request("POST", "https://generativelanguage.googleapis.com"),
    )

    long_code = "def long_function():\n    return 'x' * 100\n"

    with patch("httpx.AsyncClient.post", new_callable=AsyncMock, return_value=mock_response) as mock_post:
        explanation, model = await service.explain_code(
            repo_identifier="octocat/Hello-World",
            file_path="src/utils.py",
            language="Python",
            source_code=long_code,
            symbol_name="long_function",
            symbol_kind="function",
            start_line=10,
            end_line=12,
            imports=["os", "sys"],
            detail_level="brief",
        )

        assert "## Purpose" in explanation
        assert model == "gemini-3.5-flash-lite"

        mock_post.assert_called_once()
        _, call_kwargs = mock_post.call_args
        assert call_kwargs["headers"]["x-goog-api-key"] == fake_api_key

        payload = call_kwargs["json"]
        sys_text = payload["systemInstruction"]["parts"][0]["text"]
        user_text = payload["contents"][0]["parts"][0]["text"]

        assert "concise and high-level" in sys_text
        assert "## Purpose" in sys_text
        assert "## Notable Edge Cases" in sys_text
        assert "Symbol: long_function (function) in src/utils.py (Python) [Lines 10-12]" in user_text
        assert "- os" in user_text
        assert "[truncated to fit context limit]" in user_text


@pytest.mark.asyncio
async def test_explain_code_beginner_tone():
    service = LLMService(api_key="AIzaSyFakeKey123", model="gemini-3.5-flash-lite")

    mock_response = httpx.Response(
        status_code=200,
        json={
            "candidates": [
                {
                    "content": {
                        "parts": [{"text": "## Purpose\nBeginner friendly explanation."}]
                    }
                }
            ]
        },
        request=httpx.Request("POST", "https://generativelanguage.googleapis.com"),
    )

    with patch("httpx.AsyncClient.post", new_callable=AsyncMock, return_value=mock_response) as mock_post:
        await service.explain_code(
            repo_identifier="octocat/Hello-World",
            file_path="main.py",
            language="Python",
            source_code="print('hi')",
            detail_level="beginner",
        )

        payload = mock_post.call_args.kwargs["json"]
        sys_text = payload["systemInstruction"]["parts"][0]["text"]
        assert "accessible language" in sys_text


