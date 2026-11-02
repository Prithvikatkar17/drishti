"""
test_ast_parsing.py
===================
Unit tests for ASTParserService.
Tests cover: Python, Java, JS/TS, C, C++, Go, Rust parsing, syntax errors,
unsupported languages, empty files, and malformed content.
No network calls or code execution.
"""
import pytest
from app.services.ast_parser_service import ASTParserService


@pytest.fixture
def parser():
    return ASTParserService()


class TestASTParsing:
    def test_python_valid(self, parser):
        code = "class Calculator:\n    def add(self, a, b):\n        return a + b\n"
        res = parser.parse_source(code, "Python", "calc.py")
        assert res.is_supported is True
        assert res.is_empty is False
        assert res.has_syntax_errors is False
        assert res.tree is not None

    def test_python_syntax_error_handled(self, parser):
        bad_code = "def broken(\n   print('missing paren'"
        res = parser.parse_source(bad_code, "Python", "broken.py")
        assert res.is_supported is True
        assert res.has_syntax_errors is True
        assert res.syntax_error_count > 0
        assert res.tree is not None  # Tree-sitter recovers and returns partial tree

    def test_java_valid(self, parser):
        code = "public class Greeter {\n    public void sayHello() {\n        System.out.println(\"Hi\");\n    }\n}\n"
        res = parser.parse_source(code, "Java", "Greeter.java")
        assert res.is_supported is True
        assert res.has_syntax_errors is False

    def test_typescript_valid(self, parser):
        code = "interface User {\n  id: number;\n  name: string;\n}\nconst greet = (u: User) => u.name;\n"
        res = parser.parse_source(code, "TypeScript", "greet.ts")
        assert res.is_supported is True
        assert res.has_syntax_errors is False

    def test_tsx_valid(self, parser):
        code = "export const Button = ({ text }: { text: string }) => <button>{text}</button>;\n"
        res = parser.parse_source(code, "TypeScript", "Button.tsx")
        assert res.is_supported is True
        assert res.has_syntax_errors is False

    def test_go_valid(self, parser):
        code = "package main\n\ntype Person struct {\n    Name string\n}\n\nfunc main() {}\n"
        res = parser.parse_source(code, "Go", "main.go")
        assert res.is_supported is True
        assert res.has_syntax_errors is False

    def test_rust_valid(self, parser):
        code = "struct Point {\n    x: f64,\n    y: f64,\n}\nfn main() {}\n"
        res = parser.parse_source(code, "Rust", "main.rs")
        assert res.is_supported is True
        assert res.has_syntax_errors is False

    def test_c_valid(self, parser):
        code = "#include <stdio.h>\nint main() {\n    printf(\"Hello\");\n    return 0;\n}\n"
        res = parser.parse_source(code, "C", "main.c")
        assert res.is_supported is True
        assert res.has_syntax_errors is False

    def test_cpp_valid(self, parser):
        code = "class Engine {\npublic:\n    void start();\n};\n"
        res = parser.parse_source(code, "C++", "engine.cpp")
        assert res.is_supported is True
        assert res.has_syntax_errors is False

    def test_unsupported_language_handled(self, parser):
        code = "print 'Hello'"
        res = parser.parse_source(code, "Brainfuck", "code.bf")
        assert res.is_supported is False
        assert res.tree is None
        assert "not supported" in (res.error_message or "")

    def test_empty_file_handled(self, parser):
        res = parser.parse_source("", "Python", "empty.py")
        assert res.is_supported is True
        assert res.is_empty is True
        assert res.has_syntax_errors is False
        assert res.tree is None

    def test_whitespace_only_file(self, parser):
        res = parser.parse_source("   \n\t  \n", "Python", "blank.py")
        assert res.is_supported is True
        assert res.is_empty is True

