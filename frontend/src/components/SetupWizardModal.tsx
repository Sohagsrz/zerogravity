import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Download,
  FolderOpen,
  MessageSquare,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api";
import type { ZeroGravityConfig } from "../types";

export interface PullProgress {
  model: string;
  status: string;
  completed: number;
  total: number;
  percent: number;
}

interface Props {
  open: boolean;
  config: ZeroGravityConfig | null;
  pullProgress: PullProgress | null;
  onClose: () => void;
  onFinish: (updated: ZeroGravityConfig) => Promise<void>;
  onSelectProject: (name: string, path: string) => Promise<void>;
}

const RECOMMENDED_MODELS = [
  {
    id: "llama3.2:3b",
    title: "Llama 3.2 (3B)",
    size: "~2.0 GB",
    desc: "Ultra-fast lightweight chat & quick edits",
    tag: "Lightweight",
  },
  {
    id: "qwen2.5-coder:7b",
    title: "Qwen 2.5 Coder (7B)",
    size: "~4.7 GB",
    desc: "Recommended for 16 GB RAM — fast coding & tool calls",
    tag: "Recommended",
  },
  {
    id: "deepseek-r1:7b",
    title: "DeepSeek-R1 (7B)",
    size: "~4.7 GB",
    desc: "Step-by-step reasoning & planning (<think>)",
    tag: "Reasoning",
  },
  {
    id: "qwen2.5vl:7b",
    title: "Qwen 2.5 VL (7B)",
    size: "~6.0 GB",
    desc: "Visual UI & browser screenshot verification",
    tag: "Vision",
  },
  {
    id: "qwen2.5-coder:14b",
    title: "Qwen 2.5 Coder (14B)",
    size: "~9.0 GB",
    desc: "Maximum local coding quality (fits 11.5 GB cap)",
    tag: "Pro 14B",
  },
];

