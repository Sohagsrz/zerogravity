"""Background scheduled automations engine (/schedule) for ZeroGravity."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class AutomationEngine:
    """Persists and evaluates recurring background agent automations."""

    def __init__(self) -> None:
        self.file_path = Path.home() / ".zerogravity" / "automations.json"
        self.file_path.parent.mkdir(parents=True, exist_ok=True)

    def list_jobs(self) -> list[dict[str, Any]]:
        if not self.file_path.exists():
            return []
        try:
            return json.loads(self.file_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return []

    def _save(self, jobs: list[dict[str, Any]]) -> None:
        self.file_path.write_text(json.dumps(jobs, indent=2), encoding="utf-8")

    def add_job(
        self,
        name: str,
        prompt: str,
        interval_minutes: int = 60,
        project_id: str | None = None,
    ) -> dict[str, Any]:
        jobs = self.list_jobs()
        job = {
            "id": str(uuid.uuid4())[:8],
            "name": name,
            "prompt": prompt,
            "interval_minutes": max(1, interval_minutes),
            "project_id": project_id,
            "enabled": True,
            "run_count": 0,
            "last_run": None,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        jobs.append(job)
        self._save(jobs)
        return job

    def toggle_job(self, job_id: str) -> list[dict[str, Any]]:
        jobs = self.list_jobs()
        for j in jobs:
            if j["id"] == job_id:
                j["enabled"] = not j.get("enabled", True)
        self._save(jobs)
        return jobs

    def delete_job(self, job_id: str) -> list[dict[str, Any]]:
        jobs = [j for j in self.list_jobs() if j["id"] != job_id]
        self._save(jobs)
        return jobs

    def due_jobs(self) -> list[dict[str, Any]]:
        now = datetime.now(timezone.utc)
        due: list[dict[str, Any]] = []
        jobs = self.list_jobs()
        changed = False
        for j in jobs:
            if not j.get("enabled"):
                continue
            last_raw = j.get("last_run")
            if last_raw is None:
                due.append(j)
                j["last_run"] = now.isoformat()
                j["run_count"] = int(j.get("run_count", 0)) + 1
                changed = True
            else:
                last_dt = datetime.fromisoformat(last_raw)
                elapsed_min = (now - last_dt).total_seconds() / 60.0
                if elapsed_min >= float(j.get("interval_minutes", 60)):
                    due.append(j)
                    j["last_run"] = now.isoformat()
                    j["run_count"] = int(j.get("run_count", 0)) + 1
                    changed = True
        if changed:
            self._save(jobs)
        return due
