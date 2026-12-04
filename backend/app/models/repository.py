from typing import Optional, List, Dict, Literal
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


# ---------------------------------------------------------------------------
# Phase 4: AST Parsing & Code Intelligence Models
# ---------------------------------------------------------------------------

class SymbolItem(BaseModel):
    """Represents an extracted code symbol."""
    name: str = Field(..., description="Symbol identifier name")
    symbol_type: str = Field(
        ...,
        description="Symbol kind: class, function, method, interface, struct, enum, import, export",
    )
    file_path: str = Field(..., description="Relative path within the repository")
    start_line: int = Field(..., description="Start line (1-indexed)")
    end_line: int = Field(..., description="End line (1-indexed)")
    parent_symbol: Optional[str] = Field(
        None, description="Enclosing parent symbol (e.g. class name for a method)"
    )


class FileSymbols(BaseModel):
    """Symbols and syntax status for an individual file."""
    file_path: str
    language: str
    has_syntax_errors: bool = False
    syntax_error_count: int = 0
    symbols: List[SymbolItem] = Field(default_factory=list)


class DependencyItem(BaseModel):
    """Directed dependency link from source file to imported module/file."""
    source_file: str = Field(..., description="Origin file issuing the import")
    imported_module: str = Field(..., description="Module specifier / import path in source code")
    resolved_target_file: Optional[str] = Field(
        None, description="Resolved relative file path in the repository if internal, else None"
    )
    dependency_type: str = Field(
        ..., description="Dependency classification: 'internal', 'external', or 'unresolved'"
    )


class DependencyGraph(BaseModel):
    """Topology of import references across the repository."""
    nodes: List[str] = Field(
        default_factory=list, description="Unique list of source files in the dependency graph"
    )
    dependencies: List[DependencyItem] = Field(
        default_factory=list, description="List of import relationships"
    )
    circular_dependencies: List[List[str]] = Field(
        default_factory=list,
        description="Detected circular import cycles, e.g. [['a.py', 'b.py', 'a.py']]",
    )


class SymbolSummary(BaseModel):
    """Aggregate symbol metrics across the analyzed codebase."""
    total_classes: int = 0
    total_functions: int = 0
    total_methods: int = 0
    total_interfaces: int = 0
    total_structs: int = 0
    total_enums: int = 0
    total_imports: int = 0
    total_exports: int = 0
    total_symbols: int = 0


