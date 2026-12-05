import asyncio
import json
import time
from typing import Optional, List

from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import StreamingResponse

from app.config import settings
from app.models.repository import (
    AnalyzeRepoRequest,
    AnalyzeRepoResponse,
    ArchitectureLayer,
    ArchitectureRequest,
    ArchitectureResponse,
    ChunkRepoRequest,
    ChunkRepoResponse,
    CodeChunk,
    DeleteVectorsRequest,
    DeleteVectorsResponse,
    EmbedRepoRequest,
    EmbedRepoResponse,
    ErrorResponse,
    ExtractedFileResponse,
    FilesRequest,
    FilesResponse,
    InspectRepoRequest,
    InspectRepoResponse,
    SearchRepoRequest,
    SearchRepoResponse,
    SearchResultItem,
    AskRepoRequest,
    AskCitationItem,
    AskRepoResponse,
    ExplainCodeRequest,
    ExplainCodeResponse,
    StoreVectorsRequest,
    StoreVectorsResponse,
    VectorStatsResponse,
)
from app.services.ast_parser_service import ASTParserService
from app.services.architecture_service import ArchitectureService
from app.services.code_chunking_service import CodeChunkingService
from app.services.embedding_service import EmbeddingService, ModelLoadingError
from app.services.vector_store_service import (
    VectorStoreService,
    VectorValidationError,
    RepositoryNotIndexedError,
)
from app.services.llm_service import (
    LLMService,
    LLMNotConfiguredError,
    LLMProviderError,
)
from app.services.code_extraction_service import (
    CodeExtractionService,
    ExtractedFile,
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


async def _inspect_and_extract_repo(
    url: str,
    ref: Optional[str],
    file_paths: Optional[list[str]],
    stage_label: str = "analysis",
) -> tuple[str, str, str, list[str], list[ExtractedFile]]:
    """
    Shared helper to parse a GitHub repository URL, inspect its tree,
    prioritize core source files when file_paths is omitted, and extract files.
    """
    github_service = GitHubService()
    extraction_service = CodeExtractionService()
    filter_service = FileFilterService()

    try:
        owner, repo = GitHubService.parse_repo_url(url)
    except InvalidRepositoryURLError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    try:
        metadata, structure, _ = await github_service.inspect_repository(url)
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

    resolved_ref = ref or metadata.default_branch or "HEAD"
    all_repo_paths = [item.path for item in structure.items if item.type == "blob"]

    if file_paths:
        target_paths = file_paths
    else:
        target_paths = filter_service.select_priority_source_files(
            all_repo_paths,
            repo_name=repo,
            limit=min(settings.MAX_FILES_PER_EXTRACTION, 25),
        )

    try:
        extracted_files = await extraction_service.extract_files(
            owner=owner,
            repo=repo,
            file_paths=target_paths,
            ref=resolved_ref,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Source extraction failed during {stage_label}: {str(exc)}",
        )

    return owner, repo, resolved_ref, all_repo_paths, extracted_files


async def _extract_and_chunk_repo(
    url: str,
    ref: Optional[str],
    file_paths: Optional[list[str]],
    stage_label: str = "chunking",
) -> tuple[str, str, str, int, list[CodeChunk]]:
    """
    Shared helper to inspect, extract, parse AST, and chunk repository source files.
    """
    parser_service = ASTParserService()
    symbol_service = SymbolIndexingService()
    chunking_service = CodeChunkingService()
    filter_service = FileFilterService()

    owner, repo, resolved_ref, _, extracted_files = await _inspect_and_extract_repo(
        url=url,
        ref=ref,
        file_paths=file_paths,
        stage_label=stage_label,
    )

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
                repo_ref=resolved_ref,
            )
            all_chunks.extend(file_chunks)
            analyzed_count += 1

            if len(all_chunks) >= settings.MAX_TOTAL_CHUNKS:
                all_chunks = all_chunks[: settings.MAX_TOTAL_CHUNKS]
                break

    return owner, repo, resolved_ref, analyzed_count, all_chunks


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

        # Filter and prioritize core source files over docs/tests
        filter_service = FileFilterService()
        blob_paths = [item.path for item in structure.items if item.type == "blob"]
        file_paths = filter_service.select_priority_source_files(
            blob_paths,
            repo_name=repo,
            limit=settings.MAX_FILES_PER_EXTRACTION,
        )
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
    parser_service = ASTParserService()
    symbol_service = SymbolIndexingService()
    dependency_service = DependencyAnalysisService()
    filter_service = FileFilterService()

    owner, repo, ref, all_repo_paths, extracted_files = await _inspect_and_extract_repo(
        url=payload.url,
        ref=payload.ref,
        file_paths=payload.file_paths,
        stage_label="analysis",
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

    response = AnalyzeRepoResponse(
        owner=owner,
        repo=repo,
        ref=ref,
        summary=summary,
        file_symbols=file_symbols_list,
        dependency_graph=dep_graph,
        analyzed_files_count=analyzed_count,
        skipped_files_count=skipped_count,
    )

    if not payload.file_paths:
        try:
            VectorStoreService().save_cached_analysis(owner, repo, ref, response.model_dump())
        except Exception:
            pass

    return response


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
    chunking_service = CodeChunkingService()

    owner, repo, ref, analyzed_count, all_chunks = await _extract_and_chunk_repo(
        url=payload.url,
        ref=payload.ref,
        file_paths=payload.file_paths,
        stage_label="chunking",
    )

    # Aggregate summary metrics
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
    embedding_service = EmbeddingService()

    owner, repo, ref, _, all_chunks = await _extract_and_chunk_repo(
        url=payload.url,
        ref=payload.ref,
        file_paths=payload.file_paths,
        stage_label="embedding",
    )

    # Generate Embeddings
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


# ---------------------------------------------------------------------------
# Phase 5C: Local FAISS Vector Storage Endpoints
# ---------------------------------------------------------------------------

@router.post(
    "/store-vectors",
    response_model=StoreVectorsResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid URL or vector validation failed"},
        404: {"model": ErrorResponse, "description": "Repository not found"},
        500: {"model": ErrorResponse, "description": "Vector indexing or embedding failure"},
        502: {"model": ErrorResponse, "description": "Upstream GitHub extraction error"},
    },
    summary="Generate and store code embeddings in local FAISS vector store and SQLite metadata",
)
async def store_repository_vectors(payload: StoreVectorsRequest):
    """
    End-to-end vector storage pipeline for DRISHTI:
    1. Inspects and extracts repository source files.
    2. Generates AST-aware code chunks (Phase 5A).
    3. Produces 768-D normalized embeddings using Jina Code model (Phase 5B).
    4. Indexes vectors into isolated local FAISS index with inner product similarity.
    5. Records comprehensive chunk metadata in SQLite.
    6. Returns insertion, update, and skipping statistics without leaking raw vector arrays.
    """
    embedding_service = EmbeddingService()
    vector_store_service = VectorStoreService()

    owner, repo, ref, _, all_chunks = await _extract_and_chunk_repo(
        url=payload.url,
        ref=payload.ref,
        file_paths=payload.file_paths,
        stage_label="vector storage",
    )

    # Generate embeddings
    try:
        embeddings, emb_stats = await embedding_service.embed_chunks(all_chunks)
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

    # 7. Store in FAISS and SQLite (incremental deduplication by default;
    #    delete first if force_rebuild=True, or prune stale chunks on full index)
    try:
        if payload.force_rebuild:
            vector_store_service.delete_repository_vectors(
                repo_owner=owner,
                repo_name=repo,
            )
        store_stats = await vector_store_service.store_vectors(
            repo_owner=owner,
            repo_name=repo,
            repo_ref=ref,
            embeddings=embeddings,
            chunks=all_chunks,
        )
        if not payload.force_rebuild and not payload.file_paths:
            pruned_count = vector_store_service.prune_stale_chunks(
                repo_owner=owner,
                repo_name=repo,
                active_chunk_ids={c.chunk_id for c in all_chunks},
            )
            if pruned_count > 0:
                store_stats.total_vectors_stored = max(
                    0, store_stats.total_vectors_stored - pruned_count
                )
    except VectorValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Vector validation error: {str(exc)}",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to store vectors in FAISS/SQLite: {str(exc)}",
        )

    return StoreVectorsResponse(
        success=True,
        owner=owner,
        repo=repo,
        ref=ref,
        stats=store_stats,
        message=f"Successfully stored vectors for {owner}/{repo}: {store_stats.new_vectors_inserted} inserted, {store_stats.existing_vectors_updated} updated, {store_stats.unchanged_vectors_skipped} unchanged.",
    )


