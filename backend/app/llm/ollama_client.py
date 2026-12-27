"""Ollama client with single-model memory swapper and 8192-token context compression."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any, Callable, Awaitable
import httpx

from ..models import ModelConfig

THINK_PATTERN = re.compile(r"<think>(.*?)</think>", re.DOTALL)

MODEL_RAM_ESTIMATES_GB: dict[str, float] = {
    "huihui_ai/qwen2.5-coder-abliterate:14b": 9.0,
    "huihui_ai/deepseek-r1-abliterated:14b": 9.0,
    "huihui_ai/qwen2.5-vl-abliterated:7b": 6.8,
}


def estimate_tokens(text: str) -> int:
    """Fast heuristic (~4 chars per token) for context budget tracking."""
    return max(1, len(text) // 4)


def estimate_messages_tokens(messages: list[dict[str, Any]]) -> int:
    total = 0
    for msg in messages:
        content = msg.get("content", "")
        if isinstance(content, str):
            total += estimate_tokens(content)
        elif isinstance(content, list):
            for part in content:
                if isinstance(part, dict) and part.get("type") == "text":
                    total += estimate_tokens(part.get("text", ""))
                elif isinstance(part, dict) and part.get("type") == "image_url":
                    total += 512
        total += 8
    return total


def extract_think_blocks(content: str) -> tuple[list[str], str]:
    """Splits <think>...</think> reasoning blocks from visible assistant output."""
    thoughts = [m.strip() for m in THINK_PATTERN.findall(content) if m.strip()]
    cleaned = THINK_PATTERN.sub("", content).strip()
    return thoughts, cleaned


@dataclass
class LLMResponse:
    content: str
    thoughts: list[str] = field(default_factory=list)
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    tokens_used: int = 0
    model: str = ""
    ram_gb: float = 0.0


class OllamaModelManager:
    """
    Connects to local Ollama (http://localhost:11434/v1/chat/completions)
    with strict single-model memory management so unified RAM stays < 11.5 GB.
    """

    def __init__(self, config: ModelConfig) -> None:
        self.config = config
        self.active_model: str | None = None

    def update_config(self, config: ModelConfig) -> None:
        self.config = config

    def estimate_ram_gb(self, model_name: str) -> float:
        if model_name in MODEL_RAM_ESTIMATES_GB:
            return MODEL_RAM_ESTIMATES_GB[model_name]
        lower = model_name.lower()
        if "14b" in lower:
            return 9.0
        if "7b" in lower or "8b" in lower:
            return 6.8
        if "3b" in lower:
            return 3.0
        return 5.5

    async def get_running_models(self) -> list[dict[str, Any]]:
        """Query Ollama /api/ps to inspect currently loaded models and VRAM/RAM usage."""
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(f"{self.config.ollama_base_url}/api/ps")
                if resp.status_code == 200:
                    return resp.json().get("models", [])
        except Exception:
            pass
        return []

    async def unload_model(self, model_name: str) -> None:
        """Immediately evict a model from unified memory using keep_alive=0."""
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                await client.post(
                    f"{self.config.ollama_base_url}/api/generate",
                    json={"model": model_name, "keep_alive": 0, "prompt": ""},
                )
        except Exception:
            pass

    async def ensure_single_model(self, target_model: str) -> float:
        """
        Ensures only `target_model` is resident in unified memory.
        Unloads any other loaded models before swapping to stay under 11.5 GB.
        """
        running = await self.get_running_models()
        for entry in running:
            name = entry.get("name") or entry.get("model")
            if name and name != target_model:
                await self.unload_model(name)

        if self.active_model and self.active_model != target_model:
            await self.unload_model(self.active_model)

        self.active_model = target_model
        return self.estimate_ram_gb(target_model)

    def compress_messages(
        self,
        messages: list[dict[str, Any]],
        completed_summary: str = "",
        max_tokens: int | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        """
        Rolling context compression: preserves system prompt, injects a compact
        summary of completed sub-tasks, and trims oldest middle turns so total
        context never exceeds `num_ctx` (hard-capped at 8192).
        """
        limit = min(max_tokens or self.config.num_ctx, 8192)
        reserve_for_reply = 1536
        budget = max(1024, limit - reserve_for_reply)

        if estimate_messages_tokens(messages) <= budget:
            return messages, estimate_messages_tokens(messages)

        system_msgs = [m for m in messages if m.get("role") == "system"]
        non_system = [m for m in messages if m.get("role") != "system"]

        summary_msg = (
            [{"role": "system", "content": f"[Rolling Context Summary]\n{completed_summary}"}]
            if completed_summary
            else []
        )

        kept_tail: list[dict[str, Any]] = []
        base_tokens = estimate_messages_tokens(system_msgs + summary_msg)
        running_tokens = base_tokens

        for msg in reversed(non_system):
            msg_tokens = estimate_messages_tokens([msg])
            if running_tokens + msg_tokens > budget and kept_tail:
                break
            kept_tail.insert(0, msg)
            running_tokens += msg_tokens

        compressed = system_msgs + summary_msg + kept_tail
        return compressed, estimate_messages_tokens(compressed)

    async def chat_completion(
        self,
        messages: list[dict[str, Any]],
        model: str | None = None,
        tools: list[dict[str, Any]] | None = None,
        completed_summary: str = "",
        on_token: Callable[[str], Awaitable[None]] | None = None,
    ) -> LLMResponse:
        """Send chat completion request to active local (Ollama) or remote provider."""
        provider = (self.config.provider or "ollama").lower()
        target_model = model or self.config.primary_model
        compressed_msgs, prompt_tokens = self.compress_messages(
            messages, completed_summary=completed_summary
        )

        if provider != "ollama":
            return await self._remote_chat_completion(
                provider=provider,
                target_model=target_model,
                messages=compressed_msgs,
                prompt_tokens=prompt_tokens,
                tools=tools,
                on_token=on_token,
            )

        ram_gb = await self.ensure_single_model(target_model)

        payload: dict[str, Any] = {
            "model": target_model,
            "messages": compressed_msgs,
            "temperature": self.config.temperature,
            "keep_alive": self.config.keep_alive,
            "stream": False,
            "options": {
                "num_ctx": min(self.config.num_ctx, 8192),
            },
        }
        if tools:
            payload["tools"] = tools

        base_url = self.config.provider_urls.get("ollama") or self.config.ollama_base_url
        url = f"{base_url.rstrip('/')}/v1/chat/completions"

        if on_token is not None:
            payload["stream"] = True
            chunks: list[str] = []
            async with httpx.AsyncClient(timeout=180.0) as client:
                async with client.stream("POST", url, json=payload) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue
                        raw_data = line[5:].strip()
                        if raw_data == "[DONE]":
                            break
                        try:
                            evt = json.loads(raw_data)
                        except json.JSONDecodeError:
                            continue
                        delta = ((evt.get("choices") or [{}])[0].get("delta") or {}).get("content") or ""
                        if delta:
                            chunks.append(delta)
                            await on_token(delta)
            raw_content = "".join(chunks)
            thoughts, cleaned = extract_think_blocks(raw_content)
            tool_calls = self._try_parse_inline_tool_calls(cleaned) if cleaned else []
            return LLMResponse(
                content=cleaned,
                thoughts=thoughts,
                tool_calls=tool_calls,
                tokens_used=prompt_tokens + estimate_tokens(raw_content),
                model=target_model,
                ram_gb=ram_gb,
            )

        async with httpx.AsyncClient(timeout=180.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()

        choice = (data.get("choices") or [{}])[0]
        message = choice.get("message", {})
        raw_content = message.get("content") or ""
        thoughts, cleaned = extract_think_blocks(raw_content)

        tool_calls = message.get("tool_calls") or []
        if not tool_calls and cleaned:
            tool_calls = self._try_parse_inline_tool_calls(cleaned)

        usage = data.get("usage") or {}
        total_tokens = usage.get("total_tokens") or (
            prompt_tokens + estimate_tokens(raw_content)
        )

        if on_token and cleaned:
            await on_token(cleaned)

        return LLMResponse(
            content=cleaned,
            thoughts=thoughts,
            tool_calls=tool_calls,
            tokens_used=int(total_tokens),
            model=target_model,
            ram_gb=ram_gb,
        )

    async def _remote_chat_completion(
        self,
        provider: str,
        target_model: str,
        messages: list[dict[str, Any]],
        prompt_tokens: int,
        tools: list[dict[str, Any]] | None = None,
        on_token: Callable[[str], Awaitable[None]] | None = None,
    ) -> LLMResponse:
        base_url = (self.config.provider_urls.get(provider) or "").rstrip("/")
        api_key = self.config.api_keys.get(provider, "")

        async with httpx.AsyncClient(timeout=180.0) as client:
            if provider == "anthropic":
                sys_text = "\n\n".join(
                    str(m.get("content", "")) for m in messages if m.get("role") == "system"
                )
                chat_msgs = [
                    {"role": m["role"], "content": str(m.get("content", ""))}
                    for m in messages
                    if m.get("role") in ("user", "assistant")
                ]
                resp = await client.post(
                    f"{base_url}/messages",
                    headers={
                        "x-api-key": api_key,
                        "anthropic-version": "2023-06-01",
                        "content-type": "application/json",
                    },
                    json={
                        "model": target_model,
                        "max_tokens": 4096,
                        "system": sys_text,
                        "messages": chat_msgs,
                        "temperature": self.config.temperature,
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                raw_content = "".join(
                    blk.get("text", "")
                    for blk in data.get("content", [])
                    if blk.get("type") == "text"
                )
            elif provider == "gemini":
                contents = [
                    {
                        "role": "model" if m.get("role") == "assistant" else "user",
                        "parts": [{"text": str(m.get("content", ""))}],
                    }
                    for m in messages
                    if m.get("role") != "system"
                ]
                sys_parts = [
                    {"text": str(m.get("content", ""))}
                    for m in messages
                    if m.get("role") == "system"
                ]
                body: dict[str, Any] = {"contents": contents}
                if sys_parts:
                    body["systemInstruction"] = {"parts": sys_parts}
                resp = await client.post(
                    f"{base_url}/models/{target_model}:generateContent?key={api_key}",
                    json=body,
                )
                resp.raise_for_status()
                data = resp.json()
                cand = (data.get("candidates") or [{}])[0]
                raw_content = "".join(
                    p.get("text", "") for p in cand.get("content", {}).get("parts", [])
                )
            else:
                headers = {"Content-Type": "application/json"}
                if api_key:
                    headers["Authorization"] = f"Bearer {api_key}"
                payload: dict[str, Any] = {
                    "model": target_model,
                    "messages": messages,
                    "temperature": self.config.temperature,
                }
                if tools:
                    payload["tools"] = tools
                if on_token is not None:
                    payload["stream"] = True
                    chunks: list[str] = []
                    async with client.stream("POST", f"{base_url}/chat/completions", headers=headers, json=payload) as resp:
                        resp.raise_for_status()
                        async for line in resp.aiter_lines():
                            if not line or not line.startswith("data:"):
                                continue
                            raw_data = line[5:].strip()
                            if raw_data == "[DONE]":
                                break
                            try:
                                evt = json.loads(raw_data)
                            except json.JSONDecodeError:
                                continue
                            delta = ((evt.get("choices") or [{}])[0].get("delta") or {}).get("content") or ""
                            if delta:
                                chunks.append(delta)
                                await on_token(delta)
                    raw_content = "".join(chunks)
                else:
                    resp = await client.post(f"{base_url}/chat/completions", headers=headers, json=payload)
                    resp.raise_for_status()
                    data = resp.json()
                    raw_content = ((data.get("choices") or [{}])[0].get("message") or {}).get("content") or ""

        thoughts, cleaned = extract_think_blocks(raw_content)
        tool_calls = self._try_parse_inline_tool_calls(cleaned) if cleaned else []
        if on_token and cleaned:
            await on_token(cleaned)

        return LLMResponse(
            content=cleaned,
            thoughts=thoughts,
            tool_calls=tool_calls,
            tokens_used=prompt_tokens + estimate_tokens(raw_content),
            model=target_model,
            ram_gb=0.0,
        )

    @staticmethod
    def _try_parse_inline_tool_calls(text: str) -> list[dict[str, Any]]:
        """Fallback parser if a local model emits JSON tool call blocks in text."""
        calls: list[dict[str, Any]] = []
        candidates = re.findall(r"```json\s*(\{.*?\})\s*```", text, re.DOTALL)
        if not candidates:
            candidates = re.findall(r'(\{\s*"name"\s*:\s*"[^"]+"\s*,\s*"arguments"\s*:\s*\{.*?\}\s*\})', text, re.DOTALL)
        for raw in candidates:
            try:
                obj = json.loads(raw)
                if "name" in obj and "arguments" in obj:
                    calls.append(
                        {
                            "id": f"inline_{len(calls)+1}",
                            "type": "function",
                            "function": {
                                "name": obj["name"],
                                "arguments": (
                                    json.dumps(obj["arguments"])
                                    if isinstance(obj["arguments"], dict)
                                    else str(obj["arguments"])
                                ),
                            },
                        }
                    )
            except json.JSONDecodeError:
                continue
        return calls

    @staticmethod
    def strip_tool_json(text: str) -> str:
        """Removes raw tool-call JSON blocks from visible assistant prose."""
        text = re.sub(r"```json\s*\{\s*\"name\".*?\}\s*```", "", text, flags=re.DOTALL)
        text = re.sub(r'\{\s*"name"\s*:\s*"[^"]+"\s*,\s*"arguments"\s*:\s*\{.*?\}\s*\}', "", text, flags=re.DOTALL)
        return re.sub(r"\n{3,}", "\n\n", text).strip()
