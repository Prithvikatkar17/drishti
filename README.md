# DRISHTI (दृष्टि) — See Beyond the Code (`v1.0.0`)

> An AI-powered GitHub repository exploration, architectural intelligence, and code understanding platform.

---

## 1. Overview

Understanding large, complex, or unfamiliar codebases is one of the most persistent bottlenecks in modern software engineering. Developers frequently encounter repositories with hundreds of nested files, undocumented dependency structures, implicit architectural patterns, and circular imports. Traditional code browsing on GitHub is largely text-oriented, offering limited insight into syntax topologies, symbol hierarchies, or cross-file relationships without cloning the code and configuring a heavy local IDE.

**DRISHTI (दृष्टि)** — Sanskrit for *vision*, *insight*, or *inner sight* — addresses this challenge by transforming passive repository browsing into an active code intelligence experience:

* **Zero-Execution Architecture**: Safely extracts and analyzes remote repository source code without compiling, executing, or installing dependencies.
* **Grammar-Aware Intelligence**: Employs Tree-sitter concrete syntax trees (CST/AST) across 8 major programming languages to discover symbols, functions, classes, and import relationships.
* **Local Neural Understanding**: Chunks source code along AST boundaries, produces 768-dimensional normalized embeddings via a local Jina Code model, and stores dense vector representations in an isolated local FAISS index.
* **Deterministic Privacy**: Runs embedding inference and vector indexing entirely locally on CPU, with persistent SQLite metadata storage and zero data leakage to external commercial LLM APIs.

---

## 2. Key Features

### Implemented Features (Phases 1–8B)

* **GitHub Repository Inspection (Phase 2)**
  * Resolves public GitHub repository URLs and shorthands (`owner/repo`).
  * Fetches real-time repository metadata (stars, forks, open issues, license, default branch, topics).
  * Recursively discovers file topologies using the GitHub Git Trees API without downloading full archive archives.

* **Safe Source Code Extraction (Phase 3)**
  * Non-evaluative base64 decoding via the GitHub Contents API.
  * Strict security boundaries: 512 KB per-file ceiling, 50-file extraction limit per request, binary/minified file filtering, and directory exclusion (`node_modules`, `.git`, `dist`, `.next`, etc.).
  * Path traversal protection rejecting relative parent segments (`..`) or leading slashes.

* **Tree-sitter AST Parsing & Code Intelligence (Phase 4)**
  * High-speed non-destructive syntax parsing for **8 languages**: Python, Java, JavaScript, TypeScript, C, C++, Go, and Rust.
  * Resilient syntax error recovery: malformed or incomplete files are flagged without crashing the service.
  * **Symbol Indexing**: Identifies classes, functions, methods, interfaces, structs, enums, imports, and exported symbols with 1-indexed line spans and parent-child hierarchies.
  * **Dependency Analysis**: Resolves internal file-to-file imports vs. external packages and detects circular import loops using cycle-safe Depth-First Search (DFS).

* **Intelligent AST-Aware Code Chunking (Phase 5A)**
  * Deconstructs source files into self-contained logical units (functions, methods, class definitions, structs, interfaces, imports) preserving semantic context.
  * Enforces maximum line bounds (default 150 lines) with sub-chunk fallback splitting for oversized symbols.
  * Computes deterministic 64-character SHA-256 `content_hash` for every chunk, guaranteeing cache stability and change detection.

* **Local Code Embedding Generation (Phase 5B)**
  * Local embedding engine using `jinaai/jina-embeddings-v2-base-code` from Hugging Face.
  * Generates 768-dimensional dense vectors supporting input sequences up to 8,192 tokens.
  * Exact unit $L_2$ normalization ($\|\mathbf{v}\|_2 = 1.0$) for cosine similarity compatibility.
  * Two-tier caching system (in-memory LRU + persistent SQLite WAL database) keyed by `(model_name, content_hash)`.
  * Lazy thread-safe singleton loading: the model is allocated on CPU only when first requested.

* **Persistent Local Vector Storage (Phase 5C)**
  * High-performance vector indexing using **FAISS** (`faiss-cpu`) with `IndexIDMap2(IndexFlatIP)`.
  * Cosine similarity via inner product: computes exact nearest neighbors without redundant vector re-normalization.
  * Multi-repository isolation: partitioned index directories and model-specific namespaces (`owner__repo/index_model_dim.faiss`).
  * Strict 1:1 synchronization between FAISS 64-bit integer IDs and SQLite metadata records.
  * Smart deduplication: skips unchanged chunks, updates modified vectors, and inserts new chunks automatically.

* **Semantic Code Search (Phase 5D)**
  * Natural language and code similarity search over per-repository FAISS indexes via `POST /api/repositories/search`.
  * Over-fetching filters for `language_filter`, `file_path_filter`, `min_similarity`, and `top_k`, returning matched code snippets with line ranges.

