import React, { useState } from "react";
import { Save, Sliders } from "lucide-react";
import type { ZeroGravityConfig } from "../types";

interface Props {
  config: ZeroGravityConfig;
  onSave: (cfg: ZeroGravityConfig) => Promise<void>;
}

export const PromptStudioPane: React.FC<Props> = ({ config, onSave }) => {
  const [draft, setDraft] = useState<ZeroGravityConfig>(config);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSave = async () => {
    await onSave(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="h-full overflow-y-auto p-5 bg-[#0b0e14] space-y-5">
      <div className="flex items-center justify-between border-b border-[#252e42] pb-3">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-slate-100">
            Prompt & Policy Studio (Zero Hardcoded Restrictions)
          </h2>
        </div>
        <button
          onClick={handleSave}
          className="px-3 py-1.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
        >
          <Save className="w-3.5 h-3.5" />
          {savedNotice ? "Saved to config.yaml!" : "Save Config"}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Workspace Path</span>
          <input
            value={draft.workspace_path}
            onChange={(e) => setDraft({ ...draft, workspace_path: e.target.value })}
            className="w-full bg-[#111622] border border-[#252e42] rounded px-2.5 py-1.5 font-mono text-slate-100"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Primary Coding Model (Ollama)</span>
          <input
            value={draft.models.primary_model}
            onChange={(e) =>
              setDraft({
                ...draft,
                models: { ...draft.models, primary_model: e.target.value },
              })
            }
            className="w-full bg-[#111622] border border-[#252e42] rounded px-2.5 py-1.5 font-mono text-slate-100"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Reasoning Model (Ollama)</span>
          <input
            value={draft.models.reasoning_model}
            onChange={(e) =>
              setDraft({
                ...draft,
                models: { ...draft.models, reasoning_model: e.target.value },
              })
            }
            className="w-full bg-[#111622] border border-[#252e42] rounded px-2.5 py-1.5 font-mono text-slate-100"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Vision Model (UI Verification)</span>
          <input
            value={draft.models.vision_model}
            onChange={(e) =>
              setDraft({
                ...draft,
                models: { ...draft.models, vision_model: e.target.value },
              })
            }
            className="w-full bg-[#111622] border border-[#252e42] rounded px-2.5 py-1.5 font-mono text-slate-100"
          />
        </label>
      </div>

      {(
        [
          ["Global System Prompt", "global_prompt"],
          ["Architect/Planner System Prompt", "architect_prompt"],
          ["Coder System Prompt", "coder_prompt"],
          ["Browser Verifier System Prompt", "browser_verifier_prompt"],
          ["Shell Runner System Prompt", "shell_runner_prompt"],
        ] as const
      ).map(([label, key]) => (
        <label key={key} className="block space-y-1 text-xs">
          <span className="text-slate-300 font-medium">{label}</span>
          <textarea
            rows={3}
            value={draft.system_prompts[key]}
            onChange={(e) =>
              setDraft({
                ...draft,
                system_prompts: { ...draft.system_prompts, [key]: e.target.value },
              })
            }
            className="w-full bg-[#111622] border border-[#252e42] rounded p-2.5 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
          />
        </label>
      ))}
    </div>
  );
};
