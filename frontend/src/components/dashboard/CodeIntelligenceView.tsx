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
  onSelectFile?: (filePath: string) => void;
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
        return 'bg-amber-950/60 text-amber-300 border-amber-800/50';
      case 'function':
        return 'bg-blue-950/60 text-blue-300 border-blue-800/50';
      case 'method':
        return 'bg-cyan-950/60 text-cyan-300 border-cyan-800/50';
      case 'interface':
        return 'bg-purple-950/60 text-purple-300 border-purple-800/50';
      case 'struct':
        return 'bg-emerald-950/60 text-emerald-300 border-emerald-800/50';
      case 'enum':
        return 'bg-rose-950/60 text-rose-300 border-rose-800/50';
      case 'import':
        return 'bg-slate-900 text-slate-400 border-slate-800';
      case 'export':
        return 'bg-indigo-950/60 text-indigo-300 border-indigo-800/50';
      default:
        return 'bg-slate-900 text-slate-300 border-slate-800';
    }
  };

  return (
    <div
      className="rounded-2xl bg-[#090D15] border border-violet-500/30 p-5 space-y-5 animate-in fade-in duration-150"
      aria-label="Code Intelligence Panel"
    >
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BrainCircuit className="w-4 h-4 text-violet-400" />
            <h3 className="text-base font-semibold text-white font-sans tracking-tight">
              Code Intelligence
            </h3>
            <span className="text-xs font-mono text-slate-500">
              ({owner}/{repo} @ {ref})
            </span>
          </div>
          <p className="text-xs text-slate-400">
            AST declarations, symbol hierarchy, and cross-file import topology.
          </p>
        </div>

        <button
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors self-start"
          aria-label="Close Code Intelligence view"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Structured Metrics Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
        <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
          <span className="text-[11px] text-slate-400 block">Total Symbols</span>
          <span className="text-sm font-bold text-white">{summary.total_symbols}</span>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
          <span className="text-[11px] text-amber-400 block">Classes</span>
          <span className="text-sm font-bold text-amber-300">{summary.total_classes}</span>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
          <span className="text-[11px] text-blue-400 block">Functions &amp; Methods</span>
          <span className="text-sm font-bold text-blue-300">{summary.total_functions + summary.total_methods}</span>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
          <span className="text-[11px] text-purple-400 block">Interfaces &amp; Structs</span>
          <span className="text-sm font-bold text-purple-300">{summary.total_interfaces + summary.total_structs}</span>
        </div>
      </div>

      {/* Circular Dependency Warning Banner */}
      {dependency_graph.circular_dependencies.length > 0 && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs space-y-1.5">
          <div className="flex items-center gap-2 text-rose-300 font-semibold font-sans">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>Circular Dependency Cycles ({dependency_graph.circular_dependencies.length})</span>
          </div>
          <div className="space-y-1 font-mono text-[11px] text-rose-200/90 pl-6">
            {dependency_graph.circular_dependencies.map((cycle, idx) => (
              <div key={idx} className="flex items-center gap-1.5 flex-wrap">
                <span className="text-rose-400">#{idx + 1}:</span>
                {cycle.map((node, cidx) => (
                  <React.Fragment key={cidx}>
                    <span className="px-1.5 py-0.2 rounded bg-rose-900/60 border border-rose-800/60">
                      {node}
                    </span>
                    {cidx < cycle.length - 1 && <ArrowRight className="w-3 h-3 text-rose-400 inline" />}
                  </React.Fragment>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs and Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-slate-800/60">
        <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800 w-fit">
          <button
            onClick={() => setActiveTab('symbols')}
            className={`px-2.5 py-1 rounded text-xs font-mono transition-colors flex items-center gap-1.5 ${
              activeTab === 'symbols'
                ? 'bg-violet-600 text-white font-medium'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>Symbols ({filteredSymbols.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('files')}
            className={`px-2.5 py-1 rounded text-xs font-mono transition-colors flex items-center gap-1.5 ${
              activeTab === 'files'
                ? 'bg-violet-600 text-white font-medium'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Files ({file_symbols.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('dependencies')}
            className={`px-2.5 py-1 rounded text-xs font-mono transition-colors flex items-center gap-1.5 ${
              activeTab === 'dependencies'
                ? 'bg-violet-600 text-white font-medium'
                : 'text-slate-400 hover:text-slate-200'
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
              className="h-7 px-2 rounded-lg bg-[#0F141F] border border-slate-800 text-xs text-slate-200 font-mono focus:outline-none focus:border-violet-500"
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
              <Search className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                aria-label="Search symbols"
                value={symbolSearch}
                onChange={(e) => setSymbolSearch(e.target.value)}
                placeholder="Search symbol..."
                className="h-7 pl-7 pr-2.5 rounded-lg bg-[#0F141F] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 font-mono w-36 sm:w-44"
              />
            </div>
          </div>
        )}

        {/* Tab 3: Filter */}
        {activeTab === 'dependencies' && (
          <div className="flex items-center gap-1 text-xs font-mono">
            <button
              onClick={() => setDepFilter('all')}
              className={`px-2 py-0.5 rounded ${depFilter === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400'}`}
            >
              All
            </button>
            <button
              onClick={() => setDepFilter('internal')}
              className={`px-2 py-0.5 rounded ${depFilter === 'internal' ? 'bg-slate-800 text-emerald-300' : 'text-slate-400'}`}
            >
              Internal
            </button>
            <button
              onClick={() => setDepFilter('external')}
              className={`px-2 py-0.5 rounded ${depFilter === 'external' ? 'bg-slate-800 text-blue-300' : 'text-slate-400'}`}
            >
              External
            </button>
          </div>
        )}
      </div>

      {/* CONTENT TAB 1: Symbol Explorer */}
      {activeTab === 'symbols' && (
        <div className="rounded-lg border border-slate-800/80 overflow-hidden bg-[#070A10]">
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/60 font-mono text-xs">
            {filteredSymbols.length > 0 ? (
              filteredSymbols.map((sym, idx) => (
                <div
                  key={`${sym.file_path}-${sym.name}-${idx}`}
                  className="flex items-center justify-between px-3.5 py-2 hover:bg-slate-900/40 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={`px-1.5 py-0.2 rounded text-[10px] uppercase border font-semibold ${getBadgeStyle(
                        sym.symbol_type
                      )}`}
                    >
                      {sym.symbol_type}
                    </span>
                    <span className="font-semibold text-slate-200 truncate">{sym.name}</span>
                    {sym.parent_symbol && (
                      <span className="text-[10px] text-slate-500 truncate">
                        in <span className="text-violet-400">{sym.parent_symbol}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-500 ml-2">
                    <span className="truncate max-w-[180px]">{sym.file_path}</span>
                    <span className="text-slate-600">L{sym.start_line}</span>
                    {onExplainSymbol && sym.symbol_type !== 'import' && (
                      <button
                        onClick={() => onExplainSymbol(sym.file_path, sym.name)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/60 hover:bg-amber-900/70 text-amber-300 border border-amber-800/50 text-[10px] font-mono transition-colors"
                        title={`Explain ${sym.name} with AI`}
                      >
                        <Sparkles className="w-2.5 h-2.5 text-amber-400" />
                        <span>Explain</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-xs text-slate-500">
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
                className="rounded-lg border border-slate-800/80 overflow-hidden bg-[#070A10]"
              >
                <button
                  onClick={() => toggleFile(fs.file_path)}
                  className="w-full flex items-center justify-between px-3 py-2 hover:bg-slate-900/40 text-left transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    <span className="font-mono text-xs font-semibold text-slate-200 truncate">
                      {fs.file_path}
                    </span>
                    <span className="px-1.5 py-0.2 rounded bg-slate-900 text-slate-400 font-mono text-[10px] border border-slate-800">
                      {fs.language}
                    </span>
                    {fs.has_syntax_errors ? (
                      <span className="px-1.5 py-0.2 rounded bg-rose-950/60 text-rose-300 font-mono text-[10px] border border-rose-800/60">
                        Syntax Warning
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.2 rounded bg-emerald-950/60 text-emerald-300 font-mono text-[10px] border border-emerald-800/60">
                        AST Valid
                      </span>
                    )}
                  </div>

                  <span className="text-[11px] font-mono text-slate-400 ml-2">
                    {nonImportSymbols.length} declarations
                  </span>
                </button>

                {isExpanded && (
                  <div className="border-t border-slate-800/60 p-3 bg-[#080B12] space-y-1.5">
                    {nonImportSymbols.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {nonImportSymbols.map((sym, sidx) => (
                          <div
                            key={sidx}
                            onClick={() => onSelectFile && onSelectFile(fs.file_path)}
                            className="p-1.5 px-2 rounded bg-slate-900/60 border border-slate-800 flex items-center justify-between text-xs font-mono cursor-pointer hover:border-slate-700"
                            title="Click to view file source code"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`px-1 py-0.1 rounded text-[9px] uppercase border font-semibold ${getBadgeStyle(
                                  sym.symbol_type
                                )}`}
                              >
                                {sym.symbol_type}
                              </span>
                              <span className="text-slate-200 truncate">{sym.name}</span>
                            </div>
                            <span className="text-slate-600 text-[10px] ml-2">L{sym.start_line}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 font-mono">No declarations found in this file.</p>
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
        <div className="rounded-lg border border-slate-800/80 overflow-hidden bg-[#070A10]">
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/60 font-mono text-xs">
            {filteredDeps.length > 0 ? (
              filteredDeps.map((dep, idx) => (
                <div
                  key={`${dep.source_file}-${dep.imported_module}-${idx}`}
                  className="flex items-center justify-between px-3.5 py-2 hover:bg-slate-900/40 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="text-slate-300 truncate">{dep.source_file}</span>
                    <ArrowRight className="w-3 h-3 text-violet-400 shrink-0" />
                    <span className="text-violet-300 font-semibold truncate">{dep.imported_module}</span>
                  </div>

                  <div className="ml-2 shrink-0">
                    {dep.resolved_target_file ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 bg-emerald-950/60 px-1.5 py-0.2 rounded border border-emerald-800/50">
                        <CheckCircle className="w-3 h-3" />
                        <span>&rarr; {dep.resolved_target_file}</span>
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500 bg-slate-900 px-1.5 py-0.2 rounded border border-slate-800">
                        {dep.dependency_type}
                      </span>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-xs text-slate-500">
                No dependencies matched filter &quot;{depFilter}&quot;
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
