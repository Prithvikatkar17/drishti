from typing import Optional, List, Dict
from pydantic import BaseModel, Field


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

