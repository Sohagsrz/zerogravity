"""Multi-project and multi-conversation persistence for ZeroGravity."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class ProjectConversationStore:
    """Persists registered local projects (~/.zerogravity/projects.json) and conversations."""

    def __init__(self, initial_workspace: str | Path) -> None:
        self.base_dir = Path.home() / ".zerogravity"
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.projects_file = self.base_dir / "projects.json"
        self.conversations_file = self.base_dir / "conversations.json"

        resolved = str(Path(initial_workspace).resolve())
        projects = self.list_projects()
        if not projects:
            self.add_project(Path(resolved).name or "Default Workspace", resolved)

    def list_projects(self) -> list[dict[str, Any]]:
        if not self.projects_file.exists():
            return []
        try:
            return json.loads(self.projects_file.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return []

    def add_project(self, name: str, path: str) -> dict[str, Any]:
        resolved = str(Path(path).expanduser().resolve())
        Path(resolved).mkdir(parents=True, exist_ok=True)
        projects = self.list_projects()
        existing = next((p for p in projects if p["path"] == resolved), None)
        if existing:
            return existing
        proj = {
            "id": str(uuid.uuid4())[:8],
            "name": name or Path(resolved).name,
            "path": resolved,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        projects.append(proj)
        self.projects_file.write_text(json.dumps(projects, indent=2), encoding="utf-8")
        return proj

    def get_project(self, project_id: str) -> dict[str, Any] | None:
        return next((p for p in self.list_projects() if p["id"] == project_id), None)

    def delete_project(self, project_id: str) -> bool:
        projects = self.list_projects()
        filtered = [p for p in projects if p["id"] != project_id]
        if len(filtered) == len(projects):
            return False
        self.projects_file.write_text(json.dumps(filtered, indent=2), encoding="utf-8")
        # Also remove conversations belonging to the deleted project
        convs = [c for c in self.list_conversations() if c.get("project_id") != project_id]
        self.conversations_file.write_text(json.dumps(convs, indent=2), encoding="utf-8")
        return True

    def list_conversations(self, project_id: str | None = None) -> list[dict[str, Any]]:
        if not self.conversations_file.exists():
            return []
        try:
            all_convs = json.loads(self.conversations_file.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return []
        if project_id:
            return [c for c in all_convs if c.get("project_id") == project_id]
        return all_convs

    def create_conversation(self, project_id: str, title: str = "New Conversation") -> dict[str, Any]:
        all_convs = self.list_conversations()
        conv = {
            "id": str(uuid.uuid4())[:8],
            "project_id": project_id,
            "title": title[:60],
            "messages": [],
            "mission_ids": [],
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        all_convs.insert(0, conv)
        self.conversations_file.write_text(json.dumps(all_convs[:100], indent=2), encoding="utf-8")
        return conv

    def append_message(
        self, conv_id: str, role: str, content: str, mission_id: str | None = None
    ) -> dict[str, Any] | None:
        all_convs = self.list_conversations()
        target = next((c for c in all_convs if c["id"] == conv_id), None)
        if not target:
            return None
        target["messages"].append(
            {
                "id": str(uuid.uuid4())[:8],
                "role": role,
                "content": content,
                "mission_id": mission_id,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        )
        if mission_id and mission_id not in target["mission_ids"]:
            target["mission_ids"].append(mission_id)
        if len(target["messages"]) == 1 and target["title"] == "New Conversation":
            target["title"] = content.strip()[:48] or "Conversation"
        target["updated_at"] = datetime.now(timezone.utc).isoformat()
        self.conversations_file.write_text(json.dumps(all_convs, indent=2), encoding="utf-8")
        return target

    def delete_conversation(self, conv_id: str) -> bool:
        all_convs = self.list_conversations()
        filtered = [c for c in all_convs if c["id"] != conv_id]
        if len(filtered) == len(all_convs):
            return False
        self.conversations_file.write_text(json.dumps(filtered, indent=2), encoding="utf-8")
        return True
