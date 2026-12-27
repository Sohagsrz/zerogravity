"""Persistent local Knowledge Base (Agent Memory) across sessions."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class MemoryEngine:
    """Stores and retrieves architectural decisions, patterns, and snippets locally."""

    def __init__(self, workspace_root: str | Path) -> None:
        self.root = Path(workspace_root).resolve()
        self.memory_file = self.root / ".zerogravity" / "memory.json"

    def list_entries(self) -> list[dict[str, Any]]:
        if not self.memory_file.exists():
            return []
        try:
            return json.loads(self.memory_file.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return []

    def add_entry(self, title: str, content: str, tags: list[str] | None = None) -> dict[str, Any]:
        self.memory_file.parent.mkdir(parents=True, exist_ok=True)
        entries = self.list_entries()
        entry = {
            "id": str(uuid.uuid4())[:8],
            "title": title,
            "content": content,
            "tags": tags or [],
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        entries.append(entry)
        self.memory_file.write_text(json.dumps(entries, indent=2), encoding="utf-8")
        return entry

    def delete_entry(self, entry_id: str) -> bool:
        entries = self.list_entries()
        filtered = [e for e in entries if e.get("id") != entry_id]
        if len(filtered) == len(entries):
            return False
        self.memory_file.write_text(json.dumps(filtered, indent=2), encoding="utf-8")
        return True

    def get_context_summary(self, limit: int = 5) -> str:
        entries = self.list_entries()[-limit:]
        if not entries:
            return ""
        return "\n".join(f"- **{e['title']}**: {e['content']}" for e in entries)
