from typing import Optional, List

from fastapi import APIRouter, HTTPException, Query, status

from app.config import settings
from app.models.repository import (
    ErrorResponse,
    ExtractedFileResponse,
    FilesRequest,
    FilesResponse,
    InspectRepoRequest,
    InspectRepoResponse,
)
from app.services.code_extraction_service import (
    CodeExtractionService,
    ExtractionStatus,
)
from app.services.file_filter_service import FileFilterService
from app.services.github_service import (
    GitHubAPIError,
    GitHubService,
    InvalidRepositoryURLError,
    RateLimitExceededError,
    RepositoryAccessDeniedError,
    RepositoryNotFoundError,
)

router = APIRouter(prefix="/api/repositories", tags=["Repositories"])


@router.post(
    "/inspect",
    response_model=InspectRepoResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid repository URL format"},
        403: {"model": ErrorResponse, "description": "Repository is private or access forbidden"},
        404: {"model": ErrorResponse, "description": "Repository not found on GitHub"},
        429: {"model": ErrorResponse, "description": "GitHub API rate limit exceeded"},
        502: {"model": ErrorResponse, "description": "GitHub upstream API or network error"},
    },
    summary="Inspect GitHub repository metadata and file hierarchy",
)
async def inspect_repository(payload: InspectRepoRequest):
    """
    Accepts a public or private GitHub repository URL or shorthand.
    Fetches real-time metadata (stars, forks, description, primary language, topics)
    and recursive file hierarchy via the GitHub REST API.
    """
    service = GitHubService()

    try:
        metadata, structure, rate_limit_remaining = await service.inspect_repository(payload.url)
        return InspectRepoResponse(
            metadata=metadata,
            structure=structure,
            rate_limit_remaining=rate_limit_remaining,
        )
    except InvalidRepositoryURLError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    except RepositoryNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        )
    except RepositoryAccessDeniedError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        )
    except RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        )
    except GitHubAPIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An unexpected internal error occurred during repository analysis: {str(exc)}",
        )


# ---------------------------------------------------------------------------
# Phase 3: Source-code file extraction
# ---------------------------------------------------------------------------

@router.post(
    "/files",
    response_model=FilesResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid repository URL or file path"},
        403: {"model": ErrorResponse, "description": "Repository is private or access forbidden"},
        404: {"model": ErrorResponse, "description": "Repository not found on GitHub"},
        429: {"model": ErrorResponse, "description": "GitHub API rate limit exceeded"},
        502: {"model": ErrorResponse, "description": "GitHub upstream API or network error"},
    },
    summary="Retrieve source-code file contents from a GitHub repository",
)
async def extract_repository_files(payload: FilesRequest):
    """
    Accepts a public GitHub repository URL and an optional list of file paths.

    When ``file_paths`` is omitted, the endpoint first fetches the repository
    tree and auto-selects the first ``MAX_FILES_PER_REQUEST`` eligible
    source-code files.

    When ``file_paths`` is provided, exactly those paths are attempted (up to 50).

    File contents are decoded from GitHub's Base64 response to UTF-8.
    Repository code is **never executed**.
    """
    github_service = GitHubService()
    extraction_service = CodeExtractionService()

    # Validate and parse the repository URL
    try:
        owner, repo = GitHubService.parse_repo_url(payload.url)
    except InvalidRepositoryURLError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    # Determine the ref to use
    ref = payload.ref

    # If no specific paths were requested, inspect the repo tree first
    if not payload.file_paths:
        try:
            metadata, structure, _ = await github_service.inspect_repository(payload.url)
        except InvalidRepositoryURLError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
        except RepositoryNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
        except RepositoryAccessDeniedError as exc:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))
        except RateLimitExceededError as exc:
            raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc))
        except GitHubAPIError as exc:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))

        if not ref:
            ref = metadata.default_branch

        # Filter tree items to extractable source files only
        filter_service = FileFilterService()
        candidate_paths = [
            item.path
            for item in structure.items
            if item.type == "blob"
            and filter_service.is_source_file(item.path)
        ]
        # Respect the extraction limit
        file_paths = candidate_paths[: settings.MAX_FILES_PER_EXTRACTION]
    else:
        file_paths = payload.file_paths
        if not ref:
            # Need default branch — fetch lightweight metadata
            try:
                metadata, _, _ = await github_service.inspect_repository(payload.url)
                ref = metadata.default_branch
            except Exception:
                ref = "HEAD"

    if not ref:
        ref = "HEAD"

    # Extract file contents
    try:
        extracted_files = await extraction_service.extract_files(
            owner=owner,
            repo=repo,
            file_paths=file_paths,
            ref=ref,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"File extraction failed: {str(exc)}",
        )

    # Convert dataclasses to Pydantic response models
    file_responses: List[ExtractedFileResponse] = [
        ExtractedFileResponse(
            path=f.path,
            language=f.language,
            size_bytes=f.size_bytes,
            content=f.content,
            status=f.status.value,
            error_message=f.error_message,
        )
        for f in extracted_files
    ]

    total_extracted = sum(1 for f in extracted_files if f.status == ExtractionStatus.SUCCESS)
    total_skipped = len(extracted_files) - total_extracted

    return FilesResponse(
        owner=owner,
        repo=repo,
        ref=ref,
        total_requested=len(file_paths),
        total_extracted=total_extracted,
        total_skipped=total_skipped,
        rate_limit_remaining=None,  # Not propagated from batch extraction
        files=file_responses,
    )

