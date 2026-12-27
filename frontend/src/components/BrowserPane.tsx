import React, { useState } from "react";
import { Globe, ArrowRight, AlertTriangle, Terminal } from "lucide-react";
import type { BrowserUpdate } from "../types";
import { api } from "../api";

interface Props {
  browserState: BrowserUpdate | null;
  onUpdate: (state: BrowserUpdate) => void;
}

export const BrowserPane: React.FC<Props> = ({ browserState, onUpdate }) => {
  const [url, setUrl] = useState(browserState?.url || "http://localhost:3000");
  const [loading, setLoading] = useState(false);

  const navigate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setLoading(true);
    try {
      const res = await api.browserNavigate(url.trim());
      onUpdate(res);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#0b0e14]">
      <form
        onSubmit={navigate}
        className="px-3 py-2 border-b border-[#252e42] bg-[#111622] flex items-center gap-2"
      >
        <Globe className="w-4 h-4 text-sky-400 shrink-0" />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="http://localhost:3000"
          className="flex-1 bg-[#0b0e14] border border-[#252e42] rounded px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500"
        />
        <button
          type="submit"
          disabled={loading}
          className="px-3 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1"
        >
          {loading ? "Loading..." : "Go"}
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </form>

      <div className="flex-1 grid grid-rows-[1fr_160px] min-h-0">
        <div className="overflow-auto p-3 flex items-center justify-center bg-[#080a0f]">
          {browserState?.screenshot?.base64 ? (
            <img
              src={`data:image/png;base64,${browserState.screenshot.base64}`}
              alt="Playwright Browser Viewport"
              className="max-w-full rounded border border-[#252e42] shadow-lg"
            />
          ) : (
            <div className="text-center text-slate-500 text-sm space-y-1">
              <p>Playwright Chromium Viewport</p>
              <p className="text-xs">
                Enter a local URL or let the Browser Verifier agent navigate & capture screenshots.
              </p>
            </div>
          )}
        </div>

        {/* Console & Network Inspector */}
        <div className="border-t border-[#252e42] bg-[#111622] grid grid-cols-2 divide-x divide-[#252e42] overflow-hidden">
          <div className="p-2 overflow-y-auto">
            <div className="text-[11px] font-semibold text-slate-400 mb-1 flex items-center gap-1">
              <Terminal className="w-3 h-3" /> Console Logs
            </div>
            {(browserState?.console_logs || []).map((log, i) => (
              <div key={i} className="text-[11px] font-mono text-slate-300 truncate">
                <span className="text-sky-400">[{log.type}]</span> {log.text}
              </div>
            ))}
          </div>
          <div className="p-2 overflow-y-auto">
            <div className="text-[11px] font-semibold text-slate-400 mb-1 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3 text-amber-400" /> Network Errors
            </div>
            {(browserState?.network_errors || []).map((err, i) => (
              <div key={i} className="text-[11px] font-mono text-rose-300 truncate">
                {err.url} — {err.failure}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
