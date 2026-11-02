'use client';

import React, { useState, useMemo, useCallback } from 'react';
import {
  Star,
  GitFork,
  FolderGit2,
  FileCode,
  Folder,
  ExternalLink,
  Search,
  CheckCircle2,
  Calendar,
  AlertCircle,
  X,
  FileText,
  Filter,
  Code2,
  Loader2,
  BrainCircuit,
} from 'lucide-react';
import { InspectRepoResponse, FilesResponse, AnalyzeRepoResponse } from '@/types';
import { CodeViewer } from './CodeViewer';
import { CodeIntelligenceView } from './CodeIntelligenceView';

interface InspectedRepositoryCardProps {
  data: InspectRepoResponse;
  onClear: () => void;
}

export const InspectedRepositoryCard: React.FC<InspectedRepositoryCardProps> = ({
  data,
  onClear,
}) => {
  const { metadata, structure, rate_limit_remaining } = data;
  const [fileSearch, setFileSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'files' | 'extensions'>('files');

  // Phase 3: source code extraction state
  const [filesData, setFilesData] = useState<FilesResponse | null>(null);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);

  // Phase 4: AST parsing & code intelligence state
  const [intelligenceData, setIntelligenceData] = useState<AnalyzeRepoResponse | null>(null);
  const [isAnalyzingCode, setIsAnalyzingCode] = useState(false);
  const [intelligenceError, setIntelligenceError] = useState<string | null>(null);

  const API_BASE =
    typeof window !== 'undefined'
      ? (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000')
      : 'http://localhost:8000';

  const handleAnalyzeIntelligence = useCallback(async () => {
    setIsAnalyzingCode(true);
    setIntelligenceError(null);
    setIntelligenceData(null);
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

  const handleBrowseSource = useCallback(async () => {
    setIsLoadingFiles(true);
    setFilesError(null);
    setFilesData(null);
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

  // Format numbers nicely
  const formatNum = (num: number) => {
    return num.toLocaleString();
  };

  // Format bytes into KB/MB
  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  // Filter tree items by search
  const filteredItems = useMemo(() => {
    if (!fileSearch.trim()) return structure.items;
    const q = fileSearch.toLowerCase().trim();
    return structure.items.filter((item) =>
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
    HTML: '#E34C26',
    CSS: '#563D7C',
    Swift: '#F05138',
    Kotlin: '#A97BFF',
    Shell: '#89E051',
  };

  const langColor = metadata.language ? languageColors[metadata.language] || '#6366F1' : '#6366F1';

  return (
    <section className="rounded-3xl bg-[#0F141F] border border-indigo-500/30 p-5 sm:p-7 shadow-2xl shadow-indigo-950/30 space-y-6 animate-in fade-in zoom-in-98 duration-200">
      {/* Top Header: Target Repo + Close */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="space-y-2">
          {/* Eyebrow & Badges */}
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/60 text-emerald-400 border border-emerald-800/60 font-mono">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Real GitHub API Data</span>
            </span>

            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-mono text-[11px] border border-slate-700">
              {metadata.visibility.toUpperCase()}
            </span>

            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-mono text-[11px] border border-slate-700">
              Branch: {metadata.default_branch}
            </span>

            {rate_limit_remaining !== null && rate_limit_remaining !== undefined && (
              <span className="px-2 py-0.5 rounded-md bg-slate-900 text-slate-400 font-mono text-[11px] border border-slate-800">
                Rate Limit Remaining: {rate_limit_remaining}
              </span>
            )}
          </div>

          {/* Repo Full Name */}
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-bold text-white font-sans tracking-tight">
              {metadata.owner} <span className="text-slate-500 font-light">/</span> {metadata.name}
            </h2>
            <a
              href={metadata.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-indigo-400 hover:text-indigo-300 transition-colors"
            >
              <span>View on GitHub</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {/* Description */}
          {metadata.description && (
            <p className="text-xs sm:text-sm text-slate-300 max-w-3xl leading-relaxed">
              {metadata.description}
            </p>
          )}

          {/* Topics */}
          {metadata.topics && metadata.topics.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {metadata.topics.map((topic) => (
                <span
                  key={topic}
                  className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-indigo-300 border border-slate-800"
                >
                  #{topic}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Clear / Dismiss Button */}
        <button
          onClick={onClear}
          className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors self-start"
          aria-label="Dismiss analysis preview"
          title="Dismiss analysis preview"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <Star className="w-3.5 h-3.5 text-amber-400" />
            <span>GitHub Stars</span>
          </div>
          <p className="text-base sm:text-lg font-bold text-white font-mono">
            {formatNum(metadata.stars)}
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <GitFork className="w-3.5 h-3.5 text-slate-400" />
            <span>Forks</span>
          </div>
          <p className="text-base sm:text-lg font-bold text-white font-mono">
            {formatNum(metadata.forks)}
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: langColor }}
            />
            <span>Primary Lang</span>
          </div>
          <p className="text-base sm:text-lg font-bold text-white font-mono truncate">
            {metadata.language || 'Undetected'}
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <Calendar className="w-3.5 h-3.5 text-cyan-400" />
            <span>Created</span>
          </div>
          <p className="text-xs sm:text-sm font-semibold text-slate-200 font-mono truncate">
            {new Date(metadata.created_at).toLocaleDateString()}
          </p>
        </div>
      </div>

      {/* Codebase Structure Summary */}
      <div className="rounded-2xl bg-[#080B11] border border-slate-800/80 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="p-1 rounded-lg bg-indigo-500/10 text-indigo-400">
                <FolderGit2 className="w-4 h-4" />
              </span>
              <h3 className="text-sm sm:text-base font-semibold text-slate-100 font-sans">
                Repository File & Directory Topology
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Retrieved recursively via GitHub Git Trees API. Excludes build artifacts and dependencies.
            </p>
          </div>

          {/* Quick Metrics Pills & Action */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="px-2.5 py-1 rounded-xl bg-slate-900 text-slate-300 border border-slate-800">
              {formatNum(structure.total_files)} files
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-slate-900 text-slate-300 border border-slate-800">
              {formatNum(structure.total_directories)} folders
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-slate-900 text-slate-300 border border-slate-800">
              {formatBytes(structure.total_size_bytes)}
            </span>
            <button
              onClick={handleBrowseSource}
              disabled={isLoadingFiles || isAnalyzingCode}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 disabled:cursor-not-allowed text-white border border-violet-500 transition-colors font-sans text-xs font-medium shadow-md shadow-violet-950/40"
              title="Retrieve and explore source code contents"
            >
              {isLoadingFiles ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Extracting Source...</span>
                </>
              ) : (
                <>
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Explore Source Code</span>
                </>
              )}
            </button>
            <button
              onClick={handleAnalyzeIntelligence}
              disabled={isAnalyzingCode || isLoadingFiles}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed text-white border border-indigo-500 transition-colors font-sans text-xs font-medium shadow-md shadow-indigo-950/40"
              title="Parse AST, index symbols, and analyze dependencies"
            >
              {isAnalyzingCode ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Parsing AST...</span>
                </>
              ) : (
                <>
                  <BrainCircuit className="w-3.5 h-3.5" />
                  <span>Code Intelligence</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Tab Controls & File Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
          <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800 w-fit">
            <button
              onClick={() => setActiveTab('files')}
              className={`px-3 py-1 rounded-lg text-xs font-mono transition-colors flex items-center gap-1.5 ${
                activeTab === 'files'
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>Tree Files ({filteredItems.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('extensions')}
              className={`px-3 py-1 rounded-lg text-xs font-mono transition-colors flex items-center gap-1.5 ${
                activeTab === 'extensions'
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Extensions ({Object.keys(structure.extension_breakdown).length})</span>
            </button>
          </div>

          {/* Search Box */}
          {activeTab === 'files' && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                aria-label="Filter repository files"
                value={fileSearch}
                onChange={(e) => setFileSearch(e.target.value)}
                placeholder="Search file path or ext..."
                className="h-8 pl-8 pr-3 rounded-xl bg-[#0F141F] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 font-mono w-full sm:w-60"
              />
            </div>
          )}
        </div>

        {/* Content Tab 1: File Browser */}
        {activeTab === 'files' && (
          <div className="rounded-xl border border-slate-800/80 overflow-hidden bg-[#0A0E17]">
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/60 font-mono text-xs">
              {filteredItems.length > 0 ? (
                filteredItems.map((item, idx) => (
                  <div
                    key={`${item.path}-${idx}`}
                    onClick={() => {
                      if (item.type === 'blob') {
                        handleExtractSingleFile(item.path);
                      }
                    }}
                    className={`flex items-center justify-between px-3.5 py-2 transition-colors ${
                      item.type === 'blob'
                        ? 'cursor-pointer hover:bg-violet-950/30 group'
                        : 'hover:bg-slate-900/50'
                    }`}
                    title={item.type === 'blob' ? 'Click to inspect source code' : undefined}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {item.type === 'tree' ? (
                        <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-slate-400 group-hover:text-violet-400 shrink-0 transition-colors" />
                      )}
                      <span className="truncate text-slate-200 group-hover:text-violet-200 transition-colors">
                        {item.path}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 text-[11px] text-slate-500 ml-2">
                      {item.type === 'blob' && (
                        <span className="hidden group-hover:inline text-[10px] text-violet-400 font-sans">
                          Inspect Code &rarr;
                        </span>
                      )}
                      {item.extension && (
                        <span className="px-1.5 py-0.2 rounded bg-slate-900 text-slate-400 border border-slate-800">
                          {item.extension}
                        </span>
                      )}
                      {item.size !== null && item.size !== undefined && (
                        <span>{formatBytes(item.size)}</span>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-xs text-slate-500">
                  No files matched &quot;{fileSearch}&quot;
                </div>
              )}
            </div>

            {/* Tree Footer notice */}
            <div className="p-2.5 border-t border-slate-800/80 bg-slate-900/60 flex items-center justify-between text-[11px] text-slate-400 font-mono">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-cyan-400" />
                <span>Excluded: node_modules, .git, dist, build, .next, etc.</span>
              </span>
              {structure.truncated && (
                <span className="text-amber-400">Tree was truncated by GitHub API (&gt;100k nodes)</span>
              )}
            </div>
          </div>
        )}

        {/* Content Tab 2: Extension Breakdown */}
        {activeTab === 'extensions' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {Object.entries(structure.extension_breakdown).map(([ext, count]) => {
              const pct = ((count / structure.total_files) * 100).toFixed(1);
              return (
                <div
                  key={ext}
                  className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between"
                >
                  <div className="space-y-0.5 min-w-0">
                    <span className="text-xs font-mono font-semibold text-slate-200 truncate block">
                      {ext}
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono">
                      {pct}% of codebase
                    </span>
                  </div>
                  <span className="text-xs font-mono font-bold text-indigo-400 bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-800/40">
                    {formatNum(count)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Files Extraction Error Notification */}
      {filesError && (
        <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-3 animate-in fade-in duration-150">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{filesError}</span>
          </div>
          <button
            onClick={() => setFilesError(null)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-rose-900/40 transition-colors"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Code Intelligence Error Notification */}
      {intelligenceError && (
        <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-3 animate-in fade-in duration-150">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{intelligenceError}</span>
          </div>
          <button
            onClick={() => setIntelligenceError(null)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-rose-900/40 transition-colors"
            aria-label="Dismiss intelligence error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Code Intelligence View */}
      {intelligenceData && (
        <div className="pt-2">
          <CodeIntelligenceView
            data={intelligenceData}
            onClose={() => setIntelligenceData(null)}
            onSelectFile={(path) => handleExtractSingleFile(path)}
          />
        </div>
      )}

      {/* Code Viewer View */}
      {filesData && (
        <div className="pt-2">
          <CodeViewer
            filesData={filesData}
            onClose={() => setFilesData(null)}
          />
        </div>
      )}
    </section>
  );
};