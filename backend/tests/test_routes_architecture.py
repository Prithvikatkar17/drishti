"""
Unit and route tests for POST /api/repositories/architecture (Phase 8A).
"""
import base64
import json
import shutil
import tempfile
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from app.config import settings
from app.services.vector_store_service import VectorStoreService


def _mock_github_json(status_code: int, payload: dict) -> httpx.Response:
    return httpx.Response(status_code=status_code, json=payload)


def _mock_file_content_resp(content_str: str) -> httpx.Response:
    b64 = base64.b64encode(content_str.encode("utf-8")).decode("utf-8")
    return httpx.Response(
        status_code=200,
        json={"type": "file", "encoding": "base64", "content": b64, "size": len(content_str)},
    )


def _inspect_side_effect():
    return [
        _mock_github_json(
            200,
            {
                "name": "archrepo",
                "full_name": "org/archrepo",
                "owner": {"login": "org", "avatar_url": ""},
                "description": "Test repo for architecture generation",
                "language": "Python",
                "stargazers_count": 42,
                "forks_count": 5,
                "open_issues_count": 1,
                "default_branch": "main",
                "visibility": "public",
                "topics": ["python", "api"],
                "html_url": "https://github.com/org/archrepo",
                "created_at": "2024-01-01T00:00:00Z",
                "updated_at": "2024-06-01T00:00:00Z",
            },
        ),
        _mock_github_json(
            200,
            {
                "sha": "main",
                "truncated": False,
                "tree": [
                    {"path": "README.md", "type": "blob", "size": 120},
                    {"path": "pyproject.toml", "type": "blob", "size": 90},
                    {"path": "archrepo/main.py", "type": "blob", "size": 150},
                    {"path": "archrepo/utils.py", "type": "blob", "size": 80},
                ],
            },
        ),
    ]


@pytest.fixture
def temp_arch_store():
    d = tempfile.mkdtemp(prefix="drishti_arch_test_")
    svc = VectorStoreService(storage_dir=d)
    with patch("app.routes.repository.VectorStoreService", return_value=svc):
        yield svc
    shutil.rmtree(d, ignore_errors=True)


@pytest.mark.asyncio
async def test_architecture_fresh_cached_and_force_refresh(async_client, temp_arch_store, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "AIzaFakeTestKey")

    gemini_payload_1 = {
        "architecture_pattern": "Layered Modular API",
        "summary": "A Python service with clear routing and core domain layers.",
        "layers": [
            {
                "name": "Application Core",
                "responsibility": "Handles core entrypoint and routing.",
                "technologies": ["Python"],
                "key_files": ["archrepo/main.py"],
            }
        ],
        "data_flow": ["1. Request enters archrepo/main.py"],
        "mermaid_diagram": '```mermaid\nflowchart TD\n    API["FastAPI App"] --> Core["Core Module"]\n```',
    }
    gemini_payload_2 = {
        **gemini_payload_1,
        "architecture_pattern": "Refreshed Layered API",
    }

    file_responses = _inspect_side_effect() + [
        _mock_file_content_resp("# ArchRepo\nSample README"),
        _mock_file_content_resp("[project]\nname = 'archrepo'\n"),
        _mock_file_content_resp("from archrepo.utils import helper\n\ndef main():\n    return helper()\n"),
        _mock_file_content_resp("def helper():\n    return 'ok'\n"),
    ]

    # 1. Fresh generation (cached=False)
    with patch("httpx.AsyncClient.get", side_effect=file_responses), \
         patch(
             "app.services.llm_service.LLMService._call_gemini",
             new_callable=AsyncMock,
             return_value=(json.dumps(gemini_payload_1), "gemini-3.5-flash-lite"),
         ) as mock_gemini_1:
        resp1 = await async_client.post(
            "/api/repositories/architecture",
            json={"url": "https://github.com/org/archrepo"},
        )
        mock_gemini_1.assert_called_once()

    assert resp1.status_code == 200
    data1 = resp1.json()
    assert data1["cached"] is False
    assert data1["owner"] == "org"
    assert data1["repo"] == "archrepo"
    assert data1["branch"] == "main"
    assert data1["architecture_pattern"] == "Layered Modular API"
    assert len(data1["layers"]) == 1
    assert data1["layers"][0]["key_files"] == ["archrepo/main.py"]
    assert not data1["mermaid_diagram"].startswith("```")
    assert 'flowchart TD' in data1["mermaid_diagram"]

    # 2. Repeat call -> served from SQLite cache (cached=True), Gemini NOT called
    with patch("httpx.AsyncClient.get", side_effect=_inspect_side_effect()), \
         patch("app.services.llm_service.LLMService.generate_architecture", new_callable=AsyncMock) as mock_gen:
        resp2 = await async_client.post(
            "/api/repositories/architecture",
            json={"url": "https://github.com/org/archrepo"},
        )
        mock_gen.assert_not_called()

    assert resp2.status_code == 200
    data2 = resp2.json()
    assert data2["cached"] is True
    assert data2["architecture_pattern"] == "Layered Modular API"

    # 3. force_refresh=True -> bypasses cache and regenerates
    file_responses_2 = _inspect_side_effect() + [
        _mock_file_content_resp("# ArchRepo\nSample README"),
        _mock_file_content_resp("[project]\nname = 'archrepo'\n"),
        _mock_file_content_resp("from archrepo.utils import helper\n\ndef main():\n    return helper()\n"),
        _mock_file_content_resp("def helper():\n    return 'ok'\n"),
    ]
    with patch("httpx.AsyncClient.get", side_effect=file_responses_2), \
         patch(
             "app.services.llm_service.LLMService._call_gemini",
             new_callable=AsyncMock,
             return_value=(json.dumps(gemini_payload_2), "gemini-3.5-flash-lite"),
         ) as mock_gemini_2:
        resp3 = await async_client.post(
            "/api/repositories/architecture",
            json={"url": "https://github.com/org/archrepo", "force_refresh": True},
        )
        mock_gemini_2.assert_called_once()

    assert resp3.status_code == 200
    data3 = resp3.json()
    assert data3["cached"] is False
    assert data3["architecture_pattern"] == "Refreshed Layered API"


