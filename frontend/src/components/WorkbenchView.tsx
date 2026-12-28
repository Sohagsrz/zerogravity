import React, { useEffect, useState } from "react";
import Editor from "@monaco-editor/react";
import ReactMarkdown from "react-markdown";
import {
  Brain,
  ChevronDown,
  ChevronUp,
  FileCode,
  FolderTree,
  GitBranch,
  Globe,
  Plug,
  Save,
  Search,
  Settings,
  Sparkles,
  Terminal as TermIcon,
  X,
} from "lucide-react";
import { api } from "../api";
import type {
  BrowserUpdate,
  ExtensionsData,
  MemoryEntry,
  MissionState,
  ThoughtEvent,
  ZeroGravityConfig,
} from "../types";
import { TerminalPane } from "./TerminalPane";
import { BrowserPane } from "./BrowserPane";
import { PromptStudioPane } from "./PromptStudioPane";

type ActivityTab = "files" | "search" | "git" | "knowledge" | "mcp" | "studio";
type BottomTab = "terminal" | "problems" | "mcp_log";

interface OpenTab {
  id: string;
  label: string;
  kind: "file" | "browser" | "studio";
  content?: string;
  dirty?: boolean;
}

interface Props {
  config: ZeroGravityConfig | null;
  mission: MissionState | null;
  thoughts: ThoughtEvent[];
  artifacts: Record<string, string>;
  browserState: BrowserUpdate | null;
  showSidePanel: boolean;
  showBottomPanel: boolean;
  onToggleBottomPanel: () => void;
  onBrowserUpdate: (state: BrowserUpdate) => void;
  onSaveConfig: (cfg: ZeroGravityConfig) => Promise<void>;
  onStartMission: (prompt: string, useReasoning: boolean) => void;
  onApproveMission: () => void;
}

