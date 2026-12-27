# ZeroGravity — Local Autonomous Agentic IDE & Multi-Agent Workspace

**ZeroGravity** is a 100% local, offline-capable, Zero Data Retention (ZDR) autonomous AI development workspace for macOS Apple Silicon (16 GB Unified RAM), built with **Tauri v2 + React/TypeScript** and a **Python FastAPI + WebSocket** multi-agent runtime.

---

## Features

- **Dual-Surface Experience (`Cmd+E` / `Open IDE`):**
  - **Agent Manager:** Sidebar with **Just Chat** (standalone Q&A without a workspace) and **Projects (Folder)** (native macOS Finder folder selector, delete project, nested conversations), centered streaming conversation thread with **Copy + human timestamps**, compact `Calling <tool>` pills, and a **`N files changed +X -Y [Review]`** summary card.
  - **Workbench IDE:** File Explorer, Ripgrep Search, Git Source Control, **Monaco Editor** (`Cmd+I` inline AI edit), **Shared Zsh PTY Terminal** (single persistent session accessible from both Agent Manager and IDE), **Playwright Chromium Live Browser**, and **Agent Side Panel (`Cmd+L`)**.
- **Multi-Provider API & Live Model Sync (`Settings` / `Cmd+,`):**
  - Supports **Ollama (Local)**, **OpenAI**, **Anthropic (Claude)**, **Google Gemini**, **OpenRouter**, **Groq**, **Mistral AI**, **DeepSeek**, **xAI (Grok)**, and **LM Studio / Custom OpenAI-compatible** endpoints with **Test & Sync Models** (`POST /api/providers/sync`).
- **Plugins & MCP Manager:**
  - Add, toggle, delete, and live-inspect **MCP Servers** (`stdio` / `SSE`), create local **Skills (`SKILL.md`)**, and inspect `rules.md` + `hooks.json` lifecycle hooks.
- **16 GB Unified RAM Orchestration:**
  - Single-model memory swapper (`keep_alive: "5m"`, explicit eviction via `keep_alive: 0` when swapping models) and rolling context compression capped at `num_ctx: 8192` to stay under **11.5 GB**.
- **Verifiable Artifacts & Rollback:**
  - Generates `.zerogravity/plan.md`, `tasks.md`, `walkthrough.md`, and screenshots with inline line commenting and 1-click Git checkpoint rollback.

---

## Quick Start (macOS, Linux & Windows)

### macOS & Linux
```bash
chmod +x scripts/setup.sh
./scripts/setup.sh
```

### Windows (PowerShell)
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\scripts\setup.ps1
```

### Run Backend + Desktop App

```bash
# Terminal 1: FastAPI + WebSocket backend (macOS / Linux)
cd backend && source .venv/bin/activate && uvicorn app.main:app --host 127.0.0.1 --port 8766

# Terminal 1 (Windows PowerShell)
cd backend; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8766

# Terminal 2: Tauri v2 desktop app (all platforms)
cd frontend && npm run tauri dev
```

---

## Configuration (`~/.zerogravity/config.yaml`)

Edit via the **Settings** modal (`Cmd+,`) or `~/.zerogravity/config.yaml`:
- **`autonomy_mode`**: `plan_approval` (Review), `full_auto` (Turbo), or `strict`.
- **`models`**: Provider selection, API base URLs, API keys, synced models, and `num_ctx` (hard-capped at `8192`).
- **`system_prompts`**: Customize `global_prompt`, `architect_prompt`, `coder_prompt`, `browser_verifier_prompt`, and `shell_runner_prompt`.
- **`mcp_servers`**: Attach local `stdio` or `sse` MCP servers.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Cmd + E` | Switch between **Agent Manager** and **Workbench IDE** |
| `Cmd + Shift + P` | Open **Command Palette** |
| `Cmd + ,` | Open **Settings (API Providers & Prompts)** |
| `Cmd + L` | Toggle **Agent Side Panel** in IDE |
| `Cmd + J` | Toggle **Terminal** panel in IDE |
| `Cmd + I` | **Inline AI Edit** in Monaco Editor |
| `Cmd + Shift + Esc` | **Emergency Stop** active mission |
