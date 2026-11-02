'use client';

import React, { useState, useMemo } from 'react';
import {
  Layers,
  Search,
  X,
  ChevronDown,
  ChevronRight,
  Hash,
  FileCode,
  Copy,
  Check,
} from 'lucide-react';
import { ChunkRepoResponse } from '@/types';

interface CodeChunkingViewProps {
  data: ChunkRepoResponse;
  onClose: () => void;
  onSelectFile?: (filePath: string) => void;
}

export const CodeChunkingView: React.FC<CodeChunkingViewProps> = ({
  data,
  onClose,
  onSelectFile,
}) => {
  const { summary, chunks, owner, repo, ref, total_files_analyzed } = data;

  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [expandedChunks, setExpandedChunks] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const toggleChunk = (id: string) => {
    setExpandedChunks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const chunkTypes = useMemo(() => {
    const types = new Set<string>();
    chunks.forEach((c) => types.add(c.chunk_type));
    return Array.from(types).sort();
  }, [chunks]);

  const filteredChunks = useMemo(() => {
    const q = search.toLowerCase().trim();
    return chunks.filter((c) => {
      const matchesType = selectedType === 'all' || c.chunk_type === selectedType;
      const matchesQuery =
        !q ||
        c.file_path.toLowerCase().includes(q) ||
        (c.symbol_name && c.symbol_name.toLowerCase().includes(q)) ||
        (c.parent_symbol && c.parent_symbol.toLowerCase().includes(q)) ||
        c.chunk_id.toLowerCase().includes(q) ||
        c.language.toLowerCase().includes(q);
      return matchesType && matchesQuery;
    });
  }, [chunks, selectedType, search]);

  const getTypeBadgeStyle = (type: string) => {
    switch (type.toLowerCase()) {
      case 'function':
        return 'bg-blue-950/60 text-blue-300 border-blue-800/50';
      case 'method':
        return 'bg-cyan-950/60 text-cyan-300 border-cyan-800/50';
      case 'class':
      case 'struct':
        return 'bg-amber-950/60 text-amber-300 border-amber-800/50';
      case 'interface':
      case 'type':
      case 'enum':
        return 'bg-purple-950/60 text-purple-300 border-purple-800/50';
      case 'import':
        return 'bg-emerald-950/60 text-emerald-300 border-emerald-800/50';
      case 'file_fallback':
      default:
        return 'bg-slate-800 text-slate-300 border-slate-700';
    }
  };

  return (
    <div className="rounded-xl bg-slate-900 border border-slate-800 shadow-xl overflow-hidden flex flex-col my-4">
      {/* Header */}
      <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
            <Layers className="w-4 h-4 text-indigo-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-white">Intelligent Code Chunks</h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-indigo-950/80 text-indigo-300 border border-indigo-800/50">
                Phase 5A
              </span>
            </div>
            <p className="text-xs text-slate-400 font-mono">
              {owner}/{repo} @ {ref} &middot; {total_files_analyzed} files analyzed
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          title="Close Chunk Inspector"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-slate-950/50 border-b border-slate-800">
        <div className="px-3 py-2 rounded-lg bg-slate-900/70 border border-slate-800/60">
          <span className="text-[10px] uppercase font-semibold text-slate-400">Total Chunks</span>
          <div className="text-lg font-bold text-white font-mono">{summary.total_chunks}</div>
        </div>
        <div className="px-3 py-2 rounded-lg bg-slate-900/70 border border-slate-800/60">
          <span className="text-[10px] uppercase font-semibold text-slate-400">Total Lines</span>
          <div className="text-lg font-bold text-slate-200 font-mono">{summary.total_lines}</div>
        </div>
        <div className="px-3 py-2 rounded-lg bg-slate-900/70 border border-slate-800/60">
          <span className="text-[10px] uppercase font-semibold text-slate-400">Avg Lines / Chunk</span>
          <div className="text-lg font-bold text-indigo-400 font-mono">{summary.avg_chunk_lines}</div>
        </div>
        <div className="px-3 py-2 rounded-lg bg-slate-900/70 border border-slate-800/60">
          <span className="text-[10px] uppercase font-semibold text-slate-400">Chunk Types</span>
          <div className="text-lg font-bold text-violet-400 font-mono">
            {Object.keys(summary.chunks_by_type).length}
          </div>
        </div>
      </div>

      {/* Controls Bar: Search & Type Filter */}
      <div className="p-3 border-b border-slate-800 bg-slate-900/40 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chunks by symbol, path, or ID..."
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/70 font-mono"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            onClick={() => setSelectedType('all')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
              selectedType === 'all'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'
            }`}
          >
            All ({chunks.length})
          </button>
          {chunkTypes.map((type) => (
            <button
              key={type}
              onClick={() => setSelectedType(type)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-colors ${
                selectedType === type
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'
              }`}
            >
              {type} ({summary.chunks_by_type[type] || 0})
            </button>
          ))}
        </div>
      </div>

      {/* Chunk List */}
      <div className="max-h-[500px] overflow-y-auto divide-y divide-slate-800/60 p-2 space-y-1">
        {filteredChunks.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 font-mono">
            No chunks match the current filters.
          </div>
        ) : (
          filteredChunks.map((chunk) => {
            const isExpanded = !!expandedChunks[chunk.chunk_id];
            const lineCount = chunk.end_line - chunk.start_line + 1;

            return (
              <div
                key={chunk.chunk_id}
                className="rounded-lg bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 transition-colors overflow-hidden"
              >
                {/* Chunk Card Header */}
                <div
                  onClick={() => toggleChunk(chunk.chunk_id)}
                  className="p-3 flex items-center justify-between cursor-pointer select-none gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button className="text-slate-500 hover:text-slate-300 shrink-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </button>

                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border shrink-0 ${getTypeBadgeStyle(
                        chunk.chunk_type
                      )}`}
                    >
                      {chunk.chunk_type}
                    </span>

                    <div className="min-w-0 flex items-center gap-2">
                      {chunk.symbol_name ? (
                        <span className="text-xs font-semibold text-white font-mono truncate">
                          {chunk.parent_symbol ? `${chunk.parent_symbol}.` : ''}
                          {chunk.symbol_name}
                        </span>
                      ) : (
                        <span className="text-xs font-mono text-slate-400 italic">
                          {chunk.chunk_type} block
                        </span>
                      )}

                      <span className="text-[11px] text-slate-500 font-mono truncate">
                        {chunk.file_path}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono text-slate-500 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                      L{chunk.start_line}&ndash;{chunk.end_line} ({lineCount} lines)
                    </span>

                    <span className="text-[10px] font-mono text-indigo-400 bg-indigo-950/50 px-2 py-0.5 rounded border border-indigo-900/50">
                      {chunk.language}
                    </span>
                  </div>
                </div>

                {/* Expanded Details */}
                {isExpanded && (
                  <div className="border-t border-slate-800/80 bg-slate-950 p-3 space-y-2.5">
                    {/* Metadata tags */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400 bg-slate-900/70 p-2 rounded-md border border-slate-800/50">
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1 text-slate-300">
                          <Hash className="w-3 h-3 text-slate-500" />
                          ID: <span className="text-indigo-300">{chunk.chunk_id}</span>
                        </span>
                        <span>
                          SHA-256:{' '}
                          <span className="text-slate-400">{chunk.content_hash.slice(0, 16)}...</span>
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {onSelectFile && (
                          <button
                            onClick={() => onSelectFile(chunk.file_path)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                          >
                            <FileCode className="w-3 h-3" />
                            <span>View File</span>
                          </button>
                        )}
                        <button
                          onClick={() => copyToClipboard(chunk.source_code, chunk.chunk_id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                        >
                          {copiedId === chunk.chunk_id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span className="text-emerald-400">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy Code</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Code Snippet Box */}
                    <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5 overflow-x-auto">
                      <pre className="text-xs font-mono text-slate-200 leading-relaxed">
                        {chunk.source_code}
                      </pre>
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
