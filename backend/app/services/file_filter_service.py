"""
file_filter_service.py
======================
Classifies repository files: identifies supported source-code languages,
configuration files, and files that must be excluded (binary, minified,
generated, oversized, or in excluded directories).

No code is ever executed. All classification is purely based on file path
and extension metadata.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Optional, Set

# ---------------------------------------------------------------------------
# Supported source-code extensions by language
# ---------------------------------------------------------------------------
LANGUAGE_EXTENSION_MAP: dict[str, str] = {
    # Python
    ".py": "Python",
    ".pyw": "Python",
    ".pyi": "Python",
    # JavaScript
    ".js": "JavaScript",
    ".mjs": "JavaScript",
    ".cjs": "JavaScript",
    ".jsx": "JavaScript",
    # TypeScript
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
    ".mts": "TypeScript",
    ".cts": "TypeScript",
    # Java
    ".java": "Java",
    # C
    ".c": "C",
    ".h": "C",
    # C++
    ".cpp": "C++",
    ".cc": "C++",
    ".cxx": "C++",
    ".hpp": "C++",
    ".hxx": "C++",
    ".hh": "C++",
    # Go
    ".go": "Go",
    # Rust
    ".rs": "Rust",
    # Ruby
    ".rb": "Ruby",
    # PHP
    ".php": "PHP",
    # Swift
    ".swift": "Swift",
    # Kotlin
    ".kt": "Kotlin",
    ".kts": "Kotlin",
    # C#
    ".cs": "C#",
    # Scala
    ".scala": "Scala",
    # Shell / Bash
    ".sh": "Shell",
    ".bash": "Shell",
    ".zsh": "Shell",
    ".fish": "Shell",
    # SQL
    ".sql": "SQL",
    # R
    ".r": "R",
    # Dart
    ".dart": "Dart",
    # Elixir
    ".ex": "Elixir",
    ".exs": "Elixir",
    # Haskell
    ".hs": "Haskell",
    ".lhs": "Haskell",
    # Lua
    ".lua": "Lua",
    # Perl
    ".pl": "Perl",
    ".pm": "Perl",
}

# ---------------------------------------------------------------------------
# Configuration / markup file extensions (tracked separately from source)
# ---------------------------------------------------------------------------
CONFIG_EXTENSIONS: Set[str] = {
    ".json", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".conf",
    ".env", ".xml", ".properties", ".gradle", ".lock",
    ".md", ".rst", ".txt", ".csv", ".dockerfile",
    ".editorconfig", ".eslintrc", ".prettierrc", ".babelrc",
    ".gitignore", ".gitattributes", ".npmrc", ".nvmrc",
    ".makefile", ".cmake", ".tf", ".tfvars",
}

CONFIG_BASENAMES: Set[str] = {
    "dockerfile", "makefile", "cmakelists.txt", "justfile",
    "vagrantfile", "gemfile", "rakefile", "procfile",
    "cargo.toml", "cargo.lock", "pyproject.toml", "setup.py",
    "setup.cfg", "poetry.lock", "pipfile", "pipfile.lock",
    "package.json", "package-lock.json", "yarn.lock", "pnpm-lock.yaml",
    "tsconfig.json", "jsconfig.json", "webpack.config.js",
    "vite.config.ts", "vite.config.js", "rollup.config.js",
    "babel.config.js", ".babelrc", ".eslintrc.js", ".prettierrc",
    "next.config.js", "next.config.ts",
    "requirements.txt", "requirements-dev.txt",
}

# ---------------------------------------------------------------------------
# Extensions / patterns that indicate binary or non-text files
# ---------------------------------------------------------------------------
BINARY_EXTENSIONS: Set[str] = {
    # Images
    ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".ico", ".svg",
    ".webp", ".avif", ".tiff", ".tif", ".psd", ".xcf",
    # Video / Audio
    ".mp4", ".webm", ".avi", ".mov", ".mkv", ".flv",
    ".mp3", ".wav", ".ogg", ".flac", ".aac", ".m4a",
    # Archives
    ".zip", ".tar", ".gz", ".bz2", ".xz", ".7z", ".rar",
    ".jar", ".war", ".ear", ".aar",
    # Compiled / binary
    ".pyc", ".pyo", ".class", ".o", ".obj", ".so", ".dll",
    ".exe", ".bin", ".elf", ".wasm",
    ".a", ".lib", ".dylib",
    # Data / model files
    ".pkl", ".pickle", ".npy", ".npz", ".h5", ".hdf5",
    ".pb", ".onnx", ".pt", ".pth", ".safetensors",
    ".sqlite", ".db", ".db3",
    # Fonts
    ".ttf", ".otf", ".woff", ".woff2", ".eot",
    # Office / documents
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
    # Lock / generated
    ".lock",
}

# ---------------------------------------------------------------------------
# Minified / generated file name patterns
# ---------------------------------------------------------------------------
MINIFIED_SUFFIXES = (".min.js", ".min.css", ".bundle.js", ".chunk.js")

GENERATED_BASENAMES: Set[str] = {
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "poetry.lock",
    "cargo.lock",
    "gemfile.lock",
}

# ---------------------------------------------------------------------------
# Directories that must be excluded from all analysis
# ---------------------------------------------------------------------------
EXCLUDED_DIRECTORY_NAMES: Set[str] = {
    "node_modules", ".git", "dist", "build", ".next", ".turbo",
    "__pycache__", ".venv", "venv", ".idea", ".vscode",
    "coverage", ".gradle", "vendor", "target", ".pytest_cache",
    "out", ".mypy_cache", ".ruff_cache", ".cache",
    "site-packages", "egg-info",
}

PRIORITY_TOP_DIRS: Set[str] = {
    "src", "app", "lib", "pkg", "crates", "internal", "core", "server",
}

PRIORITY_ROOT_ENTRYPOINTS: Set[str] = {
    "main.py", "index.ts", "app.py", "lib.rs", "mod.rs",
}

LOW_PRIORITY_DIR_SEGMENTS: Set[str] = {
    "docs", "doc", "examples", "example", "tutorials", "tutorial",
    "tests", "test", "__tests__", "benchmarks", "bench", "scripts",
}


@dataclass
class FileClassification:
    """Result of classifying a single file path."""
    path: str
    is_source: bool = False
    is_config: bool = False
    is_binary: bool = False
    is_minified: bool = False
    is_generated: bool = False
    is_excluded_dir: bool = False
    language: Optional[str] = None
    extension: str = ""
    rejection_reason: Optional[str] = None

    @property
    def is_extractable(self) -> bool:
        """True if the file may be safely retrieved and displayed."""
        return (
            self.is_source
            and not self.is_binary
            and not self.is_minified
            and not self.is_generated
            and not self.is_excluded_dir
        )


class FileFilterService:
    """
    Pure-function file classification service.

    All methods are stateless. No network requests are made.
    No repository code is executed.
    """

    def classify(self, path: str) -> FileClassification:
        """
        Classify a repository file path.

        Parameters
        ----------
        path:
            Relative path within the repository, e.g. ``src/main.py``.

        Returns
        -------
        FileClassification
        """
        result = FileClassification(path=path)

        # 1. Check if any path segment is an excluded directory
        segments = path.replace("\\", "/").split("/")
        for segment in segments[:-1]:  # directories only
            if segment.lower() in EXCLUDED_DIRECTORY_NAMES or segment in EXCLUDED_DIRECTORY_NAMES:
                result.is_excluded_dir = True
                result.rejection_reason = f"Path is inside excluded directory: '{segment}'"
                return result

        filename = segments[-1]
        _, raw_ext = os.path.splitext(filename)
        extension = raw_ext.lower()
        result.extension = extension

        fname_lower = filename.lower()

        # 2. Generated lock/manifest check — runs BEFORE binary so that
        #    named lock files (yarn.lock, poetry.lock) get the precise
        #    'generated' classification rather than the catch-all 'binary'.
        if fname_lower in GENERATED_BASENAMES:
            result.is_generated = True
            result.rejection_reason = "Auto-generated lock or manifest file"
            return result

        # 3. Binary check — by extension
        if extension in BINARY_EXTENSIONS:
            result.is_binary = True
            result.rejection_reason = f"Binary file type: '{extension}'"
            return result

        # 4. Minified check — suffix patterns
        if any(fname_lower.endswith(sfx) for sfx in MINIFIED_SUFFIXES):
            result.is_minified = True
            result.rejection_reason = "Minified or bundled file"
            return result

        # 5. Source code check
        if extension in LANGUAGE_EXTENSION_MAP:
            result.is_source = True
            result.language = LANGUAGE_EXTENSION_MAP[extension]
            return result

        # 6. Configuration / markup check
        if extension in CONFIG_EXTENSIONS or fname_lower in CONFIG_BASENAMES:
            result.is_config = True
            return result

        # 7. Everything else — not classified as source
        result.rejection_reason = f"Unsupported or unrecognised file type: '{extension or filename}'"
        return result

    def is_source_file(self, path: str) -> bool:
        """Convenience wrapper — returns True only for extractable source files."""
        return self.classify(path).is_extractable

    def detect_language(self, path: str) -> Optional[str]:
        """Return the detected programming language for a path, or None."""
        return self.classify(path).language

    def filter_source_paths(self, paths: list[str]) -> list[str]:
        """
        From a list of repository file paths, return only those that are
        supported source-code files eligible for extraction.
        """
        return [p for p in paths if self.is_source_file(p)]

    @staticmethod
    def path_priority_tier(path: str, repo_name: str = "") -> int:
        """
        Return priority tier for a repository path:
        - Tier 0: Core package/source dirs (<repo_short_name>/, src/, app/, etc.) and root entrypoints
        - Tier 1: Other non-doc, non-test files
        - Tier 2: Docs, examples, tutorials, tests, benchmarks, scripts
        """
        repo_short_name = repo_name.split("/")[-1].lower().strip()
        segments = [s.lower() for s in path.replace("\\", "/").split("/") if s]
        dirs = segments[:-1]
        filename = segments[-1] if segments else ""

        if any(seg in LOW_PRIORITY_DIR_SEGMENTS for seg in dirs):
            return 2

        if dirs and ((repo_short_name and dirs[0] == repo_short_name) or dirs[0] in PRIORITY_TOP_DIRS):
            return 0

        if not dirs and filename in PRIORITY_ROOT_ENTRYPOINTS:
            return 0

        return 1

    def select_priority_source_files(
        self,
        paths: list[str],
        repo_name: str,
        limit: int,
    ) -> list[str]:
        """
        Filter to extractable source files and sort by priority tier so core
        library/application code is selected before docs, examples, or tests.
        """
        candidates = [p for p in paths if self.is_source_file(p)]
        candidates.sort(key=lambda p: self.path_priority_tier(p, repo_name=repo_name))
        return candidates[:limit]
