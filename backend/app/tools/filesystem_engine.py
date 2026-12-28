"""Filesystem engine with ripgrep search and automatic Git checkpoints/rollback."""

from __future__ import annotations

import difflib
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any


class FilesystemEngine:
    """Provides safe workspace file operations, ripgrep search, and Git snapshots."""

    def __init__(self, workspace_root: str | Path) -> None:
        self.root = Path(workspace_root).resolve()

    def _resolve(self, rel_path: str) -> Path:
        target = (self.root / rel_path).resolve()
        if target != self.root and self.root not in target.parents:
            raise ValueError(f"Path escapes workspace root: {rel_path}")
        return target

    def list_files(self, subdir: str = ".", max_entries: int = 300) -> list[str]:
        base = self._resolve(subdir)
        if not base.exists():
            return []
        results: list[str] = []
        skip_dirs = {".git", "node_modules", ".venv", "__pycache__", "target", "dist"}
        for current, dirs, files in os.walk(base):
            dirs[:] = sorted(d for d in dirs if d not in skip_dirs)
            for fname in sorted(files):
                p = Path(current) / fname
                results.append(str(p.relative_to(self.root)))
                if len(results) >= max_entries:
                    return results
        return results

    def read_file(self, path: str, start_line: int = 1, end_line: int | None = None) -> str:
        target = self._resolve(path)
        if not target.exists():
            raise FileNotFoundError(f"File not found: {path}")
        lines = target.read_text(encoding="utf-8", errors="replace").splitlines()
        start_idx = max(0, start_line - 1)
        end_idx = len(lines) if end_line is None else min(len(lines), end_line)
        return "\n".join(lines[start_idx:end_idx])

    def write_file(self, path: str, content: str) -> dict[str, Any]:
        target = self._resolve(path)
        existed = target.exists()
        old_text = target.read_text(encoding="utf-8", errors="replace") if existed else ""
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        diff = "".join(
            difflib.unified_diff(
                old_text.splitlines(keepends=True),
                content.splitlines(keepends=True),
                fromfile=f"a/{path}",
                tofile=f"b/{path}",
            )
        )
        return {"path": path, "created": not existed, "diff": diff}

    def patch_file(self, path: str, target_text: str, replacement_text: str) -> dict[str, Any]:
        target = self._resolve(path)
        if not target.exists():
            raise FileNotFoundError(f"File not found: {path}")
        old_text = target.read_text(encoding="utf-8")
        if target_text not in old_text:
            raise ValueError(f"Target snippet not found in {path}")
        new_text = old_text.replace(target_text, replacement_text, 1)
        return self.write_file(path, new_text)

    def search(self, query: str, subdir: str = ".", max_results: int = 50) -> list[dict[str, Any]]:
        base = self._resolve(subdir)
        rg_bin = shutil.which("rg")
        if rg_bin:
            proc = subprocess.run(
                [rg_bin, "--line-number", "--no-heading", "--color", "never", query, str(base)],
                capture_output=True,
                text=True,
                timeout=15,
            )
            matches: list[dict[str, Any]] = []
            for line in proc.stdout.splitlines()[:max_results]:
                parts = line.split(":", 2)
                if len(parts) == 3:
                    rel = os.path.relpath(parts[0], self.root)
                    matches.append({"file": rel, "line": int(parts[1]), "text": parts[2]})
            return matches

        # Pure-Python fallback when ripgrep is not installed
        matches = []
        for rel in self.list_files(subdir, max_entries=500):
            try:
                content = (self.root / rel).read_text(encoding="utf-8", errors="ignore")
            except Exception:
                continue
            for idx, line in enumerate(content.splitlines(), start=1):
                if query in line:
                    matches.append({"file": rel, "line": idx, "text": line})
                    if len(matches) >= max_results:
                        return matches
        return matches

    def ensure_git_repo(self) -> bool:
        git_dir = self.root / ".git"
        if not git_dir.exists():
            proc = subprocess.run(["git", "init"], cwd=self.root, capture_output=True, text=True)
            if proc.returncode != 0:
                return False
        gitignore = self.root / ".gitignore"
        if not gitignore.exists():
            gitignore.write_text(
                ".venv/\nnode_modules/\ntarget/\n__pycache__/\n.DS_Store\ndist/\n",
                encoding="utf-8",
            )
        return True

    def create_checkpoint(self, message: str = "zerogravity-checkpoint") -> str | None:
        """Creates a lightweight Git snapshot before an agent task begins."""
        if not shutil.which("git"):
            return None
        self.ensure_git_repo()
        subprocess.run(["git", "add", "-A"], cwd=self.root, capture_output=True, text=True)
        status = subprocess.run(
            ["git", "status", "--porcelain"], cwd=self.root, capture_output=True, text=True
        )
        if status.stdout.strip():
            subprocess.run(
                [
                    "git",
                    "-c",
                    "user.name=ZeroGravity",
                    "-c",
                    "user.email=local@zerogravity.invalid",
                    "commit",
                    "-m",
                    message,
                    "--no-verify",
                ],
                cwd=self.root,
                capture_output=True,
                text=True,
            )
        head = subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=self.root, capture_output=True, text=True
        )
        return head.stdout.strip() if head.returncode == 0 else None

    def rollback_checkpoint(self, sha: str) -> bool:
        """1-click rollback to a previously captured Git checkpoint SHA."""
        if not sha or not shutil.which("git"):
            return False
        reset = subprocess.run(
            ["git", "reset", "--hard", sha], cwd=self.root, capture_output=True, text=True
        )
        clean = subprocess.run(
            ["git", "clean", "-fd"], cwd=self.root, capture_output=True, text=True
        )
        return reset.returncode == 0 and clean.returncode == 0

    def git_diff(self) -> str:
        if not shutil.which("git") or not (self.root / ".git").exists():
            return ""
        proc = subprocess.run(
            ["git", "diff"], cwd=self.root, capture_output=True, text=True
        )
        return proc.stdout

    def git_hunks(self) -> list[dict[str, Any]]:
        """Parses `git diff` into individual hunk patches for per-hunk review."""
        diff = self.git_diff()
        if not diff:
            return []
        hunks: list[dict[str, Any]] = []
        cur_file = ""
        cur_header_lines: list[str] = []
        cur_hunk_lines: list[str] = []
        hunk_title = ""

        def _flush() -> None:
            if cur_file and cur_hunk_lines:
                patch = "\n".join(cur_header_lines + cur_hunk_lines) + "\n"
                hunks.append(
                    {
                        "id": f"{cur_file}:{len(hunks)+1}",
                        "file": cur_file,
                        "header": hunk_title,
                        "body": "\n".join(cur_hunk_lines),
                        "patch": patch,
                    }
                )

        for line in diff.splitlines():
            if line.startswith("diff --git "):
                _flush()
                cur_hunk_lines = []
                cur_header_lines = [line]
                parts = line.split(" b/", 1)
                cur_file = parts[1] if len(parts) == 2 else ""
            elif line.startswith("--- ") or line.startswith("+++ ") or line.startswith("index "):
                cur_header_lines.append(line)
            elif line.startswith("@@ "):
                _flush()
                hunk_title = line
                cur_hunk_lines = [line]
            elif cur_hunk_lines:
                cur_hunk_lines.append(line)
        _flush()
        return hunks

    def revert_hunk(self, patch: str) -> bool:
        """Reverts a single diff hunk using `git apply -R`."""
        if not patch or not shutil.which("git"):
            return False
        proc = subprocess.run(
            ["git", "apply", "-R", "--unidiff-zero", "-"],
            input=patch,
            cwd=self.root,
            capture_output=True,
            text=True,
        )
        return proc.returncode == 0
