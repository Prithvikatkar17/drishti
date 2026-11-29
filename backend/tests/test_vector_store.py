"""
test_vector_store.py
====================
Unit tests for VectorStoreService (Phase 5C).
Covers:
1. FAISS index creation
2. Vector insertion
3. Vector retrieval by ID
4. Duplicate prevention (content_hash matching)
5. Vector updates (content_hash change)
6. Vector deletion
7. Repository isolation (multi-repo safety)
8. Incorrect dimensions rejection
9. NaN and Infinity rejection
10. Persistence after restart (index + SQLite reload)
11. SQLite metadata consistency
12. Multiple repositories coexistence
13. Different embedding models isolation
14. Empty input handling
"""
import math
import shutil
import tempfile
from pathlib import Path
from typing import List

import numpy as np
import pytest

from app.models.repository import ChunkEmbedding, CodeChunk
from app.services.vector_store_service import (
    VectorStoreService,
    VectorValidationError,
)


@pytest.fixture
def temp_store_dir():
    """Create and tear down a temporary directory for vector storage."""
    d = tempfile.mkdtemp(prefix="test_drishti_vector_store_")
    yield d
    shutil.rmtree(d, ignore_errors=True)


def make_dummy_chunk(
    chunk_id: str,
    file_path: str = "src/main.py",
    content: str = "def foo(): pass",
    content_hash: str = "hash123",
    repo_owner: str = "test-owner",
    repo_name: str = "test-repo",
    repo_ref: str = "main",
) -> CodeChunk:
    return CodeChunk(
        chunk_id=chunk_id,
        chunk_type="function",
        symbol_name="foo",
        file_path=file_path,
        start_line=1,
        end_line=2,
        source_code=content,
        language="python",
        content_hash=content_hash,
        repo_owner=repo_owner,
        repo_name=repo_name,
        repo_ref=repo_ref,
    )


def make_dummy_embedding(chunk_id: str, dim: int = 768, seed: int = 42, model_name: str = "jinaai/jina-embeddings-v2-base-code") -> ChunkEmbedding:
    rng = np.random.RandomState(seed)
    vec = rng.randn(dim).astype(np.float32)
    vec /= np.linalg.norm(vec)
    return ChunkEmbedding(
        chunk_id=chunk_id,
        file_path="src/main.py",
        chunk_type="function",
        symbol_name="foo",
        parent_symbol=None,
        start_line=1,
        end_line=2,
        language="python",
        content_hash=f"hash_{chunk_id}",
        embedding=vec.tolist(),
        model_name=model_name,
        dimensions=dim,
    )


