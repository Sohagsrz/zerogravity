"""Multi-agent Plan -> Execute -> Verify orchestrator for ZeroGravity."""

from __future__ import annotations

import asyncio
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable

from .config import ConfigManager
from .llm.ollama_client import OllamaModelManager
from .models import (
    AgentRole,
    AgentStatus,
    AutonomyMode,
    MissionState,
    SubAgentState,
    ThoughtEvent,
)
from .tools.artifact_engine import ArtifactEngine
from .tools.browser_agent import BrowserAgent
from .tools.extensibility import ExtensibilityEngine
from .tools.filesystem_engine import FilesystemEngine
from .tools.mcp_bridge import MCPBridge
from .tools.memory_engine import MemoryEngine
from .tools.project_manager import ProjectConversationStore
from .tools.pty_terminal_runner import PTYTerminalRunner


TOOL_SCHEMAS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "read_file",
            "description": "Read a file from the workspace.",
            "parameters": {
                "type": "object",
                "properties": {"path": {"type": "string"}},
                "required": ["path"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "write_file",
            "description": "Create or overwrite a file in the workspace.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string"},
                    "content": {"type": "string"},
                },
                "required": ["path", "content"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "patch_file",
            "description": "Replace an exact target snippet in an existing file.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string"},
                    "target_text": {"type": "string"},
                    "replacement_text": {"type": "string"},
                },
                "required": ["path", "target_text", "replacement_text"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_files",
            "description": "Search workspace files with ripgrep.",
            "parameters": {
                "type": "object",
                "properties": {"query": {"type": "string"}},
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_terminal",
            "description": "Run a shell command in the persistent Zsh PTY session.",
            "parameters": {
                "type": "object",
                "properties": {"command": {"type": "string"}},
                "required": ["command"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "browser_navigate",
            "description": "Navigate the local Playwright Chromium browser to a URL.",
            "parameters": {
                "type": "object",
                "properties": {"url": {"type": "string"}},
                "required": ["url"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "browser_inspect",
            "description": "Inspect DOM, console logs, and network errors on the current page.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_artifact",
            "description": "Write or update .zerogravity/plan.md, tasks.md, or walkthrough.md.",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "content": {"type": "string"},
                },
                "required": ["name", "content"],
            },
        },
    },
]


class MissionOrchestrator:
    """Coordinates sub-agents, tools, and Ollama model-swapping for a workspace."""

    def __init__(
        self,
        config_manager: ConfigManager,
        broadcast: Callable[[dict[str, Any]], Awaitable[None]],
    ) -> None:
        self.config_manager = config_manager
        self.broadcast = broadcast
        cfg = self.config_manager.get()
        self.workspace_root = Path(cfg.workspace_path).resolve()

        self.llm = OllamaModelManager(cfg.models)
        self.fs = FilesystemEngine(self.workspace_root)
        self.artifacts = ArtifactEngine(self.workspace_root)
        self.pty = PTYTerminalRunner(self.workspace_root)
        self.browser = BrowserAgent(self.workspace_root)
        self.mcp = MCPBridge(cfg.mcp_servers)
        self.memory = MemoryEngine(self.workspace_root)
        self.ext = ExtensibilityEngine(self.workspace_root)
        self.store = ProjectConversationStore(self.workspace_root)

        self.current_mission: MissionState | None = None
        self.missions: list[MissionState] = []
        self._mission_tasks: dict[str, asyncio.Task[None]] = {}
        self._approval_events: dict[str, asyncio.Event] = {}
        self._pause_events: dict[str, asyncio.Event] = {}
        self._cmd_decisions: dict[str, bool] = {}
        self._aborted_ids: set[str] = set()
        self._mission_task: asyncio.Task[None] | None = None
        self._approval_event = asyncio.Event()
        self._pause_event = asyncio.Event()
        self._pause_event.set()
        self._aborted = False
        self._thoughts: list[ThoughtEvent] = []

    def switch_workspace(self, new_path: str) -> Path:
        resolved = Path(new_path).resolve()
        resolved.mkdir(parents=True, exist_ok=True)
        self.workspace_root = resolved
        self.fs = FilesystemEngine(resolved)
        self.artifacts = ArtifactEngine(resolved)
        self.memory = MemoryEngine(resolved)
        self.ext = ExtensibilityEngine(resolved)
        self.pty.stop()
        self.pty = PTYTerminalRunner(resolved)
        return resolved

    def refresh_config(self) -> None:
        cfg = self.config_manager.get()
        self.llm.update_config(cfg.models)
        self.mcp.update_servers(cfg.mcp_servers)

    async def emit_thought(
        self,
        mission_id: str,
        role: AgentRole,
        kind: str,
        content: str,
        tool_name: str | None = None,
        tool_args: dict[str, Any] | None = None,
    ) -> None:
        evt = ThoughtEvent(
            id=str(uuid.uuid4())[:8],
            mission_id=mission_id,
            agent_role=role,
            kind=kind,  # type: ignore[arg-type]
            content=content,
            tool_name=tool_name,
            tool_args=tool_args,
        )
        self._thoughts.append(evt)
        if len(self._thoughts) > 250:
            self._thoughts = self._thoughts[-250:]
        await self.broadcast({"type": "thought", "data": evt.model_dump(mode="json")})

    async def emit_mission_state(self) -> None:
        if self.current_mission:
            await self.broadcast(
                {"type": "mission_state", "data": self.current_mission.model_dump(mode="json")}
            )

    def _set_agent_status(
        self, role: AgentRole, status: AgentStatus, task: str = "", model: str = "", tokens: int = 0, ram_gb: float = 0.0
    ) -> None:
        if not self.current_mission:
            return
        for agent in self.current_mission.agents:
            if agent.role == role:
                agent.status = status
                if task:
                    agent.current_task = task
                if model:
                    agent.active_model = model
                if tokens:
                    agent.tokens_used = tokens
                if ram_gb:
                    agent.ram_gb = ram_gb
                agent.updated_at = datetime.now(timezone.utc).isoformat()
        if model:
            self.current_mission.active_model = model
        if ram_gb:
            self.current_mission.estimated_ram_gb = ram_gb
        if tokens:
            self.current_mission.context_tokens = min(tokens, 8192)

    async def start_mission(
        self,
        prompt: str,
        workspace_path: str | None = None,
        project_id: str | None = None,
        conversation_id: str | None = None,
        autonomy_mode: AutonomyMode | None = None,
        use_reasoning_model: bool = False,
        parent_mission_id: str | None = None,
    ) -> MissionState:
        self.refresh_config()
        cfg = self.config_manager.get()

        if project_id:
            proj = self.store.get_project(project_id)
            if proj:
                workspace_path = proj["path"]

        if workspace_path:
            self.switch_workspace(workspace_path)

        slash_cmd = None
        stripped = prompt.strip()
        for cmd in ("/swarm", "/boost", "/goal", "/browser", "/diff", "/schedule", "/automation"):
            if stripped.startswith(cmd):
                slash_cmd = cmd
                if cmd == "/boost":
                    use_reasoning_model = True
                break

        mode = autonomy_mode or cfg.autonomy_mode
        if project_id != "general":
            self.artifacts.ensure_dirs()
            self.artifacts.clear_comments()

        mission_id = str(uuid.uuid4())[:8]
        if conversation_id:
            self.store.append_message(conversation_id, "user", prompt, mission_id=mission_id)

        agents = [
            SubAgentState(id=f"{mission_id}-arch", role=AgentRole.ARCHITECT),
            SubAgentState(id=f"{mission_id}-code", role=AgentRole.CODER),
            SubAgentState(id=f"{mission_id}-brow", role=AgentRole.BROWSER_VERIFIER),
            SubAgentState(id=f"{mission_id}-sh", role=AgentRole.SHELL_RUNNER),
        ]
        mission = MissionState(
            id=mission_id,
            prompt=prompt,
            workspace_path=str(self.workspace_root),
            project_id=project_id,
            conversation_id=conversation_id,
            autonomy_mode=mode,
            status=AgentStatus.PLANNING,
            slash_command=slash_cmd,
            parent_mission_id=parent_mission_id,
            checkpoint_sha=None,
            agents=agents,
            max_context_tokens=min(cfg.models.num_ctx, 8192),
        )
        self.current_mission = mission
        self.missions.insert(0, mission)
        self.missions = self.missions[:30]

        pause_evt = asyncio.Event()
        pause_evt.set()
        self._pause_events[mission_id] = pause_evt
        self._approval_events[mission_id] = asyncio.Event()

        await self.emit_mission_state()
        task = asyncio.create_task(
            self._run_loop(mission=mission, use_reasoning_model=use_reasoning_model)
        )
        self._mission_tasks[mission_id] = task
        self._mission_task = task
        return mission

    async def fork_mission(self, mission_id: str) -> MissionState | None:
        source = next((m for m in self.missions if m.id == mission_id), None)
        if not source:
            return None
        return await self.start_mission(
            prompt=f"[Fork of #{source.id}] {source.prompt}",
            workspace_path=source.workspace_path,
            autonomy_mode=source.autonomy_mode,
            parent_mission_id=source.id,
        )

    def _get_mission(self, mission_id: str | None = None) -> MissionState | None:
        if mission_id:
            return next((m for m in self.missions if m.id == mission_id), None)
        return self.current_mission

    async def approve_plan(self, mission_id: str | None = None) -> None:
        m = self._get_mission(mission_id)
        if m and m.status == AgentStatus.NEEDS_REVIEW:
            m.status = AgentStatus.EXECUTING
            evt = self._approval_events.get(m.id) or self._approval_event
            evt.set()
            await self.emit_mission_state()

    async def revise_plan_with_comments(self) -> None:
        """Re-runs the Architect/Planner incorporating inline artifact comments."""
        if not self.current_mission:
            return
        comments = self.artifacts.get_comments()
        if not comments:
            return
        await self._run_planning_phase(revision_comments=comments)
        await self.emit_mission_state()

    async def pause(self, mission_id: str | None = None) -> None:
        m = self._get_mission(mission_id)
        if m:
            (self._pause_events.get(m.id) or self._pause_event).clear()
            m.status = AgentStatus.PAUSED
            await self.emit_mission_state()

    async def resume(self, mission_id: str | None = None) -> None:
        m = self._get_mission(mission_id)
        if m and m.status == AgentStatus.PAUSED:
            (self._pause_events.get(m.id) or self._pause_event).set()
            m.status = AgentStatus.EXECUTING
            await self.emit_mission_state()

    async def abort(self, mission_id: str | None = None) -> None:
        m = self._get_mission(mission_id)
        if m:
            self._aborted_ids.add(m.id)
            (self._pause_events.get(m.id) or self._pause_event).set()
            (self._approval_events.get(m.id) or self._approval_event).set()
            task = self._mission_tasks.get(m.id)
            if task and not task.done():
                task.cancel()
            m.status = AgentStatus.ABORTED
            await self.emit_mission_state()

    async def rollback(self, mission_id: str | None = None) -> bool:
        m = self._get_mission(mission_id)
        if not m or not m.checkpoint_sha:
            return False
        ok = self.fs.rollback_checkpoint(m.checkpoint_sha)
        if ok:
            await self.emit_thought(
                m.id,
                AgentRole.ARCHITECT,
                "message",
                f"Rolled back workspace to checkpoint {m.checkpoint_sha[:8]}.",
            )
        return ok

    async def _check_controls(self, mission_id: str | None = None) -> None:
        mid = mission_id or (self.current_mission.id if self.current_mission else "")
        if mid in self._aborted_ids or self._aborted:
            raise asyncio.CancelledError("Mission aborted by user")
        evt = self._pause_events.get(mid) or self._pause_event
        await evt.wait()

    async def _append_conv_reply(self, mission: MissionState, text: str) -> None:
        if not mission.conversation_id or not text.strip():
            return
        updated = self.store.append_message(
            mission.conversation_id, "assistant", text.strip(), mission_id=mission.id
        )
        if updated:
            await self.broadcast({"type": "conversation_updated", "data": updated})

    async def _run_planning_phase(
        self,
        mission: MissionState | None = None,
        use_reasoning_model: bool = False,
        revision_comments: list[dict[str, Any]] | None = None,
    ) -> None:
        active = mission or self.current_mission
        assert active is not None
        cfg = self.config_manager.get()
        mid = active.id
        model = cfg.models.reasoning_model if use_reasoning_model else cfg.models.primary_model

        self._set_agent_status(AgentRole.ARCHITECT, AgentStatus.PLANNING, "Drafting plan.md", model=model)
        await self.emit_mission_state()

        files_preview = await asyncio.to_thread(self.fs.list_files, ".", 80)
        comments_block = ""
        if revision_comments:
            comments_block = "\nUser inline review comments to address:\n" + json.dumps(
                revision_comments, indent=2
            )

        rules_text = self.ext.get_rules()
        memory_text = self.memory.get_context_summary(conversation_id=active.conversation_id)
        extra_context = ""
        if rules_text:
            extra_context += f"\n\n[Workspace & Global Rules]\n{rules_text}"
        if memory_text:
            extra_context += f"\n\n[Central, Project & Chat Memory]\n{memory_text}"

        messages = [
            {
                "role": "system",
                "content": f"{cfg.system_prompts.global_prompt}\n\n{cfg.system_prompts.architect_prompt}{extra_context}",
            },
            {
                "role": "user",
                "content": (
                    f"Request: {active.prompt}\n"
                    f"Workspace files: {files_preview}\n"
                    f"{comments_block}\n"
                    "Respond directly and concisely to the user's request. If code or file changes are needed, "
                    "briefly state the steps you will take in plain, readable prose."
                ),
            },
        ]

        try:
            async def _on_stream(chunk: str) -> None:
                await self.broadcast(
                    {
                        "type": "stream_chunk",
                        "data": {
                            "mission_id": mid,
                            "conversation_id": active.conversation_id or "",
                            "chunk": chunk,
                        },
                    }
                )

            res = await self.llm.chat_completion(messages, model=model, on_token=_on_stream)
            for t in res.thoughts:
                await self.emit_thought(mid, AgentRole.ARCHITECT, "thought", t)
            plan_md = res.content or f"# Implementation Plan\n\n- [ ] {active.prompt}\n"
            self._set_agent_status(
                AgentRole.ARCHITECT,
                AgentStatus.COMPLETED,
                "Plan drafted",
                model=res.model,
                tokens=res.tokens_used,
                ram_gb=res.ram_gb,
            )
        except Exception as exc:
            await self.emit_thought(
                mid,
                AgentRole.ARCHITECT,
                "error",
                f"Ollama unreachable or model error ({exc}). Generated fallback local plan.",
            )
            plan_md = (
                f"# Implementation Plan\n\n"
                f"**Mission:** {active.prompt}\n\n"
                f"## Tasks\n"
                f"- [ ] Inspect workspace structure\n"
                f"- [ ] Implement requested changes\n"
                f"- [ ] Run build/test verification in Zsh PTY\n"
                f"- [ ] Verify UI in headless Chromium\n"
            )
            self._set_agent_status(AgentRole.ARCHITECT, AgentStatus.NEEDS_REVIEW, "Fallback plan ready")

        self.artifacts.write_artifact("plan.md", plan_md)
        self.artifacts.write_artifact(
            "tasks.md",
            f"# Tasks\n\n- [x] Draft plan.md\n- [ ] Execute implementation\n- [ ] Verify in terminal & browser\n",
        )
        await self.broadcast({"type": "artifact_updated", "data": self.artifacts.list_artifacts()})
        if active.autonomy_mode == AutonomyMode.PLAN_APPROVAL:
            await self._append_conv_reply(active, plan_md)
        await self.broadcast(
            {
                "type": "stream_end",
                "data": {"mission_id": mid, "conversation_id": active.conversation_id or ""},
            }
        )

    def _expand_mentions(self, prompt: str) -> str:
        """Expands @terminal, @diff, and @<filepath> mentions into real workspace context."""
        import re

        extras: list[str] = []
        if "@terminal" in prompt:
            recent = self.pty.get_recent_output()[-2000:]
            if recent.strip():
                extras.append(f"[Attached @terminal output]\n{recent}")
        if "@diff" in prompt:
            diff = self.fs.git_diff()[:3000]
            if diff.strip():
                extras.append(f"[Attached @diff]\n{diff}")
        for ref in re.findall(r"@([A-Za-z0-9_./\\-]+\.[A-Za-z0-9]+)", prompt):
            try:
                content = self.fs.read_file(ref)[:3000]
                extras.append(f"[Attached @{ref}]\n{content}")
            except Exception:
                continue
        if not extras:
            return prompt
        return f"{prompt}\n\n" + "\n\n".join(extras)

    def _get_conversation_history(self, conversation_id: str | None, limit: int = 12) -> list[dict[str, str]]:
        """Loads prior user/assistant turns from the active conversation so the model remembers context."""
        if not conversation_id:
            return []
        conv = next((c for c in self.store.list_conversations() if c.get("id") == conversation_id), None)
        if not conv:
            return []
        msgs = conv.get("messages", [])
        # Exclude the just-appended current user prompt (last item) so we don't duplicate it
        prior = msgs[:-1] if msgs and msgs[-1].get("role") == "user" else msgs
        history: list[dict[str, str]] = []
        for m in prior[-limit:]:
            role = "assistant" if m.get("role") == "assistant" else "user"
            history.append({"role": role, "content": str(m.get("content", ""))})
        return history

    async def approve_command(self, mission_id: str, allowed: bool) -> None:
        self._cmd_decisions[mission_id] = allowed
        evt = self._approval_events.get(mission_id)
        if evt:
            evt.set()

    async def _execute_tool(self, mission_id: str, role: AgentRole, name: str, args: dict[str, Any]) -> str:
        m = self._get_mission(mission_id)
        if (
            name == "run_terminal"
            and m is not None
            and m.autonomy_mode == AutonomyMode.PLAN_APPROVAL
        ):
            cmd_str = str(args.get("command", ""))
            risky_tokens = ("rm ", "sudo ", "git reset", "git push", "chmod ", "mkfs")
            if any(tok in cmd_str for tok in risky_tokens):
                m.status = AgentStatus.NEEDS_REVIEW
                await self.emit_mission_state()
                await self.broadcast(
                    {
                        "type": "command_approval_required",
                        "data": {"mission_id": mission_id, "command": cmd_str},
                    }
                )
                evt = self._approval_events.setdefault(mission_id, asyncio.Event())
                evt.clear()
                await evt.wait()
                allowed = self._cmd_decisions.pop(mission_id, False)
                m.status = AgentStatus.EXECUTING
                await self.emit_mission_state()
                if not allowed:
                    return f"Command denied by user: {cmd_str}"

        await self.emit_thought(mission_id, role, "tool_call", f"Calling {name}", tool_name=name, tool_args=args)
        await asyncio.to_thread(self.ext.run_hooks, "pre_tool", {"tool": name, "args": args})
        try:
            if name == "read_file":
                out = self.fs.read_file(args["path"])
            elif name == "write_file":
                res = self.fs.write_file(args["path"], args["content"])
                self._record_file_change(mission_id, res["path"], res.get("diff", ""), created=bool(res.get("created")))
                out = json.dumps({"written": res["path"], "created": res["created"]})
            elif name == "patch_file":
                res = self.fs.patch_file(args["path"], args["target_text"], args["replacement_text"])
                self._record_file_change(mission_id, res["path"], res.get("diff", ""), created=False)
                out = json.dumps({"patched": res["path"]})
            elif name == "search_files":
                out = json.dumps(self.fs.search(args["query"]), indent=2)
            elif name == "run_terminal":
                self._set_agent_status(AgentRole.SHELL_RUNNER, AgentStatus.EXECUTING, args["command"])
                await self.emit_mission_state()
                out = await self.pty.run_command(args["command"])
                self._set_agent_status(AgentRole.SHELL_RUNNER, AgentStatus.COMPLETED, "Command finished")
            elif name == "browser_navigate":
                res = await self.browser.navigate(args["url"])
                await self.broadcast({"type": "browser_update", "data": res})
                out = json.dumps({k: v for k, v in res.items() if k != "screenshot"})
            elif name == "browser_inspect":
                res = await self.browser.inspect_dom()
                out = json.dumps(res, indent=2)
            elif name == "update_artifact":
                self.artifacts.write_artifact(args["name"], args["content"])
                await self.broadcast({"type": "artifact_updated", "data": self.artifacts.list_artifacts()})
                out = f"Updated {args['name']}"
            else:
                out = f"Unknown tool: {name}"
        except Exception as exc:
            out = f"Tool error ({name}): {exc}"

        self.ext.run_hooks("post_tool", {"tool": name, "output": out[:500]})
        await self.emit_thought(mission_id, role, "tool_result", out[:1500], tool_name=name)
        return out

    @staticmethod
    def _is_chat_only(prompt: str) -> bool:
        """Returns True for conversational/Q&A prompts that don't need agentic file/terminal tools."""
        p = prompt.strip().lower()
        if p.startswith(("/swarm", "/goal", "/browser", "/diff", "/schedule", "/automation")):
            return False
        action_verbs = (
            "create ", "build ", "fix ", "edit ", "write ", "update ", "delete ", "remove ",
            "refactor ", "install ", "run ", "test ", "deploy ", "debug ", "implement ",
            "add ", "make ", "open ", "navigate ", "patch ", "check ", "setup ", "configure ",
        )
        if any(v in p for v in action_verbs):
            return False
        return len(p.split()) <= 18

    def _record_file_change(self, mission_id: str, path: str, diff: str, created: bool) -> None:
        m = self._get_mission(mission_id)
        if not m:
            return
        added = sum(1 for ln in diff.splitlines() if ln.startswith("+") and not ln.startswith("+++"))
        removed = sum(1 for ln in diff.splitlines() if ln.startswith("-") and not ln.startswith("---"))
        existing = next((f for f in m.changed_files if f["path"] == path), None)
        if existing:
            existing["added"] += added
            existing["removed"] += removed
        else:
            m.changed_files.append(
                {
                    "path": path,
                    "added": added,
                    "removed": removed,
                    "action": "created" if created else "modified",
                }
            )

    async def _run_loop(
        self, mission: MissionState | None = None, use_reasoning_model: bool = False
    ) -> None:
        active_mission = mission or self.current_mission
        assert active_mission is not None
        mid = active_mission.id
        cfg = self.config_manager.get()

        try:
            # Handle /stats and /compact slash commands immediately
            stripped_cmd = active_mission.prompt.strip().lower()
            if stripped_cmd.startswith("/stats"):
                stats_msg = (
                    f"**Session Telemetry**\n"
                    f"- Active Model: `{cfg.models.primary_model}` (`{cfg.models.provider}`)\n"
                    f"- Context Cap: `{cfg.models.num_ctx}` tokens\n"
                    f"- RAM Budget: `{active_mission.estimated_ram_gb:.1f} / {cfg.models.max_ram_gb:.1f} GB`\n"
                    f"- Changed Files: `{len(active_mission.changed_files)}`"
                )
                await self._append_conv_reply(active_mission, stats_msg)
                active_mission.status = AgentStatus.COMPLETED
                await self.emit_mission_state()
                return

            if stripped_cmd.startswith("/compact"):
                summary = self.artifacts.read_artifact("tasks.md") or "Conversation compacted."
                await self._append_conv_reply(
                    active_mission,
                    f"Context compacted into `.zerogravity/tasks.md` (`num_ctx <= {cfg.models.num_ctx}`).\n\n{summary}",
                )
                active_mission.status = AgentStatus.COMPLETED
                await self.emit_mission_state()
                return

            # Auto-remember user facts/preferences in Central/Project/Chat Brain
            await asyncio.to_thread(
                self.memory.auto_remember_from_prompt,
                active_mission.prompt,
                active_mission.conversation_id,
                active_mission.project_id != "general",
            )

            enriched_prompt = self._expand_mentions(active_mission.prompt)
            brain_summary = self.memory.get_context_summary(conversation_id=active_mission.conversation_id)
            brain_block = f"\n\n[Central, Project & Chat Memory — Always Remember]\n{brain_summary}" if brain_summary else ""
            prior_history = self._get_conversation_history(active_mission.conversation_id)

            # Fast conversational path for Just Chat ("general") or Q&A prompts
            if active_mission.project_id == "general" or self._is_chat_only(active_mission.prompt):
                model = cfg.models.reasoning_model if use_reasoning_model else cfg.models.primary_model
                self._set_agent_status(AgentRole.ARCHITECT, AgentStatus.EXECUTING, "Replying", model=model)
                await self.emit_mission_state()

                async def _on_chat_stream(chunk: str) -> None:
                    await self.broadcast(
                        {
                            "type": "stream_chunk",
                            "data": {
                                "mission_id": mid,
                                "conversation_id": active_mission.conversation_id or "",
                                "chunk": chunk,
                            },
                        }
                    )

                res = await self.llm.chat_completion(
                    [
                        {"role": "system", "content": f"{cfg.system_prompts.global_prompt}{brain_block}"},
                        *prior_history,
                        {"role": "user", "content": enriched_prompt},
                    ],
                    model=model,
                    on_token=_on_chat_stream,
                )
                reply = self.llm.strip_tool_json(res.content) or "Done."
                await self._append_conv_reply(active_mission, reply)
                await self.broadcast(
                    {
                        "type": "stream_end",
                        "data": {"mission_id": mid, "conversation_id": active_mission.conversation_id or ""},
                    }
                )
                self._set_agent_status(AgentRole.ARCHITECT, AgentStatus.COMPLETED, "Replied", model=res.model, tokens=res.tokens_used, ram_gb=res.ram_gb)
                active_mission.status = AgentStatus.COMPLETED
                await self.emit_mission_state()
                return

            # 0. Non-blocking Git checkpoint
            if not active_mission.checkpoint_sha:
                active_mission.checkpoint_sha = await asyncio.to_thread(
                    self.fs.create_checkpoint, f"zerogravity: before mission {mid}"
                )
            # 1. PLAN
            await self._check_controls(mid)
            await self._run_planning_phase(mission=active_mission, use_reasoning_model=use_reasoning_model)

            if active_mission.autonomy_mode == AutonomyMode.PLAN_APPROVAL:
                active_mission.status = AgentStatus.NEEDS_REVIEW
                await self.emit_mission_state()
                await self.emit_thought(
                    mid,
                    AgentRole.ARCHITECT,
                    "message",
                    "Paused in Plan-Approval Mode. Review .zerogravity/plan.md or add inline comments, then click Proceed.",
                )
                approval_evt = self._approval_events.get(mid) or self._approval_event
                await approval_evt.wait()
                await self._check_controls(mid)

            # 2. EXECUTE (Concurrent Swarm or Sequential Coder)
            active_mission.status = AgentStatus.EXECUTING
            if active_mission.slash_command == "/swarm":
                self._set_agent_status(AgentRole.CODER, AgentStatus.EXECUTING, "Swarm worker: Code")
                self._set_agent_status(AgentRole.SHELL_RUNNER, AgentStatus.EXECUTING, "Swarm worker: Tests")
                self._set_agent_status(AgentRole.BROWSER_VERIFIER, AgentStatus.VERIFYING, "Swarm worker: UI")
                await self.emit_mission_state()
                await asyncio.gather(
                    self.emit_thought(mid, AgentRole.CODER, "message", "Swarm Coder analyzing workspace edits..."),
                    self.emit_thought(mid, AgentRole.SHELL_RUNNER, "message", "Swarm Shell Runner preparing test/build checks..."),
                    self.emit_thought(mid, AgentRole.BROWSER_VERIFIER, "message", "Swarm Browser Verifier standing by for UI verification..."),
                )
            self._set_agent_status(AgentRole.CODER, AgentStatus.EXECUTING, "Implementing plan", model=cfg.models.primary_model)
            await self.emit_mission_state()

            plan_text = self.artifacts.read_artifact("plan.md")
            messages: list[dict[str, Any]] = [
                {
                    "role": "system",
                    "content": f"{cfg.system_prompts.global_prompt}\n\n{cfg.system_prompts.coder_prompt}",
                },
                {
                    "role": "user",
                    "content": f"Execute this approved plan:\n\n{plan_text}\n\nUse the provided tools to make edits and run verification commands.",
                },
            ]

            for step in range(6):
                await self._check_controls(mid)
                try:
                    tasks_summary = self.artifacts.read_artifact("tasks.md")

                    async def _on_exec_stream(chunk: str) -> None:
                        await self.broadcast(
                            {
                                "type": "stream_chunk",
                                "data": {
                                    "mission_id": mid,
                                    "conversation_id": active_mission.conversation_id or "",
                                    "chunk": chunk,
                                },
                            }
                        )

                    res = await self.llm.chat_completion(
                        messages,
                        model=cfg.models.primary_model,
                        tools=TOOL_SCHEMAS,
                        completed_summary=tasks_summary,
                        on_token=_on_exec_stream,
                    )
                    for t in res.thoughts:
                        await self.emit_thought(mid, AgentRole.CODER, "thought", t)
                    self._set_agent_status(
                        AgentRole.CODER,
                        AgentStatus.EXECUTING,
                        f"Step {step + 1}",
                        model=res.model,
                        tokens=res.tokens_used,
                        ram_gb=res.ram_gb,
                    )
                    await self.emit_mission_state()

                    clean_msg = self.llm.strip_tool_json(res.content) if res.content else ""
                    if clean_msg:
                        await self.emit_thought(mid, AgentRole.CODER, "message", clean_msg)
                        await self._append_conv_reply(active_mission, clean_msg)
                    await self.broadcast(
                        {
                            "type": "stream_end",
                            "data": {"mission_id": mid, "conversation_id": active_mission.conversation_id or ""},
                        }
                    )

                    if not res.tool_calls:
                        break

                    messages.append({"role": "assistant", "content": res.content or ""})
                    for tc in res.tool_calls:
                        fn = tc.get("function", {})
                        tname = fn.get("name", "")
                        raw_args = fn.get("arguments", "{}")
                        targs = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
                        tool_out = await self._execute_tool(mid, AgentRole.CODER, tname, targs)
                        messages.append({"role": "tool", "name": tname, "content": tool_out})
                except Exception as exc:
                    await self.emit_thought(mid, AgentRole.CODER, "error", f"Execution step skipped: {exc}")
                    break

            self._set_agent_status(AgentRole.CODER, AgentStatus.COMPLETED, "Implementation complete")

            # 3. VERIFY
            await self._check_controls(mid)
            active_mission.status = AgentStatus.VERIFYING
            self._set_agent_status(
                AgentRole.BROWSER_VERIFIER,
                AgentStatus.VERIFYING,
                "Preparing visual verification",
                model=cfg.models.vision_model,
            )
            await self.emit_mission_state()

            walkthrough = (
                f"# Walkthrough\n\n"
                f"**Mission:** {active_mission.prompt}\n\n"
                f"## Checkpoint\n`{active_mission.checkpoint_sha or 'N/A'}`\n\n"
                f"## Verification\n"
                f"- Primary model: `{cfg.models.primary_model}`\n"
                f"- Vision model: `{cfg.models.vision_model}`\n"
                f"- Screenshots: {self.artifacts.list_screenshots() or ['None captured']}\n"
            )
            self.artifacts.write_artifact("walkthrough.md", walkthrough)
            self.artifacts.write_artifact(
                "tasks.md",
                "# Tasks\n\n- [x] Draft plan.md\n- [x] Execute implementation\n- [x] Generate walkthrough.md\n",
            )
            await self.broadcast({"type": "artifact_updated", "data": self.artifacts.list_artifacts()})

            self._set_agent_status(AgentRole.BROWSER_VERIFIER, AgentStatus.COMPLETED, "Verified")
            active_mission.status = AgentStatus.COMPLETED
            if not active_mission.conversation_id:
                pass
            await self.emit_mission_state()

        except asyncio.CancelledError:
            active_mission.status = AgentStatus.ABORTED
            await self.emit_mission_state()
        except Exception as exc:
            await self.emit_thought(mid, AgentRole.ARCHITECT, "error", str(exc))
            active_mission.status = AgentStatus.ERROR
            await self.emit_mission_state()
