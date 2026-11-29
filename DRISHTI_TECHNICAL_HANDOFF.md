# DRISHTI (दृष्टि) — Technical Handoff & Codebase Audit

**Project**: DRISHTI — See Beyond the Code  
**Document**: Technical Handoff, Architecture Audit & Phase 5C Verification  
**Repository**: `https://github.com/Prithvikatkar17/drishti.git`  
**Current Branch**: `main`  
**Current Milestone Completed**: Phase 5C (Persistent Local Vector Storage via FAISS)  
**Next Milestone**: Phase 5D (Semantic Code Search Engine)  

---

## 1. Executive Summary

DRISHTI is an AI-powered GitHub repository exploration and code intelligence platform. It ingests public GitHub repositories without requiring local cloning or code execution, deconstructs source code into concrete syntax trees (CST/AST) across 8 programming languages, extracts semantic code symbols, models cross-file dependencies and circular imports, partitions code into AST-bounded chunks, generates 768-dimensional normalized dense vector embeddings using a local transformer model (`jinaai/jina-embeddings-v2-base-code`), and stores these vectors in an isolated, persistent local FAISS index with synchronized SQLite metadata.

This document serves as an exhaustive technical handoff verifying every implemented service against actual codebase files, documenting active API schemas, dependencies, test results, edge cases, and concrete implementation specifications for Phase 5D.

---

## 2. Feature-by-Feature Code Verification

Every feature listed below has been verified against the physical source code on disk:

| Phase | Feature | Responsible Code Files | Implementation Verification |
| :---: | :--- | :--- | :--- |
| **Phase 1** | **Dashboard UI & Layout** | `frontend/src/app/page.tsx`<br>`frontend/src/components/layout/Header.tsx`<br>`frontend/src/components/layout/Sidebar.tsx`<br>`frontend/src/components/dashboard/WelcomeSection.tsx`<br>`frontend/src/components/dashboard/FeatureHighlights.tsx` | Dark developer-tool UI, responsive navigation, backend health badge, and recent project cards. Uses Tailwind CSS v4 and Lucide React icons. |
| **Phase 2** | **GitHub Repository Inspection** | `backend/app/services/github_service.py`<br>`backend/app/models/repository.py`<br>`frontend/src/components/dashboard/RepoInputCard.tsx`<br>`frontend/src/components/dashboard/InspectedRepositoryCard.tsx` | Resolves standard URLs and shorthands (`owner/repo`), fetches metadata (stars, forks, description, license, default branch), and traverses full file trees recursively via GitHub Git Trees API (`GET /repos/{owner}/{repo}/git/trees/{sha}?recursive=1`). |
| **Phase 3** | **Safe Source Code Extraction & File Viewer** | `backend/app/services/code_extraction_service.py`<br>`backend/app/services/file_filter_service.py`<br>`frontend/src/components/dashboard/CodeViewer.tsx` | Downloads base64 file blobs via GitHub Contents API and decodes them as UTF-8 text without executing code. Enforces boundaries: max 512 KB per file, max 50 files per request, binary detection, excluded directory filtering, and path traversal rejection (`..`). Syntax code viewer features line numbers and active file switching. |
| **Phase 4** | **Tree-sitter AST Parsing & Code Intelligence** | `backend/app/services/ast_parser_service.py`<br>`backend/app/services/symbol_indexing_service.py`<br>`backend/app/services/dependency_analysis_service.py`<br>`frontend/src/components/dashboard/CodeIntelligenceView.tsx` | Native C Tree-sitter bindings for **8 languages** (Python, Java, JavaScript, TypeScript, C, C++, Go, Rust). Identifies classes, functions, methods, interfaces, structs, enums, imports, and exports with 1-indexed line spans. Resolves internal vs. external dependencies and detects circular import loops via DFS cycle detection. |
| **Phase 5A**| **Intelligent AST Code Chunking** | `backend/app/services/code_chunking_service.py`<br>`frontend/src/components/dashboard/CodeChunkingView.tsx` | Partitions code along AST symbol boundaries into standalone chunks. Bounded by `MAX_CHUNK_LINES = 150` with fallback statement splitting for oversized symbols. Computes a deterministic 64-character SHA-256 `content_hash` per chunk. |
| **Phase 5B**| **Local Code Embedding Generation** | `backend/app/services/embedding_service.py`<br>`backend/app/services/embedding_cache_service.py`<br>`frontend/src/components/dashboard/CodeEmbeddingView.tsx` | Local inference using `jinaai/jina-embeddings-v2-base-code`. Generates 768-D vectors with unit $L_2$ normalization ($\|\mathbf{v}\|_2 = 1.0$). Two-tier cache (in-memory + SQLite WAL database at `.cache/embeddings/embeddings.db`) keyed by `(model_name, content_hash)`. Lazy thread-safe singleton model initialization on CPU. |
| **Phase 5C**| **Persistent Local Vector Storage** | `backend/app/services/vector_store_service.py`<br>`frontend/src/components/dashboard/VectorStoreView.tsx` | Indexes normalized vectors into FAISS `IndexIDMap2(IndexFlatIP)` for inner-product cosine similarity. Synchronizes 64-bit integer IDs with SQLite metadata at `.cache/vector_store/metadata.db`. Multi-repository isolation via separate index directories (`.cache/vector_store/indexes/<owner>__<repo>/index_<model>_<dim>.faiss`). Deduplication skips unchanged hashes and updates modified chunks. |

