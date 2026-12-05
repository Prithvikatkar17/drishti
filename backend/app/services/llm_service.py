"""
llm_service.py
==============
Service for Repository Q&A (RAG) using the Google Gemini REST API via httpx.
Follows zero-package-bloat constraint (pure httpx).
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

import httpx

from app.config import settings

logger = logging.getLogger(__name__)


class LLMNotConfiguredError(Exception):
    """Raised when GEMINI_API_KEY is missing or empty."""
    pass


class LLMProviderError(Exception):
    """Raised on upstream HTTP errors, timeouts, or invalid Gemini responses."""
    pass


class LLMService:
    """
    Orchestrates prompt construction and Gemini REST API execution for code-grounded Q&A.
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
        timeout_seconds: Optional[float] = None,
        max_context_chars: Optional[int] = None,
    ) -> None:
        self.api_key = api_key or settings.gemini_api_key
        self.model = model or settings.gemini_model
        self.timeout_seconds = timeout_seconds or settings.llm_timeout_seconds
        self.max_context_chars = max_context_chars or settings.rag_max_context_chars

    @staticmethod
    def build_context(chunks: List[Dict[str, Any]], max_chars: int = 24000) -> str:
        """
        Formats retrieved code chunks into a structured context string,
        truncating cleanly if max_chars is exceeded.
        """
        if not chunks:
            return ""

        context_blocks: List[str] = []
        current_len = 0

        for idx, chunk in enumerate(chunks):
            file_path = chunk.get("file_path", "unknown")
            start_line = chunk.get("start_line", 1)
            end_line = chunk.get("end_line", 1)
            symbol_name = chunk.get("symbol_name") or chunk.get("name") or "snippet"
            chunk_type = chunk.get("chunk_type", "code")
            source_code = chunk.get("source_code", "").strip()

            if not source_code:
                continue

            block = (
                f"--- [Snippet #{idx + 1}] File: {file_path} (Lines {start_line}-{end_line}) "
                f"| Symbol: {symbol_name} ({chunk_type}) ---\n"
                f"{source_code}\n"
            )

            if current_len + len(block) > max_chars and context_blocks:
                logger.info(
                    "Context char limit (%d) reached. Including %d of %d chunks.",
                    max_chars,
                    len(context_blocks),
                    len(chunks),
                )
                break

            context_blocks.append(block)
            current_len += len(block)

        return "\n".join(context_blocks)

    async def _call_gemini(
        self,
        system_instruction: str,
        user_prompt: str,
        not_configured_message: str = (
            "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env to enable AI features."
        ),
        response_mime_type: Optional[str] = None,
    ) -> Tuple[str, str]:
        """
        Shared Gemini generateContent helper with x-goog-api-key header auth
        and transient 503/429 exponential backoff retry logic.
        """
        if not self.api_key or not self.api_key.strip():
            raise LLMNotConfiguredError(not_configured_message)

        gen_config: Dict[str, Any] = {
            "temperature": 0.2,
            "topP": 0.95,
            "maxOutputTokens": 2048,
        }
        if response_mime_type:
            gen_config["responseMimeType"] = response_mime_type

        request_body = {
            "systemInstruction": {
                "parts": [{"text": system_instruction}]
            },
            "contents": [
                {
                    "role": "user",
                    "parts": [{"text": user_prompt}]
                }
            ],
            "generationConfig": gen_config,
        }

        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self.api_key.strip(),
        }

        max_retries = 2
        backoff_delays = [1.0, 2.0]
        retryable_statuses = (429, 503, 504)

        fallback_raw = getattr(settings, "GEMINI_FALLBACK_MODEL", None)
        fallback_model = fallback_raw.strip() if isinstance(fallback_raw, str) and fallback_raw.strip() else None

        models_to_try: List[str] = [self.model]
        if fallback_model and fallback_model != self.model:
            models_to_try.append(fallback_model)

        used_model = self.model
        data: Dict[str, Any] = {}

        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                for model_idx, current_model in enumerate(models_to_try):
                    has_fallback = model_idx < len(models_to_try) - 1
                    current_url = (
                        f"https://generativelanguage.googleapis.com/v1beta/models/{current_model}:generateContent"
                    )
                    attempts_for_model = (max_retries + 1) if model_idx == 0 else 1
                    model_succeeded = False

                    for attempt in range(attempts_for_model):
                        response = await client.post(
                            current_url,
                            json=request_body,
                            headers=headers,
                        )

                        if response.status_code == 200:
                            data = response.json()
                            used_model = current_model
                            model_succeeded = True
                            break

                        if response.status_code in retryable_statuses:
                            if attempt < attempts_for_model - 1:
                                delay = backoff_delays[attempt]
                                logger.warning(
                                    "Gemini API (%s) returned retryable status %d on attempt %d/%d. Retrying in %.1fs...",
                                    current_model,
                                    response.status_code,
                                    attempt + 1,
                                    attempts_for_model,
                                    delay,
                                )
                                await asyncio.sleep(delay)
                                continue

                            if has_fallback:
                                logger.warning(
                                    "Primary model '%s' failed with status %d after %d attempts; falling back to '%s'.",
                                    current_model,
                                    response.status_code,
                                    attempts_for_model,
                                    models_to_try[model_idx + 1],
                                )
                                break

                        err_text = response.text
                        logger.error(
                            "Gemini API call (%s) failed with status %d: %s",
                            current_model,
                            response.status_code,
                            err_text,
                        )
                        raise LLMProviderError(
                            f"Gemini API returned status {response.status_code}: {err_text[:300]}"
                        )

                    if model_succeeded:
                        break

        except httpx.TimeoutException as exc:
            logger.error("Gemini API request timed out after %s seconds: %s", self.timeout_seconds, exc)
            raise LLMProviderError(f"Gemini API request timed out after {self.timeout_seconds}s.") from exc
        except httpx.RequestError as exc:
            logger.error("Gemini API network request error: %s", exc)
            raise LLMProviderError(f"Network error communicating with Gemini API: {str(exc)}") from exc
        except LLMProviderError:
            raise
        except Exception as exc:
            logger.error("Unexpected error during Gemini response processing: %s", exc)
            raise LLMProviderError(f"Unexpected error calling LLM provider: {str(exc)}") from exc

        # Parse answer text from response candidates
        try:
            candidates = data.get("candidates", [])
            if not candidates:
                raise LLMProviderError("Gemini response contained no candidates.")

            first_candidate = candidates[0]
            content = first_candidate.get("content", {})
            parts = content.get("parts", [])

            answer_parts = [p.get("text", "") for p in parts if "text" in p]
            answer_text = "".join(answer_parts).strip()

            if not answer_text:
                raise LLMProviderError("Gemini returned an empty text response.")

            return answer_text, used_model

        except (KeyError, IndexError, TypeError) as exc:
            logger.error("Malformed Gemini API response format: %s", data)
            raise LLMProviderError(f"Could not parse Gemini API response: {str(exc)}") from exc

    async def _stream_gemini(
        self,
        system_instruction: str,
        user_prompt: str,
        not_configured_message: str = (
            "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env to enable AI features."
        ),
    ) -> AsyncIterator[Tuple[str, str]]:
        """
        Stream text deltas from Gemini streamGenerateContent?alt=sse with
        x-goog-api-key header auth and automatic failover on initial 429/503/504.
        Yields (delta_text, used_model).
        """
        if not self.api_key or not self.api_key.strip():
            raise LLMNotConfiguredError(not_configured_message)

        request_body: Dict[str, Any] = {
            "systemInstruction": {"parts": [{"text": system_instruction}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": 0.2,
                "topP": 0.95,
                "maxOutputTokens": 2048,
            },
        }
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self.api_key.strip(),
        }

        retryable_statuses = (429, 503, 504)
        fallback_raw = getattr(settings, "GEMINI_FALLBACK_MODEL", None)
        fallback_model = (
            fallback_raw.strip()
            if isinstance(fallback_raw, str) and fallback_raw.strip()
            else None
        )
        models_to_try: List[str] = [self.model]
        if fallback_model and fallback_model != self.model:
            models_to_try.append(fallback_model)

        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                for model_idx, current_model in enumerate(models_to_try):
                    has_fallback = model_idx < len(models_to_try) - 1
                    stream_url = (
                        f"https://generativelanguage.googleapis.com/v1beta/models/"
                        f"{current_model}:streamGenerateContent?alt=sse"
                    )

                    async with client.stream(
                        "POST",
                        stream_url,
                        json=request_body,
                        headers=headers,
                    ) as response:
                        if response.status_code in retryable_statuses and has_fallback:
                            logger.warning(
                                "Gemini stream (%s) returned status %d; falling back to '%s'.",
                                current_model,
                                response.status_code,
                                models_to_try[model_idx + 1],
                            )
                            continue

                        if response.status_code != 200:
                            err_bytes = await response.aread()
                            err_text = err_bytes.decode("utf-8", errors="replace")
                            logger.error(
                                "Gemini stream (%s) failed with status %d: %s",
                                current_model,
                                response.status_code,
                                err_text[:300],
                            )
                            raise LLMProviderError(
                                f"Gemini API returned status {response.status_code}: {err_text[:300]}"
                            )

                        async for raw_line in response.aiter_lines():
                            line = raw_line.strip()
                            if not line or not line.startswith("data:"):
                                continue
                            payload_str = line[5:].strip()
                            if not payload_str or payload_str == "[DONE]":
                                continue
                            try:
                                chunk_data = json.loads(payload_str)
                            except json.JSONDecodeError:
                                continue

                            candidates = chunk_data.get("candidates") or []
                            if not candidates:
                                continue
                            parts = (candidates[0].get("content") or {}).get("parts") or []
                            delta = "".join(p.get("text", "") for p in parts if "text" in p)
                            if delta:
                                yield delta, current_model
                        return
        except httpx.TimeoutException as exc:
            logger.error("Gemini stream timed out after %s seconds: %s", self.timeout_seconds, exc)
            raise LLMProviderError(f"Gemini API request timed out after {self.timeout_seconds}s.") from exc
        except httpx.RequestError as exc:
            logger.error("Gemini stream network error: %s", exc)
            raise LLMProviderError(f"Network error communicating with Gemini API: {str(exc)}") from exc
        except LLMProviderError:
            raise
        except Exception as exc:
            logger.error("Unexpected error during Gemini stream: %s", exc)
            raise LLMProviderError(f"Unexpected error calling LLM provider: {str(exc)}") from exc

    def _build_answer_prompts(
        self,
        repo_identifier: str,
        question: str,
        chunks: List[Dict[str, Any]],
    ) -> Tuple[str, str]:
        context_text = self.build_context(chunks, self.max_context_chars)
        system_instruction = (
            "You are DRISHTI Code Assistant, an expert AI software engineer analyzing GitHub repositories.\n"
            "Your task is to answer the user's question accurately and exclusively using the provided code snippets from the repository.\n\n"
            "Strict Guidelines:\n"
            "1. Answer ONLY using the provided code snippets. Do NOT fabricate or assume code not present in the snippets.\n"
            "2. Always cite code sources inline using the format: [file_path:start_line-end_line] (e.g. [src/auth.py:12-45]).\n"
            "3. If the provided code snippets do not contain enough information to answer the question, state that clearly and specify what details are missing.\n"
            "4. Be concise, technically precise, and format all code tokens or blocks in Markdown."
        )
        user_prompt = (
            f"Repository: {repo_identifier}\n\n"
            f"Retrieved Code Context:\n"
            f"{context_text}\n\n"
            f"User Question: {question.strip()}\n\n"
            f"Please answer the question based strictly on the retrieved code context above, citing locations with [file_path:start-end]."
        )
        return system_instruction, user_prompt

    async def generate_answer(
        self,
        repo_identifier: str,
        question: str,
        chunks: List[Dict[str, Any]],
    ) -> Tuple[str, str]:
        """
        Calls Gemini generateContent endpoint via httpx using provided code context.
        Returns (answer_text, model_name).
        """
        system_instruction, user_prompt = self._build_answer_prompts(
            repo_identifier, question, chunks
        )
        return await self._call_gemini(
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            not_configured_message=(
                "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env to enable Repository Q&A."
            ),
        )

    async def stream_repository_answer(
        self,
        repo_identifier: str,
        question: str,
        chunks: List[Dict[str, Any]],
    ) -> AsyncIterator[Tuple[str, str]]:
        """Stream grounded repository Q&A tokens from Gemini."""
        system_instruction, user_prompt = self._build_answer_prompts(
            repo_identifier, question, chunks
        )
        async for delta, model_used in self._stream_gemini(
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            not_configured_message=(
                "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env to enable Repository Q&A."
            ),
        ):
            yield delta, model_used

    def _build_explain_prompts(
        self,
        repo_identifier: str,
        file_path: str,
        language: str,
        source_code: str,
        symbol_name: Optional[str] = None,
        symbol_kind: Optional[str] = None,
        start_line: Optional[int] = None,
        end_line: Optional[int] = None,
        imports: Optional[List[str]] = None,
        detail_level: str = "detailed",
    ) -> Tuple[str, str]:
        max_chars = self.max_context_chars
        code_body = source_code or ""
        if len(code_body) > max_chars:
            code_body = code_body[:max_chars].rstrip() + "\n... [truncated to fit context limit]"

        detail_guidance = {
            "brief": (
                "Keep the explanation concise and high-level (2-4 crisp bullet points or sentences per section). "
                "Focus on core intent and primary interactions."
            ),
            "detailed": (
                "Provide a thorough technical walkthrough covering control flow, inputs/outputs, "
                "state changes, and module interactions."
            ),
            "beginner": (
                "Explain in clear, accessible language suitable for someone new to this codebase or language. "
                "Clarify key patterns and constructs without assuming prior context."
            ),
        }
        tone_instruction = detail_guidance.get(detail_level, detail_guidance["detailed"])

        system_instruction = (
            "You are DRISHTI Code Explainer, an expert software engineer explaining source code from a GitHub repository.\n"
            f"{tone_instruction}\n\n"
            "Strict Grounding Rules:\n"
            "1. Base your explanation strictly on the provided source code and import list. Never invent unseen functions, classes, or files.\n"
            "2. Cite line numbers where helpful (e.g., L12-L20) based on the provided line range.\n"
            "3. Organize your response using these exact Markdown sections:\n"
            "   - ## Purpose\n"
            "   - ## How It Works\n"
            "   - ## Key Dependencies/Interactions\n"
            "   - ## Notable Edge Cases\n"
        )

        target_desc = f"File: {file_path} ({language})"
        if symbol_name:
            kind_label = f" ({symbol_kind})" if symbol_kind else ""
            target_desc = f"Symbol: {symbol_name}{kind_label} in {file_path} ({language})"
        if start_line is not None and end_line is not None:
            target_desc += f" [Lines {start_line}-{end_line}]"

        imports_section = ""
        if imports:
            imports_preview = "\n".join(f"- {imp}" for imp in imports[:30])
            imports_section = f"\nFile Imports:\n{imports_preview}\n"

        user_prompt = (
            f"Repository: {repo_identifier}\n"
            f"Target: {target_desc}\n"
            f"Detail Level: {detail_level}\n"
            f"{imports_section}\n"
            f"Source Code:\n"
            f"```{language.lower() if language else ''}\n"
            f"{code_body}\n"
            f"```\n\n"
            "Explain this code using the required sections: Purpose, How It Works, Key Dependencies/Interactions, and Notable Edge Cases."
        )
        return system_instruction, user_prompt

    async def explain_code(
        self,
        repo_identifier: str,
        file_path: str,
        language: str,
        source_code: str,
        symbol_name: Optional[str] = None,
        symbol_kind: Optional[str] = None,
        start_line: Optional[int] = None,
        end_line: Optional[int] = None,
        imports: Optional[List[str]] = None,
        detail_level: str = "detailed",
    ) -> Tuple[str, str]:
        """
        Generates a structured, grounded AI explanation for a file or specific symbol.
        Returns (explanation_text, model_name).
        """
        system_instruction, user_prompt = self._build_explain_prompts(
            repo_identifier=repo_identifier,
            file_path=file_path,
            language=language,
            source_code=source_code,
            symbol_name=symbol_name,
            symbol_kind=symbol_kind,
            start_line=start_line,
            end_line=end_line,
            imports=imports,
            detail_level=detail_level,
        )
        return await self._call_gemini(
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            not_configured_message=(
                "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env to enable AI Code Explanations."
            ),
        )

    async def stream_code_explanation(
        self,
        repo_identifier: str,
        file_path: str,
        language: str,
        source_code: str,
        symbol_name: Optional[str] = None,
        symbol_kind: Optional[str] = None,
        start_line: Optional[int] = None,
        end_line: Optional[int] = None,
        imports: Optional[List[str]] = None,
        detail_level: str = "detailed",
    ) -> AsyncIterator[Tuple[str, str]]:
        """Stream structured AI code explanation tokens from Gemini."""
        system_instruction, user_prompt = self._build_explain_prompts(
            repo_identifier=repo_identifier,
            file_path=file_path,
            language=language,
            source_code=source_code,
            symbol_name=symbol_name,
            symbol_kind=symbol_kind,
            start_line=start_line,
            end_line=end_line,
            imports=imports,
            detail_level=detail_level,
        )
        async for delta, model_used in self._stream_gemini(
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            not_configured_message=(
                "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env to enable AI Code Explanations."
            ),
        ):
            yield delta, model_used

    async def generate_architecture(
        self,
        repo_identifier: str,
        branch: str,
        description: Optional[str] = None,
        language: Optional[str] = None,
        tree_summary: Optional[List[str]] = None,
        readme_text: Optional[str] = None,
        manifests: Optional[Dict[str, str]] = None,
        top_symbols: Optional[List[str]] = None,
        dependency_edges: Optional[List[str]] = None,
    ) -> Tuple[Dict[str, Any], str]:
        """
        Synthesize a structured system architecture overview and Mermaid flowchart
        for a repository using Gemini REST API.
        """
        system_instruction = (
            "You are DRISHTI System Architect, an expert principal software engineer analyzing a GitHub repository.\n"
            "Return ONLY a valid JSON object matching this exact schema (no markdown wrappers outside JSON):\n"
            "{\n"
            '  "architecture_pattern": "string (e.g. Layered Modular Monolith, Microkernel CLI, Client-Server Web App)",\n'
            '  "summary": "string (2-4 concise sentences describing the system architecture)",\n'
            '  "layers": [\n'
            "    {\n"
            '      "name": "string",\n'
            '      "responsibility": "string",\n'
            '      "technologies": ["string"],\n'
            '      "key_files": ["exact/repo/path"]\n'
            "    }\n"
            "  ],\n"
            '  "data_flow": ["1. Step one...", "2. Step two..."],\n'
            '  "mermaid_diagram": "flowchart TD\\n    A[\\"Node Label\\"] --> B[\\"Next Node\\"]"\n'
            "}\n\n"
            "Strict Grounding & Mermaid Rules:\n"
            "1. Only reference file paths, technologies, and modules supported by the provided tree, manifests, README, symbols, or dependencies.\n"
            "2. For mermaid_diagram: use `flowchart TD` or `flowchart LR` ONLY. Wrap EVERY node label in double quotes (e.g. `UI[\"Next.js Frontend\"]`). Never include markdown code fences (```) inside `mermaid_diagram`.\n"
            "3. Keep node IDs simple alphanumeric (e.g. UI, API, DB, AST) and avoid HTML tags.\n"
        )

        sections: List[str] = [
            f"Repository: {repo_identifier} (branch: {branch})",
            f"Primary Language: {language or 'Unknown'}",
        ]
        if description:
            sections.append(f"Description: {description}")
        if tree_summary:
            sections.append("Directory & File Sample:\n" + "\n".join(f"- {p}" for p in tree_summary[:80]))
        if readme_text and readme_text.strip():
            truncated_readme = readme_text.strip()[:4000]
            sections.append(f"README.md (truncated):\n{truncated_readme}")
        if manifests:
            manifest_blocks = [
                f"--- {name} ---\n{content[:1200]}"
                for name, content in manifests.items()
                if content and content.strip()
            ]
            if manifest_blocks:
                sections.append("Manifest Snippets:\n" + "\n\n".join(manifest_blocks))
        if top_symbols:
            sections.append("Top AST Symbols:\n" + "\n".join(f"- {s}" for s in top_symbols[:40]))
        if dependency_edges:
            sections.append("Internal Dependency Edges:\n" + "\n".join(f"- {e}" for e in dependency_edges[:40]))

        user_prompt = "\n\n".join(sections)

        raw_text, model_used = await self._call_gemini(
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            not_configured_message=(
                "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env to enable AI Architecture Generation."
            ),
            response_mime_type="application/json",
        )

        cleaned = raw_text.strip()
        if cleaned.startswith("```"):
            cleaned = re.sub(r"^```(?:json)?\s*\n?", "", cleaned)
            cleaned = re.sub(r"\n?```\s*$", "", cleaned).strip()

        try:
            parsed = json.loads(cleaned)
        except json.JSONDecodeError as exc:
            logger.error("Gemini returned invalid JSON for architecture: %s", cleaned[:300])
            raise LLMProviderError(f"Gemini returned invalid JSON for architecture: {exc}") from exc

        if not isinstance(parsed, dict):
            raise LLMProviderError("Gemini architecture response was not a JSON object.")

        mermaid_raw = str(parsed.get("mermaid_diagram", "")).strip()
        if mermaid_raw.startswith("```"):
            mermaid_raw = re.sub(r"^```(?:mermaid)?\s*\n?", "", mermaid_raw)
            mermaid_raw = re.sub(r"\n?```\s*$", "", mermaid_raw).strip()

        layers_out: List[Dict[str, Any]] = []
        for layer in parsed.get("layers", []) or []:
            if isinstance(layer, dict):
                layers_out.append({
                    "name": str(layer.get("name", "Layer")),
                    "responsibility": str(layer.get("responsibility", "")),
                    "technologies": [str(t) for t in (layer.get("technologies") or [])],
                    "key_files": [str(f) for f in (layer.get("key_files") or [])],
                })

        result = {
            "architecture_pattern": str(parsed.get("architecture_pattern", "Modular Architecture")),
            "summary": str(parsed.get("summary", "")),
            "layers": layers_out,
            "data_flow": [str(step) for step in (parsed.get("data_flow") or [])],
            "mermaid_diagram": mermaid_raw or 'flowchart TD\n    Repo["Repository"] --> Core["Core Modules"]',
        }
        return result, model_used

    async def generate_sequence_diagram(
        self,
        repo_identifier: str,
        branch: str,
        description: Optional[str] = None,
        language: Optional[str] = None,
        readme_text: Optional[str] = None,
        top_symbols: Optional[List[str]] = None,
        dependency_edges: Optional[List[str]] = None,
    ) -> Tuple[Dict[str, Any], str]:
        """
        Synthesize a Mermaid sequenceDiagram showing core request/execution flow
        across real entrypoints, classes, and modules using Gemini REST API.
        """
        system_instruction = (
            "You are DRISHTI System Architect, an expert principal software engineer tracing execution flow in a GitHub repository.\n"
            "Return ONLY a valid JSON object matching this exact schema (no markdown wrappers outside JSON):\n"
            "{\n"
            '  "architecture_pattern": "Request & Execution Sequence",\n'
            '  "summary": "string (2-3 concise sentences summarizing the primary runtime execution flow)",\n'
            '  "layers": [\n'
            "    {\n"
            '      "name": "string (participant/component name)",\n'
            '      "responsibility": "string",\n'
            '      "technologies": ["string"],\n'
            '      "key_files": ["exact/repo/path"]\n'
            "    }\n"
            "  ],\n"
            '  "data_flow": ["1. Step one...", "2. Step two..."],\n'
            '  "mermaid_diagram": "sequenceDiagram\\n    participant Client\\n    Client->>Router: request()"\n'
            "}\n\n"
            "Strict Grounding & Mermaid Rules:\n"
            "1. Base participants and calls strictly on the provided symbols, dependency edges, and README. Never invent unseen classes or files.\n"
            "2. For mermaid_diagram: start with `sequenceDiagram` on line 1. Use clean alphanumeric participant IDs (with optional `as \"Label\"`), `->>` / `-->>` arrows, and NO markdown code fences (```).\n"
        )

        sections: List[str] = [
            f"Repository: {repo_identifier} (branch: {branch})",
            f"Primary Language: {language or 'Unknown'}",
        ]
        if description:
            sections.append(f"Description: {description}")
        if readme_text and readme_text.strip():
            sections.append(f"README.md (truncated):\n{readme_text.strip()[:3000]}")
        if top_symbols:
            sections.append("Top AST Symbols:\n" + "\n".join(f"- {s}" for s in top_symbols[:40]))
        if dependency_edges:
            sections.append("Internal Dependency Edges:\n" + "\n".join(f"- {e}" for e in dependency_edges[:40]))

        user_prompt = "\n\n".join(sections)

        raw_text, model_used = await self._call_gemini(
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            not_configured_message=(
                "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env to enable AI Sequence Diagrams."
            ),
            response_mime_type="application/json",
        )

        cleaned = raw_text.strip()
        if cleaned.startswith("```"):
            cleaned = re.sub(r"^```(?:json)?\s*\n?", "", cleaned)
            cleaned = re.sub(r"\n?```\s*$", "", cleaned).strip()

        try:
            parsed = json.loads(cleaned)
        except json.JSONDecodeError as exc:
            logger.error("Gemini returned invalid JSON for sequence diagram: %s", cleaned[:300])
            raise LLMProviderError(f"Gemini returned invalid JSON for sequence diagram: {exc}") from exc

        if not isinstance(parsed, dict):
            raise LLMProviderError("Gemini sequence diagram response was not a JSON object.")

        mermaid_raw = str(parsed.get("mermaid_diagram", "")).strip()
        if mermaid_raw.startswith("```"):
            mermaid_raw = re.sub(r"^```(?:mermaid)?\s*\n?", "", mermaid_raw)
            mermaid_raw = re.sub(r"\n?```\s*$", "", mermaid_raw).strip()

        layers_out: List[Dict[str, Any]] = []
        for layer in parsed.get("layers", []) or []:
            if isinstance(layer, dict):
                layers_out.append({
                    "name": str(layer.get("name", "Component")),
                    "responsibility": str(layer.get("responsibility", "")),
                    "technologies": [str(t) for t in (layer.get("technologies") or [])],
                    "key_files": [str(f) for f in (layer.get("key_files") or [])],
                })

        result = {
            "architecture_pattern": str(parsed.get("architecture_pattern", "Request & Execution Sequence")),
            "summary": str(parsed.get("summary", "")),
            "layers": layers_out,
            "data_flow": [str(step) for step in (parsed.get("data_flow") or [])],
            "mermaid_diagram": mermaid_raw or "sequenceDiagram\n    participant Client\n    participant Core\n    Client->>Core: execute()",
        }
        return result, model_used
