"""
code_extraction_service.py
==========================
Retrieves actual source-code file contents from GitHub repositories
using the GitHub Contents API.

Safety guarantees
-----------------
* Repository code is NEVER executed.
* Downloaded bytes are decoded as text only — never interpreted.
* Arbitrary URLs from file contents are never followed.
* GitHub credentials are never forwarded to third parties.
* File size and file count limits are enforced before content is stored.
"""
from __future__ import annotations

import asyncio
import base64
import logging
from dataclasses import dataclass
from enum import Enum
from typing import List, Optional

import httpx

from app.config import settings
from app.services.file_filter_service import FileFilterService

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
DEFAULT_MAX_FILE_SIZE_BYTES: int = 512 * 1024         # 512 KB per file
DEFAULT_MAX_FILES_PER_REQUEST: int = 50               # Max files returned per API call
GITHUB_CONTENT_URL_TEMPLATE = "https://api.github.com/repos/{owner}/{repo}/contents/{path}"


# ---------------------------------------------------------------------------
# Result types
# ---------------------------------------------------------------------------
class ExtractionStatus(str, Enum):
    SUCCESS = "success"
    SKIPPED_BINARY = "skipped_binary"
    SKIPPED_MINIFIED = "skipped_minified"
    SKIPPED_GENERATED = "skipped_generated"
    SKIPPED_EXCLUDED_DIR = "skipped_excluded_dir"
    SKIPPED_UNSUPPORTED = "skipped_unsupported"
    SKIPPED_TOO_LARGE = "skipped_too_large"
    SKIPPED_EMPTY = "skipped_empty"
    ERROR_NOT_FOUND = "error_not_found"
    ERROR_RATE_LIMIT = "error_rate_limit"
    ERROR_ENCODING = "error_encoding"
    ERROR_API = "error_api"


@dataclass
class ExtractedFile:
    """Represents one retrieved source-code file."""
    path: str
    language: Optional[str]
    size_bytes: int
    content: Optional[str]          # UTF-8 decoded text, None on error/skip
    status: ExtractionStatus
    error_message: Optional[str] = None

    @property
    def is_successful(self) -> bool:
        return self.status == ExtractionStatus.SUCCESS


# ---------------------------------------------------------------------------
# Exceptions (reuse patterns from github_service.py)
# ---------------------------------------------------------------------------
class ExtractionError(Exception):
    """Base extraction exception."""


class FileTooLargeError(ExtractionError):
    pass


class UnsupportedFileTypeError(ExtractionError):
    pass


