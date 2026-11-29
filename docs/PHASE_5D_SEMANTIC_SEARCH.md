# DRISHTI — Phase 5D: Semantic Code Search

## Overview

**Phase 5D** completes DRISHTI's core retrieval pipeline by integrating neural embeddings and local vector indexing into a high-performance **Semantic Code Search engine**. Users can enter natural language inquiries (e.g., *"where is exception handling implemented?"*) or raw code fragments (e.g., *"def calculate_total"*), generating real-time ranked code snippets based on semantic cosine similarity.

Phase 5D consists of two coordinated sub-phases:
- **Phase 5D-1**: Backend search engine, async query embedding, over-fetching FAISS search, SQLite metadata hydration, and the `POST /api/repositories/search` REST endpoint.
- **Phase 5D-2**: Next.js developer-tool search interface, interactive filters, unindexed repository state transitions, and file viewer deep linking.

---

## 1. System Architecture

```mermaid
flowchart TD
    UserQuery["User Natural Language / Code Query"] --> ClientUI["SemanticSearchView (Next.js 16)"]
    ClientUI -->|POST /api/repositories/search| APIRoute["FastAPI Search Route"]
    APIRoute --> URLParser["GitHubService.parse_repo_url()"]
    APIRoute --> EmbedQuery["EmbeddingService.embed_query()"]
    
    subgraph Inference ["Local Model Inference (CPU Threadpool)"]
        EmbedQuery -->|Raw Query Text| JinaModel["jinaai/jina-embeddings-v2-base-code"]
        JinaModel -->|768-D Float Array| L2Norm["L2 Normalization (||v|| = 1.0)"]
    end
    
    L2Norm --> VectorStore["VectorStoreService.search_vectors()"]
    
    subgraph VectorSearch ["FAISS & SQLite WAL"]
        VectorStore --> LoadIndex["Load Partitioned FAISS Index"]
        LoadIndex --> FilterCheck{"Filter Applied? (path/lang)"}
        FilterCheck -->|Yes| OverFetch["fetch_k = min(ntotal, max(top_k * 5, 50))"]
        FilterCheck -->|No| StdFetch["fetch_k = min(ntotal, top_k)"]
        OverFetch --> InnerProduct["FAISS Inner Product Search (IndexFlatIP)"]
        StdFetch --> InnerProduct
        InnerProduct --> FilterSentinels["Ignore FAISS Sentinel IDs (-1)"]
        FilterSentinels --> BatchSQLite["Batched SQLite Query (vector_id IN (...))"]
        BatchSQLite --> PostFilter["Apply min_similarity, path substring, language match"]
        PostFilter --> RankSort["Sort Descending by Similarity & Slice to top_k"]
    end

    RankSort --> SearchResponse["SearchRepoResponse (Clean JSON, No Raw Vectors)"]
    SearchResponse --> ResultsView["Ranked Result Cards with Score Bars & View File CTA"]
```

---

## 2. Query Embedding Pipeline

Query embedding is executed by `EmbeddingService.embed_query` in `backend/app/services/embedding_service.py`:

* **Input Validation**: Strips whitespace and raises `ValueError` if the query is empty or whitespace-only.
* **No Instruction Prefix**: The `jina-embeddings-v2-base-code` model expects raw query text without special prompt wrappers or prefixes.
* **Async Offload**: Because transformer forward-passes on CPU are compute-intensive, inference is offloaded to a background threadpool via `asyncio.to_thread` to maintain an unblocked FastAPI event loop.
* **Normalization & Validation**:
  * $L_2$ normalization ensures $\|\mathbf{q}\|_2 = 1.0$.
  * Verifies vector length is exactly 768 dimensions.
  * Ensures all values are finite (no `NaN`, `Inf`, or invalid types).

---

## 3. Over-Fetching Filter Strategy

FAISS indexes only raw vectors and has no native metadata-filtering engine for custom string properties. DRISHTI solves this with an **over-fetching and post-filtering strategy**:

1. **Depth Computation**:
   * If a `file_path_filter` (case-insensitive substring) or `language_filter` (case-insensitive exact) is provided:
     $$\text{fetch\_k} = \min\left(N_{\text{total}},\, \max(k \times 5,\, 50)\right)$$
   * Otherwise:
     $$\text{fetch\_k} = \min(N_{\text{total}},\, k)$$
2. **Sentinel Filtering**:
   * FAISS returns `-1` for empty slots when `fetch_k > ntotal`. Sentinel IDs are discarded immediately.
3. **Score Clamping**:
   * Floating point imprecision in inner products can yield values like `1.0000002` or `-1.0000001`. Scores are clamped strictly to $[-1.0, 1.0]$.
4. **Batched SQLite Hydration**:
   * All candidate vector IDs are hydrated in a single `SELECT * FROM vector_metadata WHERE vector_id IN (?, ?, ...)` query, avoiding $N+1$ disk queries.
5. **Post-Filtering & Truncation**:
   * Candidates are filtered by `score >= min_similarity`, `path_filter in file_path.lower()`, and `language_filter == language.lower()`.
   * Remaining candidates are sorted by similarity score descending and sliced to `top_k`.

