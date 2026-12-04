import re
import os
from typing import Tuple, Dict, Any, Optional, List
import httpx

from app.config import settings
from app.services.file_filter_service import FileFilterService
from app.models.repository import (
    RepositoryMetadata,
    RepositoryStructure,
    FileTreeItem,
)


class InvalidRepositoryURLError(ValueError):
    """Raised when repository URL or shorthand is malformed."""
    pass


class RepositoryNotFoundError(Exception):
    """Raised when repository does not exist on GitHub."""
    pass


class RepositoryAccessDeniedError(Exception):
    """Raised when repository is private or access is restricted."""
    pass


class RateLimitExceededError(Exception):
    """Raised when GitHub API rate limits have been exhausted."""
    pass


class GitHubAPIError(Exception):
    """Raised when GitHub API returns unexpected error or network fails."""
    pass


class GitHubService:
    def __init__(self, token: Optional[str] = None):
        self.token = token or settings.GITHUB_TOKEN
        self.base_url = settings.GITHUB_API_BASE.rstrip("/")
        self.headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "DRISHTI-Backend/0.2.0",
        }
        if self.token:
            self.headers["Authorization"] = f"Bearer {self.token.strip()}"

    @staticmethod
    def parse_repo_url(raw_url: str) -> Tuple[str, str]:
        """
        Parses and validates a GitHub repository URL or shorthand.
        Supports:
          - https://github.com/owner/repo
          - http://github.com/owner/repo
          - github.com/owner/repo
          - git@github.com:owner/repo
          - owner/repo
        Strips trailing slashes, sub-paths (/tree/main/...), and .git extensions.
        """
        if not raw_url or not isinstance(raw_url, str):
            raise InvalidRepositoryURLError("Repository URL or shorthand must be a non-empty string.")

        trimmed = raw_url.strip()
        if not trimmed:
            raise InvalidRepositoryURLError("Repository URL cannot be blank.")

        # Regex patterns
        github_web_pattern = re.compile(
            r"^(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git|\/.*)?$"
        )
        ssh_pattern = re.compile(
            r"^git@github\.com:([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git|\/)?$"
        )
        shorthand_pattern = re.compile(
            r"^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git|\/)?$"
        )

        owner: Optional[str] = None
        repo: Optional[str] = None

        match_web = github_web_pattern.match(trimmed)
        if match_web:
            owner, repo = match_web.group(1), match_web.group(2)
        else:
            match_ssh = ssh_pattern.match(trimmed)
            if match_ssh:
                owner, repo = match_ssh.group(1), match_ssh.group(2)
            else:
                match_shorthand = shorthand_pattern.match(trimmed)
                if match_shorthand:
                    owner, repo = match_shorthand.group(1), match_shorthand.group(2)

        if not owner or not repo:
            raise InvalidRepositoryURLError(
                f"Invalid GitHub repository identifier '{trimmed}'. "
                "Format must be https://github.com/owner/repo or owner/repo."
            )

        # Sanitize owner and repo
        repo = re.sub(r"\.git$", "", repo)

        # Validate owner & repo names per GitHub specifications
        # GitHub username: alphanumeric or single hyphens, 1-39 chars, cannot begin or end with hyphen
        # GitHub repo: 1-100 chars, alphanumeric, hyphens, underscores, dots
        if not re.match(r"^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$", owner):
            raise InvalidRepositoryURLError(
                f"Invalid GitHub owner/organization name '{owner}'."
            )

        if not re.match(r"^[a-zA-Z0-9_.-]{1,100}$", repo):
            raise InvalidRepositoryURLError(
                f"Invalid GitHub repository name '{repo}'."
            )

        return owner, repo

    async def get_repository_metadata(
        self, owner: str, repo: str, client: httpx.AsyncClient
    ) -> Tuple[RepositoryMetadata, Optional[int]]:
        """
        Retrieves top-level repository metadata from GitHub REST API:
        GET /repos/{owner}/{repo}
        """
        url = f"{self.base_url}/repos/{owner}/{repo}"

        try:
            response = await client.get(url, headers=self.headers, timeout=15.0)
        except httpx.TimeoutException:
            raise GitHubAPIError("Timed out while contacting GitHub API. Please check your network connection.")
        except httpx.RequestError as exc:
            raise GitHubAPIError(f"Network error connecting to GitHub: {str(exc)}")

        rate_limit_remaining = None
        if "x-ratelimit-remaining" in response.headers:
            try:
                rate_limit_remaining = int(response.headers["x-ratelimit-remaining"])
            except ValueError:
                pass

        if response.status_code == 404:
            raise RepositoryNotFoundError(
                f"Repository '{owner}/{repo}' not found on GitHub. Verify the spelling or ensure public accessibility."
            )

        if response.status_code in (403, 429):
            if rate_limit_remaining == 0:
                reset_time = response.headers.get("x-ratelimit-reset", "soon")
                raise RateLimitExceededError(
                    "GitHub API rate limit exceeded (60 requests/hour unauthenticated). "
                    "Configure GITHUB_TOKEN in backend/.env to increase quota to 5,000 requests/hour."
                )
            raise RepositoryAccessDeniedError(
                f"Access denied to '{owner}/{repo}'. The repository may be private or protected. "
                "A GitHub Personal Access Token with repository read permissions is required."
            )

        if response.status_code >= 500:
            raise GitHubAPIError(f"GitHub service error (HTTP {response.status_code}). Please retry momentarily.")

        if response.status_code != 200:
            raise GitHubAPIError(
                f"GitHub API returned unexpected status {response.status_code}: {response.text[:200]}"
            )

        data = response.json()
        owner_data = data.get("owner", {})
        owner_login = owner_data.get("login", owner)

        metadata = RepositoryMetadata(
            name=data.get("name", repo),
            owner=owner_login,
            full_name=data.get("full_name", f"{owner_login}/{repo}"),
            description=data.get("description"),
            language=data.get("language"),
            stars=data.get("stargazers_count", 0),
            forks=data.get("forks_count", 0),
            default_branch=data.get("default_branch", "main"),
            created_at=data.get("created_at", ""),
            updated_at=data.get("updated_at", ""),
            pushed_at=data.get("pushed_at"),
            visibility=data.get("visibility", "public"),
            is_private=data.get("private", False),
            open_issues=data.get("open_issues_count", 0),
            size_kb=data.get("size", 0),
            topics=data.get("topics", []),
            html_url=data.get("html_url", f"https://github.com/{owner_login}/{repo}"),
        )

        return metadata, rate_limit_remaining

    async def get_repository_structure(
        self, owner: str, repo: str, default_branch: str, client: httpx.AsyncClient
    ) -> Tuple[RepositoryStructure, Optional[int]]:
        """
        Retrieves the repository tree using Git Trees API:
        GET /repos/{owner}/{repo}/git/trees/{default_branch}?recursive=1
        Filters out directories in settings.EXCLUDED_DIRECTORIES (e.g., node_modules, .git, dist).
        """
        url = f"{self.base_url}/repos/{owner}/{repo}/git/trees/{default_branch}?recursive=1"

        try:
            response = await client.get(url, headers=self.headers, timeout=25.0)
        except httpx.TimeoutException:
            raise GitHubAPIError("Timed out while retrieving repository tree hierarchy.")
        except httpx.RequestError as exc:
            raise GitHubAPIError(f"Network error retrieving file tree: {str(exc)}")

        rate_limit_remaining = None
        if "x-ratelimit-remaining" in response.headers:
            try:
                rate_limit_remaining = int(response.headers["x-ratelimit-remaining"])
            except ValueError:
                pass

        if response.status_code == 404:
            # Empty repository without commits or branches
            return RepositoryStructure(
                total_files=0,
                total_directories=0,
                total_size_bytes=0,
                truncated=False,
                extension_breakdown={},
                excluded_patterns=list(settings.EXCLUDED_DIRECTORIES),
                items=[],
            ), rate_limit_remaining

        if response.status_code in (403, 429):
            if rate_limit_remaining == 0:
                raise RateLimitExceededError(
                    "GitHub API rate limit reached while retrieving tree structure. "
                    "Configure GITHUB_TOKEN in backend/.env to increase quota."
                )
            raise RepositoryAccessDeniedError(
                f"Access to git tree of '{owner}/{repo}' was denied."
            )

        if response.status_code != 200:
            raise GitHubAPIError(
                f"Failed to retrieve repository tree (HTTP {response.status_code}): {response.text[:200]}"
            )

        data = response.json()
        raw_tree: List[Dict[str, Any]] = data.get("tree", [])
        is_truncated: bool = data.get("truncated", False)

        total_files = 0
        total_directories = 0
        total_size = 0
        extension_counts: Dict[str, int] = {}
        filtered_items: List[FileTreeItem] = []

        excluded = settings.EXCLUDED_DIRECTORIES

        for item in raw_tree:
            path = item.get("path", "")
            item_type = item.get("type", "blob")
            size = item.get("size")

            # Check if any segment of path is in excluded directories
            segments = set(path.split("/"))
            if segments.intersection(excluded):
                continue

            extension = None
            if item_type == "blob":
                total_files += 1
                if size:
                    total_size += size

                # Determine extension
                _, ext = os.path.splitext(path)
                if ext:
                    clean_ext = ext.lower()
                    extension = clean_ext
                    extension_counts[clean_ext] = extension_counts.get(clean_ext, 0) + 1
                else:
                    # Files without extension (e.g. Dockerfile, Makefile, LICENSE)
                    filename = path.split("/")[-1].lower()
                    extension_counts[filename] = extension_counts.get(filename, 0) + 1
                    extension = filename
            elif item_type == "tree":
                total_directories += 1

            filtered_items.append(
                FileTreeItem(
                    path=path,
                    type=item_type,
                    size=size,
                    extension=extension,
                )
            )

        # When a large repository exceeds MAX_PREVIEW_ITEMS (e.g. thousands of docs/),
        # prioritize core package/source paths before slicing so downstream extractors
        # and the UI tree don't miss the actual codebase.
        if len(filtered_items) > settings.MAX_PREVIEW_ITEMS:
            filter_service = FileFilterService()
            filtered_items.sort(
                key=lambda item: filter_service.path_priority_tier(item.path, repo_name=repo)
            )
            filtered_items = filtered_items[: settings.MAX_PREVIEW_ITEMS]

        # Sort extensions by frequency
        sorted_extensions = dict(
            sorted(extension_counts.items(), key=lambda kv: kv[1], reverse=True)
        )

        structure = RepositoryStructure(
            total_files=total_files,
            total_directories=total_directories,
            total_size_bytes=total_size,
            truncated=is_truncated,
            extension_breakdown=sorted_extensions,
            excluded_patterns=sorted(list(settings.EXCLUDED_DIRECTORIES)),
            items=filtered_items,
        )

        return structure, rate_limit_remaining

    async def inspect_repository(
        self, raw_url: str
    ) -> Tuple[RepositoryMetadata, RepositoryStructure, Optional[int]]:
        """
        Coordinates full repository inspection:
        1. Parses and validates repository URL.
        2. Retrieves top-level repository metadata.
        3. Retrieves Git Tree file and folder structure.
        """
        owner, repo = self.parse_repo_url(raw_url)

        async with httpx.AsyncClient() as client:
            metadata, rl1 = await self.get_repository_metadata(owner, repo, client)
            structure, rl2 = await self.get_repository_structure(
                owner, repo, metadata.default_branch, client
            )

        remaining = min([r for r in (rl1, rl2) if r is not None], default=None)
        return metadata, structure, remaining