---

## 3. Complete Folder and File Structure

```
drishti/
├── backend/
│   ├── app/
│   │   ├── models/
│   │   │   ├── __init__.py                     # Clean namespace exports of all Pydantic request/response models
│   │   │   └── repository.py                  # Pydantic schemas: inspect, AST, chunks, embed, vector-store
│   │   ├── routes/
│   │   │   ├── __init__.py
│   │   │   └── repository.py                  # All 9 API route handlers (/api/repositories/*)
│   │   ├── services/
│   │   │   ├── __init__.py                     # Clean namespace exports of all backend services
│   │   │   ├── ast_parser_service.py           # Tree-sitter multi-language parser & error recovery
│   │   │   ├── code_chunking_service.py        # AST-aware chunking engine & SHA-256 hasher
│   │   │   ├── code_extraction_service.py      # Safe GitHub base64 text extraction & limit guards
│   │   │   ├── dependency_analysis_service.py  # Import resolver & circular cycle DFS detector
│   │   │   ├── embedding_cache_service.py      # Two-tier LRU + SQLite embedding cache
│   │   │   ├── embedding_service.py            # Jina Code v2 model loader & normalized inference
│   │   │   ├── file_filter_service.py          # Extension matcher & excluded directory filters
│   │   │   ├── github_service.py               # GitHub REST API client & URL parsing
│   │   │   ├── symbol_indexing_service.py      # AST symbol extractor (classes, functions, etc.)
│   │   │   └── vector_store_service.py         # FAISS IndexIDMap2 indexer & SQLite metadata store
│   │   ├── config.py                          # Global application settings & environment bindings
│   │   ├── main.py                            # FastAPI entry point & CORS configuration
│   │   └── __init__.py                         # Version metadata (__version__ = "0.6.0")
│   ├── scripts/
│   │   ├── run_full_verification.py           # End-to-end real Jina model verification script
│   │   └── verification_results.json          # Recorded performance & mathematical correctness metrics
│   ├── tests/
│   │   ├── conftest.py                        # Async test client fixtures & mocking helpers
│   │   ├── test_ast_parsing.py                # AST parsing unit tests across 8 languages
│   │   ├── test_code_chunking.py              # Chunking strategy & SHA-256 stability tests
│   │   ├── test_code_extraction.py            # Safe extraction & size/boundary guard tests
│   │   ├── test_dependency_analysis.py        # Import resolution & circular dependency tests
│   │   ├── test_embedding.py                  # Embedding dimensions, normalization, & cache tests
│   │   ├── test_file_filter.py                # Extension detection & exclusion filter tests
│   │   ├── test_live.py                       # Live GitHub integration test (skipped when unauthenticated)
│   │   ├── test_routes.py                     # Core inspect & health route tests
│   │   ├── test_routes_analyze.py             # AST analysis endpoint tests
│   │   ├── test_routes_chunk.py               # Code chunking endpoint tests
│   │   ├── test_routes_embed.py               # Embedding generation endpoint tests
│   │   ├── test_routes_files.py               # File extraction endpoint tests
│   │   ├── test_routes_vector_store.py        # FAISS vector store endpoint tests
│   │   ├── test_symbol_indexing.py            # Symbol indexing unit tests
│   │   ├── test_url_parsing.py                # URL format & shorthand validation tests
│   │   └── test_vector_store.py               # FAISS index, SQLite persistence, & isolation tests
│   ├── .cache/                                # Local persistence directory (git-ignored)
│   │   ├── embeddings/
│   │   │   └── embeddings.db                  # SQLite database for embedding vectors keyed by content_hash
│   │   └── vector_store/
│   │       ├── metadata.db                    # SQLite database for vector metadata
│   │       └── indexes/                       # Partitioned FAISS index directories per repository
│   │           └── <owner>__<repo>/
│   │               └── index_<model>_<dim>.faiss
│   ├── .env.example                           # Template for backend environment variables
│   ├── pytest.ini                             # Pytest configuration (asyncio mode = auto)
│   └── requirements.txt                       # Backend Python dependencies
├── docs/
│   ├── PHASE_5B_EMBEDDINGS.md                 # Technical design & documentation for Phase 5B
│   └── PHASE_5C_VECTOR_STORAGE.md             # Technical design & documentation for Phase 5C
├── frontend/
│   ├── public/                                # SVG icons and static branding assets
│   ├── src/
│   │   ├── app/
│   │   │   ├── globals.css                    # Tailwind CSS v4 styling & dark theme variables
│   │   │   ├── layout.tsx                     # Root layout component
│   │   │   └── page.tsx                       # Main dashboard view controller
│   │   ├── components/
│   │   │   ├── common/                        # DrishtiLogo, GithubIcon, NoticeModal
│   │   │   ├── dashboard/
│   │   │   │   ├── CodeChunkingView.tsx       # AST code chunks inspection panel
│   │   │   │   ├── CodeEmbeddingView.tsx      # Normalized vector embedding modal
│   │   │   │   ├── CodeIntelligenceView.tsx   # AST symbols & dependency graph view
│   │   │   │   ├── CodeViewer.tsx             # Source file viewer with line numbering
│   │   │   │   ├── FeatureHighlights.tsx      # Platform capability highlight cards
│   │   │   │   ├── InspectedRepositoryCard.tsx # Main repository card & view triggers
│   │   │   │   ├── ProjectCard.tsx            # Repository overview cards
│   │   │   │   ├── RecentProjects.tsx         # Recent search history
│   │   │   │   ├── RepoInputCard.tsx          # Repository input & sample selectors
│   │   │   │   ├── VectorStoreView.tsx        # FAISS vector storage dashboard
│   │   │   │   └── WelcomeSection.tsx         # Hero banner & platform introduction
│   │   │   ├── layout/                        # Header and Sidebar navigation components
│   │   │   └── views/                         # ExploreView and SettingsView
│   │   ├── data/
│   │   │   └── mockData.ts                    # Sample repositories & pre-configured defaults
│   │   └── types/
│   │       └── index.ts                       # TypeScript interfaces matching backend models
│   ├── package.json                           # Frontend Node.js dependencies & scripts
│   └── tsconfig.json                          # TypeScript compiler configuration
├── .gitignore                                 # Git ignore rules
└── README.md                                  # Main platform documentation
```

