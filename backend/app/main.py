"""ZeroGravity FastAPI + WebSocket backend entrypoint."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from .config import ConfigManager
from .models import (
    ConversationCreateRequest,
    InlineEditRequest,
    MemoryCreateRequest,
    MissionCreateRequest,
    PlanCommentRequest,
    ProjectCreateRequest,
    ProviderActionRequest,
    ZeroGravityConfig,
)
from .orchestrator import MissionOrchestrator
from .tools.automation_engine import AutomationEngine


class ConnectionManager:
    """Broadcasts real-time events to connected frontend WebSocket clients."""

    def __init__(self) -> None:
        self.clients: list[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.clients.append(ws)

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.clients:
            self.clients.remove(ws)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        for ws in list(self.clients):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


config_manager = ConfigManager()
ws_manager = ConnectionManager()
orchestrator = MissionOrchestrator(config_manager, ws_manager.broadcast)
automations = AutomationEngine()
active_pull_tasks: dict[str, asyncio.Task[None]] = {}

app = FastAPI(title="ZeroGravity Backend", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def start_automation_loop() -> None:
    async def _loop() -> None:
        while True:
            await asyncio.sleep(30)
            for job in automations.due_jobs():
                try:
                    await orchestrator.start_mission(
                        prompt=job["prompt"],
                        project_id=job.get("project_id"),
                    )
                except Exception:
                    pass

    asyncio.create_task(_loop())


@app.get("/health")
async def health() -> dict[str, Any]:
    running_models = await orchestrator.llm.get_running_models()
    return {
        "status": "ok",
        "workspace": str(orchestrator.workspace_root),
        "active_model": orchestrator.llm.active_model,
        "running_models": running_models,
    }


@app.get("/api/config")
async def get_config() -> ZeroGravityConfig:
    return config_manager.get()


@app.put("/api/config")
async def update_config(cfg: ZeroGravityConfig) -> ZeroGravityConfig:
    saved = config_manager.save(cfg)
    orchestrator.refresh_config()
    if cfg.workspace_path and Path(cfg.workspace_path).resolve() != orchestrator.workspace_root:
        orchestrator.switch_workspace(cfg.workspace_path)
    return saved


@app.get("/api/setup/status")
async def setup_status() -> dict[str, Any]:
    import sys
    import httpx

    cfg = config_manager.get()
    ollama_running = False
    installed_models: list[str] = []
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            r = await client.get(f"{cfg.models.ollama_base_url.rstrip('/')}/api/tags")
            if r.status_code == 200:
                ollama_running = True
                installed_models = [m["name"] for m in r.json().get("models", []) if m.get("name")]
    except Exception:
        pass
    return {
        "setup_completed": cfg.setup_completed,
        "ollama_running": ollama_running,
        "installed_models": installed_models,
        "platform": sys.platform,
    }


@app.post("/api/providers/pull")
async def pull_ollama_model(payload: dict[str, str]) -> dict[str, Any]:
    import httpx

    model_name = (payload.get("model") or "").strip()
    if not model_name:
        raise HTTPException(status_code=400, detail="Model name is required")
    cfg = config_manager.get()
    base = (cfg.models.provider_urls.get("ollama") or cfg.models.ollama_base_url).rstrip("/")

    async def _run_pull() -> None:
        try:
            async with httpx.AsyncClient(timeout=None) as client:
                async with client.stream(
                    "POST",
                    f"{base}/api/pull",
                    json={"name": model_name, "stream": True},
                ) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        if not line:
                            continue
                        try:
                            data = json.loads(line)
                        except json.JSONDecodeError:
                            continue
                        total = int(data.get("total") or 0)
                        completed = int(data.get("completed") or 0)
                        pct = round((completed / total) * 100, 1) if total > 0 else 0.0
                        await ws_manager.broadcast(
                            {
                                "type": "model_pull_progress",
                                "data": {
                                    "model": model_name,
                                    "status": data.get("status", "downloading"),
                                    "completed": completed,
                                    "total": total,
                                    "percent": pct,
                                },
                            }
                        )
            await ws_manager.broadcast(
                {
                    "type": "model_pull_progress",
                    "data": {
                        "model": model_name,
                        "status": "success",
                        "completed": 1,
                        "total": 1,
                        "percent": 100.0,
                    },
                }
            )
        except asyncio.CancelledError:
            await ws_manager.broadcast(
                {
                    "type": "model_pull_progress",
                    "data": {
                        "model": model_name,
                        "status": "paused",
                        "completed": 0,
                        "total": 0,
                        "percent": 0.0,
                    },
                }
            )
        except Exception as exc:
            await ws_manager.broadcast(
                {
                    "type": "model_pull_progress",
                    "data": {
                        "model": model_name,
                        "status": f"error: {exc}",
                        "completed": 0,
                        "total": 0,
                        "percent": 0.0,
                    },
                }
            )
        finally:
            active_pull_tasks.pop(model_name, None)

    prev = active_pull_tasks.get(model_name)
    if prev and not prev.done():
        prev.cancel()
    active_pull_tasks[model_name] = asyncio.create_task(_run_pull())
    return {"started": True, "model": model_name}


@app.post("/api/providers/pull/stop")
async def stop_ollama_pull(payload: dict[str, str]) -> dict[str, Any]:
    model_name = (payload.get("model") or "").strip()
    task = active_pull_tasks.get(model_name)
    if task and not task.done():
        task.cancel()
        return {"stopped": True, "model": model_name}
    return {"stopped": False, "model": model_name}


@app.get("/api/providers/ollama/models")
async def list_ollama_models() -> dict[str, Any]:
    import httpx

    cfg = config_manager.get()
    base = (cfg.models.provider_urls.get("ollama") or cfg.models.ollama_base_url).rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            r = await client.get(f"{base}/api/tags")
            r.raise_for_status()
            raw_models = r.json().get("models", [])
            models = [
                {
                    "name": m.get("name", ""),
                    "size_gb": round(float(m.get("size", 0)) / (1024**3), 2),
                    "parameter_size": (m.get("details") or {}).get("parameter_size", ""),
                    "quantization": (m.get("details") or {}).get("quantization_level", ""),
                }
                for m in raw_models
                if m.get("name")
            ]
            cfg.models.synced_models["ollama"] = sorted(m["name"] for m in models)
            config_manager.save(cfg)
            return {"ok": True, "models": models}
    except Exception as exc:
        return {"ok": False, "models": [], "error": str(exc)}


@app.delete("/api/providers/ollama/models/{model_name:path}")
async def delete_ollama_model(model_name: str) -> dict[str, Any]:
    import httpx

    cfg = config_manager.get()
    base = (cfg.models.provider_urls.get("ollama") or cfg.models.ollama_base_url).rstrip("/")
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.request("DELETE", f"{base}/api/delete", json={"name": model_name})
        if r.status_code not in (200, 204):
            raise HTTPException(status_code=r.status_code, detail=r.text)
    return await list_ollama_models()


@app.post("/api/providers/sync-all")
async def sync_all_providers() -> dict[str, Any]:
    cfg = config_manager.get()
    results: dict[str, Any] = {}
    for prov in list(cfg.models.provider_urls.keys()):
        has_key = bool(cfg.models.api_keys.get(prov))
        if prov in ("ollama", "custom") or has_key:
            res = await sync_provider_models(ProviderActionRequest(provider=prov))
            results[prov] = res
    return {"results": results, "config": config_manager.get().model_dump(mode="json")}


@app.post("/api/providers/sync")
async def sync_provider_models(req: ProviderActionRequest) -> dict[str, Any]:
    import time
    import httpx

    cfg = config_manager.get()
    provider = req.provider.lower()
    base_url = (req.base_url or cfg.models.provider_urls.get(provider) or "").rstrip("/")
    api_key = req.api_key if req.api_key is not None else cfg.models.api_keys.get(provider, "")
    t0 = time.perf_counter()
    models: list[str] = []

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            if provider == "ollama":
                r = await client.get(f"{base_url or cfg.models.ollama_base_url}/api/tags")
                r.raise_for_status()
                models = [m["name"] for m in r.json().get("models", []) if m.get("name")]
            elif provider == "anthropic":
                r = await client.get(
                    f"{base_url}/models",
                    headers={"x-api-key": api_key, "anthropic-version": "2023-06-01"},
                )
                r.raise_for_status()
                models = [m["id"] for m in r.json().get("data", []) if m.get("id")]
            elif provider == "gemini":
                r = await client.get(f"{base_url}/models?key={api_key}")
                r.raise_for_status()
                models = [
                    m["name"].replace("models/", "")
                    for m in r.json().get("models", [])
                    if m.get("name")
                ]
            else:
                headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
                r = await client.get(f"{base_url}/models", headers=headers)
                r.raise_for_status()
                models = [m["id"] for m in r.json().get("data", []) if m.get("id")]

        models = sorted(dict.fromkeys(models))
        cfg.models.provider_urls[provider] = base_url
        if req.api_key is not None:
            cfg.models.api_keys[provider] = req.api_key
        cfg.models.synced_models[provider] = models
        config_manager.save(cfg)
        orchestrator.refresh_config()
        latency_ms = int((time.perf_counter() - t0) * 1000)
        return {"ok": True, "provider": provider, "models": models, "latency_ms": latency_ms}
    except Exception as exc:
        latency_ms = int((time.perf_counter() - t0) * 1000)
        return {"ok": False, "provider": provider, "models": [], "latency_ms": latency_ms, "error": str(exc)}


@app.get("/api/files")
async def list_files(subdir: str = ".") -> dict[str, Any]:
    return {
        "root": str(orchestrator.workspace_root),
        "files": orchestrator.fs.list_files(subdir),
    }


@app.get("/api/files/read")
async def read_file(path: str) -> dict[str, Any]:
    try:
        return {"path": path, "content": orchestrator.fs.read_file(path)}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/files/write")
async def write_file(payload: dict[str, str]) -> dict[str, Any]:
    try:
        return orchestrator.fs.write_file(payload["path"], payload["content"])
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/git/diff")
async def git_diff() -> dict[str, str]:
    return {"diff": orchestrator.fs.git_diff()}


@app.get("/api/git/hunks")
async def git_hunks() -> dict[str, Any]:
    return {"hunks": orchestrator.fs.git_hunks()}


@app.post("/api/git/hunks/revert")
async def git_revert_hunk(payload: dict[str, str]) -> dict[str, Any]:
    ok = orchestrator.fs.revert_hunk(payload.get("patch", ""))
    return {"reverted": ok, "hunks": orchestrator.fs.git_hunks()}


@app.get("/api/automations")
async def list_automations() -> dict[str, Any]:
    return {"jobs": automations.list_jobs()}


@app.post("/api/automations")
async def create_automation(payload: dict[str, Any]) -> dict[str, Any]:
    job = automations.add_job(
        name=payload.get("name", "Scheduled Task"),
        prompt=payload.get("prompt", ""),
        interval_minutes=int(payload.get("interval_minutes", 60)),
        project_id=payload.get("project_id"),
    )
    return {"job": job, "jobs": automations.list_jobs()}


@app.post("/api/automations/{job_id}/toggle")
async def toggle_automation(job_id: str) -> dict[str, Any]:
    return {"jobs": automations.toggle_job(job_id)}


@app.delete("/api/automations/{job_id}")
async def delete_automation(job_id: str) -> dict[str, Any]:
    return {"jobs": automations.delete_job(job_id)}


@app.get("/api/problems")
async def check_problems() -> dict[str, Any]:
    import py_compile
    problems: list[dict[str, Any]] = []
    for rel in orchestrator.fs.list_files(".", max_entries=120):
        if rel.endswith(".py"):
            try:
                py_compile.compile(str(orchestrator.workspace_root / rel), doraise=True)
            except py_compile.PyCompileError as exc:
                problems.append({"file": rel, "message": str(exc.msg), "severity": "error"})
    return {"problems": problems}


@app.post("/api/editor/complete")
async def editor_complete(payload: dict[str, str]) -> dict[str, str]:
    cfg = config_manager.get()
    prefix = (payload.get("prefix") or "")[-1200:]
    path = payload.get("path") or "file"
    try:
        res = await orchestrator.llm.chat_completion(
            [
                {
                    "role": "system",
                    "content": "Complete the code naturally in 1-3 lines. Return ONLY the continuation code, no markdown fences or explanation.",
                },
                {"role": "user", "content": f"File: {path}\nCode before cursor:\n{prefix}"},
            ],
            model=cfg.models.primary_model,
        )
        return {"completion": res.content.strip()}
    except Exception:
        return {"completion": ""}


@app.get("/api/git/branch")
async def git_branch() -> dict[str, str]:
    import subprocess
    proc = subprocess.run(
        ["git", "rev-parse", "--abbrev-ref", "HEAD"],
        cwd=orchestrator.workspace_root,
        capture_output=True,
        text=True,
    )
    branch = proc.stdout.strip() if proc.returncode == 0 else "main"
    return {"branch": branch or "main"}


@app.get("/api/search")
async def search_workspace(q: str) -> dict[str, Any]:
    return {"query": q, "matches": orchestrator.fs.search(q)}


@app.get("/api/artifacts")
async def get_artifacts() -> dict[str, Any]:
    return {
        "artifacts": orchestrator.artifacts.list_artifacts(),
        "comments": orchestrator.artifacts.get_comments(),
        "screenshots": orchestrator.artifacts.list_screenshots(),
    }


@app.get("/api/artifacts/screenshot")
async def get_screenshot(path: str) -> FileResponse:
    target = (orchestrator.workspace_root / path).resolve()
    if not target.exists() or orchestrator.artifacts.screenshots_dir not in target.parents:
        raise HTTPException(status_code=404, detail="Screenshot not found")
    return FileResponse(target, media_type="image/png")


@app.post("/api/artifacts/comment")
async def add_artifact_comment(req: PlanCommentRequest) -> dict[str, Any]:
    entry = orchestrator.artifacts.add_comment(
        req.artifact_name, req.line_number, req.line_text, req.comment
    )
    await orchestrator.revise_plan_with_comments()
    return {"comment": entry, "artifacts": orchestrator.artifacts.list_artifacts()}


@app.get("/api/projects")
async def list_projects() -> dict[str, Any]:
    return {
        "active_workspace": str(orchestrator.workspace_root),
        "projects": orchestrator.store.list_projects(),
    }


@app.post("/api/projects")
async def add_project(req: ProjectCreateRequest) -> dict[str, Any]:
    proj = orchestrator.store.add_project(req.name, req.path)
    orchestrator.switch_workspace(proj["path"])
    return {"project": proj, "projects": orchestrator.store.list_projects()}


@app.post("/api/projects/{project_id}/activate")
async def activate_project(project_id: str) -> dict[str, Any]:
    proj = orchestrator.store.get_project(project_id)
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    orchestrator.switch_workspace(proj["path"])
    cfg = config_manager.get()
    cfg.workspace_path = proj["path"]
    config_manager.save(cfg)
    return {"project": proj, "artifacts": orchestrator.artifacts.list_artifacts()}


@app.delete("/api/projects/{project_id}")
async def delete_project(project_id: str) -> dict[str, Any]:
    deleted = orchestrator.store.delete_project(project_id)
    return {"deleted": deleted, "projects": orchestrator.store.list_projects()}


@app.post("/api/projects/pick-folder")
async def pick_project_folder() -> dict[str, Any]:
    import asyncio
    import shutil
    import subprocess
    import sys

    def _choose() -> str:
        if sys.platform == "darwin":
            proc = subprocess.run(
                ["osascript", "-e", 'POSIX path of (choose folder with prompt "Select Project Folder")'],
                capture_output=True,
                text=True,
            )
            return proc.stdout.strip() if proc.returncode == 0 else ""
        if sys.platform == "win32":
            ps_script = (
                "Add-Type -AssemblyName System.Windows.Forms; "
                "$d = New-Object System.Windows.Forms.FolderBrowserDialog; "
                "$d.Description = 'Select Project Folder'; "
                "if ($d.ShowDialog() -eq 'OK') { Write-Output $d.SelectedPath }"
            )
            proc = subprocess.run(
                ["powershell", "-NoProfile", "-Command", ps_script],
                capture_output=True,
                text=True,
            )
            return proc.stdout.strip() if proc.returncode == 0 else ""
        # Linux: zenity or kdialog
        if shutil.which("zenity"):
            proc = subprocess.run(
                ["zenity", "--file-selection", "--directory", "--title=Select Project Folder"],
                capture_output=True,
                text=True,
            )
            return proc.stdout.strip() if proc.returncode == 0 else ""
        if shutil.which("kdialog"):
            proc = subprocess.run(
                ["kdialog", "--getexistingdirectory", str(Path.home())],
                capture_output=True,
                text=True,
            )
            return proc.stdout.strip() if proc.returncode == 0 else ""
        return ""

    selected = await asyncio.to_thread(_choose)
    return {"path": selected, "name": Path(selected).name if selected else ""}


@app.get("/api/conversations")
async def list_conversations(project_id: str | None = None) -> dict[str, Any]:
    return {"conversations": orchestrator.store.list_conversations(project_id)}


@app.post("/api/conversations")
async def create_conversation(req: ConversationCreateRequest) -> dict[str, Any]:
    conv = orchestrator.store.create_conversation(req.project_id, req.title)
    return {"conversation": conv}


@app.delete("/api/conversations/{conv_id}")
async def delete_conversation(conv_id: str) -> dict[str, bool]:
    return {"deleted": orchestrator.store.delete_conversation(conv_id)}


@app.post("/api/missions")
async def create_mission(req: MissionCreateRequest) -> dict[str, Any]:
    mission = await orchestrator.start_mission(
        prompt=req.prompt,
        workspace_path=req.workspace_path,
        project_id=req.project_id,
        conversation_id=req.conversation_id,
        autonomy_mode=req.autonomy_mode,
        use_reasoning_model=req.use_reasoning_model,
    )
    return mission.model_dump(mode="json")


@app.post("/api/missions/{mission_id}/select")
async def select_mission(mission_id: str) -> dict[str, Any]:
    m = orchestrator._get_mission(mission_id)
    if not m:
        raise HTTPException(status_code=404, detail="Mission not found")
    orchestrator.current_mission = m
    return m.model_dump(mode="json")


@app.get("/api/missions")
async def list_missions() -> dict[str, Any]:
    return {"missions": [m.model_dump(mode="json") for m in orchestrator.missions]}


@app.post("/api/missions/{mission_id}/fork")
async def fork_mission(mission_id: str) -> dict[str, Any]:
    forked = await orchestrator.fork_mission(mission_id)
    if not forked:
        raise HTTPException(status_code=404, detail="Mission not found")
    return forked.model_dump(mode="json")


@app.get("/api/memory")
async def list_memory(conversation_id: str | None = None) -> dict[str, Any]:
    return {"entries": orchestrator.memory.list_entries(conversation_id=conversation_id)}


@app.post("/api/memory")
async def add_memory(req: MemoryCreateRequest) -> dict[str, Any]:
    return {
        "entry": orchestrator.memory.add_entry(
            req.title,
            req.content,
            req.tags,
            scope=req.scope,
            conversation_id=req.conversation_id,
        )
    }


@app.delete("/api/memory/{entry_id}")
async def delete_memory(entry_id: str) -> dict[str, bool]:
    return {"deleted": orchestrator.memory.delete_entry(entry_id)}


@app.get("/api/extensions")
async def get_extensions() -> dict[str, Any]:
    return {
        "skills": orchestrator.ext.list_skills(),
        "rules": orchestrator.ext.get_rules(),
        "hooks": orchestrator.ext.get_hooks(),
    }


@app.post("/api/editor/inline")
async def inline_edit(req: InlineEditRequest) -> dict[str, Any]:
    cfg = config_manager.get()
    messages = [
        {
            "role": "system",
            "content": f"{cfg.system_prompts.global_prompt}\nReturn ONLY the replacement code for the selection, no markdown fences.",
        },
        {
            "role": "user",
            "content": f"File: {req.path}\nInstruction: {req.instruction}\nSelected code:\n{req.selected_text}",
        },
    ]
    try:
        res = await orchestrator.llm.chat_completion(messages, model=cfg.models.primary_model)
        return {"suggestion": res.content}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/api/missions/current")
async def get_current_mission() -> dict[str, Any]:
    if not orchestrator.current_mission:
        return {"mission": None, "thoughts": []}
    return {
        "mission": orchestrator.current_mission.model_dump(mode="json"),
        "thoughts": [t.model_dump(mode="json") for t in orchestrator._thoughts],
    }


@app.post("/api/missions/approve")
async def approve_mission() -> dict[str, str]:
    await orchestrator.approve_plan()
    return {"status": "approved"}


@app.post("/api/missions/{mission_id}/command-decision")
async def mission_command_decision(mission_id: str, payload: dict[str, bool]) -> dict[str, Any]:
    allowed = bool(payload.get("allowed", False))
    await orchestrator.approve_command(mission_id, allowed)
    return {"mission_id": mission_id, "allowed": allowed}


@app.post("/api/missions/pause")
async def pause_mission() -> dict[str, str]:
    await orchestrator.pause()
    return {"status": "paused"}


@app.post("/api/missions/resume")
async def resume_mission() -> dict[str, str]:
    await orchestrator.resume()
    return {"status": "resumed"}


@app.post("/api/missions/abort")
async def abort_mission() -> dict[str, str]:
    await orchestrator.abort()
    return {"status": "aborted"}


@app.post("/api/missions/rollback")
async def rollback_mission() -> dict[str, Any]:
    ok = await orchestrator.rollback()
    return {"rolled_back": ok}


@app.post("/api/browser/navigate")
async def browser_navigate(payload: dict[str, str]) -> dict[str, Any]:
    try:
        res = await orchestrator.browser.navigate(payload["url"])
        await ws_manager.broadcast({"type": "browser_update", "data": res})
        return res
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/api/browser/inspect")
async def browser_inspect() -> dict[str, Any]:
    try:
        return await orchestrator.browser.inspect_dom()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/api/mcp/tools/{server_name}")
async def list_mcp_tools(server_name: str) -> dict[str, Any]:
    try:
        tools = await orchestrator.mcp.list_tools(server_name)
        return {"server": server_name, "tools": tools}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/mcp/servers")
async def add_mcp_server(payload: dict[str, Any]) -> dict[str, Any]:
    from .models import MCPServerConfig

    cfg = config_manager.get()
    srv = MCPServerConfig.model_validate(payload)
    cfg.mcp_servers = [s for s in cfg.mcp_servers if s.name != srv.name] + [srv]
    config_manager.save(cfg)
    orchestrator.refresh_config()
    return {"servers": [s.model_dump(mode="json") for s in cfg.mcp_servers]}


@app.post("/api/mcp/servers/{server_name}/toggle")
async def toggle_mcp_server(server_name: str) -> dict[str, Any]:
    cfg = config_manager.get()
    for s in cfg.mcp_servers:
        if s.name == server_name:
            s.enabled = not s.enabled
    config_manager.save(cfg)
    orchestrator.refresh_config()
    return {"servers": [s.model_dump(mode="json") for s in cfg.mcp_servers]}


@app.delete("/api/mcp/servers/{server_name}")
async def delete_mcp_server(server_name: str) -> dict[str, Any]:
    cfg = config_manager.get()
    cfg.mcp_servers = [s for s in cfg.mcp_servers if s.name != server_name]
    config_manager.save(cfg)
    orchestrator.refresh_config()
    return {"servers": [s.model_dump(mode="json") for s in cfg.mcp_servers]}


@app.post("/api/extensions/skills")
async def create_skill(payload: dict[str, str]) -> dict[str, Any]:
    name = (payload.get("name") or "").strip().replace(" ", "-").lower()
    content = payload.get("content") or f"# {name}\n\nInstructions for {name}.\n"
    if not name:
        raise HTTPException(status_code=400, detail="Skill name required")
    skill_dir = Path.home() / ".zerogravity" / "skills" / name
    skill_dir.mkdir(parents=True, exist_ok=True)
    (skill_dir / "SKILL.md").write_text(content, encoding="utf-8")
    return {"skills": orchestrator.ext.list_skills()}


@app.websocket("/ws/events")
async def ws_events(websocket: WebSocket) -> None:
    await ws_manager.connect(websocket)
    try:
        if orchestrator.current_mission:
            await websocket.send_json(
                {
                    "type": "mission_state",
                    "data": orchestrator.current_mission.model_dump(mode="json"),
                }
            )
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)


@app.websocket("/ws/pty")
async def ws_pty(websocket: WebSocket) -> None:
    await websocket.accept()
    loop = asyncio.get_running_loop()
    orchestrator.pty.start(loop=loop)

    async def send_output(chunk: str) -> None:
        await websocket.send_json({"type": "output", "data": chunk})

    orchestrator.pty.add_listener(send_output)
    recent = orchestrator.pty.get_recent_output()
    if recent:
        await websocket.send_json({"type": "output", "data": recent})

    try:
        while True:
            raw = await websocket.receive_text()
            msg = json.loads(raw)
            if msg.get("type") == "input":
                orchestrator.pty.write(msg.get("data", ""))
            elif msg.get("type") == "resize":
                orchestrator.pty.resize(int(msg.get("cols", 120)), int(msg.get("rows", 32)))
    except WebSocketDisconnect:
        pass
    finally:
        orchestrator.pty.remove_listener(send_output)
