import React, { useEffect, useState } from "react";
import {
  BookOpen,
  FileCode2,
  Plug,
  Plus,
  Power,
  RefreshCw,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { api } from "../api";
import type { ExtensionsData, MCPServerConfig, ZeroGravityConfig } from "../types";

interface Props {
  open: boolean;
  config: ZeroGravityConfig | null;
  onClose: () => void;
  onConfigUpdated: (cfg: ZeroGravityConfig) => void;
}

export const PluginsMCPModal: React.FC<Props> = ({
  open,
  config,
  onClose,
  onConfigUpdated,
}) => {
  const [tab, setTab] = useState<"mcp" | "skills" | "rules">("mcp");
  const [servers, setServers] = useState<MCPServerConfig[]>(config?.mcp_servers || []);
  const [extensions, setExtensions] = useState<ExtensionsData>({
    skills: [],
    rules: "",
    hooks: [],
  });
  const [inspectedTools, setInspectedTools] = useState<Record<string, Array<{ name: string; description?: string }>>>({});
  const [inspectError, setInspectError] = useState<Record<string, string>>({});
  const [inspecting, setInspecting] = useState<string | null>(null);

  // Add MCP server form
  const [name, setName] = useState("");
  const [transport, setTransport] = useState<"stdio" | "sse">("stdio");
  const [command, setCommand] = useState("npx");
  const [argsText, setArgsText] = useState("-y @modelcontextprotocol/server-filesystem .");
  const [url, setUrl] = useState("http://127.0.0.1:9000/mcp");

  // Add Skill form
  const [skillName, setSkillName] = useState("");
  const [skillContent, setSkillContent] = useState("");

  useEffect(() => {
    if (!open) return;
    setServers(config?.mcp_servers || []);
    api.getExtensions().then(setExtensions).catch(() => {});
  }, [open, config]);

  if (!open) return null;

  const syncConfigServers = (nextServers: MCPServerConfig[]) => {
    setServers(nextServers);
    if (config) {
      onConfigUpdated({ ...config, mcp_servers: nextServers });
    }
  };

  const handleAddServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const res = await api.addMCPServer({
      name: name.trim(),
      transport,
      command: transport === "stdio" ? command.trim() : undefined,
      args: transport === "stdio" ? argsText.trim().split(/\s+/).filter(Boolean) : [],
      url: transport === "sse" ? url.trim() : undefined,
      enabled: true,
    });
    if (res.servers) syncConfigServers(res.servers);
    setName("");
  };

  const handleToggle = async (srvName: string) => {
    const res = await api.toggleMCPServer(srvName);
    if (res.servers) syncConfigServers(res.servers);
  };

  const handleDelete = async (srvName: string) => {
    const res = await api.deleteMCPServer(srvName);
    if (res.servers) syncConfigServers(res.servers);
  };

  const handleInspectTools = async (srvName: string) => {
    setInspecting(srvName);
    setInspectError((p) => ({ ...p, [srvName]: "" }));
    try {
      const res = await api.listMCPTools(srvName);
      if (res.detail) {
        setInspectError((p) => ({ ...p, [srvName]: res.detail }));
      } else {
        setInspectedTools((p) => ({ ...p, [srvName]: res.tools || [] }));
      }
    } catch (err) {
      setInspectError((p) => ({ ...p, [srvName]: String(err) }));
    } finally {
      setInspecting(null);
    }
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim()) return;
    const res = await api.createSkill(
      skillName.trim(),
      skillContent.trim() || `# ${skillName.trim()}\n\nDomain instructions.\n`
    );
    if (res.skills) setExtensions((p) => ({ ...p, skills: res.skills }));
    setSkillName("");
    setSkillContent("");
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-[820px] max-w-full h-[560px] rounded-2xl bg-[#181818] border border-white/[0.1] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-12 px-5 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="text-sm font-semibold text-gray-100">Plugins & MCP</span>
            <div className="flex items-center gap-1 bg-[#111111] p-0.5 rounded-lg border border-white/[0.06] text-xs">
              {(
                [
                  ["mcp", `MCP Servers (${servers.length})`, Plug],
                  ["skills", `Skills (${extensions.skills.length})`, BookOpen],
                  ["rules", "Rules & Hooks", FileCode2],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 transition ${
                    tab === id
                      ? "bg-[#262626] text-gray-100 font-medium"
                      : "text-gray-400 hover:text-gray-200"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/[0.08] text-gray-400 hover:text-gray-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 bg-[#111111] space-y-5">
          {tab === "mcp" && (
            <>
              <form
                onSubmit={handleAddServer}
                className="p-4 rounded-xl bg-[#181818] border border-white/[0.08] space-y-3"
              >
                <div className="text-xs font-semibold text-gray-200">
                  Add Local MCP Server (stdio / SSE)
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Server name (e.g. sqlite)"
                    className="bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-gray-100"
                  />
                  <select
                    value={transport}
                    onChange={(e) => setTransport(e.target.value as "stdio" | "sse")}
                    className="bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-gray-200"
                  >
                    <option value="stdio">stdio (local process)</option>
                    <option value="sse">SSE (HTTP endpoint)</option>
                  </select>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-gray-200 text-black font-semibold flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Server
                  </button>
                </div>

                {transport === "stdio" ? (
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <input
                      value={command}
                      onChange={(e) => setCommand(e.target.value)}
                      placeholder="Command (e.g. npx)"
                      className="bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 font-mono text-gray-100"
                    />
                    <input
                      value={argsText}
                      onChange={(e) => setArgsText(e.target.value)}
                      placeholder="Args (space-separated)"
                      className="col-span-2 bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 font-mono text-gray-100"
                    />
                  </div>
                ) : (
                  <input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="http://127.0.0.1:9000/mcp"
                    className="w-full bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 font-mono text-xs text-gray-100"
                  />
                )}
              </form>

              <div className="space-y-2">
                {servers.length === 0 ? (
                  <div className="p-6 rounded-xl bg-[#181818] border border-white/[0.06] text-center text-xs text-gray-500">
                    No MCP servers configured yet. Add one above to connect databases, APIs, or local tools.
                  </div>
                ) : (
                  servers.map((s) => (
                    <div
                      key={s.name}
                      className="p-3.5 rounded-xl bg-[#181818] border border-white/[0.08] space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-xs font-semibold text-gray-100 flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                s.enabled ? "bg-emerald-400" : "bg-gray-600"
                              }`}
                            />
                            {s.name}
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#111111] text-gray-400">
                              {s.transport}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-gray-500 mt-0.5">
                            {s.transport === "stdio"
                              ? `${s.command} ${(s.args || []).join(" ")}`
                              : s.url}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleInspectTools(s.name)}
                            disabled={!s.enabled || inspecting === s.name}
                            className="px-2.5 py-1 rounded-lg bg-[#111111] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-gray-200 flex items-center gap-1"
                          >
                            {inspecting === s.name ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <Wrench className="w-3 h-3 text-sky-400" />
                            )}
                            Inspect Tools
                          </button>
                          <button
                            onClick={() => handleToggle(s.name)}
                            className="p-1.5 rounded-lg bg-[#111111] hover:bg-white/[0.08] border border-white/[0.08] text-gray-300"
                            title={s.enabled ? "Disable" : "Enable"}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(s.name)}
                            className="p-1.5 rounded-lg bg-[#111111] hover:bg-red-500/20 border border-white/[0.08] text-gray-400 hover:text-red-400"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {inspectError[s.name] && (
                        <div className="text-[11px] font-mono text-red-400 bg-red-950/20 p-2 rounded">
                          {inspectError[s.name]}
                        </div>
                      )}

                      {inspectedTools[s.name] && (
                        <div className="pt-2 border-t border-white/[0.06] space-y-1">
                          <div className="text-[10px] font-mono uppercase text-gray-500">
                            Discovered Tools ({inspectedTools[s.name].length})
                          </div>
                          {inspectedTools[s.name].map((t) => (
                            <div key={t.name} className="text-xs font-mono text-gray-300">
                              • <span className="text-sky-300">{t.name}</span>
                              {t.description ? ` — ${t.description}` : ""}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {tab === "skills" && (
            <>
              <form
                onSubmit={handleAddSkill}
                className="p-4 rounded-xl bg-[#181818] border border-white/[0.08] space-y-2.5"
              >
                <div className="text-xs font-semibold text-gray-200">
                  Create Local Skill (~/.zerogravity/skills/&lt;name&gt;/SKILL.md)
                </div>
                <div className="flex gap-2">
                  <input
                    value={skillName}
                    onChange={(e) => setSkillName(e.target.value)}
                    placeholder="Skill name (e.g. fastapi-testing)"
                    className="flex-1 bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-gray-100"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-gray-200 text-black text-xs font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Create Skill
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={skillContent}
                  onChange={(e) => setSkillContent(e.target.value)}
                  placeholder="# Skill Instructions&#10;Describe rules, workflows, or patterns for agents..."
                  className="w-full bg-[#111111] border border-white/[0.08] rounded-lg p-2.5 text-xs font-mono text-gray-100"
                />
              </form>

              <div className="space-y-2">
                {extensions.skills.map((s) => (
                  <div
                    key={s.path}
                    className="p-3 rounded-xl bg-[#181818] border border-white/[0.08] space-y-1"
                  >
                    <div className="text-xs font-semibold font-mono text-sky-300">{s.name}</div>
                    <div className="text-[11px] font-mono text-gray-500">{s.path}</div>
                    <pre className="text-[11px] text-gray-300 whitespace-pre-wrap pt-1">
                      {s.preview}
                    </pre>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === "rules" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#181818] border border-white/[0.08] space-y-2">
                <div className="text-xs font-semibold text-gray-200">
                  Active Rules (~/.zerogravity/rules.md & .zerogravity/rules.md)
                </div>
                <pre className="text-xs font-mono text-gray-300 whitespace-pre-wrap">
                  {extensions.rules || "No rules.md files found yet."}
                </pre>
              </div>
              <div className="p-4 rounded-xl bg-[#181818] border border-white/[0.08] space-y-2">
                <div className="text-xs font-semibold text-gray-200">
                  Lifecycle Hooks (.zerogravity/hooks.json) · {extensions.hooks.length}
                </div>
                <pre className="text-xs font-mono text-gray-300 whitespace-pre-wrap">
                  {extensions.hooks.length
                    ? JSON.stringify(extensions.hooks, null, 2)
                    : "No lifecycle hooks configured."}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