@router.get(
    "/vector-stats",
    response_model=VectorStatsResponse,
    summary="Get vector storage and index statistics across repositories",
)
async def get_vector_stats(
    owner: Optional[str] = Query(None, description="Optional filter by repository owner"),
    repo: Optional[str] = Query(None, description="Optional filter by repository name"),
):
    """
    Returns global or repository-specific vector store statistics, including
    total indexed vectors, repository counts, index type, dimensions, and storage paths.
    """
    vector_store_service = VectorStoreService()
    try:
        stats = vector_store_service.get_stats(repo_owner=owner, repo_name=repo)
        return stats
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error retrieving vector statistics: {str(exc)}",
        )


@router.delete(
    "/vectors",
    response_model=DeleteVectorsResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Missing owner or repo"},
        500: {"model": ErrorResponse, "description": "Deletion error"},
    },
    summary="Delete stored vectors and metadata for a specific repository",
)
async def delete_repository_vectors(payload: DeleteVectorsRequest):
    """
    Deletes all stored vector index files and SQLite metadata for a specified repository.
    Enforces repository isolation — other repositories' vectors are strictly preserved.
    """
    if not payload.owner or not payload.owner.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Repository owner is required.",
        )
    if not payload.repo or not payload.repo.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Repository name is required.",
        )

    vector_store_service = VectorStoreService()
    try:
        deleted_count = vector_store_service.delete_repository_vectors(
            repo_owner=payload.owner.strip(),
            repo_name=payload.repo.strip(),
        )
        remaining_stats = vector_store_service.get_stats()
        return DeleteVectorsResponse(
            success=True,
            repository_identifier=f"{payload.owner.strip()}/{payload.repo.strip()}",
            deleted_vectors=deleted_count,
            remaining_total_vectors=remaining_stats.total_vectors,
            message=f"Deleted {deleted_count} vectors for {payload.owner.strip()}/{payload.repo.strip()}.",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error deleting repository vectors: {str(exc)}",
        )