---

## 4. API Contract: `POST /api/repositories/search`

### Request Body (`SearchRepoRequest`)

```json
{
  "url": "https://github.com/pallets/click",
  "query": "where are custom exceptions defined",
  "top_k": 5,
  "min_similarity": 0.3,
  "file_path_filter": "exceptions",
  "language_filter": "python"
}
```

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `url` | `string` | **Yes** | Repository URL or owner/repo shorthand |
| `query` | `string` | **Yes** | Natural language inquiry or code query |
| `top_k` | `integer` | No (default: 10) | Maximum results to return ($1 \le k \le 50$) |
| `min_similarity` | `float` | No (default: 0.0) | Cosine similarity cutoff ($-1.0 \le s \le 1.0$) |
| `file_path_filter` | `string` | No | Case-insensitive substring match on file path |
| `language_filter` | `string` | No | Case-insensitive exact match on language |

### Response Body (`SearchRepoResponse`)

```json
{
  "owner": "pallets",
  "repo": "click",
  "query": "where are custom exceptions defined",
  "total_results": 2,
  "processing_time_ms": 142.8,
  "results": [
    {
      "chunk_id": "chunk_7fa12c9b",
      "file_path": "src/click/exceptions.py",
      "language": "Python",
      "chunk_type": "class",
      "symbol_name": "ClickException",
      "parent": null,
      "start_line": 15,
      "end_line": 34,
      "similarity_score": 0.8842,
      "content_hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    },
    {
      "chunk_id": "chunk_4bd821aa",
      "file_path": "src/click/exceptions.py",
      "language": "Python",
      "chunk_type": "class",
      "symbol_name": "UsageError",
      "parent": "ClickException",
      "start_line": 37,
      "end_line": 52,
      "similarity_score": 0.8210,
      "content_hash": "a1c2e3f4567890abcdef1234567890abcdef1234567890abcdef1234567890ab"
    }
  ]
}
```

> [!IMPORTANT]
> The search response **never leaks raw float embedding vectors** over HTTP, maintaining lightweight JSON payloads and fast client rendering.

### Status Codes
* **200 OK**: Search executed successfully.
* **400 Bad Request**: Invalid URL, empty query, or parameter constraint violation.
* **404 Not Found**: Repository has not been indexed yet (`RepositoryNotIndexedError`).
* **422 Unprocessable Entity**: Pydantic schema validation error (`top_k < 1`, `min_similarity > 1.0`, etc.).
* **500 Internal Server Error**: Embedding inference or vector index read failure.

---

## 5. Frontend UI (`SemanticSearchView.tsx`)

The search interface matches the dark developer-tool aesthetic:

1. **Search Controls**:
   * Monospace query input with clear trigger and Enter-to-search key binding.
   * Collapsible filter panel with `top_k` pills (5, 10, 20), a `min_similarity` slider (0.0 to 0.9), a language select dropdown, and a path substring input.
2. **Interactive States**:
   * **Idle State**: Suggested query chips for quick discovery (*"error handling and exception recovery"*, *"authentication and bearer token validation"*, etc.).
   * **Loading State**: Animated pulse and spinner with model status indicator.
   * **Unindexed State (HTTP 404)**: Clear amber warning card informing the user that vectors must be generated first, with a direct CTA button that seamlessly switches to `VectorStoreView`.
   * **Empty Results State**: Helpful prompt recommending lowering `min_similarity` or broadening filters.
3. **Result Cards**:
   * Rank indicator (`#1`, `#2`, etc.).
   * Symbol name with `in ParentSymbol` hierarchy.
   * Language and chunk type badges (`FUNCTION`, `CLASS`, `METHOD`, etc.).
   * Similarity score percentage with gradient visual progress bar.
   * File path and line coordinate tracking (`L{start_line}–L{end_line}`).
   * **View File Action**: Opens the source file in `CodeViewer`.

---

## 6. Test Suite & Verification Results

All Phase 5D backend components and endpoints are covered by comprehensive automated tests:

### Unit & Integration Tests:
* `backend/tests/test_search.py`:
  * `test_embed_query_empty_or_whitespace_raises_value_error`
  * `test_embed_query_success_mocked`
  * `test_embed_single_text_sync_normalizes_and_validates`
  * `test_search_vectors_unindexed_repo_raises_exception`
  * `test_search_vectors_empty_index_raises_exception`
  * `test_search_vectors_invalid_query_vector`
  * `test_search_vectors_ranking_exact_match`
  * `test_search_vectors_filters_min_similarity_and_language`
* `backend/tests/test_routes_search.py`:
  * `test_search_repo_success`
  * `test_search_repo_unindexed_returns_404`
  * `test_search_repo_invalid_url_returns_400`
  * `test_search_repo_empty_query_returns_422`
  * `test_search_repo_invalid_top_k_returns_422`

### Frontend Verification:
* `tsc --noEmit`: **0 errors**
* `npm run lint`: **0 errors, 0 warnings**
* `npm run build`: **Compiled successfully**
