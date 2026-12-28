import React, { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  FileCode,
  FileText,
  Folder,
  FolderOpen,
  MessageSquare,
  MessageSquarePlus,
  PanelRight,
  Plus,
  Puzzle,
  Search,
  Settings,
  SquarePen,
  Terminal as TermIcon,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api";
import type {
  ArtifactComment,
  AutonomyMode,
  BrowserUpdate,
  ConversationItem,
  MissionState,
  ProjectItem,
  ThoughtEvent,
} from "../types";
import { BrowserPane } from "./BrowserPane";
import { TerminalPane } from "./TerminalPane";

interface Props {
  mission: MissionState | null;
  missions: MissionState[];
  projects: ProjectItem[];
  activeProjectId: string | null;
  conversations: ConversationItem[];
  generalChats: ConversationItem[];
  activeConversationId: string | null;
  activeModel: string;
  availableModels: string[];
  autonomyMode: AutonomyMode;
  ramGb: number;
  streamingText: string;
  thoughts: ThoughtEvent[];
  pendingCommand: { mission_id: string; command: string } | null;
  artifacts: Record<string, string>;
  comments: ArtifactComment[];
  browserState: BrowserUpdate | null;
  onModelChange: (model: string) => void;
  onAutonomyChange: (mode: AutonomyMode) => void;
  onStartMission: (prompt: string, useReasoning: boolean) => void;
  onSelectMission: (id: string) => void;
  onApproveMission: () => void;
  onDecideCommand: (missionId: string, allowed: boolean) => void;
  onAbortMission: () => void;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string, path: string) => void;
  onDeleteProject: (id: string) => void;
  onSelectConversation: (id: string) => void;
  onCreateConversation: (projectId?: string) => void;
  onDeleteConversation: (id: string) => void;
  onAddComment: (
    artifactName: string,
    lineNumber: number,
    lineText: string,
    comment: string
  ) => void;
  onBrowserUpdate: (state: BrowserUpdate) => void;
  onOpenIDE: () => void;
  onOpenPlugins: () => void;
  onOpenAutomations: () => void;
  onOpenSettings: () => void;
}

const MemoMarkdown = React.memo(({ content }: { content: string }) => (
  <div className="ag-prose">
    <ReactMarkdown>{content}</ReactMarkdown>
  </div>
));

