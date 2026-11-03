# DRISHTI — Phase 5C: Persistent Local Vector Storage (FAISS)

## Overview

**Phase 5C** introduces persistent local vector storage to DRISHTI (दृष्टि), enabling indexed storage of code embeddings generated in Phase 5B along with structured AST chunk metadata from Phase 5A. This layer forms the storage foundation for semantic code search and architectural retrieval in Phase 5D.

---

## 1. FAISS Architecture

DRISHTI uses [Facebook AI Similarity Search (FAISS)](https://github.com/facebookresearch/faiss), a high-performance library for efficient similarity search of dense vectors:

* **Index Type**: `faiss.IndexIDMap2(faiss.IndexFlatIP(d))`
  * `IndexFlatIP`: Exact inner-product distance metric.
  * `IndexIDMap2`: Two-way custom 64-bit integer ID mapping wrapper, supporting direct vector retrieval (`reconstruct`) and explicit ID deletion (`remove_ids`).
* **Execution**: CPU-optimized execution via `faiss-cpu`.
* **Hardware Requirements**: Runs fully locally without GPUs or external managed vector databases (ChromaDB, Pinecone, Milvus, Qdrant).

---

## 2. Cosine Similarity via Inner Product

Cosine similarity between two non-zero vectors $\mathbf{u}$ and $\mathbf{v}$ is defined as:

$$\text{CosineSimilarity}(\mathbf{u}, \mathbf{v}) = \frac{\mathbf{u} \cdot \mathbf{v}}{\|\mathbf{u}\|_2 \|\mathbf{v}\|_2}$$

Because all embeddings in Phase 5B undergo strict L2 normalization prior to indexing:

$$\|\mathbf{u}\|_2 = 1.0 \quad \text{and} \quad \|\mathbf{v}\|_2 = 1.0 \implies \mathbf{u} \cdot \mathbf{v} = \text{CosineSimilarity}(\mathbf{u}, \mathbf{v})$$

Using inner product (`IndexFlatIP`) avoids redundant runtime normalization and provides the fastest exact cosine similarity search possible on modern CPUs.

---

## 3. Metadata Mapping & SQLite WAL

FAISS indexes only raw float arrays keyed by integer IDs. Rich AST metadata is persisted in SQLite (`.cache/vector_store/metadata.db`) in strict 1-to-1 synchronization with FAISS IDs:

```sql
CREATE TABLE IF NOT EXISTS vector_metadata (
    vector_id INTEGER PRIMARY KEY AUTOINCREMENT,
    repo_owner TEXT NOT NULL,
    repo_name TEXT NOT NULL,
    repo_ref TEXT NOT NULL,
    chunk_id TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    file_path TEXT NOT NULL,
    language TEXT NOT NULL,
    chunk_type TEXT NOT NULL,
    symbol_name TEXT,
    parent_symbol TEXT,
    start_line INTEGER NOT NULL,
    end_line INTEGER NOT NULL,
    model_name TEXT NOT NULL,
    dimensions INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(repo_owner, repo_name, chunk_id, model_name)
);
```

### Key Mapping Properties:
* `vector_id` in SQLite directly matches the 64-bit FAISS integer ID.
* Deduplication via `(repo_owner, repo_name, chunk_id, model_name)`.
* SQLite uses Write-Ahead Logging (`PRAGMA journal_mode=WAL;`) for high concurrency and crash resilience.

---

## 4. Repository Isolation

To prevent vectors from different repositories from polluting search spaces or overwriting each other:

1. **Partitioned File Storage**:
   * Indexes are saved to: `.cache/vector_store/indexes/<owner>__<repo>/index_<model>_<dim>.faiss`
2. **Model Isolation**:
   * Different embedding models or dimensions create separate index files, preventing distance metric or dimension corruption.
3. **Targeted Deletion**:
   * `DELETE /api/repositories/vectors` removes only the target repository's index file and SQLite metadata rows, strictly preserving all other repositories.

---

## 5. Persistence & Atomic Writes

FAISS indexes are persisted to disk using atomic temporary replacement:

1. In-memory index writes to `<index_file>.tmp`.
2. Atomic rename via `os.replace` replaces `<index_file>` instantaneously, preventing partial writes during system restarts or crashes.
3. On application boot, indexes are lazily reloaded from disk on demand.

---

## 6. Installation & Dependencies

Dependencies are included in `backend/requirements.txt`:

```bash
pip install faiss-cpu>=1.8.0
pip install "transformers>=4.40.0,<5.0.0"
pip install numpy>=1.26.0,<2.1.0 torch>=2.0.0
```

---

## 7. API Usage

### A. Store Vectors
* **Endpoint**: `POST /api/repositories/store-vectors`
* **Request**:
  ```json
  {
    "url": "https://github.com/pallets/click",
    "ref": "main",
    "file_paths": ["src/click/exceptions.py"]
  }
  ```
* **Response**:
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
      "processing_time_ms": 35.4
    },
    "message": "Successfully stored vectors for pallets/click: 38 inserted, 0 updated, 0 unchanged."
  }
  ```

### B. Get Vector Store Statistics
* **Endpoint**: `GET /api/repositories/vector-stats?owner=pallets&repo=click`
* **Response**:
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

### C. Delete Vectors for a Repository
* **Endpoint**: `DELETE /api/repositories/vectors`
* **Request**:
  ```json
  {
    "owner": "pallets",
    "repo": "click"
  }
  ```
* **Response**:
  ```json
  {
    "success": true,
    "repository_identifier": "pallets/click",
    "deleted_vectors": 38,
    "remaining_total_vectors": 0,
    "message": "Deleted 38 vectors for pallets/click."
  }
  ```

---

## 8. Known Limitations

1. **Exact Search Scaling**: `IndexFlatIP` performs exhaustive brute-force search. For repositories with $>100,000$ chunks, future iterations may explore inverted file indexes (`IndexIVFFlat`) or HNSW quantization (`IndexHNSWFlat`).
2. **Local Disk Space**: Large repositories storing millions of chunks will require corresponding disk storage for FAISS float arrays and SQLite metadata.
3. **No Dynamic Search API (Phase 5D Scope)**: Phase 5C focuses strictly on indexing, persistence, and metadata storage. Query retrieval and top-k semantic search are implemented in Phase 5D.

