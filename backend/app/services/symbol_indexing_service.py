"""
symbol_indexing_service.py
==========================
Extracts code symbols (classes, functions, methods, interfaces, structs,
enums, imports, exports) from Tree-sitter ASTs for supported languages.

Safety guarantees:
  - Traverses AST nodes in memory without executing code.
  - Safe extraction from incomplete, syntax-errored, or malformed ASTs.
  - 1-indexed line numbers for all symbols.
"""
from __future__ import annotations

import logging
from typing import Any, List, Optional, Set

from app.models.repository import FileSymbols, SymbolItem, SymbolSummary
from app.services.ast_parser_service import ASTParseResult

logger = logging.getLogger(__name__)


class SymbolIndexingService:
    """
    Extracts structured symbols from an ASTParseResult for a given file.
    """

    def extract_symbols(
        self,
        parse_result: ASTParseResult,
        file_path: str,
    ) -> FileSymbols:
        """
        Extract symbols from a parsed file AST.

        Parameters
        ----------
        parse_result:
            Output from ASTParserService.parse_source.
        file_path:
            Repository-relative path of the file.

        Returns
        -------
        FileSymbols model containing extracted symbols and syntax status.
        """
        if not parse_result.is_supported or parse_result.tree is None:
            return FileSymbols(
                file_path=file_path,
                language=parse_result.language,
                has_syntax_errors=parse_result.has_syntax_errors,
                syntax_error_count=parse_result.syntax_error_count,
                symbols=[],
            )

        root = parse_result.tree.root_node
        source_bytes = parse_result.source_bytes
        language = parse_result.language

        symbols: List[SymbolItem] = []

        try:
            if language == "Python":
                self._extract_python(root, source_bytes, file_path, symbols)
            elif language in ("JavaScript", "TypeScript", "TSX"):
                self._extract_js_ts(root, source_bytes, file_path, symbols)
            elif language == "Java":
                self._extract_java(root, source_bytes, file_path, symbols)
            elif language == "Go":
                self._extract_go(root, source_bytes, file_path, symbols)
            elif language == "Rust":
                self._extract_rust(root, source_bytes, file_path, symbols)
            elif language in ("C", "C++"):
                self._extract_c_cpp(root, source_bytes, file_path, symbols)
            else:
                self._generic_walk(root, source_bytes, file_path, symbols)
        except Exception as exc:
            logger.warning("Error during symbol extraction for %s: %s", file_path, exc)

        return FileSymbols(
            file_path=file_path,
            language=language,
            has_syntax_errors=parse_result.has_syntax_errors,
            syntax_error_count=parse_result.syntax_error_count,
            symbols=symbols,
        )

    def summarize_symbols(self, file_symbols_list: List[FileSymbols]) -> SymbolSummary:
        """Aggregate total symbol metrics across all files."""
        summary = SymbolSummary()
        for fs in file_symbols_list:
            for s in fs.symbols:
                summary.total_symbols += 1
                st = s.symbol_type.lower()
                if st == "class":
                    summary.total_classes += 1
                elif st == "function":
                    summary.total_functions += 1
                elif st == "method":
                    summary.total_methods += 1
                elif st == "interface":
                    summary.total_interfaces += 1
                elif st == "struct":
                    summary.total_structs += 1
                elif st == "enum":
                    summary.total_enums += 1
                elif st == "import":
                    summary.total_imports += 1
                elif st == "export":
                    summary.total_exports += 1
        return summary

    # -----------------------------------------------------------------------
    # Node text extraction helper
    # -----------------------------------------------------------------------
    @staticmethod
    def _node_text(node: Any, source_bytes: bytes) -> str:
        """Extract UTF-8 text for a node."""
        if not node:
            return ""
        return source_bytes[node.start_byte : node.end_byte].decode("utf-8", errors="replace").strip()

    @staticmethod
    def _create_symbol(
        name: str,
        symbol_type: str,
        file_path: str,
        node: Any,
        parent_symbol: Optional[str] = None,
    ) -> SymbolItem:
        # tree-sitter start_point / end_point are 0-indexed (row, col)
        start_line = node.start_point[0] + 1
        end_line = node.end_point[0] + 1
        return SymbolItem(
            name=name,
            symbol_type=symbol_type,
            file_path=file_path,
            start_line=start_line,
            end_line=end_line,
            parent_symbol=parent_symbol,
        )

    # -----------------------------------------------------------------------
    # Python Symbol Extractor
    # -----------------------------------------------------------------------
    def _extract_python(
        self,
        node: Any,
        source_bytes: bytes,
        file_path: str,
        symbols: List[SymbolItem],
        current_class: Optional[str] = None,
    ) -> None:
        for child in node.children:
            ntype = child.type

            if ntype == "class_definition":
                name_node = child.child_by_field_name("name")
                cname = self._node_text(name_node, source_bytes) if name_node else "AnonymousClass"
                symbols.append(
                    self._create_symbol(cname, "class", file_path, child, parent_symbol=current_class)
                )
                # Recurse inside class body with current_class set
                body = child.child_by_field_name("body")
                if body:
                    self._extract_python(body, source_bytes, file_path, symbols, current_class=cname)

            elif ntype == "function_definition":
                name_node = child.child_by_field_name("name")
                fname = self._node_text(name_node, source_bytes) if name_node else "anonymous"
                stype = "method" if current_class else "function"
                symbols.append(
                    self._create_symbol(fname, stype, file_path, child, parent_symbol=current_class)
                )
                # Recurse inside function body (nested functions)
                body = child.child_by_field_name("body")
                if body:
                    self._extract_python(body, source_bytes, file_path, symbols, current_class=None)

            elif ntype in ("import_statement", "import_from_statement"):
                text = self._node_text(child, source_bytes)
                # Normalize import text (e.g. 'import os', 'from math import sqrt')
                symbols.append(self._create_symbol(text, "import", file_path, child))

            else:
                if child.children:
                    self._extract_python(child, source_bytes, file_path, symbols, current_class)

    # -----------------------------------------------------------------------
    # JavaScript / TypeScript Symbol Extractor
    # -----------------------------------------------------------------------
    def _extract_js_ts(
        self,
        node: Any,
        source_bytes: bytes,
        file_path: str,
        symbols: List[SymbolItem],
        current_parent: Optional[str] = None,
    ) -> None:
        for child in node.children:
            ntype = child.type

            if ntype == "export_statement":
                # Mark as export and inspect declaration
                text = self._node_text(child, source_bytes)
                symbols.append(self._create_symbol(text.split("\n")[0][:60], "export", file_path, child))
                # Continue extracting child declaration
                self._extract_js_ts(child, source_bytes, file_path, symbols, current_parent)

            elif ntype in ("class_declaration", "class"):
                name_node = child.child_by_field_name("name")
                cname = self._node_text(name_node, source_bytes) if name_node else "AnonymousClass"
                symbols.append(
                    self._create_symbol(cname, "class", file_path, child, parent_symbol=current_parent)
                )
                body = child.child_by_field_name("body")
                if body:
                    self._extract_js_ts(body, source_bytes, file_path, symbols, current_parent=cname)

            elif ntype == "interface_declaration":
                name_node = child.child_by_field_name("name")
                iname = self._node_text(name_node, source_bytes) if name_node else "AnonymousInterface"
                symbols.append(
                    self._create_symbol(iname, "interface", file_path, child, parent_symbol=current_parent)
                )

            elif ntype == "enum_declaration":
                name_node = child.child_by_field_name("name")
                ename = self._node_text(name_node, source_bytes) if name_node else "AnonymousEnum"
                symbols.append(
                    self._create_symbol(ename, "enum", file_path, child, parent_symbol=current_parent)
                )

            elif ntype == "type_alias_declaration":
                name_node = child.child_by_field_name("name")
                tname = self._node_text(name_node, source_bytes) if name_node else "AnonymousType"
                symbols.append(
                    self._create_symbol(tname, "struct", file_path, child, parent_symbol=current_parent)
                )

            elif ntype in ("function_declaration", "function_signature"):
                name_node = child.child_by_field_name("name")
                fname = self._node_text(name_node, source_bytes) if name_node else "anonymous"
                stype = "method" if current_parent else "function"
                symbols.append(
                    self._create_symbol(fname, stype, file_path, child, parent_symbol=current_parent)
                )

            elif ntype == "method_definition":
                name_node = child.child_by_field_name("name")
                mname = self._node_text(name_node, source_bytes) if name_node else "method"
                symbols.append(
                    self._create_symbol(mname, "method", file_path, child, parent_symbol=current_parent)
                )

            elif ntype == "lexical_declaration":
                # Handle const foo = () => {} or const foo = function() {}
                for decl in child.children:
                    if decl.type == "variable_declarator":
                        name_node = decl.child_by_field_name("name")
                        val_node = decl.child_by_field_name("value")
                        if val_node and val_node.type in ("arrow_function", "function"):
                            vname = self._node_text(name_node, source_bytes)
                            stype = "method" if current_parent else "function"
                            symbols.append(
                                self._create_symbol(vname, stype, file_path, decl, parent_symbol=current_parent)
                            )

            elif ntype == "import_statement":
                text = self._node_text(child, source_bytes)
                symbols.append(self._create_symbol(text, "import", file_path, child))

            else:
                if child.children:
                    self._extract_js_ts(child, source_bytes, file_path, symbols, current_parent)

    # -----------------------------------------------------------------------
    # Java Symbol Extractor
    # -----------------------------------------------------------------------
    def _extract_java(
        self,
        node: Any,
        source_bytes: bytes,
        file_path: str,
        symbols: List[SymbolItem],
        current_class: Optional[str] = None,
    ) -> None:
        for child in node.children:
            ntype = child.type

            if ntype == "class_declaration":
                name_node = child.child_by_field_name("name")
                cname = self._node_text(name_node, source_bytes) if name_node else "AnonymousClass"
                symbols.append(
                    self._create_symbol(cname, "class", file_path, child, parent_symbol=current_class)
                )
                body = child.child_by_field_name("body")
                if body:
                    self._extract_java(body, source_bytes, file_path, symbols, current_class=cname)

            elif ntype == "interface_declaration":
                name_node = child.child_by_field_name("name")
                iname = self._node_text(name_node, source_bytes) if name_node else "AnonymousInterface"
                symbols.append(
                    self._create_symbol(iname, "interface", file_path, child, parent_symbol=current_class)
                )
                body = child.child_by_field_name("body")
                if body:
                    self._extract_java(body, source_bytes, file_path, symbols, current_class=iname)

            elif ntype == "enum_declaration":
                name_node = child.child_by_field_name("name")
                ename = self._node_text(name_node, source_bytes) if name_node else "AnonymousEnum"
                symbols.append(
                    self._create_symbol(ename, "enum", file_path, child, parent_symbol=current_class)
                )

            elif ntype in ("method_declaration", "constructor_declaration"):
                name_node = child.child_by_field_name("name")
                mname = self._node_text(name_node, source_bytes) if name_node else "method"
                symbols.append(
                    self._create_symbol(mname, "method", file_path, child, parent_symbol=current_class)
                )

            elif ntype == "import_declaration":
                text = self._node_text(child, source_bytes)
                symbols.append(self._create_symbol(text, "import", file_path, child))

            else:
                if child.children:
                    self._extract_java(child, source_bytes, file_path, symbols, current_class)

    # -----------------------------------------------------------------------
    # Go Symbol Extractor
    # -----------------------------------------------------------------------
    def _extract_go(
        self,
        node: Any,
        source_bytes: bytes,
        file_path: str,
        symbols: List[SymbolItem],
    ) -> None:
        for child in node.children:
            ntype = child.type

            if ntype == "type_declaration":
                for spec in child.children:
                    if spec.type == "type_spec":
                        name_node = spec.child_by_field_name("name")
                        type_node = spec.child_by_field_name("type")
                        tname = self._node_text(name_node, source_bytes)
                        if type_node and type_node.type == "struct_type":
                            symbols.append(self._create_symbol(tname, "struct", file_path, spec))
                        elif type_node and type_node.type == "interface_type":
                            symbols.append(self._create_symbol(tname, "interface", file_path, spec))
                        else:
                            symbols.append(self._create_symbol(tname, "struct", file_path, spec))

            elif ntype == "function_declaration":
                name_node = child.child_by_field_name("name")
                fname = self._node_text(name_node, source_bytes)
                symbols.append(self._create_symbol(fname, "function", file_path, child))

            elif ntype == "method_declaration":
                name_node = child.child_by_field_name("name")
                mname = self._node_text(name_node, source_bytes)
                receiver = child.child_by_field_name("receiver")
                rec_text = self._node_text(receiver, source_bytes) if receiver else None
                symbols.append(
                    self._create_symbol(mname, "method", file_path, child, parent_symbol=rec_text)
                )

            elif ntype in ("import_declaration", "import_spec"):
                text = self._node_text(child, source_bytes)
                symbols.append(self._create_symbol(text, "import", file_path, child))

            else:
                if child.children:
                    self._extract_go(child, source_bytes, file_path, symbols)

    # -----------------------------------------------------------------------
    # Rust Symbol Extractor
    # -----------------------------------------------------------------------
    def _extract_rust(
        self,
        node: Any,
        source_bytes: bytes,
        file_path: str,
        symbols: List[SymbolItem],
        current_impl: Optional[str] = None,
    ) -> None:
        for child in node.children:
            ntype = child.type

            if ntype == "struct_item":
                name_node = child.child_by_field_name("name")
                sname = self._node_text(name_node, source_bytes)
                symbols.append(self._create_symbol(sname, "struct", file_path, child))

            elif ntype == "enum_item":
                name_node = child.child_by_field_name("name")
                ename = self._node_text(name_node, source_bytes)
                symbols.append(self._create_symbol(ename, "enum", file_path, child))

            elif ntype == "trait_item":
                name_node = child.child_by_field_name("name")
                tname = self._node_text(name_node, source_bytes)
                symbols.append(self._create_symbol(tname, "interface", file_path, child))

            elif ntype == "impl_item":
                type_node = child.child_by_field_name("type")
                iname = self._node_text(type_node, source_bytes) if type_node else "impl"
                body = child.child_by_field_name("body")
                if body:
                    self._extract_rust(body, source_bytes, file_path, symbols, current_impl=iname)

            elif ntype == "function_item":
                name_node = child.child_by_field_name("name")
                fname = self._node_text(name_node, source_bytes)
                stype = "method" if current_impl else "function"
                symbols.append(
                    self._create_symbol(fname, stype, file_path, child, parent_symbol=current_impl)
                )

            elif ntype == "use_declaration":
                text = self._node_text(child, source_bytes)
                symbols.append(self._create_symbol(text, "import", file_path, child))

            else:
                if child.children:
                    self._extract_rust(child, source_bytes, file_path, symbols, current_impl)

    # -----------------------------------------------------------------------
    # C / C++ Symbol Extractor
    # -----------------------------------------------------------------------
    def _extract_c_cpp(
        self,
        node: Any,
        source_bytes: bytes,
        file_path: str,
        symbols: List[SymbolItem],
        current_class: Optional[str] = None,
    ) -> None:
        for child in node.children:
            ntype = child.type

            if ntype in ("class_specifier", "struct_specifier"):
                name_node = child.child_by_field_name("name")
                sname = self._node_text(name_node, source_bytes) if name_node else "AnonymousType"
                kind = "class" if ntype == "class_specifier" else "struct"
                symbols.append(
                    self._create_symbol(sname, kind, file_path, child, parent_symbol=current_class)
                )
                body = child.child_by_field_name("body")
                if body:
                    self._extract_c_cpp(body, source_bytes, file_path, symbols, current_class=sname)

            elif ntype == "enum_specifier":
                name_node = child.child_by_field_name("name")
                ename = self._node_text(name_node, source_bytes) if name_node else "AnonymousEnum"
                symbols.append(
                    self._create_symbol(ename, "enum", file_path, child, parent_symbol=current_class)
                )

            elif ntype == "function_definition":
                decl = child.child_by_field_name("declarator")
                fname = self._node_text(decl, source_bytes) if decl else "function"
                # Strip parameter lists if present in declarator text
                if "(" in fname:
                    fname = fname.split("(")[0].strip()
                stype = "method" if current_class else "function"
                symbols.append(
                    self._create_symbol(fname, stype, file_path, child, parent_symbol=current_class)
                )

            elif ntype == "preproc_include":
                text = self._node_text(child, source_bytes)
                symbols.append(self._create_symbol(text, "import", file_path, child))

            else:
                if child.children:
                    self._extract_c_cpp(child, source_bytes, file_path, symbols, current_class)

    # -----------------------------------------------------------------------
    # Generic Fallback Walk
    # -----------------------------------------------------------------------
    def _generic_walk(
        self,
        node: Any,
        source_bytes: bytes,
        file_path: str,
        symbols: List[SymbolItem],
    ) -> None:
        for child in node.children:
            ntype = child.type.lower()
            if "class" in ntype:
                symbols.append(self._create_symbol(self._node_text(child, source_bytes)[:40], "class", file_path, child))
            elif "func" in ntype or "method" in ntype:
                symbols.append(self._create_symbol(self._node_text(child, source_bytes)[:40], "function", file_path, child))
            elif "import" in ntype or "include" in ntype or "use" in ntype:
                symbols.append(self._create_symbol(self._node_text(child, source_bytes)[:60], "import", file_path, child))
            else:
                if child.children:
                    self._generic_walk(child, source_bytes, file_path, symbols)

