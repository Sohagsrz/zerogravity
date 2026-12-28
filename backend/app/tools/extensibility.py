"""Extensibility loader for Skills (SKILL.md), Rules, and Lifecycle JSON Hooks."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any


class ExtensibilityEngine:
    """Discovers local SKILL.md modules, workspace/global Rules, and JSON Hooks."""

    def __init__(self, workspace_root: str | Path) -> None:
        self.root = Path(workspace_root).resolve()
        self.global_dir = Path.home() / ".zerogravity"

    def list_skills(self) -> list[dict[str, str]]:
        skills: list[dict[str, str]] = []
        for base in (self.global_dir / "skills", self.root / ".zerogravity" / "skills"):
            if not base.exists():
                continue
            for skill_md in sorted(base.glob("*/SKILL.md")):
                skills.append(
                    {
                        "name": skill_md.parent.name,
                        "path": str(skill_md),
                        "preview": skill_md.read_text(encoding="utf-8", errors="replace")[:400],
                    }
                )
        return skills

    def get_rules(self) -> str:
        chunks: list[str] = []
        for rules_path in (
            self.global_dir / "rules.md",
            self.root / ".zerogravity" / "rules.md",
            self.root / "ZEROGRAVITY.md",
            self.root / "CLAUDE.md",
        ):
            if rules_path.exists():
                text = rules_path.read_text(encoding="utf-8", errors="replace").strip()
                if text:
                    chunks.append(text)
        return "\n\n".join(chunks)

    def get_hooks(self) -> list[dict[str, Any]]:
        hooks_path = self.root / ".zerogravity" / "hooks.json"
        if not hooks_path.exists():
            return []
        try:
            data = json.loads(hooks_path.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else data.get("hooks", [])
        except json.JSONDecodeError:
            return []

    def run_hooks(self, event: str, payload: dict[str, Any]) -> list[dict[str, Any]]:
        """Executes matching lifecycle hooks (e.g., pre_tool, post_tool, post_edit)."""
        results: list[dict[str, Any]] = []
        for hook in self.get_hooks():
            if hook.get("event") != event or not hook.get("command"):
                continue
            try:
                proc = subprocess.run(
                    hook["command"],
                    shell=True,
                    cwd=self.root,
                    input=json.dumps(payload),
                    capture_output=True,
                    text=True,
                    timeout=10,
                )
                results.append(
                    {
                        "hook": hook.get("name", event),
                        "returncode": proc.returncode,
                        "stdout": proc.stdout[:500],
                    }
                )
            except Exception as exc:
                results.append({"hook": hook.get("name", event), "error": str(exc)})
        return results
