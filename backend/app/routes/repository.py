from typing import Optional, List

from fastapi import APIRouter, HTTPException, Query, status

from app.config import settings
from app.models.repository import (
    AnalyzeRepoRequest,
    AnalyzeRepoResponse,
    ChunkRepoRequest,
    ChunkRepoResponse,
    CodeChunk,
    EmbedRepoRequest,
    EmbedRepoResponse,
    ErrorResponse,
    ExtractedFileResponse,
    FilesRequest,
    FilesResponse,
    InspectRepoRequest,
    InspectRepoResponse,
)
from app.services.ast_parser_service import ASTParserService
from app.services.code_chunking_service import CodeChunkingService
from app.services.embedding_service import EmbeddingService, ModelLoadingError
from app.services.code_extraction_service import (
    CodeExtractionService,
    ExtractionStatus,
)
from app.services.dependency_analysis_service import DependencyAnalysisService
from app.services.file_filter_service import FileFilterService
from app.services.github_service import (
    GitHubAPIError,
    GitHubService,
    InvalidRepositoryURLError,
    RateLimitExceededError,
    RepositoryAccessDeniedError,
    RepositoryNotFoundError,
)
from app.services.symbol_indexing_service import SymbolIndexingService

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


# ---------------------------------------------------------------------------
# Phase 4: AST Parsing & Code Intelligence Endpoint
# ---------------------------------------------------------------------------

@router.post(
    "/analyze",
    response_model=AnalyzeRepoResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid repository URL format"},
        403: {"model": ErrorResponse, "description": "Repository is private or access forbidden"},
        404: {"model": ErrorResponse, "description": "Repository not found on GitHub"},
        429: {"model": ErrorResponse, "description": "GitHub API rate limit exceeded"},
        502: {"model": ErrorResponse, "description": "GitHub upstream API or network error"},
    },
    summary="Parse AST, index symbols, and analyze dependencies across repository files",
)
async def analyze_repository(payload: AnalyzeRepoRequest):
    """
    Accepts a public GitHub repository URL, inspects structure, safely extracts
    eligible source files, parses them via Tree-sitter AST, indexes all code symbols
    (classes, functions, methods, interfaces, structs, enums, imports, exports),
    and computes the cross-file dependency graph and circular dependencies.
    """
    github_service = GitHubService()
    extraction_service = CodeExtractionService()
    parser_service = ASTParserService()
    symbol_service = SymbolIndexingService()
    dependency_service = DependencyAnalysisService()
    filter_service = FileFilterService()

    # 1. Parse and validate URL
    try:
        owner, repo = GitHubService.parse_repo_url(payload.url)
    except InvalidRepositoryURLError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    # 2. Inspect repository metadata & structure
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

    ref = payload.ref or metadata.default_branch or "HEAD"
    all_repo_paths = [item.path for item in structure.items if item.type == "blob"]

    # 3. Determine target file paths
    if payload.file_paths:
        target_paths = payload.file_paths
    else:
        candidate_paths = [
            item.path
            for item in structure.items
            if item.type == "blob" and filter_service.is_source_file(item.path)
        ]
        target_paths = candidate_paths[: settings.MAX_FILES_PER_EXTRACTION]

    # 4. Safe source code extraction
    try:
        extracted_files = await extraction_service.extract_files(
            owner=owner,
            repo=repo,
            file_paths=target_paths,
            ref=ref,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Source extraction failed during analysis: {str(exc)}",
        )

    # 5. AST Parsing & Symbol Indexing
    file_symbols_list = []
    analyzed_count = 0
    skipped_count = 0

    for ef in extracted_files:
        if ef.status == ExtractionStatus.SUCCESS and ef.content is not None:
            # Determine language if missing
            lang = ef.language or filter_service.detect_language(ef.path) or "Unknown"
            parse_res = parser_service.parse_source(
                source_code=ef.content,
                language=lang,
                file_path=ef.path,
            )
            fs = symbol_service.extract_symbols(parse_res, ef.path)
            file_symbols_list.append(fs)
            analyzed_count += 1
        else:
            skipped_count += 1

    # 6. Dependency Graph & Cycle Detection
    dep_graph = dependency_service.analyze_dependencies(
        file_symbols_list=file_symbols_list,
        all_repo_file_paths=all_repo_paths,
    )

    # 7. Aggregate symbol summary
    summary = symbol_service.summarize_symbols(file_symbols_list)

    return AnalyzeRepoResponse(
        owner=owner,
        repo=repo,
        ref=ref,
        summary=summary,
        file_symbols=file_symbols_list,
        dependency_graph=dep_graph,
        analyzed_files_count=analyzed_count,
        skipped_files_count=skipped_count,
    )


