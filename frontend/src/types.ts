export type AgentRole =
  | "Architect/Planner"
  | "Coder"
  | "Browser Verifier"
  | "Shell Runner";

export type AgentStatus =
  | "Idle"
  | "Planning"
  | "Executing"
  | "Verifying"
  | "Needs Review"
  | "Paused"
  | "Completed"
  | "Aborted"
  | "Error";

export type AutonomyMode = "full_auto" | "plan_approval" | "strict";

export interface SubAgentState {
  id: string;
  role: AgentRole;
  status: AgentStatus;
  current_task: string;
  active_model: string;
  tokens_used: number;
  ram_gb: number;
  updated_at: string;
}

export interface MissionState {
  id: string;
  prompt: string;
  workspace_path: string;
  project_id?: string | null;
  conversation_id?: string | null;
  autonomy_mode: AutonomyMode;
  status: AgentStatus;
  slash_command?: string | null;
  parent_mission_id?: string | null;
  checkpoint_sha: string | null;
  changed_files?: Array<{ path: string; added: number; removed: number; action: string }>;
  agents: SubAgentState[];
  active_model: string;
  estimated_ram_gb: number;
  context_tokens: number;
  max_context_tokens: number;
  created_at: string;
}

export interface ThoughtEvent {
  id: string;
  mission_id: string;
  agent_role: AgentRole;
  kind: "thought" | "tool_call" | "tool_result" | "message" | "error";
  content: string;
  tool_name?: string | null;
  tool_args?: Record<string, unknown> | null;
  timestamp: string;
}

export interface MCPServerConfig {
  name: string;
  transport: "stdio" | "sse";
  command?: string | null;
  args: string[];
  env: Record<string, string>;
  url?: string | null;
  enabled: boolean;
}

export interface ZeroGravityConfig {
  setup_completed?: boolean;
  workspace_path: string;
  autonomy_mode: AutonomyMode;
  models: {
    provider: string;
    ollama_base_url: string;
    primary_model: string;
    reasoning_model: string;
    vision_model: string;
    keep_alive: string;
    num_ctx: number;
    max_ram_gb: number;
    temperature: number;
    provider_urls: Record<string, string>;
    api_keys: Record<string, string>;
    synced_models: Record<string, string[]>;
  };
  system_prompts: {
    global_prompt: string;
    architect_prompt: string;
    coder_prompt: string;
    browser_verifier_prompt: string;
    shell_runner_prompt: string;
  };
  mcp_servers: MCPServerConfig[];
}

export interface BrowserUpdate {
  url: string;
  status?: number | null;
  title?: string;
  screenshot?: { path: string; base64: string };
  console_logs: Array<{ type: string; text: string }>;
  network_errors: Array<{ url: string; failure: string }>;
}

export interface ArtifactComment {
  artifact_name: string;
  line_number: number;
  line_text: string;
  comment: string;
  timestamp: string;
}

export interface MemoryEntry {
  id: string;
  title: string;
  content: string;
  tags: string[];
  created_at: string;
}

export interface ExtensionsData {
  skills: Array<{ name: string; path: string; preview: string }>;
  rules: string;
  hooks: Array<{ name?: string; event?: string; command?: string }>;
}

export interface ProjectItem {
  id: string;
  name: string;
  path: string;
  created_at: string;
}

export interface ConversationMessage {
  id: string;
  role: string;
  content: string;
  mission_id?: string | null;
  timestamp: string;
}

export interface ConversationItem {
  id: string;
  project_id: string;
  title: string;
  messages: ConversationMessage[];
  mission_ids: string[];
  created_at: string;
  updated_at: string;
}
