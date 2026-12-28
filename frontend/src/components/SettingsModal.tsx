import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Plug,
  RefreshCw,
  Save,
  Sliders,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { api } from "../api";
import type { ZeroGravityConfig } from "../types";
import type { PullProgress } from "./SetupWizardModal";

interface Props {
  open: boolean;
  config: ZeroGravityConfig | null;
  activeConversationId?: string | null;
  pullProgress?: PullProgress | null;
  onClose: () => void;
  onSave: (cfg: ZeroGravityConfig) => Promise<void>;
  onOpenSetupWizard?: () => void;
}

const PROVIDERS = [
  { id: "ollama", name: "Ollama (Local)", defaultUrl: "http://localhost:11434", needsKey: false },
  { id: "openai", name: "OpenAI", defaultUrl: "https://api.openai.com/v1", needsKey: true },
  { id: "anthropic", name: "Anthropic (Claude)", defaultUrl: "https://api.anthropic.com/v1", needsKey: true },
  { id: "gemini", name: "Google Gemini", defaultUrl: "https://generativelanguage.googleapis.com/v1beta", needsKey: true },
  { id: "openrouter", name: "OpenRouter", defaultUrl: "https://openrouter.ai/api/v1", needsKey: true },
  { id: "groq", name: "Groq", defaultUrl: "https://api.groq.com/openai/v1", needsKey: true },
  { id: "mistral", name: "Mistral AI", defaultUrl: "https://api.mistral.ai/v1", needsKey: true },
  { id: "deepseek", name: "DeepSeek", defaultUrl: "https://api.deepseek.com/v1", needsKey: true },
  { id: "xai", name: "xAI (Grok)", defaultUrl: "https://api.x.ai/v1", needsKey: true },
  { id: "custom", name: "LM Studio / Custom OpenAI", defaultUrl: "http://localhost:1234/v1", needsKey: false },
] as const;

