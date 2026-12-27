"""Cross-platform persistent PTY/Shell runner (macOS Zsh, Linux Bash/Zsh, Windows PowerShell)."""

from __future__ import annotations

import asyncio
import os
import shutil
import signal
import subprocess
import sys
import threading
from pathlib import Path
from typing import Awaitable, Callable

IS_WINDOWS = sys.platform == "win32"

if not IS_WINDOWS:
    import fcntl
    import pty
    import struct
    import termios


class PTYTerminalRunner:
    """Manages a stateful shell session shared between the UI and agent tools."""

    def __init__(self, workspace_root: str | Path) -> None:
        self.workspace_root = str(Path(workspace_root).resolve())
        self.master_fd: int | None = None
        self.pid: int | None = None
        self._proc: subprocess.Popen[bytes] | None = None
        self._reader_task: asyncio.Task[None] | None = None
        self._win_thread: threading.Thread | None = None
        self._listeners: list[Callable[[str], Awaitable[None]]] = []
        self._history_buffer: list[str] = []

    def add_listener(self, cb: Callable[[str], Awaitable[None]]) -> None:
        if cb not in self._listeners:
            self._listeners.append(cb)

    def remove_listener(self, cb: Callable[[str], Awaitable[None]]) -> None:
        if cb in self._listeners:
            self._listeners.remove(cb)

    def start(self, loop: asyncio.AbstractEventLoop | None = None) -> None:
        active_loop = loop or asyncio.get_running_loop()
        if IS_WINDOWS:
            if self._proc is not None and self._proc.poll() is None:
                return
            shell = shutil.which("pwsh") or shutil.which("powershell.exe") or "cmd.exe"
            self._proc = subprocess.Popen(
                [shell],
                cwd=self.workspace_root,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
            )
            self.pid = self._proc.pid
            self._win_thread = threading.Thread(
                target=self._win_read_loop, args=(active_loop,), daemon=True
            )
            self._win_thread.start()
            return

        if self.master_fd is not None and self.pid is not None:
            return

        pid, master_fd = pty.fork()
        if pid == 0:
            os.chdir(self.workspace_root)
            env = os.environ.copy()
            env.setdefault("TERM", "xterm-256color")
            shell = (
                env.get("SHELL")
                or shutil.which("zsh")
                or shutil.which("bash")
                or "/bin/sh"
            )
            os.execvpe(shell, [shell, "-l"], env)
        else:
            self.pid = pid
            self.master_fd = master_fd
            flags = fcntl.fcntl(master_fd, fcntl.F_GETFL)
            fcntl.fcntl(master_fd, fcntl.F_SETFL, flags | os.O_NONBLOCK)
            self.resize(120, 32)
            self._reader_task = active_loop.create_task(self._read_loop())

    def _win_read_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        assert self._proc is not None and self._proc.stdout is not None
        while self._proc and self._proc.poll() is None:
            chunk = self._proc.stdout.read(1024)
            if not chunk:
                break
            text = chunk.decode("utf-8", errors="replace")
            self._history_buffer.append(text)
            if len(self._history_buffer) > 500:
                self._history_buffer = self._history_buffer[-500:]
            for cb in list(self._listeners):
                try:
                    asyncio.run_coroutine_threadsafe(cb(text), loop)
                except Exception:
                    pass

    async def _read_loop(self) -> None:
        assert self.master_fd is not None
        while self.master_fd is not None:
            try:
                data = os.read(self.master_fd, 4096)
                if not data:
                    break
                text = data.decode("utf-8", errors="replace")
                self._history_buffer.append(text)
                if len(self._history_buffer) > 500:
                    self._history_buffer = self._history_buffer[-500:]
                for cb in list(self._listeners):
                    try:
                        await cb(text)
                    except Exception:
                        pass
            except BlockingIOError:
                await asyncio.sleep(0.03)
            except OSError:
                break

    def write(self, data: str) -> None:
        if IS_WINDOWS:
            if self._proc is None or self._proc.poll() is not None:
                self.start()
            if self._proc and self._proc.stdin:
                self._proc.stdin.write(data.encode("utf-8"))
                self._proc.stdin.flush()
            return

        if self.master_fd is None:
            self.start()
        if self.master_fd is not None:
            os.write(self.master_fd, data.encode("utf-8"))

    def resize(self, cols: int, rows: int) -> None:
        if IS_WINDOWS:
            return
        if self.master_fd is not None:
            winsize = struct.pack("HHHH", rows, cols, 0, 0)
            fcntl.ioctl(self.master_fd, termios.TIOCSWINSZ, winsize)

    async def run_command(self, command: str, timeout: float = 30.0) -> str:
        """
        Runs a command in the persistent shell session using a unique sentinel marker
        and returns the captured output.
        """
        if IS_WINDOWS and (self._proc is None or self._proc.poll() is not None):
            self.start()
        elif not IS_WINDOWS and self.master_fd is None:
            self.start()

        marker = f"__ZG_DONE_{os.getpid()}_{id(command)}__"
        captured: list[str] = []
        done_event = asyncio.Event()

        async def _capture(chunk: str) -> None:
            captured.append(chunk)
            if marker in "".join(captured):
                done_event.set()

        self.add_listener(_capture)
        try:
            newline = "\r\n" if IS_WINDOWS else "\n"
            self.write(f"{command}; echo {marker}{newline}")
            try:
                await asyncio.wait_for(done_event.wait(), timeout=timeout)
            except asyncio.TimeoutError:
                captured.append(f"\n[Timed out after {timeout}s; process may still be running]\n")
        finally:
            self.remove_listener(_capture)

        raw = "".join(captured)
        if marker in raw:
            raw = raw.split(marker, 1)[0]
        return raw.strip()

    def get_recent_output(self) -> str:
        return "".join(self._history_buffer[-100:])

    def stop(self) -> None:
        if self._reader_task:
            self._reader_task.cancel()
            self._reader_task = None
        if self._proc is not None:
            try:
                self._proc.terminate()
            except OSError:
                pass
            self._proc = None
        if self.master_fd is not None:
            try:
                os.close(self.master_fd)
            except OSError:
                pass
            self.master_fd = None
        if self.pid is not None and not IS_WINDOWS:
            try:
                os.kill(self.pid, signal.SIGTERM)
            except OSError:
                pass
            self.pid = None
