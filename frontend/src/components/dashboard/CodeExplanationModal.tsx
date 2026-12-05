'use client';

import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  X,
  Loader2,
  KeyRound,
  AlertCircle,
  RefreshCw,
  Copy,
  Check,
  Clock,
  Code2,
  FileCode,
} from 'lucide-react';
import {
  ExplainCodeRequest,
  ExplainCodeResponse,
  ExplainDetailLevel,
} from '@/types';
import { streamCodeExplanation } from '@/lib/api';

interface CodeExplanationModalProps {
  repoUrl: string;
  filePath: string;
  symbolName?: string | null;
  gitRef?: string | null;
  onClose: () => void;
}

const DETAIL_LEVELS: { id: ExplainDetailLevel; label: string; hint: string }[] = [
  { id: 'brief', label: 'Brief', hint: 'Concise high-level overview' },
  { id: 'detailed', label: 'Detailed', hint: 'Full technical walkthrough' },
  { id: 'beginner', label: 'Beginner', hint: 'Accessible step-by-step guide' },
];

/**
 * Renders inline markdown tokens (**bold**, `code`) safely as React nodes.
 */
function renderInline(text: string): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-950 dark:text-zinc-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-zinc-100 dark:bg-zinc-800/90 border border-zinc-200 dark:border-zinc-700/70 text-amber-700 dark:text-amber-300 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/**
 * Lightweight, safe Markdown-lite renderer for AI code explanations.
 */
function renderExplanationMarkdown(markdown: string): React.ReactNode {
  const blocks = markdown.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-3 text-xs sm:text-[13px] text-zinc-700 dark:text-zinc-300 leading-relaxed">
      {blocks.map((block, bIdx) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const inner = block.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const lang = firstNewline !== -1 ? inner.slice(0, firstNewline).trim() : '';
          const code = firstNewline !== -1 ? inner.slice(firstNewline + 1) : inner;

          return (
            <div
              key={bIdx}
              className="rounded-lg bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 overflow-hidden my-2"
            >
              {lang && (
                <div className="px-3 py-1 bg-zinc-100 dark:bg-[#0F0F12] border-b border-zinc-200 dark:border-zinc-800 text-[10px] font-mono text-zinc-500 uppercase">
                  {lang}
                </div>
              )}
              <pre className="p-3 text-[11px] font-mono text-zinc-800 dark:text-zinc-200 overflow-x-auto leading-relaxed">
                <code>{code.trimEnd()}</code>
              </pre>
            </div>
          );
        }

        const lines = block.split('\n');
        const elements: React.ReactNode[] = [];
        let listItems: { text: string; ordered: boolean }[] = [];

        const flushList = (keyPrefix: string) => {
          if (listItems.length === 0) return;
          const isOrdered = listItems[0].ordered;
          if (isOrdered) {
            elements.push(
              <ol key={`${keyPrefix}-ol`} className="list-decimal list-inside space-y-1 pl-1">
                {listItems.map((item, i) => (
                  <li key={i} className="text-zinc-700 dark:text-zinc-300">
                    {renderInline(item.text)}
                  </li>
                ))}
              </ol>
            );
          } else {
            elements.push(
              <ul key={`${keyPrefix}-ul`} className="list-disc list-inside space-y-1 pl-1">
                {listItems.map((item, i) => (
                  <li key={i} className="text-zinc-700 dark:text-zinc-300">
                    {renderInline(item.text)}
                  </li>
                ))}
              </ul>
            );
          }
          listItems = [];
        };

        lines.forEach((line, lIdx) => {
          const trimmed = line.trim();
          const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
          const orderedMatch = trimmed.match(/^\d+\.\s+(.*)$/);

          if (bulletMatch) {
            listItems.push({ text: bulletMatch[1], ordered: false });
          } else if (orderedMatch) {
            listItems.push({ text: orderedMatch[1], ordered: true });
          } else {
            flushList(`${bIdx}-${lIdx}`);
            if (!trimmed) {
              elements.push(<div key={`${bIdx}-${lIdx}-sp`} className="h-1" />);
            } else if (trimmed.startsWith('### ')) {
              elements.push(
                <h5 key={`${bIdx}-${lIdx}`} className="text-xs font-semibold text-amber-700 dark:text-amber-200 pt-1">
                  {renderInline(trimmed.slice(4))}
                </h5>
              );
            } else if (trimmed.startsWith('## ')) {
              elements.push(
                <h4
                  key={`${bIdx}-${lIdx}`}
                  className="text-sm font-semibold text-zinc-950 dark:text-white pt-2 pb-0.5 border-b border-zinc-200 dark:border-zinc-800/80"
                >
                  {renderInline(trimmed.slice(3))}
                </h4>
              );
            } else if (trimmed.startsWith('# ')) {
              elements.push(
                <h3 key={`${bIdx}-${lIdx}`} className="text-sm font-bold text-zinc-950 dark:text-white pt-1">
                  {renderInline(trimmed.slice(2))}
                </h3>
              );
            } else {
              elements.push(
                <p key={`${bIdx}-${lIdx}`} className="whitespace-pre-wrap">
                  {renderInline(line)}
                </p>
              );
            }
          }
        });

        flushList(`${bIdx}-end`);
        return <React.Fragment key={bIdx}>{elements}</React.Fragment>;
      })}
    </div>
  );
}

