"""
architecture_service.py
=======================
Deterministic AST-to-Mermaid compiler for DRISHTI.

Zero LLM calls, zero network requests. Converts an AnalyzeRepoResponse
(Tree-sitter symbols + resolved internal dependency edges) into a grouped
Mermaid flowchart with clickable node-to-file mappings and monochrome dashed
circular-dependency highlights.
"""
from __future__ import annotations

from collections import defaultdict
from typing import Any, Dict, List, Set, Tuple

from app.models.repository import AnalyzeRepoResponse


class ArchitectureService:
    """Pure-Python deterministic compiler for AST dependency diagrams."""

    @staticmethod
    def _detect_cycles_dfs(
        nodes: List[str],
        adjacency: Dict[str, List[str]],
    ) -> List[List[str]]:
        """Detect directed cycles using deterministic DFS."""
        state: Dict[str, int] = {}  # 0=unvisited, 1=visiting, 2=visited
        stack: List[str] = []
        cycles: List[List[str]] = []
        seen_signatures: Set[Tuple[str, ...]] = set()

        def dfs(node: str) -> None:
            state[node] = 1
            stack.append(node)
            for neighbor in sorted(adjacency.get(node, [])):
                nbr_state = state.get(neighbor, 0)
                if nbr_state == 1:
                    if neighbor in stack:
                        idx = stack.index(neighbor)
                        cycle = stack[idx:] + [neighbor]
                        sig = tuple(cycle)
                        if sig not in seen_signatures:
                            seen_signatures.add(sig)
                            cycles.append(cycle)
                elif nbr_state == 0:
                    dfs(neighbor)
            stack.pop()
            state[node] = 2

        for n in nodes:
            if state.get(n, 0) == 0:
                dfs(n)

        return cycles

    def build_dependency_diagram(self, analysis: AnalyzeRepoResponse) -> Dict[str, Any]:
        """
        Compile an AnalyzeRepoResponse into a deterministic Mermaid flowchart,
        node_file_map, layer summary, and circular_dependencies list.
        """
        dep_graph = analysis.dependency_graph

        # 1. Collect all unique internal file paths
        internal_files_set: Set[str] = set(dep_graph.nodes or [])
        for fs in analysis.file_symbols:
            internal_files_set.add(fs.file_path)

        raw_edges: List[Tuple[str, str]] = []
        seen_edges: Set[Tuple[str, str]] = set()
        for dep in dep_graph.dependencies:
            if dep.dependency_type == "internal" and dep.resolved_target_file:
                internal_files_set.add(dep.source_file)
                internal_files_set.add(dep.resolved_target_file)
                edge = (dep.source_file, dep.resolved_target_file)
                if edge not in seen_edges:
                    seen_edges.add(edge)
                    raw_edges.append(edge)

        sorted_files = sorted(internal_files_set)
        if not sorted_files:
            return {
                "architecture_pattern": "AST Dependency Topology",
                "summary": f"No internal source files were detected in {analysis.owner}/{analysis.repo}.",
                "layers": [],
                "data_flow": [],
                "mermaid_diagram": 'flowchart LR\n    N0["No internal source files detected"]',
                "node_file_map": {},
                "circular_dependencies": [],
            }

        # 2. Assign deterministic Mermaid node IDs (N0, N1, ...)
        node_id_by_file: Dict[str, str] = {}
        node_file_map: Dict[str, str] = {}
        for idx, file_path in enumerate(sorted_files):
            node_id = f"N{idx}"
            node_id_by_file[file_path] = node_id
            node_file_map[node_id] = file_path

        # 3. Group files by top-level directory for Mermaid subgraphs
        dir_groups: Dict[str, List[str]] = defaultdict(list)
        for file_path in sorted_files:
            top_dir = file_path.split("/")[0] if "/" in file_path else "root"
            dir_groups[top_dir].append(file_path)

        # 4. Detect cycles via DFS (and merge any pre-computed cycles)
        adjacency: Dict[str, List[str]] = defaultdict(list)
        for src, dst in raw_edges:
            adjacency[src].append(dst)

        detected_cycles = self._detect_cycles_dfs(sorted_files, adjacency)
        circular_dependencies: List[List[str]] = list(dep_graph.circular_dependencies or [])
        existing_sigs = {tuple(c) for c in circular_dependencies}
        for cyc in detected_cycles:
            if tuple(cyc) not in existing_sigs:
                existing_sigs.add(tuple(cyc))
                circular_dependencies.append(cyc)

        cycle_edges: Set[Tuple[str, str]] = set()
        for cycle in circular_dependencies:
            for i in range(len(cycle) - 1):
                cycle_edges.add((cycle[i], cycle[i + 1]))

        # 5. Build Mermaid flowchart lines
        lines: List[str] = ["flowchart LR"]
        for sg_idx, top_dir in enumerate(sorted(dir_groups.keys())):
            sg_label = "root" if top_dir == "root" else f"{top_dir}/"
            lines.append(f'    subgraph SG{sg_idx}["{sg_label}"]')
            for file_path in dir_groups[top_dir]:
                nid = node_id_by_file[file_path]
                display_name = file_path.split("/")[-1]
                safe_label = display_name.replace('"', "'")
                lines.append(f'        {nid}["{safe_label}"]')
            lines.append("    end")

        cycle_edge_indices: List[int] = []
        for edge_idx, (src, dst) in enumerate(raw_edges):
            src_id = node_id_by_file[src]
            dst_id = node_id_by_file[dst]
            lines.append(f"    {src_id} --> {dst_id}")
            if (src, dst) in cycle_edges:
                cycle_edge_indices.append(edge_idx)

        for edge_idx in cycle_edge_indices:
            lines.append(f"    linkStyle {edge_idx} stroke-dasharray: 5 5,stroke-width:2.5px")

        mermaid_diagram = "\n".join(lines)

        # 6. Build directory layers & data-flow summary
        lang_by_file = {fs.file_path: fs.language for fs in analysis.file_symbols if fs.language}
        layers: List[Dict[str, Any]] = []
        for top_dir in sorted(dir_groups.keys()):
            files_in_dir = dir_groups[top_dir]
            langs = sorted({lang_by_file[f] for f in files_in_dir if f in lang_by_file})
            layers.append({
                "name": "Root Entrypoints" if top_dir == "root" else f"{top_dir}/",
                "responsibility": f"Contains {len(files_in_dir)} analyzed source module(s).",
                "technologies": langs,
                "key_files": files_in_dir[:6],
            })

        data_flow: List[str] = [
            f"{src} -> {dst}" for src, dst in raw_edges[:10]
        ]

        cycle_note = (
            f" Detected {len(circular_dependencies)} circular dependency cycle(s)."
            if circular_dependencies
            else " Zero circular dependencies detected."
        )
        summary = (
            f"Deterministic Tree-sitter AST dependency graph across {len(sorted_files)} source "
            f"files and {len(raw_edges)} resolved internal import edge(s).{cycle_note}"
        )

        return {
            "architecture_pattern": "AST Dependency Topology",
            "summary": summary,
            "layers": layers,
            "data_flow": data_flow,
            "mermaid_diagram": mermaid_diagram,
            "node_file_map": node_file_map,
            "circular_dependencies": circular_dependencies,
        }
