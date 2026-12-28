import React, { useEffect, useState } from "react";
import { Clock, Plus, Power, Trash2, X } from "lucide-react";
import { api } from "../api";

interface Job {
  id: string;
  name: string;
  prompt: string;
  interval_minutes: number;
  project_id?: string | null;
  enabled: boolean;
  run_count: number;
  last_run?: string | null;
}

interface Props {
  open: boolean;
  activeProjectId: string | null;
  onClose: () => void;
}

export const AutomationsModal: React.FC<Props> = ({ open, activeProjectId, onClose }) => {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [intervalMin, setIntervalMin] = useState(60);

  useEffect(() => {
    if (!open) return;
    api.listAutomations().then((r) => setJobs(r.jobs || [])).catch(() => {});
  }, [open]);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim()) return;
    const res = await api.createAutomation({
      name: name.trim(),
      prompt: prompt.trim(),
      interval_minutes: intervalMin,
      project_id: activeProjectId === "general" ? null : activeProjectId,
    });
    if (res.jobs) setJobs(res.jobs);
    setName("");
    setPrompt("");
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-[740px] max-w-full h-[520px] rounded-2xl bg-[#181818] border border-white/[0.1] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-12 px-5 border-b border-white/[0.08] flex items-center justify-between">
          <span className="text-sm font-semibold text-gray-100 flex items-center gap-2">
            <Clock className="w-4 h-4 text-sky-400" />
            Scheduled Automations (Background Cron)
          </span>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-white/[0.08] text-gray-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 bg-[#111111] space-y-4">
          <form
            onSubmit={handleCreate}
            className="p-4 rounded-xl bg-[#181818] border border-white/[0.08] space-y-2.5"
          >
            <div className="text-xs font-semibold text-gray-200">New Scheduled Job</div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Job name (e.g. Nightly Tests)"
                className="col-span-2 bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-gray-100"
              />
              <input
                type="number"
                min={1}
                value={intervalMin}
                onChange={(e) => setIntervalMin(Number(e.target.value) || 1)}
                placeholder="Every N min"
                className="bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 font-mono text-gray-100"
              />
            </div>
            <div className="flex gap-2">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Agent instruction (e.g. Run pytest and fix failing tests)"
                className="flex-1 bg-[#111111] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-gray-100"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-gray-200 text-black text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {jobs.length === 0 ? (
              <div className="p-6 rounded-xl bg-[#181818] border border-white/[0.06] text-center text-xs text-gray-500">
                No scheduled automations yet.
              </div>
            ) : (
              jobs.map((j) => (
                <div
                  key={j.id}
                  className="p-3.5 rounded-xl bg-[#181818] border border-white/[0.08] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-gray-100 flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          j.enabled ? "bg-emerald-400" : "bg-gray-600"
                        }`}
                      />
                      <span>{j.name}</span>
                      <span className="text-[10px] font-mono text-gray-400">
                        every {j.interval_minutes}m · {j.run_count} runs
                      </span>
                    </div>
                    <div className="text-xs text-gray-400 truncate mt-0.5">{j.prompt}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={async () => {
                        const r = await api.toggleAutomation(j.id);
                        if (r.jobs) setJobs(r.jobs);
                      }}
                      className="p-1.5 rounded-lg bg-[#111111] hover:bg-white/[0.08] border border-white/[0.08] text-gray-300"
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={async () => {
                        const r = await api.deleteAutomation(j.id);
                        if (r.jobs) setJobs(r.jobs);
                      }}
                      className="p-1.5 rounded-lg bg-[#111111] hover:bg-red-500/20 border border-white/[0.08] text-gray-400 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
