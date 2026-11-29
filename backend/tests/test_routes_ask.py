"""
API route tests for POST /api/repositories/ask (Phase 6B-1).
"""
import pytest
from httpx import AsyncClient, ASGITransport
from unittest.mock import AsyncMock, patch

from app.main import app
from app.services.vector_store_service import RepositoryNotIndexedError
from app.services.llm_service import LLMNotConfiguredError, LLMProviderError


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.mark.asyncio
async def test_ask_repo_success():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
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

        with patch("app.services.embedding_service.EmbeddingService.embed_query", new_callable=AsyncMock) as mock_embed, \
             patch("app.services.vector_store_service.VectorStoreService.search_vectors", return_value=mock_search_results) as mock_search, \
             patch("app.services.llm_service.LLMService.generate_answer", new_callable=AsyncMock) as mock_llm:

            mock_embed.return_value = fake_vector
            mock_llm.return_value = (
                "Token verification is implemented in [backend/auth.py:15-35] using `verify_token`.",
                "gemini-3.8-flash",
            )

            response = await client.post(
                "/api/repositories/ask",
                json={
                    "url": "https://github.com/octocat/Hello-World",
                    "question": "How is token verification done?",
                    "top_k": 5,
                    "min_similarity": 0.3,
                },
            )

            assert response.status_code == 200
            data = response.json()
            assert data["owner"] == "octocat"
            assert data["repo"] == "Hello-World"
            assert data["question"] == "How is token verification done?"
            assert "Token verification is implemented in [backend/auth.py:15-35]" in data["answer"]
            assert data["model"] == "gemini-3.8-flash"
            assert data["processing_time_ms"] >= 0.0

            assert len(data["citations"]) == 1
            citation = data["citations"][0]
            assert citation["chunk_id"] == "chk_auth_1"
            assert citation["file_path"] == "backend/auth.py"
            assert citation["symbol_name"] == "verify_token"
            assert citation["start_line"] == 15
            assert citation["end_line"] == 35
            assert citation["similarity_score"] == 0.92


@pytest.mark.asyncio
async def test_ask_repo_unindexed_returns_404():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        with patch("app.services.embedding_service.EmbeddingService.embed_query", new_callable=AsyncMock) as mock_embed, \
             patch("app.services.vector_store_service.VectorStoreService.search_vectors", side_effect=RepositoryNotIndexedError("No index")):

            mock_embed.return_value = [1.0] + [0.0] * 767

            response = await client.post(
                "/api/repositories/ask",
                json={
                    "url": "https://github.com/octocat/unindexed-repo",
                    "question": "What is this repository?",
                },
            )

            assert response.status_code == 404
            assert "not indexed" in response.json()["detail"].lower()


@pytest.mark.asyncio
async def test_ask_repo_llm_not_configured_returns_503():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        mock_search_results = [
            (
                0.85,
                {
                    "chunk_id": "chk_1",
                    "file_path": "main.py",
                    "source_code": "print('hello')",
                },
            )
        ]

        with patch("app.services.embedding_service.EmbeddingService.embed_query", new_callable=AsyncMock, return_value=[1.0] + [0.0]*767), \
             patch("app.services.vector_store_service.VectorStoreService.search_vectors", return_value=mock_search_results), \
             patch("app.services.llm_service.LLMService.generate_answer", new_callable=AsyncMock, side_effect=LLMNotConfiguredError("API key missing")):

            response = await client.post(
                "/api/repositories/ask",
                json={
                    "url": "https://github.com/octocat/Hello-World",
                    "question": "What does main.py do?",
                },
            )

            assert response.status_code == 503
            assert "API key missing" in response.json()["detail"]


@pytest.mark.asyncio
async def test_ask_repo_zero_matching_chunks_returns_fallback_without_llm():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Search returns empty list or chunks with empty source_code
        mock_search_results = [
            (
                0.85,
                {
                    "chunk_id": "chk_legacy",
                    "file_path": "main.py",
                    "source_code": "",  # legacy without source_code
                },
            )
        ]

        with patch("app.services.embedding_service.EmbeddingService.embed_query", new_callable=AsyncMock, return_value=[1.0] + [0.0]*767), \
             patch("app.services.vector_store_service.VectorStoreService.search_vectors", return_value=mock_search_results), \
             patch("app.services.llm_service.LLMService.generate_answer", new_callable=AsyncMock) as mock_llm:

            response = await client.post(
                "/api/repositories/ask",
                json={
                    "url": "https://github.com/octocat/Hello-World",
                    "question": "Any relevant code?",
                },
            )

            assert response.status_code == 200
            data = response.json()
            assert "No relevant indexed code chunks were found" in data["answer"]
            assert data["citations"] == []
            assert data["model"] == "none"

            # Must NOT call the LLM service
            mock_llm.assert_not_called()


@pytest.mark.asyncio
async def test_ask_repo_invalid_inputs_returns_422():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Empty question
        res1 = await client.post(
            "/api/repositories/ask",
            json={
                "url": "https://github.com/octocat/Hello-World",
                "question": "",
            },
        )
        assert res1.status_code == 422

        # Invalid top_k
        res2 = await client.post(
            "/api/repositories/ask",
            json={
                "url": "https://github.com/octocat/Hello-World",
                "question": "question?",
                "top_k": 0,
            },
        )
        assert res2.status_code == 422
