"""Persistent local Knowledge Base & Global Chat Brain across all sessions."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class MemoryEngine:
    """Stores and retrieves global Chat Brain facts and workspace-specific memories."""

    def __init__(self, workspace_root: str | Path) -> None:
        self.root = Path(workspace_root).resolve()
        self.memory_file = self.root / ".zerogravity" / "memory.json"
        self.global_brain_file = Path.home() / ".zerogravity" / "brain.json"
        self.global_brain_file.parent.mkdir(parents=True, exist_ok=True)

    def _read_json(self, path: Path) -> list[dict[str, Any]]:
        if not path.exists():
            return []
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return []

    def list_entries(self) -> list[dict[str, Any]]:
        global_entries = self._read_json(self.global_brain_file)
        local_entries = self._read_json(self.memory_file)
        return global_entries + local_entries

    def add_entry(
        self, title: str, content: str, tags: list[str] | None = None, global_brain: bool = False
    ) -> dict[str, Any]:
        target_file = self.global_brain_file if global_brain else self.memory_file
        target_file.parent.mkdir(parents=True, exist_ok=True)
        entries = self._read_json(target_file)
        entry = {
            "id": str(uuid.uuid4())[:8],
            "title": title,
            "content": content,
            "tags": tags or [],
            "scope": "global" if global_brain else "workspace",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        entries.append(entry)
        target_file.write_text(json.dumps(entries[-100:], indent=2), encoding="utf-8")
        return entry

    def delete_entry(self, entry_id: str) -> bool:
        for path in (self.global_brain_file, self.memory_file):
            entries = self._read_json(path)
            filtered = [e for e in entries if e.get("id") != entry_id]
            if len(filtered) != len(entries):
                path.write_text(json.dumps(filtered, indent=2), encoding="utf-8")
                return True
        return False

    def auto_remember_from_prompt(self, prompt: str) -> dict[str, Any] | None:
        """Automatically saves user preferences/facts when they say 'remember ...' or 'always ...'."""
        lower = prompt.strip().lower()
        triggers = ("remember ", "always ", "my name is ", "never forget ", "prefer ")
        if any(t in lower for t in triggers):
            return self.add_entry(
                title=prompt.strip()[:42],
                content=prompt.strip(),
                tags=["auto-brain"],
                global_brain=True,
            )
        return None

    def get_context_summary(self, limit: int = 12) -> str:
        entries = self.list_entries()[-limit:]
        if not entries:
            return ""
        return "\n".join(f"- **{e['title']}**: {e['content']}" for e in entries)
