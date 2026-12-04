'use client';

import React, { useState, useMemo } from 'react';
import {
  BrainCircuit,
  Boxes,
  GitGraph,
  Search,
  X,
  AlertTriangle,
  CheckCircle,
  Layers,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import {
  AnalyzeRepoResponse,
  SymbolItem,
} from '@/types';

interface CodeIntelligenceViewProps {
  data: AnalyzeRepoResponse;
  onClose: () => void;
  onSelectFile?: (filePath: string, lineRange?: { start: number; end: number }) => void;
  onExplainSymbol?: (filePath: string, symbolName: string) => void;
}

export const CodeIntelligenceView: React.FC<CodeIntelligenceViewProps> = ({
  data,
  onClose,
  onSelectFile,
  onExplainSymbol,
}) => {
  const { summary, file_symbols, dependency_graph, owner, repo, ref } = data;

  const [activeTab, setActiveTab] = useState<'symbols' | 'files' | 'dependencies'>('symbols');
  const [symbolSearch, setSymbolSearch] = useState('');
  const [selectedKind, setSelectedKind] = useState<string>('all');
  const [depFilter, setDepFilter] = useState<'all' | 'internal' | 'external'>('all');
  const [expandedFiles, setExpandedFiles] = useState<Record<string, boolean>>({});

  const toggleFile = (path: string) => {
    setExpandedFiles((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  const allSymbols = useMemo(() => {
    const list: SymbolItem[] = [];
    file_symbols.forEach((fs) => {
      fs.symbols.forEach((s) => list.push(s));
    });
    return list;
  }, [file_symbols]);

  const filteredSymbols = useMemo(() => {
    return allSymbols.filter((s) => {
      const matchesKind =
        selectedKind === 'all' || s.symbol_type.toLowerCase() === selectedKind.toLowerCase();
      const q = symbolSearch.toLowerCase().trim();
      const matchesQuery =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.file_path.toLowerCase().includes(q) ||
        (s.parent_symbol && s.parent_symbol.toLowerCase().includes(q));
      return matchesKind && matchesQuery;
    });
  }, [allSymbols, selectedKind, symbolSearch]);

  const filteredDeps = useMemo(() => {
    return dependency_graph.dependencies.filter((d) => {
      if (depFilter === 'all') return true;
      return d.dependency_type.toLowerCase() === depFilter;
    });
  }, [dependency_graph.dependencies, depFilter]);

  const getBadgeStyle = (kind: string) => {
    switch (kind.toLowerCase()) {
      case 'class':
        return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/50';
      case 'function':
        return 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/50';
      case 'method':
        return 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700';
      case 'interface':
        return 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700';
      case 'struct':
        return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50';
      case 'enum':
        return 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/50';
      case 'import':
        return 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800';
      case 'export':
        return 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700';
      default:
        return 'bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800';
    }
  };

  return (
    <div
      className="bg-zinc-50 dark:bg-[#09090B] p-5 space-y-5 animate-in fade-in duration-150"
      aria-label="Code Intelligence Panel"
    >
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BrainCircuit className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
            <h3 className="text-base font-semibold text-zinc-950 dark:text-white font-sans tracking-tight">
              Code Intelligence
            </h3>
            <span className="text-xs font-mono text-zinc-500">
              ({owner}/{repo} @ {ref})
            </span>
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            AST declarations, symbol hierarchy, and cross-file import topology.
          </p>
        </div>

        <button
          onClick={onClose}
          className="p-1 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors self-start"
          aria-label="Close Code Intelligence view"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Structured Metrics Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
        <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80">
          <span className="text-[11px] text-zinc-600 dark:text-zinc-400 block">Total Symbols</span>
          <span className="text-sm font-bold text-zinc-950 dark:text-white">{summary.total_symbols}</span>
        </div>
        <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80">
          <span className="text-[11px] text-amber-600 dark:text-amber-400 block">Classes</span>
          <span className="text-sm font-bold text-amber-700 dark:text-amber-300">{summary.total_classes}</span>
        </div>
        <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80">
          <span className="text-[11px] text-blue-400 block">Functions &amp; Methods</span>
          <span className="text-sm font-bold text-blue-300">{summary.total_functions + summary.total_methods}</span>
        </div>
        <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80">
          <span className="text-[11px] text-zinc-700 dark:text-zinc-300 block">Interfaces &amp; Structs</span>
          <span className="text-sm font-bold text-zinc-950 dark:text-zinc-100">{summary.total_interfaces + summary.total_structs}</span>
        </div>
      </div>

      {/* Circular Dependency Warning Banner */}
      {dependency_graph.circular_dependencies.length > 0 && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs space-y-1.5">
          <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-semibold font-sans">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>Circular Dependency Cycles ({dependency_graph.circular_dependencies.length})</span>
          </div>
          <div className="space-y-1 font-mono text-[11px] text-rose-200/90 pl-6">
            {dependency_graph.circular_dependencies.map((cycle, idx) => (
              <div key={idx} className="flex items-center gap-1.5 flex-wrap">
                <span className="text-rose-600 dark:text-rose-400">#{idx + 1}:</span>
                {cycle.map((node, cidx) => (
                  <React.Fragment key={cidx}>
                    <span className="px-1.5 py-0.5 rounded bg-rose-900/60 border border-rose-800/60">
                      {node}
                    </span>
                    {cidx < cycle.length - 1 && <ArrowRight className="w-3 h-3 text-rose-600 dark:text-rose-400 inline" />}
                  </React.Fragment>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs and Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-zinc-200 dark:border-zinc-800/60">
        <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900 p-0.5 rounded-lg border border-zinc-200 dark:border-zinc-800 w-fit">
          <button
            onClick={() => setActiveTab('symbols')}
            className={`px-2.5 py-1 rounded text-xs font-mono transition-colors flex items-center gap-1.5 ${
              activeTab === 'symbols'
                ? 'bg-zinc-100 text-zinc-950 font-medium'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>Symbols ({filteredSymbols.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('files')}
            className={`px-2.5 py-1 rounded text-xs font-mono transition-colors flex items-center gap-1.5 ${
              activeTab === 'files'
                ? 'bg-zinc-100 text-zinc-950 font-medium'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Files ({file_symbols.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('dependencies')}
            className={`px-2.5 py-1 rounded text-xs font-mono transition-colors flex items-center gap-1.5 ${
              activeTab === 'dependencies'
                ? 'bg-zinc-100 text-zinc-950 font-medium'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <GitGraph className="w-3.5 h-3.5" />
            <span>Dependencies ({dependency_graph.dependencies.length})</span>
          </button>
        </div>

        {/* Tab 1: Filters */}
        {activeTab === 'symbols' && (
          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by symbol kind"
              value={selectedKind}
              onChange={(e) => setSelectedKind(e.target.value)}
              className="h-7 px-2 rounded-lg bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-200 font-mono focus:outline-none focus:border-zinc-600"
            >
              <option value="all">All Kinds</option>
              <option value="class">Classes</option>
              <option value="function">Functions</option>
              <option value="method">Methods</option>
              <option value="interface">Interfaces</option>
              <option value="struct">Structs</option>
              <option value="enum">Enums</option>
              <option value="import">Imports</option>
            </select>

            <div className="relative">
              <Search className="w-3 h-3 absolute left-2.5 top-1/2 -tranzinc-y-1/2 text-zinc-500" />
              <input
                type="text"
                aria-label="Search symbols"
                value={symbolSearch}
                onChange={(e) => setSymbolSearch(e.target.value)}
                placeholder="Search symbol..."
                className="h-7 pl-7 pr-2.5 rounded-lg bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600 font-mono w-36 sm:w-44"
              />
            </div>
          </div>
        )}

        {/* Tab 3: Filter */}
        {activeTab === 'dependencies' && (
          <div className="flex items-center gap-1 text-xs font-mono">
            <button
              onClick={() => setDepFilter('all')}
              className={`px-2 py-0.5 rounded ${depFilter === 'all' ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-950 dark:text-white' : 'text-zinc-600 dark:text-zinc-400'}`}
            >
              All
            </button>
            <button
              onClick={() => setDepFilter('internal')}
              className={`px-2 py-0.5 rounded ${depFilter === 'internal' ? 'bg-zinc-100 dark:bg-zinc-800 text-emerald-700 dark:text-emerald-300' : 'text-zinc-600 dark:text-zinc-400'}`}
            >
              Internal
            </button>
            <button
              onClick={() => setDepFilter('external')}
              className={`px-2 py-0.5 rounded ${depFilter === 'external' ? 'bg-zinc-100 dark:bg-zinc-800 text-blue-300' : 'text-zinc-600 dark:text-zinc-400'}`}
            >
              External
            </button>
          </div>
        )}
      </div>

      {/* CONTENT TAB 1: Symbol Explorer */}
      {activeTab === 'symbols' && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800/80 overflow-hidden bg-[#FAFAFA] dark:bg-[#050507]">
          <div className="max-h-72 overflow-y-auto divide-y divide-zinc-800/60 font-mono text-xs">
            {filteredSymbols.length > 0 ? (
              filteredSymbols.map((sym, idx) => (
                <div
                  key={`${sym.file_path}-${sym.name}-${idx}`}
                  className="flex items-center justify-between px-3.5 py-2 hover:bg-zinc-900/40 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] uppercase border font-semibold ${getBadgeStyle(
                        sym.symbol_type
                      )}`}
                    >
                      {sym.symbol_type}
                    </span>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-200 truncate">{sym.name}</span>
                    {sym.parent_symbol && (
                      <span className="text-[10px] text-zinc-500 truncate">
                        in <span className="text-zinc-700 dark:text-zinc-300">{sym.parent_symbol}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 text-[11px] text-zinc-500 ml-2">
                    {onSelectFile ? (
                      <button
                        onClick={() =>
                          onSelectFile(sym.file_path, {
                            start: sym.start_line,
                            end: sym.end_line,
                          })
                        }
                        className="inline-flex items-center gap-1.5 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
                        title={`Open ${sym.file_path} at L${sym.start_line}–L${sym.end_line}`}
                      >
                        <span className="truncate max-w-[180px]">{sym.file_path}</span>
                        <span className="text-zinc-600">L{sym.start_line}</span>
                      </button>
                    ) : (
                      <>
                        <span className="truncate max-w-[180px]">{sym.file_path}</span>
                        <span className="text-zinc-600">L{sym.start_line}</span>
                      </>
                    )}
                    {onExplainSymbol && sym.symbol_type !== 'import' && (
                      <button
                        onClick={() => onExplainSymbol(sym.file_path, sym.name)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/60 hover:bg-amber-900/70 text-amber-700 dark:text-amber-300 border border-amber-800/50 text-[10px] font-mono transition-colors"
                        title={`Explain ${sym.name} with AI`}
                      >
                        <Sparkles className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
                        <span>Explain</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-xs text-zinc-500">
                No symbols matched &quot;{symbolSearch}&quot;
              </div>
            )}
          </div>
        </div>
      )}

      {/* CONTENT TAB 2: Files & Hierarchies */}
      {activeTab === 'files' && (
        <div className="space-y-2">
          {file_symbols.map((fs) => {
            const isExpanded = !!expandedFiles[fs.file_path];
            const nonImportSymbols = fs.symbols.filter((s) => s.symbol_type !== 'import');

            return (
              <div
                key={fs.file_path}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800/80 overflow-hidden bg-[#FAFAFA] dark:bg-[#050507]"
              >
                <button
                  onClick={() => toggleFile(fs.file_path)}
                  className="w-full flex items-center justify-between px-3 py-2 hover:bg-zinc-900/40 text-left transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-300 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    )}
                    <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-200 truncate">
                      {fs.file_path}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 font-mono text-[10px] border border-zinc-200 dark:border-zinc-800">
                      {fs.language}
                    </span>
                    {fs.has_syntax_errors ? (
                      <span className="px-1.5 py-0.5 rounded bg-rose-950/60 text-rose-700 dark:text-rose-300 font-mono text-[10px] border border-rose-800/60">
                        Syntax Warning
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] border border-emerald-800/60">
                        AST Valid
                      </span>
                    )}
                  </div>

                  <span className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 ml-2">
                    {nonImportSymbols.length} declarations
                  </span>
                </button>

                {isExpanded && (
                  <div className="border-t border-zinc-200 dark:border-zinc-800/60 p-3 bg-[#080B12] space-y-1.5">
                    {nonImportSymbols.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {nonImportSymbols.map((sym, sidx) => (
                          <div
                            key={sidx}
                            onClick={() =>
                              onSelectFile &&
                              onSelectFile(fs.file_path, {
                                start: sym.start_line,
                                end: sym.end_line,
                              })
                            }
                            className="p-1.5 px-2 rounded bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs font-mono cursor-pointer hover:border-zinc-700"
                            title="Click to view file source code"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`px-1 py-px rounded text-[9px] uppercase border font-semibold ${getBadgeStyle(
                                  sym.symbol_type
                                )}`}
                              >
                                {sym.symbol_type}
                              </span>
                              <span className="text-zinc-900 dark:text-zinc-200 truncate">{sym.name}</span>
                            </div>
                            <span className="text-zinc-600 text-[10px] ml-2">L{sym.start_line}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-zinc-500 font-mono">No declarations found in this file.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* CONTENT TAB 3: Dependency Graph */}
      {activeTab === 'dependencies' && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800/80 overflow-hidden bg-[#FAFAFA] dark:bg-[#050507]">
          <div className="max-h-72 overflow-y-auto divide-y divide-zinc-800/60 font-mono text-xs">
            {filteredDeps.length > 0 ? (
              filteredDeps.map((dep, idx) => (
                <div
                  key={`${dep.source_file}-${dep.imported_module}-${idx}`}
                  className="flex items-center justify-between px-3.5 py-2 hover:bg-zinc-900/40 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="text-zinc-700 dark:text-zinc-300 truncate">{dep.source_file}</span>
                    <ArrowRight className="w-3 h-3 text-zinc-700 dark:text-zinc-300 shrink-0" />
                    <span className="text-zinc-950 dark:text-zinc-100 font-semibold truncate">{dep.imported_module}</span>
                  </div>

                  <div className="ml-2 shrink-0">
                    {dep.resolved_target_file ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-800/50">
                        <CheckCircle className="w-3 h-3" />
                        <span>&rarr; {dep.resolved_target_file}</span>
                      </span>
                    ) : (
                      <span className="text-[10px] text-zinc-500 bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800">
                        {dep.dependency_type}
                      </span>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-xs text-zinc-500">
                No dependencies matched filter &quot;{depFilter}&quot;
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