export const CodeExplanationModal: React.FC<CodeExplanationModalProps> = ({
  repoUrl,
  filePath,
  symbolName,
  gitRef,
  onClose,
}) => {
  const [detailLevel, setDetailLevel] = useState<ExplainDetailLevel>('detailed');
  const [retryNonce, setRetryNonce] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string>('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [result, setResult] = useState<ExplainCodeResponse | null>(null);
  const [errorState, setErrorState] = useState<{
    type: 'unconfigured' | 'provider';
    message: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const currentKey = `${repoUrl}|${filePath}|${symbolName ?? ''}|${gitRef ?? ''}|${detailLevel}|${retryNonce}`;
  const isLoading = loadedKey !== currentKey && !isStreaming;

  useEffect(() => {
    const controller = new AbortController();

    const runStream = async () => {
      const payload: ExplainCodeRequest = {
        url: repoUrl,
        file_path: filePath,
        ref: gitRef || null,
        symbol_name: symbolName || null,
        detail_level: detailLevel,
      };

      setIsStreaming(false);

      await streamCodeExplanation(
        payload,
        {
          onMetadata: (meta) => {
            if (controller.signal.aborted) return;
            setErrorState(null);
            setIsStreaming(true);
            setResult({
              owner: meta.owner,
              repo: meta.repo,
              file_path: meta.file_path,
              language: meta.language,
              symbol_name: meta.symbol_name,
              symbol_kind: meta.symbol_kind,
              start_line: meta.start_line,
              end_line: meta.end_line,
              detail_level: meta.detail_level,
              explanation: '',
              model: meta.model,
              processing_time_ms: 0,
            });
          },
          onToken: (delta) => {
            if (controller.signal.aborted) return;
            setResult((prev) =>
              prev ? { ...prev, explanation: prev.explanation + delta } : prev
            );
          },
          onDone: (done) => {
            if (controller.signal.aborted) return;
            setResult((prev) =>
              prev
                ? {
                    ...prev,
                    model: done.model || prev.model,
                    processing_time_ms: done.latency_ms,
                  }
                : prev
            );
            setIsStreaming(false);
            setLoadedKey(currentKey);
          },
          onError: (detail, statusCode) => {
            if (controller.signal.aborted) return;
            setIsStreaming(false);
            setResult(null);
            if (statusCode === 503) {
              setErrorState({
                type: 'unconfigured',
                message:
                  detail ||
                  'Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env.',
              });
            } else {
              setErrorState({
                type: 'provider',
                message: detail || 'Explanation request failed.',
              });
            }
            setLoadedKey(currentKey);
          },
        },
        controller.signal
      );
    };

    void runStream();

    return () => {
      controller.abort();
    };
  }, [repoUrl, filePath, symbolName, gitRef, detailLevel, retryNonce, currentKey]);

  const handleCopy = () => {
    if (result?.explanation) {
      navigator.clipboard.writeText(result.explanation).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="AI Code Explanation"
    >
      <div className="w-full max-w-3xl max-h-[88vh] rounded-lg bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0F0F12] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">AI Code Explanation</h3>
                {symbolName ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800/80 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 font-mono text-[11px]">
                    <Code2 className="w-3 h-3" />
                    {symbolName}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 font-mono text-[11px]">
                    <FileCode className="w-3 h-3" />
                    Full File
                  </span>
                )}
              </div>
              <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400 truncate" title={filePath}>
                {filePath}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
            title="Close explanation modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Detail Level Selector Bar */}
        <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800/80 bg-zinc-50 dark:bg-[#09090B] flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-mono text-zinc-500 mr-1">Detail Level:</span>
            {DETAIL_LEVELS.map((lvl) => (
              <button
                key={lvl.id}
                onClick={() => setDetailLevel(lvl.id)}
                title={lvl.hint}
                className={`px-2.5 py-1 rounded-md text-xs font-mono border transition-colors ${
                  detailLevel === lvl.id
                    ? 'bg-amber-50 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700/60 font-semibold'
                    : 'bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>

          {/* Metadata Badges (when loaded) */}
          {result && !isLoading && (
            <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-500 dark:text-zinc-400 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/50">
                L{result.start_line}–L{result.end_line}
              </span>
              <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                {result.model}
              </span>
              <span className="inline-flex items-center gap-1 text-zinc-500">
                <Clock className="w-3 h-3" />
                {result.processing_time_ms} ms
              </span>
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 transition-colors"
                title="Copy explanation markdown"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* Loading State */}
          {isLoading && (
            <div className="py-14 flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-10 h-10 rounded-full bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 flex items-center justify-center animate-pulse">
                <Loader2 className="w-5 h-5 text-amber-600 dark:text-amber-400 animate-spin" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Analyzing code &amp; generating explanation...
                </p>
                <p className="text-xs text-zinc-500 font-mono">
                  Mode: {detailLevel} • AST Symbol Slicing + Gemini Synthesis
                </p>
              </div>
            </div>
          )}

          {/* 503 Unconfigured State */}
          {!isLoading && errorState?.type === 'unconfigured' && (
            <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 flex items-start gap-3">
              <KeyRound className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Gemini API Key Required
                </h4>
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                  {errorState.message} Add{' '}
                  <code className="px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-mono text-[11px] text-amber-700 dark:text-amber-300">
                    GEMINI_API_KEY=your_key
                  </code>{' '}
                  to{' '}
                  <code className="px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-mono text-[11px] text-zinc-800 dark:text-zinc-300">
                    backend/.env
                  </code>{' '}
                  and restart the FastAPI server.
                </p>
              </div>
            </div>
          )}

          {/* 502 / Other Error State */}
          {!isLoading && errorState?.type === 'provider' && (
            <div className="p-4 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>{errorState.message}</span>
              </div>
              <button
                onClick={() => setRetryNonce((n) => n + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-100 dark:bg-rose-900/60 hover:bg-rose-200 dark:hover:bg-rose-800/70 text-rose-900 dark:text-rose-100 border border-rose-300 dark:border-rose-700/60 text-[11px] font-mono transition-colors shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Explanation Output */}
          {!isLoading && result && (
            <div className="rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800/80 p-4">
              {renderExplanationMarkdown(result.explanation)}
              {isStreaming && (
                <span
                  className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-zinc-900 dark:bg-zinc-100 animate-pulse"
                  aria-hidden="true"
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
