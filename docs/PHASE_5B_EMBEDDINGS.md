# DRISHTI — Phase 5B: Local Embedding Generation

Phase 5B introduces local, code-specialized vector embedding generation using [jinaai/jina-embeddings-v2-base-code](https://huggingface.co/jinaai/jina-embeddings-v2-base-code).

---

## 1. How the Embedding Model Works

- **Architecture**: Bidirectional BERT-based transformer optimized for source code understanding across Python, Java, JavaScript, TypeScript, C, C++, Go, Rust, and more.
- **Dimensionality**: **768-dimensional** dense vector representations.
- **Context Length**: Up to **8192 tokens**, supporting long functions, classes, and nested structures without truncated context.
- **Normalization**: All output vectors are strictly unit L2-normalized ($\|\vec{v}\|_2 = 1.0$), ensuring that dot-product equals cosine similarity.
- **Local Execution**: No API keys or external SaaS connections required. Runs completely on-device.

---

## 2. Installation & Dependencies

To install the embedding generation dependencies in your virtual environment:

```bash
cd backend

# 1. Install PyTorch CPU (lightweight ~130MB wheel on Windows)
.venv\Scripts\python -m pip install torch --index-url https://download.pytorch.org/whl/cpu

# 2. Install Transformers & NumPy
.venv\Scripts\python -m pip install "transformers>=4.40.0" "numpy>=1.26.0,<2.1.0"
```

For GPU acceleration (NVIDIA CUDA):
```bash
.venv\Scripts\python -m pip install torch --index-url https://download.pytorch.org/whl/cu121
```

---

## 3. Lazy Loading & Local Model Cache

1. **Lazy Initialization**: The model is **never** loaded at application startup or during metadata inspection / file extraction. It initializes only when `POST /api/repositories/embed` is invoked for the first time.
2. **Hugging Face Model Cache**: Model weights (~500MB) are automatically downloaded from Hugging Face on the first inference call and stored in your standard Hugging Face cache directory (`~/.cache/huggingface/hub/` on Linux/macOS or `%USERPROFILE%\.cache\huggingface\hub\` on Windows). Subsequent runs load directly from disk without re-downloading.
3. **Singleton Instance**: A thread-safe singleton cache reuses one model in memory across concurrent requests, avoiding redundant RAM overhead.

---

## 4. Embedding Cache Architecture

The service coordinates an `EmbeddingCacheService` keyed by `(model_name, content_hash)`:

- **Two-Tier Storage**:
  - In-memory dictionary for high-frequency access during a session.
  - Persistent SQLite storage (`.cache/embeddings/embeddings.db`) persisting across backend restarts.
- **Content-Hash Driven**: Uses the exact SHA-256 `content_hash` from Phase 5A:
  - If code is unmodified, the cached 768-D vector is returned instantly (0 ms inference, 100% cache hit).
  - If code is changed, the `content_hash` changes, triggering a cache miss and re-computing the vector.
  - Different models (e.g. `jinaai/jina-embeddings-v2-base-code` vs a future model) use distinct composite keys and never collide.

---

## 5. Configuration

Configured in `backend/app/config.py` and overridable via environment variables or `.env`:

| Setting | Default | Description |
| --- | --- | --- |
| `EMBEDDING_MODEL_NAME` | `jinaai/jina-embeddings-v2-base-code` | Hugging Face model identifier |
| `EMBEDDING_DIMENSION` | `768` | Vector dimensionality |
| `EMBEDDING_DEVICE` | `cpu` | Device for inference: `cpu`, `cuda`, or `cuda:0` |
| `EMBEDDING_BATCH_SIZE` | `16` | Batch size for inference |
| `EMBEDDING_CACHE_ENABLED` | `true` | Enable/disable content-hash cache |
| `EMBEDDING_CACHE_DIR` | `.cache/embeddings` | Local directory for SQLite cache |

---

## 6. API Reference: `POST /api/repositories/embed`

### Request

```json
POST /api/repositories/embed
Content-Type: application/json

{
  "url": "https://github.com/fastapi/fastapi",
  "ref": "master",
  "file_paths": [
    "fastapi/applications.py"
  ]
}
```

*(Note: `file_paths` and `ref` are optional).*

### Response (`200 OK`)

```json
{
  "owner": "fastapi",
  "repo": "fastapi",
  "ref": "master",
  "stats": {
    "total_chunks": 18,
    "successful_embeddings": 18,
    "failed_chunks": 0,
    "cache_hits": 18,
    "cache_misses": 0,
    "model_name": "jinaai/jina-embeddings-v2-base-code",
    "embedding_dimensions": 768,
    "processing_time_ms": 1.45
  },
  "embeddings": [
    {
      "chunk_id": "chk_8a4f91b7d301c29e",
      "content_hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "model_name": "jinaai/jina-embeddings-v2-base-code",
      "dimensions": 768,
      "embedding": [0.031245, -0.015243, 0.089123, ...],
      "normalized": true,
      "file_path": "fastapi/applications.py",
      "language": "Python",
      "chunk_type": "class",
      "symbol_name": "FastAPI",
      "parent_symbol": null,
      "start_line": 40,
      "end_line": 68
    }
  ]
}
```

---

## 7. Running Backend Tests

All Phase 5B unit and route tests use mock model inference so tests run completely offline in seconds without downloading weights:

```bash
cd backend
.venv\Scripts\python -m pytest tests/test_embedding.py tests/test_routes_embed.py -v
```

