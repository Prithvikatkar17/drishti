"""
code_chunking_service.py
========================
Intelligent AST-aware code chunking service for DRISHTI (Phase 5A).

Hierarchy:
  1. Function and Method chunks (AST-aware, split oversized functions at syntax boundaries)
  2. Class and Struct chunks (preserves header/attributes, avoids duplicating methods)
  3. Interface, Enum, and Type chunks
  4. Import chunks (groups contiguous import statements)
  5. File-Level Fallback (for files without recognizable symbols or unsupported languages)

Guarantees:
  - AST-aware without executing repository code.
  - Deterministic chunk IDs: stable across internal edits of symbol bodies.
  - SHA-256 content hashes: detect changes in source text.
  - Configurable chunk size limits; never splits mid-identifier.
  - Safe handling of empty, malformed, or syntax-errored files.
"""
from __future__ import annotations

import hashlib
import logging
from typing import Dict, List, Optional, Set, Tuple

from app.config import settings
from app.models.repository import (
    CodeChunk,
    ChunkSummary,
    FileSymbols,
    SymbolItem,
)
from app.services.ast_parser_service import ASTParseResult, ASTParserService
from app.services.symbol_indexing_service import SymbolIndexingService

logger = logging.getLogger(__name__)


class CodeChunkingService:
    """
    Splits source files into self-contained, semantically meaningful code chunks
    using Tree-sitter AST nodes and indexed symbols.
    """

    def __init__(
        self,
        max_chunk_lines: Optional[int] = None,
        max_chunks_per_file: Optional[int] = None,
        max_total_chunks: Optional[int] = None,
    ) -> None:
        self.max_chunk_lines = max_chunk_lines or getattr(settings, "MAX_CHUNK_LINES", 150)
        self.max_chunks_per_file = max_chunks_per_file or getattr(settings, "MAX_CHUNKS_PER_FILE", 200)
        self.max_total_chunks = max_total_chunks or getattr(settings, "MAX_TOTAL_CHUNKS", 1000)
        self.parser_service = ASTParserService()
        self.symbol_service = SymbolIndexingService()

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def chunk_file(
        self,
        file_path: str,
        source_code: str,
        language: str,
        parse_result: Optional[ASTParseResult] = None,
        file_symbols: Optional[FileSymbols] = None,
        repo_owner: str = "",
        repo_name: str = "",
        repo_ref: str = "HEAD",
    ) -> List[CodeChunk]:
        """
        Produce intelligent code chunks for an individual source file.

        Parameters
        ----------
        file_path:
            Relative path within the repository.
        source_code:
            Raw source code text.
        language:
            Detected programming language (e.g. 'Python', 'Java', 'TypeScript').
        parse_result:
            Optional precomputed ASTParseResult from ASTParserService.
        file_symbols:
            Optional precomputed FileSymbols from SymbolIndexingService.
        repo_owner, repo_name, repo_ref:
            Repository context for deterministic chunk IDs.

        Returns
        -------
        List of CodeChunk models.
        """
        # 1. Check for empty or whitespace-only file
        if not source_code or not source_code.strip():
            return []

        # 2. Parse AST if not provided
        if parse_result is None:
            parse_result = self.parser_service.parse_source(
                source_code=source_code,
                language=language,
                file_path=file_path,
            )

        # 3. Extract symbols if not provided
        if file_symbols is None:
            file_symbols = self.symbol_service.extract_symbols(parse_result, file_path)

        source_lines = source_code.splitlines(keepends=True)
        total_file_lines = len(source_lines)
        if total_file_lines == 0:
            return []

        # Track occurrence counts per (chunk_type, parent_symbol, symbol_name)
        # to ensure deterministic and stable chunk IDs
        occurrence_map: Dict[Tuple[str, Optional[str], Optional[str]], int] = {}

        chunks: List[CodeChunk] = []

        # Separate symbols by kind
        import_symbols = [s for s in file_symbols.symbols if s.symbol_type == "import"]
        class_struct_symbols = [
            s for s in file_symbols.symbols if s.symbol_type in ("class", "struct")
        ]
        func_method_symbols = [
            s for s in file_symbols.symbols if s.symbol_type in ("function", "method")
        ]
        interface_enum_symbols = [
            s for s in file_symbols.symbols if s.symbol_type in ("interface", "enum", "type")
        ]

        # 4. Generate Import chunks
        if import_symbols:
            import_chunks = self._generate_import_chunks(
                import_symbols=import_symbols,
                source_lines=source_lines,
                file_path=file_path,
                language=language,
                repo_owner=repo_owner,
                repo_name=repo_name,
                repo_ref=repo_ref,
                occurrence_map=occurrence_map,
            )
            chunks.extend(import_chunks)

        # 5. Generate Class and Struct chunks (preventing method body duplication)
        for cs in class_struct_symbols:
            if len(chunks) >= self.max_chunks_per_file:
                break
            cs_chunks = self._generate_class_struct_chunk(
                symbol=cs,
                all_methods=func_method_symbols,
                source_lines=source_lines,
                file_path=file_path,
                language=language,
                repo_owner=repo_owner,
                repo_name=repo_name,
                repo_ref=repo_ref,
                occurrence_map=occurrence_map,
            )
            chunks.extend(cs_chunks)

        # 6. Generate Interface, Enum, and Type chunks
        for ie in interface_enum_symbols:
            if len(chunks) >= self.max_chunks_per_file:
                break
            ie_chunks = self._generate_symbol_chunk(
                symbol=ie,
                source_lines=source_lines,
                file_path=file_path,
                language=language,
                parse_result=parse_result,
                repo_owner=repo_owner,
                repo_name=repo_name,
                repo_ref=repo_ref,
                occurrence_map=occurrence_map,
            )
            chunks.extend(ie_chunks)

        # 7. Generate Function and Method chunks (handling oversized functions)
        for fm in func_method_symbols:
            if len(chunks) >= self.max_chunks_per_file:
                break
            fm_chunks = self._generate_function_method_chunks(
                symbol=fm,
                source_lines=source_lines,
                file_path=file_path,
                language=language,
                parse_result=parse_result,
                repo_owner=repo_owner,
                repo_name=repo_name,
                repo_ref=repo_ref,
                occurrence_map=occurrence_map,
            )
            chunks.extend(fm_chunks)

        # 8. File-level fallback if no recognizable structural chunks were produced
        # (excluding imports alone if the file has substantial non-import code)
        structural_chunks = [c for c in chunks if c.chunk_type != "import"]
        if not structural_chunks:
            # Check if there is non-import code
            fallback_chunks = self._generate_file_fallback_chunks(
                source_lines=source_lines,
                file_path=file_path,
                language=language,
                repo_owner=repo_owner,
                repo_name=repo_name,
                repo_ref=repo_ref,
                occurrence_map=occurrence_map,
            )
            chunks.extend(fallback_chunks)

        # Sort chunks by start_line
        chunks.sort(key=lambda c: (c.start_line, c.end_line))

        # Enforce max chunks per file limit
        if len(chunks) > self.max_chunks_per_file:
            chunks = chunks[: self.max_chunks_per_file]

        return chunks

    def summarize_chunks(self, chunks: List[CodeChunk]) -> ChunkSummary:
        """Compute aggregate metrics for a collection of code chunks."""
        total = len(chunks)
        by_type: Dict[str, int] = {}
        total_lines = 0

        for c in chunks:
            by_type[c.chunk_type] = by_type.get(c.chunk_type, 0) + 1
            lines = c.end_line - c.start_line + 1
            total_lines += max(1, lines)

        avg_lines = round(total_lines / total, 1) if total > 0 else 0.0

        return ChunkSummary(
            total_chunks=total,
            chunks_by_type=by_type,
            total_lines=total_lines,
            avg_chunk_lines=avg_lines,
        )

    # ------------------------------------------------------------------
    # Chunk Generators
    # ------------------------------------------------------------------

    def _generate_import_chunks(
        self,
        import_symbols: List[SymbolItem],
        source_lines: List[str],
        file_path: str,
        language: str,
        repo_owner: str,
        repo_name: str,
        repo_ref: str,
        occurrence_map: Dict[Tuple[str, Optional[str], Optional[str]], int],
    ) -> List[CodeChunk]:
        """Group consecutive imports into import block chunks."""
        if not import_symbols:
            return []

        # Sort imports by start_line
        sorted_imports = sorted(import_symbols, key=lambda s: s.start_line)

        # Cluster imports that are close to each other (gap <= 3 lines)
        clusters: List[Tuple[int, int]] = []
        cur_start = sorted_imports[0].start_line
        cur_end = sorted_imports[0].end_line

        for imp in sorted_imports[1:]:
            if imp.start_line <= cur_end + 4:
                # Merge into current cluster
                cur_end = max(cur_end, imp.end_line)
            else:
                clusters.append((cur_start, cur_end))
                cur_start = imp.start_line
                cur_end = imp.end_line
        clusters.append((cur_start, cur_end))

        chunks: List[CodeChunk] = []
        for start, end in clusters:
            code = self._slice_lines(source_lines, start, end)
            if not code.strip():
                continue
            chunk = self._build_chunk(
                repo_owner=repo_owner,
                repo_name=repo_name,
                repo_ref=repo_ref,
                file_path=file_path,
                language=language,
                chunk_type="import",
                symbol_name=None,
                parent_symbol=None,
                start_line=start,
                end_line=end,
                source_code=code,
                occurrence_map=occurrence_map,
            )
            chunks.append(chunk)

        return chunks

    def _generate_class_struct_chunk(
        self,
        symbol: SymbolItem,
        all_methods: List[SymbolItem],
        source_lines: List[str],
        file_path: str,
        language: str,
        repo_owner: str,
        repo_name: str,
        repo_ref: str,
        occurrence_map: Dict[Tuple[str, Optional[str], Optional[str]], int],
    ) -> List[CodeChunk]:
        """
        Generate a class or struct chunk.
        To avoid duplicating hundreds of lines of method bodies that are already chunked,
        classes with methods capture the class header, docstring, and attributes/fields
        up to the start of the first method (or the full class if short <= 30 lines or no methods).
        """
        # Find methods belonging to this class
        class_methods = [
            m for m in all_methods
            if (m.parent_symbol == symbol.name or (m.parent_symbol and symbol.name in m.parent_symbol))
            and m.start_line >= symbol.start_line
        ]

        if class_methods:
            # Class has methods: extract header, docstring, and class attributes
            first_method_start = min(m.start_line for m in class_methods)
            end_line = max(symbol.start_line, first_method_start - 1)
        else:
            # Struct or class with no methods: extract full definition up to limit
            end_line = min(symbol.end_line, symbol.start_line + self.max_chunk_lines - 1)

        code = self._slice_lines(source_lines, symbol.start_line, end_line)
        if not code.strip():
            return []

        chunk = self._build_chunk(
            repo_owner=repo_owner,
            repo_name=repo_name,
            repo_ref=repo_ref,
            file_path=file_path,
            language=language,
            chunk_type=symbol.symbol_type,
            symbol_name=symbol.name,
            parent_symbol=symbol.parent_symbol,
            start_line=symbol.start_line,
            end_line=end_line,
            source_code=code,
            occurrence_map=occurrence_map,
        )
        return [chunk]

    def _generate_symbol_chunk(
        self,
        symbol: SymbolItem,
        source_lines: List[str],
        file_path: str,
        language: str,
        parse_result: Optional[ASTParseResult],
        repo_owner: str,
        repo_name: str,
        repo_ref: str,
        occurrence_map: Dict[Tuple[str, Optional[str], Optional[str]], int],
    ) -> List[CodeChunk]:
        """Generate chunk for interface, enum, trait, or type declaration."""
        lines_count = symbol.end_line - symbol.start_line + 1

        if lines_count <= self.max_chunk_lines:
            code = self._slice_lines(source_lines, symbol.start_line, symbol.end_line)
            if not code.strip():
                return []
            return [
                self._build_chunk(
                    repo_owner=repo_owner,
                    repo_name=repo_name,
                    repo_ref=repo_ref,
                    file_path=file_path,
                    language=language,
                    chunk_type=symbol.symbol_type,
                    symbol_name=symbol.name,
                    parent_symbol=symbol.parent_symbol,
                    start_line=symbol.start_line,
                    end_line=symbol.end_line,
                    source_code=code,
                    occurrence_map=occurrence_map,
                )
            ]

        # Oversized interface or enum: split into window slices
        return self._split_oversized_range(
            start_line=symbol.start_line,
            end_line=symbol.end_line,
            chunk_type=symbol.symbol_type,
            symbol_name=symbol.name,
            parent_symbol=symbol.parent_symbol,
            source_lines=source_lines,
            file_path=file_path,
            language=language,
            repo_owner=repo_owner,
            repo_name=repo_name,
            repo_ref=repo_ref,
            occurrence_map=occurrence_map,
        )

    def _generate_function_method_chunks(
        self,
        symbol: SymbolItem,
        source_lines: List[str],
        file_path: str,
        language: str,
        parse_result: Optional[ASTParseResult],
        repo_owner: str,
        repo_name: str,
        repo_ref: str,
        occurrence_map: Dict[Tuple[str, Optional[str], Optional[str]], int],
    ) -> List[CodeChunk]:
        """
        Generate function or method chunks.
        If the function is within max_chunk_lines, generates 1 chunk.
        If oversized, splits at statement / syntax boundaries.
        """
        lines_count = symbol.end_line - symbol.start_line + 1

        if lines_count <= self.max_chunk_lines:
            code = self._slice_lines(source_lines, symbol.start_line, symbol.end_line)
            if not code.strip():
                return []
            return [
                self._build_chunk(
                    repo_owner=repo_owner,
                    repo_name=repo_name,
                    repo_ref=repo_ref,
                    file_path=file_path,
                    language=language,
                    chunk_type=symbol.symbol_type,
                    symbol_name=symbol.name,
                    parent_symbol=symbol.parent_symbol,
                    start_line=symbol.start_line,
                    end_line=symbol.end_line,
                    source_code=code,
                    occurrence_map=occurrence_map,
                )
            ]

        # Function is oversized: attempt syntax boundary split via Tree-sitter AST
        syntax_split_chunks = self._try_ast_split(
            symbol=symbol,
            source_lines=source_lines,
            file_path=file_path,
            language=language,
            parse_result=parse_result,
            repo_owner=repo_owner,
            repo_name=repo_name,
            repo_ref=repo_ref,
            occurrence_map=occurrence_map,
        )
        if syntax_split_chunks:
            return syntax_split_chunks

        # Fallback to line-boundary splitting without cutting identifiers
        return self._split_oversized_range(
            start_line=symbol.start_line,
            end_line=symbol.end_line,
            chunk_type=symbol.symbol_type,
            symbol_name=symbol.name,
            parent_symbol=symbol.parent_symbol,
            source_lines=source_lines,
            file_path=file_path,
            language=language,
            repo_owner=repo_owner,
            repo_name=repo_name,
            repo_ref=repo_ref,
            occurrence_map=occurrence_map,
        )

    def _try_ast_split(
        self,
        symbol: SymbolItem,
        source_lines: List[str],
        file_path: str,
        language: str,
        parse_result: Optional[ASTParseResult],
        repo_owner: str,
        repo_name: str,
        repo_ref: str,
        occurrence_map: Dict[Tuple[str, Optional[str], Optional[str]], int],
    ) -> Optional[List[CodeChunk]]:
        """
        Try to split an oversized function using Tree-sitter statement child boundaries.
        """
        if parse_result is None or parse_result.tree is None:
            return None

        # Find the function node matching symbol's start_line
        root = parse_result.tree.root_node
        func_node = self._find_node_at_line(root, symbol.start_line)
        if func_node is None:
            return None

        # Find body/block child node
        body_node = None
        for child in func_node.children:
            if child.type in ("block", "statement_block", "compound_statement", "function_body"):
                body_node = child
                break

        if body_node is None or not body_node.children:
            return None

        # Group statements into slices of <= max_chunk_lines
        header_start = symbol.start_line
        statements = [c for c in body_node.children if c.is_named]
        if not statements:
            return None

        chunks: List[CodeChunk] = []
        cur_stmt_start = header_start
        cur_stmt_end = header_start

        for stmt in statements:
            stmt_end = stmt.end_point[0] + 1
            if (stmt_end - cur_stmt_start + 1) > self.max_chunk_lines and cur_stmt_end > cur_stmt_start:
                # Flush current chunk
                code = self._slice_lines(source_lines, cur_stmt_start, cur_stmt_end)
                if code.strip():
                    chunks.append(
                        self._build_chunk(
                            repo_owner=repo_owner,
                            repo_name=repo_name,
                            repo_ref=repo_ref,
                            file_path=file_path,
                            language=language,
                            chunk_type=symbol.symbol_type,
                            symbol_name=symbol.name,
                            parent_symbol=symbol.parent_symbol,
                            start_line=cur_stmt_start,
                            end_line=cur_stmt_end,
                            source_code=code,
                            occurrence_map=occurrence_map,
                        )
                    )
                cur_stmt_start = stmt.start_point[0] + 1
            cur_stmt_end = stmt_end

        # Flush final chunk
        final_end = min(symbol.end_line, max(cur_stmt_end, cur_stmt_start))
        code = self._slice_lines(source_lines, cur_stmt_start, final_end)
        if code.strip():
            chunks.append(
                self._build_chunk(
                    repo_owner=repo_owner,
                    repo_name=repo_name,
                    repo_ref=repo_ref,
                    file_path=file_path,
                    language=language,
                    chunk_type=symbol.symbol_type,
                    symbol_name=symbol.name,
                    parent_symbol=symbol.parent_symbol,
                    start_line=cur_stmt_start,
                    end_line=final_end,
                    source_code=code,
                    occurrence_map=occurrence_map,
                )
            )

        return chunks if chunks else None

    def _split_oversized_range(
        self,
        start_line: int,
        end_line: int,
        chunk_type: str,
        symbol_name: Optional[str],
        parent_symbol: Optional[str],
        source_lines: List[str],
        file_path: str,
        language: str,
        repo_owner: str,
        repo_name: str,
        repo_ref: str,
        occurrence_map: Dict[Tuple[str, Optional[str], Optional[str]], int],
    ) -> List[CodeChunk]:
        """Split a large line span into chunks along line boundaries."""
        chunks: List[CodeChunk] = []
        cur_line = start_line

        while cur_line <= end_line:
            target_end = min(end_line, cur_line + self.max_chunk_lines - 1)
            # Find a convenient blank line boundary near target_end if possible
            best_end = target_end
            if target_end < end_line:
                for lookback in range(target_end, max(cur_line, target_end - 15), -1):
                    if lookback - 1 < len(source_lines) and not source_lines[lookback - 1].strip():
                        best_end = lookback
                        break

            code = self._slice_lines(source_lines, cur_line, best_end)
            if code.strip():
                chunks.append(
                    self._build_chunk(
                        repo_owner=repo_owner,
                        repo_name=repo_name,
                        repo_ref=repo_ref,
                        file_path=file_path,
                        language=language,
                        chunk_type=chunk_type,
                        symbol_name=symbol_name,
                        parent_symbol=parent_symbol,
                        start_line=cur_line,
                        end_line=best_end,
                        source_code=code,
                        occurrence_map=occurrence_map,
                    )
                )
            cur_line = best_end + 1

        return chunks

    def _generate_file_fallback_chunks(
        self,
        source_lines: List[str],
        file_path: str,
        language: str,
        repo_owner: str,
        repo_name: str,
        repo_ref: str,
        occurrence_map: Dict[Tuple[str, Optional[str], Optional[str]], int],
    ) -> List[CodeChunk]:
        """Generate fallback chunk(s) for a file without recognizable symbols."""
        total_lines = len(source_lines)
        if total_lines == 0:
            return []

        # Find first and last non-empty line
        first_non_empty = 1
        last_non_empty = total_lines

        for i, line in enumerate(source_lines):
            if line.strip():
                first_non_empty = i + 1
                break

        for i in range(total_lines - 1, -1, -1):
            if source_lines[i].strip():
                last_non_empty = i + 1
                break

        if first_non_empty > last_non_empty:
            return []

        return self._split_oversized_range(
            start_line=first_non_empty,
            end_line=last_non_empty,
            chunk_type="file_fallback",
            symbol_name=None,
            parent_symbol=None,
            source_lines=source_lines,
            file_path=file_path,
            language=language,
            repo_owner=repo_owner,
            repo_name=repo_name,
            repo_ref=repo_ref,
            occurrence_map=occurrence_map,
        )

    # ------------------------------------------------------------------
    # Internal Helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _slice_lines(source_lines: List[str], start_line: int, end_line: int) -> str:
        """Extract lines between start_line and end_line inclusive (1-indexed)."""
        start_idx = max(0, start_line - 1)
        end_idx = min(len(source_lines), end_line)
        return "".join(source_lines[start_idx:end_idx])

    @staticmethod
    def _find_node_at_line(node: Any, line_1_indexed: int) -> Optional[Any]:
        """Find the most specific AST node starting at line_1_indexed."""
        line_0 = line_1_indexed - 1
        if node.start_point[0] == line_0:
            return node
        for child in node.children:
            if child.start_point[0] <= line_0 <= child.end_point[0]:
                found = CodeChunkingService._find_node_at_line(child, line_1_indexed)
                if found:
                    return found
        return None

    def _build_chunk(
        self,
        repo_owner: str,
        repo_name: str,
        repo_ref: str,
        file_path: str,
        language: str,
        chunk_type: str,
        symbol_name: Optional[str],
        parent_symbol: Optional[str],
        start_line: int,
        end_line: int,
        source_code: str,
        occurrence_map: Dict[Tuple[str, Optional[str], Optional[str]], int],
    ) -> CodeChunk:
        """Construct a CodeChunk with stable ID and SHA-256 content hash."""
        # Content hash reflects exact code bytes
        content_hash = hashlib.sha256(source_code.encode("utf-8")).hexdigest()

        # Deterministic occurrence counter for stable chunk ID
        key = (chunk_type, parent_symbol, symbol_name)
        occurrence = occurrence_map.get(key, 0)
        occurrence_map[key] = occurrence + 1

        # Derive stable chunk_id (independent of internal code edits)
        id_material = (
            f"{repo_owner}/{repo_name}/{file_path}:{chunk_type}:"
            f"{parent_symbol or ''}:{symbol_name or 'block'}:{occurrence}"
        )
        chunk_hash = hashlib.sha256(id_material.encode("utf-8")).hexdigest()[:16]
        chunk_id = f"chk_{chunk_hash}"

        return CodeChunk(
            chunk_id=chunk_id,
            repo_owner=repo_owner,
            repo_name=repo_name,
            repo_ref=repo_ref,
            file_path=file_path,
            language=language,
            chunk_type=chunk_type,
            symbol_name=symbol_name,
            parent_symbol=parent_symbol,
            start_line=start_line,
            end_line=end_line,
            source_code=source_code,
            content_hash=content_hash,
        )