const BottomComposer = React.memo(
  ({
    activeModel,
    availableModels,
    autonomyMode,
    isRunning,
    onModelChange,
    onAutonomyChange,
    onSubmit,
    onAbort,
  }: {
    activeModel: string;
    availableModels: string[];
    autonomyMode: AutonomyMode;
    isRunning: boolean;
    onModelChange: (m: string) => void;
    onAutonomyChange: (m: AutonomyMode) => void;
    onSubmit: (prompt: string) => void;
    onAbort: () => void;
  }) => {
    const [prompt, setPrompt] = useState("");
    const [showSlash, setShowSlash] = useState(false);
    const [showMentions, setShowMentions] = useState(false);
    const [workspaceFiles, setWorkspaceFiles] = useState<string[]>([]);

    useEffect(() => {
      if (showMentions && workspaceFiles.length === 0) {
        api.listFiles().then((r) => setWorkspaceFiles((r.files || []).slice(0, 20))).catch(() => {});
      }
    }, [showMentions, workspaceFiles.length]);

    const handleSend = (e: React.FormEvent) => {
      e.preventDefault();
      if (!prompt.trim()) return;
      onSubmit(prompt.trim());
      setPrompt("");
      setShowSlash(false);
    };

    return (
      <form onSubmit={handleSend} className="w-full max-w-3xl mx-auto px-6 pb-5 pt-2">
        <div className="rounded-2xl bg-[#1A1A1A] border border-white/[0.08] focus-within:border-white/[0.18] px-4 pt-3 pb-2.5 shadow-xl relative">
          {showSlash && (
            <div className="absolute bottom-full left-0 mb-2 w-60 rounded-xl bg-[#1F1F1F] border border-white/[0.1] p-1.5 shadow-2xl space-y-0.5 z-20">
              {[
                ["/swarm", "Multi-agent parallel run"],
                ["/boost", "DeepSeek-R1 reasoning"],
                ["/goal", "Iterative goal loop"],
                ["/browser", "Browser verification"],
                ["/diff", "Inspect git diff"],
                ["/compact", "Compact context"],
                ["/stats", "Show RAM & token stats"],
              ].map(([cmd, desc]) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => {
                    setPrompt((p) => `${cmd} ${p}`);
                    setShowSlash(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] flex items-center justify-between text-xs"
                >
                  <span className="font-mono text-gray-100">{cmd}</span>
                  <span className="text-gray-500 text-[11px]">{desc}</span>
                </button>
              ))}
            </div>
          )}

          {showMentions && (
            <div className="absolute bottom-full left-10 mb-2 w-64 max-h-52 overflow-y-auto rounded-xl bg-[#1F1F1F] border border-white/[0.1] p-1.5 shadow-2xl space-y-0.5 z-20">
              {["terminal", "diff", ...workspaceFiles].map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setPrompt((p) => `${p}@${item} `);
                    setShowMentions(false);
                  }}
                  className="w-full text-left px-2.5 py-1 rounded-lg hover:bg-white/[0.06] text-xs font-mono text-gray-200 truncate"
                >
                  @{item}
                </button>
              ))}
            </div>
          )}

          <textarea
            value={prompt}
            onChange={(e) => {
              const val = e.target.value;
              setPrompt(val);
              if (val.endsWith("@")) setShowMentions(true);
              else if (val.endsWith(" ")) setShowMentions(false);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") handleSend(e);
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend(e);
              }
            }}
            rows={2}
            placeholder="Ask anything, @ to mention, / for actions"
            className="w-full bg-transparent text-[13.5px] text-gray-100 placeholder-gray-500 focus:outline-none resize-none leading-relaxed"
          />

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2 text-xs text-gray-400">
              <button
                type="button"
                onClick={() => setShowSlash((v) => !v)}
                className="w-6 h-6 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-gray-400 hover:text-gray-200"
                title="Slash actions"
              >
                <Plus className="w-4 h-4" />
              </button>

              <select
                value={activeModel}
                onChange={(e) => onModelChange(e.target.value)}
                className="bg-transparent hover:bg-white/[0.06] rounded-md px-2 py-1 text-xs text-gray-300 focus:outline-none cursor-pointer max-w-[200px]"
              >
                {Array.from(new Set([activeModel, ...availableModels])).map((m) => (
                  <option key={m} value={m} className="bg-[#1A1A1A]">
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={autonomyMode}
                onChange={(e) => onAutonomyChange(e.target.value as AutonomyMode)}
                className="bg-transparent hover:bg-white/[0.06] rounded-md px-2 py-1 text-xs text-gray-300 focus:outline-none cursor-pointer"
              >
                <option value="full_auto" className="bg-[#1A1A1A]">Turbo</option>
                <option value="plan_approval" className="bg-[#1A1A1A]">Review</option>
                <option value="strict" className="bg-[#1A1A1A]">Strict</option>
              </select>

              {isRunning ? (
                <button
                  type="button"
                  onClick={onAbort}
                  className="w-7 h-7 rounded-full bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-400 flex items-center justify-center text-xs font-bold"
                  title="Stop Mission"
                >
                  ■
                </button>
              ) : (
                <button
                  type="submit"
                  className="w-7 h-7 rounded-full bg-[#E5E5E5] hover:bg-white text-[#111111] flex items-center justify-center transition"
                  title="Send"
                >
                  <ArrowUp className="w-4 h-4 stroke-[2.2]" />
                </button>
              )}
            </div>
          </div>
        </div>
      </form>
    );
  }
);

