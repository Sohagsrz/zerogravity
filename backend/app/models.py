"""Pydantic schemas for ZeroGravity API, agents, tools, and WebSocket events."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Literal
from pydantic import BaseModel, Field


class AgentRole(str, Enum):
    ARCHITECT = "Architect/Planner"
    CODER = "Coder"
    BROWSER_VERIFIER = "Browser Verifier"
    SHELL_RUNNER = "Shell Runner"


class AgentStatus(str, Enum):
    IDLE = "Idle"
    PLANNING = "Planning"
    EXECUTING = "Executing"
    VERIFYING = "Verifying"
    NEEDS_REVIEW = "Needs Review"
    PAUSED = "Paused"
    COMPLETED = "Completed"
    ABORTED = "Aborted"
    ERROR = "Error"


class AutonomyMode(str, Enum):
    FULL_AUTO = "full_auto"        # Turbo Mode
    PLAN_APPROVAL = "plan_approval"  # Standard / Review Mode
    STRICT = "strict"              # Strict / Sandboxed Mode


class ModelConfig(BaseModel):
    provider: str = "ollama"
    ollama_base_url: str = "http://localhost:11434"
    primary_model: str = "qwen2.5-coder:7b"
    reasoning_model: str = "deepseek-coder-v2:latest"
    vision_model: str = "qwen3.5:latest"
    keep_alive: str = "5m"
    num_ctx: int = 8192
    max_ram_gb: float = 11.5
    temperature: float = 0.2
    provider_urls: dict[str, str] = Field(
        default_factory=lambda: {
            "ollama": "http://localhost:11434",
            "openai": "https://api.openai.com/v1",
            "anthropic": "https://api.anthropic.com/v1",
            "gemini": "https://generativelanguage.googleapis.com/v1beta",
            "openrouter": "https://openrouter.ai/api/v1",
            "groq": "https://api.groq.com/openai/v1",
            "mistral": "https://api.mistral.ai/v1",
            "deepseek": "https://api.deepseek.com/v1",
            "xai": "https://api.x.ai/v1",
            "custom": "http://localhost:1234/v1",
        }
    )
    api_keys: dict[str, str] = Field(default_factory=dict)
    synced_models: dict[str, list[str]] = Field(default_factory=dict)


class ProviderActionRequest(BaseModel):
    provider: str
    base_url: str | None = None
    api_key: str | None = None


class SystemPromptsConfig(BaseModel):
    global_prompt: str = (
        "You are ZeroGravity, a 100% local, offline autonomous software engineering agent "
        "running on Apple Silicon. You operate with full autonomy, zero telemetry, and "
        "strict adherence to user instructions. Always plan clearly, verify changes in the "
        "terminal and browser, and keep .zerogravity artifacts up to date."
    )
    architect_prompt: str = (
        "You are the Architect/Planner. Analyze the workspace, inspect existing files, "
        "and produce a concise, actionable .zerogravity/plan.md and .zerogravity/tasks.md."
    )
    coder_prompt: str = (
        "You are the Coder. Implement clean, minimal, well-structured code edits using "
        "filesystem_engine and verify builds via pty_terminal_runner."
    )
    browser_verifier_prompt: str = (
        "You are the Browser Verifier. Launch or navigate to the running web app, inspect "
        "DOM/console/network errors, capture screenshots, and verify UI correctness."
    )
    shell_runner_prompt: str = (
        "You are the Shell Runner. Execute build, test, lint, and dev server commands in "
        "the persistent Zsh PTY session and report exact outputs."
    )


class MCPServerConfig(BaseModel):
    name: str
    transport: Literal["stdio", "sse"] = "stdio"
    command: str | None = None
    args: list[str] = Field(default_factory=list)
    env: dict[str, str] = Field(default_factory=dict)
    url: str | None = None
    enabled: bool = True


class ZeroGravityConfig(BaseModel):
    setup_completed: bool = False
    workspace_path: str = "."
    autonomy_mode: AutonomyMode = AutonomyMode.PLAN_APPROVAL
    models: ModelConfig = Field(default_factory=ModelConfig)
    system_prompts: SystemPromptsConfig = Field(default_factory=SystemPromptsConfig)
    mcp_servers: list[MCPServerConfig] = Field(default_factory=list)


class MissionCreateRequest(BaseModel):
    prompt: str
    workspace_path: str | None = None
    project_id: str | None = None
    conversation_id: str | None = None
    autonomy_mode: AutonomyMode | None = None
    use_reasoning_model: bool = False


class ProjectCreateRequest(BaseModel):
    name: str
    path: str


class ConversationCreateRequest(BaseModel):
    project_id: str
    title: str = "New Conversation"


class PlanCommentRequest(BaseModel):
    artifact_name: str = "plan.md"
    line_number: int
    line_text: str = ""
    comment: str


class SubAgentState(BaseModel):
    id: str
    role: AgentRole
    status: AgentStatus = AgentStatus.IDLE
    current_task: str = ""
    active_model: str = ""
    tokens_used: int = 0
    ram_gb: float = 0.0
    updated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class MissionState(BaseModel):
    id: str
    prompt: str
    workspace_path: str
    project_id: str | None = None
    conversation_id: str | None = None
    autonomy_mode: AutonomyMode
    status: AgentStatus = AgentStatus.PLANNING
    slash_command: str | None = None
    parent_mission_id: str | None = None
    checkpoint_sha: str | None = None
    changed_files: list[dict[str, Any]] = Field(default_factory=list)
    agents: list[SubAgentState] = Field(default_factory=list)
    active_model: str = ""
    estimated_ram_gb: float = 0.0
    context_tokens: int = 0
    max_context_tokens: int = 8192
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class MemoryCreateRequest(BaseModel):
    title: str
    content: str
    tags: list[str] = Field(default_factory=list)
    scope: Literal["central", "project", "chat"] = "central"
    conversation_id: str | None = None


class InlineEditRequest(BaseModel):
    path: str
    instruction: str
    selected_text: str = ""


class ThoughtEvent(BaseModel):
    id: str
    mission_id: str
    agent_role: AgentRole
    kind: Literal["thought", "tool_call", "tool_result", "message", "error"]
    content: str
    tool_name: str | None = None
    tool_args: dict[str, Any] | None = None
    timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