# ---------------------------------------------------------------------------
# Phase 5D-1: Semantic Code Search
# ---------------------------------------------------------------------------

@router.post(
    "/search",
    response_model=SearchRepoResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid repository URL or query parameters"},
        404: {"model": ErrorResponse, "description": "Repository not found or not indexed"},
        500: {"model": ErrorResponse, "description": "Search or embedding generation failure"},
    },
    summary="Semantic code search across indexed repository vectors",
)
async def search_repository(payload: SearchRepoRequest):
    """
    Executes a semantic code search over an indexed repository:
    1. Parses repository URL to resolve owner and repo.
    2. Embeds the natural language or code query via EmbeddingService.
    3. Runs vector similarity search via VectorStoreService using FAISS inner product.
    4. Applies optional filters (file path substring, language exact match, min similarity).
    5. Returns ranked matches with full metadata and source code snippets, never leaking raw vectors.
    """
    github_service = GitHubService()
    try:
        owner, repo = github_service.parse_repo_url(payload.url)
    except (InvalidRepositoryURLError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid repository URL: {str(exc)}",
        )

    embedding_service = EmbeddingService()
    vector_store_service = VectorStoreService()

    start_time = time.perf_counter()

    try:
        query_vector = await embedding_service.embed_query(payload.query)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid search query: {str(exc)}",
        )
    except ModelLoadingError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Embedding model failure: {str(exc)}",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Query embedding generation error: {str(exc)}",
        )

    try:
        raw_results = await asyncio.to_thread(
            vector_store_service.search_vectors,
            repo_owner=owner,
            repo_name=repo,
            query_vector=query_vector,
            top_k=payload.top_k,
            min_similarity=payload.min_similarity,
            file_path_filter=payload.file_path_filter,
            language_filter=payload.language_filter,
        )
    except RepositoryNotIndexedError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Repository '{owner}/{repo}' is not indexed. Please index its vectors first before searching.",
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Search parameter error: {str(exc)}",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Vector search failure: {str(exc)}",
        )

    processing_time_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

    items: List[SearchResultItem] = []
    for score, meta in raw_results:
        raw_code = meta.get("source_code")
        clean_code = raw_code if raw_code and raw_code.strip() else None
        items.append(
            SearchResultItem(
                chunk_id=meta.get("chunk_id", ""),
                file_path=meta.get("file_path", ""),
                chunk_type=meta.get("chunk_type", "block"),
                language=meta.get("language", ""),
                start_line=int(meta.get("start_line", 1)),
                end_line=int(meta.get("end_line", 1)),
                symbol_name=meta.get("symbol_name") or meta.get("name"),
                parent=meta.get("parent_symbol") or meta.get("parent"),
                content_hash=meta.get("content_hash", ""),
                similarity_score=score,
                source_code=clean_code,
            )
        )

    return SearchRepoResponse(
        owner=owner,
        repo=repo,
        query=payload.query.strip(),
        total_results=len(items),
        processing_time_ms=processing_time_ms,
        results=items,
    )


# ---------------------------------------------------------------------------
# Phase 6B: Repository Q&A (RAG) Endpoints
# ---------------------------------------------------------------------------

def _format_sse_event(event: str, payload: dict) -> str:
    """Format a single Server-Sent Event frame."""
    return f"event: {event}\ndata: {json.dumps(payload)}\n\n"