export const AgentManagerView: React.FC<Props> = ({
  mission,
  projects,
  activeProjectId,
  conversations,
  generalChats,
  activeConversationId,
  activeModel,
  availableModels,
  autonomyMode,
  ramGb,
  streamingText,
  thoughts,
  pendingCommand,
  artifacts,
  comments,
  browserState,
  onModelChange,
  onAutonomyChange,
  onStartMission,
  onSelectMission,
  onApproveMission,
  onDecideCommand,
  onAbortMission,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onSelectConversation,
  onCreateConversation,
  onDeleteConversation,
  onAddComment,
  onBrowserUpdate,
  onOpenIDE,
  onOpenPlugins,
  onOpenAutomations,
  onOpenSettings,
}) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [showAddProj, setShowAddProj] = useState(false);
  const [projName, setProjName] = useState("");
  const [projPath, setProjPath] = useState("");

  const [showRightDrawer, setShowRightDrawer] = useState(false);
  const [showTerminalDrawer, setShowTerminalDrawer] = useState(false);
  const [showChangedFiles, setShowChangedFiles] = useState(true);
  const [showInlinePlan, setShowInlinePlan] = useState(true);
  const [planReviseInput, setPlanReviseInput] = useState("");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<"plan.md" | "tasks.md" | "walkthrough.md" | "browser">("plan.md");
  const [viewMode, setViewMode] = useState<"preview" | "comment">("preview");
  const [commentLine, setCommentLine] = useState<{ line: number; text: string } | null>(null);
  const [commentInput, setCommentInput] = useState("");

  const activeProj =
    activeProjectId === "general"
      ? null
      : projects.find((p) => p.id === activeProjectId) || projects[0] || null;
  const activeConv =
    [...generalChats, ...conversations].find((c) => c.id === activeConversationId) || null;
  const isRunning = Boolean(
    mission && ["Planning", "Executing", "Verifying"].includes(mission.status)
  );

  useEffect(() => {
    if (!isRunning) return;
    setElapsedSec(0);
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [isRunning, mission?.id]);

  const filteredConvs = searchTerm
    ? conversations.filter((c) => c.title.toLowerCase().includes(searchTerm.toLowerCase()))
    : conversations;

  const artifactContent =
    inspectorTab === "browser" ? "" : artifacts[inspectorTab] || "";
  const artifactLines = artifactContent ? artifactContent.split("\n") : [];

  const formatHumanTime = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const changedFiles = mission?.changed_files || [];
  const totalAdded = changedFiles.reduce((acc, f) => acc + (f.added || 0), 0);
  const totalRemoved = changedFiles.reduce((acc, f) => acc + (f.removed || 0), 0);
  const tasksRaw = artifacts["tasks.md"] || "";
  const totalTasks = (tasksRaw.match(/- \[[ xX]\]/g) || []).length;
  const doneTasks = (tasksRaw.match(/- \[[xX]\]/g) || []).length;

  const submitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentLine || !commentInput.trim() || inspectorTab === "browser") return;
    onAddComment(inspectorTab, commentLine.line, commentLine.text, commentInput.trim());
    setCommentInput("");
    setCommentLine(null);
  };

  return (
    <div className="h-screen w-screen flex bg-[#111111] text-[#E5E5E5] overflow-hidden select-none">
      {/* Left Sidebar (248px) — Exact Antigravity Project + Nested Conversations Tree */}
      <aside className="w-[248px] shrink-0 bg-[#181818] border-r border-white/[0.06] flex flex-col">
        {/* Top Sidebar Actions */}
        <div className="h-11 px-3 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wide text-gray-200">
            ZeroGravity
          </span>
          <button
            onClick={() => setShowSearch((v) => !v)}
            className="p-1.5 rounded-md hover:bg-white/[0.06] text-gray-400 hover:text-gray-200"
            title="Search conversations"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
        </div>

        {showSearch && (
          <div className="px-3 pb-2">
            <input
              autoFocus
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter conversations..."
              className="w-full bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1 text-xs text-gray-200 focus:outline-none"
            />
          </div>
        )}

        {/* Primary Nav */}
        <div className="px-2 space-y-0.5 pb-3 border-b border-white/[0.06]">
          <button
            onClick={() => onCreateConversation("general")}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] text-[13px] text-gray-200 flex items-center gap-2.5 transition"
          >
            <SquarePen className="w-3.5 h-3.5 text-gray-400" />
            New Just Chat
          </button>
          <button
            onClick={onOpenAutomations}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] text-[13px] text-gray-400 hover:text-gray-200 flex items-center gap-2.5 transition"
          >
            <Clock className="w-3.5 h-3.5 text-gray-500" />
            Automations
          </button>
          <button
            onClick={onOpenPlugins}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] text-[13px] text-gray-400 hover:text-gray-200 flex items-center gap-2.5 transition"
          >
            <Puzzle className="w-3.5 h-3.5 text-gray-500" />
            Plugins & MCP
          </button>
        </div>

        {/* Just Chat + Projects & Nested Conversations */}
        <div className="flex-1 overflow-y-auto px-2 py-3 space-y-3">
          {/* Type 2: Standalone Just Chat */}
          <div className="space-y-0.5">
            <div className="px-2 flex items-center justify-between text-[11px] font-medium text-gray-500">
              <span className="flex items-center gap-1.5">
                <MessageSquare className="w-3 h-3" /> Just Chat
              </span>
              <button
                onClick={() => onCreateConversation("general")}
                className="hover:text-gray-200 p-0.5"
                title="New standalone chat"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            {generalChats
              .filter((c) => !searchTerm || c.title.toLowerCase().includes(searchTerm.toLowerCase()))
              .map((c) => {
                const isConvActive = c.id === activeConversationId;
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      onSelectProject("general");
                      onSelectConversation(c.id);
                    }}
                    className={`group px-2.5 py-1.5 rounded-lg cursor-pointer flex items-center justify-between gap-2 text-[12.5px] transition ${
                      isConvActive
                        ? "bg-[#262626] text-gray-100"
                        : "text-gray-400 hover:bg-white/[0.04] hover:text-gray-200"
                    }`}
                  >
                    <span className="truncate">{c.title}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteConversation(c.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-gray-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
          </div>

          {/* Type 1: Projects (against Folder) */}
          <div className="px-2 pt-2 border-t border-white/[0.06] flex items-center justify-between text-[11px] font-medium text-gray-500">
            <span>Projects (Folder)</span>
            <button
              onClick={() => setShowAddProj((v) => !v)}
              className="hover:text-gray-200 p-0.5"
              title="Add Project Folder"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {showAddProj && (
            <div className="p-2 rounded-lg bg-[#111111] border border-white/[0.08] space-y-1.5">
              <button
                type="button"
                onClick={async () => {
                  const picked = await api.pickProjectFolder();
                  if (picked.path) {
                    setProjPath(picked.path);
                    if (!projName.trim()) setProjName(picked.name || "Project");
                  }
                }}
                className="w-full py-1.5 px-2 rounded bg-[#1E1E1E] hover:bg-[#2A2A2A] border border-white/[0.08] text-xs text-gray-200 flex items-center justify-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                Browse Folder...
              </button>
              <input
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
                placeholder="Project name"
                className="w-full bg-[#181818] border border-white/[0.08] rounded px-2 py-1 text-xs"
              />
              <input
                value={projPath}
                onChange={(e) => setProjPath(e.target.value)}
                placeholder="/path/to/folder"
                className="w-full bg-[#181818] border border-white/[0.08] rounded px-2 py-1 text-xs font-mono"
              />
              <button
                onClick={() => {
                  if (!projPath.trim()) return;
                  onCreateProject(projName.trim() || "Project", projPath.trim());
                  setProjName("");
                  setProjPath("");
                  setShowAddProj(false);
                }}
                className="w-full py-1 rounded bg-white text-black text-xs font-medium"
              >
                Open Project
              </button>
            </div>
          )}

          {projects.map((p) => {
            const isProjActive = p.id === activeProj?.id && activeProjectId !== "general";
            return (
              <div key={p.id} className="space-y-0.5">
                <div
                  className={`group px-2 py-1.5 rounded-lg flex items-center justify-between gap-1 text-[13px] transition ${
                    isProjActive ? "text-gray-100 font-medium" : "text-gray-400 hover:text-gray-200"
                  }`}
                >
                  <button
                    onClick={() => onSelectProject(p.id)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  >
                    <Folder className="w-3.5 h-3.5 text-gray-500 shrink-0" />
                    <span className="truncate">{p.name}</span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => {
                        onSelectProject(p.id);
                        onCreateConversation(p.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-gray-500 hover:text-gray-200 p-0.5"
                      title="New chat in this project"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => onDeleteProject(p.id)}
                      className="opacity-0 group-hover:opacity-100 text-gray-500 hover:text-red-400 p-0.5"
                      title="Remove project from sidebar"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {isProjActive && (
                  <div className="pl-3 space-y-0.5">
                    {filteredConvs.map((c) => {
                      const isConvActive = c.id === activeConversationId;
                      return (
                        <div
                          key={c.id}
                          onClick={() => onSelectConversation(c.id)}
                          className={`group px-2.5 py-1.5 rounded-lg cursor-pointer flex items-center justify-between gap-2 text-[12.5px] transition ${
                            isConvActive
                              ? "bg-[#262626] text-gray-100"
                              : "text-gray-400 hover:bg-white/[0.04] hover:text-gray-200"
                          }`}
                        >
                          <span className="truncate">{c.title}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            {isConvActive && isRunning && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6] animate-pulse" />
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteConversation(c.id);
                              }}
                              className="opacity-0 group-hover:opacity-100 text-gray-500 hover:text-red-400"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom Settings */}
        <div className="p-2 border-t border-white/[0.06]">
          <button
            onClick={onOpenSettings}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] text-[13px] text-gray-400 hover:text-gray-200 flex items-center gap-2.5 transition"
          >
            <Settings className="w-3.5 h-3.5 text-gray-500" />
            Settings
          </button>
        </div>
      </aside>

      {/* Main Center Conversation Canvas */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#111111]">
        {/* Top Breadcrumb Header */}
        <header className="h-11 shrink-0 px-5 flex items-center justify-between border-b border-white/[0.05]">
          <div className="flex items-center gap-2 text-[13px] text-gray-400 truncate">
            <span className="text-gray-400">
              {activeProjectId === "general" ? "Just Chat" : activeProj?.name || "workspace"}
            </span>
            <span className="text-gray-600">/</span>
            <span className="text-gray-200 font-medium truncate">
              {activeConv?.title || "New Conversation"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-gray-500">
              {ramGb.toFixed(1)} / 11.5 GB
            </span>
            <button
              onClick={() => setShowTerminalDrawer((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                showTerminalDrawer
                  ? "bg-white/[0.1] text-gray-100"
                  : "hover:bg-white/[0.06] text-gray-300"
              }`}
              title="Open Shared Zsh PTY Session"
            >
              <TermIcon className="w-3.5 h-3.5" />
              Terminal
            </button>
            <button
              onClick={onOpenIDE}
              className="px-2.5 py-1 rounded-lg hover:bg-white/[0.06] text-xs font-medium text-gray-200 flex items-center gap-1.5 transition"
            >
              Open IDE
            </button>
            <button
              onClick={() => setShowRightDrawer((v) => !v)}
              className={`p-1.5 rounded-lg transition ${
                showRightDrawer
                  ? "bg-white/[0.1] text-gray-100"
                  : "text-gray-400 hover:bg-white/[0.06] hover:text-gray-200"
              }`}
              title="Toggle Artifacts & Browser Drawer"
            >
              <PanelRight className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Centered Conversation Thread */}
        <div className="flex-1 overflow-y-auto select-text">
          <div className="max-w-3xl mx-auto px-6 py-6 space-y-5">
            {(!activeConv || activeConv.messages.length === 0) && thoughts.length === 0 && (
              <div className="py-16 text-center space-y-2">
                <h2 className="text-lg font-medium text-gray-200">
                  ZeroGravity Local Agent
                </h2>
                <p className="text-xs text-gray-500">
                  100% offline on Apple Silicon · Ask anything or type <code className="text-gray-300">/swarm</code>, <code className="text-gray-300">/boost</code>, or <code className="text-gray-300">/browser</code>
                </p>
              </div>
            )}

            {activeConv?.messages.map((msg) => (
              <div key={msg.id} className="group space-y-1.5 zg-enter">
                {msg.role === "user" ? (
                  <div className="flex flex-col items-end gap-1">
                    <div className="max-w-[85%] px-4 py-2.5 rounded-2xl bg-[#1E1E1E] border border-white/[0.07] text-[13.5px] text-gray-100">
                      {msg.content}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-gray-500 px-1">
                      <span>{formatHumanTime(msg.timestamp)}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="hover:text-gray-300 flex items-center gap-1"
                        title="Copy message"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="text-[11px] font-mono text-gray-500 flex items-center gap-2">
                      <span>ZeroGravity</span>
                      {msg.mission_id && (
                        <button
                          onClick={() => onSelectMission(msg.mission_id!)}
                          className="text-gray-500 hover:text-gray-300"
                        >
                          #{msg.mission_id}
                        </button>
                      )}
                    </div>
                    <MemoMarkdown content={msg.content} />
                    <div className="flex items-center gap-2.5 text-[11px] text-gray-500 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="hover:text-gray-300 flex items-center gap-1"
                        title="Copy message"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      <span>·</span>
                      <span>{formatHumanTime(msg.timestamp)}</span>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Live Streaming Assistant Response */}
            {streamingText ? (
              <div className="space-y-1">
                <div className="text-[11px] font-mono text-gray-400 flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>ZeroGravity (streaming)</span>
                </div>
                <div className="ag-prose">
                  <ReactMarkdown>{streamingText + " ▋"}</ReactMarkdown>
                </div>
              </div>
            ) : (
              isRunning && (
                <div className="flex items-center gap-2 text-xs text-gray-400 font-mono py-2 zg-enter">
                  <span className="w-2 h-2 rounded-full bg-sky-400 zg-dot-pulse" />
                  <span>
                    {mission?.status} · {elapsedSec}s · {activeModel}
                  </span>
                </div>
              )
            )}

            {/* Compact Tool Calling Pills (click terminal call to open shared Zsh session) */}
            {thoughts
              .filter((t) => t.kind === "tool_call" || t.kind === "error")
              .map((t) => {
                const isTerm = t.tool_name === "run_terminal";
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => isTerm && setShowTerminalDrawer(true)}
                    className={`w-full px-3 py-1.5 rounded-lg border text-left flex items-center justify-between text-xs font-mono transition ${
                      t.kind === "error"
                        ? "bg-red-950/20 border-red-500/30 text-red-300"
                        : isTerm
                        ? "bg-[#161616] hover:bg-[#1E1E1E] border-white/[0.08] text-gray-300 cursor-pointer"
                        : "bg-[#161616] border-white/[0.06] text-gray-400 cursor-default"
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                      <span>
                        {t.kind === "error"
                          ? t.content
                          : `Calling ${t.tool_name}${
                              isTerm && (t.tool_args as { command?: string } | undefined)?.command
                                ? `: ${(t.tool_args as { command?: string }).command}`
                                : ""
                            }`}
                      </span>
                    </span>
                    {isTerm && (
                      <span className="text-[10px] text-gray-500 shrink-0 ml-2">
                        Open Terminal →
                      </span>
                    )}
                  </button>
                );
              })}

            {changedFiles.length > 0 && (
              <div className="rounded-xl bg-[#181818] border border-white/[0.08] overflow-hidden">
                <div className="px-3.5 py-2 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => setShowChangedFiles((v) => !v)}
                    className="flex items-center gap-2 text-gray-300 hover:text-white"
                  >
                    {showChangedFiles ? (
                      <ChevronDown className="w-3.5 h-3.5 text-gray-500" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
                    )}
                    <span>
                      {changedFiles.length} {changedFiles.length === 1 ? "file" : "files"} changed
                    </span>
                    <span className="font-mono text-emerald-400">+{totalAdded}</span>
                    <span className="font-mono text-red-400">-{totalRemoved}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenIDE}
                    className="px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.1] text-[11px] text-gray-200"
                  >
                    Review
                  </button>
                </div>
                {showChangedFiles && (
                  <div className="border-t border-white/[0.06] px-3.5 py-2 space-y-1 bg-[#131313]">
                    {changedFiles.map((f) => (
                      <div
                        key={f.path}
                        onClick={onOpenIDE}
                        className="flex items-center justify-between text-xs font-mono cursor-pointer hover:bg-white/[0.04] px-1.5 py-1 rounded"
                      >
                        <span className="flex items-center gap-2 text-gray-200 truncate">
                          <FileCode className="w-3.5 h-3.5 text-gray-500 shrink-0" />
                          <span className="truncate">{f.path}</span>
                          <span className="text-[10px] text-gray-500">({f.action})</span>
                        </span>
                        <span className="shrink-0 ml-2">
                          <span className="text-emerald-400 mr-1.5">+{f.added}</span>
                          <span className="text-red-400">-{f.removed}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {pendingCommand && (
              <div className="p-3 rounded-xl bg-[#181818] border border-amber-500/40 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-amber-300">
                    Approve Shell Command?
                  </div>
                  <code className="text-xs font-mono text-gray-200 break-all">
                    {pendingCommand.command}
                  </code>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => onDecideCommand(pendingCommand.mission_id, false)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-red-500/20 text-xs text-gray-200"
                  >
                    Deny
                  </button>
                  <button
                    onClick={() => onDecideCommand(pendingCommand.mission_id, true)}
                    className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-semibold"
                  >
                    Allow
                  </button>
                </div>
              </div>
            )}

            {mission?.status === "Needs Review" && !pendingCommand && (
              <div className="rounded-xl bg-[#161616] border border-amber-500/35 overflow-hidden zg-enter shadow-lg">
                <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-400 zg-dot-pulse" />
                    <span className="text-xs font-semibold text-amber-200">
                      Implementation Plan Ready
                    </span>
                    {totalTasks > 0 && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-gray-300">
                        {doneTasks}/{totalTasks} tasks
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowInlinePlan((v) => !v)}
                      className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.1] text-[11px] text-gray-300"
                    >
                      {showInlinePlan ? "Collapse" : "Expand"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInspectorTab("plan.md");
                        setShowRightDrawer(true);
                      }}
                      className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.1] text-[11px] text-gray-200"
                    >
                      Comment Lines
                    </button>
                    <button
                      type="button"
                      onClick={onApproveMission}
                      className="px-3 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-semibold transition"
                    >
                      ✓ Approve & Run
                    </button>
                  </div>
                </div>

                {showInlinePlan && artifacts["plan.md"] && (
                  <div className="p-3.5 max-h-64 overflow-y-auto bg-[#111111] border-b border-white/[0.06]">
                    <MemoMarkdown content={artifacts["plan.md"]} />
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!planReviseInput.trim()) return;
                    onAddComment("plan.md", 1, "", planReviseInput.trim());
                    setPlanReviseInput("");
                  }}
                  className="px-3 py-2 flex items-center gap-2 bg-[#141414]"
                >
                  <input
                    value={planReviseInput}
                    onChange={(e) => setPlanReviseInput(e.target.value)}
                    placeholder="Request a revision to this plan before running..."
                    className="flex-1 bg-[#0E0E0E] border border-white/[0.08] rounded-lg px-2.5 py-1 text-xs text-gray-100 focus:outline-none focus:border-amber-500/40"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs text-gray-200"
                  >
                    Revise
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>

        {/* Shared Single-Session Zsh PTY Terminal Drawer */}
        {showTerminalDrawer && (
          <div className="h-56 border-t border-white/[0.08] bg-[#0B0D10] flex flex-col">
            <div className="h-8 px-3 bg-[#181818] border-b border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-gray-300">
              <span className="flex items-center gap-1.5">
                <TermIcon className="w-3.5 h-3.5 text-emerald-400" />
                Shared Zsh Session (pty)
              </span>
              <button
                onClick={() => setShowTerminalDrawer(false)}
                className="p-0.5 rounded hover:bg-white/[0.08] text-gray-400 hover:text-gray-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <TerminalPane />
            </div>
          </div>
        )}

        {/* Bottom Floating Composer */}
        <BottomComposer
          activeModel={activeModel}
          availableModels={availableModels}
          autonomyMode={autonomyMode}
          isRunning={isRunning}
          onModelChange={onModelChange}
          onAutonomyChange={onAutonomyChange}
          onSubmit={(p) => onStartMission(p, p.startsWith("/boost"))}
          onAbort={onAbortMission}
        />
      </div>

      {/* Collapsible Right Artifacts & Browser Drawer */}
      {showRightDrawer && (
        <aside className="w-[380px] shrink-0 bg-[#181818] border-l border-white/[0.06] flex flex-col">
          <div className="h-11 px-3 border-b border-white/[0.06] flex items-center justify-between">
            <div className="flex items-center gap-1">
              {(
                [
                  ["plan.md", "Plan"],
                  ["tasks.md", "Tasks"],
                  ["walkthrough.md", "Walkthrough"],
                  ["browser", "Browser"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setInspectorTab(id)}
                  className={`px-2 py-1 rounded-md text-xs transition ${
                    inspectorTab === id
                      ? "bg-[#262626] text-gray-100 font-medium"
                      : "text-gray-400 hover:text-gray-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {inspectorTab !== "browser" && (
              <button
                onClick={() => setViewMode((m) => (m === "preview" ? "comment" : "preview"))}
                className="px-2 py-1 rounded-md bg-white/[0.06] text-[11px] text-gray-300 flex items-center gap-1"
              >
                <Eye className="w-3 h-3" />
                {viewMode === "preview" ? "Comment" : "Preview"}
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto bg-[#111111]">
            {inspectorTab === "browser" ? (
              <BrowserPane
                browserState={browserState}
                onUpdate={onBrowserUpdate}
                onVisualFix={(inst) => onStartMission(inst, false)}
              />
            ) : !artifactContent ? (
              <div className="p-4 text-xs text-gray-500 flex items-center gap-2">
                <FileText className="w-4 h-4" /> No {inspectorTab} generated yet.
              </div>
            ) : viewMode === "preview" ? (
              <div className="p-4">
                <MemoMarkdown content={artifactContent} />
              </div>
            ) : (
              <div className="p-2.5 font-mono text-[12px] space-y-0.5">
                {artifactLines.map((lineText, idx) => {
                  const lineNum = idx + 1;
                  const lineComments = comments.filter(
                    (c) => c.artifact_name === inspectorTab && c.line_number === lineNum
                  );
                  return (
                    <div key={lineNum} className="group">
                      <div className="flex items-start gap-2 hover:bg-white/[0.04] px-1.5 py-0.5 rounded">
                        <span className="w-6 text-right text-gray-600 select-none shrink-0">
                          {lineNum}
                        </span>
                        <span className="flex-1 text-gray-200 whitespace-pre-wrap break-words">
                          {lineText || " "}
                        </span>
                        <button
                          onClick={() => setCommentLine({ line: lineNum, text: lineText })}
                          className="opacity-0 group-hover:opacity-100 text-gray-300 p-0.5"
                          title="Add inline comment"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {lineComments.map((c, ci) => (
                        <div
                          key={ci}
                          className="ml-8 my-1 px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[11px]"
                        >
                          {c.comment}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {commentLine && (
            <form
              onSubmit={submitComment}
              className="p-2.5 border-t border-white/[0.06] bg-[#181818] flex items-center gap-2"
            >
              <input
                autoFocus
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder={`Comment on line ${commentLine.line}...`}
                className="flex-1 bg-[#111111] border border-white/[0.08] rounded-md px-2.5 py-1 text-xs text-gray-100"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded-md bg-white text-black text-xs font-medium"
              >
                Send
              </button>
            </form>
          )}
        </aside>
      )}
    </div>
  );
};