* **Repository Q&A — Grounded RAG (Phase 6 & Phase 8B)**
  * Grounded architectural Q&A via `POST /api/repositories/ask` and live SSE token streaming via `POST /api/repositories/ask/stream` (`metadata` → `token` → `done`/`error`) backed by Gemini (`LLMService`) with automatic failover (`GEMINI_FALLBACK_MODEL = "gemini-2.5-flash-lite"` on `429`/`503`/`504`).
  * `AskRepoView.tsx` streams responses via native `fetch` + `ReadableStream` + `AbortSignal`, rendering clickable line-range citations, progressive cursor output, and a **Stop** abort control.

* **AI Code Explanations (Phase 7 & Phase 8B)**
  * File-level and AST-symbol explanations (`brief`, `detailed`, `beginner`) via `POST /api/repositories/explain` and live SSE token streaming via `POST /api/repositories/explain/stream` in `CodeExplanationModal.tsx` with progressive cursor rendering and abort-on-close cleanup.

* **Dual-Mode AI & Deterministic Architecture Engine (Phase 8A)**
  * `POST /api/repositories/architecture` supports three diagram modes:
    * **`system` (AI)**: 4-signal synthesis (repository metadata, directory topology, `README.md` + manifest snippets, and AST symbols/dependency edges) via `LLMService`.
    * **`dependency` (Instant / Offline)**: Deterministic AST Mermaid compiler in `ArchitectureService` with folder `subgraph` grouping, DFS circular dependency detection, and `node_file_map` click-to-open SVG node navigation.
    * **`sequence` (AI)**: Execution sequence diagram synthesis across real entrypoints and classes.
  * Persistent SQLite caching (`repository_analyses` and `repository_architectures` in `metadata.db`), Zoom In/Out/Reset controls, and client-side **SVG**, **2x PNG**, and **`{repo}-ARCHITECTURE.md`** exports in `ArchitectureView.tsx`.

* **Developer Dashboard & Visual Explorer (Phases 1–8B)**
  * Built with Next.js 16.5.0 (App Router), React 19, TypeScript, and Tailwind CSS v4.
  * Monochrome Linear/Cursor-inspired IDE workspace with Light Mode default + Light/Dark toggle, global `⌘K` Command Palette (`CommandPaletteModal`), integrated split-pane code viewer with line-range auto-scroll, interactive symbol tables, circular dependency alerts, semantic search, live-streamed Q&A & code explanations, and dual-mode architecture diagrams.

---

### Planned Features (Future Phases)

* **Local Open-Weight LLM Support**: Optional local inference adapters (e.g., Ollama / vLLM) alongside the Gemini REST RAG engine.

---

## 3. How DRISHTI Works

DRISHTI processes GitHub repositories through a sequential, modular pipeline:

```
GitHub Repository URL
         │
         ▼
[ 1. Repository Inspection ]
  • Parses owner & repo
  • Fetches metadata & recursive Git tree via GitHub REST API
  • Discards ignored directories (node_modules, .git, etc.)
         │
         ▼
[ 2. Safe Source Extraction ]
  • Enforces file size (≤ 512 KB) & quantity caps (≤ 50 files)
  • Base64 text decode (Zero code execution)
         │
         ▼
[ 3. AST Parsing & Symbol Indexing ]
  • Tree-sitter parses grammar into Concrete Syntax Trees (CST)
  • Indexes classes, functions, methods, structs, interfaces, imports
  • Resolves cross-file dependencies & flags circular import cycles
         │
         ▼
[ 4. AST-Aware Code Chunking ]
  • Splits source code along structural symbol boundaries
  • Generates deterministic SHA-256 content hashes
  • Capped at 150 lines per chunk
         │
         ▼
[ 5. Local Embedding Generation ]
  • Checks SQLite embedding cache using (model_name, content_hash)
  • Runs CPU-batched inference via Jina Code v2 Base (768-D)
  • Normalizes vectors to unit L2 norm (||v|| = 1.0)
         │
         ▼
[ 6. FAISS Persistent Vector Storage ]
  • Validates dimensions and finite values (no NaN / Inf)
  • Synchronizes 64-bit vector IDs with SQLite metadata
  • Writes atomic index files per repository
         │
         ▼
[ 7. Semantic Code Search (Phase 5D) ]
  • Embeds natural language or code queries with Jina Code v2
  • Over-fetching FAISS inner-product similarity search
  • Hydrates and filters results by language, path, & min similarity
  • Interactive developer UI with score bars and file viewer linking
```

---

## 4. System Architecture