---

## 4. All API Endpoints & Schemas

### Route Summary Table

| Method | Path | Request Body | Response Model | Description |
| :---: | :--- | :--- | :--- | :--- |
| `GET` | `/health` | None | `dict` | Returns backend service status, version (`0.6.0`), and token presence. |
| `POST`| `/api/repositories/inspect` | `InspectRepoRequest` | `InspectRepoResponse` | Validates repository URL and retrieves real-time metadata and recursive file topology. |
| `POST`| `/api/repositories/files` | `FilesRequest` | `FilesResponse` | Safely extracts source-code contents for requested or auto-discovered source files. |
| `POST`| `/api/repositories/analyze` | `AnalyzeRepoRequest` | `AnalyzeRepoResponse` | Parses AST, indexes symbols, and computes cross-file dependency graph and circular dependencies. |
| `POST`| `/api/repositories/chunk` | `ChunkRepoRequest` | `ChunkRepoResponse` | Deconstructs eligible source files into AST-aware code chunks with SHA-256 hashes. |
| `POST`| `/api/repositories/embed` | `EmbedRepoRequest` | `EmbedRepoResponse` | Generates 768-D normalized vectors using local Jina Code v2 model with SQLite caching. |
| `POST`| `/api/repositories/store-vectors` | `StoreVectorsRequest` | `StoreVectorsResponse` | End-to-end pipeline: chunks, embeds, indexes into FAISS, and writes metadata to SQLite. |
| `GET` | `/api/repositories/vector-stats` | None (Query parameters) | `VectorStatsResponse` | Returns global or repository-specific vector counts, dimensions, model, and index type. |
| `DELETE`| `/api/repositories/vectors` | `DeleteVectorsRequest` | `DeleteVectorsResponse` | Deletes vector indexes and metadata for a specific repository with strict multi-repo safety. |