export const SettingsModal: React.FC<Props> = ({ open, config, activeConversationId, pullProgress, onClose, onSave, onOpenSetupWizard }) => {
  const [tab, setTab] = useState<"providers" | "local_llms" | "brain" | "prompts" | "mcp">("providers");
  const [localModels, setLocalModels] = useState<Array<{ name: string; size_gb: number; parameter_size: string; quantization: string }>>([]);
  const [installTag, setInstallTag] = useState("");
  const [syncingAll, setSyncingAll] = useState(false);
  const [brainEntries, setBrainEntries] = useState<Array<{ id: string; title: string; content: string; scope?: string }>>([]);
  const [brainTitle, setBrainTitle] = useState("");
  const [brainContent, setBrainContent] = useState("");
  const [brainScope, setBrainScope] = useState<"central" | "project" | "chat">("central");
  const [draft, setDraft] = useState<ZeroGravityConfig | null>(config);
  const [selectedProvider, setSelectedProvider] = useState<string>(config?.models.provider || "ollama");
  const [showKey, setShowKey] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (config) {
      setDraft(config);
      setSelectedProvider(config.models.provider || "ollama");
    }
    if (open) {
      api.listMemory(activeConversationId).then((r) => setBrainEntries(r.entries || [])).catch(() => {});
      api.listOllamaModels().then((r) => setLocalModels(r.models || [])).catch(() => {});
    }
  }, [config, open, activeConversationId]);

  useEffect(() => {
    if (pullProgress?.status === "success" && open) {
      api.listOllamaModels().then((r) => setLocalModels(r.models || [])).catch(() => {});
    }
  }, [pullProgress, open]);

  if (!open || !draft) return null;

  const provMeta = PROVIDERS.find((p) => p.id === selectedProvider) || PROVIDERS[0];
  const baseUrl =
    draft.models.provider_urls?.[selectedProvider] ?? provMeta.defaultUrl;
  const apiKey = draft.models.api_keys?.[selectedProvider] ?? "";
  const syncedList = draft.models.synced_models?.[selectedProvider] || [];

  const updateUrl = (val: string) => {
    setDraft({
      ...draft,
      models: {
        ...draft.models,
        provider_urls: { ...(draft.models.provider_urls || {}), [selectedProvider]: val },
      },
    });
  };

  const updateKey = (val: string) => {
    setDraft({
      ...draft,
      models: {
        ...draft.models,
        api_keys: { ...(draft.models.api_keys || {}), [selectedProvider]: val },
      },
    });
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await api.syncProvider({
        provider: selectedProvider,
        base_url: baseUrl,
        api_key: apiKey,
      });
      if (res.ok) {
        const nextModels = res.models || [];
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                models: {
                  ...prev.models,
                  provider: selectedProvider,
                  primary_model: nextModels[0] || prev.models.primary_model,
                  synced_models: {
                    ...(prev.models.synced_models || {}),
                    [selectedProvider]: nextModels,
                  },
                },
              }
            : prev
        );
        setSyncResult({
          ok: true,
          msg: `Connected (${res.latency_ms}ms) · ${nextModels.length} models synced`,
        });
      } else {
        setSyncResult({ ok: false, msg: res.error || "Connection failed" });
      }
    } catch (err) {
      setSyncResult({ ok: false, msg: String(err) });
    } finally {
      setSyncing(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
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
        {/* Header */}
        <div className="h-12 px-5 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="text-sm font-semibold text-gray-100">Settings</span>
            <div className="flex items-center gap-1 bg-[#111111] p-0.5 rounded-lg border border-white/[0.06] text-xs">
              {(
                [
                  ["providers", "API Providers", KeyRound],
                  ["local_llms", "Local LLMs", Cpu],
                  ["brain", "Chat Brain", KeyRound],
                  ["prompts", "System Prompts", Sliders],
                  ["mcp", "MCP Servers", Plug],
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

        {/* Body */}
        <div className="flex-1 min-h-0 flex">
          {tab === "providers" && (
            <>
              {/* Provider List */}
              <div className="w-56 border-r border-white/[0.08] bg-[#141414] overflow-y-auto p-2 space-y-0.5">
                {PROVIDERS.map((p) => {
                  const isActive = draft.models.provider === p.id;
                  const count = (draft.models.synced_models?.[p.id] || []).length;
                  return (
                    <button
                      key={p.id}
                      onClick={() => {
                        setSelectedProvider(p.id);
                        setSyncResult(null);
                      }}
                      className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between transition ${
                        selectedProvider === p.id
                          ? "bg-[#262626] text-gray-100 font-medium"
                          : "text-gray-400 hover:bg-white/[0.04] hover:text-gray-200"
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {count > 0 && (
                          <span className="text-[10px] font-mono text-gray-500">{count}</span>
                        )}
                        {isActive && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="Active Provider" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Provider Details & Sync */}
              <div className="flex-1 p-5 overflow-y-auto space-y-4 bg-[#111111]">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-100">{provMeta.name}</h3>
                    <p className="text-xs text-gray-500">
                      Configure endpoint, API key, and sync live models.
                    </p>
                  </div>
                  <button
                    onClick={() =>
                      setDraft({
                        ...draft,
                        models: { ...draft.models, provider: selectedProvider },
                      })
                    }
                    className={`px-3 py-1 rounded-lg text-xs font-medium border transition ${
                      draft.models.provider === selectedProvider
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        : "bg-[#1A1A1A] text-gray-300 border-white/[0.08] hover:bg-[#242424]"
                    }`}
                  >
                    {draft.models.provider === selectedProvider ? "Active Provider" : "Use This Provider"}
                  </button>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="text-gray-400">API Base URL</span>
                  <input
                    value={baseUrl}
                    onChange={(e) => updateUrl(e.target.value)}
                    className="w-full bg-[#181818] border border-white/[0.08] rounded-lg px-3 py-2 font-mono text-xs text-gray-100 focus:outline-none focus:border-white/[0.2]"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="text-gray-400">
                    API Key {provMeta.needsKey ? "(Required)" : "(Optional)"}
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type={showKey ? "text" : "password"}
                      value={apiKey}
                      onChange={(e) => updateKey(e.target.value)}
                      placeholder={provMeta.needsKey ? "sk-..." : "Not required for local"}
                      className="flex-1 bg-[#181818] border border-white/[0.08] rounded-lg px-3 py-2 font-mono text-xs text-gray-100 focus:outline-none focus:border-white/[0.2]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="p-2 rounded-lg bg-[#181818] border border-white/[0.08] text-gray-400 hover:text-gray-200"
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleSync}
                    disabled={syncing}
                    className="px-3.5 py-2 rounded-lg bg-white text-black hover:bg-gray-200 text-xs font-semibold flex items-center gap-1.5 transition"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                    {syncing ? "Syncing Models..." : "Test & Sync Models"}
                  </button>

                  {syncResult && (
                    <span
                      className={`text-xs flex items-center gap-1.5 ${
                        syncResult.ok ? "text-emerald-400" : "text-red-400"
                      }`}
                    >
                      {syncResult.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" />
                      )}
                      {syncResult.msg}
                    </span>
                  )}
                </div>

                {/* Synced Models Selector */}
                <div className="pt-2 border-t border-white/[0.06] space-y-2.5">
                  <label className="block space-y-1 text-xs">
                    <span className="text-gray-400">
                      Primary Model ({syncedList.length} synced)
                    </span>
                    {syncedList.length > 0 ? (
                      <select
                        value={draft.models.primary_model}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            models: {
                              ...draft.models,
                              provider: selectedProvider,
                              primary_model: e.target.value,
                            },
                          })
                        }
                        className="w-full bg-[#181818] border border-white/[0.08] rounded-lg px-3 py-2 font-mono text-xs text-gray-100"
                      >
                        {syncedList.map((m) => (
                          <option key={m} value={m} className="bg-[#181818]">
                            {m}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={draft.models.primary_model}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            models: { ...draft.models, primary_model: e.target.value },
                          })
                        }
                        className="w-full bg-[#181818] border border-white/[0.08] rounded-lg px-3 py-2 font-mono text-xs text-gray-100"
                      />
                    )}
                  </label>
                </div>
              </div>
            </>
          )}

          {tab === "local_llms" && (
            <div className="flex-1 p-5 overflow-y-auto space-y-4 bg-[#111111] text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-gray-100">Local LLMs (Ollama)</h3>
                  <p className="text-xs text-gray-500">
                    Install, delete, select, or sync all configured providers.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={syncingAll}
                  onClick={async () => {
                    setSyncingAll(true);
                    try {
                      const res = await api.syncAllProviders();
                      if (res.config) setDraft(res.config);
                      const lm = await api.listOllamaModels();
                      setLocalModels(lm.models || []);
                    } finally {
                      setSyncingAll(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-gray-200 text-black font-semibold flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? "animate-spin" : ""}`} />
                  {syncingAll ? "Syncing All..." : "Sync All"}
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#181818] border border-white/[0.08] space-y-2">
                <div className="font-medium text-gray-200">Install Local Model</div>
                <div className="flex gap-2">
                  <input
                    value={installTag}
                    onChange={(e) => setInstallTag(e.target.value)}
                    placeholder="Model tag (e.g. qwen2.5-coder:7b, deepseek-r1:7b, qwen2.5vl:7b)"
                    className="flex-1 bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 font-mono text-gray-100"
                  />
                  <button
                    type="button"
                    disabled={!installTag.trim()}
                    onClick={async () => {
                      if (!installTag.trim()) return;
                      await api.pullOllamaModel(installTag.trim());
                      setInstallTag("");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-black font-semibold flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Install
                  </button>
                </div>
                {pullProgress && (
                  <div className="pt-1 space-y-1">
                    <div className="flex justify-between items-center font-mono text-[11px] text-sky-300">
                      <span>{pullProgress.model} · {pullProgress.status}</span>
                      <div className="flex items-center gap-2">
                        <span>{pullProgress.percent}%</span>
                        {pullProgress.status !== "success" && pullProgress.status !== "paused" && !pullProgress.status.startsWith("error:") && (
                          <button
                            type="button"
                            onClick={() => api.stopPullOllamaModel(pullProgress.model)}
                            className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-[10px]"
                          >
                            Pause / Stop
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="h-1.5 bg-[#111111] rounded-full overflow-hidden">
                      <div className="h-full bg-sky-400 transition-all" style={{ width: `${pullProgress.percent}%` }} />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                {localModels.map((m) => {
                  const isActive = draft.models.primary_model === m.name && draft.models.provider === "ollama";
                  return (
                    <div
                      key={m.name}
                      className="p-3 rounded-xl bg-[#181818] border border-white/[0.08] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-gray-100 font-medium truncate">{m.name}</div>
                        <div className="text-[11px] font-mono text-gray-500">
                          {m.size_gb} GB · {m.parameter_size || "local"} · {m.quantization || "GGUF"}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              models: { ...draft.models, provider: "ollama", primary_model: m.name },
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium ${
                            isActive
                              ? "bg-emerald-500 text-black font-semibold"
                              : "bg-white/[0.08] text-gray-200 hover:bg-white/[0.14]"
                          }`}
                        >
                          {isActive ? "Active" : "Use"}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await api.deleteOllamaModel(m.name);
                            if (res.models) setLocalModels(res.models);
                          }}
                          className="p-1.5 rounded-lg bg-[#111111] hover:bg-red-500/20 border border-white/[0.08] text-gray-400 hover:text-red-400"
                          title="Delete local model"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "brain" && (
            <div className="flex-1 p-5 overflow-y-auto space-y-4 bg-[#111111] text-xs">
              <div className="p-4 rounded-xl bg-[#181818] border border-white/[0.08] space-y-2">
                <div className="font-semibold text-gray-200">
                  3-Layer Memory (Central · Project · Chat)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    value={brainTitle}
                    onChange={(e) => setBrainTitle(e.target.value)}
                    placeholder="Title (e.g. Stack, Rule)"
                    className="col-span-2 bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-gray-100"
                  />
                  <select
                    value={brainScope}
                    onChange={(e) => setBrainScope(e.target.value as "central" | "project" | "chat")}
                    className="bg-[#111111] border border-white/[0.08] rounded-lg px-2 py-1.5 text-gray-200"
                  >
                    <option value="central">Central (All)</option>
                    <option value="project">Project (Folder)</option>
                    <option value="chat">Chat (Thread)</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    value={brainContent}
                    onChange={(e) => setBrainContent(e.target.value)}
                    placeholder="What should ZeroGravity always remember?"
                    className="flex-1 bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-gray-100"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!brainContent.trim()) return;
                      const res = await api.addMemory(
                        brainTitle.trim() || brainContent.trim().slice(0, 32),
                        brainContent.trim(),
                        brainScope,
                        activeConversationId
                      );
                      if (res.entry) setBrainEntries((p) => [...p, res.entry]);
                      setBrainTitle("");
                      setBrainContent("");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white text-black font-semibold"
                  >
                    Remember
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {brainEntries.map((e) => (
                  <div
                    key={e.id}
                    className="p-3 rounded-xl bg-[#181818] border border-white/[0.08] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/[0.08] text-gray-300">
                          {e.scope || "central"}
                        </span>
                        <span className="font-medium text-sky-300 truncate">{e.title}</span>
                      </div>
                      <div className="text-gray-300 mt-0.5">{e.content}</div>
                    </div>
                    <button
                      onClick={async () => {
                        await api.deleteMemory(e.id);
                        setBrainEntries((p) => p.filter((x) => x.id !== e.id));
                      }}
                      className="text-gray-500 hover:text-red-400 shrink-0"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "prompts" && (
            <div className="flex-1 p-5 overflow-y-auto space-y-4 bg-[#111111]">
              {(
                [
                  ["Global System Prompt", "global_prompt"],
                  ["Architect / Planner", "architect_prompt"],
                  ["Coder", "coder_prompt"],
                  ["Browser Verifier", "browser_verifier_prompt"],
                  ["Shell Runner", "shell_runner_prompt"],
                ] as const
              ).map(([label, key]) => (
                <label key={key} className="block space-y-1 text-xs">
                  <span className="text-gray-300 font-medium">{label}</span>
                  <textarea
                    rows={3}
                    value={draft.system_prompts[key]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        system_prompts: { ...draft.system_prompts, [key]: e.target.value },
                      })
                    }
                    className="w-full bg-[#181818] border border-white/[0.08] rounded-lg p-2.5 text-xs text-gray-100 focus:outline-none"
                  />
                </label>
              ))}
            </div>
          )}

          {tab === "mcp" && (
            <div className="flex-1 p-5 overflow-y-auto space-y-3 bg-[#111111] text-xs">
              <p className="text-gray-400">
                Local MCP servers configured in <code className="text-gray-200">~/.zerogravity/config.yaml</code>:
              </p>
              {draft.mcp_servers.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#181818] border border-white/[0.06] text-gray-500">
                  No MCP servers configured yet. Add stdio or SSE entries in ~/.zerogravity/config.yaml.
                </div>
              ) : (
                draft.mcp_servers.map((s) => (
                  <div
                    key={s.name}
                    className="p-3 rounded-xl bg-[#181818] border border-white/[0.08] flex items-center justify-between"
                  >
                    <div>
                      <div className="font-mono text-gray-100">{s.name}</div>
                      <div className="text-[11px] text-gray-500">
                        {s.transport} · {s.command || s.url}
                      </div>
                    </div>
                    <span className="text-[11px] text-emerald-400">
                      {s.enabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="h-14 px-5 border-t border-white/[0.08] bg-[#141414] flex items-center justify-between">
          <div>
            {onOpenSetupWizard && (
              <button
                onClick={() => {
                  onClose();
                  onOpenSetupWizard();
                }}
                className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-sky-300"
              >
                Open Setup & Model Installer
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
          <button
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-gray-300"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-1.5 rounded-lg bg-white hover:bg-gray-200 text-black text-xs font-semibold flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
          </div>
        </div>
      </div>
    </div>
  );
};