# ---------------------------------------------------------------------------
# Phase 5A: Intelligent Code Chunking Endpoint
# ---------------------------------------------------------------------------

@router.post(
    "/chunk",
    response_model=ChunkRepoResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid repository URL format"},
        403: {"model": ErrorResponse, "description": "Repository is private or access forbidden"},
        404: {"model": ErrorResponse, "description": "Repository not found on GitHub"},
        429: {"model": ErrorResponse, "description": "GitHub API rate limit exceeded"},
        502: {"model": ErrorResponse, "description": "GitHub upstream API or network error"},
    },
    summary="Partition repository source files into AST-aware, self-contained code chunks",
)
async def chunk_repository(payload: ChunkRepoRequest):
    """
    Accepts a public GitHub repository URL, safely extracts eligible source files,
    parses them using Tree-sitter AST, and chunks code hierarchically into functions,
    methods, classes/structs (with deduplication), interfaces, enums, import blocks,
    and file fallbacks with deterministic chunk IDs and SHA-256 content hashes.
    """
    github_service = GitHubService()
    extraction_service = CodeExtractionService()
    parser_service = ASTParserService()
    symbol_service = SymbolIndexingService()
    chunking_service = CodeChunkingService()
    filter_service = FileFilterService()

    # 1. Parse and validate repository URL
    try:
        owner, repo = GitHubService.parse_repo_url(payload.url)
    except InvalidRepositoryURLError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    # 2. Inspect repository metadata and structure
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

    ref = payload.ref or metadata.default_branch or "HEAD"

    # 3. Determine target file paths
    if payload.file_paths:
        target_paths = payload.file_paths
    else:
        candidate_paths = [
            item.path
            for item in structure.items
            if item.type == "blob" and filter_service.is_source_file(item.path)
        ]
        target_paths = candidate_paths[: settings.MAX_FILES_PER_EXTRACTION]

    # 4. Safe source code extraction
    try:
        extracted_files = await extraction_service.extract_files(
            owner=owner,
            repo=repo,
            file_paths=target_paths,
            ref=ref,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Source extraction failed during chunking: {str(exc)}",
        )

    # 5. AST-Aware Code Chunking
    all_chunks: List[CodeChunk] = []
    analyzed_count = 0

    for ef in extracted_files:
        if ef.status == ExtractionStatus.SUCCESS and ef.content is not None:
            lang = ef.language or filter_service.detect_language(ef.path) or "Unknown"
            parse_res = parser_service.parse_source(
                source_code=ef.content,
                language=lang,
                file_path=ef.path,
            )
            fs = symbol_service.extract_symbols(parse_res, ef.path)
            file_chunks = chunking_service.chunk_file(
                file_path=ef.path,
                source_code=ef.content,
                language=lang,
                parse_result=parse_res,
                file_symbols=fs,
                repo_owner=owner,
                repo_name=repo,
                repo_ref=ref,
            )
            all_chunks.extend(file_chunks)
            analyzed_count += 1

            if len(all_chunks) >= settings.MAX_TOTAL_CHUNKS:
                all_chunks = all_chunks[: settings.MAX_TOTAL_CHUNKS]
                break

    # 6. Aggregate summary metrics
    summary = chunking_service.summarize_chunks(all_chunks)

    return ChunkRepoResponse(
        owner=owner,
        repo=repo,
        ref=ref,
        total_files_analyzed=analyzed_count,
        total_chunks=len(all_chunks),
        summary=summary,
        chunks=all_chunks,
    )