```mermaid
flowchart TD
    subgraph Client["Frontend Client (Next.js 16.5 / React 19)"]
        UI["Monochrome IDE Workspace & ⌘K Palette"]
        IntelView["AST & Dependency View"]
        ArchView["ArchitectureView (Mermaid SVG/PNG/MD)"]
        ChunkView["Chunk Inspector"]
        EmbView["Embedding Inspector"]
        VectorView["FAISS Vector Store View"]
        SearchView["SemanticSearchView"]
        AskView["AskRepoView (SSE Stream)"]
        ExplainModal["CodeExplanationModal (SSE Stream)"]
    end

    subgraph Backend["Backend Engine (FastAPI / Python 3.10+)"]
        API["FastAPI REST & SSE Endpoints (/api/repositories/*)"]
        GHService["GitHubService (REST API v2022-11-28)"]
        FilterService["FileFilterService"]
        ExtractService["CodeExtractionService"]
        ASTService["ASTParserService (Tree-sitter)"]
        SymbolService["SymbolIndexingService"]
        DepService["DependencyAnalysisService"]
        ArchService["ArchitectureService (Deterministic AST Mermaid)"]
        ChunkService["CodeChunkingService"]
        EmbService["EmbeddingService (Jina v2 Base Code)"]
        EmbCache["EmbeddingCacheService"]
        VecStore["VectorStoreService (FAISS CPU & SQLite Cache)"]
        LLMService["LLMService (Gemini REST + SSE + Failover)"]
    end

    subgraph Storage["Persistent Local Storage (.cache/)"]
        EmbDB[("SQLite Embedding Cache\n.cache/embeddings/embeddings.db")]
        MetaDB[("SQLite Vector Metadata\n.cache/vector_store/metadata.db")]
        FaissIdx[("FAISS Index Files\n.cache/vector_store/indexes/*/*.faiss")]
    end

    subgraph External["External Services"]
        GitHub["GitHub REST API (Trees & Contents)"]
        HuggingFace["Hugging Face Hub (Model Weights)"]
        Gemini["Google Gemini API"]
    end

    UI -->|HTTP & SSE Requests| API
    IntelView --> UI
    ArchView --> UI
    ChunkView --> UI
    EmbView --> UI
    VectorView --> UI
    SearchView --> UI
    AskView --> UI
    ExplainModal --> UI

    API --> GHService
    GHService -->|HTTPS| GitHub
    API --> ExtractService
    ExtractService --> FilterService
    ExtractService -->|Get File Contents| GHService

    API --> ASTService
    ASTService --> SymbolService
    SymbolService --> DepService
    API --> ArchService
    ArchService --> DepService

    API --> ChunkService
    ChunkService --> ASTService
    ChunkService --> SymbolService

    API --> EmbService
    EmbService --> EmbCache
    EmbCache <--> EmbDB
    EmbService -.->|First-time download| HuggingFace

    API --> VecStore
    VecStore <--> MetaDB
    VecStore <--> FaissIdx
    VecStore --> EmbService

    API --> LLMService
    LLMService -->|HTTPS / SSE| Gemini
    LLMService --> VecStore
```

---

## 5. Technology Stack

### Frontend
| Component | Technology | Description |
| :--- | :--- | :--- |
| **Framework** | Next.js 16.5.0 | App Router, Turbopack, Server Components |
| **UI Library** | React 19.3.0 | Modern declarative client components |
| **Styling** | Tailwind CSS v4 | High-performance atomic utility styling |
| **Diagrams** | Mermaid.js (`^12.4.1`) | Interactive SVG flowcharts, dependency graphs, & PNG/SVG export |
| **Icons** | Lucide React | Developer-focused iconography |
| **Language** | TypeScript 5 | Strict static typing and interface contracts |

### Backend
| Component | Technology | Description |
| :--- | :--- | :--- |
| **Framework** | FastAPI (0.115+) | High-performance asynchronous Python web API |
| **Web Server** | Uvicorn (0.32+) | ASGI web server implementation |
| **HTTP Client** | HTTPX (0.28+) | Async HTTP requests to the GitHub REST API |
| **Data Validation** | Pydantic v2 & Pydantic Settings | Strict schema enforcement and configuration management |
| **Language** | Python 3.10+ | Clean, modular asynchronous service layer |

### Code Analysis & AST Parsing
| Component | Technology | Description |
| :--- | :--- | :--- |
| **Parser Core** | Tree-sitter (0.22+) | Incremental Concrete Syntax Tree generation |
| **Grammar Bindings** | Official Tree-sitter Grammars | Python, Java, JavaScript, TypeScript, C, C++, Go, Rust |

