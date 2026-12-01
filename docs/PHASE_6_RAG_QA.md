# DRISHTI — Phase 6: Local Source Persistence & Grounded Repository Q&A (RAG)

## Overview

**Phase 6** completes DRISHTI's end-to-end intelligence loop by combining persistent local code storage with Retrieval-Augmented Generation (RAG). Users can ask natural language architectural or implementation questions about any indexed repository and receive grounded, citation-backed answers synthesized from actual repository code.

Phase 6 consists of three coordinated deliverables:
- **Phase 6A**: Local `source_code` persistence in SQLite (`vector_metadata`), safe schema migration for legacy Phase 5C/5D indexes, smart deduplication backfill, and expandable snippet previews in `SemanticSearchView.tsx`.
- **Phase 6B-1**: Zero-dependency `LLMService` over `httpx` calling the Google Gemini REST API (`generateContent`), transient `503`/`429` retry with exponential backoff, strict RAG grounding instructions, and the `POST /api/repositories/ask` endpoint.
- **Phase 6B-2**: Interactive `AskRepoView.tsx` frontend Q&A interface with session history, Markdown-lite rendering, context retrieval controls, and clickable source citations linked to `CodeViewer`.

---

## 1. System Architecture

```mermaid
flowchart TD
    UserQ["User Question (Natural Language)"] --> AskUI["AskRepoView (Next.js 16 / React 19)"]
    AskUI -->|POST /api/repositories/ask| AskRoute["FastAPI Ask Route"]
    AskRoute --> URLParse["GitHubService.parse_repo_url()"]
    AskRoute --> EmbedQ["EmbeddingService.embed_query()"]

    subgraph Retrieval ["Local Semantic Retrieval (FAISS + SQLite WAL)"]
        EmbedQ -->|768-D L2-Normalized Vector| VecSearch["VectorStoreService.search_vectors()"]
        VecSearch -->|Top-K Candidate IDs| SQLiteMeta["Hydrate vector_metadata + source_code"]
        SQLiteMeta --> FilterSrc["Filter Chunks with Non-Empty source_code"]
    end

    FilterSrc --> CheckEmpty{"Valid Chunks Found?"}
    CheckEmpty -->|No| FallbackResp["Return Grounded Fallback (0 LLM Quota Used)"]
    CheckEmpty -->|Yes| BuildCtx["LLMService.build_context(max_chars=24000)"]

    subgraph Generation ["Grounded Synthesis (Gemini REST API via httpx)"]
        BuildCtx --> GeminiCall["POST generativelanguage.googleapis.com/...:generateContent"]
        GeminiCall -->|Header: x-goog-api-key| RetryLoop{"HTTP 503 / 429?"}
        RetryLoop -->|Yes, up to 2 retries| Backoff["asyncio.sleep(1.0s / 2.0s)"]
        Backoff --> GeminiCall
        RetryLoop -->|HTTP 200| ParseAnswer["Extract Answer + Inline Citations"]
    end

    ParseAnswer --> AskResp["AskRepoResponse (Answer + Citations + Timing)"]
    AskResp --> AskUI
    AskUI -->|Click View File| CodeViewer["CodeViewer (GitHub Extraction)"]
```

---

## 2. Phase 6A: Local Source Code Persistence & Safe Migration

Prior to Phase 6A, SQLite `vector_metadata` stored structural coordinates (`file_path`, `start_line`, `end_line`, `symbol_name`, `content_hash`) without the chunk's `source_code`. Phase 6A persists `source_code` locally so both Semantic Search previews and RAG context assembly operate without runtime GitHub API calls.

### Schema Migration & Deduplication Backfill (`vector_store_service.py`)
1. **Table Definition**: `vector_metadata` includes `source_code TEXT DEFAULT ''`.
2. **Safe Runtime Migration**: `_init_sqlite()` inspects `PRAGMA table_info(vector_metadata)`. If `source_code` is absent on an existing Phase 5C/5D database, it safely executes:
   ```sql
   ALTER TABLE vector_metadata ADD COLUMN source_code TEXT DEFAULT '';
   ```
3. **Smart Backfill During Deduplication**: When `store_vectors(...)` encounters an existing row whose `content_hash` matches the incoming chunk, it checks whether the stored `source_code` is empty or `NULL`. If empty and the incoming chunk provides non-empty `source_code`, SQLite is updated in place without modifying or re-indexing FAISS vectors.
4. **Search Snippet Previews**: `SemanticSearchView.tsx` renders an expandable dark monospace snippet block (first 8 lines by default with line numbers starting at `start_line`, an Expand/Show less toggle, and a one-click Copy button), or a subtle re-index hint for legacy indexes.

---

## 3. Phase 6B-1: Backend RAG Engine (`LLMService`)

Implemented in `backend/app/services/llm_service.py` using `httpx.AsyncClient` without adding external LLM SDK dependencies:

* **Configuration (`backend/app/config.py`)**:
  * `GEMINI_API_KEY`: Optional API key (read exclusively on the server; `/health` exposes only `"llm_configured": bool`).
  * `GEMINI_MODEL`: Defaults to `gemini-3.5-flash-lite`.
  * `LLM_TIMEOUT_SECONDS`: Defaults to `30.0`.
  * `RAG_MAX_CONTEXT_CHARS`: Defaults to `24000`.
* **Context Formatting (`build_context`)**:
  * Formats each chunk with `file_path`, `start_line`–`end_line`, `symbol_name`, `chunk_type`, and `source_code`, stopping cleanly before exceeding `RAG_MAX_CONTEXT_CHARS`.
