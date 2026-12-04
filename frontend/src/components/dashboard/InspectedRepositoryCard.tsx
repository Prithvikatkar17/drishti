'use client';

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  Star,
  GitFork,
  ExternalLink,
  Search,
  AlertCircle,
  X,
  FileText,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  Code2,
  Loader2,
  BrainCircuit,
  Layers,
  Cpu,
  Database,
  SearchCode,
  MessageSquareCode,
  Copy,
  CheckCheck,
  Sparkles,
  Network,
} from 'lucide-react';
import {
  InspectRepoResponse,
  FilesResponse,
  AnalyzeRepoResponse,
  ChunkRepoResponse,
  EmbedRepoResponse,
  BackendFileTreeItem,
} from '@/types';
import { CodeIntelligenceView } from './CodeIntelligenceView';
import { CodeChunkingView } from './CodeChunkingView';
import { CodeEmbeddingView } from './CodeEmbeddingView';
import { VectorStoreView } from './VectorStoreView';
import { SemanticSearchView } from './SemanticSearchView';
import { AskRepoView } from './AskRepoView';
import { ArchitectureView } from './ArchitectureView';
import { CodeExplanationModal } from './CodeExplanationModal';

interface InspectedRepositoryCardProps {
  data: InspectRepoResponse;
  onClear: () => void;
  requestedFile?: {
    path: string;
    lineRange?: { start: number; end: number };
    nonce: number;
  } | null;
  requestedTab?: {
    tab: WorkspaceTab;
    nonce: number;
  } | null;
}

type WorkspaceTab = 'code' | 'intelligence' | 'architecture' | 'search' | 'ask' | 'index';
type IndexInspectorPanel = 'none' | 'chunks' | 'embeddings';

interface TreeNode {
  name: string;
  path: string;
  type: 'tree' | 'blob';
  size?: number | null;
  children: TreeNode[];
}

function buildHierarchyTree(items: BackendFileTreeItem[]): TreeNode[] {
  const root: TreeNode[] = [];
  const dirMap = new Map<string, TreeNode>();

  const ensureDir = (dirPath: string): TreeNode => {
    const existing = dirMap.get(dirPath);
    if (existing) return existing;

    const parts = dirPath.split('/');
    const name = parts[parts.length - 1];
    const node: TreeNode = {
      name,
      path: dirPath,
      type: 'tree',
      children: [],
    };
    dirMap.set(dirPath, node);

    if (parts.length === 1) {
      root.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      const parent = ensureDir(parentPath);
      parent.children.push(node);
    }
    return node;
  };

  for (const item of items) {
    if (item.type === 'tree') {
      ensureDir(item.path);
    } else {
      const parts = item.path.split('/');
      const name = parts[parts.length - 1];
      const fileNode: TreeNode = {
        name,
        path: item.path,
        type: 'blob',
        size: item.size,
        children: [],
      };
      if (parts.length === 1) {
        root.push(fileNode);
      } else {
        const parentPath = parts.slice(0, -1).join('/');
        const parent = ensureDir(parentPath);
        parent.children.push(fileNode);
      }
    }
  }

  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'tree' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.children.length > 0) sortNodes(n.children);
    }
  };
  sortNodes(root);

  return root;
}

