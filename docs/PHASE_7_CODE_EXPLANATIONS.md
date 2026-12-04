# DRISHTI — Phase 7: AI Code Explanations

## Overview

**Phase 7** adds targeted, AST-aware **AI Code Explanations** to DRISHTI, allowing developers to inspect any source file or individual symbol (class, function, method, struct, interface) and receive a structured, grounded explanation tailored to their chosen depth (`brief`, `detailed`, or `beginner`).

Phase 7 consists of two coordinated sub-phases:
- **Phase 7A**: Backend explanation pipeline (`POST /api/repositories/explain`), AST symbol slicing, `LLMService.explain_code(...)` reusing the shared `_call_gemini(...)` retry helper, and full unit/route test coverage.
- **Phase 7B**: Interactive `CodeExplanationModal.tsx` with detail-level switching, Markdown rendering, Copy support, and one-click triggers from both `CodeViewer.tsx` (**Explain File**) and `CodeIntelligenceView.tsx` (**Explain** per symbol row).

---

## 1. System Architecture

```mermaid
flowchart TD
    CodeViewer["CodeViewer (Explain File)"] -->|filePath| Modal["CodeExplanationModal (Next.js 16 / React 19)"]
    IntelView["CodeIntelligenceView (Explain Symbol)"] -->|filePath + symbolName| Modal
    Modal -->|POST /api/repositories/explain| ExplainRoute["FastAPI Explain Route"]

    ExplainRoute --> URLParse["GitHubService.parse_repo_url() + Path Traversal Check"]
    URLParse --> Extract["CodeExtractionService.extract_files()"]
    Extract --> ASTParse["ASTParserService + SymbolIndexingService"]

    ASTParse --> SymbolCheck{"symbol_name Provided?"}
    SymbolCheck -->|Yes| Slice["Match Symbol (Exact / Case-Insensitive) & Slice Lines"]
    SymbolCheck -->|No| FullFile["Use Full File (1..total_lines)"]

    Slice --> ExplainLLM["LLMService.explain_code(detail_level, imports)"]
    FullFile --> ExplainLLM

    subgraph Generation ["Gemini REST API via Shared _call_gemini Helper"]
        ExplainLLM --> ContextCap["Truncate to rag_max_context_chars (24,000)"]
        ContextCap --> GeminiAPI["POST generativelanguage.googleapis.com/...:generateContent"]
        GeminiAPI -->|x-goog-api-key + 503/429 Exponential Backoff| ParseOut["Extract Markdown Explanation"]
    end

    ParseOut --> ExplainResp["ExplainCodeResponse (Line Range, Model, Timing)"]
    ExplainResp --> Modal
```

---

## 2. Phase 7A: Backend Pipeline & AST Symbol Slicing

### Endpoint Pipeline (`backend/app/routes/repository.py`)
1. **URL & Path Validation**:
   * Parses `owner` and `repo` via `GitHubService.parse_repo_url(payload.url)`.
   * Rejects empty paths, `..`, and leading `/` or `\` with `HTTP 400 Bad Request`.
2. **Safe File Extraction**:
   * Fetches the target file via `CodeExtractionService.extract_files(...)` (non-evaluative UTF-8 decoding with size caps). Missing or unextractable files return `HTTP 404 Not Found`.
3. **AST Parsing & Import Context**:
   * Parses the file via `ASTParserService.parse_source(...)` and extracts symbols and imports via `SymbolIndexingService.extract_symbols(...)`.
   * Imports are passed as supplementary context so the explanation accurately identifies external/internal dependencies.
4. **Exact & Case-Insensitive Symbol Slicing**:
   * When `symbol_name` is provided, searches non-import symbols for an exact match first, falling back to a case-insensitive match.
   * Slices `full_source` to `[symbol.start_line - 1 : symbol.end_line]` (1-indexed inclusive).
   * If not found, returns `HTTP 404 Not Found` listing up to 10 available symbol names from the file.

### `LLMService.explain_code` & Shared `_call_gemini` Helper (`backend/app/services/llm_service.py`)
* **Shared HTTP Client**: Both `generate_answer(...)` and `explain_code(...)` delegate to `_call_gemini(...)`, avoiding duplicated `httpx.AsyncClient` logic, `x-goog-api-key` header auth, and transient `503`/`429` exponential backoff retries (`1.0s`, `2.0s`).
* **Context Truncation**: Truncates `source_code` cleanly to `self.max_context_chars` (`24,000` characters by default) with an explicit truncation marker.
* **Detail-Level Tailoring**:
  * `brief`: Concise high-level overview (2–4 crisp points per section).
  * `detailed`: Thorough technical walkthrough of control flow, inputs/outputs, state changes, and interactions.
  * `beginner`: Accessible explanation clarifying language constructs and patterns for newcomers.
* **Structured Output Sections**: System instructions require Markdown sections: `## Purpose`, `## How It Works`, `## Key Dependencies/Interactions`, and `## Notable Edge Cases`, grounded strictly in the provided code.

