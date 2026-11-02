"""
test_symbol_indexing.py
=======================
Unit tests for SymbolIndexingService.
Tests cover: Python classes/methods, Java classes/methods, JS/TS imports and
exports, Go structs/methods, Rust traits/impls, and line numbers.
"""
import pytest
from app.services.ast_parser_service import ASTParserService
from app.services.symbol_indexing_service import SymbolIndexingService


@pytest.fixture
def parser():
    return ASTParserService()


@pytest.fixture
def indexer():
    return SymbolIndexingService()


class TestSymbolIndexing:
    def test_python_classes_and_methods(self, parser, indexer):
        code = (
            "import os\n"
            "\n"
            "class Animal:\n"
            "    def speak(self):\n"
            "        pass\n"
            "\n"
            "def standalone_func():\n"
            "    return 42\n"
        )
        parsed = parser.parse_source(code, "Python", "test.py")
        fs = indexer.extract_symbols(parsed, "test.py")

        sym_names = {s.name: s for s in fs.symbols}
        assert "Animal" in sym_names
        assert sym_names["Animal"].symbol_type == "class"
        assert sym_names["Animal"].start_line == 3

        assert "speak" in sym_names
        assert sym_names["speak"].symbol_type == "method"
        assert sym_names["speak"].parent_symbol == "Animal"

        assert "standalone_func" in sym_names
        assert sym_names["standalone_func"].symbol_type == "function"
        assert sym_names["standalone_func"].parent_symbol is None

        # Imports extracted
        import_syms = [s for s in fs.symbols if s.symbol_type == "import"]
        assert len(import_syms) == 1
        assert "import os" in import_syms[0].name

    def test_java_classes_and_methods(self, parser, indexer):
        code = (
            "package com.example;\n"
            "import java.util.List;\n"
            "\n"
            "public class UserService {\n"
            "    public void createUser(String name) {\n"
            "        // logic\n"
            "    }\n"
            "}\n"
        )
        parsed = parser.parse_source(code, "Java", "UserService.java")
        fs = indexer.extract_symbols(parsed, "UserService.java")

        names = {s.name: s for s in fs.symbols}
        assert "UserService" in names
        assert names["UserService"].symbol_type == "class"

        assert "createUser" in names
        assert names["createUser"].symbol_type == "method"
        assert names["createUser"].parent_symbol == "UserService"

        assert any(s.symbol_type == "import" for s in fs.symbols)

    def test_typescript_symbols_and_imports(self, parser, indexer):
        code = (
            "import { useState } from 'react';\n"
            "\n"
            "export interface UserProfile {\n"
            "  id: string;\n"
            "}\n"
            "\n"
            "export enum UserRole {\n"
            "  ADMIN,\n"
            "  USER,\n"
            "}\n"
            "\n"
            "export function formatName(name: string): string {\n"
            "  return name.trim();\n"
            "}\n"
        )
        parsed = parser.parse_source(code, "TypeScript", "types.ts")
        fs = indexer.extract_symbols(parsed, "types.ts")

        types = {s.symbol_type for s in fs.symbols}
        assert "import" in types
        assert "interface" in types
        assert "enum" in types
        assert "function" in types

        names = {s.name for s in fs.symbols}
        assert "UserProfile" in names
        assert "UserRole" in names
        assert "formatName" in names

    def test_go_struct_and_methods(self, parser, indexer):
        code = (
            "package main\n"
            "\n"
            "import \"fmt\"\n"
            "\n"
            "type Server struct {\n"
            "    Port int\n"
            "}\n"
            "\n"
            "func (s *Server) Start() error {\n"
            "    return nil\n"
            "}\n"
        )
        parsed = parser.parse_source(code, "Go", "server.go")
        fs = indexer.extract_symbols(parsed, "server.go")

        names = {s.name: s for s in fs.symbols}
        assert "Server" in names
        assert names["Server"].symbol_type == "struct"

        assert "Start" in names
        assert names["Start"].symbol_type == "method"

    def test_rust_struct_and_impl(self, parser, indexer):
        code = (
            "struct Client {\n"
            "    timeout: u64,\n"
            "}\n"
            "\n"
            "impl Client {\n"
            "    pub fn connect(&self) {}\n"
            "}\n"
        )
        parsed = parser.parse_source(code, "Rust", "client.rs")
        fs = indexer.extract_symbols(parsed, "client.rs")

        names = {s.name: s for s in fs.symbols}
        assert "Client" in names
        assert names["Client"].symbol_type == "struct"

        assert "connect" in names
        assert names["connect"].symbol_type == "method"

    def test_summarize_symbols(self, parser, indexer):
        py_code = "class A: pass\ndef b(): pass\n"
        parsed = parser.parse_source(py_code, "Python", "a.py")
        fs = indexer.extract_symbols(parsed, "a.py")

        summary = indexer.summarize_symbols([fs])
        assert summary.total_classes == 1
        assert summary.total_functions == 1
        assert summary.total_symbols == 2