# ---------------------------------------------------------------------------
# Service
# ---------------------------------------------------------------------------
class CodeExtractionService:
    """
    Fetches source-code file contents from GitHub repositories.

    Parameters
    ----------
    token:
        Optional GitHub Personal Access Token.  When omitted, the
        ``GITHUB_TOKEN`` setting is used (if configured).
    max_file_size_bytes:
        Files larger than this value (in bytes) are skipped.
    max_files_per_request:
        Maximum number of files returned by ``extract_files()``.
    """

    def __init__(
        self,
        token: Optional[str] = None,
        max_file_size_bytes: int = DEFAULT_MAX_FILE_SIZE_BYTES,
        max_files_per_request: int = DEFAULT_MAX_FILES_PER_REQUEST,
    ) -> None:
        self.token = token or settings.GITHUB_TOKEN
        self.max_file_size_bytes = max_file_size_bytes
        self.max_files_per_request = max_files_per_request
        self.filter_service = FileFilterService()

        self._headers: dict[str, str] = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "DRISHTI-Backend/0.3.0",
        }
        if self.token:
            self._headers["Authorization"] = f"Bearer {self.token.strip()}"

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    async def extract_files(
        self,
        owner: str,
        repo: str,
        file_paths: List[str],
        ref: str = "HEAD",
    ) -> List[ExtractedFile]:
        """
        Retrieve the contents of a list of repository file paths.

        Parameters
        ----------
        owner, repo:
            Repository coordinates.
        file_paths:
            List of relative paths inside the repository.  The list is
            truncated to ``max_files_per_request`` before any network
            call is made.
        ref:
            Git ref (branch, tag, or commit SHA) to read from.

        Returns
        -------
        List[ExtractedFile] — one entry per requested path (in order).
        """
        # Enforce file-count limit
        if len(file_paths) > self.max_files_per_request:
            logger.warning(
                "extract_files: %d paths requested, truncating to %d",
                len(file_paths),
                self.max_files_per_request,
            )
            file_paths = file_paths[: self.max_files_per_request]

        semaphore = asyncio.Semaphore(8)

        async def _bounded_extract(
            client: httpx.AsyncClient, path: str
        ) -> ExtractedFile:
            async with semaphore:
                return await self._extract_single(client, owner, repo, path, ref)

        async with httpx.AsyncClient(timeout=20.0) as client:
            results = list(
                await asyncio.gather(
                    *(_bounded_extract(client, p) for p in file_paths)
                )
            )

        return results

    async def extract_single_file(
        self,
        owner: str,
        repo: str,
        path: str,
        ref: str = "HEAD",
    ) -> ExtractedFile:
        """
        Retrieve a single file.  Convenience wrapper around ``extract_files``.
        """
        async with httpx.AsyncClient(timeout=20.0) as client:
            return await self._extract_single(client, owner, repo, path, ref)

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    async def _extract_single(
        self,
        client: httpx.AsyncClient,
        owner: str,
        repo: str,
        path: str,
        ref: str,
    ) -> ExtractedFile:
        """
        Classify a single path, then fetch it from the GitHub Contents API.

        The GitHub Contents API returns file content as Base64-encoded text.
        We decode it to UTF-8 only — we do not interpret or run it.
        """
        # Classify the path before any network call
        classification = self.filter_service.classify(path)

        if classification.is_excluded_dir:
            return ExtractedFile(
                path=path,
                language=None,
                size_bytes=0,
                content=None,
                status=ExtractionStatus.SKIPPED_EXCLUDED_DIR,
                error_message=classification.rejection_reason,
            )

        if classification.is_binary:
            return ExtractedFile(
                path=path,
                language=None,
                size_bytes=0,
                content=None,
                status=ExtractionStatus.SKIPPED_BINARY,
                error_message=classification.rejection_reason,
            )

        if classification.is_minified:
            return ExtractedFile(
                path=path,
                language=None,
                size_bytes=0,
                content=None,
                status=ExtractionStatus.SKIPPED_MINIFIED,
                error_message=classification.rejection_reason,
            )

        if classification.is_generated:
            return ExtractedFile(
                path=path,
                language=None,
                size_bytes=0,
                content=None,
                status=ExtractionStatus.SKIPPED_GENERATED,
                error_message=classification.rejection_reason,
            )

        if not classification.is_source and not classification.is_config:
            return ExtractedFile(
                path=path,
                language=classification.language,
                size_bytes=0,
                content=None,
                status=ExtractionStatus.SKIPPED_UNSUPPORTED,
                error_message=classification.rejection_reason,
            )

        # Perform the GitHub Contents API request
        url = GITHUB_CONTENT_URL_TEMPLATE.format(
            owner=owner, repo=repo, path=path
        )
        params = {"ref": ref} if ref != "HEAD" else {}

        try:
            response = await client.get(url, headers=self._headers, params=params)
        except httpx.TimeoutException:
            return ExtractedFile(
                path=path,
                language=classification.language,
                size_bytes=0,
                content=None,
                status=ExtractionStatus.ERROR_API,
                error_message="Request timed out while fetching file contents.",
            )
        except httpx.RequestError as exc:
            return ExtractedFile(
                path=path,
                language=classification.language,
                size_bytes=0,
                content=None,
                status=ExtractionStatus.ERROR_API,
                error_message=f"Network error: {str(exc)}",
            )

        # Handle HTTP error responses
        if response.status_code == 404:
            return ExtractedFile(
                path=path,
                language=classification.language,
                size_bytes=0,
                content=None,
                status=ExtractionStatus.ERROR_NOT_FOUND,
                error_message=f"File not found: '{path}'",
            )

        if response.status_code in (403, 429):
            rl = response.headers.get("x-ratelimit-remaining", "?")
            return ExtractedFile(
                path=path,
                language=classification.language,
                size_bytes=0,
                content=None,
                status=ExtractionStatus.ERROR_RATE_LIMIT,
                error_message=(
                    f"GitHub API rate limit reached (remaining: {rl}). "
                    "Configure GITHUB_TOKEN to increase quota."
                ),
            )

        if response.status_code != 200:
            return ExtractedFile(
                path=path,
                language=classification.language,
                size_bytes=0,
                content=None,
                status=ExtractionStatus.ERROR_API,
                error_message=f"GitHub API returned HTTP {response.status_code}.",
            )

        data = response.json()

        # GitHub returns a list for directories — guard against that
        if isinstance(data, list):
            return ExtractedFile(
                path=path,
                language=classification.language,
                size_bytes=0,
                content=None,
                status=ExtractionStatus.ERROR_API,
                error_message=f"Path '{path}' is a directory, not a file.",
            )

        file_size: int = data.get("size", 0)

        # Enforce size limit
        if file_size > self.max_file_size_bytes:
            return ExtractedFile(
                path=path,
                language=classification.language,
                size_bytes=file_size,
                content=None,
                status=ExtractionStatus.SKIPPED_TOO_LARGE,
                error_message=(
                    f"File size {file_size:,} bytes exceeds the "
                    f"{self.max_file_size_bytes:,} byte limit."
                ),
            )

        # Decode content — GitHub returns Base64
        raw_content: str = data.get("content", "")
        if not raw_content:
            return ExtractedFile(
                path=path,
                language=classification.language,
                size_bytes=file_size,
                content=None,
                status=ExtractionStatus.SKIPPED_EMPTY,
                error_message="File has no content (empty file).",
            )

        # Strip newlines that GitHub inserts into the Base64 payload
        b64_clean = raw_content.replace("\n", "").strip()

        try:
            raw_bytes = base64.b64decode(b64_clean)
        except Exception as exc:
            return ExtractedFile(
                path=path,
                language=classification.language,
                size_bytes=file_size,
                content=None,
                status=ExtractionStatus.ERROR_ENCODING,
                error_message=f"Base64 decode failed: {str(exc)}",
            )

        # Decode bytes to text — treat as UTF-8, replace undecodable sequences
        try:
            text_content = raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            try:
                text_content = raw_bytes.decode("latin-1")
            except UnicodeDecodeError:
                return ExtractedFile(
                    path=path,
                    language=classification.language,
                    size_bytes=file_size,
                    content=None,
                    status=ExtractionStatus.ERROR_ENCODING,
                    error_message="File content could not be decoded as text.",
                )

        return ExtractedFile(
            path=path,
            language=classification.language,
            size_bytes=file_size,
            content=text_content,
            status=ExtractionStatus.SUCCESS,
        )

