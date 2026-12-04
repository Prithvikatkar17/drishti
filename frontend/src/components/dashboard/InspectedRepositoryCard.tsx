'use client';

import React, { useState, useMemo, useCallback } from 'react';
import {
  Star,
  GitFork,
  FolderGit2,
  Folder,
  ExternalLink,
  Search,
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
  HardDrive,
  FileStack,
} from 'lucide-react';
import {
  InspectRepoResponse,
  FilesResponse,
  AnalyzeRepoResponse,
  ChunkRepoResponse,
  EmbedRepoResponse,
} from '@/types';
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

type WorkspaceTab = 'overview' | 'code' | 'intelligence' | 'search' | 'ask' | 'index';
type IndexInspectorPanel = 'none' | 'chunks' | 'embeddings';

export const InspectedRepositoryCard: React.FC<InspectedRepositoryCardProps> = ({
  data,
  onClear,
}) => {
  const { metadata, structure } = data;

  // Unified workspace navigation state
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('overview');
  const [indexInspector, setIndexInspector] = useState<IndexInspectorPanel>('none');

  // Overview topology sub-tabs
  const [fileSearch, setFileSearch] = useState('');
  const [topologyTab, setTopologyTab] = useState<'files' | 'extensions'>('files');

  // Source code extraction & CodeViewer deep-link state
  const [filesData, setFilesData] = useState<FilesResponse | null>(null);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [highlightLineRange, setHighlightLineRange] = useState<{
    start: number;
    end: number;
  } | null>(null);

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
        const resp = json as FilesResponse;
        setFilesData(resp);
        const firstSuccess = resp.files.find((f) => f.status === 'success' && f.content !== null);
        if (firstSuccess) {
          setActiveFilePath((prev) => prev ?? firstSuccess.path);
        }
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

  // Deep-link any file (with optional line highlight) directly into Source Code tab
  const openFileInCodeViewer = useCallback(
    async (filePath: string, lineRange?: { start: number; end: number }) => {
      setWorkspaceTab('code');
      setHighlightLineRange(lineRange ?? null);

      const alreadyLoaded = filesData?.files.some(
        (f) => f.path === filePath && f.status === 'success' && f.content !== null
      );

      if (alreadyLoaded) {
        setActiveFilePath(filePath);
        return;
      }

      await handleExtractSingleFile(filePath);
      setActiveFilePath(filePath);
    },
    [filesData, handleExtractSingleFile]
  );

  const handleTabChange = (tab: WorkspaceTab) => {
    setWorkspaceTab(tab);
    if (tab === 'code' && !filesData && !isLoadingFiles) {
      handleBrowseSource();
    } else if (tab === 'intelligence' && !intelligenceData && !isAnalyzingCode) {
      handleAnalyzeIntelligence();
    }
  };

  const handleToggleIndexInspector = (panel: 'chunks' | 'embeddings') => {
    if (indexInspector === panel) {
      setIndexInspector('none');
      return;
    }
    setIndexInspector(panel);
    if (panel === 'chunks' && !chunkData && !isChunking) {
      handleChunkRepository();
    } else if (panel === 'embeddings' && !embedData && !isEmbedding) {
      handleEmbedRepository();
    }
  };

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

  const workspaceTabs: {
    id: WorkspaceTab;
    label: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'overview', label: 'Topology & Files', icon: <FolderGit2 className="w-3.5 h-3.5" /> },
    { id: 'code', label: 'Source Code', icon: <Code2 className="w-3.5 h-3.5" /> },
    { id: 'intelligence', label: 'AST & Symbols', icon: <BrainCircuit className="w-3.5 h-3.5" /> },
    { id: 'search', label: 'Semantic Search', icon: <SearchCode className="w-3.5 h-3.5" /> },
    { id: 'ask', label: 'Ask AI', icon: <MessageSquareCode className="w-3.5 h-3.5" /> },
    { id: 'index', label: 'Vector Index', icon: <Database className="w-3.5 h-3.5" /> },
  ];

  return (
    <section className="rounded-2xl bg-[#0B0F17] border border-slate-800/90 overflow-hidden animate-in fade-in duration-150">
      {/* 1. Compact Single-Row Repository Header Bar */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-[#0D121B] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm sm:text-base font-bold text-white font-sans tracking-tight truncate">
              {metadata.owner} <span className="text-slate-500 font-light">/</span> {metadata.name}
            </h2>
            <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-400 font-mono text-[10px] border border-slate-800 uppercase">
              {metadata.visibility}
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-400 font-mono text-[10px] border border-slate-800">
              {metadata.default_branch}
            </span>
            {metadata.language && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-900 text-slate-300 font-mono text-[10px] border border-slate-800">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: langColor }} />
                {metadata.language}
              </span>
            )}
          </div>
          {metadata.description && (
            <p className="text-xs text-slate-400 truncate max-w-2xl" title={metadata.description}>
              {metadata.description}
            </p>
          )}
        </div>

        {/* Inline Tabular Stats + GitHub Link + Close */}
        <div className="flex items-center gap-3 sm:gap-4 flex-wrap shrink-0">
          <div className="flex items-center gap-3 text-xs font-mono text-slate-400 tabular-nums">
            <span className="inline-flex items-center gap-1" title="Stars">
              <Star className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-slate-200">{formatNum(metadata.stars)}</span>
            </span>
            <span className="inline-flex items-center gap-1" title="Forks">
              <GitFork className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-200">{formatNum(metadata.forks)}</span>
            </span>
            <span className="inline-flex items-center gap-1" title="Analyzed Files">
              <FileStack className="w-3.5 h-3.5 text-indigo-400" />
              <span className="text-slate-200">{formatNum(structure.total_files)}</span>
            </span>
            <span className="inline-flex items-center gap-1" title="Total Size">
              <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
              <span className="text-slate-200">{formatBytes(structure.total_size_bytes)}</span>
            </span>
          </div>

          <div className="h-4 w-px bg-slate-800 hidden sm:block" />

          <div className="flex items-center gap-2">
            <a
              href={metadata.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-indigo-400 hover:text-indigo-300 transition-colors"
            >
              <span>GitHub</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <button
              onClick={onClear}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
              aria-label="Dismiss analysis preview"
              title="Close repository workspace"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Unified Horizontal Workspace Tab Bar */}
      <nav
        className="flex items-center gap-1 px-4 sm:px-5 border-b border-slate-800 bg-[#0A0E16] overflow-x-auto"
        aria-label="Repository Workspace Tabs"
      >
        {workspaceTabs.map((tab) => {
          const isActive = workspaceTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
                isActive
                  ? 'border-indigo-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
              aria-current={isActive ? 'page' : undefined}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* 3. Active Workspace Tab Content (ONLY ONE TAB RENDERS AT A TIME) */}
      <div className="bg-[#080B12]">
        {/* TAB 1: Overview (Topology & Files) */}
        {workspaceTab === 'overview' && (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderGit2 className="w-4 h-4 text-indigo-400" />
                <h3 className="text-xs sm:text-sm font-semibold text-slate-100 font-sans">
                  Repository Topology
                </h3>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  ({formatNum(structure.total_files)} files &middot;{' '}
                  {formatNum(structure.total_directories)} folders &middot;{' '}
                  {formatBytes(structure.total_size_bytes)})
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
                  <button
                    onClick={() => setTopologyTab('files')}
                    className={`px-2 py-1 rounded text-xs font-mono transition-colors ${
                      topologyTab === 'files'
                        ? 'bg-indigo-600 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Files ({filteredItems.length})
                  </button>
                  <button
                    onClick={() => setTopologyTab('extensions')}
                    className={`px-2 py-1 rounded text-xs font-mono transition-colors ${
                      topologyTab === 'extensions'
                        ? 'bg-indigo-600 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Extensions
                  </button>
                </div>

                {topologyTab === 'files' && (
                  <div className="relative">
                    <Search className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      aria-label="Filter files"
                      value={fileSearch}
                      onChange={(e) => setFileSearch(e.target.value)}
                      placeholder="Filter path..."
                      className="h-7 pl-7 pr-2.5 rounded-lg bg-[#0F141F] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 font-mono w-36 sm:w-44"
                    />
                  </div>
                )}
              </div>
            </div>

            {topologyTab === 'files' && (
              <div className="rounded-lg border border-slate-800/80 overflow-hidden bg-[#0A0D15]">
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/60 font-mono text-xs">
                  {filteredItems.length > 0 ? (
                    filteredItems.map((item, idx) => (
                      <div
                        key={`${item.path}-${idx}`}
                        onClick={() => {
                          if (item.type === 'blob') {
                            openFileInCodeViewer(item.path);
                          }
                        }}
                        className={`flex items-center justify-between px-3 py-1.5 transition-colors ${
                          item.type === 'blob'
                            ? 'cursor-pointer hover:bg-indigo-950/25 group'
                            : 'hover:bg-slate-900/40'
                        }`}
                        title={item.type === 'blob' ? 'Click to inspect source code' : undefined}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {item.type === 'tree' ? (
                            <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-slate-500 group-hover:text-indigo-400 shrink-0 transition-colors" />
                          )}
                          <span className="truncate text-slate-300 group-hover:text-indigo-200 transition-colors text-xs">
                            {item.path}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-500 ml-2 tabular-nums">
                          {item.type === 'blob' && (
                            <span className="hidden group-hover:inline text-[10px] text-indigo-400 font-sans">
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

            {topologyTab === 'extensions' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {Object.entries(structure.extension_breakdown)
                  .slice(0, 12)
                  .map(([ext, count]) => {
                    const pct = ((count / structure.total_files) * 100).toFixed(1);
                    return (
                      <div
                        key={ext}
                        className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800 flex items-center justify-between text-xs font-mono tabular-nums"
                      >
                        <div className="min-w-0">
                          <span className="text-slate-200 font-medium truncate block">{ext}</span>
                          <span className="text-[10px] text-slate-500">{pct}%</span>
                        </div>
                        <span className="text-indigo-400 font-semibold">{count}</span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Source Code */}
        {workspaceTab === 'code' && (
          <div>
            {filesError && (
              <div className="m-4 p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{filesError}</span>
                </div>
                <button
                  onClick={() => setFilesError(null)}
                  className="text-slate-400 hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {isLoadingFiles && !filesData ? (
              <div className="py-16 flex flex-col items-center justify-center text-center space-y-3">
                <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
                <p className="text-xs font-mono text-slate-400">
                  Extracting source files from {metadata.owner}/{metadata.name}...
                </p>
              </div>
            ) : filesData ? (
              <CodeViewer
                filesData={filesData}
                activeFilePath={activeFilePath}
                onSelectFilePath={(path) => {
                  setActiveFilePath(path);
                  setHighlightLineRange(null);
                }}
                highlightLineRange={highlightLineRange}
                onExplainFile={(filePath) => setExplainTarget({ filePath })}
              />
            ) : (
              <div className="py-14 text-center space-y-3">
                <p className="text-xs text-slate-400">
                  No source files loaded yet. Extract the repository&apos;s top source files to browse code.
                </p>
                <button
                  onClick={handleBrowseSource}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Load Source Files</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: AST & Symbols */}
        {workspaceTab === 'intelligence' && (
          <div>
            {intelligenceError && (
              <div className="m-4 p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{intelligenceError}</span>
                </div>
                <button
                  onClick={() => setIntelligenceError(null)}
                  className="text-slate-400 hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {isAnalyzingCode && !intelligenceData ? (
              <div className="py-16 flex flex-col items-center justify-center text-center space-y-3">
                <Loader2 className="w-6 h-6 text-violet-400 animate-spin" />
                <p className="text-xs font-mono text-slate-400">
                  Running Tree-sitter AST parsing &amp; symbol indexing...
                </p>
              </div>
            ) : intelligenceData ? (
              <CodeIntelligenceView
                data={intelligenceData}
                onClose={() => setWorkspaceTab('overview')}
                onSelectFile={(path) => openFileInCodeViewer(path)}
                onExplainSymbol={(filePath, symbolName) =>
                  setExplainTarget({ filePath, symbolName })
                }
              />
            ) : (
              <div className="py-14 text-center space-y-3">
                <p className="text-xs text-slate-400">
                  Analyze repository AST declarations, symbol tables, and dependency cycles.
                </p>
                <button
                  onClick={handleAnalyzeIntelligence}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium transition-colors"
                >
                  <BrainCircuit className="w-3.5 h-3.5" />
                  <span>Run Code Intelligence</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: Semantic Search */}
        {workspaceTab === 'search' && (
          <SemanticSearchView
            owner={metadata.owner}
            repo={metadata.name}
            repoUrl={metadata.html_url}
            onClose={() => setWorkspaceTab('overview')}
            onOpenVectorStore={() => setWorkspaceTab('index')}
            onSelectFile={(path, range) => openFileInCodeViewer(path, range)}
          />
        )}

        {/* TAB 5: Ask AI */}
        {workspaceTab === 'ask' && (
          <AskRepoView
            owner={metadata.owner}
            repo={metadata.name}
            repoUrl={metadata.html_url}
            onClose={() => setWorkspaceTab('overview')}
            onOpenVectorStore={() => setWorkspaceTab('index')}
            onSelectFile={(path, range) => openFileInCodeViewer(path, range)}
          />
        )}

        {/* TAB 6: Vector Index (VectorStoreView + on-demand Chunks / Embeddings sub-switches) */}
        {workspaceTab === 'index' && (
          <div className="divide-y divide-slate-800">
            <VectorStoreView
              owner={metadata.owner}
              repo={metadata.name}
              repoUrl={metadata.html_url}
              onClose={() => setWorkspaceTab('overview')}
            />

            {/* Sub-switches for AST Chunks & 768-D Embeddings */}
            <div className="p-4 bg-[#0A0E16] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono text-slate-400">
                  Pipeline Stage Inspectors
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleToggleIndexInspector('chunks')}
                    disabled={isChunking}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      indexInspector === 'chunks'
                        ? 'bg-indigo-950/80 text-indigo-300 border-indigo-700/60'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800'
                    }`}
                  >
                    {isChunking ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Layers className="w-3.5 h-3.5 text-indigo-400" />
                    )}
                    <span>AST Chunks</span>
                  </button>

                  <button
                    onClick={() => handleToggleIndexInspector('embeddings')}
                    disabled={isEmbedding}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      indexInspector === 'embeddings'
                        ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800'
                    }`}
                  >
                    {isEmbedding ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>768-D Embeddings</span>
                  </button>
                </div>
              </div>

              {chunkError && indexInspector === 'chunks' && (
                <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{chunkError}</span>
                  </div>
                  <button
                    onClick={() => setChunkError(null)}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {embedError && indexInspector === 'embeddings' && (
                <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{embedError}</span>
                  </div>
                  <button
                    onClick={() => setEmbedError(null)}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {indexInspector === 'chunks' && chunkData && (
                <div className="rounded-xl border border-slate-800 overflow-hidden">
                  <CodeChunkingView
                    data={chunkData}
                    onClose={() => setIndexInspector('none')}
                    onSelectFile={(path) => openFileInCodeViewer(path)}
                  />
                </div>
              )}

              {indexInspector === 'embeddings' && embedData && (
                <div className="rounded-xl border border-slate-800 overflow-hidden">
                  <CodeEmbeddingView
                    data={embedData}
                    onClose={() => setIndexInspector('none')}
                    onSelectFile={(path) => openFileInCodeViewer(path)}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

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
    </section>
  );
};