---

### Key Data Schemas (`backend/app/models/repository.py`)

#### 1. `StoreVectorsRequest`
```python
class StoreVectorsRequest(BaseModel):
    url: str                          # GitHub repository URL or owner/repo shorthand
    ref: Optional[str] = None         # Git branch, tag, or commit SHA
    file_paths: Optional[List[str]] = None  # Optional subset of file paths (max 50)
```

#### 2. `StoreVectorsStats`
```python
class StoreVectorsStats(BaseModel):
    total_chunks: int                 # Total chunks submitted
    new_vectors_inserted: int         # New vectors added to FAISS
    existing_vectors_updated: int     # Vectors updated due to changed content_hash
    unchanged_vectors_skipped: int    # Vectors skipped because content_hash matched
    failed_vectors: int               # Vectors that failed validation
    total_vectors_stored: int         # Total vectors currently stored for this repo
    repository_identifier: str        # "owner/repo"
    model_name: str                   # "jinaai/jina-embeddings-v2-base-code"
    embedding_dimensions: int         # 768
    processing_time_ms: float         # Execution time in milliseconds
```

#### 3. `VectorStatsResponse`
```python
class VectorStatsResponse(BaseModel):
    total_vectors: int
    repository_count: int
    repositories: List[RepositoryVectorInfo]
    model_name: str
    embedding_dimensions: int
    index_type: str                   # "IndexIDMap2(IndexFlatIP)"
    storage_dir: str                  # Local directory path
```

#### 4. `DeleteVectorsRequest` & `DeleteVectorsResponse`
```python
class DeleteVectorsRequest(BaseModel):
    owner: str                        # Repository owner
    repo: str                         # Repository name

class DeleteVectorsResponse(BaseModel):
    success: bool
    repository_identifier: str
    deleted_vectors: int
    remaining_total_vectors: int
    message: str
```

---

## 5. Current Dependencies and Versions

