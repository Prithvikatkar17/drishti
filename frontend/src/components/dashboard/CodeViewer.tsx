'use client';

import React, { useState, useMemo } from 'react';
import {
  FileCode,
  Copy,
  CheckCheck,
  X,
  AlertCircle,
  FileText,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import { ExtractedFileItem, FilesResponse, ExtractionStatus } from '@/types';

interface CodeViewerProps {
  filesData: FilesResponse;
  onClose: () => void;
  onExplainFile?: (filePath: string) => void;
}

// Map language names to a display colour
const LANG_COLOURS: Record<string, string> = {
  Python: '#3572A5',
  JavaScript: '#F7DF1E',
  TypeScript: '#3178C6',
  Java: '#B07219',
  'C++': '#F34B7D',
  C: '#555555',
  Go: '#00ADD8',
  Rust: '#DEA584',
  Ruby: '#701516',
  PHP: '#4F5D95',
  Swift: '#F05138',
  Kotlin: '#A97BFF',
  Shell: '#89E051',
  SQL: '#E38C00',
  R: '#276DC3',
};

function statusLabel(status: ExtractionStatus): string {
  const labels: Record<ExtractionStatus, string> = {
    success: 'Extracted',
    skipped_binary: 'Binary file',
    skipped_minified: 'Minified',
    skipped_generated: 'Generated',
    skipped_excluded_dir: 'Excluded dir',
    skipped_unsupported: 'Unsupported',
    skipped_too_large: 'Too large',
    skipped_empty: 'Empty file',
    error_not_found: 'Not found',
    error_rate_limit: 'Rate limited',
    error_encoding: 'Encoding error',
    error_api: 'API error',
  };
  return labels[status] ?? status;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${['B', 'KB', 'MB'][i]}`;
}

export const CodeViewer: React.FC<CodeViewerProps> = ({ filesData, onClose, onExplainFile }) => {
  const successFiles = useMemo(
    () => filesData.files.filter((f) => f.status === 'success' && f.content !== null),
    [filesData.files]
  );
  const skippedFiles = useMemo(
    () => filesData.files.filter((f) => f.status !== 'success'),
    [filesData.files]
  );

  const [selectedPath, setSelectedPath] = useState<string | null>(
    successFiles[0]?.path ?? null
  );
  const [copied, setCopied] = useState(false);

  const selectedFile: ExtractedFileItem | undefined = useMemo(
    () => filesData.files.find((f) => f.path === selectedPath),
    [filesData.files, selectedPath]
  );

  const handleCopy = () => {
    if (selectedFile?.content) {
      navigator.clipboard.writeText(selectedFile.content).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      });
    }
  };

  const langColour = selectedFile?.language
    ? LANG_COLOURS[selectedFile.language] ?? '#6366F1'
    : '#6366F1';

  const lineCount = selectedFile?.content?.split('\n').length ?? 0;

  return (
    <section
      className="rounded-3xl bg-[#080B11] border border-violet-500/30 shadow-2xl shadow-violet-950/30 overflow-hidden animate-in fade-in duration-200"
      aria-label="Source Code Viewer"
    >
      {/* Header bar */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-[#0A0D14]">
        <div className="flex items-center gap-3">
          <span className="p-1.5 rounded-lg bg-violet-500/10 text-violet-400">
            <FileCode className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-slate-100 font-sans">
              Source Code Explorer
            </h3>
            <p className="text-[11px] text-slate-500 font-mono">
              {filesData.owner}/{filesData.repo} · ref: {filesData.ref} ·{' '}
              {filesData.total_extracted} file{filesData.total_extracted !== 1 ? 's' : ''} extracted
              {filesData.total_skipped > 0 && (
                <span className="text-amber-500/80">, {filesData.total_skipped} skipped</span>
              )}
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          aria-label="Close code viewer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {successFiles.length === 0 ? (
        <div className="p-8 text-center">
          <AlertCircle className="w-8 h-8 text-amber-400 mx-auto mb-3" />
          <p className="text-sm text-slate-400">
            No source files could be extracted. All files were skipped or errored.
          </p>
          {skippedFiles.length > 0 && (
            <ul className="mt-4 text-xs text-slate-500 space-y-1 text-left max-w-xs mx-auto">
              {skippedFiles.slice(0, 8).map((f) => (
                <li key={f.path} className="flex items-center justify-between gap-2">
                  <span className="font-mono truncate">{f.path}</span>
                  <span className="shrink-0 text-amber-500/70">{statusLabel(f.status)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex h-[600px]">
          {/* Left panel: file list */}
          <aside className="w-56 shrink-0 border-r border-slate-800 overflow-y-auto bg-[#0A0D14]">
            <div className="px-3 pt-3 pb-1 text-[10px] font-mono text-slate-500 uppercase tracking-widest">
              Source Files ({successFiles.length})
            </div>
            <ul>
              {successFiles.map((f) => {
                const isActive = f.path === selectedPath;
                const colour = f.language ? LANG_COLOURS[f.language] ?? '#6366F1' : '#6366F1';
                const name = f.path.split('/').pop() ?? f.path;
                return (
                  <li key={f.path}>
                    <button
                      onClick={() => setSelectedPath(f.path)}
                      className={`w-full text-left px-3 py-2 flex items-center gap-2 text-xs font-mono transition-colors group ${
                        isActive
                          ? 'bg-violet-600/20 text-violet-200 border-r-2 border-violet-500'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                      }`}
                      title={f.path}
                      aria-current={isActive ? 'true' : undefined}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: colour }}
                      />
                      <span className="truncate flex-1">{name}</span>
                      {isActive && <ChevronRight className="w-3 h-3 shrink-0 text-violet-400" />}
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* Skipped files section */}
            {skippedFiles.length > 0 && (
              <>
                <div className="px-3 pt-4 pb-1 text-[10px] font-mono text-slate-600 uppercase tracking-widest border-t border-slate-800 mt-2">
                  Skipped ({skippedFiles.length})
                </div>
                <ul>
                  {skippedFiles.map((f) => {
                    const name = f.path.split('/').pop() ?? f.path;
                    return (
                      <li
                        key={f.path}
                        className="px-3 py-1.5 flex items-center gap-2 text-[10px] font-mono text-slate-600"
                        title={`${f.path}: ${f.error_message ?? statusLabel(f.status)}`}
                      >
                        <FileText className="w-3 h-3 shrink-0" />
                        <span className="truncate flex-1">{name}</span>
                        <span className="shrink-0 text-slate-700">{statusLabel(f.status)}</span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </aside>

          {/* Right panel: code display */}
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
            {selectedFile && selectedFile.content !== null ? (
              <>
                {/* File meta bar */}
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 bg-[#0C1018] shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: langColour }}
                    />
                    <span className="text-xs font-mono text-slate-300 truncate">
                      {selectedFile.path}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-[11px] font-mono text-slate-500 ml-2">
                    {selectedFile.language && (
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                        {selectedFile.language}
                      </span>
                    )}
                    <span>{lineCount} lines</span>
                    <span>{formatBytes(selectedFile.size_bytes)}</span>
                    {onExplainFile && (
                      <button
                        onClick={() => onExplainFile(selectedFile.path)}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-950/70 hover:bg-amber-900/70 text-amber-300 hover:text-amber-200 border border-amber-800/60 transition-colors"
                        title="Generate AI explanation for this file"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        <span>Explain File</span>
                      </button>
                    )}
                    <button
                      onClick={handleCopy}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 border border-slate-700 transition-colors"
                      title="Copy source code to clipboard"
                    >
                      {copied ? (
                        <>
                          <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Copied</span>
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

                {/* Code content — plain monospace, no eval, no execution */}
                <div className="flex-1 overflow-auto bg-[#080B11]">
                  <div className="flex text-xs font-mono leading-relaxed">
                    {/* Line numbers */}
                    <div
                      className="select-none text-right pr-4 pl-3 py-4 text-slate-700 border-r border-slate-800 bg-[#080B11] shrink-0 min-w-[3rem]"
                      aria-hidden="true"
                    >
                      {selectedFile.content.split('\n').map((_, i) => (
                        <div key={i}>{i + 1}</div>
                      ))}
                    </div>
                    {/* Source text */}
                    <pre className="flex-1 overflow-x-auto py-4 pl-4 pr-6 text-slate-300 whitespace-pre leading-relaxed">
                      <code>{selectedFile.content}</code>
                    </pre>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-slate-600 text-sm font-mono">
                Select a file from the list to view its source code.
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

