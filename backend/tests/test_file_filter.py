"""
test_file_filter.py
===================
Unit tests for FileFilterService — classification of repository file paths.
Tests cover: source languages, config files, binary files, minified files,
generated files, excluded directories, and unsupported extensions.
No network calls are made.
"""
import pytest
from app.services.file_filter_service import FileFilterService


@pytest.fixture
def svc():
    return FileFilterService()


# ---------------------------------------------------------------------------
# Source file detection — supported languages
# ---------------------------------------------------------------------------

class TestSourceFileDetection:
    def test_python_file(self, svc):
        c = svc.classify("src/main.py")
        assert c.is_source is True
        assert c.language == "Python"
        assert c.is_extractable is True

    def test_python_type_stub(self, svc):
        c = svc.classify("lib/types.pyi")
        assert c.is_source is True
        assert c.language == "Python"

    def test_java_file(self, svc):
        c = svc.classify("com/example/App.java")
        assert c.is_source is True
        assert c.language == "Java"

    def test_javascript_file(self, svc):
        c = svc.classify("src/app.js")
        assert c.is_source is True
        assert c.language == "JavaScript"

    def test_jsx_file(self, svc):
        c = svc.classify("components/Button.jsx")
        assert c.is_source is True
        assert c.language == "JavaScript"

    def test_typescript_file(self, svc):
        c = svc.classify("src/index.ts")
        assert c.is_source is True
        assert c.language == "TypeScript"

    def test_tsx_file(self, svc):
        c = svc.classify("components/App.tsx")
        assert c.is_source is True
        assert c.language == "TypeScript"

    def test_c_file(self, svc):
        c = svc.classify("src/parser.c")
        assert c.is_source is True
        assert c.language == "C"

    def test_cpp_file(self, svc):
        c = svc.classify("engine/renderer.cpp")
        assert c.is_source is True
        assert c.language == "C++"

    def test_go_file(self, svc):
        c = svc.classify("cmd/main.go")
        assert c.is_source is True
        assert c.language == "Go"

    def test_rust_file(self, svc):
        c = svc.classify("src/lib.rs")
        assert c.is_source is True
        assert c.language == "Rust"

    def test_ruby_file(self, svc):
        c = svc.classify("lib/app.rb")
        assert c.is_source is True
        assert c.language == "Ruby"


# ---------------------------------------------------------------------------
# Configuration / markup files
# ---------------------------------------------------------------------------

class TestConfigFiles:
    def test_json_config(self, svc):
        c = svc.classify("tsconfig.json")
        assert c.is_config is True
        assert c.is_source is False

    def test_yaml_config(self, svc):
        c = svc.classify(".github/workflows/ci.yml")
        assert c.is_config is True

    def test_dockerfile_basename(self, svc):
        c = svc.classify("Dockerfile")
        assert c.is_config is True

    def test_makefile_basename(self, svc):
        c = svc.classify("Makefile")
        assert c.is_config is True

    def test_requirements_txt(self, svc):
        c = svc.classify("requirements.txt")
        assert c.is_config is True


# ---------------------------------------------------------------------------
# Binary file detection
# ---------------------------------------------------------------------------

class TestBinaryFiles:
    def test_png_image(self, svc):
        c = svc.classify("assets/logo.png")
        assert c.is_binary is True
        assert c.is_extractable is False

    def test_compiled_class(self, svc):
        # .class is a binary extension — test from a non-excluded directory
        c = svc.classify("out_classes/Main.class")
        assert c.is_binary is True

    def test_zip_archive(self, svc):
        c = svc.classify("release/app.zip")
        assert c.is_binary is True

    def test_wasm_binary(self, svc):
        c = svc.classify("static/lib.wasm")
        assert c.is_binary is True

    def test_model_weights(self, svc):
        c = svc.classify("models/bert.pt")
        assert c.is_binary is True

    def test_font_file(self, svc):
        c = svc.classify("fonts/Inter.woff2")
        assert c.is_binary is True


# ---------------------------------------------------------------------------
# Minified / generated file detection
# ---------------------------------------------------------------------------

class TestMinifiedAndGenerated:
    def test_minified_js(self, svc):
        # dist/ is excluded, so test minification from a non-excluded path
        c = svc.classify("static/app.min.js")
        assert c.is_minified is True
        assert c.is_extractable is False

    def test_bundled_js(self, svc):
        c = svc.classify("public/vendor.bundle.js")
        assert c.is_minified is True

    def test_package_lock(self, svc):
        c = svc.classify("package-lock.json")
        assert c.is_generated is True
        assert c.is_extractable is False

    def test_yarn_lock(self, svc):
        c = svc.classify("yarn.lock")
        assert c.is_generated is True

    def test_poetry_lock(self, svc):
        c = svc.classify("poetry.lock")
        assert c.is_generated is True


