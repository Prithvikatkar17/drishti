"""
ast_parser_service.py
=====================
Tree-sitter AST parsing service for DRISHTI.

Supports:
  - Python
  - Java
  - JavaScript
  - TypeScript (TS & TSX)
  - C
  - C++
  - Go
  - Rust

Safety guarantees:
  - Never executes source code.
  - Catches syntax errors without crashing.
  - Handles empty, malformed, and unsupported files safely.
  - Decoupled from GitHub extraction logic.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

# Try to import tree_sitter and available grammars
try:
    from tree_sitter import Language, Parser, Tree
    import tree_sitter_python
    import tree_sitter_javascript
    import tree_sitter_typescript
    import tree_sitter_java
    import tree_sitter_c
    import tree_sitter_cpp
    import tree_sitter_go
    import tree_sitter_rust
    TREE_SITTER_AVAILABLE = True
except ImportError as exc:  # pragma: no cover
    logger.warning("Tree-sitter or language grammar not installed: %s", exc)
    TREE_SITTER_AVAILABLE = False


@dataclass
class ASTParseResult:
    """Outcome of AST parsing for a single source file."""
    language: str
    is_supported: bool
    is_empty: bool = False
    has_syntax_errors: bool = False
    syntax_error_count: int = 0
    tree: Optional[Any] = None
    source_bytes: bytes = b""
    error_message: Optional[str] = None


class ASTParserService:
    """
    Manages language grammars and parses source code safely into Tree-sitter ASTs.
    Instances cache the parsers and languages for optimal performance.
    """

    def __init__(self) -> None:
        self._languages: Dict[str, Any] = {}
        self._parsers: Dict[str, Any] = {}
        if TREE_SITTER_AVAILABLE:
            self._init_languages()

    def _init_languages(self) -> None:
        """Initialize language grammars."""
        try:
            self._languages["Python"] = Language(tree_sitter_python.language())
            self._languages["JavaScript"] = Language(tree_sitter_javascript.language())
            self._languages["TypeScript"] = Language(tree_sitter_typescript.language_typescript())
            self._languages["TSX"] = Language(tree_sitter_typescript.language_tsx())
            self._languages["Java"] = Language(tree_sitter_java.language())
            self._languages["C"] = Language(tree_sitter_c.language())
            self._languages["C++"] = Language(tree_sitter_cpp.language())
            self._languages["Go"] = Language(tree_sitter_go.language())
            self._languages["Rust"] = Language(tree_sitter_rust.language())
        except Exception as exc:  # pragma: no cover
            logger.error("Failed to initialize some Tree-sitter languages: %s", exc)

    def is_language_supported(self, language: str) -> bool:
        """Check if language grammar is loaded and ready."""
        if not TREE_SITTER_AVAILABLE:
            return False
        normalized = self._normalize_language(language)
        return normalized in self._languages

    def _normalize_language(self, language: str) -> str:
        """Normalizes language name string."""
        if not language:
            return ""
        l_lower = language.lower().strip()
        mapping = {
            "python": "Python",
            "javascript": "JavaScript",
            "typescript": "TypeScript",
            "tsx": "TSX",
            "java": "Java",
            "c": "C",
            "c++": "C++",
            "cpp": "C++",
            "go": "Go",
            "golang": "Go",
            "rust": "Rust",
        }
        return mapping.get(l_lower, language)

    def _get_parser(self, language_key: str) -> Optional[Any]:
        """Get or create cached Parser for language."""
        if language_key not in self._parsers:
            lang = self._languages.get(language_key)
            if not lang:
                return None
            parser = Parser(lang)
            self._parsers[language_key] = parser
        return self._parsers[language_key]

    def parse_source(
        self,
        source_code: str | bytes,
        language: str,
        file_path: Optional[str] = None,
    ) -> ASTParseResult:
        """
        Parses source code into a Tree-sitter AST without executing it.

        Parameters
        ----------
        source_code:
            Raw source code string or UTF-8 encoded bytes.
        language:
            Language identifier (e.g. 'Python', 'TypeScript', 'Java', etc.).
        file_path:
            Optional path, used to distinguish TSX from standard TS if needed.

        Returns
        -------
        ASTParseResult
        """
        # Distinguish TSX from standard TypeScript
        lang_key = self._normalize_language(language)
        if lang_key == "TypeScript" and file_path and file_path.lower().endswith(".tsx"):
            lang_key = "TSX"

        if not self.is_language_supported(lang_key):
            return ASTParseResult(
                language=language,
                is_supported=False,
                error_message=f"AST parsing is not supported for language: '{language}'",
            )

        # Convert to bytes
        if isinstance(source_code, str):
            source_bytes = source_code.encode("utf-8", errors="replace")
        else:
            source_bytes = source_code

        # Check empty file
        if not source_bytes.strip():
            return ASTParseResult(
                language=lang_key,
                is_supported=True,
                is_empty=True,
                has_syntax_errors=False,
                syntax_error_count=0,
                source_bytes=source_bytes,
                tree=None,
            )

        parser = self._get_parser(lang_key)
        if not parser:
            return ASTParseResult(
                language=lang_key,
                is_supported=False,
                error_message="Parser initialization failed.",
            )

        try:
            tree = parser.parse(source_bytes)
        except Exception as exc:
            logger.warning("Tree-sitter parse exception for %s: %s", lang_key, exc)
            return ASTParseResult(
                language=lang_key,
                is_supported=True,
                has_syntax_errors=True,
                syntax_error_count=1,
                source_bytes=source_bytes,
                error_message=f"Parser failure: {str(exc)}",
            )

        # Check syntax error status
        root = tree.root_node
        has_errors = root.has_error
        error_count = 0

        if has_errors:
            error_count = self._count_syntax_errors(root)

        return ASTParseResult(
            language=lang_key,
            is_supported=True,
            is_empty=False,
            has_syntax_errors=has_errors,
            syntax_error_count=error_count,
            tree=tree,
            source_bytes=source_bytes,
        )

    def _count_syntax_errors(self, node: Any, limit: int = 50) -> int:
        """Count ERROR and MISSING nodes up to a safety threshold."""
        count = 0
        nodes = [node]
        while nodes and count < limit:
            curr = nodes.pop()
            if curr.is_error or curr.is_missing:
                count += 1
            nodes.extend(curr.children)
        return count