@pytest.mark.asyncio
async def test_architecture_missing_api_key_returns_503(async_client, temp_arch_store, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)

    file_responses = _inspect_side_effect() + [
        _mock_file_content_resp("# ArchRepo"),
        _mock_file_content_resp("[project]\nname = 'archrepo'\n"),
        _mock_file_content_resp("from archrepo.utils import helper\n\ndef main():\n    pass\n"),
        _mock_file_content_resp("def helper():\n    pass\n"),
    ]
    with patch("httpx.AsyncClient.get", side_effect=file_responses):
        resp = await async_client.post(
            "/api/repositories/architecture",
            json={"url": "https://github.com/org/archrepo"},
        )

    assert resp.status_code == 503
    assert "Gemini API key" in resp.json()["detail"]


@pytest.mark.asyncio
async def test_architecture_dependency_mode_works_offline_without_api_key(
    async_client, temp_arch_store, monkeypatch
):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)

    file_responses = _inspect_side_effect() + [
        _mock_file_content_resp("from archrepo.utils import helper\n\ndef main():\n    return helper()\n"),
        _mock_file_content_resp("from archrepo.main import main\n\ndef helper():\n    return 'ok'\n"),
    ]

    with patch("httpx.AsyncClient.get", side_effect=file_responses):
        resp1 = await async_client.post(
            "/api/repositories/architecture",
            json={"url": "https://github.com/org/archrepo", "diagram_type": "dependency"},
        )

    assert resp1.status_code == 200
    data1 = resp1.json()
    assert data1["diagram_type"] == "dependency"
    assert data1["model"] == "deterministic-ast"
    assert data1["cached"] is False
    assert data1["node_file_map"] == {
        "N0": "archrepo/main.py",
        "N1": "archrepo/utils.py",
    }
    assert len(data1["circular_dependencies"]) >= 1
    assert "flowchart LR" in data1["mermaid_diagram"]
    assert "linkStyle" in data1["mermaid_diagram"]

    # Second call should hit SQLite architecture cache
    with patch("httpx.AsyncClient.get", side_effect=_inspect_side_effect()):
        resp2 = await async_client.post(
            "/api/repositories/architecture",
            json={"url": "https://github.com/org/archrepo", "diagram_type": "dependency"},
        )

    assert resp2.status_code == 200
    data2 = resp2.json()
    assert data2["cached"] is True
    assert data2["diagram_type"] == "dependency"
    assert data2["node_file_map"] == data1["node_file_map"]


@pytest.mark.asyncio
async def test_architecture_sequence_mode(async_client, temp_arch_store, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "AIzaFakeTestKey")

    seq_payload = {
        "architecture_pattern": "Request & Execution Sequence",
        "summary": "Traces execution from main() into helper().",
        "layers": [
            {
                "name": "Entrypoint",
                "responsibility": "Starts request handling",
                "technologies": ["Python"],
                "key_files": ["archrepo/main.py"],
            }
        ],
        "data_flow": ["1. main() calls helper()"],
        "mermaid_diagram": "sequenceDiagram\n    participant Main\n    participant Utils\n    Main->>Utils: helper()",
    }

    file_responses = _inspect_side_effect() + [
        _mock_file_content_resp("# ArchRepo"),
        _mock_file_content_resp("[project]\nname = 'archrepo'\n"),
        _mock_file_content_resp("from archrepo.utils import helper\n\ndef main():\n    return helper()\n"),
        _mock_file_content_resp("def helper():\n    return 'ok'\n"),
    ]

    with patch("httpx.AsyncClient.get", side_effect=file_responses), \
         patch(
             "app.services.llm_service.LLMService._call_gemini",
             new_callable=AsyncMock,
             return_value=(json.dumps(seq_payload), "gemini-3.5-flash-lite"),
         ):
        resp = await async_client.post(
            "/api/repositories/architecture",
            json={"url": "https://github.com/org/archrepo", "diagram_type": "sequence"},
        )

    assert resp.status_code == 200
    data = resp.json()
    assert data["diagram_type"] == "sequence"
    assert data["cached"] is False
    assert data["mermaid_diagram"].startswith("sequenceDiagram")
