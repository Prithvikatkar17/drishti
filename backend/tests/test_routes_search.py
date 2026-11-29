"""
API route tests for POST /api/repositories/search (Phase 5D-1).
"""

import pytest
from httpx import AsyncClient, ASGITransport
from unittest.mock import AsyncMock, patch

from app.main import app
from app.services.vector_store_service import RepositoryNotIndexedError


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.mark.asyncio
async def test_search_repo_success():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        fake_vector = [0.0] * 768
        fake_vector[0] = 1.0

        mock_search_results = [
            (
                0.95,
                {
                    "chunk_id": "chunk_abc123",
                    "file_path": "backend/auth.py",
                    "chunk_type": "function",
                    "language": "python",
                    "start_line": 10,
                    "end_line": 25,
                    "name": "authenticate_user",
                    "parent_symbol": "AuthService",
                    "signature": "def authenticate_user(token: str)",
                    "docstring": "Validates a bearer JWT token.",
                    "source_code": "def authenticate_user(token: str):\n    return verify(token)",
                    "content_hash": "a1b2c3d4",
                },
            )
        ]

        with patch("app.services.embedding_service.EmbeddingService.embed_query", new_callable=AsyncMock) as mock_embed, \
             patch("app.services.vector_store_service.VectorStoreService.search_vectors", return_value=mock_search_results) as mock_search:

            mock_embed.return_value = fake_vector

            response = await client.post(
                "/api/repositories/search",
                json={
                    "url": "https://github.com/octocat/Hello-World",
                    "query": "find authentication function",
                    "top_k": 5,
                    "min_similarity": 0.5,
                    "language_filter": "python",
                },
            )

            assert response.status_code == 200
            data = response.json()
            assert data["owner"] == "octocat"
            assert data["repo"] == "Hello-World"
            assert data["query"] == "find authentication function"
            assert data["total_results"] == 1
            assert data["processing_time_ms"] >= 0.0

            result_item = data["results"][0]
            assert result_item["chunk_id"] == "chunk_abc123"
            assert result_item["file_path"] == "backend/auth.py"
            assert result_item["parent"] == "AuthService"
            assert result_item["symbol_name"] == "authenticate_user"
            assert result_item["similarity_score"] == 0.95
            assert result_item["source_code"] == "def authenticate_user(token: str):\n    return verify(token)"
            assert "vector" not in result_item  # Must NEVER leak raw vectors

            mock_embed.assert_awaited_once_with("find authentication function")
            mock_search.assert_called_once_with(
                repo_owner="octocat",
                repo_name="Hello-World",
                query_vector=fake_vector,
                top_k=5,
                min_similarity=0.5,
                file_path_filter=None,
                language_filter="python",
            )


@pytest.mark.asyncio
async def test_search_repo_unindexed_returns_404():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        with patch("app.services.embedding_service.EmbeddingService.embed_query", new_callable=AsyncMock) as mock_embed, \
             patch("app.services.vector_store_service.VectorStoreService.search_vectors", side_effect=RepositoryNotIndexedError("No index")):

            mock_embed.return_value = [1.0] + [0.0] * 767

            response = await client.post(
                "/api/repositories/search",
                json={
                    "url": "https://github.com/octocat/unindexed-repo",
                    "query": "query",
                },
            )

            assert response.status_code == 404
            assert "not indexed" in response.json()["detail"].lower()


@pytest.mark.asyncio
async def test_search_repo_invalid_url_returns_400():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            "/api/repositories/search",
            json={
                "url": "invalid-url",
                "query": "test query",
            },
        )
        assert response.status_code == 400
        assert "Invalid repository URL" in response.json()["detail"]


@pytest.mark.asyncio
async def test_search_repo_empty_query_returns_422():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            "/api/repositories/search",
            json={
                "url": "https://github.com/octocat/Hello-World",
                "query": "",
            },
        )
        assert response.status_code == 422


@pytest.mark.asyncio
async def test_search_repo_invalid_top_k_returns_422():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            "/api/repositories/search",
            json={
                "url": "https://github.com/octocat/Hello-World",
                "query": "search something",
                "top_k": 0,  # Below min 1
            },
        )
        assert response.status_code == 422
