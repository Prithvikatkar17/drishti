"""
test_dependency_analysis.py
===========================
Unit tests for DependencyAnalysisService.
Tests cover: Internal and external dependencies, Python/TS import resolution,
circular dependency cycle detection, and unresolved imports.
"""
import pytest
from app.models.repository import FileSymbols, SymbolItem
from app.services.dependency_analysis_service import DependencyAnalysisService


@pytest.fixture
def dep_service():
    return DependencyAnalysisService()


class TestDependencyAnalysis:
    def test_internal_python_dependency(self, dep_service):
        fs = FileSymbols(
            file_path="app/main.py",
            language="Python",
            symbols=[
                SymbolItem(
                    name="from app.services.github_service import GitHubService",
                    symbol_type="import",
                    file_path="app/main.py",
                    start_line=1,
                    end_line=1,
                )
            ],
        )
        repo_paths = ["app/main.py", "app/services/github_service.py"]
        graph = dep_service.analyze_dependencies([fs], repo_paths)

        assert len(graph.dependencies) == 1
        d = graph.dependencies[0]
        assert d.source_file == "app/main.py"
        assert d.imported_module == "app.services.github_service"
        assert d.resolved_target_file == "app/services/github_service.py"
        assert d.dependency_type == "internal"

    def test_external_dependency(self, dep_service):
        fs = FileSymbols(
            file_path="src/index.ts",
            language="TypeScript",
            symbols=[
                SymbolItem(
                    name="import React from 'react'",
                    symbol_type="import",
                    file_path="src/index.ts",
                    start_line=1,
                    end_line=1,
                )
            ],
        )
        graph = dep_service.analyze_dependencies([fs], ["src/index.ts"])
        assert len(graph.dependencies) == 1
        d = graph.dependencies[0]
        assert d.imported_module == "react"
        assert d.resolved_target_file is None
        assert d.dependency_type == "external"

    def test_relative_typescript_resolution(self, dep_service):
        fs = FileSymbols(
            file_path="src/components/Card.tsx",
            language="TypeScript",
            symbols=[
                SymbolItem(
                    name="import { Button } from './Button'",
                    symbol_type="import",
                    file_path="src/components/Card.tsx",
                    start_line=1,
                    end_line=1,
                )
            ],
        )
        repo_paths = ["src/components/Card.tsx", "src/components/Button.tsx"]
        graph = dep_service.analyze_dependencies([fs], repo_paths)

        assert len(graph.dependencies) == 1
        d = graph.dependencies[0]
        assert d.resolved_target_file == "src/components/Button.tsx"
        assert d.dependency_type == "internal"

    def test_circular_dependency_detection(self, dep_service):
        # A imports B, B imports A
        fs_a = FileSymbols(
            file_path="src/a.py",
            language="Python",
            symbols=[
                SymbolItem(
                    name="from .b import something",
                    symbol_type="import",
                    file_path="src/a.py",
                    start_line=1,
                    end_line=1,
                )
            ],
        )
        fs_b = FileSymbols(
            file_path="src/b.py",
            language="Python",
            symbols=[
                SymbolItem(
                    name="from .a import other",
                    symbol_type="import",
                    file_path="src/b.py",
                    start_line=1,
                    end_line=1,
                )
            ],
        )
        repo_paths = ["src/a.py", "src/b.py"]
        graph = dep_service.analyze_dependencies([fs_a, fs_b], repo_paths)

        assert len(graph.circular_dependencies) > 0
        cycle = graph.circular_dependencies[0]
        # Cycle path should form a loop e.g. ['src/a.py', 'src/b.py', 'src/a.py']
        assert cycle[0] == cycle[-1]

    def test_unresolved_import(self, dep_service):
        fs = FileSymbols(
            file_path="lib/worker.py",
            language="Python",
            symbols=[
                SymbolItem(
                    name="from some_nonexistent_custom_pkg import worker",
                    symbol_type="import",
                    file_path="lib/worker.py",
                    start_line=1,
                    end_line=1,
                )
            ],
        )
        graph = dep_service.analyze_dependencies([fs], ["lib/worker.py"])
        assert len(graph.dependencies) == 1
        assert graph.dependencies[0].dependency_type == "unresolved"
        assert graph.dependencies[0].resolved_target_file is None