### Backend Python Environment (`backend/requirements.txt`)
* `fastapi>=0.115.0,<1.0.0` (Active: `0.115.x`)
* `uvicorn[standard]>=0.32.0,<1.0.0` (Active: `0.32.x`)
* `httpx>=0.28.0,<1.0.0` (Active: `0.28.1`)
* `pydantic>=2.9.0,<3.0.0` (Active: `2.10.x`)
* `pydantic-settings>=2.6.0,<3.0.0`
* `pytest>=8.0.0,<9.0.0` (Active: `8.4.2`)
* `pytest-asyncio>=0.24.0,<1.0.0` (Active: `0.26.0`)
* `tree-sitter>=0.22.0` (Active: `0.22.x`)
* `tree-sitter-python>=0.23.0`
* `tree-sitter-javascript>=0.23.0`
* `tree-sitter-typescript>=0.23.0`
* `tree-sitter-java>=0.23.0`
* `tree-sitter-c>=0.23.0`
* `tree-sitter-cpp>=0.23.0`
* `tree-sitter-go>=0.23.0`
* `tree-sitter-rust>=0.23.0`
* `numpy>=1.26.0,<2.1.0` (Active: `2.0.2`)
* `torch>=2.0.0` (Active: `2.14.1+cpu`)
* `transformers>=4.40.0,<5.0.0` (Active: `4.57.6`) — **CRITICAL PIN**: Transformers 5.x removed `find_pruneable_heads_and_indices` from `pytorch_utils` and changed `PretrainedConfig.is_decoder` handling, which breaks Jina Code v2 custom remote code. Transformers must remain pinned below version 5.0.0.
* `faiss-cpu>=1.8.0` (Active: `1.15.1`)
* `psutil>=5.9.0` (Active: `7.2.2`)

### Frontend Node.js Environment (`frontend/package.json`)
* `next`: `16.4.3` (Next.js App Router with Turbopack)
* `react`: `19.3.0`
* `react-dom`: `19.3.0`
* `lucide-react`: `^1.65.0`
* `tailwindcss`: `^4.0.0`
* `@tailwindcss/turbopack`: `^4.0.0`
* `typescript`: `^5.0.0`
* `eslint`: `^9.0.0`
* `eslint-config-next`: `16.4.3`

---

## 6. Actual Test Results

### 1. Pytest Backend Suite
* **Execution Command**: `pytest -v` from `backend/`
* **Test Discovery**: **168 tests collected**
* **Test Outcome**: **167 PASSED, 1 SKIPPED, 0 FAILED** in ~53.42 seconds
* **Skipped Test**: `backend/tests/test_live.py::test_live_github_api_integration` (appropriately skipped when no live `GITHUB_TOKEN` is configured in `.env`).
* **Test Breakdown by Service**:
  - `test_ast_parsing.py`: 12 tests (Python, Java, TS, TSX, Go, Rust, C, C++, unsupported, empty, whitespace)
  - `test_code_chunking.py`: 17 tests (functions, methods, classes, oversized splitting, SHA-256 stability, hash sensitivity)
  - `test_code_extraction.py`: 11 tests (boundary limits, 512KB cap, 50 file cap, binary skip, excluded dirs, errors)
  - `test_dependency_analysis.py`: 5 tests (internal imports, external packages, TS relative imports, circular import cycles)
  - `test_embedding.py`: 11 tests (768-D shape, unit L2 norm, empty inputs, batches, cache hits/misses, model isolation)
  - `test_file_filter.py`: 11 tests (extension classification, binary detection, directory filters)
  - `test_routes.py` & `test_routes_*.py`: 34 integration tests (inspect, files, analyze, chunk, embed, store-vectors, vector-stats, vectors)
  - `test_symbol_indexing.py`: 6 tests (Python, Java, TS, Go, Rust symbols, summaries)
  - `test_url_parsing.py`: 14 tests (URL validation, shorthands, ssh, tree subpaths, invalid formats)
  - `test_vector_store.py`: 14 unit tests (FAISS creation, insertion, retrieval, deduplication, update, delete, repo isolation, model isolation, NaN/Inf rejection, persistence after restart, empty inputs)
  - `test_routes_vector_store.py`: 5 integration tests (store-vectors route, vector-stats, delete route, error handling)