async def _prepare_ask_context(
    payload: AskRepoRequest,
) -> tuple[str, str, List[dict], List[AskCitationItem]]:
    """Validate AskRepoRequest, embed question, and retrieve matching chunks."""
    github_service = GitHubService()
    try:
        owner, repo = github_service.parse_repo_url(payload.url)
    except (InvalidRepositoryURLError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid repository URL: {str(exc)}",
        )

    embedding_service = EmbeddingService()
    vector_store_service = VectorStoreService()

    try:
        question_vector = await embedding_service.embed_query(payload.question)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid question: {str(exc)}",
        )
    except ModelLoadingError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Embedding model failure: {str(exc)}",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Question embedding generation error: {str(exc)}",
        )

    try:
        raw_results = await asyncio.to_thread(
            vector_store_service.search_vectors,
            repo_owner=owner,
            repo_name=repo,
            query_vector=question_vector,
            top_k=payload.top_k,
            min_similarity=payload.min_similarity,
            file_path_filter=payload.file_path_filter,
            language_filter=payload.language_filter,
        )
    except RepositoryNotIndexedError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Repository '{owner}/{repo}' is not indexed. Please index its vectors first before asking questions.",
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Search parameter error: {str(exc)}",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Vector search failure: {str(exc)}",
        )

    valid_chunks: List[dict] = []
    citations: List[AskCitationItem] = []

    for score, meta in raw_results:
        src = meta.get("source_code")
        if src and src.strip():
            valid_chunks.append(meta)
            citations.append(
                AskCitationItem(
                    chunk_id=meta.get("chunk_id", ""),
                    file_path=meta.get("file_path", ""),
                    language=meta.get("language", ""),
                    chunk_type=meta.get("chunk_type", "code"),
                    symbol_name=meta.get("symbol_name") or meta.get("name"),
                    start_line=int(meta.get("start_line", 1)),
                    end_line=int(meta.get("end_line", 1)),
                    similarity_score=score,
                )
            )

    return owner, repo, valid_chunks, citations


async def _prepare_explain_context(
    payload: ExplainCodeRequest,
) -> tuple[str, str, str, str, str, Optional[str], Optional[str], int, int, List[str]]:
    """Validate ExplainCodeRequest, extract file, and slice target symbol if requested."""
    github_service = GitHubService()
    try:
        owner, repo = github_service.parse_repo_url(payload.url)
    except (InvalidRepositoryURLError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid repository URL: {str(exc)}",
        )

    clean_path = payload.file_path.strip()
    if not clean_path or ".." in clean_path or clean_path.startswith("/") or clean_path.startswith("\\"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid file path '{payload.file_path}': absolute paths and '..' are not permitted.",
        )

    extraction_service = CodeExtractionService()
    filter_service = FileFilterService()
    parser_service = ASTParserService()
    symbol_service = SymbolIndexingService()

    try:
        extracted_files = await extraction_service.extract_files(
            owner=owner,
            repo=repo,
            file_paths=[clean_path],
            ref=payload.ref or "HEAD",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to extract file '{clean_path}': {str(exc)}",
        )

    if not extracted_files or not extracted_files[0].is_successful or extracted_files[0].content is None:
        reason = (
            extracted_files[0].error_message
            if extracted_files and extracted_files[0].error_message
            else f"status={extracted_files[0].status.value}" if extracted_files else "not found"
        )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Could not extract file '{clean_path}' from '{owner}/{repo}': {reason}",
        )

    ef = extracted_files[0]
    full_source = ef.content
    lang = ef.language or filter_service.detect_language(clean_path) or "Unknown"

    parse_res = parser_service.parse_source(
        source_code=full_source,
        language=lang,
        file_path=clean_path,
    )
    file_symbols = symbol_service.extract_symbols(parse_res, clean_path)
    imports = [s.name for s in file_symbols.symbols if s.symbol_type == "import"]
    candidate_symbols = [s for s in file_symbols.symbols if s.symbol_type != "import"]

    lines = full_source.splitlines()
    total_lines = max(1, len(lines))

    target_symbol_name: Optional[str] = None
    target_symbol_kind: Optional[str] = None
    target_start_line = 1
    target_end_line = total_lines
    target_source = full_source

    if payload.symbol_name and payload.symbol_name.strip():
        requested_sym = payload.symbol_name.strip()
        matched_symbol = next(
            (s for s in candidate_symbols if s.name == requested_sym),
            None,
        )
        if matched_symbol is None:
            matched_symbol = next(
                (s for s in candidate_symbols if s.name.lower() == requested_sym.lower()),
                None,
            )

        if matched_symbol is None:
            available = [s.name for s in candidate_symbols[:10]]
            if available:
                avail_str = ", ".join(available)
                detail_msg = (
                    f"Symbol '{requested_sym}' was not found in '{clean_path}'. "
                    f"Available symbols: {avail_str}"
                )
            else:
                detail_msg = f"Symbol '{requested_sym}' was not found in '{clean_path}' (no symbols indexed)."
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=detail_msg,
            )

        target_symbol_name = matched_symbol.name
        target_symbol_kind = matched_symbol.symbol_type
        target_start_line = max(1, min(matched_symbol.start_line, total_lines))
        target_end_line = max(target_start_line, min(matched_symbol.end_line, total_lines))
        target_source = "\n".join(lines[target_start_line - 1 : target_end_line])

    return (
        owner,
        repo,
        clean_path,
        lang,
        target_source,
        target_symbol_name,
        target_symbol_kind,
        target_start_line,
        target_end_line,
        imports,
    )


