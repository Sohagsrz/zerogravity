import React, { useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Cpu,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
} from "lucide-react";
import type { AgentStatus, AutonomyMode, MissionState } from "../types";

interface Props {
  mission: MissionState | null;
  workspacePath: string;
  autonomyMode: AutonomyMode;
  onAutonomyChange: (mode: AutonomyMode) => void;
  onStartMission: (prompt: string, useReasoning: boolean) => void;
  onApprove: () => void;
  onPause: () => void;
  onResume: () => void;
  onAbort: () => void;
  onRollback: () => void;
}

const STATUS_DOT: Record<AgentStatus, string> = {
  Idle: "bg-slate-500",
  Planning: "bg-sky-400 animate-pulse",
  Executing: "bg-amber-400 animate-pulse",
  Verifying: "bg-violet-400 animate-pulse",
  "Needs Review": "bg-orange-400 animate-pulse",
  Paused: "bg-yellow-400",
  Completed: "bg-emerald-400",
  Aborted: "bg-rose-400",
  Error: "bg-red-500",
};

const STATUS_PILL: Record<AgentStatus, string> = {
  Idle: "text-slate-400 bg-slate-800/60 border-slate-700/50",
  Planning: "text-sky-300 bg-sky-500/10 border-sky-500/25",
  Executing: "text-amber-300 bg-amber-500/10 border-amber-500/25",
  Verifying: "text-violet-300 bg-violet-500/10 border-violet-500/25",
  "Needs Review": "text-orange-300 bg-orange-500/15 border-orange-500/30",
  Paused: "text-yellow-300 bg-yellow-500/10 border-yellow-500/25",
  Completed: "text-emerald-300 bg-emerald-500/10 border-emerald-500/25",
  Aborted: "text-rose-300 bg-rose-500/10 border-rose-500/25",
  Error: "text-red-300 bg-red-500/10 border-red-500/25",
};

