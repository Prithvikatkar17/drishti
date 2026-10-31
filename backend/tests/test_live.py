import os
import pytest
from app.services.github_service import GitHubService


@pytest.mark.skipif(
    not os.getenv("RUN_LIVE_TESTS"),
    reason="Set RUN_LIVE_TESTS=1 to run tests against live api.github.com",
)
@pytest.mark.asyncio
async def test_live_github_api_integration():
    service = GitHubService()
    meta, structure, remaining = await service.inspect_repository("astral-sh/uv")
    assert meta.name == "uv"
    assert meta.owner == "astral-sh"
    assert meta.language == "Rust"
    assert structure.total_files > 0
    assert ".rs" in structure.extension_breakdown
