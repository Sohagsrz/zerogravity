import React, { useState } from "react";
import { AlertTriangle, ArrowRight, Crosshair, Globe, Terminal } from "lucide-react";
import type { BrowserUpdate } from "../types";
import { api } from "../api";

interface Props {
  browserState: BrowserUpdate | null;
  onUpdate: (state: BrowserUpdate) => void;
  onVisualFix?: (instruction: string) => void;
}

export const BrowserPane: React.FC<Props> = ({ browserState, onUpdate, onVisualFix }) => {
  const [url, setUrl] = useState(browserState?.url || "http://localhost:3000");
  const [loading, setLoading] = useState(false);
  const [annotating, setAnnotating] = useState(false);
  const [pin, setPin] = useState<{ x: number; y: number } | null>(null);
  const [fixPrompt, setFixPrompt] = useState("");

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

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!annotating) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setPin({ x, y });
  };

  const submitVisualFix = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin || !fixPrompt.trim() || !onVisualFix) return;
    onVisualFix(
      `Fix UI issue at (${pin.x}%, ${pin.y}%) on ${browserState?.url || url}: ${fixPrompt.trim()}`
    );
    setFixPrompt("");
    setPin(null);
    setAnnotating(false);
  };

  return (
    <div className="h-full flex flex-col bg-[#0B0D10]">
      <form
        onSubmit={navigate}
        className="px-3 py-2 border-b border-white/[0.08] bg-[#12151B] flex items-center gap-2"
      >
        <Globe className="w-4 h-4 text-[#3B82F6] shrink-0" />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="http://localhost:3000"
          className="flex-1 bg-[#0B0D10] border border-white/[0.08] rounded px-2.5 py-1 text-xs font-mono text-gray-100 focus:outline-none"
        />
        {browserState?.screenshot?.base64 && onVisualFix && (
          <button
            type="button"
            onClick={() => {
              setAnnotating((v) => !v);
              setPin(null);
            }}
            className={`px-2.5 py-1 rounded text-xs flex items-center gap-1 border ${
              annotating
                ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                : "bg-[#1A1F28] text-gray-300 border-white/[0.08]"
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            Annotate Bug
          </button>
        )}
        <button
          type="submit"
          disabled={loading}
          className="px-3 py-1 rounded bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-medium flex items-center gap-1"
        >
          {loading ? "Loading..." : "Go"}
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </form>

      <div className="flex-1 grid grid-rows-[1fr_140px] min-h-0">
        <div className="overflow-auto p-3 flex flex-col items-center justify-center bg-[#080a0f] gap-2">
          {browserState?.screenshot?.base64 ? (
            <>
              <div
                onClick={handleImageClick}
                className={`relative inline-block ${annotating ? "cursor-crosshair" : ""}`}
              >
                <img
                  src={`data:image/png;base64,${browserState.screenshot.base64}`}
                  alt="Playwright Browser Viewport"
                  className="max-w-full rounded border border-white/[0.08] shadow-lg"
                />
                {pin && (
                  <div
                    className="absolute w-6 h-6 -ml-3 -mt-3 rounded-full border-2 border-amber-400 bg-amber-400/25 pointer-events-none"
                    style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                  />
                )}
              </div>
              {pin && (
                <form onSubmit={submitVisualFix} className="w-full max-w-md flex gap-2">
                  <input
                    autoFocus
                    value={fixPrompt}
                    onChange={(e) => setFixPrompt(e.target.value)}
                    placeholder={`Fix at (${pin.x}%, ${pin.y}%)...`}
                    className="flex-1 bg-[#12151B] border border-amber-500/40 rounded px-2.5 py-1 text-xs text-gray-100"
                  />
                  <button type="submit" className="px-3 py-1 rounded bg-amber-500 text-black text-xs font-semibold">
                    Send Fix
                  </button>
                </form>
              )}
            </>
          ) : (
            <div className="text-center text-gray-500 text-xs space-y-1">
              <p>Playwright Chromium Viewport</p>
              <p>Enter a URL or let Browser Verifier navigate & capture screenshots.</p>
            </div>
          )}
        </div>

        <div className="border-t border-white/[0.08] bg-[#12151B] grid grid-cols-2 divide-x divide-white/[0.08] overflow-hidden">
          <div className="p-2 overflow-y-auto">
            <div className="text-[11px] font-semibold text-gray-400 mb-1 flex items-center gap-1">
              <Terminal className="w-3 h-3" /> Console Logs
            </div>
            {(browserState?.console_logs || []).map((log, i) => (
              <div key={i} className="text-[11px] font-mono text-gray-300 truncate">
                <span className="text-[#3B82F6]">[{log.type}]</span> {log.text}
              </div>
            ))}
          </div>
          <div className="p-2 overflow-y-auto">
            <div className="text-[11px] font-semibold text-gray-400 mb-1 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3 text-amber-400" /> Network Errors
            </div>
            {(browserState?.network_errors || []).map((err, i) => (
              <div key={i} className="text-[11px] font-mono text-red-300 truncate">
                {err.url} — {err.failure}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
