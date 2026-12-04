"""
Unit tests for deterministic ArchitectureService (AST-to-Mermaid compiler).
"""
from app.models.repository import (
    AnalyzeRepoResponse,
    DependencyGraph,
    DependencyItem,
    FileSymbols,
    SymbolSummary,
)
from app.services.architecture_service import ArchitectureService


def test_build_dependency_diagram_subgraphs_and_node_map():
    analysis = AnalyzeRepoResponse(
        owner="org",
        repo="demo",
        ref="main",
        summary=SymbolSummary(),
        file_symbols=[
            FileSymbols(file_path="main.py", language="Python", symbols=[]),
            FileSymbols(file_path="routes/api.py", language="Python", symbols=[]),
            FileSymbols(file_path="services/db.py", language="Python", symbols=[]),
        ],
        dependency_graph=DependencyGraph(
            nodes=["main.py", "routes/api.py", "services/db.py"],
            dependencies=[
                DependencyItem(
                    source_file="main.py",
                    imported_module="routes.api",
                    resolved_target_file="routes/api.py",
                    dependency_type="internal",
                ),
                DependencyItem(
                    source_file="routes/api.py",
                    imported_module="services.db",
                    resolved_target_file="services/db.py",
                    dependency_type="internal",
                ),
                DependencyItem(
                    source_file="services/db.py",
                    imported_module="sqlite3",
                    resolved_target_file=None,
                    dependency_type="external",
                ),
            ],
            circular_dependencies=[],
        ),
        analyzed_files_count=3,
        skipped_files_count=0,
    )

    svc = ArchitectureService()
    result = svc.build_dependency_diagram(analysis)

    assert result["architecture_pattern"] == "AST Dependency Topology"
    assert result["circular_dependencies"] == []
    assert result["node_file_map"] == {
        "N0": "main.py",
        "N1": "routes/api.py",
        "N2": "services/db.py",
    }
    diagram = result["mermaid_diagram"]
    assert "flowchart LR" in diagram
    assert 'subgraph SG0["root"]' in diagram
    assert 'subgraph SG1["routes/"]' in diagram
    assert 'subgraph SG2["services/"]' in diagram
    assert "N0 --> N1" in diagram
    assert "N1 --> N2" in diagram
    assert "linkStyle" not in diagram


def test_build_dependency_diagram_detects_cycles_and_styles_edges():
    analysis = AnalyzeRepoResponse(
        owner="org",
        repo="cyclic",
        ref="main",
        summary=SymbolSummary(),
        file_symbols=[
            FileSymbols(file_path="pkg/a.py", language="Python", symbols=[]),
            FileSymbols(file_path="pkg/b.py", language="Python", symbols=[]),
        ],
        dependency_graph=DependencyGraph(
            nodes=["pkg/a.py", "pkg/b.py"],
            dependencies=[
                DependencyItem(
                    source_file="pkg/a.py",
                    imported_module="pkg.b",
                    resolved_target_file="pkg/b.py",
                    dependency_type="internal",
                ),
                DependencyItem(
                    source_file="pkg/b.py",
                    imported_module="pkg.a",
                    resolved_target_file="pkg/a.py",
                    dependency_type="internal",
                ),
            ],
            circular_dependencies=[],
        ),
        analyzed_files_count=2,
        skipped_files_count=0,
    )

    svc = ArchitectureService()
    result = svc.build_dependency_diagram(analysis)

    assert len(result["circular_dependencies"]) == 1
    assert result["circular_dependencies"][0] == ["pkg/a.py", "pkg/b.py", "pkg/a.py"]
    diagram = result["mermaid_diagram"]
    assert "linkStyle 0 stroke-dasharray: 5 5,stroke-width:2.5px" in diagram
    assert "linkStyle 1 stroke-dasharray: 5 5,stroke-width:2.5px" in diagram


def test_build_dependency_diagram_empty_analysis():
    analysis = AnalyzeRepoResponse(
        owner="org",
        repo="empty",
        ref="main",
        summary=SymbolSummary(),
        file_symbols=[],
        dependency_graph=DependencyGraph(),
        analyzed_files_count=0,
        skipped_files_count=0,
    )

    svc = ArchitectureService()
    result = svc.build_dependency_diagram(analysis)

    assert result["node_file_map"] == {}
    assert "No internal source files detected" in result["mermaid_diagram"]