@router.post(
    "/ask",
    response_model=AskRepoResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid repository URL or question"},
        404: {"model": ErrorResponse, "description": "Repository not indexed"},
        502: {"model": ErrorResponse, "description": "LLM provider upstream error"},
        503: {"model": ErrorResponse, "description": "LLM service not configured"},
        500: {"model": ErrorResponse, "description": "Internal server or embedding error"},
    },
    summary="Repository Q&A (RAG) grounded in indexed code context",
)
async def ask_repository(payload: AskRepoRequest):
    """
    Code-grounded question answering for GitHub repositories:
    1. Parses repository URL to resolve owner and repo.
    2. Embeds the question via EmbeddingService (Phase 5B).
    3. Retrieves top-k semantically relevant code chunks via VectorStoreService (Phase 5C/5D).
    4. Filters for chunks with non-empty source_code (Phase 6A).
    5. If no relevant chunks exist, returns a grounded response without calling Gemini.
    6. Calls Gemini generateContent via LLMService (Phase 6B) with strict system instructions and citations.
    7. Returns the answer with citation coordinates and processing time.
    """
    start_time = time.perf_counter()
    owner, repo, valid_chunks, citations = await _prepare_ask_context(payload)
    llm_service = LLMService()

    # Handle zero matching chunks gracefully without consuming LLM quota
    if not valid_chunks:
        processing_time_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
        fallback_msg = (
            f"No relevant indexed code chunks were found in '{owner}/{repo}' for this question "
            f"(min_similarity cutoff: {payload.min_similarity}). "
            "If this repository was indexed prior to Phase 6A, consider re-indexing it in Vector Store to ensure code snippets are persisted."
        )
        return AskRepoResponse(
            owner=owner,
            repo=repo,
            question=payload.question.strip(),
            answer=fallback_msg,
            model="none",
            citations=[],
            processing_time_ms=processing_time_ms,
        )

    # 5. Call LLM for grounded answer generation
    repo_identifier = f"{owner}/{repo}"
    try:
        answer_text, model_name = await llm_service.generate_answer(
            repo_identifier=repo_identifier,
            question=payload.question,
            chunks=valid_chunks,
        )
    except LLMNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"LLM Provider Error: {str(exc)}",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Q&A synthesis failure: {str(exc)}",
        )

    processing_time_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

    return AskRepoResponse(
        owner=owner,
        repo=repo,
        question=payload.question.strip(),
        answer=answer_text,
        model=model_name,
        citations=citations,
        processing_time_ms=processing_time_ms,
    )


