"""3-layer persistent memory: Central (~/.zerogravity/brain.json), Project (.zerogravity/memory.json), and Chat."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

MemoryScope = Literal["central", "project", "chat"]


class MemoryEngine:
    """Manages Central, Project-based, and Chat-based memories and injects all three."""

    def __init__(self, workspace_root: str | Path) -> None:
        self.root = Path(workspace_root).resolve()
        self.project_file = self.root / ".zerogravity" / "memory.json"
        self.central_file = Path.home() / ".zerogravity" / "brain.json"
        self.chat_file = Path.home() / ".zerogravity" / "chat_memory.json"
        self.central_file.parent.mkdir(parents=True, exist_ok=True)

    def _read_json(self, path: Path) -> list[dict[str, Any]]:
        if not path.exists():
            return []
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return []

    def list_entries(self, conversation_id: str | None = None) -> list[dict[str, Any]]:
        central = [{**e, "scope": "central"} for e in self._read_json(self.central_file)]
        project = [{**e, "scope": "project"} for e in self._read_json(self.project_file)]
        chat_all = self._read_json(self.chat_file)
        chat = [
            {**e, "scope": "chat"}
            for e in chat_all
            if not conversation_id or e.get("conversation_id") == conversation_id
        ]
        return central + project + chat

    def add_entry(
        self,
        title: str,
        content: str,
        tags: list[str] | None = None,
        scope: MemoryScope = "central",
        conversation_id: str | None = None,
        global_brain: bool = False,
    ) -> dict[str, Any]:
        resolved_scope: MemoryScope = "central" if global_brain else scope
        target_file = {
            "central": self.central_file,
            "project": self.project_file,
            "chat": self.chat_file,
        }[resolved_scope]
        target_file.parent.mkdir(parents=True, exist_ok=True)
        entries = self._read_json(target_file)
        entry = {
            "id": str(uuid.uuid4())[:8],
            "title": title,
            "content": content,
            "tags": tags or [],
            "scope": resolved_scope,
            "conversation_id": conversation_id if resolved_scope == "chat" else None,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        entries.append(entry)
        target_file.write_text(json.dumps(entries[-150:], indent=2), encoding="utf-8")
        return entry

    def delete_entry(self, entry_id: str) -> bool:
        for path in (self.central_file, self.project_file, self.chat_file):
            entries = self._read_json(path)
            filtered = [e for e in entries if e.get("id") != entry_id]
            if len(filtered) != len(entries):
                path.write_text(json.dumps(filtered, indent=2), encoding="utf-8")
                return True
        return False

    def auto_remember_from_prompt(
        self, prompt: str, conversation_id: str | None = None, is_project: bool = False
    ) -> dict[str, Any] | None:
        """Auto-saves central user preferences, or chat/project notes from natural phrasing."""
        lower = prompt.strip().lower()
        central_triggers = ("remember ", "always ", "my name is ", "never forget ", "prefer ")
        if any(t in lower for t in central_triggers):
            scope: MemoryScope = "project" if ("this project" in lower and is_project) else "central"
            return self.add_entry(
                title=prompt.strip()[:42],
                content=prompt.strip(),
                tags=["auto-brain"],
                scope=scope,
                conversation_id=conversation_id,
            )
        return None

    def get_context_summary(self, conversation_id: str | None = None, limit: int = 8) -> str:
        sections: list[str] = []
        central = self._read_json(self.central_file)[-limit:]
        project = self._read_json(self.project_file)[-limit:]
        chat = [
            e for e in self._read_json(self.chat_file)
            if conversation_id and e.get("conversation_id") == conversation_id
        ][-limit:]

        if central:
            sections.append("### Central Memory\n" + "\n".join(f"- **{e['title']}**: {e['content']}" for e in central))
        if project:
            sections.append("### Project Memory\n" + "\n".join(f"- **{e['title']}**: {e['content']}" for e in project))
        if chat:
            sections.append("### Chat Memory\n" + "\n".join(f"- **{e['title']}**: {e['content']}" for e in chat))
        return "\n\n".join(sections)