### AI, Embeddings & Vector Storage
| Component | Technology | Description |
| :--- | :--- | :--- |
| **Embedding Model** | `jinaai/jina-embeddings-v2-base-code` | 768-D code-specialized transformer model |
| **Model Runtime** | Hugging Face Transformers (`<5.0.0`), PyTorch CPU | Local CPU tensor inference |
| **Vector Index** | FAISS CPU (`faiss-cpu>=1.8.0`) | `IndexIDMap2(IndexFlatIP)` inner-product search |
| **Metadata & Cache** | SQLite3 (WAL Mode) | Persistent metadata and embedding vector caching |

---

## 6. Project Directory Structure

```
drishti/
├── backend/
│   ├── app/
│   │   ├── models/
│   │   │   ├── __init__.py
│   │   │   └── repository.py              # Pydantic schemas for inspect, AST, chunks, embed, vector-store
│   │   ├── routes/
│   │   │   ├── __init__.py
│   │   │   └── repository.py              # FastAPI endpoints for all exploration & analysis pipelines
│   │   ├── services/
│   │   │   ├── __init__.py
│   │   │   ├── ast_parser_service.py       # Tree-sitter multi-language parser & error recovery
│   │   │   ├── architecture_service.py     # Deterministic AST-to-Mermaid compiler & cycle detector
│   │   │   ├── code_chunking_service.py    # AST-aware chunking engine & SHA-256 hasher
│   │   │   ├── code_extraction_service.py  # Safe GitHub base64 text extraction & limit guards
│   │   │   ├── dependency_analysis_service.py # Import resolver & circular cycle DFS detector
│   │   │   ├── embedding_cache_service.py  # Two-tier LRU + SQLite embedding cache
│   │   │   ├── embedding_service.py        # Jina Code v2 model loader & normalized inference
│   │   │   ├── file_filter_service.py      # Extension matcher & excluded directory filters
│   │   │   ├── github_service.py           # GitHub REST API client & URL parsing
│   │   │   ├── llm_service.py              # Gemini REST + SSE streaming client with model failover
│   │   │   ├── symbol_indexing_service.py  # AST symbol extractor (classes, functions, etc.)
│   │   │   └── vector_store_service.py     # FAISS IndexIDMap2 indexer & SQLite metadata/arch cache
│   │   ├── config.py                      # Global application settings & environment bindings
│   │   ├── main.py                        # FastAPI entry point & CORS configuration
│   │   └── __init__.py
│   ├── scripts/
│   │   ├── run_full_verification.py       # Real end-to-end verification script for Phase 5B
│   │   └── verification_results.json      # Machine-readable Phase 5B verification metrics
│   ├── tests/
│   │   ├── conftest.py                    # Pytest test client fixtures & mocking utilities
│   │   ├── test_ast_parsing.py            # AST parsing unit tests across 8 languages
│   │   ├── test_code_chunking.py          # Chunking strategy & SHA-256 stability tests
│   │   ├── test_code_extraction.py        # Safe extraction & size/boundary guard tests
│   │   ├── test_dependency_analysis.py    # Import resolution & circular dependency tests
│   │   ├── test_embedding.py              # Embedding dimensions, normalization, & cache tests
│   │   ├── test_file_filter.py            # Extension detection & exclusion filter tests
│   │   ├── test_live.py                   # Live GitHub integration test (skipped when unauthenticated)
│   │   ├── test_routes.py                 # Core inspect & health route tests
│   │   ├── test_routes_analyze.py         # AST analysis endpoint tests
│   │   ├── test_routes_chunk.py           # Code chunking endpoint tests
│   │   ├── test_routes_embed.py           # Embedding generation endpoint tests
│   │   ├── test_routes_files.py           # File extraction endpoint tests
│   │   ├── test_routes_vector_store.py    # FAISS vector store endpoint tests
│   │   ├── test_symbol_indexing.py        # Symbol indexing unit tests
│   │   ├── test_url_parsing.py            # URL format & shorthand validation tests
│   │   └── test_vector_store.py           # FAISS index, SQLite persistence, & isolation tests
│   ├── .cache/                            # Ignored local SQLite databases & FAISS index files
│   ├── .env.example                       # Template for environment configuration
│   ├── pytest.ini                         # Pytest configuration
│   └── requirements.txt                   # Backend Python dependencies
├── docs/
│   ├── PHASE_5B_EMBEDDINGS.md             # Technical design & documentation for Phase 5B
│   └── PHASE_5C_VECTOR_STORAGE.md         # Technical design & documentation for Phase 5C
├── frontend/
│   ├── public/                            # Static SVG assets
│   ├── src/
│   │   ├── app/
│   │   │   ├── globals.css                # Tailwind CSS v4 styling & dark theme variables
│   │   │   ├── layout.tsx                 # Root layout component
│   │   │   └── page.tsx                   # Main dashboard view controller
│   │   ├── components/
│   │   │   ├── common/                    # DrishtiLogo, GithubIcon, CommandPaletteModal
│   │   │   ├── dashboard/
│   │   │   │   ├── ArchitectureView.tsx   # Dual-mode Mermaid viewer, Zoom, SVG/2x PNG/MD export
│   │   │   │   ├── AskRepoView.tsx        # Grounded RAG Q&A with live SSE token streaming
│   │   │   │   ├── CodeChunkingView.tsx   # AST code chunks inspection panel
│   │   │   │   ├── CodeEmbeddingView.tsx  # Normalized vector embedding modal
│   │   │   │   ├── CodeExplanationModal.tsx # File & symbol AI explanations (SSE streamed)
│   │   │   │   ├── CodeIntelligenceView.tsx # AST symbols & dependency graph view
│   │   │   │   ├── FeatureHighlights.tsx  # Platform capability highlight cards
│   │   │   │   ├── InspectedRepositoryCard.tsx # Main repository card & split-pane code viewer
│   │   │   │   ├── ProjectCard.tsx        # Repository overview cards
│   │   │   │   ├── RecentProjects.tsx     # Recent search history
│   │   │   │   ├── RepoInputCard.tsx      # Repository input & sample selectors
│   │   │   │   ├── SemanticSearchView.tsx # Natural language & code similarity search
│   │   │   │   └── VectorStoreView.tsx    # FAISS vector storage dashboard
│   │   │   ├── layout/                    # Header and Sidebar navigation components
│   │   │   └── views/                     # ExploreView and SettingsView
│   │   ├── data/                          # Sample project definitions & mock data
│   │   ├── lib/
│   │   │   └── api.ts                     # Native fetch SSE stream readers & AbortSignal helpers
│   │   └── types/
│   │       └── index.ts                   # TypeScript interfaces matching backend models
│   ├── package.json                       # Frontend Node.js dependencies & scripts
│   └── tsconfig.json                      # TypeScript compiler configuration
├── .gitignore                             # Git ignore rules
└── README.md                              # Main platform documentation
```

