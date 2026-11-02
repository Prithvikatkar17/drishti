"""
dependency_analysis_service.py
==============================
Analyzes imports and references between repository source files to build a
dependency graph, resolve internal vs external dependencies, and detect
circular dependency cycles.

Safety guarantees:
  - Graph traversal uses cycle-safe DFS with visited and active recursion sets.
  - No external URLs or network calls are made.
  - Gracefully handles unresolved imports and third-party packages.
"""
from __future__ import annotations

import logging
import os
import re
from typing import Dict, List, Optional, Set, Tuple

from app.models.repository import DependencyGraph, DependencyItem, FileSymbols

logger = logging.getLogger(__name__)


class DependencyAnalysisService:
    """
    Builds a dependency graph from extracted symbols and file paths.
    """

    def analyze_dependencies(
        self,
        file_symbols_list: List[FileSymbols],
        all_repo_file_paths: List[str],
    ) -> DependencyGraph:
        """
        Builds dependency items, resolves internal references, and detects cycles.

        Parameters
        ----------
        file_symbols_list:
            List of FileSymbols from SymbolIndexingService.
        all_repo_file_paths:
            Full list of relative file paths present in the repository tree.

        Returns
        -------
        DependencyGraph
        """
        repo_files_set = set(all_repo_file_paths)
        # Fast lookup map for lowercased paths
        repo_files_lower = {p.lower(): p for p in all_repo_file_paths}

        dependencies: List[DependencyItem] = []
        nodes_set: Set[str] = set()

        # Build adjacency list for internal dependencies: source -> Set[target]
        internal_adj: Dict[str, Set[str]] = {}

        for fs in file_symbols_list:
            src = fs.file_path
            nodes_set.add(src)
            if src not in internal_adj:
                internal_adj[src] = set()

            for sym in fs.symbols:
                if sym.symbol_type != "import":
                    continue

                raw_import = sym.name
                parsed_modules = self._parse_import_statement(raw_import, fs.language)

                for mod in parsed_modules:
                    resolved, dep_type = self._resolve_target(
                        source_file=src,
                        module_spec=mod,
                        language=fs.language,
                        repo_files_set=repo_files_set,
                        repo_files_lower=repo_files_lower,
                    )

                    dep_item = DependencyItem(
                        source_file=src,
                        imported_module=mod,
                        resolved_target_file=resolved,
                        dependency_type=dep_type,
                    )
                    dependencies.append(dep_item)

                    if resolved and dep_type == "internal":
                        nodes_set.add(resolved)
                        internal_adj[src].add(resolved)

        # Detect circular dependencies in internal graph
        cycles = self._detect_circular_dependencies(internal_adj)

        return DependencyGraph(
            nodes=sorted(list(nodes_set)),
            dependencies=dependencies,
            circular_dependencies=cycles,
        )

    # -----------------------------------------------------------------------
    # Import String Parser
    # -----------------------------------------------------------------------
    def _parse_import_statement(self, raw_import: str, language: str) -> List[str]:
        """Extract imported module/file identifiers from raw statement."""
        raw = raw_import.strip()
        modules: List[str] = []

        if language == "Python":
            # e.g. 'from app.config import settings', 'import os, sys', 'from . import utils'
            if raw.startswith("from "):
                m = re.match(r"^from\s+([a-zA-Z0-9_.]+)\s+import", raw)
                if m:
                    modules.append(m.group(1))
            elif raw.startswith("import "):
                rest = raw[len("import ") :].strip()
                for part in rest.split(","):
                    p = part.strip().split(" as ")[0].strip()
                    if p:
                        modules.append(p)
            else:
                modules.append(raw[:50])

        elif language in ("JavaScript", "TypeScript", "TSX"):
            # e.g. import { x } from './utils' or import '../styles.css' or require('react')
            from_match = re.search(r"""from\s+['"]([^'"]+)['"]""", raw)
            if from_match:
                modules.append(from_match.group(1))
            else:
                import_match = re.search(r"""(?:import|require)\s*\(?['"]([^'"]+)['"]\)?""", raw)
                if import_match:
                    modules.append(import_match.group(1))
                else:
                    modules.append(raw[:50])

        elif language == "Java":
            # e.g. 'import com.example.models.User;'
            m = re.match(r"^import\s+(?:static\s+)?([a-zA-Z0-9_.]+);?", raw)
            if m:
                modules.append(m.group(1))
            else:
                modules.append(raw[:50])

        elif language == "Go":
            # e.g. import "fmt" or import "github.com/gin-gonic/gin"
            m = re.search(r"""['"]([^'"]+)['"]""", raw)
            if m:
                modules.append(m.group(1))
            else:
                modules.append(raw[:50])

        elif language in ("C", "C++"):
            # e.g. #include "utils.h" or #include <vector>
            m = re.search(r"""["<]([^">]+)[">]""", raw)
            if m:
                modules.append(m.group(1))
            else:
                modules.append(raw[:50])

        elif language == "Rust":
            # e.g. use crate::models::User; or use std::collections::HashMap;
            m = re.match(r"^use\s+([a-zA-Z0-9_:]+)", raw)
            if m:
                modules.append(m.group(1))
            else:
                modules.append(raw[:50])

        else:
            modules.append(raw[:50])

        return [m for m in modules if m]

    # -----------------------------------------------------------------------
    # Target Resolution
    # -----------------------------------------------------------------------
    def _resolve_target(
        self,
        source_file: str,
        module_spec: str,
        language: str,
        repo_files_set: Set[str],
        repo_files_lower: Dict[str, str],
    ) -> Tuple[Optional[str], str]:
        """
        Attempts to resolve module_spec to a repository file.
        Returns (resolved_file_path, dependency_type).
        """
        src_dir = os.path.dirname(source_file).replace("\\", "/")

        # 1. Direct path check (e.g. C includes: "header.h")
        if module_spec in repo_files_set:
            return module_spec, "internal"

        # 2. Relative resolution for Python (e.g. '.b', '..core.utils', 'from . import x')
        if language == "Python" and module_spec.startswith("."):
            dots = len(module_spec) - len(module_spec.lstrip("."))
            sub_name = module_spec[dots:].replace(".", "/")
            curr = src_dir
            for _ in range(dots - 1):
                curr = os.path.dirname(curr)

            candidates = []
            if sub_name:
                candidates.extend([
                    f"{curr}/{sub_name}.py" if curr else f"{sub_name}.py",
                    f"{curr}/{sub_name}/__init__.py" if curr else f"{sub_name}/__init__.py",
                ])
            else:
                candidates.append(f"{curr}/__init__.py" if curr else "__init__.py")

            for cand in candidates:
                norm_cand = os.path.normpath(cand).replace("\\", "/")
                if norm_cand in repo_files_set:
                    return norm_cand, "internal"
                if norm_cand.lower() in repo_files_lower:
                    return repo_files_lower[norm_cand.lower()], "internal"
            return None, "unresolved"

        # 3. Relative resolution for JS/TS (e.g. './utils', '../components/Card')
        if module_spec.startswith(".") and language in ("JavaScript", "TypeScript", "TSX"):
            candidate_base = os.path.normpath(os.path.join(src_dir, module_spec)).replace("\\", "/")
            extensions = [
                "",
                ".ts",
                ".tsx",
                ".js",
                ".jsx",
                "/index.ts",
                "/index.tsx",
                "/index.js",
            ]
            for ext in extensions:
                candidate = candidate_base + ext
                if candidate in repo_files_set:
                    return candidate, "internal"
                if candidate.lower() in repo_files_lower:
                    return repo_files_lower[candidate.lower()], "internal"
            return None, "unresolved"

        # 3. Path alias support for Next.js / TS (e.g. '@/components/Button' or '~/...')
        if module_spec.startswith(("@/", "~/")):
            rel = module_spec[2:]
            prefixes = ["", "src/", "frontend/src/"]
            extensions = ["", ".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx", "/index.js"]
            for prefix in prefixes:
                for ext in extensions:
                    candidate = f"{prefix}{rel}{ext}"
                    if candidate in repo_files_set:
                        return candidate, "internal"
                    if candidate.lower() in repo_files_lower:
                        return repo_files_lower[candidate.lower()], "internal"

        # 4. Python module path resolution (e.g. 'app.services.github_service' or 'services.utils')
        if language == "Python" and ("." in module_spec or not module_spec.startswith(".")):
            as_path = module_spec.replace(".", "/")
            # Test as file or package __init__.py
            for candidate in (
                f"{as_path}.py",
                f"{as_path}/__init__.py",
                f"backend/{as_path}.py",
                f"backend/app/{as_path}.py",
                f"src/{as_path}.py",
            ):
                if candidate in repo_files_set:
                    return candidate, "internal"
                if candidate.lower() in repo_files_lower:
                    return repo_files_lower[candidate.lower()], "internal"

        # 5. C/C++ local includes
        if language in ("C", "C++"):
            cand = os.path.normpath(os.path.join(src_dir, module_spec)).replace("\\", "/")
            if cand in repo_files_set:
                return cand, "internal"
            if module_spec.lower() in repo_files_lower:
                return repo_files_lower[module_spec.lower()], "internal"

        # Known standard libraries and typical third-party modules
        if self._is_likely_external(module_spec, language):
            return None, "external"

        return None, "unresolved"

    @staticmethod
    def _is_likely_external(module_spec: str, language: str) -> bool:
        """Determines if an import is an external library or standard library."""
        py_stdlib = {
            "os", "sys", "re", "json", "math", "typing", "collections", "datetime",
            "pathlib", "logging", "asyncio", "unittest", "time", "subprocess", "random",
            "shutil", "urllib", "http", "socket", "hashlib", "copy", "functools", "itertools",
            "fastapi", "pydantic", "httpx", "uvicorn", "pytest", "numpy", "torch", "pandas",
        }
        js_popular = {
            "react", "react-dom", "next", "next/navigation", "next/link", "lucide-react",
            "clsx", "tailwind-merge", "axios", "express", "lodash", "fs", "path", "http",
        }
        go_stdlib = {"fmt", "os", "io", "net/http", "time", "strings", "sync", "context", "bytes", "errors"}
        rust_stdlib = {"std", "core", "alloc", "serde", "tokio", "anyhow"}

        m_root = module_spec.split(".")[0].split("/")[0].split("::")[0]

        if language == "Python" and m_root in py_stdlib:
            return True
        if language in ("JavaScript", "TypeScript", "TSX") and m_root in js_popular:
            return True
        if language == "Go" and m_root in go_stdlib:
            return True
        if language == "Rust" and m_root in rust_stdlib:
            return True

        # Angle bracket includes in C/C++ are standard/system headers
        if language in ("C", "C++") and not module_spec.endswith((".h", ".hpp")):
            return True

        return False

    # -----------------------------------------------------------------------
    # Cycle Detection
    # -----------------------------------------------------------------------
    def _detect_circular_dependencies(
        self,
        adj: Dict[str, Set[str]],
    ) -> List[List[str]]:
        """
        Detects directed cycles in internal dependency relationships using DFS.
        Returns a list of cycles, each represented as a closed path [A, B, ..., A].
        """
        cycles: List[List[str]] = []
        visited: Set[str] = set()
        rec_stack: List[str] = []
        rec_set: Set[str] = set()

        def dfs(node: str) -> None:
            visited.add(node)
            rec_stack.append(node)
            rec_set.add(node)

            for neighbor in sorted(list(adj.get(node, set()))):
                if neighbor not in visited:
                    dfs(neighbor)
                elif neighbor in rec_set:
                    # Cycle detected: extract cycle slice from rec_stack
                    idx = rec_stack.index(neighbor)
                    cycle_path = rec_stack[idx:] + [neighbor]
                    # Canonical representation to avoid duplicate permutations
                    if cycle_path not in cycles:
                        cycles.append(cycle_path)

            rec_stack.pop()
            rec_set.remove(node)

        for n in sorted(list(adj.keys())):
            if n not in visited:
                dfs(n)

        return cycles
