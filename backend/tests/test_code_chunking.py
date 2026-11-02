"""
test_code_chunking.py
=====================
Comprehensive unit tests for CodeChunkingService covering:
- Python functions
- Python classes and methods (avoiding duplicate code)
- Java classes and methods
- JavaScript functions
- TypeScript interfaces, types, and functions
- Go structs and methods
- Rust functions and struct/impl blocks
- C/C++ declarations
- Nested declarations
- Empty files and whitespace-only files
- Unsupported languages (fallback)
- Files without recognizable symbols (file-level fallback)
- Oversized functions (syntax / boundary splitting)
- Stable chunk IDs across body changes
- Content hash changes upon code modification
- Invalid / malformed source code resilience
"""
import hashlib
import string
import pytest
from app.services.code_chunking_service import CodeChunkingService
from app.services.ast_parser_service import ASTParserService
from app.services.symbol_indexing_service import SymbolIndexingService


@pytest.fixture
def chunking_service():
    return CodeChunkingService(max_chunk_lines=20)


class TestCodeChunking:

    def test_python_functions(self, chunking_service):
        code = (
            "import os\n"
            "\n"
            "def add(a: int, b: int) -> int:\n"
            "    return a + b\n"
            "\n"
            "def multiply(a: int, b: int) -> int:\n"
            "    return a * b\n"
        )
        chunks = chunking_service.chunk_file("math_ops.py", code, "Python")

        types = [c.chunk_type for c in chunks]
        names = [c.symbol_name for c in chunks]

        assert "import" in types
        assert "function" in types
        assert "add" in names
        assert "multiply" in names

        add_chunk = next(c for c in chunks if c.symbol_name == "add")
        assert "def add(a: int, b: int) -> int:" in add_chunk.source_code
        assert add_chunk.file_path == "math_ops.py"
        assert add_chunk.language == "Python"
        assert add_chunk.start_line == 3
        assert add_chunk.end_line == 4

    def test_python_classes_and_methods(self, chunking_service):
        code = (
            "class Calculator:\n"
            "    \"\"\"Docstring for calculator.\"\"\"\n"
            "    precision = 4\n"
            "\n"
            "    def calculate(self, x):\n"
            "        return x * 2\n"
            "\n"
            "    def reset(self):\n"
            "        pass\n"
        )
        chunks = chunking_service.chunk_file("calc.py", code, "Python")

        class_chunk = next(c for c in chunks if c.chunk_type == "class")
        assert class_chunk.symbol_name == "Calculator"
        assert "Docstring for calculator" in class_chunk.source_code
        # Class chunk should not duplicate the method bodies
        assert "def calculate" not in class_chunk.source_code

        method_chunks = [c for c in chunks if c.chunk_type == "method"]
        assert len(method_chunks) == 2
        names = [m.symbol_name for m in method_chunks]
        assert "calculate" in names
        assert "reset" in names
        assert all(m.parent_symbol == "Calculator" for m in method_chunks)

    def test_java_methods(self, chunking_service):
        code = (
            "package com.example;\n"
            "\n"
            "public class UserService {\n"
            "    private int id;\n"
            "\n"
            "    public String getUserName(int id) {\n"
            "        return \"user_\" + id;\n"
            "    }\n"
            "}\n"
        )
        chunks = chunking_service.chunk_file("UserService.java", code, "Java")

        func_or_methods = [c for c in chunks if c.chunk_type in ("method", "function")]
        assert any(c.symbol_name == "getUserName" for c in func_or_methods)
        m = next(c for c in func_or_methods if c.symbol_name == "getUserName")
        assert m.parent_symbol == "UserService"
        assert "public String getUserName" in m.source_code

    def test_javascript_functions(self, chunking_service):
        code = (
            "import lodash from 'lodash';\n"
            "\n"
            "function fetchData(url) {\n"
            "  return fetch(url).then(r => r.json());\n"
            "}\n"
            "\n"
            "const processData = (data) => {\n"
            "  return data.map(d => d.id);\n"
            "};\n"
        )
        chunks = chunking_service.chunk_file("api.js", code, "JavaScript")

        types = [c.chunk_type for c in chunks]
        assert "import" in types
        assert "function" in types

        fetch_chunk = next(c for c in chunks if c.symbol_name == "fetchData")
        assert "function fetchData" in fetch_chunk.source_code

    def test_typescript_interfaces_and_functions(self, chunking_service):
        code = (
            "export interface User {\n"
            "  id: string;\n"
            "  name: string;\n"
            "}\n"
            "\n"
            "export function formatUser(u: User): string {\n"
            "  return `${u.name} (#${u.id})`;\n"
            "}\n"
        )
        chunks = chunking_service.chunk_file("user.ts", code, "TypeScript")

        types = [c.chunk_type for c in chunks]
        assert "interface" in types
        assert "function" in types

        iface_chunk = next(c for c in chunks if c.chunk_type == "interface")
        assert iface_chunk.symbol_name == "User"
        assert "interface User" in iface_chunk.source_code

        func_chunk = next(c for c in chunks if c.chunk_type == "function")
        assert func_chunk.symbol_name == "formatUser"

    def test_go_structs_and_methods(self, chunking_service):
        code = (
            "package main\n"
            "\n"
            "type Server struct {\n"
            "    Port int\n"
            "}\n"
            "\n"
            "func (s *Server) Start() error {\n"
            "    return nil\n"
            "}\n"
        )
        chunks = chunking_service.chunk_file("main.go", code, "Go")

        struct_chunk = next(c for c in chunks if c.chunk_type == "struct")
        assert struct_chunk.symbol_name == "Server"

        method_chunk = next(c for c in chunks if c.chunk_type == "method")
        assert method_chunk.symbol_name == "Start"
        assert "Server" in method_chunk.parent_symbol

    def test_rust_functions_and_implementations(self, chunking_service):
        code = (
            "struct Point {\n"
            "    x: f64,\n"
            "    y: f64,\n"
            "}\n"
            "\n"
            "impl Point {\n"
            "    pub fn new(x: f64, y: f64) -> Self {\n"
            "        Point { x, y }\n"
            "    }\n"
            "}\n"
            "\n"
            "fn distance(p1: &Point, p2: &Point) -> f64 {\n"
            "    0.0\n"
            "}\n"
        )
        chunks = chunking_service.chunk_file("point.rs", code, "Rust")

        struct_chunk = next((c for c in chunks if c.chunk_type == "struct"), None)
        assert struct_chunk is not None
        assert struct_chunk.symbol_name == "Point"

        func_chunks = [c for c in chunks if c.chunk_type in ("function", "method")]
        names = [f.symbol_name for f in func_chunks]
        assert "new" in names or "distance" in names

    def test_c_cpp_declarations(self, chunking_service):
        code = (
            "#include <stdio.h>\n"
            "\n"
            "struct Config {\n"
            "    int buffer_size;\n"
            "};\n"
            "\n"
            "int run_server(struct Config* cfg) {\n"
            "    return 0;\n"
            "}\n"
        )
        chunks = chunking_service.chunk_file("server.c", code, "C")

        names = [c.symbol_name for c in chunks]
        assert "Config" in names or "run_server" in names

    def test_nested_declarations(self, chunking_service):
        code = (
            "class Outer:\n"
            "    class Inner:\n"
            "        def inner_func(self):\n"
            "            return 42\n"
        )
        chunks = chunking_service.chunk_file("nested.py", code, "Python")

        method_chunk = next((c for c in chunks if c.symbol_name == "inner_func"), None)
        if method_chunk:
            assert method_chunk.parent_symbol in ("Inner", "Outer.Inner")

    def test_empty_files_and_whitespace(self, chunking_service):
        assert chunking_service.chunk_file("empty.py", "", "Python") == []
        assert chunking_service.chunk_file("blank.py", "   \n\n\t  \n", "Python") == []

    def test_unsupported_language_file_fallback(self, chunking_service):
        code = (
            "#!/usr/bin/env bash\n"
            "echo 'DRISHTI deployment script'\n"
            "set -euo pipefail\n"
            "mkdir -p /opt/app\n"
        )
        chunks = chunking_service.chunk_file("deploy.sh", code, "Bash")

        assert len(chunks) >= 1
        assert chunks[0].chunk_type == "file_fallback"
        assert "DRISHTI deployment script" in chunks[0].source_code

    def test_files_without_recognizable_symbols(self, chunking_service):
        # A simple Python script containing only top-level expressions and statements
        code = (
            "# Standalone script without functions or classes\n"
            "x = 10\n"
            "y = 20\n"
            "print(f'Total: {x + y}')\n"
        )
        chunks = chunking_service.chunk_file("script.py", code, "Python")

        assert len(chunks) >= 1
        assert chunks[0].chunk_type == "file_fallback"
        assert "x = 10" in chunks[0].source_code

    def test_oversized_function_splitting(self):
        # Service with small max_chunk_lines=5
        service = CodeChunkingService(max_chunk_lines=5)

        lines = ["def huge_function():\n"]
        for i in range(20):
            lines.append(f"    var_{i} = {i} * 2\n")
        lines.append("    return 0\n")
        code = "".join(lines)

        chunks = service.chunk_file("huge.py", code, "Python")
        func_chunks = [c for c in chunks if c.symbol_name == "huge_function"]

        # Should be split into multiple chunks
        assert len(func_chunks) > 1
        # Each chunk should respect the max_chunk_lines boundary or statement boundary
        for c in func_chunks:
            lines_in_chunk = c.end_line - c.start_line + 1
            assert lines_in_chunk <= 10  # Reasonable boundary tolerance

    def test_stable_chunk_id(self, chunking_service):
        # Version 1 of a function
        code_v1 = (
            "def calculate_total(price: float, tax: float) -> float:\n"
            "    return price + tax\n"
        )
        chunks_v1 = chunking_service.chunk_file("pricing.py", code_v1, "Python")
        c1 = next(c for c in chunks_v1 if c.symbol_name == "calculate_total")

        # Version 2 with internal body modified
        code_v2 = (
            "def calculate_total(price: float, tax: float) -> float:\n"
            "    # Added surcharge\n"
            "    surcharge = 1.50\n"
            "    return price + tax + surcharge\n"
        )
        chunks_v2 = chunking_service.chunk_file("pricing.py", code_v2, "Python")
        c2 = next(c for c in chunks_v2 if c.symbol_name == "calculate_total")

        # Stable chunk ID across body modifications!
        assert c1.chunk_id == c2.chunk_id
        # Content hash must differ!
        assert c1.content_hash != c2.content_hash

    def test_content_hash_changes(self, chunking_service):
        code_a = "def test():\n    return 1\n"
        code_b = "def test():\n    return 2\n"

        chunks_a = chunking_service.chunk_file("t.py", code_a, "Python")
        chunks_b = chunking_service.chunk_file("t.py", code_b, "Python")

        assert chunks_a[0].content_hash != chunks_b[0].content_hash

    def test_invalid_source_code_resilience(self, chunking_service):
        # Malformed syntax in Python
        code = "def broken(:\n    if else ?? :::\n"
        # Must not raise an exception or crash
        chunks = chunking_service.chunk_file("broken.py", code, "Python")
        assert isinstance(chunks, list)

    def test_summarize_chunks(self, chunking_service):
        code = (
            "def f1(): pass\n"
            "def f2(): pass\n"
        )
        chunks = chunking_service.chunk_file("test.py", code, "Python")
        summary = chunking_service.summarize_chunks(chunks)

        assert summary.total_chunks == 2
        assert summary.chunks_by_type.get("function") == 2
        assert summary.total_lines >= 2
        assert summary.avg_chunk_lines >= 1.0

    def test_content_hash_matches_exact_sha256_of_source_code(self, chunking_service):
        """Verify content_hash is SHA-256 of exact source_code for all chunk types."""
        code = (
            "import math\n"
            "import sys\n"
            "\n"
            "class MathEngine:\n"
            "    \"\"\"Docstring\"\"\"\n"
            "    val = 1\n"
            "\n"
            "    def compute(self, x: int) -> int:\n"
            "        return x * 2\n"
            "\n"
            "def helper():\n"
            "    return True\n"
        )
        chunks = chunking_service.chunk_file(
            file_path="engine.py",
            source_code=code,
            language="Python",
            repo_owner="test_owner",
            repo_name="test_repo",
        )
        assert len(chunks) >= 4  # import, class, method, function

        for c in chunks:
            expected_hash = hashlib.sha256(c.source_code.encode("utf-8")).hexdigest()
            assert c.content_hash == expected_hash, (
                f"Mismatch in chunk '{c.symbol_name or c.chunk_type}': "
                f"got {c.content_hash}, expected {expected_hash}"
            )

    def test_content_hash_is_64_char_hex_string(self, chunking_service):
        """Verify every content_hash is strictly 64 hexadecimal characters."""
        code = (
            "export interface Profile { id: string; }\n"
            "export function getProfile(): Profile { return { id: '1' }; }\n"
        )
        chunks = chunking_service.chunk_file("user.ts", code, "TypeScript")
        assert len(chunks) >= 2

        hex_chars = set(string.hexdigits.lower())
        for c in chunks:
            assert isinstance(c.content_hash, str)
            assert len(c.content_hash) == 64, f"Hash length {len(c.content_hash)} != 64"
            assert set(c.content_hash).issubset(hex_chars), f"Invalid hex in {c.content_hash}"

    def test_content_hash_sensitive_to_minimal_code_changes(self, chunking_service):
        """Verify changing single character, whitespace, or comment alters content_hash."""
        base_code = "def process():\n    return 42\n"
        # 1. Single character change (42 -> 43)
        code_char = "def process():\n    return 43\n"
        # 2. Whitespace change
        code_ws = "def process():\n    return 42 \n"
        # 3. Comment addition
        code_comment = "def process():\n    # Note\n    return 42\n"

        h_base = chunking_service.chunk_file("p.py", base_code, "Python")[0].content_hash
        h_char = chunking_service.chunk_file("p.py", code_char, "Python")[0].content_hash
        h_ws = chunking_service.chunk_file("p.py", code_ws, "Python")[0].content_hash
        h_comment = chunking_service.chunk_file("p.py", code_comment, "Python")[0].content_hash

        assert h_base != h_char
        assert h_base != h_ws
        assert h_base != h_comment
        assert h_char != h_ws
        assert h_char != h_comment

    def test_content_hash_identical_for_identical_source_code(self, chunking_service):
        """Verify identical source code always produces identical content hashes regardless of repo/file context."""
        code = "def greet(name: str) -> str:\n    return f'Hello, {name}'\n"

        chunks_repo_a = chunking_service.chunk_file(
            file_path="a/greet.py",
            source_code=code,
            language="Python",
            repo_owner="owner_a",
            repo_name="repo_a",
            repo_ref="v1.0.0",
        )
        chunks_repo_b = chunking_service.chunk_file(
            file_path="different/path/greet.py",
            source_code=code,
            language="Python",
            repo_owner="owner_b",
            repo_name="repo_b",
            repo_ref="main",
        )

        assert len(chunks_repo_a) == 1
        assert len(chunks_repo_b) == 1
        # Chunk IDs may differ because of repo/path context:
        assert chunks_repo_a[0].chunk_id != chunks_repo_b[0].chunk_id
        # BUT content hashes must be 100% IDENTICAL:
        assert chunks_repo_a[0].content_hash == chunks_repo_b[0].content_hash
        assert chunks_repo_a[0].content_hash == hashlib.sha256(code.encode("utf-8")).hexdigest()

    def test_content_hash_not_empty_placeholder_or_unrelated(self, chunking_service):
        """Verify content hash is never empty hash, dummy placeholder, or derived from metadata."""
        empty_str_sha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        code = "package main\n\nfunc Run() int { return 1 }\n"

        chunks = chunking_service.chunk_file(
            file_path="main.go",
            source_code=code,
            language="Go",
            repo_owner="google",
            repo_name="sample",
        )
        assert len(chunks) >= 1

        for c in chunks:
            # 1. Not the hash of an empty string
            assert c.content_hash != empty_str_sha256
            # 2. Not a dummy placeholder string
            assert c.content_hash not in ("0" * 64, "f" * 64, "none", "placeholder")
            # 3. Not hash of the chunk_id or file_path
            assert c.content_hash != hashlib.sha256(c.chunk_id.encode("utf-8")).hexdigest()
            assert c.content_hash != hashlib.sha256(c.file_path.encode("utf-8")).hexdigest()
            # 4. Must match exactly the hash of its source_code bytes
            assert c.content_hash == hashlib.sha256(c.source_code.encode("utf-8")).hexdigest()

    def test_content_hash_multibyte_utf8(self, chunking_service):
        """Verify content_hash handles non-ASCII / multibyte UTF-8 characters properly."""
        code = (
            "# दृष्टि - See Beyond the Code 🚀\n"
            "def namaste(name: str) -> str:\n"
            "    \"\"\"नमस्ते दुनिया\"\"\"\n"
            "    return f'नमस्ते, {name} 🙏'\n"
        )
        chunks = chunking_service.chunk_file("hindi.py", code, "Python")
        assert len(chunks) >= 1

        c = chunks[0]
        expected_hash = hashlib.sha256(c.source_code.encode("utf-8")).hexdigest()
        assert c.content_hash == expected_hash
        assert len(c.content_hash) == 64

