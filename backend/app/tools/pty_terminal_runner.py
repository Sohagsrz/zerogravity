"""Persistent macOS Zsh PTY runner for autonomous agents and xterm.js UI takeover."""

from __future__ import annotations

import asyncio
import fcntl
import os
import pty
import signal
import struct
import termios
from pathlib import Path
from typing import Awaitable, Callable


class PTYTerminalRunner:
    """Manages a stateful Zsh PTY session shared between the UI and agent tools."""

    def __init__(self, workspace_root: str | Path) -> None:
        self.workspace_root = str(Path(workspace_root).resolve())
        self.master_fd: int | None = None
        self.pid: int | None = None
        self._reader_task: asyncio.Task[None] | None = None
        self._listeners: list[Callable[[str], Awaitable[None]]] = []
        self._history_buffer: list[str] = []

    def add_listener(self, cb: Callable[[str], Awaitable[None]]) -> None:
        if cb not in self._listeners:
            self._listeners.append(cb)

    def remove_listener(self, cb: Callable[[str], Awaitable[None]]) -> None:
        if cb in self._listeners:
            self._listeners.remove(cb)

    def start(self, loop: asyncio.AbstractEventLoop | None = None) -> None:
        if self.master_fd is not None and self.pid is not None:
            return

        pid, master_fd = pty.fork()
        if pid == 0:
            os.chdir(self.workspace_root)
            env = os.environ.copy()
            env.setdefault("TERM", "xterm-256color")
            shell = env.get("SHELL", "/bin/zsh")
            os.execvpe(shell, [shell, "-l"], env)
        else:
            self.pid = pid
            self.master_fd = master_fd
            flags = fcntl.fcntl(master_fd, fcntl.F_GETFL)
            fcntl.fcntl(master_fd, fcntl.F_SETFL, flags | os.O_NONBLOCK)
            self.resize(120, 32)
            active_loop = loop or asyncio.get_running_loop()
            self._reader_task = active_loop.create_task(self._read_loop())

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
        if self.master_fd is None:
            self.start()
        if self.master_fd is not None:
            os.write(self.master_fd, data.encode("utf-8"))

    def resize(self, cols: int, rows: int) -> None:
        if self.master_fd is not None:
            winsize = struct.pack("HHHH", rows, cols, 0, 0)
            fcntl.ioctl(self.master_fd, termios.TIOCSWINSZ, winsize)

    async def run_command(self, command: str, timeout: float = 30.0) -> str:
        """
        Runs a command in the persistent Zsh PTY using a unique sentinel marker
        and returns the captured output.
        """
        if self.master_fd is None:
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
            self.write(f"{command}; echo {marker}:$?\n")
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
        if self.master_fd is not None:
            try:
                os.close(self.master_fd)
            except OSError:
                pass
            self.master_fd = None
        if self.pid is not None:
            try:
                os.kill(self.pid, signal.SIGTERM)
            except OSError:
                pass
            self.pid = None
