from fastapi import APIRouter, HTTPException, status
from app.models.repository import (
    InspectRepoRequest,
    InspectRepoResponse,
    ErrorResponse,
)
from app.services.github_service import (
    GitHubService,
    InvalidRepositoryURLError,
    RepositoryNotFoundError,
    RepositoryAccessDeniedError,
    RateLimitExceededError,
    GitHubAPIError,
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

