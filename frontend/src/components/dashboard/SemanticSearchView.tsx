'use client';

import React, { useState, useTransition } from 'react';
import {
  Search,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  FileCode,
  ExternalLink,
  Loader2,
  AlertCircle,
  Database,
  X,
  Code2,
  Clock,
  ArrowRight,
  Filter,
  Copy,
  Check,
} from 'lucide-react';
import { SearchRepoRequest, SearchRepoResponse, SearchResultItem } from '@/types';

interface SemanticSearchViewProps {
  owner: string;
  repo: string;
  repoUrl: string;
  onClose: () => void;
  onOpenVectorStore?: () => void;
  onSelectFile?: (filePath: string, lineRange?: { start: number; end: number }) => void;
}

const EXAMPLE_QUERIES = [
  'error handling and exception recovery',
  'authentication and bearer token validation',
  'database connection and query execution',
  'HTTP request routing and middleware',
];

const LANGUAGE_OPTIONS = [
  'All',
  'Python',
  'TypeScript',
  'JavaScript',
  'Java',
  'Go',
  'Rust',
  'C',
  'C++',
];

const TOP_K_OPTIONS = [5, 10, 20];

export const SemanticSearchView: React.FC<SemanticSearchViewProps> = ({
  owner,
  repo,
  repoUrl,
  onClose,
  onOpenVectorStore,
  onSelectFile,
}) => {
  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

  const [query, setQuery] = useState('');
  const [topK, setTopK] = useState<number>(10);
  const [minSimilarity, setMinSimilarity] = useState<number>(0.2);
  const [filePathFilter, setFilePathFilter] = useState('');
  const [languageFilter, setLanguageFilter] = useState('All');
  const [showFilters, setShowFilters] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [, startTransition] = useTransition();
  const [searchResponse, setSearchResponse] = useState<SearchRepoResponse | null>(null);
  const [isUnindexed, setIsUnindexed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedSnippets, setExpandedSnippets] = useState<Record<string, boolean>>({});
  const [copiedSnippetId, setCopiedSnippetId] = useState<string | null>(null);

  const toggleSnippet = (chunkId: string) => {
    setExpandedSnippets((prev) => ({
      ...prev,
      [chunkId]: !prev[chunkId],
    }));
  };

  const handleCopySnippet = (code: string, chunkId: string) => {
    navigator.clipboard.writeText(code).then(() => {
      setCopiedSnippetId(chunkId);
      setTimeout(() => setCopiedSnippetId(null), 2000);
    });
  };

  const handleSearch = async (searchQueryText?: string) => {
    const textToSearch = (searchQueryText ?? query).trim();
    if (!textToSearch) return;

    if (searchQueryText) {
      setQuery(searchQueryText);
    }

    setIsLoading(true);
    setError(null);
    setIsUnindexed(false);

    try {
      const payload: SearchRepoRequest = {
        url: repoUrl,
        query: textToSearch,
        top_k: topK,
        min_similarity: minSimilarity,
        file_path_filter: filePathFilter.trim() ? filePathFilter.trim() : null,
        language_filter: languageFilter !== 'All' ? languageFilter : null,
      };

      const res = await fetch(`${API_BASE}/api/repositories/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.status === 404) {
        setIsUnindexed(true);
        setSearchResponse(null);
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || `Search failed with status ${res.status}`);
      }

      startTransition(() => {
        setSearchResponse(data as SearchRepoResponse);
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Semantic search request failed';
      setError(msg);
      setSearchResponse(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSearch();
    }
  };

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
      default:
        return 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700';
    }
  };

  const formatSimilarity = (score: number) => {
    const pct = Math.max(0, Math.min(100, score * 100));
    return `${pct.toFixed(1)}%`;
  };

  return (
    <div className="bg-zinc-50 dark:bg-zinc-900/50 overflow-hidden flex flex-col animate-in fade-in duration-150">
      {/* Header */}
      <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-100 dark:bg-zinc-900/80">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-500/10 border border-teal-500/20 flex items-center justify-center">
            <Search className="w-4 h-4 text-teal-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">Semantic Code Search</h3>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Query code semantically with Jina embeddings and FAISS inner-product ranking ({owner}/{repo})
            </p>
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
          title="Close search panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Search Input Bar */}
      <div className="p-4 border-b border-zinc-200 dark:border-zinc-800/80 bg-zinc-50 dark:bg-zinc-950/40 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -tranzinc-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search code semantics, e.g. 'JWT token verification' or 'def handle_error'..."
              className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-700/80 text-sm text-zinc-900 dark:text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-teal-500/60 focus:ring-1 focus:ring-teal-500/40 transition-all font-mono"
              disabled={isLoading}
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -tranzinc-y-1/2 text-zinc-500 hover:text-zinc-300 text-xs"
              >
                Clear
              </button>
            )}
          </div>

          <button
            onClick={() => handleSearch()}
            disabled={isLoading || !query.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-zinc-950 dark:text-white dark:text-zinc-950 disabled:opacity-50 font-medium text-xs transition-colors shadow-sm shrink-0"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Searching...</span>
              </>
            ) : (
              <>
                <Search className="w-3.5 h-3.5" />
                <span>Search</span>
              </>
            )}
          </button>

          <button
            onClick={() => setShowFilters((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs font-medium transition-colors shrink-0 ${
              showFilters || filePathFilter || languageFilter !== 'All' || minSimilarity > 0.2 || topK !== 10
                ? 'bg-teal-950/70 text-teal-300 border-teal-800/60'
                : 'bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
            }`}
            title="Toggle search filters"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
            {showFilters ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {/* Collapsible Filter Bar */}
        {showFilters && (
          <div className="p-3.5 rounded-lg bg-zinc-100 dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs animate-in fade-in duration-100">
            {/* Top K */}
            <div className="space-y-1">
              <label className="text-zinc-600 dark:text-zinc-400 font-mono text-[11px] flex items-center justify-between">
                <span>Top Results:</span>
                <span className="text-teal-400 font-semibold">{topK}</span>
              </label>
              <div className="flex gap-1.5">
                {TOP_K_OPTIONS.map((k) => (
                  <button
                    key={k}
                    onClick={() => setTopK(k)}
                    className={`flex-1 py-1 rounded text-xs font-mono border transition-colors ${
                      topK === k
                        ? 'bg-teal-950/80 text-teal-300 border-teal-700/60 font-semibold'
                        : 'bg-zinc-50 dark:bg-zinc-950/60 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>

            {/* Min Similarity */}
            <div className="space-y-1">
              <label className="text-zinc-600 dark:text-zinc-400 font-mono text-[11px] flex items-center justify-between">
                <span>Min Similarity:</span>
                <span className="text-teal-400 font-semibold">{minSimilarity.toFixed(2)}</span>
              </label>
              <input
                type="range"
                min="0.0"
                max="0.9"
                step="0.05"
                value={minSimilarity}
                onChange={(e) => setMinSimilarity(parseFloat(e.target.value))}
                className="w-full accent-teal-500 cursor-pointer h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-lg"
              />
            </div>

            {/* Language Filter */}
            <div className="space-y-1">
              <label className="text-zinc-600 dark:text-zinc-400 font-mono text-[11px]">Language:</label>
              <select
                value={languageFilter}
                onChange={(e) => setLanguageFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-200 text-xs font-mono focus:outline-none focus:border-teal-500/60"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            {/* File Path Substring */}
            <div className="space-y-1">
              <label className="text-zinc-600 dark:text-zinc-400 font-mono text-[11px]">Path Substring:</label>
              <input
                type="text"
                value={filePathFilter}
                onChange={(e) => setFilePathFilter(e.target.value)}
                placeholder="e.g. src/ or backend/"
                className="w-full px-2.5 py-1 rounded bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-200 text-xs font-mono placeholder-zinc-600 focus:outline-none focus:border-teal-500/60"
              />
            </div>
          </div>
        )}

        {/* Example Queries Pill Bar (when idle or without results) */}
        {!searchResponse && !isLoading && !isUnindexed && (
          <div className="flex items-center gap-2 flex-wrap pt-1">
            <span className="text-[11px] text-zinc-500 font-mono flex items-center gap-1">
              <Search className="w-3 h-3 text-zinc-700 dark:text-zinc-300" /> Suggested queries:
            </span>
            {EXAMPLE_QUERIES.map((eq) => (
              <button
                key={eq}
                onClick={() => handleSearch(eq)}
                className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-teal-300 border border-zinc-200 dark:border-zinc-800 transition-colors"
              >
                &ldquo;{eq}&rdquo;
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="p-4 space-y-4">
        {/* Loading State */}
        {isLoading && (
          <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-teal-500/10 border border-teal-500/20 flex items-center justify-center animate-pulse">
              <Loader2 className="w-5 h-5 text-teal-400 animate-spin" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-200">
                Embedding query & searching FAISS index...
              </p>
              <p className="text-xs text-zinc-500 font-mono">
                Model: jinaai/jina-embeddings-v2-base-code • Inner Product Ranking
              </p>
            </div>
          </div>
        )}

        {/* Error Notice */}
        {error && (
          <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError(null)} className="text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Unindexed Repository State */}
        {isUnindexed && !isLoading && (
          <div className="py-8 px-6 rounded-lg bg-amber-950/20 border border-amber-800/40 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mx-auto">
              <Database className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h4 className="text-sm font-semibold text-amber-200">Repository Not Indexed</h4>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Vectors have not been indexed for <span className="font-mono text-zinc-700 dark:text-zinc-300">{owner}/{repo}</span> yet.
                Generate and store FAISS embeddings first to enable fast semantic code similarity search.
              </p>
            </div>
            {onOpenVectorStore && (
              <button
                onClick={onOpenVectorStore}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-zinc-950 dark:text-white font-medium text-xs transition-colors shadow-sm"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Go to Vector Store</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Empty Results State */}
        {searchResponse && searchResponse.results.length === 0 && !isLoading && (
          <div className="py-10 text-center space-y-2">
            <div className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mx-auto text-zinc-500">
              <Filter className="w-4 h-4" />
            </div>
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No matching code chunks found</p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              No code chunks met the similarity threshold (min_similarity = {minSimilarity}).
              Try lowering the similarity threshold or removing language and path filters.
            </p>
          </div>
        )}

        {/* Results List */}
        {searchResponse && searchResponse.results.length > 0 && !isLoading && (
          <div className="space-y-3">
            {/* Results Header */}
            <div className="flex items-center justify-between text-xs font-mono text-zinc-600 dark:text-zinc-400 pb-2 border-b border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <span className="text-zinc-900 dark:text-zinc-200 font-semibold">{searchResponse.total_results}</span>
                <span>matches for</span>
                <span className="text-teal-300 font-medium">&ldquo;{searchResponse.query}&rdquo;</span>
              </div>
              <div className="flex items-center gap-1.5 text-zinc-500">
                <Clock className="w-3.5 h-3.5" />
                <span>{searchResponse.processing_time_ms} ms</span>
              </div>
            </div>

            {/* Result Cards */}
            <div className="space-y-2.5">
              {searchResponse.results.map((item: SearchResultItem, idx: number) => {
                const scorePct = Math.max(0, Math.min(100, item.similarity_score * 100));

                return (
                  <div
                    key={item.chunk_id || idx}
                    className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-700/80 transition-all space-y-2.5 group"
                  >
                    {/* Top Row: Rank, Symbol / Type, File Path, Actions */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        {/* Rank Badge */}
                        <span className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-mono font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700 shrink-0">
                          #{idx + 1}
                        </span>

                        {/* Symbol Name or Fallback */}
                        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-200 truncate">
                          <Code2 className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                          <span className="truncate">
                            {item.symbol_name || `${item.chunk_type} chunk`}
                          </span>
                          {item.parent && (
                            <span className="text-zinc-500 text-[11px] font-normal truncate">
                              in {item.parent}
                            </span>
                          )}
                        </div>

                        {/* Chunk Type Badge */}
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono border uppercase tracking-wider ${getTypeBadgeStyle(
                            item.chunk_type
                          )}`}
                        >
                          {item.chunk_type}
                        </span>

                        {/* Language Badge */}
                        {item.language && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-400 border border-zinc-700/60">
                            {item.language}
                          </span>
                        )}
                      </div>

                      {/* Right: Similarity Score & View File Action */}
                      <div className="flex items-center gap-3 shrink-0">
                        {/* Similarity Score Pill */}
                        <div className="flex items-center gap-2 font-mono text-xs">
                          <div className="w-16 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-teal-500 to-emerald-400 rounded-full"
                              style={{ width: `${scorePct}%` }}
                            />
                          </div>
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            {formatSimilarity(item.similarity_score)}
                          </span>
                        </div>

                        {/* View File Button */}
                        {onSelectFile && (
                          <button
                            onClick={() =>
                              onSelectFile(item.file_path, {
                                start: item.start_line,
                                end: item.end_line,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800/80 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white border border-zinc-300 dark:border-zinc-700 text-xs font-mono transition-colors"
                            title={`Open ${item.file_path} in Code Viewer`}
                          >
                            <FileCode className="w-3 h-3 text-zinc-600 dark:text-zinc-400" />
                            <span>View</span>
                            <ExternalLink className="w-2.5 h-2.5 text-zinc-500" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Coordinates: File Path and Line Range */}
                    <div className="flex items-center gap-2 text-xs font-mono text-zinc-600 dark:text-zinc-400 pl-7">
                      <span className="text-zinc-700 dark:text-zinc-300 truncate" title={item.file_path}>
                        {item.file_path}
                      </span>
                      <span className="text-zinc-600">•</span>
                      <span className="text-teal-400/90 shrink-0">
                        L{item.start_line}–L{item.end_line}
                      </span>
                      <span className="text-zinc-600">•</span>
                      <span className="text-zinc-500 text-[11px] truncate">
                        hash: {item.content_hash.slice(0, 8)}
                      </span>
                    </div>

                    {/* Source Code Snippet Preview (Phase 6A) */}
                    {item.source_code && item.source_code.trim() ? (
                      (() => {
                        const lines = item.source_code.split('\n');
                        const isExpanded = !!expandedSnippets[item.chunk_id || String(idx)];
                        const previewLines = isExpanded ? lines : lines.slice(0, 8);
                        const hasMore = lines.length > 8;

                        return (
                          <div className="pl-7 pt-1 space-y-1.5">
                            <div className="rounded-lg bg-zinc-50 dark:bg-[#09090B] border border-zinc-800/90 overflow-hidden">
                              {/* Snippet Header */}
                              <div className="flex items-center justify-between px-3 py-1.5 bg-white dark:bg-[#0F0F12] border-b border-zinc-200 dark:border-zinc-800/80 text-[11px] font-mono text-zinc-600 dark:text-zinc-400">
                                <span className="text-zinc-500">
                                  {lines.length} {lines.length === 1 ? 'line' : 'lines'} • {item.language || 'code'}
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    onClick={() => handleCopySnippet(item.source_code || '', item.chunk_id || String(idx))}
                                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800/80 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors text-[10px]"
                                    title="Copy code snippet to clipboard"
                                  >
                                    {copiedSnippetId === (item.chunk_id || String(idx)) ? (
                                      <>
                                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                        <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3 text-zinc-600 dark:text-zinc-400" />
                                        <span>Copy</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>

                              {/* Code with Line Numbers */}
                              <div className="flex text-xs font-mono leading-relaxed overflow-x-auto py-2">
                                <div
                                  className="select-none text-right pr-3 pl-3 text-zinc-600 border-r border-zinc-200 dark:border-zinc-800/70 shrink-0 min-w-[2.5rem]"
                                  aria-hidden="true"
                                >
                                  {previewLines.map((_, i) => (
                                    <div key={i}>{item.start_line + i}</div>
                                  ))}
                                </div>
                                <pre className="flex-1 pl-3 pr-4 text-zinc-700 dark:text-zinc-300 whitespace-pre leading-relaxed overflow-x-auto">
                                  <code>{previewLines.join('\n')}</code>
                                </pre>
                              </div>
                            </div>

                            {/* Expand / Collapse Button */}
                            {hasMore && (
                              <button
                                onClick={() => toggleSnippet(item.chunk_id || String(idx))}
                                className="inline-flex items-center gap-1 text-[11px] font-mono text-teal-400 hover:text-teal-300 transition-colors pt-0.5"
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp className="w-3 h-3" />
                                    <span>Show less ({lines.length - 8} lines hidden)</span>
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="w-3 h-3" />
                                    <span>Expand full snippet ({lines.length - 8} more lines)</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        );
                      })()
                    ) : (
                      <div className="pl-7 pt-0.5 text-[11px] font-mono text-zinc-600 italic">
                        Re-index in Vector Store to preview snippet
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
