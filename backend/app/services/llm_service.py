"""
llm_service.py
==============
Service for Repository Q&A (RAG) using the Google Gemini REST API via httpx.
Follows zero-package-bloat constraint (pure httpx).
"""
from __future__ import annotations

import asyncio
import logging
from typing import Any, Dict, List, Optional, Tuple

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
        if not self.api_key or not self.api_key.strip():
            raise LLMNotConfiguredError(
                "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env to enable Repository Q&A."
            )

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
            "generationConfig": {
                "temperature": 0.2,
                "topP": 0.95,
                "maxOutputTokens": 2048,
            },
        }

        endpoint_url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"

        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self.api_key.strip(),
        }

        max_retries = 2
        backoff_delays = [1.0, 2.0]

        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                for attempt in range(max_retries + 1):
                    response = await client.post(
                        endpoint_url,
                        json=request_body,
                        headers=headers,
                    )

                    if response.status_code == 200:
                        data = response.json()
                        break

                    # Check for transient retryable status codes (503 Service Unavailable, 429 Too Many Requests)
                    if response.status_code in (503, 429) and attempt < max_retries:
                        delay = backoff_delays[attempt]
                        logger.warning(
                            "Gemini API returned retryable status %d on attempt %d/%d. Retrying in %.1fs...",
                            response.status_code,
                            attempt + 1,
                            max_retries + 1,
                            delay,
                        )
                        await asyncio.sleep(delay)
                        continue

                    err_text = response.text
                    logger.error(
                        "Gemini API call failed with status %d: %s",
                        response.status_code,
                        err_text,
                    )
                    raise LLMProviderError(
                        f"Gemini API returned status {response.status_code}: {err_text[:300]}"
                    )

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

            return answer_text, self.model

        except (KeyError, IndexError, TypeError) as exc:
            logger.error("Malformed Gemini API response format: %s", data)
            raise LLMProviderError(f"Could not parse Gemini API response: {str(exc)}") from exc
