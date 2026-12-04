'use client';

import React, { useState, useMemo } from 'react';
import {
  Search,
  X,
  ChevronDown,
  ChevronRight,
  Hash,
  FileCode,
  Copy,
  Check,
  Cpu,
  Database,
  Clock,
  Layers,
} from 'lucide-react';
import { EmbedRepoResponse } from '@/types';

interface CodeEmbeddingViewProps {
  data: EmbedRepoResponse;
  onClose: () => void;
  onSelectFile?: (filePath: string) => void;
}

export const CodeEmbeddingView: React.FC<CodeEmbeddingViewProps> = ({
  data,
  onClose,
  onSelectFile,
}) => {
  const { stats, embeddings, owner, repo, ref } = data;

  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [expandedEmbs, setExpandedEmbs] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const toggleEmb = (id: string) => {
    setExpandedEmbs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const chunkTypes = useMemo(() => {
    const types = new Set<string>();
    embeddings.forEach((e) => types.add(e.chunk_type));
    return Array.from(types).sort();
  }, [embeddings]);

  const filteredEmbeddings = useMemo(() => {
    const q = search.toLowerCase().trim();
    return embeddings.filter((e) => {
      const matchesType = selectedType === 'all' || e.chunk_type === selectedType;
      const matchesQuery =
        !q ||
        e.file_path.toLowerCase().includes(q) ||
        (e.symbol_name && e.symbol_name.toLowerCase().includes(q)) ||
        (e.parent_symbol && e.parent_symbol.toLowerCase().includes(q)) ||
        e.chunk_id.toLowerCase().includes(q) ||
        e.language.toLowerCase().includes(q);
      return matchesType && matchesQuery;
    });
  }, [embeddings, selectedType, search]);

  const cacheRate = useMemo(() => {
    const total = stats.cache_hits + stats.cache_misses;
    if (total === 0) return 0;
    return Math.round((stats.cache_hits / total) * 100);
  }, [stats.cache_hits, stats.cache_misses]);

  const getTypeBadgeStyle = (type: string) => {
    switch (type.toLowerCase()) {
      case 'function':
        return 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/50';
      case 'method':
        return 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700';
      case 'class':
      case 'struct':
        return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/50';
      case 'interface':
      case 'type':
      case 'enum':
        return 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700';
      case 'import':
        return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50';
      case 'file_fallback':
      default:
        return 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700';
    }
  };

  return (
    <div className="bg-zinc-50 dark:bg-zinc-900/50 overflow-hidden flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-100 dark:bg-zinc-900/80">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center">
            <Cpu className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">Local Code Embeddings</h3>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 font-mono">
              {owner}/{repo} @ {ref} &middot; {stats.successful_embeddings} embedded vectors
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
          title="Close Embeddings Inspector"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Model & Cache Performance Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 bg-white dark:bg-zinc-950/50 border-b border-zinc-200 dark:border-zinc-800 text-xs font-mono">
        {/* Model Identifier */}
        <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800/60 flex flex-col justify-between">
          <span className="text-[10px] uppercase font-semibold text-zinc-600 dark:text-zinc-400 flex items-center gap-1">
            <Cpu className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> Model
          </span>
          <div className="text-xs font-bold text-zinc-950 dark:text-zinc-100 truncate" title={stats.model_name}>
            {stats.model_name.split('/').pop()}
          </div>
        </div>

        {/* Vector Dimensionality */}
        <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800/60 flex flex-col justify-between">
          <span className="text-[10px] uppercase font-semibold text-zinc-600 dark:text-zinc-400 flex items-center gap-1">
            <Database className="w-3 h-3 text-zinc-700 dark:text-zinc-300" /> Dimensions
          </span>
          <div className="text-base font-bold text-zinc-700 dark:text-zinc-300">
            {stats.embedding_dimensions}-D <span className="text-[10px] text-zinc-600 dark:text-zinc-400 font-normal">Norm</span>
          </div>
        </div>

        {/* Success / Total Chunks */}
        <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800/60 flex flex-col justify-between">
          <span className="text-[10px] uppercase font-semibold text-zinc-600 dark:text-zinc-400 flex items-center gap-1">
            <Layers className="w-3 h-3 text-zinc-700 dark:text-zinc-300" /> Embedded / Total
          </span>
          <div className="text-base font-bold text-zinc-950 dark:text-white">
            {stats.successful_embeddings} <span className="text-xs text-zinc-500">/ {stats.total_chunks}</span>
          </div>
        </div>

        {/* Cache Performance */}
        <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800/60 flex flex-col justify-between">
          <span className="text-[10px] uppercase font-semibold text-zinc-600 dark:text-zinc-400">
            Cache ({cacheRate}% hit)
          </span>
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <span className="text-emerald-600 dark:text-emerald-400">{stats.cache_hits} hits</span>
            <span className="text-zinc-600">&middot;</span>
            <span className="text-amber-600 dark:text-amber-400">{stats.cache_misses} miss</span>
          </div>
        </div>

        {/* Processing Time */}
        <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800/60 flex flex-col justify-between col-span-2 sm:col-span-1">
          <span className="text-[10px] uppercase font-semibold text-zinc-600 dark:text-zinc-400 flex items-center gap-1">
            <Clock className="w-3 h-3 text-zinc-700 dark:text-zinc-300" /> Inference Time
          </span>
          <div className="text-base font-bold text-zinc-950 dark:text-zinc-100">
            {stats.processing_time_ms} ms
          </div>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter embeddings by symbol, file path, or chunk ID..."
            className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-950 dark:text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/70 font-mono"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            onClick={() => setSelectedType('all')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
              selectedType === 'all'
                ? 'bg-emerald-600 text-zinc-950 dark:text-white'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-700'
            }`}
          >
            All ({embeddings.length})
          </button>
          {chunkTypes.map((type) => (
            <button
              key={type}
              onClick={() => setSelectedType(type)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-colors ${
                selectedType === type
                  ? 'bg-emerald-600 text-zinc-950 dark:text-white'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-700'
              }`}
            >
              {type}
            </button>
          ))}
        </div>
      </div>

      {/* Embeddings Vector List */}
      <div className="max-h-[500px] overflow-y-auto divide-y divide-zinc-800/60 p-2 space-y-1">
        {filteredEmbeddings.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500 font-mono">
            No embedding vectors match the current filters.
          </div>
        ) : (
          filteredEmbeddings.map((emb) => {
            const isExpanded = !!expandedEmbs[emb.chunk_id];
            const sampleVec = emb.embedding.slice(0, 8);

            return (
              <div
                key={emb.chunk_id}
                className="rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800/80 hover:border-zinc-700 transition-colors overflow-hidden"
              >
                <div
                  onClick={() => toggleEmb(emb.chunk_id)}
                  className="p-3 flex items-center justify-between cursor-pointer select-none gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button className="text-zinc-500 hover:text-zinc-300 shrink-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </button>

                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border shrink-0 ${getTypeBadgeStyle(
                        emb.chunk_type
                      )}`}
                    >
                      {emb.chunk_type}
                    </span>

                    <div className="min-w-0 flex items-center gap-2">
                      {emb.symbol_name ? (
                        <span className="text-xs font-semibold text-zinc-950 dark:text-white font-mono truncate">
                          {emb.parent_symbol ? `${emb.parent_symbol}.` : ''}
                          {emb.symbol_name}
                        </span>
                      ) : (
                        <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400 italic">
                          {emb.chunk_type} block
                        </span>
                      )}

                      <span className="text-[11px] text-zinc-500 font-mono truncate">
                        {emb.file_path}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-900/50">
                      {emb.dimensions}-D
                    </span>

                    <span className="text-[10px] font-mono text-zinc-500 bg-zinc-100 dark:bg-zinc-900 px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800">
                      L{emb.start_line}&ndash;{emb.end_line}
                    </span>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-zinc-200 dark:border-zinc-800/80 bg-zinc-50 dark:bg-zinc-950 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900/70 p-2 rounded-md border border-zinc-800/50">
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1 text-zinc-700 dark:text-zinc-300">
                          <Hash className="w-3 h-3 text-zinc-500" />
                          ID: <span className="text-emerald-700 dark:text-emerald-300">{emb.chunk_id}</span>
                        </span>
                        <span>
                          Hash:{' '}
                          <span className="text-zinc-600 dark:text-zinc-400">{emb.content_hash.slice(0, 16)}...</span>
                        </span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">L2 Normalized</span>
                      </div>

                      <div className="flex items-center gap-2">
                        {onSelectFile && (
                          <button
                            onClick={() => onSelectFile(emb.file_path)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-200 transition-colors"
                          >
                            <FileCode className="w-3 h-3" />
                            <span>View File</span>
                          </button>
                        )}
                        <button
                          onClick={() => copyToClipboard(JSON.stringify(emb.embedding), emb.chunk_id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-200 transition-colors"
                        >
                          {copiedId === emb.chunk_id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              <span className="text-emerald-600 dark:text-emerald-400">Copied Vector</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy Vector</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Vector Preview */}
                    <div className="rounded-lg bg-zinc-100 dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 p-2.5">
                      <div className="flex items-center justify-between mb-1.5 text-[10px] font-mono text-zinc-600 dark:text-zinc-400">
                        <span>Vector Dimensions: 1 .. {emb.dimensions}</span>
                        <span>Showing first {sampleVec.length} components</span>
                      </div>
                      <div className="bg-white dark:bg-black/50 p-2 rounded border border-zinc-200 dark:border-zinc-800/80 font-mono text-xs text-emerald-700 dark:text-emerald-300/90 overflow-x-auto whitespace-pre">
                        [
                        {sampleVec.map((v) => v.toFixed(6)).join(', ')}
                        , ... +{emb.dimensions - sampleVec.length} dimensions]
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