* **API Authentication & Security**:
  * Calls `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with the `x-goog-api-key` HTTP header (never passing the key in URL query parameters).
* **Strict Grounding System Instruction**:
  * Instructs the model to answer **only** from retrieved code snippets, cite locations inline as `[file_path:start_line-end_line]`, and explicitly state when context is insufficient rather than fabricating code.
* **Transient Error Resilience**:
  * Automatically retries HTTP `503` (Service Unavailable) and `429` (Too Many Requests) up to 2 times with exponential backoff (`1.0s`, `2.0s` via `asyncio.sleep`) before raising `LLMProviderError`.
* **Zero-Match Short-Circuit**:
  * If FAISS returns no matching chunks or none contain non-empty `source_code`, `POST /api/repositories/ask` returns a grounded fallback explanation with `citations=[]` and `model="none"` without calling Gemini.

---

## 4. API Contract: `POST /api/repositories/ask`

### Request Body (`AskRepoRequest`)

```json
{
  "url": "https://github.com/pallets/click",
  "question": "How does Click handle custom exceptions and exit codes?",
  "top_k": 6,
  "min_similarity": 0.2,
  "file_path_filter": null,
  "language_filter": "Python"
}
```

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `url` | `string` | **Yes** | Repository URL or `owner/repo` shorthand |
| `question` | `string` | **Yes** | Natural language question (`1` to `2000` characters) |
| `top_k` | `integer` | No (default: `6`) | Maximum chunks retrieved for context (`1 <= top_k <= 20`) |
| `min_similarity` | `float` | No (default: `0.2`) | Cosine similarity cutoff (`-1.0 <= s <= 1.0`) |
| `file_path_filter` | `string` | No | Case-insensitive substring filter on file paths |
| `language_filter` | `string` | No | Case-insensitive exact filter on programming language |

### Response Body (`AskRepoResponse`)

```json
{
  "owner": "pallets",
  "repo": "click",
  "question": "How does Click handle custom exceptions and exit codes?",
  "answer": "Click defines `ClickException` in [src/click/exceptions.py:15-42] with a default `exit_code = 1`...",
  "model": "gemini-3.5-flash-lite",
  "citations": [
    {
      "chunk_id": "chunk_7fa12c9b",
      "file_path": "src/click/exceptions.py",
      "language": "Python",
      "chunk_type": "class",
      "symbol_name": "ClickException",
      "start_line": 15,
      "end_line": 42,
      "similarity_score": 0.8741
    }
  ],
  "processing_time_ms": 914.6
}
```

### Status Codes
* **200 OK**: Grounded answer (or zero-match fallback) returned successfully.
* **400 Bad Request**: Invalid repository URL, empty question, or invalid search parameter.
* **404 Not Found**: Repository has not been indexed yet (`RepositoryNotIndexedError`).
* **422 Unprocessable Entity**: Pydantic validation failure (`question=""`, `top_k=0`, etc.).
* **502 Bad Gateway**: Upstream Gemini error or timeout (`LLMProviderError`).
* **503 Service Unavailable**: `GEMINI_API_KEY` is not configured (`LLMNotConfiguredError`).

---

## 5. Phase 6B-2: Frontend Repo Q&A UI (`AskRepoView.tsx`)

Integrated into `InspectedRepositoryCard.tsx` via the **Ask AI** action button:

1. **Question Input & Context Controls**:
   * Multi-line textarea supporting Enter-to-submit (`Shift+Enter` for newline) and an **Ask** button.
   * Collapsible **Context** bar for tuning `top_k` (`4`, `6`, `10`), `min_similarity` (`0.0–0.8`), `language_filter`, and `file_path_filter`.
2. **State Handling**:
   * **Idle**: 3 clickable sample architectural questions.
   * **Loading**: Pulse spinner with *"Retrieving code context & generating grounded answer..."*.
   * **404 Unindexed**: Notice with CTA button calling `onOpenVectorStore`.
   * **503 Unconfigured**: Clear instructions to configure `GEMINI_API_KEY` in `backend/.env`.
   * **502 / Network Error**: Retryable error banner with **Retry** action.
3. **Answer Rendering & Clickable Citations**:
   * Safe Markdown-lite formatter rendering fenced code blocks, inline code, bold text, headings, and lists without `dangerouslySetInnerHTML`.
   * Displays model badge, `processing_time_ms`, **Copy** button, and an in-session Q&A history list with **Clear History**.
   * **Sources & Citations** cards show `file_path`, `symbol_name`, line range (`L{start_line}–L{end_line}`), similarity percentage, and a **View File** button opening the source file in `CodeViewer`.

---

## 6. Test Suite & Verification Results

### Backend Tests (`pytest -v`):
* `backend/tests/test_vector_store.py`:
  * `test_schema_migration_adds_source_code_column`
  * `test_backfill_source_code_on_unchanged_hash`
* `backend/tests/test_llm_service.py`:
  * `test_build_context_formatting_and_truncation`
  * `test_llm_service_missing_api_key_raises_error`
  * `test_llm_service_success_mocked`
  * `test_llm_service_http_500_raises_provider_error`
  * `test_llm_service_timeout_raises_provider_error`
  * `test_llm_service_retry_transient_503_success`
* `backend/tests/test_routes_ask.py`:
  * `test_ask_repo_success`
  * `test_ask_repo_unindexed_returns_404`
  * `test_ask_repo_llm_not_configured_returns_503`
  * `test_ask_repo_zero_matching_chunks_returns_fallback_without_llm`
  * `test_ask_repo_invalid_inputs_returns_422`

### Frontend Verification:
* `tsc --noEmit`: **0 errors**
* `npm run lint`: **0 errors, 0 warnings**
* `npm run build`: **Compiled successfully**