@router.post(
    "/ask/stream",
    summary="Stream grounded repository Q&A tokens via Server-Sent Events",
)
async def stream_ask_repository_question(payload: AskRepoRequest):
    """
    Phase 8B: Live SSE streaming endpoint for Repository Q&A.
    Emits `metadata` -> `token` -> `done` (or `error` on provider failure).
    """
    start_time = time.perf_counter()
    owner, repo, valid_chunks, citations = await _prepare_ask_context(payload)
    llm_service = LLMService()

    async def event_generator():
        try:
            yield _format_sse_event(
                "metadata",
                {
                    "owner": owner,
                    "repo": repo,
                    "sources": [c.model_dump() for c in citations],
                    "model": llm_service.model,
                },
            )

            if not valid_chunks:
                fallback_msg = (
                    f"No relevant indexed code chunks were found in '{owner}/{repo}' for this question "
                    f"(min_similarity cutoff: {payload.min_similarity}). "
                    "If this repository was indexed prior to Phase 6A, consider re-indexing it in Vector Store to ensure code snippets are persisted."
                )
                yield _format_sse_event("token", {"text": fallback_msg})
                latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
                yield _format_sse_event("done", {"latency_ms": latency_ms, "model": "none"})
                return

            used_model = llm_service.model
            async for delta, model_name in llm_service.stream_repository_answer(
                repo_identifier=f"{owner}/{repo}",
                question=payload.question,
                chunks=valid_chunks,
            ):
                used_model = model_name
                yield _format_sse_event("token", {"text": delta})

            latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
            yield _format_sse_event("done", {"latency_ms": latency_ms, "model": used_model})
        except LLMNotConfiguredError as exc:
            yield _format_sse_event("error", {"detail": str(exc), "status_code": 503})
        except LLMProviderError as exc:
            yield _format_sse_event(
                "error", {"detail": f"LLM Provider Error: {str(exc)}", "status_code": 502}
            )
        except Exception as exc:
            yield _format_sse_event(
                "error", {"detail": f"Streaming Q&A failure: {str(exc)}", "status_code": 500}
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# ---------------------------------------------------------------------------
# Phase 7A: AI Code Explanations Endpoints
# ---------------------------------------------------------------------------

@router.post(
    "/explain",
    response_model=ExplainCodeResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid repository URL or file path"},
        404: {"model": ErrorResponse, "description": "File or symbol not found"},
        502: {"model": ErrorResponse, "description": "LLM provider upstream error"},
        503: {"model": ErrorResponse, "description": "LLM service not configured"},
        500: {"model": ErrorResponse, "description": "Internal server error"},
    },
    summary="Generate an AI explanation for a specific file or symbol",
)
async def explain_repository_code(payload: ExplainCodeRequest):
    """
    Explains an individual file or a targeted symbol (function, class, method) in a repository:
    1. Parses repository URL and validates file_path against path traversal.
    2. Extracts the file safely via CodeExtractionService.
    3. Parses AST and indexes symbols/imports via ASTParserService and SymbolIndexingService.
    4. Slices source code to the requested symbol's line range if symbol_name is provided.
    5. Calls LLMService.explain_code() with the requested detail_level.
    """
    start_time = time.perf_counter()
    (
        owner,
        repo,
        clean_path,
        lang,
        target_source,
        target_symbol_name,
        target_symbol_kind,
        target_start_line,
        target_end_line,
        imports,
    ) = await _prepare_explain_context(payload)
    llm_service = LLMService()

    # Generate AI explanation
    repo_identifier = f"{owner}/{repo}"
    try:
        explanation_text, model_name = await llm_service.explain_code(
            repo_identifier=repo_identifier,
            file_path=clean_path,
            language=lang,
            source_code=target_source,
            symbol_name=target_symbol_name,
            symbol_kind=target_symbol_kind,
            start_line=target_start_line,
            end_line=target_end_line,
            imports=imports,
            detail_level=payload.detail_level,
        )
    except LLMNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"LLM Provider Error: {str(exc)}",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Code explanation failure: {str(exc)}",
        )

    processing_time_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

    return ExplainCodeResponse(
        owner=owner,
        repo=repo,
        file_path=clean_path,
        language=lang,
        symbol_name=target_symbol_name,
        symbol_kind=target_symbol_kind,
        start_line=target_start_line,
        end_line=target_end_line,
        detail_level=payload.detail_level,
        explanation=explanation_text,
        model=model_name,
        processing_time_ms=processing_time_ms,
    )


