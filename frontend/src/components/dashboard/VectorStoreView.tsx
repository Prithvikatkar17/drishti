'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Database,
  Layers,
  HardDrive,
  Cpu,
  Clock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
  Loader2,
  X,
  FileCheck,
} from 'lucide-react';
import { StoreVectorsResponse, VectorStatsResponse } from '@/types';

interface VectorStoreViewProps {
  owner: string;
  repo: string;
  repoUrl: string;
  onClose: () => void;
}

export const VectorStoreView: React.FC<VectorStoreViewProps> = ({
  owner,
  repo,
  repoUrl,
  onClose,
}) => {
  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

  const [stats, setStats] = useState<VectorStatsResponse | null>(null);
  const [storeResult, setStoreResult] = useState<StoreVectorsResponse | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(false);
  const [isStoring, setIsStoring] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fetchStats = useCallback(async () => {
    setIsLoadingStats(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/repositories/vector-stats?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`);
      if (!res.ok) {
        throw new Error(`Failed to fetch vector stats (${res.status})`);
      }
      const data = await res.json();
      setStats(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not fetch vector store stats';
      setError(msg);
    } finally {
      setIsLoadingStats(false);
    }
  }, [API_BASE, owner, repo]);

  useEffect(() => {
    let ignore = false;
    const loadInitialStats = async () => {
      try {
        const res = await fetch(
          `${API_BASE}/api/repositories/vector-stats?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (!ignore) {
          setStats(data);
        }
      } catch {
        // Handled silently for initial hydration
      }
    };
    loadInitialStats();
    return () => {
      ignore = true;
    };
  }, [API_BASE, owner, repo]);

  const handleStoreVectors = async () => {
    setIsStoring(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const res = await fetch(`${API_BASE}/api/repositories/store-vectors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: repoUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || `Vector storage failed (${res.status})`);
      }
      setStoreResult(data);
      setSuccessMessage(data.message || 'Vectors successfully indexed in FAISS and SQLite.');
      // Refresh global/repo stats
      await fetchStats();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Vector storage failed';
      setError(msg);
    } finally {
      setIsStoring(false);
    }
  };

  const handleDeleteVectors = async () => {
    if (!window.confirm(`Are you sure you want to delete stored vectors for ${owner}/${repo}?`)) {
      return;
    }
    setIsDeleting(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const res = await fetch(`${API_BASE}/api/repositories/vectors`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner, repo }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || `Failed to delete vectors (${res.status})`);
      }
      setStoreResult(null);
      setSuccessMessage(`Successfully deleted ${data.deleted_vectors} vectors.`);
      await fetchStats();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Deletion failed';
      setError(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const currentRepoInfo = stats?.repositories.find(
    (r) => r.owner.toLowerCase() === owner.toLowerCase() && r.repo.toLowerCase() === repo.toLowerCase()
  );

  return (
    <div className="bg-zinc-50 dark:bg-zinc-900/50 overflow-hidden flex flex-col animate-in fade-in duration-150">
      {/* Header */}
      <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-100 dark:bg-zinc-900/80">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center">
            <Database className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">Local FAISS Vector Storage</h3>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 font-mono">
              {owner}/{repo} &middot; Inner-Product Cosine Similarity
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchStats}
            disabled={isLoadingStats || isStoring}
            className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
            title="Refresh vector statistics"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingStats ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
            title="Close Vector Storage view"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Body */}
      <div className="p-5 space-y-4">
        {/* Alerts */}
        {error && (
          <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {successMessage && (
          <div className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Vector Store Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 mb-1">
              <HardDrive className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-300" />
              <span>Total Stored Vectors</span>
            </div>
            <div className="text-xl font-bold text-zinc-950 dark:text-white font-mono">
              {currentRepoInfo?.total_vectors ?? (storeResult ? storeResult.stats.total_vectors_stored : 0)}
            </div>
            <span className="text-[10px] text-zinc-500 font-mono">
              Global: {stats?.total_vectors ?? 0} vectors
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 mb-1">
              <Layers className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-300" />
              <span>Repository Count</span>
            </div>
            <div className="text-xl font-bold text-zinc-950 dark:text-white font-mono">
              {stats?.repository_count ?? 1}
            </div>
            <span className="text-[10px] text-zinc-500 font-mono">Isolated indexes</span>
          </div>

          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 mb-1">
              <Cpu className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Dimensions & Model</span>
            </div>
            <div className="text-sm font-bold text-zinc-950 dark:text-white font-mono truncate">
              {stats?.embedding_dimensions ?? 768}-D
            </div>
            <span className="text-[10px] text-zinc-600 dark:text-zinc-400 font-mono truncate block" title={stats?.model_name}>
              {stats?.model_name ? stats.model_name.split('/')[1] || stats.model_name : 'jina-v2-code'}
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 mb-1">
              <FileCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Storage Status</span>
            </div>
            <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 pt-0.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Ready & Persisted</span>
            </div>
            <span className="text-[10px] text-zinc-500 font-mono">FAISS + SQLite WAL</span>
          </div>
        </div>

        {/* Last Storage Operation Results */}
        {storeResult && (
          <div className="p-4 rounded-lg bg-zinc-50 dark:bg-zinc-950/40 border border-zinc-200 dark:border-zinc-800/80 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              <span className="flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-300" />
                Latest Indexing Operation Stats
              </span>
              <span className="text-zinc-600 dark:text-zinc-400 font-mono text-[11px] flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {storeResult.stats.processing_time_ms} ms
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2 rounded bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/60">
                <span className="text-zinc-600 dark:text-zinc-400 text-[11px] block">New Vectors Inserted</span>
                <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                  +{storeResult.stats.new_vectors_inserted}
                </span>
              </div>
              <div className="p-2 rounded bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/60">
                <span className="text-zinc-600 dark:text-zinc-400 text-[11px] block">Existing Updated</span>
                <span className="text-sm font-bold text-amber-600 dark:text-amber-400 font-mono">
                  {storeResult.stats.existing_vectors_updated}
                </span>
              </div>
              <div className="p-2 rounded bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/60">
                <span className="text-zinc-600 dark:text-zinc-400 text-[11px] block">Unchanged Skipped</span>
                <span className="text-sm font-bold text-zinc-600 dark:text-zinc-400 font-mono">
                  {storeResult.stats.unchanged_vectors_skipped}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-between pt-2">
          <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
            {currentRepoInfo?.last_updated ? (
              <span>Last updated: {new Date(currentRepoInfo.last_updated).toLocaleString()}</span>
            ) : (
              <span>No vectors stored for this repository yet.</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {currentRepoInfo && currentRepoInfo.total_vectors > 0 && (
              <button
                onClick={handleDeleteVectors}
                disabled={isDeleting || isStoring}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-900/60 bg-rose-950/40 hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-medium transition-colors"
                title="Clear vectors for this repository only"
              >
                {isDeleting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Clear Vectors</span>
              </button>
            )}

            <button
              onClick={handleStoreVectors}
              disabled={isStoring || isDeleting}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-zinc-100 hover:bg-white disabled:opacity-60 text-zinc-950 font-medium text-xs transition-colors shadow-sm"
              title="Chunk, embed, and store vectors into FAISS"
            >
              {isStoring ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Indexing Vectors...</span>
                </>
              ) : (
                <>
                  <Database className="w-3.5 h-3.5" />
                  <span>Store Vectors</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