# ---------------------------------------------------------------------------
# Excluded directory detection
# ---------------------------------------------------------------------------

class TestExcludedDirectories:
    def test_node_modules(self, svc):
        c = svc.classify("node_modules/lodash/index.js")
        assert c.is_excluded_dir is True
        assert c.is_extractable is False

    def test_venv_directory(self, svc):
        c = svc.classify(".venv/lib/python3.10/site-packages/httpx/__init__.py")
        assert c.is_excluded_dir is True

    def test_pycache_directory(self, svc):
        c = svc.classify("src/__pycache__/utils.cpython-310.pyc")
        assert c.is_excluded_dir is True

    def test_git_directory(self, svc):
        c = svc.classify(".git/config")
        assert c.is_excluded_dir is True

    def test_next_build_directory(self, svc):
        c = svc.classify(".next/static/chunks/main.js")
        assert c.is_excluded_dir is True

    def test_dist_directory(self, svc):
        c = svc.classify("dist/bundle.js")
        assert c.is_excluded_dir is True


# ---------------------------------------------------------------------------
# Unsupported extensions
# ---------------------------------------------------------------------------

class TestUnsupportedExtensions:
    def test_unknown_extension(self, svc):
        c = svc.classify("data/dump.xyz")
        assert c.is_source is False
        assert c.is_config is False
        assert c.is_binary is False
        assert c.rejection_reason is not None

    def test_no_extension(self, svc):
        c = svc.classify("scripts/run_task")
        # No extension — not classified as source, but not binary either
        assert c.is_source is False

    def test_svg_is_binary(self, svc):
        c = svc.classify("icons/logo.svg")
        assert c.is_binary is True


# ---------------------------------------------------------------------------
# Convenience helper methods
# ---------------------------------------------------------------------------

class TestHelpers:
    def test_is_source_file_true(self, svc):
        assert svc.is_source_file("src/utils.py") is True

    def test_is_source_file_false_binary(self, svc):
        assert svc.is_source_file("logo.png") is False

    def test_is_source_file_false_excluded(self, svc):
        assert svc.is_source_file("node_modules/pkg/index.js") is False

    def test_detect_language_python(self, svc):
        assert svc.detect_language("app/main.py") == "Python"

    def test_detect_language_none_for_binary(self, svc):
        assert svc.detect_language("logo.png") is None

    def test_filter_source_paths(self, svc):
        paths = [
            "src/main.py",
            "assets/logo.png",
            "node_modules/pkg/index.js",
            "lib/utils.go",
            "package-lock.json",
        ]
        result = svc.filter_source_paths(paths)
        assert result == ["src/main.py", "lib/utils.go"]

    def test_select_priority_source_files_prioritizes_core_over_docs_and_tests(self, svc):
        paths = [
            "docs/en/docs/js/custom.js",
            "docs/en/docs/tutorial/first_steps.py",
            "tests/test_main.py",
            "scripts/lint.py",
            "setup_helper.py",
            "fastapi/applications.py",
            "fastapi/routing.py",
            "assets/logo.png",
        ]
        result = svc.select_priority_source_files(paths, repo_name="fastapi", limit=5)
        assert result[:2] == ["fastapi/applications.py", "fastapi/routing.py"]
        assert result[2] == "setup_helper.py"
        assert "docs/en/docs/js/custom.js" in result[3:] or "tests/test_main.py" in result[3:]
        assert "assets/logo.png" not in result

    def test_select_priority_source_files_respects_limit(self, svc):
        paths = [
            "docs/en/docs/js/custom.js",
            "tests/test_main.py",
            "fastapi/applications.py",
            "fastapi/routing.py",
        ]
        result = svc.select_priority_source_files(paths, repo_name="fastapi", limit=2)
        assert result == ["fastapi/applications.py", "fastapi/routing.py"]

    def test_select_priority_source_files_normalizes_owner_repo_name(self, svc):
        paths = [
            "docs/en/docs/js/custom.js",
            "tests/test_tutorial/test_first_steps.py",
            "fastapi/applications.py",
            "fastapi/routing.py",
            "fastapi/params.py",
        ]
        result = svc.select_priority_source_files(paths, repo_name="fastapi/fastapi", limit=3)
        assert result == [
            "fastapi/applications.py",
            "fastapi/routing.py",
            "fastapi/params.py",
        ]
        assert all(p.startswith("fastapi/") and p.endswith(".py") for p in result)
        assert not any(p.startswith("docs/") for p in result)
