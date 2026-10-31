from typing import Optional, List, Dict
from pydantic import BaseModel, Field, field_validator


class InspectRepoRequest(BaseModel):
    url: str = Field(
        ...,
        description="GitHub repository URL (e.g., https://github.com/owner/repo) or shorthand (owner/repo)",
        examples=["https://github.com/facebook/react", "fastapi/fastapi"],
    )


class RepositoryMetadata(BaseModel):
    name: str = Field(..., description="Repository name")
    owner: str = Field(..., description="Repository owner username or organization")
    full_name: str = Field(..., description="Full repository name: owner/name")
    description: Optional[str] = Field(None, description="Repository description")
    language: Optional[str] = Field(None, description="Primary programming language")
    stars: int = Field(0, description="Stargazers count")
    forks: int = Field(0, description="Forks count")
    default_branch: str = Field("main", description="Default branch name")
    created_at: str = Field(..., description="Repository creation timestamp (ISO 8601)")
    updated_at: str = Field(..., description="Last update timestamp (ISO 8601)")
    pushed_at: Optional[str] = Field(None, description="Last code push timestamp (ISO 8601)")
    visibility: str = Field("public", description="Repository visibility: public or private")
    is_private: bool = Field(False, description="Whether the repository is private")
    open_issues: int = Field(0, description="Count of open issues and PRs")
    size_kb: int = Field(0, description="Repository size in kilobytes")
    topics: List[str] = Field(default_factory=list, description="Repository topic tags")
    html_url: str = Field(..., description="Canonical GitHub web URL")


class FileTreeItem(BaseModel):
    path: str = Field(..., description="Relative file or folder path in repository")
    type: str = Field(..., description="'blob' for file, 'tree' for directory")
    size: Optional[int] = Field(None, description="File size in bytes if available")
    extension: Optional[str] = Field(None, description="Detected file extension with leading dot")


class RepositoryStructure(BaseModel):
    total_files: int = Field(..., description="Count of files analyzed (excluding ignored directories)")
    total_directories: int = Field(..., description="Count of directories analyzed")
    total_size_bytes: int = Field(..., description="Summed size of retrieved files in bytes")
    truncated: bool = Field(False, description="True if the repository exceeded GitHub's Tree API limit")
    extension_breakdown: Dict[str, int] = Field(
        default_factory=dict,
        description="Frequency count of file extensions (.py, .ts, etc.)",
    )
    excluded_patterns: List[str] = Field(
        default_factory=list,
        description="Directory patterns filtered out (node_modules, .git, dist, etc.)",
    )
    items: List[FileTreeItem] = Field(
        default_factory=list,
        description="Structured file list (first 1000 items preserved for preview/navigation)",
    )


class InspectRepoResponse(BaseModel):
    metadata: RepositoryMetadata
    structure: RepositoryStructure
    rate_limit_remaining: Optional[int] = None


class ErrorResponse(BaseModel):
    error: str = Field(..., description="Error message")
    detail: Optional[str] = Field(None, description="Detailed troubleshooting context")
    status_code: int = Field(..., description="HTTP status code")


# ---------------------------------------------------------------------------
# Phase 3: Source-code file extraction models
# ---------------------------------------------------------------------------

class FilesRequest(BaseModel):
    """Request body for POST /api/repositories/files."""
    url: str = Field(
        ...,
        description="GitHub repository URL or owner/repo shorthand",
        examples=["https://github.com/fastapi/fastapi", "fastapi/fastapi"],
    )
    file_paths: Optional[List[str]] = Field(
        None,
        description=(
            "Specific file paths to retrieve (relative to repo root). "
            "When omitted, the endpoint auto-selects eligible source files."
        ),
        max_length=50,
    )
    ref: Optional[str] = Field(
        None,
        description="Git ref (branch, tag, or commit SHA). Defaults to the repository's default branch.",
    )

    @field_validator("file_paths", mode="before")
    @classmethod
    def validate_paths(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return v
        if len(v) > 50:
            raise ValueError("file_paths may contain at most 50 entries per request.")
        for path in v:
            if not isinstance(path, str) or not path.strip():
                raise ValueError("Each file path must be a non-empty string.")
            # Reject path traversal attempts
            if ".." in path or path.startswith("/"):
                raise ValueError(
                    f"Invalid file path '{path}': absolute paths and '..' are not permitted."
                )
        return v


class ExtractedFileResponse(BaseModel):
    """Represents one retrieved (or skipped) source-code file."""
    path: str = Field(..., description="Relative path within the repository")
    language: Optional[str] = Field(None, description="Detected programming language")
    size_bytes: int = Field(0, description="File size in bytes as reported by GitHub")
    content: Optional[str] = Field(
        None,
        description="UTF-8 decoded source-code content (None when skipped or errored)",
    )
    status: str = Field(
        ...,
        description=(
            "Extraction status: 'success', 'skipped_binary', 'skipped_too_large', "
            "'skipped_unsupported', 'error_not_found', 'error_rate_limit', 'error_api', etc."
        ),
    )
    error_message: Optional[str] = Field(
        None,
        description="Human-readable reason for skip or error",
    )


class FilesResponse(BaseModel):
    """Response body for POST /api/repositories/files."""
    owner: str = Field(..., description="Repository owner")
    repo: str = Field(..., description="Repository name")
    ref: str = Field(..., description="Git ref used for retrieval")
    total_requested: int = Field(..., description="Number of paths requested")
    total_extracted: int = Field(..., description="Count of successfully extracted files")
    total_skipped: int = Field(..., description="Count of skipped/errored files")
    rate_limit_remaining: Optional[int] = Field(
        None, description="GitHub API rate-limit quota remaining after this call"
    )
    files: List[ExtractedFileResponse] = Field(
        default_factory=list,
        description="Ordered list of extraction results",
    )