export const SetupWizardModal: React.FC<Props> = ({
  open,
  config,
  pullProgress,
  onClose,
  onFinish,
  onSelectProject,
}) => {
  const [ollamaOk, setOllamaOk] = useState<boolean | null>(null);
  const [installed, setInstalled] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>(
    config?.models.primary_model || "qwen2.5-coder:7b"
  );
  const [customModel, setCustomModel] = useState("");
  const [pullingModel, setPullingModel] = useState<string | null>(null);

  const refreshStatus = async () => {
    try {
      const s = await api.getSetupStatus();
      setOllamaOk(s.ollama_running);
      setInstalled(s.installed_models || []);
      if (s.installed_models?.length && !s.installed_models.includes(selectedModel)) {
        setSelectedModel(s.installed_models[0]);
      }
    } catch {
      setOllamaOk(false);
    }
  };

  useEffect(() => {
    if (open) refreshStatus();
  }, [open]);

  useEffect(() => {
    if (pullProgress && pullProgress.status === "success") {
      setPullingModel(null);
      setSelectedModel(pullProgress.model);
      refreshStatus();
    } else if (pullProgress && (pullProgress.status.startsWith("error:") || pullProgress.status === "paused")) {
      setPullingModel(null);
    }
  }, [pullProgress]);

  if (!open) return null;

  const handleInstall = async (modelId: string) => {
    if (!modelId.trim()) return;
    setPullingModel(modelId);
    await api.pullOllamaModel(modelId.trim());
  };

  const handleComplete = async (pickFolder: boolean) => {
    if (pickFolder) {
      const picked = await api.pickProjectFolder();
      if (picked.path) {
        await onSelectProject(picked.name || "Project", picked.path);
      }
    }
    if (config) {
      await onFinish({
        ...config,
        setup_completed: true,
        models: {
          ...config.models,
          provider: "ollama",
          primary_model: selectedModel,
          synced_models: {
            ...(config.models.synced_models || {}),
            ollama: installed.length ? installed : [selectedModel],
          },
        },
      });
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="w-[780px] max-w-full rounded-2xl bg-[#161616] border border-white/[0.12] shadow-2xl overflow-hidden flex flex-col max-h-[90vh] zg-enter">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-white text-black flex items-center justify-center font-bold text-sm">
              Z
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-100">
                Welcome to ZeroGravity
              </h2>
              <p className="text-xs text-gray-400">
                100% local, offline AI workspace — choose & install a model in 1 click.
              </p>
            </div>
          </div>
          {config?.setup_completed && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/[0.08] text-gray-400"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-[#111111]">
          {/* Step 1: Local Ollama Engine */}
          <div className="p-4 rounded-xl bg-[#181818] border border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Cpu className="w-5 h-5 text-sky-400" />
              <div>
                <div className="text-xs font-semibold text-gray-100">
                  Local Inference Engine (Ollama)
                </div>
                <div className="text-[11px] text-gray-400">
                  {ollamaOk === null
                    ? "Checking http://localhost:11434..."
                    : ollamaOk
                    ? `Connected · ${installed.length} local model(s) ready`
                    : "Ollama not detected — install from ollama.com or run setup script"}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-mono ${
                  ollamaOk
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                }`}
              >
                {ollamaOk ? "Online" : "Offline"}
              </span>
              <button
                onClick={refreshStatus}
                className="p-1.5 rounded-lg bg-[#111111] hover:bg-white/[0.08] border border-white/[0.08] text-gray-300"
                title="Re-check Ollama"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Step 2: Choose & Install Local Models */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-gray-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-sky-400" />
              Choose & Install Local Model
            </div>

            <div className="grid grid-cols-1 gap-2">
              {RECOMMENDED_MODELS.map((m) => {
                const isInstalled = installed.includes(m.id);
                const isSelected = selectedModel === m.id;
                const isPulling = pullingModel === m.id;
                return (
                  <div
                    key={m.id}
                    onClick={() => isInstalled && setSelectedModel(m.id)}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition ${
                      isSelected
                        ? "bg-[#1D222B] border-sky-500/50"
                        : "bg-[#181818] border-white/[0.08] hover:border-white/[0.16]"
                    } ${isInstalled ? "cursor-pointer" : ""}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-gray-100">{m.title}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-gray-300">
                          {m.size}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">
                          {m.tag}
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-400 mt-0.5">{m.desc}</div>
                    </div>

                    <div className="shrink-0">
                      {isInstalled ? (
                        <button
                          type="button"
                          onClick={() => setSelectedModel(m.id)}
                          className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                            isSelected
                              ? "bg-emerald-500 text-black font-semibold"
                              : "bg-white/[0.08] text-gray-200 hover:bg-white/[0.14]"
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {isSelected ? "Selected" : "Use"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!ollamaOk || Boolean(pullingModel)}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleInstall(m.id);
                          }}
                          className="px-3 py-1 rounded-lg bg-white hover:bg-gray-200 disabled:opacity-40 text-black text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {isPulling ? "Downloading..." : "Install"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Custom Model Pull */}
            <div className="flex gap-2 pt-1">
              <input
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                placeholder="Or pull any Ollama tag (e.g. qwen2.5:14b, codellama:7b)..."
                className="flex-1 bg-[#181818] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs font-mono text-gray-100"
              />
              <button
                type="button"
                disabled={!ollamaOk || !customModel.trim() || Boolean(pullingModel)}
                onClick={() => handleInstall(customModel)}
                className="px-3 py-1.5 rounded-lg bg-white/[0.1] hover:bg-white/[0.18] disabled:opacity-40 text-xs text-gray-100 font-medium"
              >
                Pull Tag
              </button>
            </div>

            {/* Live Download Progress Bar */}
            {pullProgress && (
              <div className="p-3 rounded-xl bg-[#181818] border border-sky-500/30 space-y-1.5 zg-enter">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-sky-300">
                    {pullProgress.model} — {pullProgress.status}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-200">{pullProgress.percent}%</span>
                    {pullingModel && (
                      <button
                        type="button"
                        onClick={() => api.stopPullOllamaModel(pullProgress.model)}
                        className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-[11px]"
                      >
                        Pause / Stop
                      </button>
                    )}
                  </div>
                </div>
                <div className="h-2 bg-[#0B0D10] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-all duration-200"
                    style={{ width: `${pullProgress.percent}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-white/[0.08] bg-[#141414] flex items-center justify-between">
          <span className="text-xs text-gray-500">
            Selected: <code className="text-gray-200">{selectedModel}</code>
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleComplete(false)}
              className="px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-gray-100 flex items-center gap-1.5"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Start Just Chat
            </button>
            <button
              type="button"
              onClick={() => handleComplete(true)}
              className="px-4 py-2 rounded-xl bg-white hover:bg-gray-200 text-black text-xs font-semibold flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Choose Project Folder & Start
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