export const MissionControlPane: React.FC<Props> = ({
  mission,
  workspacePath,
  autonomyMode,
  onAutonomyChange,
  onStartMission,
  onApprove,
  onPause,
  onResume,
  onAbort,
  onRollback,
}) => {
  const [prompt, setPrompt] = useState("");
  const [useReasoning, setUseReasoning] = useState(false);

  const ramGb = mission?.estimated_ram_gb || 0;
  const ramPct = Math.min(100, (ramGb / 11.5) * 100);
  const ctxUsed = mission?.context_tokens || 0;
  const ctxMax = mission?.max_context_tokens || 8192;
  const ctxPct = Math.min(100, (ctxUsed / ctxMax) * 100);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    onStartMission(prompt.trim(), useReasoning);
    setPrompt("");
  };

  return (
    <aside className="w-[296px] shrink-0 bg-[#131722] border-r border-[#232b3d] flex flex-col h-full select-none">
      <form onSubmit={handleSubmit} className="p-3 border-b border-[#232b3d] space-y-2.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="font-medium text-slate-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-sky-400" />
            New Mission
          </span>
          <span className="font-mono text-[10px] text-slate-500 truncate max-w-[140px]" title={workspacePath}>
            {workspacePath === "." ? "workspace" : workspacePath.split("/").pop()}
          </span>
        </div>

        <div className="rounded-xl bg-[#0d1117] border border-[#232b3d] focus-within:border-sky-500/60 transition p-2.5 space-y-2 shadow-inner">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") handleSubmit(e);
            }}
            placeholder="Ask ZeroGravity to plan, build, or verify..."
            rows={3}
            className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none resize-none leading-relaxed"
          />
          <div className="flex items-center justify-between pt-1 border-t border-[#1e2536]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setUseReasoning((v) => !v)}
                className={`px-2 py-0.5 rounded-full text-[10px] border transition ${
                  useReasoning
                    ? "bg-violet-500/15 text-violet-300 border-violet-500/40"
                    : "bg-[#181e2c] text-slate-400 border-[#232b3d] hover:text-slate-200"
                }`}
              >
                {useReasoning ? "Reasoning" : "Fast Coder"}
              </button>
              <select
                value={autonomyMode}
                onChange={(e) => onAutonomyChange(e.target.value as AutonomyMode)}
                className="bg-[#181e2c] border border-[#232b3d] rounded-full px-2 py-0.5 text-[10px] text-slate-300 focus:outline-none"
              >
                <option value="plan_approval">Review Plan</option>
                <option value="full_auto">Autonomous</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-6 h-6 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 flex items-center justify-center transition shadow-sm"
              title="Launch Mission (Cmd+Enter)"
            >
              <ArrowUpRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>
        </div>
      </form>

      {mission && (
        <div className="px-3 py-2.5 border-b border-[#232b3d] bg-[#0f141e] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-slate-400">
              Mission <span className="text-slate-200">#{mission.id}</span>
            </span>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full border font-medium flex items-center gap-1.5 ${
                STATUS_PILL[mission.status]
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[mission.status]}`} />
              {mission.status}
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {mission.status === "Needs Review" && (
              <button
                onClick={onApprove}
                className="flex-1 py-1 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-semibold flex items-center justify-center gap-1 transition"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Proceed
              </button>
            )}
            {mission.status === "Paused" ? (
              <button
                onClick={onResume}
                className="p-1.5 rounded-lg bg-[#181e2c] hover:bg-[#232b3d] text-emerald-300 border border-[#232b3d]"
                title="Resume"
              >
                <Play className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                onClick={onPause}
                className="p-1.5 rounded-lg bg-[#181e2c] hover:bg-[#232b3d] text-amber-300 border border-[#232b3d]"
                title="Pause"
              >
                <Pause className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={onAbort}
              className="p-1.5 rounded-lg bg-[#181e2c] hover:bg-[#232b3d] text-rose-300 border border-[#232b3d]"
              title="Abort Mission"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
            {mission.checkpoint_sha && (
              <button
                onClick={onRollback}
                className="ml-auto px-2 py-1 rounded-lg bg-[#181e2c] hover:bg-rose-950/60 text-slate-300 hover:text-rose-200 border border-[#232b3d] text-[11px] flex items-center gap-1 transition"
                title={`Rollback to ${mission.checkpoint_sha.slice(0, 8)}`}
              >
                <RotateCcw className="w-3 h-3" />
                Revert
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-500 px-1">
          Active Agents
        </div>
        {(mission?.agents || [
          { id: "arch", role: "Architect/Planner", status: "Idle", current_task: "Waiting for mission" },
          { id: "code", role: "Coder", status: "Idle", current_task: "Waiting for mission" },
          { id: "brow", role: "Browser Verifier", status: "Idle", current_task: "Waiting for mission" },
          { id: "sh", role: "Shell Runner", status: "Idle", current_task: "Waiting for mission" },
        ]).map((agent) => (
          <div
            key={agent.id}
            className="p-2.5 rounded-xl bg-[#181e2c]/70 border border-[#232b3d] hover:border-[#313c54] transition space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT[agent.status as AgentStatus]}`} />
                <span className="text-xs font-medium text-slate-100 truncate">
                  {agent.role}
                </span>
              </div>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full border ${
                  STATUS_PILL[agent.status as AgentStatus]
                }`}
              >
                {agent.status}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 truncate pl-4">
              {agent.current_task || "Ready"}
            </div>
          </div>
        ))}
      </div>

      <div className="p-3 border-t border-[#232b3d] bg-[#0f141e] space-y-2.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Cpu className="w-3 h-3 text-sky-400" />
              Unified RAM
            </span>
            <span className="font-mono text-slate-200 text-[11px]">
              {ramGb.toFixed(1)} / 11.5 GB
            </span>
          </div>
          <div className="h-1 bg-[#0d1117] rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                ramPct > 85 ? "bg-amber-400" : "bg-sky-400"
              }`}
              style={{ width: `${ramPct}%` }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Activity className="w-3 h-3 text-violet-400" />
              Context Window
            </span>
            <span className="font-mono text-slate-200 text-[11px]">
              {ctxUsed} / {ctxMax}
            </span>
          </div>
          <div className="h-1 bg-[#0d1117] rounded-full overflow-hidden">
            <div
              className="h-full bg-violet-400 rounded-full transition-all"
              style={{ width: `${ctxPct}%` }}
            />
          </div>
        </div>
      </div>
    </aside>
  );
};