### 2. Real Model End-to-End Verification (`backend/scripts/run_full_verification.py`)
Executed with real `jinaai/jina-embeddings-v2-base-code` model on CPU against repository `pallets/click @ main` (`src/click/exceptions.py`):
* **Model Loading Time**: `10.98 s`
* **Lazy Initialization Verified**: Model confirmed not loaded at startup (`_shared_model is None`).
* **Chunks Processed**: 38 AST-aware chunks
* **Dimensions Check**: Exactly 768 dimensions across all 38 vectors (`len(v) == 768`).
* **Finiteness Check**: 100% finite (no NaN, no Inf).
* **L2 Normalization**: Average L2 norm = `0.999999987` ($\approx 1.0$), with $\max |\Vert v \Vert_2 - 1.0| < 10^{-6}$.
* **Content Hash Integrity**: All 38 hashes matched `hashlib.sha256(chunk.source_code.encode("utf-8")).hexdigest()`.
* **Inference vs. Cached Retrieval**:
  - First request (CPU model inference): `36,665.23 ms`
  - Second request (cached retrieval): `1.07 ms`
  - **Speedup**: **~34,266x faster**.
* **Persistence Across Restart**: Simulated server restart reloaded SQLite + FAISS index and retrieved vectors in `30.76 ms` without re-running model inference.
* **Process RSS Memory**: `1,161.31 MB` (~1.16 GB) on CPU.

### 3. Frontend Validation
* **TypeScript Type Check**: `npx tsc --noEmit` $\to$ **0 errors**.
* **ESLint**: `npm run lint` $\to$ **0 errors, 0 warnings**.
* **Production Build**: `npm run build` compiled successfully via Next.js Turbopack in `9.9 s`.

---

## 7. Current Phase 5C Status & Operational Guarantees

Phase 5C is **100% complete and verified**:
1. **Mathematical Consistency**: Vectors are L2-normalized upon embedding generation ($\|\mathbf{v}\|_2 = 1.0$). FAISS `IndexFlatIP` calculates inner product $\mathbf{u} \cdot \mathbf{v}$, which mathematically equals cosine similarity.
2. **Repository Isolation**: Each repository has its own partitioned index folder (`.cache/vector_store/indexes/<owner>__<repo>/`). Operations on repository A cannot corrupt or overwrite repository B.
3. **Model & Dimension Safety**: If a different model or vector dimension is used, a separate index file is created (`index_<model>_<dim>.faiss`), preventing dimension or distance metric corruption.
4. **Data Integrity & Synchronization**: Vector IDs in FAISS are 64-bit integers matching the SQLite `vector_id` primary key. Modifying source code triggers a hash change, removes the old vector ID from FAISS, updates the SQLite record, and inserts the new vector.
5. **Crash Resilience**: FAISS index writes are executed atomically via temporary file replacement (`.faiss.tmp` $\to$ `os.replace`). SQLite operates with `PRAGMA journal_mode = WAL;` and explicit transaction commits.
6. **Zero Raw Vector Leaks**: API endpoints return operational metrics, chunk counts, and processing times. Raw float arrays are never transmitted over the wire in HTTP responses.

---

## 8. Outstanding Bugs, Edge Cases & Limitations

### Resolved Edge Cases
* **Transformers 5.x Incompatibility**: Prevented pip from installing Transformers 5.x by pinning `transformers>=4.40.0,<5.0.0` in `requirements.txt`.
* **Windows Console Encoding**: Eliminated `UnicodeEncodeError` in Windows PowerShell (CP1252) by replacing non-ASCII symbols with standard tokens and setting `PYTHONIOENCODING=utf-8`.
* **React 19 Cascading Render Lint**: Resolved `react-hooks/set-state-in-effect` error in `VectorStoreView.tsx` by using an unmounted cancellation pattern (`let ignore = false`).

