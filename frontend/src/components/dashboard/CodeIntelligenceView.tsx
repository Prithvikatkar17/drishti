'use client';

import React, { useState, useMemo } from 'react';
import {
  BrainCircuit,
  Boxes,
  GitGraph,
  Search,
  Filter,
  X,
  AlertTriangle,
  CheckCircle,
  Layers,
  ArrowRight,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Code,
  Package,
} from 'lucide-react';
import {
  AnalyzeRepoResponse,
  SymbolItem,
  FileSymbols,
  DependencyItem,
} from '@/types';

interface CodeIntelligenceViewProps {
  data: AnalyzeRepoResponse;
  onClose: () => void;
  onSelectFile?: (filePath: string) => void;
}

export const CodeIntelligenceView: React.FC<CodeIntelligenceViewProps> = ({
  data,
  onClose,
  onSelectFile,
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

  // Flatten all symbols
  const allSymbols = useMemo(() => {
    const list: SymbolItem[] = [];
    file_symbols.forEach((fs) => {
      fs.symbols.forEach((s) => list.push(s));
    });
    return list;
  }, [file_symbols]);

  // Filter symbols by kind and search query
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

  // Filter dependencies
  const filteredDeps = useMemo(() => {
    return dependency_graph.dependencies.filter((d) => {
      if (depFilter === 'all') return true;
      return d.dependency_type.toLowerCase() === depFilter;
    });
  }, [dependency_graph.dependencies, depFilter]);

  // Helper for symbol type badges
  const getBadgeStyle = (kind: string) => {
    switch (kind.toLowerCase()) {
      case 'class':
        return 'bg-amber-950/70 text-amber-300 border-amber-800/60';
      case 'function':
        return 'bg-blue-950/70 text-blue-300 border-blue-800/60';
      case 'method':
        return 'bg-cyan-950/70 text-cyan-300 border-cyan-800/60';
      case 'interface':
        return 'bg-purple-950/70 text-purple-300 border-purple-800/60';
      case 'struct':
        return 'bg-emerald-950/70 text-emerald-300 border-emerald-800/60';
      case 'enum':
        return 'bg-rose-950/70 text-rose-300 border-rose-800/60';
      case 'import':
        return 'bg-slate-900 text-slate-400 border-slate-800';
      case 'export':
        return 'bg-indigo-950/70 text-indigo-300 border-indigo-800/60';
      default:
        return 'bg-slate-900 text-slate-300 border-slate-800';
    }
  };

  return (
    <section
      className="rounded-3xl bg-[#090D16] border border-violet-500/40 p-5 sm:p-7 shadow-2xl shadow-violet-950/40 space-y-6 animate-in fade-in zoom-in-98 duration-200"
      aria-label="Code Intelligence Panel"
    >
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-950/70 text-violet-300 border border-violet-800/60 font-mono">
              <BrainCircuit className="w-3.5 h-3.5" />
              <span>Phase 4: Tree-sitter Code Intelligence</span>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-slate-400 font-mono text-[11px] border border-slate-800">
              Ref: {ref}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-slate-400 font-mono text-[11px] border border-slate-800">
              {data.analyzed_files_count} files analyzed
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-bold text-white font-sans tracking-tight">
            Code Intelligence &amp; Architectural Topology
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-3xl leading-relaxed">
            Parsed AST symbols, class hierarchies, function signatures, and cross-file import relationships for{' '}
            <span className="font-mono text-slate-200">{owner}/{repo}</span>.
          </p>
        </div>

        <button
          onClick={onClose}
          className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors self-start"
          aria-label="Close Code Intelligence view"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Aggregate Metric Highlights */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        <div className="p-3 rounded-2xl bg-[#0C101A] border border-slate-800/80 space-y-1">
          <span className="text-[11px] font-mono text-slate-400 block">Total Symbols</span>
          <span className="text-base font-bold text-white font-mono">{summary.total_symbols.toLocaleString()}</span>
        </div>
        <div className="p-3 rounded-2xl bg-[#0C101A] border border-slate-800/80 space-y-1">
          <span className="text-[11px] font-mono text-amber-400 block">Classes</span>
          <span className="text-base font-bold text-amber-300 font-mono">{summary.total_classes}</span>
        </div>
        <div className="p-3 rounded-2xl bg-[#0C101A] border border-slate-800/80 space-y-1">
          <span className="text-[11px] font-mono text-blue-400 block">Functions</span>
          <span className="text-base font-bold text-blue-300 font-mono">{summary.total_functions}</span>
        </div>
        <div className="p-3 rounded-2xl bg-[#0C101A] border border-slate-800/80 space-y-1">
          <span className="text-[11px] font-mono text-cyan-400 block">Methods</span>
          <span className="text-base font-bold text-cyan-300 font-mono">{summary.total_methods}</span>
        </div>
        <div className="p-3 rounded-2xl bg-[#0C101A] border border-slate-800/80 space-y-1">
          <span className="text-[11px] font-mono text-purple-400 block">Interfaces/Structs</span>
          <span className="text-base font-bold text-purple-300 font-mono">{summary.total_interfaces + summary.total_structs}</span>
        </div>
        <div className="p-3 rounded-2xl bg-[#0C101A] border border-slate-800/80 space-y-1">
          <span className="text-[11px] font-mono text-indigo-400 block">Imports</span>
          <span className="text-base font-bold text-indigo-300 font-mono">{summary.total_imports}</span>
        </div>
        <div className="p-3 rounded-2xl bg-[#0C101A] border border-slate-800/80 space-y-1">
          <span className="text-[11px] font-mono text-rose-400 block">Circular Cycles</span>
          <span className="text-base font-bold text-rose-300 font-mono">
            {dependency_graph.circular_dependencies.length}
          </span>
        </div>
      </div>

      {/* Circular Dependency Warning Banner (if detected) */}
      {dependency_graph.circular_dependencies.length > 0 && (
        <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-800/60 text-xs space-y-2">
          <div className="flex items-center gap-2 text-rose-300 font-semibold font-sans">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>Circular Dependencies Detected ({dependency_graph.circular_dependencies.length} cycle{dependency_graph.circular_dependencies.length !== 1 ? 's' : ''})</span>
          </div>
          <div className="space-y-1 font-mono text-[11px] text-rose-200/90 pl-6">
            {dependency_graph.circular_dependencies.map((cycle, idx) => (
              <div key={idx} className="flex items-center gap-1.5 flex-wrap">
                <span className="text-rose-400">Cycle #{idx + 1}:</span>
                {cycle.map((node, cidx) => (
                  <React.Fragment key={cidx}>
                    <span className="px-1.5 py-0.5 rounded bg-rose-900/60 border border-rose-800/60">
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

      {/* Tab Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800/60">
        <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800 w-fit">
          <button
            onClick={() => setActiveTab('symbols')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors flex items-center gap-1.5 ${
              activeTab === 'symbols'
                ? 'bg-violet-600 text-white font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>Symbol Explorer ({filteredSymbols.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('files')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors flex items-center gap-1.5 ${
              activeTab === 'files'
                ? 'bg-violet-600 text-white font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Files &amp; Hierarchies ({file_symbols.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('dependencies')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors flex items-center gap-1.5 ${
              activeTab === 'dependencies'
                ? 'bg-violet-600 text-white font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <GitGraph className="w-3.5 h-3.5" />
            <span>Dependency Graph ({dependency_graph.dependencies.length})</span>
          </button>
        </div>

        {/* Tab 1: Filters & Search */}
        {activeTab === 'symbols' && (
          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Filter by symbol kind"
              value={selectedKind}
              onChange={(e) => setSelectedKind(e.target.value)}
              className="h-8 px-2.5 rounded-xl bg-[#0F141F] border border-slate-800 text-xs text-slate-200 font-mono focus:outline-none focus:border-violet-500"
            >
              <option value="all">All Kinds</option>
              <option value="class">Classes</option>
              <option value="function">Functions</option>
              <option value="method">Methods</option>
              <option value="interface">Interfaces</option>
              <option value="struct">Structs</option>
              <option value="enum">Enums</option>
              <option value="import">Imports</option>
              <option value="export">Exports</option>
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                aria-label="Filter symbols"
                value={symbolSearch}
                onChange={(e) => setSymbolSearch(e.target.value)}
                placeholder="Search symbol or file..."
                className="h-8 pl-8 pr-3 rounded-xl bg-[#0F141F] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 font-mono w-48 sm:w-60"
              />
            </div>
          </div>
        )}

        {/* Tab 3: Filter */}
        {activeTab === 'dependencies' && (
          <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800 text-xs font-mono">
            <button
              onClick={() => setDepFilter('all')}
              className={`px-2.5 py-1 rounded-lg ${depFilter === 'all' ? 'bg-slate-800 text-white font-semibold' : 'text-slate-400'}`}
            >
              All ({dependency_graph.dependencies.length})
            </button>
            <button
              onClick={() => setDepFilter('internal')}
              className={`px-2.5 py-1 rounded-lg ${depFilter === 'internal' ? 'bg-slate-800 text-emerald-300 font-semibold' : 'text-slate-400'}`}
            >
              Internal
            </button>
            <button
              onClick={() => setDepFilter('external')}
              className={`px-2.5 py-1 rounded-lg ${depFilter === 'external' ? 'bg-slate-800 text-blue-300 font-semibold' : 'text-slate-400'}`}
            >
              External
            </button>
          </div>
        )}
      </div>

      {/* CONTENT TAB 1: Symbol Explorer */}
      {activeTab === 'symbols' && (
        <div className="rounded-2xl border border-slate-800/80 overflow-hidden bg-[#0A0D15]">
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-800/60 font-mono text-xs">
            {filteredSymbols.length > 0 ? (
              filteredSymbols.map((sym, idx) => (
                <div
                  key={`${sym.file_path}-${sym.name}-${idx}`}
                  className="flex items-center justify-between px-4 py-2.5 hover:bg-slate-900/50 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono border font-semibold ${getBadgeStyle(
                        sym.symbol_type
                      )}`}
                    >
                      {sym.symbol_type}
                    </span>
                    <span className="font-semibold text-slate-100 truncate">{sym.name}</span>
                    {sym.parent_symbol && (
                      <span className="text-[11px] text-slate-500 truncate">
                        &larr; inside <span className="text-violet-400">{sym.parent_symbol}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0 text-[11px] text-slate-500 ml-3">
                    <span className="truncate max-w-xs">{sym.file_path}</span>
                    <span className="text-slate-600 font-mono">
                      L{sym.start_line}{sym.end_line !== sym.start_line ? `-L${sym.end_line}` : ''}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-xs text-slate-500">
                No symbols matched &quot;{symbolSearch}&quot; (filter: {selectedKind})
              </div>
            )}
          </div>
        </div>
      )}

      {/* CONTENT TAB 2: Files & Hierarchies */}
      {activeTab === 'files' && (
        <div className="space-y-3">
          {file_symbols.map((fs) => {
            const isExpanded = !!expandedFiles[fs.file_path];
            const classCount = fs.symbols.filter((s) => s.symbol_type === 'class').length;
            const funcCount = fs.symbols.filter((s) => s.symbol_type === 'function' || s.symbol_type === 'method').length;
            const importCount = fs.symbols.filter((s) => s.symbol_type === 'import').length;

            return (
              <div
                key={fs.file_path}
                className="rounded-2xl border border-slate-800/80 overflow-hidden bg-[#0A0D15]"
              >
                {/* File Header */}
                <button
                  onClick={() => toggleFile(fs.file_path)}
                  className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-900/50 text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-violet-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                    <span className="font-mono text-xs font-semibold text-slate-200 truncate">
                      {fs.file_path}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-400 font-mono text-[10px] border border-slate-800">
                      {fs.language}
                    </span>
                    {fs.has_syntax_errors ? (
                      <span className="px-2 py-0.5 rounded bg-rose-950/60 text-rose-300 font-mono text-[10px] border border-rose-800/60">
                        Syntax Warning ({fs.syntax_error_count})
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 font-mono text-[10px] border border-emerald-800/60">
                        AST Valid
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0 text-[11px] font-mono text-slate-400 ml-3">
                    <span>{classCount} class{classCount !== 1 ? 'es' : ''}</span>
                    <span>{funcCount} func{funcCount !== 1 ? 's' : ''}</span>
                    <span>{importCount} import{importCount !== 1 ? 's' : ''}</span>
                  </div>
                </button>

                {/* Expanded Symbols */}
                {isExpanded && (
                  <div className="border-t border-slate-800/60 p-4 space-y-3 bg-[#080B12]">
                    {fs.symbols.length > 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {fs.symbols.map((sym, sidx) => (
                          <div
                            key={sidx}
                            className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-center justify-between text-xs font-mono"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`px-1.5 py-0.2 rounded text-[10px] uppercase border font-semibold ${getBadgeStyle(
                                  sym.symbol_type
                                )}`}
                              >
                                {sym.symbol_type}
                              </span>
                              <span className="text-slate-100 truncate">{sym.name}</span>
                              {sym.parent_symbol && (
                                <span className="text-[10px] text-slate-500 truncate">
                                  ({sym.parent_symbol})
                                </span>
                              )}
                            </div>
                            <span className="text-slate-600 text-[10px] shrink-0 ml-2">
                              L{sym.start_line}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 font-mono">No declarations found in this file.</p>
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
        <div className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-slate-900/50 border border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
            <span>
              Total Import Links: <strong className="text-white">{dependency_graph.dependencies.length}</strong>
            </span>
            <span>
              Nodes in Topology: <strong className="text-white">{dependency_graph.nodes.length}</strong>
            </span>
          </div>

          <div className="rounded-2xl border border-slate-800/80 overflow-hidden bg-[#0A0D15]">
            <div className="max-h-96 overflow-y-auto divide-y divide-slate-800/60 font-mono text-xs">
              {filteredDeps.length > 0 ? (
                filteredDeps.map((dep, idx) => (
                  <div
                    key={`${dep.source_file}-${dep.imported_module}-${idx}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between px-4 py-2.5 hover:bg-slate-900/50 gap-2 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-slate-300 truncate">{dep.source_file}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                      <span className="text-violet-300 font-semibold truncate">{dep.imported_module}</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {dep.resolved_target_file ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/50">
                          <CheckCircle className="w-3 h-3" />
                          <span>&rarr; {dep.resolved_target_file}</span>
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-500 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                          {dep.dependency_type}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-xs text-slate-500">
                  No dependencies matched filter &quot;{depFilter}&quot;
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

