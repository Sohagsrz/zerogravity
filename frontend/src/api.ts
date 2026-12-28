import type { AutonomyMode, MissionState, ZeroGravityConfig } from "./types";

const BASE = "http://127.0.0.1:8766";

export const api = {
  async getConfig(): Promise<ZeroGravityConfig> {
    const r = await fetch(`${BASE}/api/config`);
    return r.json();
  },
  async saveConfig(cfg: ZeroGravityConfig): Promise<ZeroGravityConfig> {
    const r = await fetch(`${BASE}/api/config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cfg),
    });
    return r.json();
  },
  async getSetupStatus(): Promise<{
    setup_completed: boolean;
    ollama_running: boolean;
    installed_models: string[];
    platform: string;
  }> {
    const r = await fetch(`${BASE}/api/setup/status`);
    return r.json();
  },
  async pullOllamaModel(model: string) {
    const r = await fetch(`${BASE}/api/providers/pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model }),
    });
    return r.json();
  },
  async stopPullOllamaModel(model: string) {
    const r = await fetch(`${BASE}/api/providers/pull/stop`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model }),
    });
    return r.json();
  },
  async listOllamaModels(): Promise<{
    ok: boolean;
    models: Array<{ name: string; size_gb: number; parameter_size: string; quantization: string }>;
    error?: string;
  }> {
    const r = await fetch(`${BASE}/api/providers/ollama/models`);
    return r.json();
  },
  async deleteOllamaModel(name: string) {
    const r = await fetch(`${BASE}/api/providers/ollama/models/${encodeURIComponent(name)}`, {
      method: "DELETE",
    });
    return r.json();
  },
  async syncAllProviders() {
    const r = await fetch(`${BASE}/api/providers/sync-all`, { method: "POST" });
    return r.json();
  },
  async syncProvider(payload: {
    provider: string;
    base_url?: string;
    api_key?: string;
  }): Promise<{ ok: boolean; provider: string; models: string[]; latency_ms: number; error?: string }> {
    const r = await fetch(`${BASE}/api/providers/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return r.json();
  },
  async listFiles(): Promise<{ root: string; files: string[] }> {
    const r = await fetch(`${BASE}/api/files`);
    return r.json();
  },
  async readFile(path: string): Promise<{ path: string; content: string }> {
    const r = await fetch(`${BASE}/api/files/read?path=${encodeURIComponent(path)}`);
    return r.json();
  },
  async writeFile(path: string, content: string): Promise<unknown> {
    const r = await fetch(`${BASE}/api/files/write`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, content }),
    });
    return r.json();
  },
  async getGitDiff(): Promise<{ diff: string }> {
    const r = await fetch(`${BASE}/api/git/diff`);
    return r.json();
  },
  async getGitHunks(): Promise<{
    hunks: Array<{ id: string; file: string; header: string; body: string; patch: string }>;
  }> {
    const r = await fetch(`${BASE}/api/git/hunks`);
    return r.json();
  },
  async revertGitHunk(patch: string) {
    const r = await fetch(`${BASE}/api/git/hunks/revert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patch }),
    });
    return r.json();
  },
  async listAutomations() {
    const r = await fetch(`${BASE}/api/automations`);
    return r.json();
  },
  async createAutomation(payload: {
    name: string;
    prompt: string;
    interval_minutes: number;
    project_id?: string | null;
  }) {
    const r = await fetch(`${BASE}/api/automations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return r.json();
  },
  async toggleAutomation(id: string) {
    const r = await fetch(`${BASE}/api/automations/${encodeURIComponent(id)}/toggle`, {
      method: "POST",
    });
    return r.json();
  },
  async deleteAutomation(id: string) {
    const r = await fetch(`${BASE}/api/automations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    return r.json();
  },
  async getProblems(): Promise<{ problems: Array<{ file: string; message: string; severity: string }> }> {
    const r = await fetch(`${BASE}/api/problems`);
    return r.json();
  },
  async editorComplete(path: string, prefix: string): Promise<{ completion: string }> {
    const r = await fetch(`${BASE}/api/editor/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, prefix }),
    });
    return r.json();
  },
  async getGitBranch(): Promise<{ branch: string }> {
    const r = await fetch(`${BASE}/api/git/branch`);
    return r.json();
  },
  async searchWorkspace(q: string): Promise<{ query: string; matches: Array<{ file: string; line: number; text: string }> }> {
    const r = await fetch(`${BASE}/api/search?q=${encodeURIComponent(q)}`);
    return r.json();
  },
  async getArtifacts(): Promise<{
    artifacts: Record<string, string>;
    comments: Array<{ artifact_name: string; line_number: number; line_text: string; comment: string; timestamp: string }>;
    screenshots: string[];
  }> {
    const r = await fetch(`${BASE}/api/artifacts`);
    return r.json();
  },
  async addArtifactComment(payload: {
    artifact_name: string;
    line_number: number;
    line_text: string;
    comment: string;
  }) {
    const r = await fetch(`${BASE}/api/artifacts/comment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return r.json();
  },
  async startMission(payload: {
    prompt: string;
    workspace_path?: string;
    project_id?: string;
    conversation_id?: string;
    autonomy_mode?: AutonomyMode;
    use_reasoning_model?: boolean;
  }): Promise<MissionState> {
    const r = await fetch(`${BASE}/api/missions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return r.json();
  },
  async approveMission() {
    await fetch(`${BASE}/api/missions/approve`, { method: "POST" });
  },
  async decideCommand(missionId: string, allowed: boolean) {
    await fetch(`${BASE}/api/missions/${encodeURIComponent(missionId)}/command-decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowed }),
    });
  },
  async pauseMission() {
    await fetch(`${BASE}/api/missions/pause`, { method: "POST" });
  },
  async resumeMission() {
    await fetch(`${BASE}/api/missions/resume`, { method: "POST" });
  },
  async abortMission() {
    await fetch(`${BASE}/api/missions/abort`, { method: "POST" });
  },
  async rollbackMission(): Promise<{ rolled_back: boolean }> {
    const r = await fetch(`${BASE}/api/missions/rollback`, { method: "POST" });
    return r.json();
  },
  async browserNavigate(url: string) {
    const r = await fetch(`${BASE}/api/browser/navigate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    return r.json();
  },
  async listMissions(): Promise<{ missions: MissionState[] }> {
    const r = await fetch(`${BASE}/api/missions`);
    return r.json();
  },
  async forkMission(id: string): Promise<MissionState> {
    const r = await fetch(`${BASE}/api/missions/${id}/fork`, { method: "POST" });
    return r.json();
  },
  async listMemory(conversationId?: string | null) {
    const q = conversationId ? `?conversation_id=${encodeURIComponent(conversationId)}` : "";
    const r = await fetch(`${BASE}/api/memory${q}`);
    return r.json();
  },
  async addMemory(
    title: string,
    content: string,
    scope: "central" | "project" | "chat" = "central",
    conversation_id?: string | null
  ) {
    const r = await fetch(`${BASE}/api/memory`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, content, tags: [], scope, conversation_id }),
    });
    return r.json();
  },
  async deleteMemory(id: string) {
    const r = await fetch(`${BASE}/api/memory/${id}`, { method: "DELETE" });
    return r.json();
  },
  async getExtensions() {
    const r = await fetch(`${BASE}/api/extensions`);
    return r.json();
  },
  async addMCPServer(payload: {
    name: string;
    transport: "stdio" | "sse";
    command?: string;
    args?: string[];
    url?: string;
    enabled?: boolean;
  }) {
    const r = await fetch(`${BASE}/api/mcp/servers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return r.json();
  },
  async toggleMCPServer(name: string) {
    const r = await fetch(`${BASE}/api/mcp/servers/${encodeURIComponent(name)}/toggle`, {
      method: "POST",
    });
    return r.json();
  },
  async deleteMCPServer(name: string) {
    const r = await fetch(`${BASE}/api/mcp/servers/${encodeURIComponent(name)}`, {
      method: "DELETE",
    });
    return r.json();
  },
  async listMCPTools(name: string) {
    const r = await fetch(`${BASE}/api/mcp/tools/${encodeURIComponent(name)}`);
    return r.json();
  },
  async createSkill(name: string, content: string) {
    const r = await fetch(`${BASE}/api/extensions/skills`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, content }),
    });
    return r.json();
  },
  async inlineEdit(path: string, instruction: string, selected_text: string) {
    const r = await fetch(`${BASE}/api/editor/inline`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, instruction, selected_text }),
    });
    return r.json();
  },
  async listProjects() {
    const r = await fetch(`${BASE}/api/projects`);
    return r.json();
  },
  async addProject(name: string, path: string) {
    const r = await fetch(`${BASE}/api/projects`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, path }),
    });
    return r.json();
  },
  async activateProject(id: string) {
    const r = await fetch(`${BASE}/api/projects/${id}/activate`, { method: "POST" });
    return r.json();
  },
  async deleteProject(id: string) {
    const r = await fetch(`${BASE}/api/projects/${id}`, { method: "DELETE" });
    return r.json();
  },
  async pickProjectFolder(): Promise<{ path: string; name: string }> {
    const r = await fetch(`${BASE}/api/projects/pick-folder`, { method: "POST" });
    return r.json();
  },
  async listConversations(projectId?: string) {
    const q = projectId ? `?project_id=${encodeURIComponent(projectId)}` : "";
    const r = await fetch(`${BASE}/api/conversations${q}`);
    return r.json();
  },
  async createConversation(project_id: string, title = "New Conversation") {
    const r = await fetch(`${BASE}/api/conversations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_id, title }),
    });
    return r.json();
  },
  async deleteConversation(id: string) {
    const r = await fetch(`${BASE}/api/conversations/${id}`, { method: "DELETE" });
    return r.json();
  },
  async selectMission(id: string): Promise<MissionState> {
    const r = await fetch(`${BASE}/api/missions/${id}/select`, { method: "POST" });
    return r.json();
  },
  wsEventsUrl: "ws://127.0.0.1:8766/ws/events",
  wsPtyUrl: "ws://127.0.0.1:8766/ws/pty",
};
