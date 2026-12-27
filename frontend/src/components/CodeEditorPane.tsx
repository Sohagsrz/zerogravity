import React, { useEffect, useState } from "react";
import Editor from "@monaco-editor/react";
import { FileCode, GitCompare, RefreshCw, Save, Sparkles, X } from "lucide-react";
import { api } from "../api";

interface OpenTab {
  path: string;
  content: string;
  dirty: boolean;
}

export const CodeEditorPane: React.FC = () => {
  const [files, setFiles] = useState<string[]>([]);
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [showDiff, setShowDiff] = useState(false);
  const [diffText, setDiffText] = useState("");
  const [showInlineCmd, setShowInlineCmd] = useState(false);
  const [inlinePrompt, setInlinePrompt] = useState("");
  const [inlineBusy, setInlineBusy] = useState(false);

  const refreshFiles = async () => {
    try {
      const res = await api.listFiles();
      setFiles(res.files || []);
    } catch {
      // Backend not ready yet
    }
  };

  useEffect(() => {
    refreshFiles();
  }, []);

  const openFile = async (path: string) => {
    setShowDiff(false);
    const existing = tabs.find((t) => t.path === path);
    if (existing) {
      setActivePath(path);
      return;
    }
    try {
      const res = await api.readFile(path);
      setTabs((prev) => [...prev, { path, content: res.content, dirty: false }]);
      setActivePath(path);
    } catch {
      // Ignore unreadable binary
    }
  };

  const saveActive = async () => {
    const tab = tabs.find((t) => t.path === activePath);
    if (!tab) return;
    await api.writeFile(tab.path, tab.content);
    setTabs((prev) =>
      prev.map((t) => (t.path === tab.path ? { ...t, dirty: false } : t))
    );
  };

  const openGitDiff = async () => {
    const res = await api.getGitDiff();
    setDiffText(res.diff || "No uncommitted git changes.");
    setShowDiff(true);
  };

  const runInlineEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab || !inlinePrompt.trim()) return;
    setInlineBusy(true);
    try {
      const res = await api.inlineEdit(activeTab.path, inlinePrompt.trim(), activeTab.content.slice(0, 2000));
      if (res.suggestion) {
        setTabs((prev) =>
          prev.map((t) =>
            t.path === activeTab.path ? { ...t, content: res.suggestion, dirty: true } : t
          )
        );
      }
      setInlinePrompt("");
      setShowInlineCmd(false);
    } finally {
      setInlineBusy(false);
    }
  };

  const activeTab = tabs.find((t) => t.path === activePath);

  const inferLang = (path: string) => {
    if (path.endsWith(".ts") || path.endsWith(".tsx")) return "typescript";
    if (path.endsWith(".js") || path.endsWith(".jsx")) return "javascript";
    if (path.endsWith(".py")) return "python";
    if (path.endsWith(".rs")) return "rust";
    if (path.endsWith(".json")) return "json";
    if (path.endsWith(".yaml") || path.endsWith(".yml")) return "yaml";
    if (path.endsWith(".md")) return "markdown";
    if (path.endsWith(".sh")) return "shell";
    return "plaintext";
  };

  return (
    <div className="flex h-full bg-[#0b0e14]">
      {/* File Explorer */}
      <div className="w-56 border-r border-[#252e42] bg-[#111622] flex flex-col">
        <div className="px-3 py-2 border-b border-[#252e42] flex items-center justify-between text-xs text-slate-300">
          <span className="font-semibold uppercase tracking-wider text-[11px]">
            Files
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={openGitDiff}
              className="p-1 rounded hover:bg-[#252e42] text-slate-400 hover:text-sky-300"
              title="View Git Diff"
            >
              <GitCompare className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={refreshFiles}
              className="p-1 rounded hover:bg-[#252e42] text-slate-400 hover:text-slate-100"
              title="Refresh Files"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          {files.map((f) => (
            <button
              key={f}
              onClick={() => openFile(f)}
              className={`w-full text-left px-2 py-1 rounded text-xs font-mono truncate flex items-center gap-1.5 ${
                activePath === f && !showDiff
                  ? "bg-sky-500/20 text-sky-300"
                  : "text-slate-300 hover:bg-[#171d2b]"
              }`}
            >
              <FileCode className="w-3.5 h-3.5 shrink-0 text-slate-500" />
              <span className="truncate">{f}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Editor / Diff Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="h-9 border-b border-[#252e42] bg-[#111622] flex items-center justify-between px-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {tabs.map((t) => (
              <div
                key={t.path}
                onClick={() => {
                  setShowDiff(false);
                  setActivePath(t.path);
                }}
                className={`px-2.5 py-1 rounded text-xs font-mono flex items-center gap-1.5 cursor-pointer ${
                  activePath === t.path && !showDiff
                    ? "bg-[#0b0e14] text-sky-300 border border-[#252e42]"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span>{t.path.split("/").pop()}{t.dirty ? "*" : ""}</span>
                <X
                  className="w-3 h-3 hover:text-rose-400"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTabs((prev) => prev.filter((x) => x.path !== t.path));
                    if (activePath === t.path) setActivePath(null);
                  }}
                />
              </div>
            ))}
          </div>
          {activeTab && !showDiff && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShowInlineCmd((v) => !v)}
                className="px-2 py-1 rounded bg-[#181e2c] hover:bg-[#232b3d] text-xs text-sky-300 flex items-center gap-1 border border-[#232b3d]"
                title="Inline AI Edit (Cmd+I)"
              >
                <Sparkles className="w-3 h-3" />
                Cmd+I
              </button>
              <button
                onClick={saveActive}
                className="px-2 py-1 rounded bg-[#171d2b] hover:bg-[#252e42] text-xs text-slate-200 flex items-center gap-1 border border-[#252e42]"
              >
                <Save className="w-3 h-3 text-sky-400" />
                Save
              </button>
            </div>
          )}
        </div>

        {showInlineCmd && activeTab && (
          <form
            onSubmit={runInlineEdit}
            className="px-3 py-2 border-b border-[#232b3d] bg-[#131722] flex items-center gap-2"
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <input
              autoFocus
              value={inlinePrompt}
              onChange={(e) => setInlinePrompt(e.target.value)}
              placeholder={`Inline edit instruction for ${activeTab.path}...`}
              className="flex-1 bg-[#0d1117] border border-[#232b3d] rounded px-2.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              disabled={inlineBusy}
              className="px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold"
            >
              {inlineBusy ? "Applying..." : "Apply"}
            </button>
          </form>
        )}

        <div className="flex-1 min-h-0">
          {showDiff ? (
            <pre className="h-full overflow-auto p-4 text-xs font-mono text-slate-200 bg-[#0b0e14]">
              {diffText}
            </pre>
          ) : activeTab ? (
            <Editor
              height="100%"
              theme="vs-dark"
              language={inferLang(activeTab.path)}
              value={activeTab.content}
              onChange={(val) => {
                setTabs((prev) =>
                  prev.map((t) =>
                    t.path === activeTab.path
                      ? { ...t, content: val ?? "", dirty: true }
                      : t
                  )
                );
              }}
              options={{
                minimap: { enabled: false },
                fontSize: 13,
                scrollBeyondLastLine: false,
                automaticLayout: true,
              }}
            />
          ) : (
            <div className="h-full flex items-center justify-center text-slate-500 text-sm">
              Select a file from the explorer or launch a mission to start coding.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