export const WorkbenchView: React.FC<Props> = ({
  config,
  mission,
  thoughts,
  artifacts,
  browserState,
  showSidePanel,
  showBottomPanel,
  onToggleBottomPanel,
  onBrowserUpdate,
  onSaveConfig,
  onStartMission,
  onApproveMission,
}) => {
  const [activity, setActivity] = useState<ActivityTab>("files");
  const [files, setFiles] = useState<string[]>([]);
  const [tabs, setTabs] = useState<OpenTab[]>([
    { id: "__browser__", label: "🌐 Live Browser", kind: "browser" },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>("__browser__");
  const [bottomTab, setBottomTab] = useState<BottomTab>("terminal");

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Array<{ file: string; line: number; text: string }>>([]);
  const [hunks, setHunks] = useState<Array<{ id: string; file: string; header: string; body: string; patch: string }>>([]);
  const [acceptedHunks, setAcceptedHunks] = useState<Record<string, boolean>>({});
  const [problems, setProblems] = useState<Array<{ file: string; message: string; severity: string }>>([]);
  const [memory, setMemory] = useState<MemoryEntry[]>([]);
  const [extensions, setExtensions] = useState<ExtensionsData>({ skills: [], rules: "", hooks: [] });
  const [showInlineCmd, setShowInlineCmd] = useState(false);
  const [inlinePrompt, setInlinePrompt] = useState("");
  const [steerInput, setSteerInput] = useState("");

  useEffect(() => {
    api.listFiles().then((r) => setFiles(r.files || [])).catch(() => {});
    api.listMemory().then((r) => setMemory(r.entries || [])).catch(() => {});
    api.getExtensions().then(setExtensions).catch(() => {});
  }, []);

  useEffect(() => {
    if (activity === "git") {
      api.getGitHunks().then((r) => setHunks(r.hunks || [])).catch(() => {});
    }
  }, [activity]);

  useEffect(() => {
    if (bottomTab === "problems") {
      api.getProblems().then((r) => setProblems(r.problems || [])).catch(() => {});
    }
  }, [bottomTab]);

  const openFile = async (path: string) => {
    const existing = tabs.find((t) => t.id === path);
    if (existing) {
      setActiveTabId(path);
      return;
    }
    const res = await api.readFile(path);
    setTabs((prev) => [
      ...prev,
      { id: path, label: path.split("/").pop() || path, kind: "file", content: res.content, dirty: false },
    ]);
    setActiveTabId(path);
  };

  const openStudioTab = () => {
    const existing = tabs.find((t) => t.id === "__studio__");
    if (!existing) {
      setTabs((p) => [...p, { id: "__studio__", label: "Policy Studio", kind: "studio" }]);
    }
    setActiveTabId("__studio__");
  };

  const activeTab = tabs.find((t) => t.id === activeTabId);

  const saveActiveFile = async () => {
    if (!activeTab || activeTab.kind !== "file") return;
    await api.writeFile(activeTab.id, activeTab.content || "");
    setTabs((p) => p.map((t) => (t.id === activeTab.id ? { ...t, dirty: false } : t)));
  };

  const runInlineEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab || activeTab.kind !== "file" || !inlinePrompt.trim()) return;
    const res = await api.inlineEdit(activeTab.id, inlinePrompt.trim(), (activeTab.content || "").slice(0, 2000));
    if (res.suggestion) {
      setTabs((p) =>
        p.map((t) => (t.id === activeTab.id ? { ...t, content: res.suggestion, dirty: true } : t))
      );
    }
    setInlinePrompt("");
    setShowInlineCmd(false);
  };

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    const res = await api.searchWorkspace(searchQuery.trim());
    setSearchResults(res.matches || []);
  };

  const inferLang = (path: string) => {
    if (path.endsWith(".ts") || path.endsWith(".tsx")) return "typescript";
    if (path.endsWith(".js") || path.endsWith(".jsx")) return "javascript";
    if (path.endsWith(".py")) return "python";
    if (path.endsWith(".rs")) return "rust";
    if (path.endsWith(".json")) return "json";
    if (path.endsWith(".yaml") || path.endsWith(".yml")) return "yaml";
    if (path.endsWith(".md")) return "markdown";
    return "plaintext";
  };

  const taskLines = (artifacts["tasks.md"] || "")
    .split("\n")
    .filter((l) => l.trim().startsWith("- ["));

  return (
    <div className="flex-1 flex min-h-0 bg-[#0B0D10]">
      {/* Far-Left Activity Bar (44px) */}
      <aside className="w-[44px] shrink-0 bg-[#12151B] border-r border-white/[0.08] flex flex-col items-center py-2 gap-1.5">
        {(
          [
            ["files", FolderTree, "Files & Artifacts"],
            ["search", Search, "Ripgrep Search"],
            ["git", GitBranch, "Git Source Control"],
            ["knowledge", Brain, "Knowledge Base & Skills"],
            ["mcp", Plug, "MCP Servers & Hooks"],
          ] as const
        ).map(([id, Icon, title]) => (
          <button
            key={id}
            onClick={() => setActivity(id)}
            title={title}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition ${
              activity === id
                ? "bg-[#1A1F28] text-[#3B82F6] border border-white/[0.08]"
                : "text-gray-500 hover:text-gray-200"
            }`}
          >
            <Icon className="w-4 h-4" />
          </button>
        ))}
        <button
          onClick={() => {
            setActivity("studio");
            openStudioTab();
          }}
          title="Prompt & Policy Studio (Settings)"
          className={`mt-auto w-8 h-8 rounded-lg flex items-center justify-center transition ${
            activity === "studio"
              ? "bg-[#1A1F28] text-[#3B82F6] border border-white/[0.08]"
              : "text-gray-500 hover:text-gray-200"
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>
      </aside>

      {/* Sidebar (220px) */}
      <aside className="w-[220px] shrink-0 bg-[#12151B] border-r border-white/[0.08] flex flex-col">
        <div className="h-9 px-3 border-b border-white/[0.08] flex items-center text-[11px] font-semibold uppercase tracking-wider text-gray-400">
          {activity === "files" && "Explorer"}
          {activity === "search" && "Ripgrep Search"}
          {activity === "git" && "Source Control"}
          {activity === "knowledge" && "Memory & Skills"}
          {activity === "mcp" && "MCP & Hooks"}
          {activity === "studio" && "Policy Studio"}
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1 text-xs">
          {activity === "files" && (
            <>
              <div className="text-[10px] font-mono uppercase text-gray-500 px-1.5 pt-1">
                Workspace
              </div>
              {files.map((f) => (
                <button
                  key={f}
                  onClick={() => openFile(f)}
                  className={`w-full text-left px-2 py-1 rounded text-[12px] font-mono truncate flex items-center gap-1.5 ${
                    activeTabId === f
                      ? "bg-[#1A1F28] text-[#3B82F6]"
                      : "text-gray-300 hover:bg-[#1A1F28]/60"
                  }`}
                >
                  <FileCode className="w-3.5 h-3.5 shrink-0 text-gray-500" />
                  <span className="truncate">{f}</span>
                </button>
              ))}
              <div className="text-[10px] font-mono uppercase text-gray-500 px-1.5 pt-3">
                .zerogravity/
              </div>
              {(["plan.md", "tasks.md", "walkthrough.md"] as const).map((art) => (
                <button
                  key={art}
                  onClick={() =>
                    setTabs((p) =>
                      p.some((t) => t.id === `.zerogravity/${art}`)
                        ? p
                        : [
                            ...p,
                            {
                              id: `.zerogravity/${art}`,
                              label: art,
                              kind: "file",
                              content: artifacts[art] || "",
                            },
                          ]
                    )
                  }
                  className="w-full text-left px-2 py-1 rounded text-[12px] font-mono text-gray-400 hover:bg-[#1A1F28]/60 truncate"
                >
                  {art}
                </button>
              ))}
            </>
          )}

          {activity === "search" && (
            <div className="space-y-2">
              <form onSubmit={runSearch} className="flex gap-1">
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="rg search..."
                  className="flex-1 bg-[#0B0D10] border border-white/[0.08] rounded px-2 py-1 text-xs font-mono text-gray-100"
                />
              </form>
              {searchResults.map((m, idx) => (
                <button
                  key={idx}
                  onClick={() => openFile(m.file)}
                  className="w-full text-left p-1.5 rounded bg-[#0B0D10] hover:bg-[#1A1F28] border border-white/[0.06] space-y-0.5"
                >
                  <div className="font-mono text-[11px] text-[#3B82F6] truncate">
                    {m.file}:{m.line}
                  </div>
                  <div className="font-mono text-[11px] text-gray-400 truncate">{m.text}</div>
                </button>
              ))}
            </div>
          )}

          {activity === "git" && (
            <div className="space-y-2">
              {hunks.length === 0 ? (
                <div className="p-2 text-xs text-gray-500">Clean working tree.</div>
              ) : (
                hunks.map((h) => (
                  <div key={h.id} className="rounded bg-[#0B0D10] border border-white/[0.08] overflow-hidden">
                    <div className="px-2 py-1 border-b border-white/[0.06] flex items-center justify-between text-[10px] font-mono">
                      <span className="text-[#3B82F6] truncate">{h.file}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => setAcceptedHunks((p) => ({ ...p, [h.id]: true }))}
                          className={`px-1.5 py-0.5 rounded ${
                            acceptedHunks[h.id]
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-white/[0.06] text-gray-300 hover:text-emerald-300"
                          }`}
                        >
                          ✓ Accept
                        </button>
                        <button
                          onClick={async () => {
                            const res = await api.revertGitHunk(h.patch);
                            if (res.hunks) setHunks(res.hunks);
                          }}
                          className="px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-red-500/20 text-gray-300 hover:text-red-300"
                        >
                          ✕ Reject
                        </button>
                      </div>
                    </div>
                    <pre className="p-1.5 text-[10px] font-mono text-gray-300 overflow-x-auto whitespace-pre">
                      {h.body}
                    </pre>
                  </div>
                ))
              )}
            </div>
          )}

          {activity === "knowledge" && (
            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase text-gray-500">Memory ({memory.length})</div>
              {memory.map((m) => (
                <div key={m.id} className="p-2 rounded bg-[#0B0D10] border border-white/[0.06]">
                  <div className="font-medium text-[#3B82F6]">{m.title}</div>
                  <div className="text-[11px] text-gray-400">{m.content}</div>
                </div>
              ))}
              <div className="text-[10px] font-mono uppercase text-gray-500 pt-2">
                Skills ({extensions.skills.length})
              </div>
              {extensions.skills.map((s) => (
                <div key={s.name} className="p-1.5 rounded bg-[#0B0D10] font-mono text-[11px] text-gray-300">
                  {s.name}
                </div>
              ))}
            </div>
          )}

          {activity === "mcp" && (
            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase text-gray-500">
                MCP Servers ({config?.mcp_servers.length || 0})
              </div>
              {(config?.mcp_servers || []).map((s) => (
                <div key={s.name} className="p-2 rounded bg-[#0B0D10] border border-white/[0.06]">
                  <div className="font-mono text-gray-200">{s.name}</div>
                  <div className="text-[10px] text-[#10B981]">{s.transport}</div>
                </div>
              ))}
              <div className="text-[10px] font-mono uppercase text-gray-500 pt-2">
                Hooks ({extensions.hooks.length})
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Center Split Stage */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Editor / Browser Tabs */}
        <div className="h-9 bg-[#12151B] border-b border-white/[0.08] flex items-center justify-between px-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {tabs.map((t) => (
              <div
                key={t.id}
                onClick={() => setActiveTabId(t.id)}
                className={`px-2.5 py-1 rounded text-xs font-mono flex items-center gap-1.5 cursor-pointer ${
                  activeTabId === t.id
                    ? "bg-[#1A1F28] text-gray-100 border border-white/[0.08]"
                    : "text-gray-400 hover:text-gray-200"
                }`}
              >
                <span>
                  {t.label}
                  {t.dirty ? "*" : ""}
                </span>
                {t.id !== "__browser__" && (
                  <X
                    className="w-3 h-3 hover:text-[#EF4444]"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTabs((p) => p.filter((x) => x.id !== t.id));
                      if (activeTabId === t.id) setActiveTabId("__browser__");
                    }}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {activeTab?.kind === "file" && (
              <>
                <button
                  onClick={async () => {
                    const res = await api.editorComplete(activeTab.id, activeTab.content || "");
                    if (res.completion) {
                      setTabs((p) =>
                        p.map((t) =>
                          t.id === activeTab.id
                            ? { ...t, content: (t.content || "") + "\n" + res.completion, dirty: true }
                            : t
                        )
                      );
                    }
                  }}
                  className="px-2 py-1 rounded bg-[#1A1F28] text-xs text-emerald-300 flex items-center gap-1 border border-white/[0.08]"
                  title="AI Autocomplete"
                >
                  Tab Complete
                </button>
                <button
                  onClick={() => setShowInlineCmd((v) => !v)}
                  className="px-2 py-1 rounded bg-[#1A1F28] text-xs text-[#3B82F6] flex items-center gap-1 border border-white/[0.08]"
                >
                  <Sparkles className="w-3 h-3" /> Cmd+I
                </button>
                <button
                  onClick={saveActiveFile}
                  className="px-2 py-1 rounded bg-[#1A1F28] text-xs text-gray-200 flex items-center gap-1 border border-white/[0.08]"
                >
                  <Save className="w-3 h-3 text-[#10B981]" /> Save
                </button>
              </>
            )}
            <button
              onClick={onToggleBottomPanel}
              className="px-2 py-1 rounded bg-[#1A1F28] text-xs text-gray-300 flex items-center gap-1 border border-white/[0.08]"
              title="Toggle Terminal (Cmd+J)"
            >
              <TermIcon className="w-3 h-3" />
              {showBottomPanel ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
            </button>
          </div>
        </div>

        {showInlineCmd && activeTab?.kind === "file" && (
          <form
            onSubmit={runInlineEdit}
            className="px-3 py-1.5 border-b border-white/[0.08] bg-[#12151B] flex items-center gap-2"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#3B82F6]" />
            <input
              autoFocus
              value={inlinePrompt}
              onChange={(e) => setInlinePrompt(e.target.value)}
              placeholder={`Inline edit for ${activeTab.label}...`}
              className="flex-1 bg-[#0B0D10] border border-white/[0.08] rounded px-2 py-1 text-xs text-gray-100"
            />
            <button type="submit" className="px-2.5 py-1 rounded bg-[#3B82F6] text-white text-xs">
              Apply
            </button>
          </form>
        )}

        {/* Top Stage */}
        <div className="flex-1 min-h-0">
          {activeTab?.kind === "browser" && (
            <BrowserPane browserState={browserState} onUpdate={onBrowserUpdate} />
          )}
          {activeTab?.kind === "studio" && config && (
            <PromptStudioPane config={config} onSave={onSaveConfig} />
          )}
          {activeTab?.kind === "file" && (
            <Editor
              height="100%"
              theme="vs-dark"
              language={inferLang(activeTab.id)}
              value={activeTab.content || ""}
              onChange={(val) =>
                setTabs((p) =>
                  p.map((t) => (t.id === activeTab.id ? { ...t, content: val ?? "", dirty: true } : t))
                )
              }
              options={{
                minimap: { enabled: false },
                fontSize: 12.5,
                lineHeight: 19,
                scrollBeyondLastLine: false,
                automaticLayout: true,
              }}
            />
          )}
        </div>

        {/* Bottom Collapsible Panel (Cmd+J) */}
        {showBottomPanel && (
          <div className="h-56 border-t border-white/[0.08] bg-[#0B0D10] flex flex-col">
            <div className="h-8 px-3 bg-[#12151B] border-b border-white/[0.08] flex items-center gap-3 text-[11px] font-mono">
              {(
                [
                  ["terminal", "TERMINAL (zsh)"],
                  ["problems", "PROBLEMS"],
                  ["mcp_log", "MCP TOOL LOG"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setBottomTab(id)}
                  className={`py-1 border-b-2 transition ${
                    bottomTab === id
                      ? "border-[#3B82F6] text-gray-100"
                      : "border-transparent text-gray-500 hover:text-gray-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex-1 min-h-0">
              {bottomTab === "terminal" && <TerminalPane />}
              {bottomTab === "problems" && (
                <div className="p-3 overflow-y-auto space-y-1 font-mono text-xs">
                  {problems.length === 0 ? (
                    <div className="text-gray-500">No syntax problems detected.</div>
                  ) : (
                    problems.map((p, i) => (
                      <div key={i} className="text-red-300">
                        {p.file}: {p.message}
                      </div>
                    ))
                  )}
                </div>
              )}
              {bottomTab === "mcp_log" && (
                <div className="p-3 overflow-y-auto space-y-1 font-mono text-[11px]">
                  {thoughts
                    .filter((t) => t.kind === "tool_call" || t.kind === "tool_result")
                    .map((t) => (
                      <div key={t.id} className="text-gray-300">
                        <span className="text-[#3B82F6]">[{t.tool_name}]</span> {t.content.slice(0, 180)}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right Agent Side Panel (340px, Cmd+L) */}
      {showSidePanel && (
        <aside className="w-[340px] shrink-0 bg-[#12151B] border-l border-white/[0.08] flex flex-col">
          <div className="h-9 px-3 border-b border-white/[0.08] flex items-center justify-between text-xs">
            <span className="font-medium text-gray-200 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#10B981]" />
              {mission ? `Agent #${mission.id}` : "Agent Side Panel"}
            </span>
            {mission?.status === "Needs Review" && (
              <button
                onClick={onApproveMission}
                className="px-2 py-0.5 rounded bg-[#10B981] text-slate-950 text-[11px] font-semibold"
              >
                Approve
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {taskLines.length > 0 && (
              <div className="p-2.5 rounded-lg bg-[#0B0D10] border border-white/[0.08] space-y-1">
                <div className="text-[10px] font-mono uppercase text-gray-500">Checklist (tasks.md)</div>
                <div className="ag-prose">
                  <ReactMarkdown>{taskLines.join("\n")}</ReactMarkdown>
                </div>
              </div>
            )}

            {thoughts.slice(-30).map((t) => (
              <div key={t.id} className="p-2 rounded-lg bg-[#0B0D10] border border-white/[0.06] text-xs space-y-1">
                <div className="font-mono text-[10px] text-[#3B82F6]">
                  {t.agent_role} · {t.tool_name || t.kind}
                </div>
                <div className="text-gray-300 whitespace-pre-wrap break-words font-mono text-[11px]">
                  {t.content}
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!steerInput.trim()) return;
              onStartMission(steerInput.trim(), false);
              setSteerInput("");
            }}
            className="p-2.5 border-t border-white/[0.08] flex gap-1.5"
          >
            <input
              value={steerInput}
              onChange={(e) => setSteerInput(e.target.value)}
              placeholder="Ask or instruct..."
              className="flex-1 bg-[#0B0D10] border border-white/[0.08] rounded-md px-2.5 py-1.5 text-xs text-gray-100"
            />
            <button type="submit" className="px-2.5 py-1.5 rounded-md bg-[#3B82F6] text-white text-xs font-medium">
              Go
            </button>
          </form>
        </aside>
      )}
    </div>
  );
};