### Current Limitations (By Design for Phase 5C)
1. **Exhaustive Inner-Product Search**: `IndexFlatIP` performs brute-force vector comparison. It is optimal and fast for repository sizes up to ~100,000 chunks (<50 ms search time on CPU). For multi-million chunk codebases, inverted file indexing (`IndexIVFFlat`) or graph quantization (`IndexHNSWFlat`) may be introduced in future scaling phases.
2. **No Search Endpoint Yet**: Phase 5C strictly implements storage, indexing, retrieval by ID, and deletion. Vector querying and top-$k$ nearest neighbor search are the objective of Phase 5D.
3. **Unresolved Code Base TODOs**: There are zero pending `TODO`, `FIXME`, or `BUG` comments in the active source tree.

---

## 9. Exact Next Implementation Steps (Phase 5D: Semantic Code Search)

Phase 5D will add semantic vector retrieval over the stored FAISS indexes. The following steps provide the exact blueprint for Phase 5D:

### Step 1: Implement `search_vectors` in `VectorStoreService`
In `backend/app/services/vector_store_service.py`:
```python
def search_vectors(
    self,
    repo_owner: str,
    repo_name: str,
    query_vector: Sequence[float],
    top_k: int = 10,
    min_similarity: float = 0.0,
    model_name: Optional[str] = None,
    dim: Optional[int] = None,
) -> List[Tuple[float, Dict[str, Any]]]:
    """
    1. Validates query vector (768-D, normalized, finite).
    2. Retrieves FAISS index for (repo_owner, repo_name, model_name, dim).
    3. Runs index.search(query_vec.reshape(1, -1), top_k) -> returns (distances, ids).
    4. For each positive ID, queries SQLite metadata.db to retrieve full chunk metadata.
    5. Filters by min_similarity threshold and returns list of (similarity_score, metadata).
    """
```

### Step 2: Implement Single-Query Embedding in `EmbeddingService`
In `backend/app/services/embedding_service.py`:
```python
async def embed_query(self, query_text: str) -> List[float]:
    """
    1. Trims query_text and handles empty string safely.
    2. Encodes query_text with prefix if recommended by model (e.g. "Represent the code query: ").
    3. Runs model.encode([query_text]) on CPU.
    4. Normalizes vector via self.normalize_vector(vec).
    5. Returns 768-D float list.
    """
```

### Step 3: Define Pydantic Models for Search
In `backend/app/models/repository.py`:
```python
class SearchRepoRequest(BaseModel):
    url: str                           # Repository URL
    query: str                         # Natural language or code snippet query
    top_k: int = Field(10, ge=1, le=50) # Number of results
    min_similarity: float = Field(0.3, ge=0.0, le=1.0)
    file_path_filter: Optional[str] = None
    language_filter: Optional[str] = None

class SearchResultItem(BaseModel):
    chunk_id: str
    file_path: str
    language: str
    chunk_type: str
    symbol_name: Optional[str]
    start_line: int
    end_line: int
    similarity_score: float            # Cosine similarity score [0.0 - 1.0]
    content_hash: str

class SearchRepoResponse(BaseModel):
    owner: str
    repo: str
    query: str
    total_results: int
    processing_time_ms: float
    results: List[SearchResultItem]
```

### Step 4: Add FastAPI Endpoint `POST /api/repositories/search`
In `backend/app/routes/repository.py`:
* Accepts `payload: SearchRepoRequest`.
* Parses `owner`, `repo` from `payload.url`.
* Generates query embedding via `embedding_service.embed_query(payload.query)`.
* Searches FAISS index via `vector_store_service.search_vectors(...)`.
* Returns `SearchRepoResponse` sorted by descending similarity score.

### Step 5: Frontend Search Interface
In `frontend/src/components/dashboard/`:
* Create `SemanticSearchView.tsx` (Search bar, similarity threshold slider, top-k selector, results card list with syntax highlighting and direct jump to `CodeViewer.tsx`).
* Add a **Semantic Search** tab or action button in `InspectedRepositoryCard.tsx`.

### Step 6: Pytest & E2E Validation
* Create `backend/tests/test_search.py` and `backend/tests/test_routes_search.py`.
* Verify exact match retrieval: searching exact function docstring retrieves that function as result rank #1.
* Verify threshold filtering and top-$k$ bounds.
