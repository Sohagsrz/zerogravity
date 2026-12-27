"""MCP (Model Context Protocol) JSON-RPC bridge for local stdio and SSE servers."""

from __future__ import annotations

import asyncio
import json
from typing import Any
import httpx

from ..models import MCPServerConfig


class MCPBridge:
    """Connects to configured stdio or SSE MCP servers and invokes tools."""

    def __init__(self, servers: list[MCPServerConfig] | None = None) -> None:
        self.servers = servers or []
        self._req_id = 0

    def update_servers(self, servers: list[MCPServerConfig]) -> None:
        self.servers = servers

    def _next_id(self) -> int:
        self._req_id += 1
        return self._req_id

    async def list_tools(self, server_name: str) -> list[dict[str, Any]]:
        res = await self._rpc(server_name, "tools/list", {})
        return res.get("tools", [])

    async def call_tool(
        self, server_name: str, tool_name: str, arguments: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        return await self._rpc(
            server_name,
            "tools/call",
            {"name": tool_name, "arguments": arguments or {}},
        )

    async def _rpc(
        self, server_name: str, method: str, params: dict[str, Any]
    ) -> dict[str, Any]:
        cfg = next(
            (s for s in self.servers if s.name == server_name and s.enabled), None
        )
        if cfg is None:
            raise ValueError(f"MCP server '{server_name}' not found or disabled")

        payload = {
            "jsonrpc": "2.0",
            "id": self._next_id(),
            "method": method,
            "params": params,
        }

        if cfg.transport == "sse":
            if not cfg.url:
                raise ValueError(f"MCP SSE server '{server_name}' missing url")
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(cfg.url, json=payload)
                resp.raise_for_status()
                data = resp.json()
                if "error" in data:
                    raise RuntimeError(f"MCP error: {data['error']}")
                return data.get("result", {})

        # stdio transport
        if not cfg.command:
            raise ValueError(f"MCP stdio server '{server_name}' missing command")
        proc = await asyncio.create_subprocess_exec(
            cfg.command,
            *cfg.args,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        init_req = json.dumps(
            {
                "jsonrpc": "2.0",
                "id": self._next_id(),
                "method": "initialize",
                "params": {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {},
                    "clientInfo": {"name": "zerogravity", "version": "0.1.0"},
                },
            }
        )
        call_req = json.dumps(payload)
        stdin_bytes = f"{init_req}\n{call_req}\n".encode("utf-8")
        stdout, stderr = await asyncio.wait_for(
            proc.communicate(stdin_bytes), timeout=20.0
        )
        lines = [ln.strip() for ln in stdout.decode("utf-8", errors="replace").splitlines() if ln.strip()]
        if not lines:
            err_msg = stderr.decode("utf-8", errors="replace").strip()
            raise RuntimeError(f"No response from MCP stdio server '{server_name}': {err_msg}")

        # Return the last JSON-RPC response matching our call
        for line in reversed(lines):
            try:
                parsed = json.loads(line)
                if parsed.get("id") == payload["id"]:
                    if "error" in parsed:
                        raise RuntimeError(f"MCP error: {parsed['error']}")
                    return parsed.get("result", {})
            except json.JSONDecodeError:
                continue
        return {}