export const InspectedRepositoryCard: React.FC<InspectedRepositoryCardProps> = ({
  data,
  onClear,
  requestedFile,
  requestedTab,
}) => {
  const { metadata, structure } = data;

  // Unified workspace navigation state
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('code');
  const [indexInspector, setIndexInspector] = useState<IndexInspectorPanel>('none');

  // Left-pane file explorer state
  const [fileSearch, setFileSearch] = useState('');
  const [showExtensions, setShowExtensions] = useState(false);
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});

  // Source code extraction & Right-pane CodeViewer state
  const [filesData, setFilesData] = useState<FilesResponse | null>(null);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [highlightLineRange, setHighlightLineRange] = useState<{
    start: number;
    end: number;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const highlightStartRef = useRef<HTMLDivElement>(null);

  // AST parsing & code intelligence state
  const [intelligenceData, setIntelligenceData] = useState<AnalyzeRepoResponse | null>(null);
  const [isAnalyzingCode, setIsAnalyzingCode] = useState(false);
  const [intelligenceError, setIntelligenceError] = useState<string | null>(null);

  // AST code chunking state
  const [chunkData, setChunkData] = useState<ChunkRepoResponse | null>(null);
  const [isChunking, setIsChunking] = useState(false);
  const [chunkError, setChunkError] = useState<string | null>(null);

  // Local code embedding state
  const [embedData, setEmbedData] = useState<EmbedRepoResponse | null>(null);
  const [isEmbedding, setIsEmbedding] = useState(false);
  const [embedError, setEmbedError] = useState<string | null>(null);

  // AI Code Explanation modal state
  const [explainTarget, setExplainTarget] = useState<{
    filePath: string;
    symbolName?: string;
  } | null>(null);

  const API_BASE =
    typeof window !== 'undefined'
      ? (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000')
      : 'http://localhost:8000';

  const treeNodes = useMemo(() => buildHierarchyTree(structure.items), [structure.items]);

  const filteredBlobItems = useMemo(() => {
    if (!fileSearch.trim()) return [];
    const q = fileSearch.toLowerCase().trim();
    return structure.items
      .filter(
        (item) =>
          item.type === 'blob' &&
          (item.path.toLowerCase().includes(q) ||
            (item.extension && item.extension.toLowerCase().includes(q)))
      )
      .slice(0, 200);
  }, [structure.items, fileSearch]);

  const quickStartFiles = useMemo(() => {
    const blobs = structure.items.filter((i) => i.type === 'blob');
    const priorityNames = ['README.md', 'package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod'];
    const prioritized = blobs.filter((b) =>
      priorityNames.some((p) => b.path.toLowerCase() === p.toLowerCase())
    );
    const others = blobs.filter((b) => !prioritized.includes(b)).slice(0, 6);
    return [...prioritized, ...others].slice(0, 6);
  }, [structure.items]);

  const selectedFile = useMemo(() => {
    if (!activeFilePath || !filesData) return undefined;
    return filesData.files.find(
      (f) => f.path === activeFilePath && f.status === 'success' && f.content !== null
    );
  }, [activeFilePath, filesData]);

  const selectedFileLines = useMemo(
    () => (selectedFile?.content ? selectedFile.content.split('\n') : []),
    [selectedFile]
  );

  useEffect(() => {
    if (highlightLineRange && highlightStartRef.current) {
      highlightStartRef.current.scrollIntoView({
        block: 'center',
        behavior: 'smooth',
      });
    }
  }, [activeFilePath, highlightLineRange, selectedFile]);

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
          const extractedItem = resp.files[0];
          if (extractedItem && extractedItem.status !== 'success') {
            setFilesError(
              extractedItem.error_message ||
                `Skipped ${filePath} (${extractedItem.status.replace('_', ' ')})`
            );
          }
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

  const openFileInCodeViewer = useCallback(
    async (filePath: string, lineRange?: { start: number; end: number }) => {
      setWorkspaceTab('code');
      setHighlightLineRange(lineRange ?? null);
      setActiveFilePath(filePath);

      const alreadyLoaded = filesData?.files.some(
        (f) => f.path === filePath && f.status === 'success' && f.content !== null
      );
      if (alreadyLoaded) return;

      await handleExtractSingleFile(filePath);
    },
    [filesData, handleExtractSingleFile]
  );

  useEffect(() => {
    if (!requestedFile) return;
    const timer = setTimeout(() => {
      void openFileInCodeViewer(requestedFile.path, requestedFile.lineRange);
    }, 0);
    return () => clearTimeout(timer);
  }, [requestedFile, openFileInCodeViewer]);

  useEffect(() => {
    if (!requestedTab) return;
    const timer = setTimeout(() => {
      setWorkspaceTab(requestedTab.tab);
    }, 0);
    return () => clearTimeout(timer);
  }, [requestedTab]);

  const handleTabChange = (tab: WorkspaceTab) => {
    setWorkspaceTab(tab);
    if (tab === 'intelligence' && !intelligenceData && !isAnalyzingCode) {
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

  const toggleDir = (dirPath: string) => {
    setExpandedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const handleCopyCode = () => {
    if (selectedFile?.content) {
      navigator.clipboard.writeText(selectedFile.content).then(() => {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      });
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

  const langColor = metadata.language ? languageColors[metadata.language] || '#71717A' : '#71717A';

  const workspaceTabs: {
    id: WorkspaceTab;
    label: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'code', label: 'Code & Files', icon: <Code2 className="w-3.5 h-3.5" /> },
    { id: 'intelligence', label: 'AST & Dependencies', icon: <BrainCircuit className="w-3.5 h-3.5" /> },
    { id: 'architecture', label: 'Architecture', icon: <Network className="w-3.5 h-3.5" /> },
    { id: 'search', label: 'Semantic Search', icon: <SearchCode className="w-3.5 h-3.5" /> },
    { id: 'ask', label: 'Ask AI', icon: <MessageSquareCode className="w-3.5 h-3.5" /> },
    { id: 'index', label: 'Vector Index', icon: <Database className="w-3.5 h-3.5" /> },
  ];

  const renderTreeNodes = (nodes: TreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      if (node.type === 'tree') {
        const isOpen = !!expandedDirs[node.path];
        return (
          <div key={node.path}>
            <button
              onClick={() => toggleDir(node.path)}
              style={{ paddingLeft: `${depth * 12 + 8}px` }}
              className="w-full flex items-center gap-1.5 pr-2 py-1 text-left text-xs font-sans text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900/70 transition-colors"
            >
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
              )}
              {isOpen ? (
                <FolderOpen className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
              )}
              <span className="truncate">{node.name}</span>
            </button>
            {isOpen && node.children.length > 0 && (
              <div>{renderTreeNodes(node.children, depth + 1)}</div>
            )}
          </div>
        );
      }

      const isSelected = activeFilePath === node.path;
      return (
        <button
          key={node.path}
          onClick={() => openFileInCodeViewer(node.path)}
          style={{ paddingLeft: `${depth * 12 + 24}px` }}
          className={`w-full flex items-center justify-between gap-2 pr-2.5 py-1 text-left text-xs font-sans transition-colors ${
            isSelected
              ? 'bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-100 font-medium'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900/70'
          }`}
          title={node.path}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <FileText className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
            <span className="truncate">{node.name}</span>
          </span>
        </button>
      );
    });
  };

  return (
    <section className="rounded-lg border border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#0C0C0E] overflow-hidden flex flex-col min-h-[calc(100vh-6rem)] shadow-sm dark:shadow-none">
      {/* 1. Top Repository Bar */}
      <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#0F0F12] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-100 font-sans tracking-tight truncate">
              {metadata.owner} <span className="text-zinc-400 dark:text-zinc-500 font-normal">/</span> {metadata.name}
            </h2>
            <span className="bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-400 text-[11px] px-2 py-0.5 rounded font-sans">
              {metadata.visibility}
            </span>
            <span className="bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-400 text-[11px] px-2 py-0.5 rounded font-mono">
              {metadata.default_branch}
            </span>
            {metadata.language && (
              <span className="inline-flex items-center gap-1.5 text-xs font-sans text-zinc-700 dark:text-zinc-300 pl-1">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: langColor }} />
                {metadata.language}
              </span>
            )}
          </div>
          {metadata.description && (
            <p className="text-xs text-zinc-600 dark:text-zinc-400 font-sans truncate max-w-2xl" title={metadata.description}>
              {metadata.description}
            </p>
          )}
        </div>

        {/* Inline Stats + GitHub + Close */}
        <div className="flex items-center gap-4 flex-wrap shrink-0">
          <div className="flex items-center gap-3 text-xs font-sans text-zinc-500 dark:text-zinc-400 tabular-nums">
            <span className="inline-flex items-center gap-1" title="Stars">
              <Star className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500" />
              <span className="text-zinc-800 dark:text-zinc-200">{formatNum(metadata.stars)}</span>
            </span>
            <span className="inline-flex items-center gap-1" title="Forks">
              <GitFork className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500" />
              <span className="text-zinc-800 dark:text-zinc-200">{formatNum(metadata.forks)}</span>
            </span>
            <span>{formatNum(structure.total_files)} files</span>
            <span>{formatBytes(structure.total_size_bytes)}</span>
          </div>

          <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-800 hidden sm:block" />

          <div className="flex items-center gap-2">
            <a
              href={metadata.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-sans text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
            >
              <span>GitHub</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <button
              onClick={onClear}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-sans text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
              aria-label="Close Workspace"
              title="Close Workspace"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Horizontal Workspace Tab Bar */}
      <nav
        className="px-5 border-b border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-[#09090B] flex items-center gap-6 overflow-x-auto"
        aria-label="Repository Workspace Tabs"
      >
        {workspaceTabs.map((tab) => {
          const isActive = workspaceTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`py-2.5 text-xs font-medium font-sans border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
                isActive
                  ? 'border-zinc-950 text-zinc-950 dark:border-zinc-100 dark:text-zinc-100'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
              aria-current={isActive ? 'page' : undefined}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* 3. Active Workspace Tab Content */}
      <div className="flex-1 flex flex-col bg-white dark:bg-[#0C0C0E]">
        {/* TAB 1: Code & Files (Split-Pane IDE Explorer) */}
        {workspaceTab === 'code' && (
          <div className="flex-1 flex flex-col lg:flex-row h-[calc(100vh-14rem)] min-h-[560px]">
            {/* Left Pane: Hierarchical Directory Tree */}
            <aside className="w-full lg:w-72 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-[#09090B] flex flex-col shrink-0 max-h-64 lg:max-h-none">
              <div className="p-2.5 border-b border-zinc-200 dark:border-zinc-800/80 space-y-2">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 dark:text-zinc-500" />
                    <input
                      type="text"
                      aria-label="Filter files"
                      value={fileSearch}
                      onChange={(e) => setFileSearch(e.target.value)}
                      placeholder="Filter files..."
                      className="w-full h-7 pl-7 pr-2 rounded-md bg-white dark:bg-[#050507] border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-200 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600 font-sans"
                    />
                  </div>
                  <button
                    onClick={() => setShowExtensions((prev) => !prev)}
                    className={`h-7 px-2 rounded-md border text-[11px] font-sans transition-colors shrink-0 ${
                      showExtensions
                        ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-800 dark:text-zinc-100 dark:border-zinc-700'
                        : 'bg-white dark:bg-[#0F0F12] text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    Exts
                  </button>
                </div>
              </div>

              {showExtensions ? (
                <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
                  <div className="text-[11px] font-sans text-zinc-500 px-1 pb-1">
                    Extension Breakdown
                  </div>
                  {Object.entries(structure.extension_breakdown)
                    .slice(0, 20)
                    .map(([ext, count]) => {
                      const pct = ((count / Math.max(1, structure.total_files)) * 100).toFixed(1);
                      return (
                        <div
                          key={ext}
                          className="flex items-center justify-between px-2 py-1.5 rounded-md bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80 text-xs font-sans tabular-nums"
                        >
                          <span className="font-mono text-zinc-800 dark:text-zinc-200">{ext}</span>
                          <span className="text-zinc-500 dark:text-zinc-400">
                            {count} <span className="text-zinc-400 dark:text-zinc-600">({pct}%)</span>
                          </span>
                        </div>
                      );
                    })}
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto py-1.5">
                  {fileSearch.trim() ? (
                    filteredBlobItems.length > 0 ? (
                      filteredBlobItems.map((item) => {
                        const isSelected = activeFilePath === item.path;
                        return (
                          <button
                            key={item.path}
                            onClick={() => openFileInCodeViewer(item.path)}
                            className={`w-full flex items-center gap-1.5 px-3 py-1 text-left text-xs font-mono transition-colors ${
                              isSelected
                                ? 'bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-100 font-medium'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900/70'
                            }`}
                          >
                            <FileText className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
                            <span className="truncate">{item.path}</span>
                          </button>
                        );
                      })
                    ) : (
                      <div className="p-4 text-center text-xs text-zinc-500 font-sans">
                        No files matched &quot;{fileSearch}&quot;
                      </div>
                    )
                  ) : (
                    renderTreeNodes(treeNodes)
                  )}
                </div>
              )}
            </aside>

            {/* Right Pane: Code Viewer or Repository Summary */}
            <div className="flex-1 flex flex-col bg-white dark:bg-[#0C0C0E] overflow-hidden">
              {filesError && (
                <div className="m-3 p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2 font-sans">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
                    <span>{filesError}</span>
                  </div>
                  <button
                    onClick={() => setFilesError(null)}
                    className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {isLoadingFiles && activeFilePath && !selectedFile ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center space-y-2.5">
                  <Loader2 className="w-5 h-5 text-zinc-600 dark:text-zinc-300 animate-spin" />
                  <p className="text-xs font-sans text-zinc-600 dark:text-zinc-400">
                    Loading <span className="font-mono text-zinc-900 dark:text-zinc-200">{activeFilePath}</span>...
                  </p>
                </div>
              ) : selectedFile && selectedFile.content !== null ? (
                <>
                  {/* File Breadcrumb & Actions Header */}
                  <div className="px-4 py-2 border-b border-zinc-200 dark:border-zinc-800/80 bg-zinc-50 dark:bg-[#0F0F12] flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
                      <span className="text-xs font-mono text-zinc-800 dark:text-zinc-200 truncate">
                        {selectedFile.path}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0 text-xs font-sans text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {selectedFile.language && (
                        <span className="px-2 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 text-[11px]">
                          {selectedFile.language}
                        </span>
                      )}
                      <span className="hidden sm:inline text-[11px] text-zinc-500">
                        {selectedFileLines.length} lines &middot; {formatBytes(selectedFile.size_bytes)}
                      </span>
                      <button
                        onClick={() => setExplainTarget({ filePath: selectedFile.path })}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-medium transition-colors"
                        title="Explain this file with AI"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Explain File</span>
                      </button>
                      <button
                        onClick={handleCopyCode}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 text-xs transition-colors"
                        title="Copy source code"
                      >
                        {copiedCode ? (
                          <>
                            <CheckCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Line-Numbered Source Code */}
                  <div className="flex-1 overflow-auto bg-[#FAFAFA] dark:bg-[#050507] py-3">
                    <div className="min-w-max text-xs font-mono leading-relaxed">
                      {selectedFileLines.map((lineText, i) => {
                        const lineNum = i + 1;
                        const isHighlighted =
                          !!highlightLineRange &&
                          lineNum >= highlightLineRange.start &&
                          lineNum <= highlightLineRange.end;
                        const isHighlightStart =
                          !!highlightLineRange && lineNum === highlightLineRange.start;

                        return (
                          <div
                            key={lineNum}
                            ref={isHighlightStart ? highlightStartRef : undefined}
                            className={`flex ${
                              isHighlighted
                                ? 'bg-amber-100/60 dark:bg-zinc-800/70 border-l-2 border-zinc-900 dark:border-zinc-100'
                                : 'hover:bg-zinc-100/80 dark:hover:bg-zinc-900/40'
                            }`}
                          >
                            <span
                              className={`select-none text-right pr-4 pl-3 shrink-0 min-w-[3.25rem] border-r border-zinc-200 dark:border-zinc-800/70 tabular-nums ${
                                isHighlighted
                                  ? 'text-zinc-950 dark:text-zinc-100 font-semibold'
                                  : 'text-zinc-400 dark:text-zinc-600'
                              }`}
                              aria-hidden="true"
                            >
                              {lineNum}
                            </span>
                            <span className="pl-4 pr-6 text-zinc-800 dark:text-zinc-300 whitespace-pre">
                              {lineText || ' '}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                /* Empty Right Pane: Clean Repository Summary & Quick Links */
                <div className="flex-1 overflow-y-auto p-6 sm:p-8 flex flex-col justify-center max-w-2xl mx-auto w-full space-y-6">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 font-sans">
                      Select a file from the directory tree
                    </h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 font-sans">
                      Click any source file on the left to inspect its syntax, line numbers, or run AI explanations.
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-xs font-sans tabular-nums">
                    <div className="p-3 rounded-lg bg-zinc-50 dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80">
                      <span className="text-zinc-500 block">Total Files</span>
                      <span className="text-base font-semibold text-zinc-950 dark:text-zinc-100">
                        {formatNum(structure.total_files)}
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-zinc-50 dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80">
                      <span className="text-zinc-500 block">Directories</span>
                      <span className="text-base font-semibold text-zinc-950 dark:text-zinc-100">
                        {formatNum(structure.total_directories)}
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-zinc-50 dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80">
                      <span className="text-zinc-500 block">Repository Size</span>
                      <span className="text-base font-semibold text-zinc-950 dark:text-zinc-100">
                        {formatBytes(structure.total_size_bytes)}
                      </span>
                    </div>
                  </div>

                  {Object.keys(structure.extension_breakdown).length > 0 && (
                    <div className="space-y-2">
                      <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 font-sans block">
                        Top File Extensions
                      </span>
                      <div className="space-y-1.5">
                        {Object.entries(structure.extension_breakdown)
                          .slice(0, 5)
                          .map(([ext, count]) => {
                            const pct = Math.min(
                              100,
                              Math.round((count / Math.max(1, structure.total_files)) * 100)
                            );
                            return (
                              <div key={ext} className="space-y-1 text-xs font-sans tabular-nums">
                                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                                  <span className="font-mono text-zinc-800 dark:text-zinc-200">{ext}</span>
                                  <span>
                                    {count} files ({pct}%)
                                  </span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-900 overflow-hidden">
                                  <div
                                    className="h-full bg-zinc-700 dark:bg-zinc-400 rounded-full"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {quickStartFiles.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 font-sans block">
                        Quick Open
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {quickStartFiles.map((file) => (
                          <button
                            key={file.path}
                            onClick={() => openFileInCodeViewer(file.path)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-zinc-50 dark:bg-[#0F0F12] hover:bg-zinc-100 dark:hover:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-mono text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
                          >
                            <FileText className="w-3 h-3 text-zinc-400 dark:text-zinc-500" />
                            <span>{file.path}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: AST & Dependencies */}
        {workspaceTab === 'intelligence' && (
          <div>
            {intelligenceError && (
              <div className="m-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3 font-sans">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
                  <span>{intelligenceError}</span>
                </div>
                <button
                  onClick={() => setIntelligenceError(null)}
                  className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {isAnalyzingCode && !intelligenceData ? (
              <div className="py-16 flex flex-col items-center justify-center text-center space-y-3">
                <Loader2 className="w-5 h-5 text-zinc-600 dark:text-zinc-300 animate-spin" />
                <p className="text-xs font-sans text-zinc-600 dark:text-zinc-400">
                  Running Tree-sitter AST parsing &amp; symbol indexing...
                </p>
              </div>
            ) : intelligenceData ? (
              <CodeIntelligenceView
                data={intelligenceData}
                onClose={() => setWorkspaceTab('code')}
                onSelectFile={(path, range) => openFileInCodeViewer(path, range)}
                onExplainSymbol={(filePath, symbolName) =>
                  setExplainTarget({ filePath, symbolName })
                }
              />
            ) : (
              <div className="py-14 text-center space-y-3">
                <p className="text-xs text-zinc-600 dark:text-zinc-400 font-sans">
                  Analyze repository AST declarations, symbol tables, and dependency cycles.
                </p>
                <button
                  onClick={handleAnalyzeIntelligence}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-medium font-sans transition-colors"
                >
                  <BrainCircuit className="w-3.5 h-3.5" />
                  <span>Run Code Intelligence</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB: AI Architecture */}
        {workspaceTab === 'architecture' && (
          <ArchitectureView
            owner={metadata.owner}
            repo={metadata.name}
            repoUrl={metadata.html_url}
            defaultBranch={metadata.default_branch}
            onSelectFile={(path) => openFileInCodeViewer(path)}
          />
        )}

        {/* TAB 3: Semantic Search */}
        {workspaceTab === 'search' && (
          <SemanticSearchView
            owner={metadata.owner}
            repo={metadata.name}
            repoUrl={metadata.html_url}
            onClose={() => setWorkspaceTab('code')}
            onOpenVectorStore={() => setWorkspaceTab('index')}
            onSelectFile={(path, range) => openFileInCodeViewer(path, range)}
          />
        )}

        {/* TAB 4: Ask AI */}
        {workspaceTab === 'ask' && (
          <AskRepoView
            owner={metadata.owner}
            repo={metadata.name}
            repoUrl={metadata.html_url}
            onClose={() => setWorkspaceTab('code')}
            onOpenVectorStore={() => setWorkspaceTab('index')}
            onSelectFile={(path, range) => openFileInCodeViewer(path, range)}
          />
        )}

        {/* TAB 5: Vector Index */}
        {workspaceTab === 'index' && (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80">
            <VectorStoreView
              owner={metadata.owner}
              repo={metadata.name}
              repoUrl={metadata.html_url}
              onClose={() => setWorkspaceTab('code')}
            />

            <div className="p-4 bg-zinc-50 dark:bg-[#09090B] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-sans text-zinc-600 dark:text-zinc-400">
                  Pipeline Stage Inspectors
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleToggleIndexInspector('chunks')}
                    disabled={isChunking}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium font-sans transition-colors ${
                      indexInspector === 'chunks'
                        ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-800/80 dark:text-zinc-100 dark:border-zinc-700'
                        : 'bg-white dark:bg-[#0F0F12] hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    {isChunking ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Layers className="w-3.5 h-3.5" />
                    )}
                    <span>AST Chunks</span>
                  </button>

                  <button
                    onClick={() => handleToggleIndexInspector('embeddings')}
                    disabled={isEmbedding}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium font-sans transition-colors ${
                      indexInspector === 'embeddings'
                        ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-800/80 dark:text-zinc-100 dark:border-zinc-700'
                        : 'bg-white dark:bg-[#0F0F12] hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    {isEmbedding ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Cpu className="w-3.5 h-3.5" />
                    )}
                    <span>768-D Embeddings</span>
                  </button>
                </div>
              </div>

              {chunkError && indexInspector === 'chunks' && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3 font-sans">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
                    <span>{chunkError}</span>
                  </div>
                  <button
                    onClick={() => setChunkError(null)}
                    className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {embedError && indexInspector === 'embeddings' && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3 font-sans">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
                    <span>{embedError}</span>
                  </div>
                  <button
                    onClick={() => setEmbedError(null)}
                    className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {indexInspector === 'chunks' && chunkData && (
                <div className="rounded-lg border border-zinc-200 dark:border-zinc-800/80 overflow-hidden">
                  <CodeChunkingView
                    data={chunkData}
                    onClose={() => setIndexInspector('none')}
                    onSelectFile={(path) => openFileInCodeViewer(path)}
                  />
                </div>
              )}

              {indexInspector === 'embeddings' && embedData && (
                <div className="rounded-lg border border-zinc-200 dark:border-zinc-800/80 overflow-hidden">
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

      {/* AI Code Explanation Modal */}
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