# ---------------------------------------------------------------------------
# Phase 5B: Local Code Embedding Endpoint
# ---------------------------------------------------------------------------

@router.post(
    "/embed",
    response_model=EmbedRepoResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid repository URL format"},
        403: {"model": ErrorResponse, "description": "Repository is private or access forbidden"},
        404: {"model": ErrorResponse, "description": "Repository not found on GitHub"},
        429: {"model": ErrorResponse, "description": "GitHub API rate limit exceeded"},
        500: {"model": ErrorResponse, "description": "Model loading or embedding generation failure"},
        502: {"model": ErrorResponse, "description": "GitHub upstream API or network error"},
    },
    summary="Generate 768-dimensional normalized local embeddings for repository code chunks",
)
async def embed_repository(payload: EmbedRepoRequest):
    """
    Accepts a public GitHub repository URL, safely extracts eligible source files,
    chunks them with AST intelligence, and computes local 768-dimensional embeddings
    using jinaai/jina-embeddings-v2-base-code with cache lookup by content hash.
    """
    github_service = GitHubService()
    extraction_service = CodeExtractionService()
    parser_service = ASTParserService()
    symbol_service = SymbolIndexingService()
    chunking_service = CodeChunkingService()
    filter_service = FileFilterService()
    embedding_service = EmbeddingService()

    # 1. Parse and validate repository URL
    try:
        owner, repo = GitHubService.parse_repo_url(payload.url)
    except InvalidRepositoryURLError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    # 2. Inspect repository metadata and structure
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

    ref = payload.ref or metadata.default_branch or "HEAD"

    # 3. Determine target file paths
    if payload.file_paths:
        target_paths = payload.file_paths
    else:
        candidate_paths = [
            item.path
            for item in structure.items
            if item.type == "blob" and filter_service.is_source_file(item.path)
        ]
        target_paths = candidate_paths[: settings.MAX_FILES_PER_EXTRACTION]

    # 4. Safe source code extraction
    try:
        extracted_files = await extraction_service.extract_files(
            owner=owner,
            repo=repo,
            file_paths=target_paths,
            ref=ref,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Source extraction failed during embedding: {str(exc)}",
        )

    # 5. AST-Aware Code Chunking
    all_chunks: List[CodeChunk] = []

    for ef in extracted_files:
        if ef.status == ExtractionStatus.SUCCESS and ef.content is not None:
            lang = ef.language or filter_service.detect_language(ef.path) or "Unknown"
            parse_res = parser_service.parse_source(
                source_code=ef.content,
                language=lang,
                file_path=ef.path,
            )
            fs = symbol_service.extract_symbols(parse_res, ef.path)
            file_chunks = chunking_service.chunk_file(
                file_path=ef.path,
                source_code=ef.content,
                language=lang,
                parse_result=parse_res,
                file_symbols=fs,
                repo_owner=owner,
                repo_name=repo,
                repo_ref=ref,
            )
            all_chunks.extend(file_chunks)

            if len(all_chunks) >= settings.MAX_TOTAL_CHUNKS:
                all_chunks = all_chunks[: settings.MAX_TOTAL_CHUNKS]
                break

    # 6. Generate Embeddings
    try:
        embeddings, stats = await embedding_service.embed_chunks(all_chunks)
    except ModelLoadingError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Embedding model failure: {str(exc)}",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Embedding generation error: {str(exc)}",
        )

    return EmbedRepoResponse(
        owner=owner,
        repo=repo,
        ref=ref,
        stats=stats,
        embeddings=embeddings,
    )



