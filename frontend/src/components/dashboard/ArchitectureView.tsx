'use client';

import React, { useState, useEffect, useCallback, useId, useRef } from 'react';
import {
  Network,
  RefreshCw,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Copy,
  Check,
  Code2,
  Eye,
  FileCode,
  Layers,
  ArrowRight,
  Clock,
  Database,
  Download,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import { ArchitectureDiagramType, ArchitectureResponse } from '@/types';

interface ArchitectureViewProps {
  owner: string;
  repo: string;
  repoUrl: string;
  defaultBranch?: string;
  onSelectFile?: (filePath: string) => void;
}

const DIAGRAM_MODES: {
  id: ArchitectureDiagramType;
  label: string;
  subtitle: string;
}[] = [
  {
    id: 'system',
    label: 'System Architecture (AI)',
    subtitle: 'High-level layers, technologies & system topology',
  },
  {
    id: 'dependency',
    label: 'AST Dependency Graph (Instant)',
    subtitle: 'Deterministic Tree-sitter imports & cycle detection (offline)',
  },
  {
    id: 'sequence',
    label: 'Execution Sequence (AI)',
    subtitle: 'Runtime request & control-flow sequence diagram',
  },
];

export const ArchitectureView: React.FC<ArchitectureViewProps> = ({
  owner,
  repo,
  repoUrl,
  defaultBranch,
  onSelectFile,
}) => {
  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const [diagramType, setDiagramType] = useState<ArchitectureDiagramType>('system');
  const [resultsByMode, setResultsByMode] = useState<
    Partial<Record<ArchitectureDiagramType, ArchitectureResponse>>
  >({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'rendered' | 'source'>('rendered');
  const [mermaidSvg, setMermaidSvg] = useState<string | null>(null);
  const [mermaidError, setMermaidError] = useState<string | null>(null);
  const [copiedMmd, setCopiedMmd] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<'md' | 'svg' | 'png' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [isDark, setIsDark] = useState(false);
  const diagramContainerRef = useRef<HTMLDivElement>(null);

  const architecture = resultsByMode[diagramType] ?? null;

  // Sync Mermaid theme with root `.dark` class
  useEffect(() => {
    const checkDark = () =>
      setIsDark(document.documentElement.classList.contains('dark'));

    const timer = setTimeout(checkDark, 0);
    const observer = new MutationObserver(checkDark);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  const handleGenerate = useCallback(
    async (targetMode: ArchitectureDiagramType, forceRefresh = false) => {
      setIsLoading(true);
      setError(null);

      try {
        const res = await fetch(`${API_BASE}/api/repositories/architecture`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: repoUrl,
            ref: defaultBranch || null,
            force_refresh: forceRefresh,
            diagram_type: targetMode,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            data.detail || `Architecture generation failed (${res.status})`
          );
        }

        const typed = data as ArchitectureResponse;
        setResultsByMode((prev) => ({ ...prev, [targetMode]: typed }));
        setZoom(1);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not generate repository architecture.';
        setError(msg);
      } finally {
        setIsLoading(false);
      }
    },
    [API_BASE, repoUrl, defaultBranch]
  );

  const handleSelectMode = (nextMode: ArchitectureDiagramType) => {
    setDiagramType(nextMode);
    setError(null);
    setZoom(1);
    if (nextMode === 'dependency' && !resultsByMode.dependency && !isLoading) {
      void handleGenerate('dependency', false);
    }
  };

  // Render Mermaid diagram whenever diagram or theme changes
  useEffect(() => {
    let cancelled = false;

    const renderDiagram = async () => {
      if (!architecture?.mermaid_diagram) {
        setMermaidSvg(null);
        setMermaidError(null);
        return;
      }

      try {
        const mermaid = (await import('mermaid')).default;
        mermaid.initialize({
          startOnLoad: false,
          theme: 'base',
          securityLevel: 'strict',
          flowchart: { htmlLabels: false },
          themeVariables: isDark
            ? {
                background: '#09090B',
                primaryColor: '#18181B',
                primaryTextColor: '#F4F4F5',
                primaryBorderColor: '#3F3F46',
                lineColor: '#71717A',
                secondaryColor: '#27272A',
                tertiaryColor: '#0F0F12',
                fontFamily: 'ui-sans-serif, system-ui, sans-serif',
              }
            : {
                background: '#FFFFFF',
                primaryColor: '#F4F4F5',
                primaryTextColor: '#09090B',
                primaryBorderColor: '#D4D4D8',
                lineColor: '#71717A',
                secondaryColor: '#FAFAFA',
                tertiaryColor: '#FFFFFF',
                fontFamily: 'ui-sans-serif, system-ui, sans-serif',
              },
        });

        const uniqueId = `arch-${rawId}-${diagramType}-${Date.now()}`;
        const { svg } = await mermaid.render(uniqueId, architecture.mermaid_diagram);
        if (!cancelled) {
          setMermaidSvg(svg);
          setMermaidError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setMermaidSvg(null);
          setMermaidError(
            err instanceof Error ? err.message : 'Failed to render Mermaid diagram.'
          );
        }
      }
    };

    void renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [architecture?.mermaid_diagram, diagramType, isDark, rawId]);

  // Attach click-to-open handlers on rendered Mermaid SVG `<g class="node">` elements
  useEffect(() => {
    const container = diagramContainerRef.current;
    const nodeFileMap = architecture?.node_file_map;
    if (!container || !mermaidSvg || !nodeFileMap || !onSelectFile) return;

    const nodeKeys = Object.keys(nodeFileMap);
    if (nodeKeys.length === 0) return;

    const cleanups: (() => void)[] = [];
    const nodeGroups = container.querySelectorAll<SVGGElement>('g.node');

    nodeGroups.forEach((group) => {
      const domId = group.id || '';
      const dataId = group.getAttribute('data-id') || '';
      const matchedKey = nodeKeys.find(
        (key) =>
          dataId === key ||
          domId === key ||
          domId.startsWith(`flowchart-${key}-`) ||
          domId.includes(`-${key}-`)
      );
      if (!matchedKey) return;

      const filePath = nodeFileMap[matchedKey];
      if (!filePath) return;

      group.style.cursor = 'pointer';
      group.setAttribute('role', 'button');
      group.setAttribute('aria-label', `Open ${filePath}`);

      const handleClick = (e: MouseEvent) => {
        e.stopPropagation();
        onSelectFile(filePath);
      };
      group.addEventListener('click', handleClick);
      cleanups.push(() => group.removeEventListener('click', handleClick));
    });

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [mermaidSvg, architecture?.node_file_map, onSelectFile]);

  const handleCopyMermaid = () => {
    if (!architecture?.mermaid_diagram) return;
    navigator.clipboard.writeText(architecture.mermaid_diagram).then(() => {
      setCopiedMmd(true);
      setTimeout(() => setCopiedMmd(false), 2000);
    });
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const showExportFeedback = (kind: 'md' | 'svg' | 'png') => {
    setExportError(null);
    setExportFeedback(kind);
    setTimeout(() => {
      setExportFeedback((prev) => (prev === kind ? null : prev));
    }, 2000);
  };

  const handleExportMarkdown = () => {
    if (!architecture) return;
    const layersMd = architecture.layers
      .map((layer) => {
        const techLine = layer.technologies.length
          ? `- **Technologies:** ${layer.technologies.join(', ')}\n`
          : '';
        const filesLine = layer.key_files.length
          ? `- **Key Files:** ${layer.key_files.map((f) => `\`${f}\``).join(', ')}\n`
          : '';
        return `### ${layer.name}\n\n${layer.responsibility}\n\n${techLine}${filesLine}`.trim();
      })
      .join('\n\n');

    const flowMd = architecture.data_flow
      .map((step, i) => `${i + 1}. ${step.replace(/^\d+\.\s*/, '')}`)
      .join('\n');

    const markdown = [
      `# ${architecture.owner}/${architecture.repo} — System Architecture`,
      '',
      `**Branch:** \`${architecture.branch}\` · **Mode:** \`${diagramType}\` · **Pattern:** ${architecture.architecture_pattern}`,
      '',
      '## System Overview',
      '',
      architecture.summary,
      '',
      '## Architecture Diagram',
      '',
      '```mermaid',
      architecture.mermaid_diagram,
      '```',
      '',
      '## Architectural Layers',
      '',
      layersMd || '_No layers recorded._',
      '',
      '## Request & Data Flow',
      '',
      flowMd || '_No data flow steps recorded._',
      '',
    ].join('\n');

    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    triggerBlobDownload(blob, `${repo}-ARCHITECTURE.md`);
    showExportFeedback('md');
  };

  const getSerializedSvg = (): {
    svgText: string;
    width: number;
    height: number;
  } | null => {
    const svgEl = diagramContainerRef.current?.querySelector('svg');
    if (!svgEl) return null;

    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');

    const vb = svgEl.viewBox?.baseVal;
    const rect = svgEl.getBoundingClientRect();
    const width = Math.max(1, Math.round(vb && vb.width > 0 ? vb.width : rect.width || 800));
    const height = Math.max(1, Math.round(vb && vb.height > 0 ? vb.height : rect.height || 450));

    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));

    const svgText = new XMLSerializer().serializeToString(clone);
    return { svgText, width, height };
  };

  const handleExportSvg = () => {
    const serialized = getSerializedSvg();
    if (!serialized) {
      setExportError('Rendered SVG diagram is not available.');
      return;
    }
    const blob = new Blob([serialized.svgText], {
      type: 'image/svg+xml;charset=utf-8',
    });
    triggerBlobDownload(blob, `${repo}-architecture.svg`);
    showExportFeedback('svg');
  };

  const handleExportPng = () => {
    const serialized = getSerializedSvg();
    if (!serialized) {
      setExportError('Rendered SVG diagram is not available for PNG export.');
      return;
    }

    const { svgText, width, height } = serialized;
    const img = new Image();
    img.onload = () => {
      try {
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = width * scale;
        canvas.height = height * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setExportError('Canvas 2D context is unavailable.');
          return;
        }
        ctx.fillStyle = isDark ? '#09090B' : '#FAFAFA';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob((blob) => {
          if (!blob) {
            setExportError('Failed to encode PNG image.');
            return;
          }
          triggerBlobDownload(blob, `${repo}-architecture.png`);
          showExportFeedback('png');
        }, 'image/png');
      } catch (err: unknown) {
        setExportError(
          err instanceof Error ? err.message : 'Failed to rasterize PNG.'
        );
      }
    };
    img.onerror = () => {
      setExportError('Failed to load SVG for PNG export.');
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
  };

  const activeModeMeta = DIAGRAM_MODES.find((m) => m.id === diagramType) ?? DIAGRAM_MODES[0];

  return (
    <div className="bg-white dark:bg-[#09090B] overflow-hidden flex flex-col animate-in fade-in duration-150">
      {/* Header Bar */}
      <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50 dark:bg-[#0F0F12]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
            <Network className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                AI Architecture Overview
              </h3>
              {architecture?.cached && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700 text-[10px] font-mono">
                  <Database className="w-2.5 h-2.5" />
                  Cached
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 font-mono">
              {owner}/{repo} {defaultBranch ? `@ ${defaultBranch}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {architecture && (
            <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
              <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                {architecture.model}
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="w-3 h-3" />
                {architecture.latency_ms} ms
              </span>
            </div>
          )}

          {architecture && (
            <button
              type="button"
              onClick={handleExportMarkdown}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium font-sans text-zinc-700 dark:text-zinc-200 disabled:opacity-50 transition-colors"
              title={`Download ${repo}-ARCHITECTURE.md`}
            >
              {exportFeedback === 'md' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-600 dark:text-emerald-400">Exported</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Export .md</span>
                </>
              )}
            </button>
          )}

          <button
            onClick={() => handleGenerate(diagramType, Boolean(architecture))}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 disabled:opacity-50 text-xs font-medium font-sans transition-colors"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Generating...</span>
              </>
            ) : architecture ? (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Regenerate</span>
              </>
            ) : (
              <>
                <Network className="w-3.5 h-3.5" />
                <span>Generate</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 3-Way Segmented Mode Switch */}
      <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="inline-flex flex-wrap rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 gap-0.5">
          {DIAGRAM_MODES.map((mode) => {
            const active = diagramType === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => handleSelectMode(mode.id)}
                className={`px-3 py-1.5 rounded text-xs font-sans transition-colors ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-zinc-800 dark:text-zinc-100 font-medium shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400">
          {activeModeMeta.subtitle}
        </span>
      </div>

      {/* Main Content */}
      <div className="p-5 space-y-5">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2 font-sans">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!architecture && !isLoading && !error && (
          <div className="py-12 px-4 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-[#0F0F12] text-center space-y-3">
            <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center mx-auto">
              <Network className="w-5 h-5 text-zinc-600 dark:text-zinc-400" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h4 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                {activeModeMeta.label}
              </h4>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {activeModeMeta.subtitle}. Click below to synthesize and render the interactive diagram.
              </p>
            </div>
            <button
              onClick={() => handleGenerate(diagramType, false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-medium transition-colors"
            >
              <Network className="w-3.5 h-3.5" />
              <span>Generate {diagramType === 'sequence' ? 'Sequence' : 'Architecture'}</span>
            </button>
          </div>
        )}

        {isLoading && !architecture && (
          <div className="py-16 flex flex-col items-center justify-center text-center space-y-3">
            <Loader2 className="w-6 h-6 text-zinc-700 dark:text-zinc-300 animate-spin" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-200">
                {diagramType === 'dependency'
                  ? 'Compiling deterministic AST dependency graph...'
                  : 'Analyzing repository topology & dependencies...'}
              </p>
              <p className="text-xs text-zinc-500 font-mono">
                {diagramType === 'dependency'
                  ? 'Tree-sitter symbol & import graph compilation'
                  : 'Extracting manifests, core AST symbols, and internal dependency graph'}
              </p>
            </div>
          </div>
        )}

        {architecture && (
          <div className="space-y-5">
            {/* Circular Dependency Warning Banner */}
            {architecture.circular_dependencies &&
              architecture.circular_dependencies.length > 0 && (
                <div className="p-3.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-950 dark:text-zinc-100 font-sans">
                    <AlertTriangle className="w-4 h-4 text-zinc-700 dark:text-zinc-300 shrink-0" />
                    <span>
                      Circular Dependencies Detected ({architecture.circular_dependencies.length})
                    </span>
                  </div>
                  <div className="space-y-1 pl-6 text-[11px] font-mono text-zinc-700 dark:text-zinc-300">
                    {architecture.circular_dependencies.map((cycle, cIdx) => (
                      <div key={cIdx} className="truncate">
                        {cycle.join(' -> ')}
                      </div>
                    ))}
                  </div>
                </div>
              )}

            {/* System Overview Card */}
            <div className="rounded-lg bg-zinc-50 dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
                  Overview
                </span>
                <span className="px-2.5 py-0.5 rounded-md bg-zinc-200/70 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 text-xs font-medium font-sans">
                  {architecture.architecture_pattern}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed font-sans">
                {architecture.summary}
              </p>
            </div>

            {/* Interactive Mermaid Diagram Card */}
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0F0F12] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 font-sans">
                    {diagramType === 'sequence'
                      ? 'Execution Sequence Diagram'
                      : diagramType === 'dependency'
                      ? 'AST Dependency Graph'
                      : 'Architecture Flowchart'}
                  </span>
                  {Object.keys(architecture.node_file_map || {}).length > 0 && (
                    <span className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400 hidden md:inline">
                      &middot; Click any node to open file
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {viewMode === 'rendered' && mermaidSvg && !mermaidError && (
                    <div className="inline-flex items-center rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-0.5">
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                        className="p-1 rounded text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                        title="Zoom out"
                        aria-label="Zoom out"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom(1)}
                        className="px-1.5 py-0.5 text-[11px] font-mono text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white tabular-nums inline-flex items-center gap-1"
                        title="Reset zoom (100%)"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>{Math.round(zoom * 100)}%</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
                        className="p-1 rounded text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                        title="Zoom in"
                        aria-label="Zoom in"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="inline-flex rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode('rendered')}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-sans transition-colors ${
                        viewMode === 'rendered'
                          ? 'bg-zinc-900 text-white dark:bg-zinc-800 dark:text-zinc-100 font-medium'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                      }`}
                    >
                      <Eye className="w-3 h-3" />
                      <span>Rendered</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('source')}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-sans transition-colors ${
                        viewMode === 'source'
                          ? 'bg-zinc-900 text-white dark:bg-zinc-800 dark:text-zinc-100 font-medium'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                      }`}
                    >
                      <Code2 className="w-3 h-3" />
                      <span>Mermaid Source</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyMermaid}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-700 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 transition-colors"
                    title="Copy Mermaid source"
                  >
                    {copiedMmd ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy .mmd</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleExportSvg}
                    disabled={viewMode !== 'rendered' || !mermaidSvg || Boolean(mermaidError)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:pointer-events-none border border-zinc-200 dark:border-zinc-700 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 transition-colors"
                    title={`Download ${repo}-architecture.svg`}
                  >
                    {exportFeedback === 'svg' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-600 dark:text-emerald-400">Exported</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3 h-3" />
                        <span>SVG</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleExportPng}
                    disabled={viewMode !== 'rendered' || !mermaidSvg || Boolean(mermaidError)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:pointer-events-none border border-zinc-200 dark:border-zinc-700 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 transition-colors"
                    title={`Download ${repo}-architecture.png (2x Retina)`}
                  >
                    {exportFeedback === 'png' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-600 dark:text-emerald-400">Exported</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3 h-3" />
                        <span>PNG</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {exportError && (
                <div className="mx-4 mt-3 px-3 py-2 rounded bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-[11px] text-rose-700 dark:text-rose-300 font-mono">
                  {exportError}
                </div>
              )}

              <div className="p-4">
                {viewMode === 'rendered' && mermaidSvg && !mermaidError ? (
                  <div className="w-full overflow-auto py-2">
                    <div
                      ref={diagramContainerRef}
                      style={{
                        transform: `scale(${zoom})`,
                        transformOrigin: 'top center',
                      }}
                      className="flex justify-center transition-transform duration-150 [&_svg]:max-w-full [&_svg]:h-auto"
                      dangerouslySetInnerHTML={{ __html: mermaidSvg }}
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    {mermaidError && viewMode === 'rendered' && (
                      <div className="px-3 py-2 rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-400 font-mono">
                        Diagram preview unavailable ({mermaidError}); showing Mermaid source.
                      </div>
                    )}
                    <pre className="p-3.5 rounded-lg bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 text-xs font-mono text-zinc-800 dark:text-zinc-200 overflow-x-auto leading-relaxed">
                      <code>{architecture.mermaid_diagram}</code>
                    </pre>
                  </div>
                )}
              </div>
            </div>

            {/* Architectural Layers Grid */}
            {architecture.layers.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 font-sans">
                  <Layers className="w-3.5 h-3.5 text-zinc-500" />
                  <span>Architectural Layers ({architecture.layers.length})</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {architecture.layers.map((layer, idx) => (
                    <div
                      key={`${layer.name}-${idx}`}
                      className="rounded-lg bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800 p-4 space-y-3"
                    >
                      <div className="space-y-1">
                        <h4 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 font-sans">
                          {layer.name}
                        </h4>
                        <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed font-sans">
                          {layer.responsibility}
                        </p>
                      </div>

                      {layer.technologies.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {layer.technologies.map((tech) => (
                            <span
                              key={tech}
                              className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 text-[11px] font-sans"
                            >
                              {tech}
                            </span>
                          ))}
                        </div>
                      )}

                      {layer.key_files.length > 0 && (
                        <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 flex flex-wrap gap-1.5">
                          {layer.key_files.map((filePath) => (
                            <button
                              key={filePath}
                              type="button"
                              onClick={() => onSelectFile?.(filePath)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
                              title={`Open ${filePath} in Code tab`}
                            >
                              <FileCode className="w-3 h-3 text-zinc-400 dark:text-zinc-500 shrink-0" />
                              <span className="truncate max-w-[220px]">{filePath}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Request / Data Flow */}
            {architecture.data_flow.length > 0 && (
              <div className="rounded-lg bg-zinc-50 dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 font-sans">
                  <ArrowRight className="w-3.5 h-3.5 text-zinc-500" />
                  <span>Request / Data Flow</span>
                </div>
                <ol className="space-y-1.5 text-xs text-zinc-700 dark:text-zinc-300 font-sans">
                  {architecture.data_flow.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2 leading-relaxed">
                      <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0 mt-0.5">
                        {idx + 1}.
                      </span>
                      <span>{step.replace(/^\d+\.\s*/, '')}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
