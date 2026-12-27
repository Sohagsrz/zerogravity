import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  Brain,
  ChevronDown,
  ChevronRight,
  Eye,
  FileText,
  MessageSquarePlus,
  Terminal,
} from "lucide-react";
import type { ArtifactComment, ThoughtEvent } from "../types";

interface Props {
  thoughts: ThoughtEvent[];
  artifacts: Record<string, string>;
  comments: ArtifactComment[];
  onAddComment: (
    artifactName: string,
    lineNumber: number,
    lineText: string,
    comment: string
  ) => void;
}

export const ThoughtArtifactsPane: React.FC<Props> = ({
  thoughts,
  artifacts,
  comments,
  onAddComment,
}) => {
  const [activeArtifact, setActiveArtifact] = useState<"plan.md" | "tasks.md" | "walkthrough.md">("plan.md");
  const [viewMode, setViewMode] = useState<"rendered" | "review">("rendered");
  const [expandedThink, setExpandedThink] = useState<Record<string, boolean>>({});
  const [commentLine, setCommentLine] = useState<{ line: number; text: string } | null>(null);
  const [commentInput, setCommentInput] = useState("");

  const content = artifacts[activeArtifact] || "";
  const lines = content ? content.split("\n") : [];

  const submitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentLine || !commentInput.trim()) return;
    onAddComment(activeArtifact, commentLine.line, commentLine.text, commentInput.trim());
    setCommentInput("");
    setCommentLine(null);
  };

  return (
    <aside className="w-[400px] shrink-0 bg-[#131722] border-l border-[#232b3d] flex flex-col h-full">
      <div className="h-[46%] border-b border-[#232b3d] flex flex-col min-h-0">
        <div className="px-3.5 py-2.5 border-b border-[#232b3d] flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Brain className="w-3.5 h-3.5 text-violet-400" />
            Agent Stream
          </div>
          <span className="text-[10px] font-mono text-slate-500">
            {thoughts.length} events
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {thoughts.length === 0 && (
            <div className="text-xs text-slate-500 p-2 leading-relaxed">
              Collapsible <code className="text-sky-300">&lt;think&gt;</code> reasoning blocks and live tool calls appear here during execution.
            </div>
          )}
          {thoughts.map((t) => {
            const isCollapsible = t.kind === "thought" || t.kind === "tool_result";
            const isOpen = expandedThink[t.id] ?? t.kind === "message";
            return (
              <div
                key={t.id}
                className={`rounded-xl border p-2.5 text-xs space-y-1.5 transition ${
                  t.kind === "thought"
                    ? "bg-[#151a28] border-violet-500/20"
                    : t.kind === "error"
                    ? "bg-rose-950/20 border-rose-500/30"
                    : "bg-[#0d1117] border-[#232b3d]"
                }`}
              >
                <div
                  className={`flex items-center justify-between gap-2 ${
                    isCollapsible ? "cursor-pointer" : ""
                  }`}
                  onClick={() =>
                    isCollapsible &&
                    setExpandedThink((p) => ({ ...p, [t.id]: !isOpen }))
                  }
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {t.kind === "tool_call" && (
                      <Terminal className="w-3 h-3 text-sky-400 shrink-0" />
                    )}
                    <span className="font-medium text-slate-200 text-[11px] truncate">
                      {t.agent_role}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#181e2c] text-sky-300 font-mono">
                      {t.tool_name || t.kind}
                    </span>
                  </div>
                  {isCollapsible &&
                    (isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ))}
                </div>
                {(!isCollapsible || isOpen) && (
                  <pre className="whitespace-pre-wrap break-words text-[11px] font-mono text-slate-300 leading-relaxed">
                    {t.content}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="h-[54%] flex flex-col min-h-0">
        <div className="px-3 py-2 border-b border-[#232b3d] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <FileText className="w-3.5 h-3.5 text-sky-400 mr-1" />
            {(["plan.md", "tasks.md", "walkthrough.md"] as const).map((name) => (
              <button
                key={name}
                onClick={() => setActiveArtifact(name)}
                className={`px-2 py-1 rounded-lg text-[11px] font-mono transition ${
                  activeArtifact === name
                    ? "bg-sky-500/15 text-sky-300 border border-sky-500/30"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {name}
              </button>
            ))}
          </div>

          <button
            onClick={() => setViewMode((m) => (m === "rendered" ? "review" : "rendered"))}
            className="px-2 py-1 rounded-lg bg-[#181e2c] border border-[#232b3d] text-[10px] text-slate-300 hover:text-white flex items-center gap-1"
            title="Toggle Rendered Markdown vs Inline Comment Review"
          >
            <Eye className="w-3 h-3 text-sky-400" />
            {viewMode === "rendered" ? "Comment" : "Preview"}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 bg-[#0d1117]">
          {!content ? (
            <div className="text-xs text-slate-500 p-2">
              No <code className="text-slate-300">{activeArtifact}</code> generated yet.
            </div>
          ) : viewMode === "rendered" ? (
            <div className="ag-prose">
              <ReactMarkdown>{content}</ReactMarkdown>
            </div>
          ) : (
            <div className="font-mono text-[11px] space-y-0.5">
              {lines.map((lineText, idx) => {
                const lineNum = idx + 1;
                const lineComments = comments.filter(
                  (c) => c.artifact_name === activeArtifact && c.line_number === lineNum
                );
                return (
                  <div key={lineNum} className="group">
                    <div className="flex items-start gap-2 hover:bg-[#181e2c] px-1.5 py-0.5 rounded">
                      <span className="w-6 text-right text-slate-600 select-none shrink-0">
                        {lineNum}
                      </span>
                      <span className="flex-1 text-slate-200 whitespace-pre-wrap break-words">
                        {lineText || " "}
                      </span>
                      <button
                        onClick={() => setCommentLine({ line: lineNum, text: lineText })}
                        className="opacity-0 group-hover:opacity-100 text-sky-400 hover:text-sky-300 p-0.5"
                        title="Add inline revision comment"
                      >
                        <MessageSquarePlus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {lineComments.map((c, ci) => (
                      <div
                        key={ci}
                        className="ml-8 my-1 px-2.5 py-1 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-200 text-[11px]"
                      >
                        Revision: {c.comment}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {commentLine && (
          <form
            onSubmit={submitComment}
            className="p-2.5 border-t border-[#232b3d] bg-[#181e2c] flex items-center gap-2"
          >
            <input
              autoFocus
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              placeholder={`Revise line ${commentLine.line}...`}
              className="flex-1 bg-[#0d1117] border border-[#232b3d] rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold"
            >
              Revise
            </button>
          </form>
        )}
      </div>
    </aside>
  );
};