class AnalyzeRepoRequest(BaseModel):
    """Request body for POST /api/repositories/analyze."""
    url: str = Field(
        ...,
        description="GitHub repository URL or owner/repo shorthand",
        examples=["https://github.com/fastapi/fastapi", "pallets/flask"],
    )
    ref: Optional[str] = Field(
        None,
        description="Git ref (branch, tag, or commit SHA). Defaults to default branch.",
    )
    file_paths: Optional[List[str]] = Field(
        None,
        description="Optional subset of file paths to parse. Defaults to all eligible source files.",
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
            if ".." in path or path.startswith("/"):
                raise ValueError(
                    f"Invalid file path '{path}': absolute paths and '..' are not permitted."
                )
        return v


class AnalyzeRepoResponse(BaseModel):
    """Response body for POST /api/repositories/analyze."""
    owner: str = Field(..., description="Repository owner")
    repo: str = Field(..., description="Repository name")
    ref: str = Field(..., description="Git ref analyzed")
    summary: SymbolSummary = Field(..., description="Aggregated symbol counts")
    file_symbols: List[FileSymbols] = Field(
        default_factory=list, description="Per-file extracted symbols"
    )
    dependency_graph: DependencyGraph = Field(
        ..., description="Dependency graph and import analysis"
    )
    analyzed_files_count: int = Field(..., description="Number of files successfully parsed")
    skipped_files_count: int = Field(..., description="Number of files skipped or failed extraction")


# ---------------------------------------------------------------------------
# Phase 5A: Intelligent Code Chunking Models
# ---------------------------------------------------------------------------

class CodeChunk(BaseModel):
    """Represents a self-contained, AST-aware code chunk ready for embedding."""
    chunk_id: str = Field(..., description="Deterministic, unique chunk identifier")
    repo_owner: str = Field(..., description="Repository owner")
    repo_name: str = Field(..., description="Repository name")
    repo_ref: str = Field(..., description="Git ref (branch, commit SHA, or tag)")
    file_path: str = Field(..., description="Relative file path within repository")
    language: str = Field(..., description="Programming language")
    chunk_type: str = Field(
        ...,
        description="Chunk kind: function, method, class, struct, interface, enum, import, file_fallback",
    )
    symbol_name: Optional[str] = Field(None, description="Symbol name if chunk represents a symbol")
    parent_symbol: Optional[str] = Field(
        None, description="Enclosing class, struct, or parent symbol if applicable"
    )
    start_line: int = Field(..., description="Start line in file (1-indexed)")
    end_line: int = Field(..., description="End line in file (1-indexed)")
    source_code: str = Field(..., description="Source-code slice of this chunk")
    content_hash: str = Field(..., description="SHA-256 hash of the chunk source-code text")


class ChunkSummary(BaseModel):
    """Aggregate statistics for generated code chunks."""
    total_chunks: int = 0
    chunks_by_type: Dict[str, int] = Field(default_factory=dict)
    total_lines: int = 0
    avg_chunk_lines: float = 0.0


class ChunkRepoRequest(BaseModel):
    """Request body for POST /api/repositories/chunk."""
    url: str = Field(
        ...,
        description="GitHub repository URL or owner/repo shorthand",
        examples=["https://github.com/fastapi/fastapi", "pallets/flask"],
    )
    ref: Optional[str] = Field(
        None,
        description="Git ref (branch, tag, or commit SHA). Defaults to default branch.",
    )
    file_paths: Optional[List[str]] = Field(
        None,
        description="Optional subset of file paths to chunk. Defaults to all eligible source files.",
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
            if ".." in path or path.startswith("/"):
                raise ValueError(
                    f"Invalid file path '{path}': absolute paths and '..' are not permitted."
                )
        return v


class ChunkRepoResponse(BaseModel):
    """Response body for POST /api/repositories/chunk."""
    owner: str = Field(..., description="Repository owner")
    repo: str = Field(..., description="Repository name")
    ref: str = Field(..., description="Git ref analyzed")
    total_files_analyzed: int = Field(..., description="Number of source files successfully processed")
    total_chunks: int = Field(..., description="Total number of chunks produced")
    summary: ChunkSummary = Field(..., description="Chunk summary metrics")
    chunks: List[CodeChunk] = Field(default_factory=list, description="List of generated code chunks")


# ---------------------------------------------------------------------------
# Phase 5B: Local Embedding Generation Models
# ---------------------------------------------------------------------------

class ChunkEmbedding(BaseModel):
    """Represents a vector embedding generated for a code chunk."""
    chunk_id: str = Field(..., description="Identifier of the origin code chunk")
    content_hash: str = Field(..., description="SHA-256 hash of the chunk source code")
    model_name: str = Field(..., description="Name of the embedding model used")
    dimensions: int = Field(..., description="Number of vector dimensions (e.g. 768)")
    embedding: List[float] = Field(..., description="Normalized embedding vector")
    normalized: bool = Field(True, description="Whether the vector is unit L2-normalized")

    # Preserved original chunk metadata (without duplicating large source_code in vector response)
    file_path: str = Field(..., description="Relative file path within repository")
    language: str = Field(..., description="Programming language")
    chunk_type: str = Field(..., description="Kind: function, method, class, struct, etc.")
    symbol_name: Optional[str] = Field(None, description="Symbol name if applicable")
    parent_symbol: Optional[str] = Field(None, description="Parent symbol if applicable")
    start_line: int = Field(..., description="Start line (1-indexed)")
    end_line: int = Field(..., description="End line (1-indexed)")


class EmbeddingStats(BaseModel):
    """Execution metrics and cache performance for embedding generation."""
    total_chunks: int = Field(0, description="Total number of candidate chunks evaluated")
    successful_embeddings: int = Field(0, description="Number of successfully embedded chunks")
    failed_chunks: int = Field(0, description="Number of chunks that encountered errors")
    cache_hits: int = Field(0, description="Count of chunks retrieved from cache")
    cache_misses: int = Field(0, description="Count of chunks requiring model inference")
    model_name: str = Field(..., description="Embedding model identifier")
    embedding_dimensions: int = Field(768, description="Target embedding dimensionality")
    processing_time_ms: float = Field(0.0, description="Total processing time in milliseconds")


class EmbedRepoRequest(BaseModel):
    """Request body for POST /api/repositories/embed."""
    url: str = Field(
        ...,
        description="GitHub repository URL or owner/repo shorthand",
        examples=["https://github.com/fastapi/fastapi", "pallets/flask"],
    )
    ref: Optional[str] = Field(
        None,
        description="Git ref (branch, tag, or commit SHA). Defaults to default branch.",
    )
    file_paths: Optional[List[str]] = Field(
        None,
        description="Optional subset of file paths to embed. Defaults to all eligible source files.",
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
            if ".." in path or path.startswith("/"):
                raise ValueError(
                    f"Invalid file path '{path}': absolute paths and '..' are not permitted."
                )
        return v


class EmbedRepoResponse(BaseModel):
    """Response body for POST /api/repositories/embed."""
    owner: str = Field(..., description="Repository owner")
    repo: str = Field(..., description="Repository name")
    ref: str = Field(..., description="Git ref analyzed")
    stats: EmbeddingStats = Field(..., description="Processing statistics and cache performance")
    embeddings: List[ChunkEmbedding] = Field(
        default_factory=list, description="Generated normalized chunk embeddings"
    )


# ---------------------------------------------------------------------------
# Phase 5C: Vector Storage Models
# ---------------------------------------------------------------------------

class StoreVectorsRequest(BaseModel):
    """Request body for POST /api/repositories/store-vectors."""
    url: str = Field(
        ...,
        description="GitHub repository URL or owner/repo shorthand",
        examples=["https://github.com/fastapi/fastapi", "pallets/flask"],
    )
    ref: Optional[str] = Field(
        None,
        description="Git ref (branch, tag, or commit SHA). Defaults to default branch.",
    )
    file_paths: Optional[List[str]] = Field(
        None,
        description="Optional subset of file paths to store. Defaults to all eligible source files.",
    )
    force_rebuild: bool = Field(
        False,
        description="If true, delete all existing vectors for this repository before storing the new batch.",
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
            if ".." in path or path.startswith("/"):
                raise ValueError(
                    f"Invalid file path '{path}': absolute paths and '..' are not permitted."
                )
        return v


class StoreVectorsStats(BaseModel):
    """Detailed operational metrics for vector insertion and updates."""
    total_chunks: int = Field(0, description="Total chunks submitted for storage")
    new_vectors_inserted: int = Field(0, description="New vectors added to the index")
    existing_vectors_updated: int = Field(0, description="Vectors updated due to changed content_hash")
    unchanged_vectors_skipped: int = Field(0, description="Vectors skipped because content_hash was unchanged")
    failed_vectors: int = Field(0, description="Vectors that failed validation or insertion")
    total_vectors_stored: int = Field(0, description="Total vectors currently stored for this repository")
    repository_identifier: str = Field(..., description="Unique repository identifier owner/repo")
    model_name: str = Field(..., description="Embedding model name associated with vectors")
    embedding_dimensions: int = Field(..., description="Dimension of vectors")
    processing_time_ms: float = Field(0.0, description="Total execution time in milliseconds")


class StoreVectorsResponse(BaseModel):
    """Response body for POST /api/repositories/store-vectors."""
    success: bool = Field(True, description="Whether the operation succeeded")
    owner: str = Field(..., description="Repository owner")
    repo: str = Field(..., description="Repository name")
    ref: str = Field(..., description="Git ref analyzed")
    stats: StoreVectorsStats = Field(..., description="Vector storage statistics")
    message: str = Field(..., description="Summary message")


class RepositoryVectorInfo(BaseModel):
    """Metadata summary for vectors stored for a single repository."""
    repository_identifier: str = Field(..., description="owner/repo identifier")
    owner: str = Field(..., description="Repository owner")
    repo: str = Field(..., description="Repository name")
    ref: Optional[str] = Field(None, description="Repository ref/branch")
    total_vectors: int = Field(..., description="Number of vectors in this repository's index")
    model_name: str = Field(..., description="Embedding model name")
    dimensions: int = Field(..., description="Vector dimensions")
    last_updated: Optional[str] = Field(None, description="ISO timestamp of last update")


class VectorStatsResponse(BaseModel):
    """Response body for GET /api/repositories/vector-stats."""
    total_vectors: int = Field(..., description="Total vectors across all repositories")
    repository_count: int = Field(..., description="Number of repositories with stored vectors")
    repositories: List[RepositoryVectorInfo] = Field(
        default_factory=list, description="Per-repository breakdown"
    )
    model_name: str = Field(..., description="Default embedding model")
    embedding_dimensions: int = Field(..., description="Vector dimensions")
    index_type: str = Field("IndexIDMap2(IndexFlatIP)", description="FAISS index type")
    storage_dir: str = Field(..., description="Local directory path storing vector indexes")


class DeleteVectorsRequest(BaseModel):
    """Request body for DELETE /api/repositories/vectors."""
    owner: str = Field(..., description="Repository owner")
    repo: str = Field(..., description="Repository name")


class DeleteVectorsResponse(BaseModel):
    """Response body for DELETE /api/repositories/vectors."""
    success: bool = Field(True, description="Whether deletion was successful")
    repository_identifier: str = Field(..., description="Deleted repository owner/repo")
    deleted_vectors: int = Field(..., description="Number of vectors removed")
    remaining_total_vectors: int = Field(..., description="Remaining total vectors in store")
    message: str = Field(..., description="Confirmation message")


# ---------------------------------------------------------------------------
# Phase 5D: Semantic Code Search Models
# ---------------------------------------------------------------------------

class SearchRepoRequest(BaseModel):
    """Request body for POST /api/repositories/search."""
    url: str = Field(
        ...,
        description="GitHub repository URL or owner/repo shorthand",
        examples=["https://github.com/pallets/click", "pallets/flask"],
    )
    query: str = Field(
        ...,
        min_length=1,
        description="Natural language or code query text",
        examples=["where is exception handling implemented?", "def calculate_total"],
    )
    top_k: int = Field(
        10,
        ge=1,
        le=50,
        description="Maximum number of search results to return",
    )
    min_similarity: float = Field(
        0.0,
        ge=-1.0,
        le=1.0,
        description="Minimum cosine similarity threshold [-1.0, 1.0]",
    )
    file_path_filter: Optional[str] = Field(
        None,
        description="Case-insensitive substring filter for file path",
    )
    language_filter: Optional[str] = Field(
        None,
        description="Case-insensitive exact filter for programming language",
    )


class SearchResultItem(BaseModel):
    """A single matched code chunk result from vector similarity search."""
    chunk_id: str = Field(..., description="Unique chunk identifier")
    file_path: str = Field(..., description="Repository-relative file path")
    language: str = Field(..., description="Programming language of chunk")
    chunk_type: str = Field(..., description="Type of chunk (function, class, method, import, etc.)")
    symbol_name: Optional[str] = Field(None, description="Name of the symbol")
    parent: Optional[str] = Field(None, description="Parent symbol or class name")
    start_line: int = Field(..., description="1-indexed starting line")
    end_line: int = Field(..., description="1-indexed ending line")
    similarity_score: float = Field(..., description="Cosine similarity score [-1.0, 1.0]")
    content_hash: str = Field(..., description="SHA-256 fingerprint of chunk source code")
    source_code: Optional[str] = Field(None, description="Actual code snippet of the matched chunk")



class SearchRepoResponse(BaseModel):
    """Response body for POST /api/repositories/search."""
    owner: str = Field(..., description="Repository owner")
    repo: str = Field(..., description="Repository name")
    query: str = Field(..., description="Query string searched")
    total_results: int = Field(..., description="Number of results matching criteria")
    processing_time_ms: float = Field(..., description="Query embedding and search time in milliseconds")
    results: List[SearchResultItem] = Field(default_factory=list, description="Ranked search results")


# ---------------------------------------------------------------------------
# Phase 6B: Repository Q&A (RAG) Models
# ---------------------------------------------------------------------------

class AskRepoRequest(BaseModel):
    """Request body for POST /api/repositories/ask."""
    url: str = Field(
        ...,
        description="GitHub repository URL or owner/repo shorthand",
        examples=["https://github.com/pallets/click", "pallets/flask"],
    )
    question: str = Field(
        ...,
        min_length=1,
        max_length=2000,
        description="Natural language question about the repository architecture or code",
        examples=["How is error handling structured?", "Where is token verification implemented?"],
    )
    top_k: int = Field(
        6,
        ge=1,
        le=20,
        description="Maximum number of context chunks to retrieve for grounding",
    )
    min_similarity: float = Field(
        0.2,
        ge=-1.0,
        le=1.0,
        description="Minimum cosine similarity cutoff for relevant context",
    )
    file_path_filter: Optional[str] = Field(
        None,
        description="Optional case-insensitive substring filter for file paths",
    )
    language_filter: Optional[str] = Field(
        None,
        description="Optional case-insensitive exact filter for programming language",
    )


class AskCitationItem(BaseModel):
    """Citation metadata identifying code chunks used to ground the LLM answer."""
    chunk_id: str = Field(..., description="Unique chunk identifier")
    file_path: str = Field(..., description="Repository-relative file path")
    language: str = Field(..., description="Programming language")
    chunk_type: str = Field(..., description="Type of chunk (function, class, method, etc.)")
    symbol_name: Optional[str] = Field(None, description="Symbol name if available")
    start_line: int = Field(..., description="1-indexed starting line")
    end_line: int = Field(..., description="1-indexed ending line")
    similarity_score: float = Field(..., description="Cosine similarity score [-1.0, 1.0]")


class AskRepoResponse(BaseModel):
    """Response body for POST /api/repositories/ask."""
    owner: str = Field(..., description="Repository owner")
    repo: str = Field(..., description="Repository name")
    question: str = Field(..., description="Question asked by the user")
    answer: str = Field(..., description="Grounded answer synthesized by the LLM")
    model: str = Field(..., description="LLM model used for synthesis")
    citations: List[AskCitationItem] = Field(default_factory=list, description="Retrieved code citations")
    processing_time_ms: float = Field(..., description="Total pipeline execution time in milliseconds")


# ---------------------------------------------------------------------------
# Phase 7A: AI Code Explanations Models
# ---------------------------------------------------------------------------

class ExplainCodeRequest(BaseModel):
    """Request body for POST /api/repositories/explain."""
    url: str = Field(
        ...,
        description="GitHub repository URL or owner/repo shorthand",
        examples=["https://github.com/pallets/click", "pallets/flask"],
    )
    file_path: str = Field(
        ...,
        min_length=1,
        description="Repository-relative file path to explain",
        examples=["src/click/exceptions.py"],
    )
    ref: Optional[str] = Field(
        None,
        description="Optional Git ref (branch, tag, or commit SHA). Defaults to HEAD/default branch.",
    )
    symbol_name: Optional[str] = Field(
        None,
        description="Optional specific symbol name (function, class, method) inside the file to explain.",
    )
    detail_level: Literal["brief", "detailed", "beginner"] = Field(
        "detailed",
        description="Explanation depth: 'brief', 'detailed', or 'beginner'",
    )


class ExplainCodeResponse(BaseModel):
    """Response body for POST /api/repositories/explain."""
    owner: str = Field(..., description="Repository owner")
    repo: str = Field(..., description="Repository name")
    file_path: str = Field(..., description="Repository-relative file path")
    language: str = Field(..., description="Detected programming language")
    symbol_name: Optional[str] = Field(None, description="Explained symbol name if targeted")
    symbol_kind: Optional[str] = Field(None, description="Symbol kind (function, class, method, etc.)")
    start_line: int = Field(..., description="1-indexed starting line of explained code")
    end_line: int = Field(..., description="1-indexed ending line of explained code")
    detail_level: str = Field(..., description="Detail level used for explanation")
    explanation: str = Field(..., description="Markdown-formatted AI explanation")
    model: str = Field(..., description="LLM model used for synthesis")
    processing_time_ms: float = Field(..., description="Total execution time in milliseconds")


# ---------------------------------------------------------------------------
# Phase 8A: AI Repository Architecture Generator Models
# ---------------------------------------------------------------------------

class ArchitectureRequest(BaseModel):
    """Request body for POST /api/repositories/architecture."""
    url: str = Field(
        ...,
        description="GitHub repository URL or owner/repo shorthand",
        examples=["https://github.com/fastapi/fastapi", "pallets/click"],
    )
    ref: Optional[str] = Field(
        None,
        description="Optional Git ref (branch, tag, or commit SHA). Defaults to default branch.",
    )
    force_refresh: bool = Field(
        False,
        description="If true, bypass SQLite architecture cache and regenerate via Gemini.",
    )
    diagram_type: Literal["system", "dependency", "sequence"] = Field(
        "system",
        description="Diagram mode: 'system' (AI overview), 'dependency' (deterministic AST), or 'sequence' (AI execution flow).",
    )


class ArchitectureLayer(BaseModel):
    """Single architectural layer identified in a repository."""
    name: str = Field(..., description="Layer name (e.g. Frontend Client, API Layer)")
    responsibility: str = Field(..., description="Primary responsibility of this layer")
    technologies: List[str] = Field(default_factory=list, description="Key frameworks/libraries")
    key_files: List[str] = Field(default_factory=list, description="Representative repository file paths")


class ArchitectureResponse(BaseModel):
    """Response body for POST /api/repositories/architecture."""
    owner: str = Field(..., description="Repository owner")
    repo: str = Field(..., description="Repository name")
    branch: str = Field(..., description="Resolved Git branch or ref")
    architecture_pattern: str = Field(..., description="High-level architectural pattern")
    summary: str = Field(..., description="Concise architectural overview")
    layers: List[ArchitectureLayer] = Field(default_factory=list, description="Detected architectural layers")
    data_flow: List[str] = Field(default_factory=list, description="Ordered request/data flow steps")
    mermaid_diagram: str = Field(..., description="Mermaid flowchart definition without code fences")
    diagram_type: str = Field("system", description="Diagram mode used: system, dependency, or sequence")
    node_file_map: Dict[str, str] = Field(
        default_factory=dict,
        description="Mapping of Mermaid node IDs (e.g. N0) to repository file paths for click-to-open navigation.",
    )
    circular_dependencies: List[List[str]] = Field(
        default_factory=list,
        description="Detected circular dependency cycles across internal files.",
    )
    cached: bool = Field(False, description="True if served from SQLite architecture cache")
    model: str = Field(..., description="LLM model used for synthesis")
    latency_ms: float = Field(..., description="Total endpoint execution time in milliseconds")







