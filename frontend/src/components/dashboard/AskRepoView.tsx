'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  MessageSquareCode,
  Send,
  Square,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Loader2,
  AlertCircle,
  Database,
  KeyRound,
  RefreshCw,
  Copy,
  Check,
  FileCode,
  ExternalLink,
  Clock,
  X,
  BookOpen,
  Trash2,
} from 'lucide-react';
import { AskRepoRequest, AskRepoResponse, AskCitationItem } from '@/types';
import { streamRepositoryQuestion } from '@/lib/api';

interface AskRepoViewProps {
  owner: string;
  repo: string;
  repoUrl: string;
  onClose: () => void;
  onOpenVectorStore?: () => void;
  onSelectFile?: (filePath: string, lineRange?: { start: number; end: number }) => void;
}

const SAMPLE_QUESTIONS = [
  'How does error handling work in this repository?',
  'What are the main classes and how do they relate?',
  'Walk me through the core request/data flow.',
];

const TOP_K_OPTIONS = [4, 6, 10];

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

/**
 * Renders inline markdown tokens (**bold**, `code`) safely as React nodes.
 */
function renderInlineFormatting(text: string): React.ReactNode[] {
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
          className="px-1.5 py-0.5 mx-0.5 rounded bg-zinc-100 dark:bg-zinc-800/90 border border-zinc-300 dark:border-zinc-700/70 text-zinc-950 dark:text-zinc-100 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/**
 * Lightweight, safe Markdown-lite renderer for grounded RAG answers.
 * Preserves fenced code blocks, bullet lists, numbered lists, and line breaks.
 */
function renderFormattedAnswer(answer: string): React.ReactNode {
  const blocks = answer.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-3 text-xs sm:text-[13px] text-zinc-800 dark:text-zinc-200 leading-relaxed">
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
                <div className="px-3 py-1 bg-white dark:bg-[#0F0F12] border-b border-zinc-200 dark:border-zinc-800 text-[10px] font-mono text-zinc-500 uppercase">
                  {lang}
                </div>
              )}
              <pre className="p-3 text-[11px] font-mono text-zinc-900 dark:text-zinc-200 overflow-x-auto leading-relaxed">
                <code>{code.trimEnd()}</code>
              </pre>
            </div>
          );
        }

        const lines = block.split('\n');
        const elements: React.ReactNode[] = [];
        let listItems: { text: string; ordered: boolean; num?: string }[] = [];

        const flushList = (keyPrefix: string) => {
          if (listItems.length === 0) return;
          const isOrdered = listItems[0].ordered;
          if (isOrdered) {
            elements.push(
              <ol key={`${keyPrefix}-ol`} className="list-decimal list-inside space-y-1 pl-1">
                {listItems.map((item, i) => (
                  <li key={i} className="text-zinc-700 dark:text-zinc-300">
                    {renderInlineFormatting(item.text)}
                  </li>
                ))}
              </ol>
            );
          } else {
            elements.push(
              <ul key={`${keyPrefix}-ul`} className="list-disc list-inside space-y-1 pl-1">
                {listItems.map((item, i) => (
                  <li key={i} className="text-zinc-700 dark:text-zinc-300">
                    {renderInlineFormatting(item.text)}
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
          const orderedMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);

          if (bulletMatch) {
            listItems.push({ text: bulletMatch[1], ordered: false });
          } else if (orderedMatch) {
            listItems.push({ text: orderedMatch[2], ordered: true, num: orderedMatch[1] });
          } else {
            flushList(`${bIdx}-${lIdx}`);
            if (!trimmed) {
              elements.push(<div key={`${bIdx}-${lIdx}-sp`} className="h-1" />);
            } else if (trimmed.startsWith('### ')) {
              elements.push(
                <h5 key={`${bIdx}-${lIdx}`} className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 pt-1">
                  {renderInlineFormatting(trimmed.slice(4))}
                </h5>
              );
            } else if (trimmed.startsWith('## ')) {
              elements.push(
                <h4 key={`${bIdx}-${lIdx}`} className="text-sm font-semibold text-zinc-950 dark:text-white pt-1">
                  {renderInlineFormatting(trimmed.slice(3))}
                </h4>
              );
            } else {
              elements.push(
                <p key={`${bIdx}-${lIdx}`} className="whitespace-pre-wrap">
                  {renderInlineFormatting(line)}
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

export const AskRepoView: React.FC<AskRepoViewProps> = ({
  owner,
  repo,
  repoUrl,
  onOpenVectorStore,
  onSelectFile,
}) => {
  const [question, setQuestion] = useState('');
  const [lastSubmittedQuestion, setLastSubmittedQuestion] = useState('');
  const [topK, setTopK] = useState<number>(6);
  const [minSimilarity, setMinSimilarity] = useState<number>(0.2);
  const [languageFilter, setLanguageFilter] = useState('All');
  const [filePathFilter, setFilePathFilter] = useState('');
  const [showSettings, setShowSettings] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [history, setHistory] = useState<AskRepoResponse[]>([]);
  const [errorState, setErrorState] = useState<{
    type: 'unindexed' | 'unconfigured' | 'provider';
    message: string;
  } | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleStopStream = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsLoading(false);
    setIsStreaming(false);
  };

  const handleAsk = async (overrideQuestion?: string) => {
    const q = (overrideQuestion ?? question).trim();
    if (!q || isLoading) return;

    if (overrideQuestion) {
      setQuestion(overrideQuestion);
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLastSubmittedQuestion(q);
    setIsLoading(true);
    setIsStreaming(false);
    setErrorState(null);

    const payload: AskRepoRequest = {
      url: repoUrl,
      question: q,
      top_k: topK,
      min_similarity: minSimilarity,
      file_path_filter: filePathFilter.trim() ? filePathFilter.trim() : null,
      language_filter: languageFilter !== 'All' ? languageFilter : null,
    };

    let entryInserted = false;

    await streamRepositoryQuestion(
      payload,
      {
        onMetadata: (meta) => {
          entryInserted = true;
          setIsStreaming(true);
          const initialEntry: AskRepoResponse = {
            owner: meta.owner,
            repo: meta.repo,
            question: q,
            answer: '',
            model: meta.model,
            citations: meta.sources || [],
            processing_time_ms: 0,
          };
          setHistory((prev) => [initialEntry, ...prev]);
          setQuestion('');
        },
        onToken: (delta) => {
          setHistory((prev) => {
            if (prev.length === 0) return prev;
            const [first, ...rest] = prev;
            return [{ ...first, answer: first.answer + delta }, ...rest];
          });
        },
        onDone: (done) => {
          setHistory((prev) => {
            if (prev.length === 0) return prev;
            const [first, ...rest] = prev;
            return [
              {
                ...first,
                model: done.model || first.model,
                processing_time_ms: done.latency_ms,
              },
              ...rest,
            ];
          });
          setIsStreaming(false);
          setIsLoading(false);
        },
        onError: (detail, statusCode) => {
          if (entryInserted) {
            setHistory((prev) =>
              prev.length > 0 && !prev[0].answer ? prev.slice(1) : prev
            );
          }
          if (statusCode === 404) {
            setErrorState({
              type: 'unindexed',
              message:
                detail ||
                `Repository '${owner}/${repo}' is not indexed yet. Index its vectors first to enable Q&A.`,
            });
          } else if (statusCode === 503) {
            setErrorState({
              type: 'unconfigured',
              message:
                detail ||
                'Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env and restart the backend.',
            });
          } else {
            setErrorState({
              type: 'provider',
              message: detail || 'Q&A streaming request failed.',
            });
          }
          setIsStreaming(false);
          setIsLoading(false);
        },
      },
      controller.signal
    );

    if (abortControllerRef.current === controller) {
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    setIsLoading(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleAsk();
    }
  };

  const handleCopyAnswer = (answer: string, idx: number) => {
    navigator.clipboard.writeText(answer).then(() => {
      setCopiedIndex(idx);
      setTimeout(() => setCopiedIndex(null), 2000);
    });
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
          <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center">
            <MessageSquareCode className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">Repository Q&amp;A (RAG)</h3>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Ask architectural or implementation questions grounded in {owner}/{repo}&apos;s indexed code
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {history.length > 0 && (
            <button
              onClick={() => setHistory([])}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-zinc-300 dark:border-zinc-700/70 text-[11px] font-mono transition-colors"
              title="Clear Q&A session history"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear History</span>
            </button>
          )}
        </div>
      </div>

      {/* Question Input & Settings */}
      <div className="p-4 border-b border-zinc-200 dark:border-zinc-800/80 bg-zinc-50 dark:bg-zinc-950/40 space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
          <div className="relative flex-1">
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask a question about this repository (Enter to submit, Shift+Enter for newline)..."
              disabled={isLoading}
              className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700/80 text-sm text-zinc-900 dark:text-zinc-200 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500 focus:ring-1 focus:ring-zinc-400/40 dark:focus:ring-zinc-600/40 transition-all resize-none font-sans"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowSettings((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs font-medium transition-colors ${
                showSettings ||
                topK !== 6 ||
                minSimilarity !== 0.2 ||
                languageFilter !== 'All' ||
                filePathFilter.trim()
                  ? 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700'
                  : 'bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
              }`}
              title="Configure retrieval context parameters"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Context</span>
              {showSettings ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStopStream}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 font-medium text-xs transition-colors shadow-sm"
                title="Stop streaming response"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                onClick={() => handleAsk()}
                disabled={isLoading || !question.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 disabled:opacity-50 font-medium text-xs transition-colors shadow-sm"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Connecting...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Ask</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Context Settings Row */}
        {showSettings && (
          <div className="p-3.5 rounded-lg bg-zinc-100 dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs animate-in fade-in duration-100">
            {/* Top K */}
            <div className="space-y-1">
              <label className="text-zinc-600 dark:text-zinc-400 font-mono text-[11px] flex items-center justify-between">
                <span>Context Chunks (top_k):</span>
                <span className="text-zinc-700 dark:text-zinc-300 font-semibold">{topK}</span>
              </label>
              <div className="flex gap-1.5">
                {TOP_K_OPTIONS.map((k) => (
                  <button
                    key={k}
                    onClick={() => setTopK(k)}
                    className={`flex-1 py-1 rounded text-xs font-mono border transition-colors ${
                      topK === k
                        ? 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-100 border-zinc-600 font-semibold'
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
                <span className="text-zinc-700 dark:text-zinc-300 font-semibold">{minSimilarity.toFixed(2)}</span>
              </label>
              <input
                type="range"
                min="0.0"
                max="0.8"
                step="0.05"
                value={minSimilarity}
                onChange={(e) => setMinSimilarity(parseFloat(e.target.value))}
                className="w-full accent-zinc-200 cursor-pointer h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-lg"
              />
            </div>

            {/* Language Filter */}
            <div className="space-y-1">
              <label className="text-zinc-600 dark:text-zinc-400 font-mono text-[11px]">Language Filter:</label>
              <select
                value={languageFilter}
                onChange={(e) => setLanguageFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-200 text-xs font-mono focus:outline-none focus:border-zinc-500"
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
                placeholder="e.g. src/ or routes/"
                className="w-full px-2.5 py-1 rounded bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-200 text-xs font-mono placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
              />
            </div>
          </div>
        )}

        {/* Idle Sample Questions */}
        {history.length === 0 && !isLoading && !errorState && (
          <div className="flex items-center gap-2 flex-wrap pt-1">
            <span className="text-[11px] text-zinc-500 font-mono flex items-center gap-1">
              <MessageSquareCode className="w-3 h-3 text-zinc-700 dark:text-zinc-300" /> Sample questions:
            </span>
            {SAMPLE_QUESTIONS.map((sq) => (
              <button
                key={sq}
                onClick={() => handleAsk(sq)}
                className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 border border-zinc-200 dark:border-zinc-800 transition-colors text-left"
              >
                &ldquo;{sq}&rdquo;
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="p-4 space-y-4">
        {/* Loading State */}
        {isLoading && (
          <div className="py-10 flex flex-col items-center justify-center text-center space-y-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/40 border border-zinc-200 dark:border-zinc-800/80">
            <div className="w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center animate-pulse">
              <Loader2 className="w-5 h-5 text-zinc-700 dark:text-zinc-300 animate-spin" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-200">
                Retrieving code context &amp; generating grounded answer...
              </p>
              <p className="text-xs text-zinc-500 font-mono">
                FAISS Vector Retrieval • Gemini Grounded Synthesis
              </p>
            </div>
          </div>
        )}

        {/* 404 Unindexed Repository State */}
        {errorState?.type === 'unindexed' && !isLoading && (
          <div className="py-8 px-6 rounded-lg bg-amber-950/20 border border-amber-800/40 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mx-auto">
              <Database className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h4 className="text-sm font-semibold text-amber-200">Repository Not Indexed</h4>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">{errorState.message}</p>
            </div>
            {onOpenVectorStore && (
              <button
                onClick={onOpenVectorStore}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-zinc-950 dark:text-white font-medium text-xs transition-colors shadow-sm"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Index Repository in Vector Store</span>
              </button>
            )}
          </div>
        )}

        {/* 503 LLM Not Configured State */}
        {errorState?.type === 'unconfigured' && !isLoading && (
          <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1">
              <h4 className="text-xs font-semibold text-amber-200">
                Gemini API Key Required
              </h4>
              <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                {errorState.message} Add{' '}
                <code className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 font-mono text-[11px] text-amber-700 dark:text-amber-300">
                  GEMINI_API_KEY=your_key
                </code>{' '}
                to{' '}
                <code className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                  backend/.env
                </code>{' '}
                and restart the FastAPI server.
              </p>
            </div>
            <button
              onClick={() => setErrorState(null)}
              className="text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 502 / Network / Provider Error Banner */}
        {errorState?.type === 'provider' && !isLoading && (
          <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{errorState.message}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {lastSubmittedQuestion && (
                <button
                  onClick={() => handleAsk(lastSubmittedQuestion)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-900/60 hover:bg-rose-800/70 text-rose-100 border border-rose-700/60 text-[11px] font-mono transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
              <button
                onClick={() => setErrorState(null)}
                className="text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Session Q&A History List */}
        {history.length > 0 && (
          <div className="space-y-4">
            {history.map((entry, idx) => (
              <div
                key={`${entry.question}-${idx}`}
                className={`rounded-lg border overflow-hidden ${
                  idx === 0
                    ? 'bg-white dark:bg-[#0F0F12] border-zinc-200 dark:border-zinc-700 shadow-sm dark:shadow-lg'
                    : 'bg-white dark:bg-zinc-950/40 border-zinc-200 dark:border-zinc-800/80'
                }`}
              >
                {/* Question Header */}
                <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800/80 bg-zinc-50 dark:bg-zinc-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 font-mono text-[10px] shrink-0 mt-0.5">
                      Q
                    </span>
                    <p className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {entry.question}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono text-zinc-600 dark:text-zinc-400">
                    <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700">
                      {entry.model}
                    </span>
                    <span className="inline-flex items-center gap-1 text-zinc-500">
                      <Clock className="w-3 h-3" />
                      {entry.processing_time_ms} ms
                    </span>
                    <button
                      onClick={() => handleCopyAnswer(entry.answer, idx)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700 transition-colors"
                      title="Copy answer"
                    >
                      {copiedIndex === idx ? (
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
                </div>

                {/* Grounded Answer Body */}
                <div className="p-4 bg-white dark:bg-[#0F0F12]">
                  {renderFormattedAnswer(entry.answer)}
                  {isStreaming && idx === 0 && (
                    <span
                      className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-zinc-900 dark:bg-zinc-100 animate-pulse"
                      aria-hidden="true"
                    />
                  )}
                </div>

                {/* Sources & Citations */}
                {entry.citations.length > 0 && (
                  <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/80 dark:bg-[#0A0A0D] space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                      <BookOpen className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-300" />
                      <span>Sources &amp; Citations ({entry.citations.length})</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {entry.citations.map((cit: AskCitationItem, cIdx: number) => (
                        <div
                          key={`${cit.chunk_id}-${cIdx}`}
                          className="p-2.5 rounded-lg bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800/90 flex items-center justify-between gap-2 text-xs font-mono"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 text-zinc-900 dark:text-zinc-200 truncate">
                              <span className="text-zinc-500 text-[10px]">[{cIdx + 1}]</span>
                              <span className="truncate font-semibold" title={cit.file_path}>
                                {cit.file_path}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                              <span className="text-zinc-700 dark:text-zinc-300">
                                L{cit.start_line}–L{cit.end_line}
                              </span>
                              {cit.symbol_name && (
                                <>
                                  <span className="text-zinc-600">•</span>
                                  <span className="text-zinc-700 dark:text-zinc-300 truncate">{cit.symbol_name}</span>
                                </>
                              )}
                              <span className="text-zinc-600">•</span>
                              <span className="text-emerald-600 dark:text-emerald-400">
                                {formatSimilarity(cit.similarity_score)}
                              </span>
                            </div>
                          </div>

                          {onSelectFile && (
                            <button
                              onClick={() =>
                                onSelectFile(cit.file_path, {
                                  start: cit.start_line,
                                  end: cit.end_line,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white border border-zinc-300 dark:border-zinc-700 text-[11px] shrink-0 transition-colors"
                              title={`Open ${cit.file_path} in Code Viewer`}
                            >
                              <FileCode className="w-3 h-3 text-zinc-600 dark:text-zinc-400" />
                              <span>View File</span>
                              <ExternalLink className="w-2.5 h-2.5 text-zinc-500" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
