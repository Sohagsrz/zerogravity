"""Artifact engine managing .zerogravity/plan.md, tasks.md, walkthrough.md, and comments."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


ARTIFACT_FILES = ("plan.md", "tasks.md", "walkthrough.md")


class ArtifactEngine:
    """Creates, reads, updates, and annotates .zerogravity mission artifacts."""

    def __init__(self, workspace_root: str | Path) -> None:
        self.root = Path(workspace_root).resolve()
        self.artifact_dir = self.root / ".zerogravity"
        self.screenshots_dir = self.artifact_dir / "screenshots"
        self.comments_file = self.artifact_dir / "comments.json"

    def ensure_dirs(self) -> None:
        self.artifact_dir.mkdir(parents=True, exist_ok=True)
        self.screenshots_dir.mkdir(parents=True, exist_ok=True)

    def write_artifact(self, name: str, content: str) -> Path:
        self.ensure_dirs()
        safe_name = Path(name).name
        target = self.artifact_dir / safe_name
        target.write_text(content, encoding="utf-8")
        return target

    def read_artifact(self, name: str) -> str:
        safe_name = Path(name).name
        target = self.artifact_dir / safe_name
        if not target.exists():
            return ""
        return target.read_text(encoding="utf-8")

    def list_artifacts(self) -> dict[str, str]:
        self.ensure_dirs()
        result: dict[str, str] = {}
        for name in ARTIFACT_FILES:
            result[name] = self.read_artifact(name)
        return result

    def list_screenshots(self) -> list[str]:
        self.ensure_dirs()
        return sorted(
            str(p.relative_to(self.root))
            for p in self.screenshots_dir.glob("*.png")
        )

    def add_comment(
        self, artifact_name: str, line_number: int, line_text: str, comment: str
    ) -> dict[str, Any]:
        self.ensure_dirs()
        comments = self.get_comments()
        entry = {
            "artifact_name": Path(artifact_name).name,
            "line_number": line_number,
            "line_text": line_text,
            "comment": comment,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        comments.append(entry)
        self.comments_file.write_text(json.dumps(comments, indent=2), encoding="utf-8")
        return entry

    def get_comments(self) -> list[dict[str, Any]]:
        if not self.comments_file.exists():
            return []
        try:
            return json.loads(self.comments_file.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return []

    def clear_comments(self) -> None:
        if self.comments_file.exists():
            self.comments_file.unlink()