---

## 7. Installation and Setup

### Prerequisites

Ensure the following tools are installed on your machine:
* **Operating System**: Windows 10/11 (PowerShell), Linux, or macOS.
* **Python**: Version `3.10` or higher.
* **Node.js**: Version `20.x` or higher (with `npm`).
* **Git**: Installed and available in your system path.

---

### Step 1: Clone the Repository

Open Windows PowerShell:

```powershell
git clone https://github.com/Prithvikatkar17/drishti.git
cd drishti
```

---

### Step 2: Backend Setup (FastAPI)

1. Navigate to the `backend` directory:
   ```powershell
   cd d:\drishti\backend
   ```

2. Create a Python virtual environment:
   ```powershell
   python -m venv .venv
   ```

3. Activate the virtual environment:
   ```powershell
   .venv\Scripts\Activate.ps1
   ```
   *(Note: If PowerShell script execution is restricted, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` first).*

4. Install backend dependencies:
   ```powershell
   pip install -r requirements.txt
   ```

5. Configure environment variables:
   Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
   *Optional*: Open `.env` and set `GITHUB_TOKEN=ghp_your_token_here`. Adding a personal access token raises GitHub API rate limits from 60 to 5,000 requests per hour.

---

### Step 3: Frontend Setup (Next.js)

1. Open a new PowerShell terminal and navigate to `frontend`:
   ```powershell
   cd d:\drishti\frontend
   ```

2. Install Node dependencies:
   ```powershell
   npm install
   ```

---

## 8. Running DRISHTI Locally

DRISHTI runs as two cooperating local processes: the FastAPI backend on port `8000` and the Next.js frontend on port `3000`.

### Terminal 1: Start the Backend (FastAPI)

```powershell
cd d:\drishti\backend
.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

* Backend Health Check: `http://127.0.0.1:8000/health`
* Interactive OpenAPI Documentation: `http://127.0.0.1:8000/docs`
* ReDoc API Reference: `http://127.0.0.1:8000/redoc`

---

### Terminal 2: Start the Frontend (Next.js)

```powershell
cd d:\drishti\frontend
npm run dev
```

* Frontend Web Dashboard: `http://localhost:3000`

---

## 9. API Documentation

All API routes are served under the prefix `/api/repositories` (except `/health`).

### Endpoints Overview

| Method | Endpoint | Purpose | Request Body |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Verify backend health, version (`1.0.0`), & token status | None |
| `POST` | `/api/repositories/inspect` | Fetch repository metadata & recursive file tree | `{"url": "owner/repo"}` |
| `POST` | `/api/repositories/files` | Safely extract raw UTF-8 source-code contents | `{"url": "...", "file_paths": [...]}` |
| `POST` | `/api/repositories/analyze` | Parse AST, index symbols & build dependency graph | `{"url": "...", "ref": "main"}` |
| `POST` | `/api/repositories/chunk` | Generate AST-aware code chunks with SHA-256 hashes | `{"url": "...", "ref": "main"}` |
| `POST` | `/api/repositories/embed` | Generate normalized 768-D vectors via local Jina Code | `{"url": "...", "ref": "main"}` |
| `POST` | `/api/repositories/store-vectors` | Index embeddings into FAISS and store SQLite metadata | `{"url": "...", "ref": "main"}` |
| `POST` | `/api/repositories/search` | Semantic code search across indexed vector store | `{"url": "...", "query": "...", "top_k": 10}` |
| `POST` | `/api/repositories/ask` | Grounded Repository Q&A (RAG) via Gemini REST API | `{"url": "...", "question": "...", "top_k": 6}` |
| `POST` | `/api/repositories/ask/stream` | Live SSE token-streamed Repository Q&A (`text/event-stream`) | `{"url": "...", "question": "...", "top_k": 6}` |
| `POST` | `/api/repositories/explain` | Generate AI explanation for a file or AST symbol | `{"url": "...", "file_path": "...", "detail_level": "detailed"}` |
| `POST` | `/api/repositories/explain/stream` | Live SSE token-streamed AI explanation (`text/event-stream`) | `{"url": "...", "file_path": "...", "detail_level": "detailed"}` |
| `POST` | `/api/repositories/architecture` | Generate `system`, deterministic `dependency`, or `sequence` diagram | `{"url": "...", "diagram_type": "system"}` |
| `GET` | `/api/repositories/vector-stats` | Get index statistics and stored vector counts | Query: `?owner=...&repo=...` |
| `DELETE`| `/api/repositories/vectors` | Delete stored vectors for an isolated repository | `{"owner": "...", "repo": "..."}` |

---

### Detailed Endpoint Specifications

#### 1. Inspect Repository
* **`POST /api/repositories/inspect`**
* **Request**:
  ```json
  {
    "url": "https://github.com/pallets/click"
  }
  ```
* **Response Sample (200 OK)**:
  ```json
  {
    "metadata": {
      "name": "click",
      "full_name": "pallets/click",
      "owner": "pallets",
      "description": "Python composable command line interface toolkit",
      "language": "Python",
      "stars": 16200,
      "forks": 1400,
      "default_branch": "main",
      "html_url": "https://github.com/pallets/click"
    },
    "structure": {
      "items": [
        {"path": "src/click/core.py", "type": "blob", "size": 95420},
        {"path": "src/click/testing.py", "type": "blob", "size": 14200}
      ],
      "total_files": 142,
      "truncated": false
    }
  }
  ```

#### 2. Analyze Code Intelligence (AST, Symbols, Dependencies)
* **`POST /api/repositories/analyze`**
* **Request**:
  ```json
  {
    "url": "https://github.com/pallets/click",
    "file_paths": ["src/click/exceptions.py"]
  }
  ```
* **Response Sample (200 OK)**:
  ```json
  {
    "owner": "pallets",
    "repo": "click",
    "ref": "main",
    "file_symbols": [
      {
        "file_path": "src/click/exceptions.py",
        "language": "python",
        "symbols": [
          {
            "name": "ClickException",
            "symbol_type": "class",
            "file_path": "src/click/exceptions.py",
            "start_line": 35,
            "end_line": 65,
            "parent_symbol": null
          },
          {
            "name": "format_message",
            "symbol_type": "method",
            "file_path": "src/click/exceptions.py",
            "start_line": 51,
            "end_line": 52,
            "parent_symbol": "ClickException"
          }
        ]
      }
    ],
    "dependency_graph": {
      "total_files": 1,
      "total_edges": 0,
      "internal_dependencies": 0,
      "external_dependencies": 0,
      "dependencies": [],
      "circular_dependencies": []
    }
  }
  ```

#### 3. Store Vectors in FAISS
* **`POST /api/repositories/store-vectors`**
* **Request**:
  ```json
  {
    "url": "https://github.com/pallets/click",
    "file_paths": ["src/click/exceptions.py"]
  }
  ```
* **Response Sample (200 OK)**:
  ```json
  {
    "success": true,
    "owner": "pallets",
    "repo": "click",
    "ref": "main",
    "stats": {
      "total_chunks": 38,
      "new_vectors_inserted": 38,
      "existing_vectors_updated": 0,
      "unchanged_vectors_skipped": 0,
      "failed_vectors": 0,
      "total_vectors_stored": 38,
      "repository_identifier": "pallets/click",
      "model_name": "jinaai/jina-embeddings-v2-base-code",
      "embedding_dimensions": 768,
      "processing_time_ms": 32.4
    },
    "message": "Successfully stored vectors for pallets/click: 38 inserted, 0 updated, 0 unchanged."
  }
  ```
  *(Note: Raw vector float arrays are never transmitted in API responses to prevent unnecessary payload overhead).*

#### 4. Vector Storage Statistics
* **`GET /api/repositories/vector-stats`**
* **Response Sample (200 OK)**:
  ```json
  {
    "total_vectors": 38,
    "repository_count": 1,
    "repositories": [
      {
        "repository_identifier": "pallets/click",
        "owner": "pallets",
        "repo": "click",
        "ref": "main",
        "total_vectors": 38,
        "model_name": "jinaai/jina-embeddings-v2-base-code",
        "dimensions": 768,
        "last_updated": "2026-11-03T21:00:00Z"
      }
    ],
    "model_name": "jinaai/jina-embeddings-v2-base-code",
    "embedding_dimensions": 768,
    "index_type": "IndexIDMap2(IndexFlatIP)",
    "storage_dir": "D:\\drishti\\backend\\.cache\\vector_store"
  }
  ```

---

## 10. AI and Code Intelligence Deep Dive

### Concrete Syntax Trees with Tree-sitter
Unlike regex-based matching or naive line scanning, DRISHTI executes precise syntax tree parsing via Tree-sitter. Concrete syntax trees preserve full source code structure without execution. When a source file contains syntax errors, Tree-sitter introduces `ERROR` recovery nodes rather than terminating, enabling DRISHTI to extract valid symbols surrounding the erroneous section.

### AST-Aware Code Chunking
Traditional document chunkers split text by character length or token counts, often cutting function headers in half or disconnecting methods from class contexts. DRISHTI's `CodeChunkingService` respects syntactic symbol boundaries:
* Functions and methods are isolated as individual chunks with parent context.
* Class, interface, and struct declarations are indexed alongside their members.
* Imports and module exports are indexed as standalone context blocks.
* Chunks are bounded by `MAX_CHUNK_LINES = 150`. Symbols larger than 150 lines are split across statement boundaries.

### Deterministic SHA-256 Hashing
Every generated chunk is fingerprinted using a SHA-256 cryptographic digest of its exact UTF-8 source content:
$$\text{content\_hash} = \text{SHA-256}(\text{source\_code})$$
This guarantees:
1. **Cache Reuse**: Identical code produces identical hashes, avoiding redundant neural inference.
2. **Delta Detection**: If code changes by even a single character, the content hash changes, notifying the vector store to update the indexed vector.

### Dense Vector Embeddings (Jina Code v2)
DRISHTI uses `jinaai/jina-embeddings-v2-base-code`, a model trained specifically for code and natural language retrieval:
* **Hidden Dimensions**: 768 float values per vector.
* **Context Capacity**: Up to 8,192 tokens per chunk.
* **Unit Normalization**: All vectors are $L_2$-normalized:
  $$\mathbf{v}_{\text{norm}} = \frac{\mathbf{v}}{\|\mathbf{v}\|_2} \quad \text{such that} \quad \|\mathbf{v}_{\text{norm}}\|_2 = 1.0$$

### Vector Storage via FAISS Inner Product
FAISS indices are configured as `IndexIDMap2(IndexFlatIP)`:
* **Inner Product as Cosine Similarity**: For two unit-length vectors $\mathbf{u}$ and $\mathbf{v}$:
  $$\text{Cosine Similarity}(\mathbf{u}, \mathbf{v}) = \mathbf{u} \cdot \mathbf{v}$$
  This provides exact cosine distance calculations without the overhead of runtime normalization.
* **ID Mapping**: `IndexIDMap2` associates explicit 64-bit integer IDs with stored vectors, allowing direct vector reconstruction (`reconstruct`) and targeted deletion (`remove_ids`).
* **SQLite Metadata Synchronization**: Each FAISS integer ID corresponds directly to the `vector_id` primary key in SQLite (`metadata.db`), guaranteeing that chunk metadata (owner, repo, file path, line numbers, symbols) and vector indices remain synchronized.

---

## 11. Current Development Status

| Phase | Milestone | Status | Details |
| :---: | :--- | :---: | :--- |
| **Phase 1** | Frontend Dashboard Foundation | Completed | Modern Next.js 16 UI with repository inputs, history, and status indicator. |
| **Phase 2** | GitHub Metadata & File Trees | Completed | GitHub REST API integration, Git tree recursion, and repository inspection. |
| **Phase 3** | Safe Source Code Extraction | Completed | Non-evaluative base64 extraction, size caps, and code syntax viewer. |
| **Phase 4** | AST Parsing & Code Intelligence | Completed | Tree-sitter AST parsing across 8 languages, symbol tables, and dependency graphs. |
| **Phase 5A**| Intelligent AST Code Chunking | Completed | Semantic boundary chunking, line caps, and SHA-256 content hashes. |
| **Phase 5B**| Local Embedding Generation | Completed | Local Jina Code v2 model (768-D), $L_2$ normalization, and SQLite caching. |
| **Phase 5C**| Persistent Local Vector Store | Completed | FAISS `IndexIDMap2(IndexFlatIP)`, SQLite metadata, and repository isolation. |
| **Phase 5D**| Semantic Code Search | Completed | Query embedding, over-fetching FAISS similarity search, and interactive UI. |
| **Phase 6** | Local Source Persistence & Grounded Repo Q&A | Completed | SQLite `source_code` persistence + migration, Gemini REST RAG (`/ask`), and Ask AI UI with clickable citations. |
| **Phase 7** | AI Code Explanations | Completed | File & AST-symbol explanations (`/explain`) with `brief`/`detailed`/`beginner` modes and interactive modal UI. |
| **Phase 8A**| Dual-Mode Architecture Engine | Completed | `/architecture` (`system`, offline deterministic AST `dependency`, and `sequence` diagrams), SQLite caches, Gemini failover, Zoom, click-to-open SVG nodes, and SVG/2x PNG/MD exports. |
| **Phase 8B**| Live SSE Token Streaming | Completed | `/ask/stream` and `/explain/stream` SSE endpoints + native `fetch` `ReadableStream` UI with progressive cursor and **Stop** abort controls. |

---

## 12. Future Roadmap

* **Local Open-Weight LLM Support**
  * Optional local open-weight model adapters (e.g., Ollama / vLLM) for air-gapped Q&A and explanations.

* **Advanced Architectural Topologies**
  * Interactive 2D/3D force-directed dependency graph visualization.
  * Cross-language interface call graph resolution (e.g. C foreign function interfaces in Python).

---

## 13. Testing

The DRISHTI backend includes an extensive automated test suite built with **pytest** and **pytest-asyncio**, mocking external network and model calls for fast, deterministic verification:

### Running Backend Tests

In PowerShell:

```powershell
cd d:\drishti\backend
.venv\Scripts\Activate.ps1
pytest -v
```

**Verified Test Metrics**:
* **219 Tests Collected**: 218 automated unit and integration tests passing, 1 live GitHub API test skipped when unauthenticated.
* **Test Coverage Areas**:
  * Tree-sitter AST parsing across all 8 supported languages.
  * Symbol indexing and parent-child hierarchy verification.
  * Cross-file import resolution and circular dependency detection.
  * Safe source-code extraction and boundary limits.
  * Intelligent code chunking and SHA-256 hash sensitivity.
  * Local embedding dimensions (768-D), $L_2$ normalization, and two-tier cache behavior.
  * FAISS vector insertion, reconstruction, deduplication, deletion, and restart persistence.
  * Multi-repository isolation and dimension mismatch rejection.
  * All FastAPI route integration endpoints.

### Running Frontend Validation

In PowerShell:

```powershell
cd d:\drishti\frontend

# TypeScript static type check
npx tsc --noEmit

# ESLint verification
npm run lint

# Production build check
npm run build
```

---

## 14. Security Considerations

* **Zero-Execution Sandbox**: DRISHTI never compiles, executes, or runs interpreted source code. Files are parsed purely into syntax tokens and abstract syntax trees.
* **Extraction Boundaries**: Hard limits are enforced at the service level:
  * Maximum 512 KB per individual file (`MAX_FILE_SIZE_BYTES = 524288`).
  * Maximum 50 source files per extraction request (`MAX_FILES_PER_EXTRACTION = 50`).
  * Maximum 1,000 total chunks per repository analysis (`MAX_TOTAL_CHUNKS = 1000`).
* **Path Traversal Protection**: All file path inputs are sanitized. Paths containing relative parent segments (`..`) or absolute prefixes are rejected with `HTTP 400 Bad Request`.
* **Credential Safety**: Optional GitHub personal access tokens (`GITHUB_TOKEN`) are read exclusively on the server from environment variables and are never exported to client-side bundles or logged in telemetry.
* **Local Data Privacy**: Embedding generation and vector similarity indexing run entirely on the host machine. Source code chunks and embeddings are never transmitted to external AI APIs.

---

## 15. Contributing

Contributions to DRISHTI are welcome. To maintain code quality:

1. Fork the repository.
2. Create a descriptive feature branch:
   ```bash
   git checkout -b feature/your-feature-name
   ```
3. Commit your changes with clear, semantic commit messages:
   ```bash
   git commit -m "feat(scope): describe your enhancement"
   ```
4. Ensure all tests pass:
   ```bash
   pytest -v
   npm run lint
   ```
5. Open a Pull Request targeting the `main` branch.

---

## 16. License

The license for this project has not yet been specified. All rights are currently reserved by the project author.
