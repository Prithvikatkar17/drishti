'use client';

import React, { useState, useMemo, useCallback } from 'react';
import {
  Star,
  GitFork,
  FolderGit2,
  Folder,
  ExternalLink,
  Search,
  Calendar,
  AlertCircle,
  X,
  FileText,
  Code2,
  Loader2,
  BrainCircuit,
  Layers,
  Sparkles,
  Database,
  SearchCode,
  MessageSquareCode,
} from 'lucide-react';
import { InspectRepoResponse, FilesResponse, AnalyzeRepoResponse, ChunkRepoResponse, EmbedRepoResponse } from '@/types';
import { CodeViewer } from './CodeViewer';
import { CodeIntelligenceView } from './CodeIntelligenceView';
import { CodeChunkingView } from './CodeChunkingView';
import { CodeEmbeddingView } from './CodeEmbeddingView';
import { VectorStoreView } from './VectorStoreView';
import { SemanticSearchView } from './SemanticSearchView';
import { AskRepoView } from './AskRepoView';
import { CodeExplanationModal } from './CodeExplanationModal';

interface InspectedRepositoryCardProps {
  data: InspectRepoResponse;
  onClear: () => void;
}

export const InspectedRepositoryCard: React.FC<InspectedRepositoryCardProps> = ({
  data,
  onClear,
}) => {
  const { metadata, structure } = data;
  const [fileSearch, setFileSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'files' | 'extensions'>('files');

  // Source code extraction state
  const [filesData, setFilesData] = useState<FilesResponse | null>(null);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);

  // AST parsing & code intelligence state
  const [intelligenceData, setIntelligenceData] = useState<AnalyzeRepoResponse | null>(null);
  const [isAnalyzingCode, setIsAnalyzingCode] = useState(false);
  const [intelligenceError, setIntelligenceError] = useState<string | null>(null);

  // AST code chunking state (Phase 5A)
  const [chunkData, setChunkData] = useState<ChunkRepoResponse | null>(null);
  const [isChunking, setIsChunking] = useState(false);
  const [chunkError, setChunkError] = useState<string | null>(null);

  // Local code embedding state (Phase 5B)
  const [embedData, setEmbedData] = useState<EmbedRepoResponse | null>(null);
  const [isEmbedding, setIsEmbedding] = useState(false);
  const [embedError, setEmbedError] = useState<string | null>(null);

  // FAISS vector store state (Phase 5C)
  const [showVectorStore, setShowVectorStore] = useState(false);

  // Semantic Code Search state (Phase 5D)
  const [showSemanticSearch, setShowSemanticSearch] = useState(false);

  // Repository Q&A (RAG) state (Phase 6B)
  const [showAskRepo, setShowAskRepo] = useState(false);

  // AI Code Explanation modal state (Phase 7B)
  const [explainTarget, setExplainTarget] = useState<{
    filePath: string;
    symbolName?: string;
  } | null>(null);

  const API_BASE =
    typeof window !== 'undefined'
      ? (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000')
      : 'http://localhost:8000';

  const handleAnalyzeIntelligence = useCallback(async () => {
    setIsAnalyzingCode(true);
    setIntelligenceError(null);
    try {
      const res = await fetch(`${API_BASE}/api/repositories/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: metadata.html_url }),
      });
      const json = await res.json();
      if (!res.ok) {
        setIntelligenceError(json.detail ?? `AST analysis failed (HTTP ${res.status})`);
      } else {
        setIntelligenceData(json as AnalyzeRepoResponse);
      }
    } catch {
      setIntelligenceError(
        `Could not reach DRISHTI backend at ${API_BASE}. Ensure uvicorn is running.`
      );
    } finally {
      setIsAnalyzingCode(false);
    }
  }, [API_BASE, metadata.html_url]);

  const handleChunkRepository = useCallback(async () => {
    setIsChunking(true);
    setChunkError(null);
    try {
      const res = await fetch(`${API_BASE}/api/repositories/chunk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: metadata.html_url }),
      });
      const json = await res.json();
      if (!res.ok) {
        setChunkError(json.detail ?? `Code chunking failed (HTTP ${res.status})`);
      } else {
        setChunkData(json as ChunkRepoResponse);
      }
    } catch {
      setChunkError(
        `Could not reach DRISHTI backend at ${API_BASE}. Ensure uvicorn is running.`
      );
    } finally {
      setIsChunking(false);
    }
  }, [API_BASE, metadata.html_url]);

  const handleEmbedRepository = useCallback(async () => {
    setIsEmbedding(true);
    setEmbedError(null);
    try {
      const res = await fetch(`${API_BASE}/api/repositories/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: metadata.html_url }),
      });
      const json = await res.json();
      if (!res.ok) {
        setEmbedError(json.detail ?? `Embedding generation failed (HTTP ${res.status})`);
      } else {
        setEmbedData(json as EmbedRepoResponse);
      }
    } catch {
      setEmbedError(
        `Could not reach DRISHTI backend at ${API_BASE}. Ensure uvicorn is running.`
      );
    } finally {
      setIsEmbedding(false);
    }
  }, [API_BASE, metadata.html_url]);

  const handleBrowseSource = useCallback(async () => {
    setIsLoadingFiles(true);
    setFilesError(null);
    try {
      const res = await fetch(`${API_BASE}/api/repositories/files`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: metadata.html_url }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFilesError(json.detail ?? `Failed to fetch source files (HTTP ${res.status})`);
      } else {
        setFilesData(json as FilesResponse);
      }
    } catch {
      setFilesError(
        `Could not reach DRISHTI backend at ${API_BASE}. Ensure uvicorn is running.`
      );
    } finally {
      setIsLoadingFiles(false);
    }
  }, [API_BASE, metadata.html_url]);

  const handleExtractSingleFile = useCallback(
    async (filePath: string) => {
      setIsLoadingFiles(true);
      setFilesError(null);
      try {
        const res = await fetch(`${API_BASE}/api/repositories/files`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: metadata.html_url, file_paths: [filePath] }),
        });
        const json = await res.json();
        if (!res.ok) {
          setFilesError(json.detail ?? `Failed to fetch file (HTTP ${res.status})`);
        } else {
          const resp = json as FilesResponse;
          setFilesData((prev) => {
            if (!prev) return resp;
            const existingPaths = new Set(prev.files.map((f) => f.path));
            const newFiles = resp.files.filter((f) => !existingPaths.has(f.path));
            const merged = [...newFiles, ...prev.files];
            return {
              ...prev,
              total_extracted: merged.filter((f) => f.status === 'success').length,
              total_requested: merged.length,
              files: merged,
            };
          });
        }
      } catch {
        setFilesError(`Could not reach DRISHTI backend at ${API_BASE}.`);
      } finally {
        setIsLoadingFiles(false);
      }
    },
    [API_BASE, metadata.html_url]
  );

  const formatNum = (num: number) => num.toLocaleString();

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const filteredItems = useMemo(() => {
    if (!fileSearch.trim()) return structure.items;
    const q = fileSearch.toLowerCase().trim();
    return structure.items.filter(
      (item) =>
        item.path.toLowerCase().includes(q) ||
        (item.extension && item.extension.toLowerCase().includes(q))
    );
  }, [structure.items, fileSearch]);

  const languageColors: Record<string, string> = {
    TypeScript: '#3178C6',
    JavaScript: '#F7DF1E',
    Python: '#3572A5',
    Rust: '#DEA584',
    Go: '#00ADD8',
    Java: '#B07219',
    'C++': '#F34B7D',
    C: '#555555',
    Ruby: '#701516',
    PHP: '#4F5D95',
  };

  const langColor = metadata.language ? languageColors[metadata.language] || '#6366F1' : '#6366F1';

  return (
    <section className="rounded-2xl bg-[#0B0F17] border border-slate-800/90 p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
      {/* 1. Header: Repository Coordinates & Description */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-slate-400 font-mono text-[11px] border border-slate-800 uppercase">
              {metadata.visibility}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-slate-400 font-mono text-[11px] border border-slate-800">
              Branch: {metadata.default_branch}
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg sm:text-xl font-bold text-white font-sans tracking-tight">
              {metadata.owner} <span className="text-slate-500 font-light">/</span> {metadata.name}
            </h2>
            <a
              href={metadata.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-violet-400 hover:text-violet-300 transition-colors"
            >
              <span>GitHub</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {metadata.description && (
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {metadata.description}
            </p>
          )}
        </div>

        <button
          onClick={onClear}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors self-start"
          aria-label="Dismiss analysis preview"
          title="Dismiss analysis"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* 2. Repository Statistics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/80 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <Star className="w-3.5 h-3.5 text-amber-400" />
            <span>Stars</span>
          </div>
          <p className="text-base font-semibold text-white font-mono">{formatNum(metadata.stars)}</p>
        </div>

        <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/80 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <GitFork className="w-3.5 h-3.5 text-slate-400" />
            <span>Forks</span>
          </div>
          <p className="text-base font-semibold text-white font-mono">{formatNum(metadata.forks)}</p>
        </div>

        <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/80 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: langColor }} />
            <span>Primary Lang</span>
          </div>
          <p className="text-base font-semibold text-white font-mono truncate">
            {metadata.language || 'Undetected'}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/80 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <Calendar className="w-3.5 h-3.5 text-cyan-400" />
            <span>Created</span>
          </div>
          <p className="text-xs sm:text-sm font-semibold text-slate-200 font-mono truncate pt-0.5">
            {new Date(metadata.created_at).toLocaleDateString()}
          </p>
        </div>
      </div>

      {/* 3. Primary / Secondary Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-900/40 border border-slate-800">
        <div className="space-y-0.5">
          <span className="text-xs font-semibold text-slate-200 block">Deep Code Analysis</span>
          <p className="text-[11px] text-slate-400">
            Inspect source syntax, code symbols, and cross-file import relationships.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Secondary Action: Explore Source Code */}
          <button
            onClick={handleBrowseSource}
            disabled={isLoadingFiles || isAnalyzingCode}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              filesData
                ? 'bg-slate-800 text-white border-slate-700'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800'
            }`}
            title="Browse source files and view file contents"
          >
            {isLoadingFiles ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Loading Source...</span>
              </>
            ) : (
              <>
                <Code2 className="w-3.5 h-3.5 text-slate-400" />
                <span>Explore Source</span>
              </>
            )}
          </button>

          {/* Primary Action: Code Intelligence */}
          <button
            onClick={handleAnalyzeIntelligence}
            disabled={isAnalyzingCode || isLoadingFiles || isChunking}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white font-medium text-xs transition-colors shadow-sm"
            title="Run Tree-sitter AST parsing, symbol indexing, and dependency analysis"
          >
            {isAnalyzingCode ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Analyzing AST...</span>
              </>
            ) : (
              <>
                <BrainCircuit className="w-3.5 h-3.5" />
                <span>Code Intelligence</span>
              </>
            )}
          </button>

          {/* Action: Code Chunking (Phase 5A) */}
          <button
            onClick={handleChunkRepository}
            disabled={isChunking || isEmbedding || isAnalyzingCode || isLoadingFiles}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              chunkData
                ? 'bg-indigo-950/80 text-indigo-300 border-indigo-700/60'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800'
            }`}
            title="Generate AST-aware code chunks for embedding and semantic search"
          >
            {isChunking ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Chunking...</span>
              </>
            ) : (
              <>
                <Layers className="w-3.5 h-3.5 text-indigo-400" />
                <span>AST Chunks</span>
              </>
            )}
          </button>

          {/* Action: Local Code Embeddings (Phase 5B) */}
          <button
            onClick={handleEmbedRepository}
            disabled={isEmbedding || isChunking || isAnalyzingCode || isLoadingFiles}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              embedData
                ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800'
            }`}
            title="Generate 768-D local embeddings using Jina Code v2"
          >
            {isEmbedding ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Embedding...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                <span>Embeddings</span>
              </>
            )}
          </button>

          {/* Action: Local Vector Store (Phase 5C) */}
          <button
            onClick={() => setShowVectorStore((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              showVectorStore
                ? 'bg-cyan-950/80 text-cyan-300 border-cyan-700/60'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800'
            }`}
            title="Inspect and manage local FAISS vector storage"
          >
            <Database className="w-3.5 h-3.5 text-cyan-400" />
            <span>Vector Store</span>
          </button>

          {/* Action: Semantic Code Search (Phase 5D) */}
          <button
            onClick={() => setShowSemanticSearch((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              showSemanticSearch
                ? 'bg-teal-950/80 text-teal-300 border-teal-700/60'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800'
            }`}
            title="Semantic search across indexed code vectors"
          >
            <SearchCode className="w-3.5 h-3.5 text-teal-400" />
            <span>Semantic Search</span>
          </button>

          {/* Action: Repository Q&A / Ask AI (Phase 6B) */}
          <button
            onClick={() => setShowAskRepo((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              showAskRepo
                ? 'bg-violet-950/80 text-violet-300 border-violet-700/60'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800'
            }`}
            title="Ask AI questions grounded in indexed repository code (RAG)"
          >
            <MessageSquareCode className="w-3.5 h-3.5 text-violet-400" />
            <span>Ask AI</span>
          </button>
        </div>
      </div>

      {/* Error Notices */}
      {embedError && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{embedError}</span>
          </div>
          <button onClick={() => setEmbedError(null)} className="text-slate-400 hover:text-slate-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Error Notices */}
      {chunkError && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{chunkError}</span>
          </div>
          <button onClick={() => setChunkError(null)} className="text-slate-400 hover:text-slate-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Error Notices */}
      {intelligenceError && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{intelligenceError}</span>
          </div>
          <button onClick={() => setIntelligenceError(null)} className="text-slate-400 hover:text-slate-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {filesError && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{filesError}</span>
          </div>
          <button onClick={() => setFilesError(null)} className="text-slate-400 hover:text-slate-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Code Intelligence View (when open) */}
      {intelligenceData && (
        <div className="pt-1">
          <CodeIntelligenceView
            data={intelligenceData}
            onClose={() => setIntelligenceData(null)}
            onSelectFile={(path) => handleExtractSingleFile(path)}
            onExplainSymbol={(filePath, symbolName) =>
              setExplainTarget({ filePath, symbolName })
            }
          />
        </div>
      )}

      {/* Code Viewer View (when open) */}
      {filesData && (
        <div className="pt-1">
          <CodeViewer
            filesData={filesData}
            onClose={() => setFilesData(null)}
            onExplainFile={(filePath) => setExplainTarget({ filePath })}
          />
        </div>
      )}

      {/* AI Code Explanation Modal (Phase 7B) */}
      {explainTarget && (
        <CodeExplanationModal
          repoUrl={metadata.html_url}
          filePath={explainTarget.filePath}
          symbolName={explainTarget.symbolName}
          gitRef={metadata.default_branch}
          onClose={() => setExplainTarget(null)}
        />
      )}

      {/* Code Chunking View (Phase 5A, when open) */}
      {chunkData && (
        <div className="pt-1">
          <CodeChunkingView
            data={chunkData}
            onClose={() => setChunkData(null)}
            onSelectFile={(path) => handleExtractSingleFile(path)}
          />
        </div>
      )}

      {/* Code Embedding View (Phase 5B, when open) */}
      {embedData && (
        <div className="pt-1">
          <CodeEmbeddingView
            data={embedData}
            onClose={() => setEmbedData(null)}
            onSelectFile={(path) => handleExtractSingleFile(path)}
          />
        </div>
      )}

      {/* FAISS Vector Store View (Phase 5C, when open) */}
      {showVectorStore && (
        <div className="pt-1">
          <VectorStoreView
            owner={metadata.owner}
            repo={metadata.name}
            repoUrl={metadata.html_url}
            onClose={() => setShowVectorStore(false)}
          />
        </div>
      )}

      {/* Semantic Code Search View (Phase 5D, when open) */}
      {showSemanticSearch && (
        <div className="pt-1">
          <SemanticSearchView
            owner={metadata.owner}
            repo={metadata.name}
            repoUrl={metadata.html_url}
            onClose={() => setShowSemanticSearch(false)}
            onOpenVectorStore={() => {
              setShowSemanticSearch(false);
              setShowVectorStore(true);
            }}
            onSelectFile={(path) => handleExtractSingleFile(path)}
          />
        </div>
      )}

      {/* Repository Q&A (RAG) View (Phase 6B, when open) */}
      {showAskRepo && (
        <div className="pt-1">
          <AskRepoView
            owner={metadata.owner}
            repo={metadata.name}
            repoUrl={metadata.html_url}
            onClose={() => setShowAskRepo(false)}
            onOpenVectorStore={() => {
              setShowAskRepo(false);
              setShowVectorStore(true);
            }}
            onSelectFile={(path) => handleExtractSingleFile(path)}
          />
        </div>
      )}

      {/* 4. Repository File Topology & Tree Browser */}
      <div className="rounded-xl border border-slate-800/80 p-4 space-y-3 bg-[#080B12]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderGit2 className="w-4 h-4 text-violet-400" />
            <h3 className="text-xs sm:text-sm font-semibold text-slate-100 font-sans">
              Repository Topology
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              ({formatNum(structure.total_files)} files · {formatNum(structure.total_directories)} folders · {formatBytes(structure.total_size_bytes)})
            </span>
          </div>

          {/* Tab Selector & Search */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
              <button
                onClick={() => setActiveTab('files')}
                className={`px-2 py-1 rounded text-xs font-mono transition-colors ${
                  activeTab === 'files'
                    ? 'bg-violet-600 text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Files ({filteredItems.length})
              </button>
              <button
                onClick={() => setActiveTab('extensions')}
                className={`px-2 py-1 rounded text-xs font-mono transition-colors ${
                  activeTab === 'extensions'
                    ? 'bg-violet-600 text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Extensions
              </button>
            </div>

            {activeTab === 'files' && (
              <div className="relative">
                <Search className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  aria-label="Filter files"
                  value={fileSearch}
                  onChange={(e) => setFileSearch(e.target.value)}
                  placeholder="Filter path..."
                  className="h-7 pl-7 pr-2.5 rounded-lg bg-[#0F141F] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 font-mono w-36 sm:w-44"
                />
              </div>
            )}
          </div>
        </div>

        {/* Tab 1: File Browser */}
        {activeTab === 'files' && (
          <div className="rounded-lg border border-slate-800/80 overflow-hidden bg-[#0A0D15]">
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-800/60 font-mono text-xs">
              {filteredItems.length > 0 ? (
                filteredItems.map((item, idx) => (
                  <div
                    key={`${item.path}-${idx}`}
                    onClick={() => {
                      if (item.type === 'blob') {
                        handleExtractSingleFile(item.path);
                      }
                    }}
                    className={`flex items-center justify-between px-3 py-1.5 transition-colors ${
                      item.type === 'blob'
                        ? 'cursor-pointer hover:bg-violet-950/20 group'
                        : 'hover:bg-slate-900/40'
                    }`}
                    title={item.type === 'blob' ? 'Click to inspect source code' : undefined}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {item.type === 'tree' ? (
                        <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-slate-500 group-hover:text-violet-400 shrink-0 transition-colors" />
                      )}
                      <span className="truncate text-slate-300 group-hover:text-violet-200 transition-colors text-xs">
                        {item.path}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-500 ml-2">
                      {item.type === 'blob' && (
                        <span className="hidden group-hover:inline text-[10px] text-violet-400 font-sans">
                          Inspect &rarr;
                        </span>
                      )}
                      {item.size !== null && item.size !== undefined && (
                        <span>{formatBytes(item.size)}</span>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-xs text-slate-500">
                  No files matched &quot;{fileSearch}&quot;
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Extension Breakdown */}
        {activeTab === 'extensions' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {Object.entries(structure.extension_breakdown).slice(0, 12).map(([ext, count]) => {
              const pct = ((count / structure.total_files) * 100).toFixed(1);
              return (
                <div
                  key={ext}
                  className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800 flex items-center justify-between text-xs font-mono"
                >
                  <div className="min-w-0">
                    <span className="text-slate-200 font-medium truncate block">{ext}</span>
                    <span className="text-[10px] text-slate-500">{pct}%</span>
                  </div>
                  <span className="text-violet-400 font-semibold">{count}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