---

## 3. API Contract: `POST /api/repositories/explain`

### Request Body (`ExplainCodeRequest`)

```json
{
  "url": "https://github.com/pallets/click",
  "file_path": "src/click/exceptions.py",
  "ref": "main",
  "symbol_name": "MissingParameter",
  "detail_level": "beginner"
}
```

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `url` | `string` | **Yes** | Repository URL or `owner/repo` shorthand |
| `file_path` | `string` | **Yes** | Repository-relative file path (`min_length=1`) |
| `ref` | `string` | No | Optional Git ref (defaults to `HEAD`) |
| `symbol_name` | `string` | No | Optional symbol (function, class, method) to slice & explain |
| `detail_level` | `"brief" \| "detailed" \| "beginner"` | No (default: `"detailed"`) | Depth and tone of explanation |

### Response Body (`ExplainCodeResponse`)

```json
{
  "owner": "pallets",
  "repo": "click",
  "file_path": "src/click/exceptions.py",
  "language": "Python",
  "symbol_name": "MissingParameter",
  "symbol_kind": "class",
  "start_line": 159,
  "end_line": 229,
  "detail_level": "beginner",
  "explanation": "## Purpose\n`MissingParameter` is a specialized exception...",
  "model": "gemini-3.5-flash-lite",
  "processing_time_ms": 1184.2
}
```

### Status Codes
* **200 OK**: Explanation generated successfully.
* **400 Bad Request**: Invalid repository URL or disallowed `file_path` (e.g., `..` traversal).
* **404 Not Found**: Target file or requested `symbol_name` not found.
* **422 Unprocessable Entity**: Schema validation error (e.g., invalid `detail_level`).
* **502 Bad Gateway**: Upstream Gemini error or timeout (`LLMProviderError`).
* **503 Service Unavailable**: `GEMINI_API_KEY` is not configured (`LLMNotConfiguredError`).

---

## 4. Phase 7B: Frontend UI (`CodeExplanationModal.tsx`)

* **Modal Experience (`CodeExplanationModal.tsx`)**:
  * Displays file path, target symbol badge (or `Full File`), **Brief / Detailed / Beginner** switcher, line range badge (`L{start_line}–L{end_line}`), model badge, `processing_time_ms`, and **Copy** button.
  * React 19 compliant `useEffect` fetching with `let ignore = false` cleanup and derived loading state (`loadedKey !== currentKey`) to prevent race conditions and `set-state-in-effect` lint warnings.
  * Handles `503` missing API key guidance and `502`/network retryable errors cleanly.
* **One-Click Entry Points**:
  * **`CodeViewer.tsx`**: **Explain File** button in the active file metadata header.
  * **`CodeIntelligenceView.tsx`**: Compact **Explain** button on every non-import symbol row pre-filling `file_path` and `symbol_name`.

---

## 5. Test Suite & Verification Results

### Backend Tests (`pytest -v`):
* `backend/tests/test_llm_service.py`:
  * `test_explain_code_missing_api_key_raises_error`
  * `test_explain_code_prompt_formatting_and_truncation`
  * `test_explain_code_beginner_tone`
* `backend/tests/test_routes_explain.py`:
  * `test_explain_full_file_success`
  * `test_explain_symbol_success_slices_lines`
  * `test_explain_missing_symbol_returns_404`
  * `test_explain_path_traversal_returns_400`
  * `test_explain_llm_not_configured_returns_503`
  * `test_explain_invalid_detail_level_returns_422`

### Frontend Verification:
* `tsc --noEmit`: **0 errors**
* `npm run lint`: **0 errors, 0 warnings**
* `npm run build`: **Compiled successfully**