@router.post(
    "/explain/stream",
    summary="Stream AI code explanation tokens via Server-Sent Events",
)
async def stream_explain_repository_code(payload: ExplainCodeRequest):
    """
    Phase 8B: Live SSE streaming endpoint for AI Code Explanations.
    Emits `metadata` -> `token` -> `done` (or `error` on provider failure).
    """
    start_time = time.perf_counter()
    (
        owner,
        repo,
        clean_path,
        lang,
        target_source,
        target_symbol_name,
        target_symbol_kind,
        target_start_line,
        target_end_line,
        imports,
    ) = await _prepare_explain_context(payload)
    llm_service = LLMService()

    async def event_generator():
        try:
            yield _format_sse_event(
                "metadata",
                {
                    "owner": owner,
                    "repo": repo,
                    "file_path": clean_path,
                    "language": lang,
                    "symbol_name": target_symbol_name,
                    "symbol_kind": target_symbol_kind,
                    "start_line": target_start_line,
                    "end_line": target_end_line,
                    "detail_level": payload.detail_level,
                    "model": llm_service.model,
                },
            )

            used_model = llm_service.model
            async for delta, model_name in llm_service.stream_code_explanation(
                repo_identifier=f"{owner}/{repo}",
                file_path=clean_path,
                language=lang,
                source_code=target_source,
                symbol_name=target_symbol_name,
                symbol_kind=target_symbol_kind,
                start_line=target_start_line,
                end_line=target_end_line,
                imports=imports,
                detail_level=payload.detail_level,
            ):
                used_model = model_name
                yield _format_sse_event("token", {"text": delta})

            latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
            yield _format_sse_event("done", {"latency_ms": latency_ms, "model": used_model})
        except LLMNotConfiguredError as exc:
            yield _format_sse_event("error", {"detail": str(exc), "status_code": 503})
        except LLMProviderError as exc:
            yield _format_sse_event(
                "error", {"detail": f"LLM Provider Error: {str(exc)}", "status_code": 502}
            )
        except Exception as exc:
            yield _format_sse_event(
                "error", {"detail": f"Streaming explanation failure: {str(exc)}", "status_code": 500}
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# ---------------------------------------------------------------------------
# Phase 8A: AI Repository Architecture Generator
# ---------------------------------------------------------------------------

_ARCHITECTURE_MANIFEST_NAMES = {
    "package.json",
    "pyproject.toml",
    "requirements.txt",
    "cargo.toml",
    "go.mod",
    "dockerfile",
    "setup.py",
}


@router.post(
    "/architecture",
    response_model=ArchitectureResponse,
    status_code=status.HTTP_200_OK,
    responses={
        400: {"model": ErrorResponse},
        403: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        429: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
    summary="Generate structured system architecture overview and Mermaid diagram",
)
async def generate_repository_architecture(payload: ArchitectureRequest):
    """
    Phase 8A: Dual-Mode AI & Deterministic AST Architecture Generator.
    Supports diagram_type: 'system' (AI), 'dependency' (deterministic AST, offline),
    and 'sequence' (AI execution flow), cached in SQLite by (owner, repo, branch, diagram_type).
    """
    start_time = time.perf_counter()

    github_service = GitHubService()
    extraction_service = CodeExtractionService()
    filter_service = FileFilterService()
    parser_service = ASTParserService()
    symbol_service = SymbolIndexingService()
    dependency_service = DependencyAnalysisService()
    vector_store_service = VectorStoreService()
    architecture_service = ArchitectureService()
    llm_service = LLMService()

    # 1. Parse URL & inspect repository metadata/tree
    try:
        owner, repo = GitHubService.parse_repo_url(payload.url)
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

    branch = payload.ref or metadata.default_branch or "HEAD"
    diagram_type = payload.diagram_type

    # 2. Check SQLite architecture cache
    if not payload.force_refresh:
        cached_arch = vector_store_service.get_cached_architecture(
            owner, repo, branch, diagram_type=diagram_type
        )
        if cached_arch is not None:
            latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
            layers = [
                ArchitectureLayer(**layer)
                for layer in (cached_arch.get("layers") or [])
                if isinstance(layer, dict)
            ]
            return ArchitectureResponse(
                owner=owner,
                repo=repo,
                branch=branch,
                architecture_pattern=cached_arch.get("architecture_pattern", "Modular Architecture"),
                summary=cached_arch.get("summary", ""),
                layers=layers,
                data_flow=cached_arch.get("data_flow") or [],
                mermaid_diagram=cached_arch.get("mermaid_diagram", ""),
                diagram_type=diagram_type,
                node_file_map=cached_arch.get("node_file_map") or {},
                circular_dependencies=cached_arch.get("circular_dependencies") or [],
                cached=True,
                model=cached_arch.get("model", settings.gemini_model),
                latency_ms=latency_ms,
            )

    blob_paths = [item.path for item in structure.items if item.type == "blob"]

    # 3A. Deterministic AST Dependency Graph mode (offline, no Gemini key needed)
    if diagram_type == "dependency":
        cached_analysis_dict = (
            None
            if payload.force_refresh
            else vector_store_service.get_cached_analysis(owner, repo, branch)
        )
        if cached_analysis_dict is not None:
            analysis_obj = AnalyzeRepoResponse(**cached_analysis_dict)
        else:
            priority_sources = filter_service.select_priority_source_files(
                blob_paths,
                repo_name=repo,
                limit=min(settings.MAX_FILES_PER_EXTRACTION, 25),
            )
            try:
                extracted_files = await extraction_service.extract_files(
                    owner=owner,
                    repo=repo,
                    file_paths=priority_sources,
                    ref=branch,
                )
            except Exception as exc:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Source extraction failed during AST dependency diagram generation: {str(exc)}",
                )

            file_symbols_list = []
            analyzed_count = 0
            skipped_count = 0
            for ef in extracted_files:
                if ef.status == ExtractionStatus.SUCCESS and ef.content is not None:
                    lang = ef.language or filter_service.detect_language(ef.path) or "Unknown"
                    parse_res = parser_service.parse_source(
                        source_code=ef.content,
                        language=lang,
                        file_path=ef.path,
                    )
                    file_symbols_list.append(symbol_service.extract_symbols(parse_res, ef.path))
                    analyzed_count += 1
                else:
                    skipped_count += 1

            dep_graph = dependency_service.analyze_dependencies(
                file_symbols_list=file_symbols_list,
                all_repo_file_paths=blob_paths,
            )
            sym_summary = symbol_service.summarize_symbols(file_symbols_list)
            analysis_obj = AnalyzeRepoResponse(
                owner=owner,
                repo=repo,
                ref=branch,
                summary=sym_summary,
                file_symbols=file_symbols_list,
                dependency_graph=dep_graph,
                analyzed_files_count=analyzed_count,
                skipped_files_count=skipped_count,
            )
            vector_store_service.save_cached_analysis(owner, repo, branch, analysis_obj.model_dump())

        dep_arch = architecture_service.build_dependency_diagram(analysis_obj)
        model_used = "deterministic-ast"
        cache_payload = {**dep_arch, "model": model_used}
        vector_store_service.save_cached_architecture(
            owner, repo, branch, cache_payload, diagram_type="dependency"
        )

        latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
        layers = [ArchitectureLayer(**layer) for layer in dep_arch.get("layers", [])]
        return ArchitectureResponse(
            owner=owner,
            repo=repo,
            branch=branch,
            architecture_pattern=dep_arch["architecture_pattern"],
            summary=dep_arch["summary"],
            layers=layers,
            data_flow=dep_arch["data_flow"],
            mermaid_diagram=dep_arch["mermaid_diagram"],
            diagram_type="dependency",
            node_file_map=dep_arch.get("node_file_map", {}),
            circular_dependencies=dep_arch.get("circular_dependencies", []),
            cached=False,
            model=model_used,
            latency_ms=latency_ms,
        )

    # 3B. AI Modes ('system' or 'sequence'): Select README.md, manifests, and top 15 priority source files
    readme_paths = [
        p for p in blob_paths
        if p.lower() in ("readme.md", "readme.rst", "readme.txt")
    ][:1]
    manifest_paths = [
        p for p in blob_paths
        if p.split("/")[-1].lower() in _ARCHITECTURE_MANIFEST_NAMES
    ][:6]
    priority_sources = filter_service.select_priority_source_files(
        blob_paths,
        repo_name=repo,
        limit=15,
    )
    target_paths = list(dict.fromkeys(readme_paths + manifest_paths + priority_sources))

    try:
        extracted_files = await extraction_service.extract_files(
            owner=owner,
            repo=repo,
            file_paths=target_paths,
            ref=branch,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Source extraction failed during architecture generation: {str(exc)}",
        )

    # 4. Separate README/manifests and run AST + Dependency analysis on source files
    readme_text: Optional[str] = None
    manifests: dict[str, str] = {}
    file_symbols_list = []
    top_symbols: List[str] = []

    for ef in extracted_files:
        if ef.status != ExtractionStatus.SUCCESS or ef.content is None:
            continue
        lower_name = ef.path.split("/")[-1].lower()
        if ef.path in readme_paths:
            readme_text = ef.content
        elif ef.path in manifest_paths or lower_name in _ARCHITECTURE_MANIFEST_NAMES:
            manifests[ef.path] = ef.content
        elif filter_service.is_source_file(ef.path):
            lang = ef.language or filter_service.detect_language(ef.path) or "Unknown"
            parse_res = parser_service.parse_source(
                source_code=ef.content,
                language=lang,
                file_path=ef.path,
            )
            fs = symbol_service.extract_symbols(parse_res, ef.path)
            file_symbols_list.append(fs)
            for sym in fs.symbols:
                if sym.symbol_type.lower() not in ("import", "export"):
                    top_symbols.append(f"{sym.name} ({sym.symbol_type}) in {ef.path}")

    dep_graph = dependency_service.analyze_dependencies(
        file_symbols_list=file_symbols_list,
        all_repo_file_paths=blob_paths,
    )
    dependency_edges = [
        f"{d.source_file} -> {d.resolved_target_file or d.imported_module}"
        for d in dep_graph.dependencies
        if d.dependency_type == "internal" and (d.resolved_target_file or d.imported_module)
    ]

    # 5. Synthesize architecture or sequence diagram via Gemini
    try:
        if diagram_type == "sequence":
            arch_data, model_used = await llm_service.generate_sequence_diagram(
                repo_identifier=f"{owner}/{repo}",
                branch=branch,
                description=metadata.description,
                language=metadata.language,
                readme_text=readme_text,
                top_symbols=top_symbols[:40],
                dependency_edges=dependency_edges[:40],
            )
        else:
            arch_data, model_used = await llm_service.generate_architecture(
                repo_identifier=f"{owner}/{repo}",
                branch=branch,
                description=metadata.description,
                language=metadata.language,
                tree_summary=blob_paths[:80],
                readme_text=readme_text,
                manifests=manifests,
                top_symbols=top_symbols[:40],
                dependency_edges=dependency_edges[:40],
            )
    except LLMNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"LLM Provider Error: {str(exc)}",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Architecture generation failure: {str(exc)}",
        )

    # 6. Persist to SQLite cache
    cache_payload = {**arch_data, "model": model_used}
    vector_store_service.save_cached_architecture(
        owner, repo, branch, cache_payload, diagram_type=diagram_type
    )

    latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
    layers = [ArchitectureLayer(**layer) for layer in arch_data.get("layers", [])]

    return ArchitectureResponse(
        owner=owner,
        repo=repo,
        branch=branch,
        architecture_pattern=arch_data["architecture_pattern"],
        summary=arch_data["summary"],
        layers=layers,
        data_flow=arch_data["data_flow"],
        mermaid_diagram=arch_data["mermaid_diagram"],
        diagram_type=diagram_type,
        node_file_map={},
        circular_dependencies=[],
        cached=False,
        model=model_used,
        latency_ms=latency_ms,
    )







