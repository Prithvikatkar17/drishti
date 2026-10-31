import pytest
from app.services.github_service import GitHubService, InvalidRepositoryURLError


def test_parse_valid_https_url():
    owner, repo = GitHubService.parse_repo_url("https://github.com/facebook/react")
    assert owner == "facebook"
    assert repo == "react"


def test_parse_valid_http_url():
    owner, repo = GitHubService.parse_repo_url("http://github.com/astral-sh/uv")
    assert owner == "astral-sh"
    assert repo == "uv"


def test_parse_valid_shorthand():
    owner, repo = GitHubService.parse_repo_url("fastapi/fastapi")
    assert owner == "fastapi"
    assert repo == "fastapi"


def test_parse_valid_url_with_git_extension():
    owner, repo = GitHubService.parse_repo_url("https://github.com/shadcn-ui/ui.git")
    assert owner == "shadcn-ui"
    assert repo == "ui"


def test_parse_valid_url_with_trailing_slash():
    owner, repo = GitHubService.parse_repo_url("https://github.com/vercel/next.js/")
    assert owner == "vercel"
    assert repo == "next.js"


def test_parse_valid_shorthand_with_trailing_slash():
    owner, repo = GitHubService.parse_repo_url("vercel/next.js/")
    assert owner == "vercel"
    assert repo == "next.js"


def test_parse_valid_ssh_url():
    owner, repo = GitHubService.parse_repo_url("git@github.com:golang/go.git")
    assert owner == "golang"
    assert repo == "go"


def test_parse_url_with_tree_subpath():
    owner, repo = GitHubService.parse_repo_url("https://github.com/tailwindlabs/tailwindcss/tree/main/packages")
    assert owner == "tailwindlabs"
    assert repo == "tailwindcss"


def test_parse_whitespace_padded():
    owner, repo = GitHubService.parse_repo_url("   facebook/react   ")
    assert owner == "facebook"
    assert repo == "react"


def test_reject_empty_string():
    with pytest.raises(InvalidRepositoryURLError):
        GitHubService.parse_repo_url("")


def test_reject_whitespace_only():
    with pytest.raises(InvalidRepositoryURLError):
        GitHubService.parse_repo_url("     ")


def test_reject_single_identifier():
    with pytest.raises(InvalidRepositoryURLError):
        GitHubService.parse_repo_url("react")


def test_reject_non_github_host():
    with pytest.raises(InvalidRepositoryURLError):
        GitHubService.parse_repo_url("https://gitlab.com/gitlab-org/gitlab")


def test_reject_invalid_characters():
    with pytest.raises(InvalidRepositoryURLError):
        GitHubService.parse_repo_url("owner/repo with spaces")

