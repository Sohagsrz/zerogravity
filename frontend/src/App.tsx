import React, { useEffect, useState } from "react";
import { api } from "./api";
import type {
  ArtifactComment,
  AutonomyMode,
  BrowserUpdate,
  ConversationItem,
  MissionState,
  ProjectItem,
  ThoughtEvent,
  ZeroGravityConfig,
} from "./types";
import { AgentManagerView } from "./components/AgentManagerView";
import { WorkbenchView } from "./components/WorkbenchView";
import { CommandPalette, type PaletteAction } from "./components/CommandPalette";
import { SettingsModal } from "./components/SettingsModal";
import { PluginsMCPModal } from "./components/PluginsMCPModal";
import { AutomationsModal } from "./components/AutomationsModal";
import { SetupWizardModal, type PullProgress } from "./components/SetupWizardModal";

type Surface = "mission_control" | "workbench";

export default function App() {
  const [surface, setSurface] = useState<Surface>("mission_control");
  const [showSidePanel, setShowSidePanel] = useState(true);
  const [showBottomPanel, setShowBottomPanel] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const [automationsOpen, setAutomationsOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [pullProgress, setPullProgress] = useState<PullProgress | null>(null);

  const [config, setConfig] = useState<ZeroGravityConfig | null>(null);
  const [mission, setMission] = useState<MissionState | null>(null);
  const [missions, setMissions] = useState<MissionState[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [generalChats, setGeneralChats] = useState<ConversationItem[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [thoughts, setThoughts] = useState<ThoughtEvent[]>([]);
  const [streamingByConv, setStreamingByConv] = useState<Record<string, string>>({});
  const [pendingCommand, setPendingCommand] = useState<{ mission_id: string; command: string } | null>(null);
  const [artifacts, setArtifacts] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<ArtifactComment[]>([]);
  const [browserState, setBrowserState] = useState<BrowserUpdate | null>(null);

  const refreshProjectsAndChats = async (pid?: string) => {
    try {
      const pr = await api.listProjects();
      const plist: ProjectItem[] = pr.projects || [];
      setProjects(plist);
      const gr = await api.listConversations("general");
      setGeneralChats(gr.conversations || []);
      const targetPid = pid || activeProjectId || plist[0]?.id || "general";
      if (targetPid && targetPid !== activeProjectId) setActiveProjectId(targetPid);
      if (targetPid && targetPid !== "general") {
        const cr = await api.listConversations(targetPid);
        const clist: ConversationItem[] = cr.conversations || [];
        setConversations(clist);
        if (!activeConversationId && clist[0]) setActiveConversationId(clist[0].id);
      }
    } catch {
      // Backend starting up
    }
  };

  useEffect(() => {
    api.getConfig().then((cfg) => {
      setConfig(cfg);
      if (cfg && cfg.setup_completed === false) {
        setSetupOpen(true);
      }
    }).catch(() => {});
    api.listMissions().then((r) => setMissions(r.missions || [])).catch(() => {});
    refreshProjectsAndChats();
    api
      .getArtifacts()
      .then((res) => {
        setArtifacts(res.artifacts || {});
        setComments(res.comments || []);
      })
      .catch(() => {});

    const ws = new WebSocket(api.wsEventsUrl);
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === "mission_state" && msg.data) {
          setMission(msg.data);
          setMissions((prev) => {
            const exists = prev.some((m) => m.id === msg.data.id);
            return exists
              ? prev.map((m) => (m.id === msg.data.id ? msg.data : m))
              : [msg.data, ...prev];
          });
        }
        if (msg.type === "stream_chunk" && msg.data?.chunk) {
          const cid = msg.data.conversation_id || "__active__";
          setStreamingByConv((prev) => ({
            ...prev,
            [cid]: (prev[cid] || "") + msg.data.chunk,
          }));
        }
        if (msg.type === "stream_end" && msg.data) {
          const cid = msg.data.conversation_id || "__active__";
          setStreamingByConv((prev) => {
            const copy = { ...prev };
            delete copy[cid];
            return copy;
          });
        }
        if (msg.type === "conversation_updated" && msg.data) {
          const isGeneral = msg.data.project_id === "general";
          const updater = (prev: ConversationItem[]) => {
            const exists = prev.some((c) => c.id === msg.data.id);
            return exists
              ? prev.map((c) => (c.id === msg.data.id ? msg.data : c))
              : [msg.data, ...prev];
          };
          if (isGeneral) setGeneralChats(updater);
          else setConversations(updater);
        }
        if (msg.type === "thought") setThoughts((p) => [...p.slice(-200), msg.data]);
        if (msg.type === "model_pull_progress" && msg.data) {
          setPullProgress(msg.data);
        }
        if (msg.type === "command_approval_required" && msg.data) {
          setPendingCommand(msg.data);
        }
        if (msg.type === "artifact_updated") setArtifacts(msg.data);
        if (msg.type === "browser_update") setBrowserState(msg.data);
      } catch {
        // Ignore malformed frame
      }
    };
    return () => ws.close();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === "Escape") {
        e.preventDefault();
        api.abortMission();
      }
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === "e") {
        e.preventDefault();
        setSurface((s) => (s === "mission_control" ? "workbench" : "mission_control"));
      }
      if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        setShowSidePanel((v) => !v);
      }
      if (e.key.toLowerCase() === "j") {
        e.preventDefault();
        setShowBottomPanel((v) => !v);
      }
      if (e.key === ",") {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleStartMission = async (prompt: string, useReasoning: boolean) => {
    setThoughts([]);
    let convId = activeConversationId;
    if (!convId && activeProjectId) {
      const created = await api.createConversation(activeProjectId, prompt.slice(0, 48));
      convId = created.conversation?.id || null;
      setActiveConversationId(convId);
    }
    const m = await api.startMission({
      prompt,
      workspace_path: config?.workspace_path,
      project_id: activeProjectId || undefined,
      conversation_id: convId || undefined,
      autonomy_mode: config?.autonomy_mode,
      use_reasoning_model: useReasoning,
    });
    setMission(m);
    refreshProjectsAndChats(activeProjectId || undefined);
  };

  const handleSelectProject = async (id: string) => {
    setActiveProjectId(id);
    setActiveConversationId(null);
    if (id !== "general") {
      const res = await api.activateProject(id);
      if (res.artifacts) setArtifacts(res.artifacts);
    }
    await refreshProjectsAndChats(id);
  };

  const handleDeleteProject = async (id: string) => {
    await api.deleteProject(id);
    if (activeProjectId === id) {
      setActiveProjectId("general");
      setActiveConversationId(null);
    }
    await refreshProjectsAndChats();
  };

  const handleCreateProject = async (name: string, path: string) => {
    const res = await api.addProject(name, path);
    if (res.project?.id) await handleSelectProject(res.project.id);
  };

  const handleCreateConversation = async (projectId?: string) => {
    const pid = projectId || activeProjectId || "general";
    const res = await api.createConversation(pid, pid === "general" ? "Just Chat" : "New Conversation");
    if (res.conversation?.id) {
      setActiveProjectId(pid);
      setActiveConversationId(res.conversation.id);
      await refreshProjectsAndChats(pid);
    }
  };

  const handleAutonomyChange = async (mode: AutonomyMode) => {
    if (!config) return;
    const next = { ...config, autonomy_mode: mode };
    setConfig(next);
    await api.saveConfig(next);
  };

  const handleModelChange = async (model: string) => {
    if (!config) return;
    const next = { ...config, models: { ...config.models, primary_model: model } };
    setConfig(next);
    await api.saveConfig(next);
  };

  const handleAddComment = async (
    artifactName: string,
    lineNumber: number,
    lineText: string,
    comment: string
  ) => {
    const res = await api.addArtifactComment({
      artifact_name: artifactName,
      line_number: lineNumber,
      line_text: lineText,
      comment,
    });
    if (res.artifacts) setArtifacts(res.artifacts);
    if (res.comment) setComments((p) => [...p, res.comment]);
  };

  const paletteActions: PaletteAction[] = [
    {
      id: "switch-mc",
      label: "Switch to Agent Conversations",
      shortcut: "⌘E",
      category: "View",
      run: () => setSurface("mission_control"),
    },
    {
      id: "switch-wb",
      label: "Switch to Open IDE (Workbench)",
      shortcut: "⌘E",
      category: "View",
      run: () => setSurface("workbench"),
    },
    {
      id: "git-rollback",
      label: "Rollback to Git Checkpoint",
      category: "Git",
      run: () => { api.rollbackMission(); },
    },
    {
      id: "emergency-stop",
      label: "Stop Active Mission",
      shortcut: "⌘⇧Esc",
      category: "Agent",
      run: () => { api.abortMission(); },
    },
  ];

  return (
    <div className="h-screen w-screen flex flex-col bg-[#111111] text-[#E5E5E5] overflow-hidden">
      {surface === "mission_control" ? (
        <AgentManagerView
          mission={mission}
          missions={missions}
          projects={projects}
          activeProjectId={activeProjectId}
          conversations={conversations}
          generalChats={generalChats}
          activeConversationId={activeConversationId}
          activeModel={config?.models.primary_model || "qwen2.5-coder:7b"}
          availableModels={
            config?.models.synced_models?.[config.models.provider || "ollama"] || [
              "qwen2.5-coder:7b",
              "deepseek-coder-v2:latest",
              "qwen3.5:latest",
            ]
          }
          autonomyMode={config?.autonomy_mode || "plan_approval"}
          ramGb={mission?.estimated_ram_gb || 0}
          streamingText={
            (activeConversationId && streamingByConv[activeConversationId]) ||
            streamingByConv["__active__"] ||
            ""
          }
          thoughts={thoughts}
          pendingCommand={pendingCommand}
          artifacts={artifacts}
          comments={comments}
          browserState={browserState}
          onModelChange={handleModelChange}
          onAutonomyChange={handleAutonomyChange}
          onStartMission={handleStartMission}
          onSelectMission={async (id) => {
            const m = await api.selectMission(id);
            setMission(m);
          }}
          onApproveMission={() => api.approveMission()}
          onDecideCommand={async (mid, allowed) => {
            await api.decideCommand(mid, allowed);
            setPendingCommand(null);
          }}
          onAbortMission={() => api.abortMission()}
          onSelectProject={handleSelectProject}
          onCreateProject={handleCreateProject}
          onDeleteProject={handleDeleteProject}
          onSelectConversation={async (id) => {
            setActiveConversationId(id);
            const conv = conversations.find((c) => c.id === id);
            const lastMid = conv?.mission_ids?.[conv.mission_ids.length - 1];
            if (lastMid) {
              try {
                const m = await api.selectMission(lastMid);
                setMission(m);
              } catch {
                // Previous session mission
              }
            }
          }}
          onCreateConversation={handleCreateConversation}
          onDeleteConversation={async (id) => {
            await api.deleteConversation(id);
            if (activeConversationId === id) setActiveConversationId(null);
            await refreshProjectsAndChats(activeProjectId || undefined);
          }}
          onAddComment={handleAddComment}
          onBrowserUpdate={setBrowserState}
          onOpenIDE={() => setSurface("workbench")}
          onOpenPlugins={() => setPluginsOpen(true)}
          onOpenAutomations={() => setAutomationsOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      ) : (
        <div className="h-screen w-screen flex flex-col">
          <header className="h-10 shrink-0 bg-[#181818] border-b border-white/[0.06] px-4 flex items-center justify-between">
            <span className="text-xs font-medium text-gray-300">
              ZeroGravity IDE
            </span>
            <button
              onClick={() => setSurface("mission_control")}
              className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-gray-200"
            >
              ← Back to Agent Manager
            </button>
          </header>
          <WorkbenchView
            config={config}
            mission={mission}
            thoughts={thoughts}
            artifacts={artifacts}
            browserState={browserState}
            showSidePanel={showSidePanel}
            showBottomPanel={showBottomPanel}
            onToggleBottomPanel={() => setShowBottomPanel((v) => !v)}
            onBrowserUpdate={setBrowserState}
            onSaveConfig={async (next) => {
              const saved = await api.saveConfig(next);
              setConfig(saved);
            }}
            onStartMission={handleStartMission}
            onApproveMission={() => api.approveMission()}
          />
        </div>
      )}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        actions={paletteActions}
      />

      <SettingsModal
        open={settingsOpen}
        config={config}
        activeConversationId={activeConversationId}
        pullProgress={pullProgress}
        onClose={() => setSettingsOpen(false)}
        onSave={async (next) => {
          const saved = await api.saveConfig(next);
          setConfig(saved);
        }}
        onOpenSetupWizard={() => setSetupOpen(true)}
      />

      <PluginsMCPModal
        open={pluginsOpen}
        config={config}
        onClose={() => setPluginsOpen(false)}
        onConfigUpdated={setConfig}
      />

      <AutomationsModal
        open={automationsOpen}
        activeProjectId={activeProjectId}
        onClose={() => setAutomationsOpen(false)}
      />

      <SetupWizardModal
        open={setupOpen}
        config={config}
        pullProgress={pullProgress}
        onClose={() => setSetupOpen(false)}
        onFinish={async (next) => {
          const saved = await api.saveConfig(next);
          setConfig(saved);
        }}
        onSelectProject={handleCreateProject}
      />
    </div>
  );
}
