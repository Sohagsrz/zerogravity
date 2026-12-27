import React, { useState } from "react";
import { Command, CornerDownLeft } from "lucide-react";

export interface PaletteAction {
  id: string;
  label: string;
  shortcut?: string;
  category: string;
  run: () => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  actions: PaletteAction[];
}

export const CommandPalette: React.FC<Props> = ({ open, onClose, actions }) => {
  const [query, setQuery] = useState("");
  if (!open) return null;

  const filtered = actions.filter(
    (a) =>
      a.label.toLowerCase().includes(query.toLowerCase()) ||
      a.category.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-start justify-center pt-20"
      onClick={onClose}
    >
      <div
        className="w-[540px] rounded-xl bg-[#12151B] border border-white/[0.12] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center gap-2.5">
          <Command className="w-4 h-4 text-[#3B82F6]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && filtered[0]) {
                filtered[0].run();
                onClose();
              }
            }}
            placeholder="Type a command, slash workflow (/swarm, /boost), or view..."
            className="flex-1 bg-transparent text-[13px] text-gray-100 placeholder-gray-500 focus:outline-none"
          />
          <span className="text-[11px] font-mono text-gray-500">ESC</span>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5 space-y-0.5">
          {filtered.map((a) => (
            <button
              key={a.id}
              onClick={() => {
                a.run();
                onClose();
              }}
              className="w-full px-3 py-2 rounded-lg hover:bg-[#1A1F28] flex items-center justify-between text-left transition"
            >
              <div className="flex items-center gap-2.5">
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/[0.05] text-gray-400">
                  {a.category}
                </span>
                <span className="text-[13px] text-gray-200">{a.label}</span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-gray-500">
                {a.shortcut && <span>{a.shortcut}</span>}
                <CornerDownLeft className="w-3 h-3" />
              </div>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="px-3 py-6 text-center text-xs text-gray-500">
              No matching commands.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