class TestVectorStoreService:

    # 1. FAISS index creation
    def test_faiss_index_creation(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        index = service.get_or_create_index("ownerA", "repoA")
        assert index is not None
        assert index.ntotal == 0
        assert index.d == 768

    # 2. Vector insertion
    @pytest.mark.asyncio
    async def test_vector_insertion(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        chunk = make_dummy_chunk("chk_1", content_hash="hash_chk_1")
        emb = make_dummy_embedding("chk_1", dim=768)

        stats = await service.store_vectors("ownerA", "repoA", "main", [emb], [chunk])
        assert stats.new_vectors_inserted == 1
        assert stats.existing_vectors_updated == 0
        assert stats.unchanged_vectors_skipped == 0
        assert stats.failed_vectors == 0
        assert stats.total_vectors_stored == 1

        index = service.get_or_create_index("ownerA", "repoA")
        assert index.ntotal == 1

    # 3. Vector retrieval by ID
    @pytest.mark.asyncio
    async def test_vector_retrieval(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        chunk = make_dummy_chunk("chk_1", content_hash="hash_chk_1")
        emb = make_dummy_embedding("chk_1", dim=768)

        await service.store_vectors("ownerA", "repoA", "main", [emb], [chunk])

        # Retrieve metadata to find vector_id
        meta = service.get_metadata_by_id(1)
        assert meta is not None
        assert meta["chunk_id"] == "chk_1"
        assert meta["content_hash"] == "hash_chk_1"

        # Retrieve reconstructed vector
        vec = service.get_vector_by_id("ownerA", "repoA", 1)
        assert vec is not None
        assert vec.shape == (768,)
        assert np.allclose(vec, np.array(emb.embedding, dtype=np.float32), atol=1e-5)

    # 4. Duplicate prevention (unchanged content_hash)
    @pytest.mark.asyncio
    async def test_duplicate_prevention(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        chunk = make_dummy_chunk("chk_1", content_hash="hash_chk_1")
        emb = make_dummy_embedding("chk_1", dim=768)

        # First insert
        stats1 = await service.store_vectors("ownerA", "repoA", "main", [emb], [chunk])
        assert stats1.new_vectors_inserted == 1

        # Second insert with identical chunk
        stats2 = await service.store_vectors("ownerA", "repoA", "main", [emb], [chunk])
        assert stats2.new_vectors_inserted == 0
        assert stats2.existing_vectors_updated == 0
        assert stats2.unchanged_vectors_skipped == 1
        assert stats2.total_vectors_stored == 1

    # 5. Vector updates (modified content_hash)
    @pytest.mark.asyncio
    async def test_vector_update_on_code_change(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        chunk1 = make_dummy_chunk("chk_1", content="version 1", content_hash="hash_v1")
        emb1 = make_dummy_embedding("chk_1", dim=768, seed=1)

        await service.store_vectors("ownerA", "repoA", "main", [emb1], [chunk1])

        # Updated chunk with new hash and new embedding
        chunk2 = make_dummy_chunk("chk_1", content="version 2", content_hash="hash_v2")
        emb2 = make_dummy_embedding("chk_1", dim=768, seed=2)

        stats = await service.store_vectors("ownerA", "repoA", "main", [emb2], [chunk2])
        assert stats.new_vectors_inserted == 0
        assert stats.existing_vectors_updated == 1
        assert stats.unchanged_vectors_skipped == 0
        assert stats.total_vectors_stored == 1

        # Check reconstructed vector matches version 2
        vec = service.get_vector_by_id("ownerA", "repoA", 1)
        assert np.allclose(vec, np.array(emb2.embedding, dtype=np.float32), atol=1e-5)

    # 6. Vector deletion
    @pytest.mark.asyncio
    async def test_vector_deletion(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        chunk = make_dummy_chunk("chk_1", content_hash="hash_chk_1")
        emb = make_dummy_embedding("chk_1", dim=768)

        await service.store_vectors("ownerA", "repoA", "main", [emb], [chunk])
        assert service.get_or_create_index("ownerA", "repoA").ntotal == 1

        deleted = service.delete_repository_vectors("ownerA", "repoA")
        assert deleted == 1

        # Check index is reset
        index = service.get_or_create_index("ownerA", "repoA")
        assert index.ntotal == 0
        assert service.get_metadata_by_id(1) is None

    # 7. Repository isolation
    @pytest.mark.asyncio
    async def test_repository_isolation(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)

        chunkA = make_dummy_chunk("chk_1", repo_owner="ownerA", repo_name="repoA", content_hash="hashA")
        embA = make_dummy_embedding("chk_1", dim=768, seed=10)

        chunkB = make_dummy_chunk("chk_1", repo_owner="ownerB", repo_name="repoB", content_hash="hashB")
        embB = make_dummy_embedding("chk_1", dim=768, seed=20)

        await service.store_vectors("ownerA", "repoA", "main", [embA], [chunkA])
        await service.store_vectors("ownerB", "repoB", "main", [embB], [chunkB])

        indexA = service.get_or_create_index("ownerA", "repoA")
        indexB = service.get_or_create_index("ownerB", "repoB")

        assert indexA.ntotal == 1
        assert indexB.ntotal == 1

        # Deleting repoA must NOT affect repoB
        service.delete_repository_vectors("ownerA", "repoA")
        assert service.get_or_create_index("ownerA", "repoA").ntotal == 0
        assert service.get_or_create_index("ownerB", "repoB").ntotal == 1

    # 8. Incorrect dimensions rejection
    def test_dimension_validation_rejection(self, temp_store_dir):
        with pytest.raises(VectorValidationError, match="Expected 768 dimensions"):
            VectorStoreService.validate_vector([0.1, 0.2, 0.3], expected_dim=768)

    # 9. NaN and Infinity rejection
    def test_nan_and_infinity_rejection(self, temp_store_dir):
        # NaN
        bad_nan = [0.0] * 768
        bad_nan[5] = float("nan")
        with pytest.raises(VectorValidationError, match="NaN"):
            VectorStoreService.validate_vector(bad_nan, expected_dim=768)

        # Infinity
        bad_inf = [0.0] * 768
        bad_inf[10] = float("inf")
        with pytest.raises(VectorValidationError, match="Infinite"):
            VectorStoreService.validate_vector(bad_inf, expected_dim=768)

        # -Infinity
        bad_ninf = [0.0] * 768
        bad_ninf[15] = float("-inf")
        with pytest.raises(VectorValidationError, match="Infinite"):
            VectorStoreService.validate_vector(bad_ninf, expected_dim=768)

        # Non-numeric type
        with pytest.raises(VectorValidationError):
            VectorStoreService.validate_vector(["abc"] * 768, expected_dim=768)

    # 10. Persistence after restart
    @pytest.mark.asyncio
    async def test_persistence_after_restart(self, temp_store_dir):
        # Instance 1: Store vector
        service1 = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        chunk = make_dummy_chunk("chk_persist", content_hash="hash_persist")
        emb = make_dummy_embedding("chk_persist", dim=768, seed=99)
        await service1.store_vectors("ownerA", "repoA", "main", [emb], [chunk])

        # Instance 2: Reload from same storage_dir (simulating process restart)
        service2 = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        index2 = service2.get_or_create_index("ownerA", "repoA")
        assert index2.ntotal == 1

        rec = service2.get_vector_by_id("ownerA", "repoA", 1)
        assert rec is not None
        assert np.allclose(rec, np.array(emb.embedding, dtype=np.float32), atol=1e-5)

        meta = service2.get_metadata_by_id(1)
        assert meta["chunk_id"] == "chk_persist"

    # 11. SQLite metadata consistency
    @pytest.mark.asyncio
    async def test_metadata_consistency(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        chunks = [
            make_dummy_chunk(f"chk_{i}", content_hash=f"hash_{i}")
            for i in range(5)
        ]
        embs = [
            make_dummy_embedding(f"chk_{i}", dim=768, seed=i)
            for i in range(5)
        ]
        stats = await service.store_vectors("ownerA", "repoA", "main", embs, chunks)
        assert stats.new_vectors_inserted == 5

        # Check all 5 metadata entries exist with correct chunk_ids
        for i in range(1, 6):
            meta = service.get_metadata_by_id(i)
            assert meta is not None
            assert meta["chunk_id"] == f"chk_{i - 1}"
            assert meta["repo_owner"] == "ownerA"
            assert meta["repo_name"] == "repoA"

    # 12. Multiple repositories coexistence
    @pytest.mark.asyncio
    async def test_multiple_repositories_coexistence(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)

        for r in ["repo1", "repo2", "repo3"]:
            c = make_dummy_chunk(f"chk_{r}", repo_name=r, content_hash=f"hash_{r}")
            e = make_dummy_embedding(f"chk_{r}", dim=768)
            await service.store_vectors("org", r, "main", [e], [c])

        stats = service.get_stats()
        assert stats.total_vectors == 3
        assert stats.repository_count == 3
        repo_ids = {repo.repository_identifier for repo in stats.repositories}
        assert repo_ids == {"org/repo1", "org/repo2", "org/repo3"}

    # 13. Different embedding models isolation
    @pytest.mark.asyncio
    async def test_different_embedding_models_isolation(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        chunk = make_dummy_chunk("chk_1", content_hash="hash_chk_1")

        emb_model1 = make_dummy_embedding("chk_1", dim=768, model_name="model-alpha")
        await service.store_vectors("ownerA", "repoA", "main", [emb_model1], [chunk], model_name="model-alpha")

        emb_model2 = make_dummy_embedding("chk_1", dim=768, model_name="model-beta")
        await service.store_vectors("ownerA", "repoA", "main", [emb_model2], [chunk], model_name="model-beta")

        idx_alpha = service.get_or_create_index("ownerA", "repoA", model_name="model-alpha")
        idx_beta = service.get_or_create_index("ownerA", "repoA", model_name="model-beta")

        assert idx_alpha.ntotal == 1
        assert idx_beta.ntotal == 1

    # 14. Empty input handling
    @pytest.mark.asyncio
    async def test_empty_input_handling(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        stats = await service.store_vectors("ownerA", "repoA", "main", [], [])
        assert stats.total_chunks == 0
        assert stats.new_vectors_inserted == 0
        assert stats.total_vectors_stored == 0

    # 15. Safe migration on legacy database missing source_code column (Phase 6A)
    def test_schema_migration_adds_source_code_column(self, temp_store_dir):
        import sqlite3
        db_path = Path(temp_store_dir) / "metadata.db"

        # Create a legacy table without source_code
        with sqlite3.connect(db_path) as conn:
            conn.execute("""
                CREATE TABLE vector_metadata (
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
            """)
            conn.commit()

        # Initialize service on this directory -> should safely run ALTER TABLE
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)
        with service._get_connection() as conn:
            cur = conn.cursor()
            cur.execute("PRAGMA table_info(vector_metadata);")
            cols = [col["name"] for col in cur.fetchall()]
            assert "source_code" in cols

    # 16. Smart backfill of source_code on unchanged content_hash (Phase 6A)
    @pytest.mark.asyncio
    async def test_backfill_source_code_on_unchanged_hash(self, temp_store_dir):
        service = VectorStoreService(storage_dir=temp_store_dir, dimension=768)

        # Chunk without source_code initially
        chunk1 = make_dummy_chunk("chk_1", content="", content_hash="hash_same")
        emb1 = make_dummy_embedding("chk_1", dim=768)
        await service.store_vectors("ownerA", "repoA", "main", [emb1], [chunk1])

        meta1 = service.get_metadata_by_id(1)
        assert meta1["source_code"] == ""

        # Same content_hash, but now incoming chunk has source_code
        chunk2 = make_dummy_chunk("chk_1", content="def foo():\n    return 'backfilled'", content_hash="hash_same")
        emb2 = make_dummy_embedding("chk_1", dim=768)
        stats2 = await service.store_vectors("ownerA", "repoA", "main", [emb2], [chunk2])

        assert stats2.unchanged_vectors_skipped == 1
        meta2 = service.get_metadata_by_id(1)
        assert meta2["source_code"] == "def foo():\n    return 'backfilled'"

