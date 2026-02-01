"use client";

import { useCallback, useRef, useState } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { BoardTask, TaskComment, TaskStatus, TaskPriority } from "@/lib/projects/types";
import { MentionAutocomplete } from "@/lib/mentions/MentionAutocomplete";

const STATUS_COLUMNS: { label: string; statuses: TaskStatus[] }[] = [
  { label: "Backlog", statuses: ["backlog"] },
  { label: "To Do", statuses: ["todo"] },
  { label: "In Progress", statuses: ["in_progress"] },
  { label: "Review", statuses: ["review"] },
  { label: "Done", statuses: ["done", "cancelled"] },
];

const PRIORITY_BADGE: Record<TaskPriority, { bg: string; text: string }> = {
  critical: { bg: "bg-rose-100 border-rose-300", text: "text-rose-700" },
  high: { bg: "bg-amber-100 border-amber-300", text: "text-amber-700" },
  medium: { bg: "bg-sky-100 border-sky-300", text: "text-sky-700" },
  low: { bg: "bg-slate-100 border-slate-300", text: "text-slate-500" },
};

const STATUS_OPTIONS: TaskStatus[] = [
  "backlog",
  "todo",
  "in_progress",
  "review",
  "done",
  "cancelled",
];

// Allowed transitions matching Convex enforcement
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  backlog: ["backlog", "todo", "cancelled"],
  todo: ["todo", "in_progress", "backlog", "cancelled"],
  in_progress: ["in_progress", "review", "todo", "cancelled"],
  review: ["review", "done", "in_progress", "cancelled"],
  done: ["done", "in_progress"],
  cancelled: ["cancelled", "backlog"],
};

export type TaskBoardNodeData = {
  teamName: string;
  boardId: string;
  tasks: BoardTask[];
  allTiles: Array<{ id: string; name: string }>;
  onTeamNameChange: (name: string) => void;
  onAddTask: () => void;
  onUpdateTask: (taskId: string, patch: Partial<BoardTask>) => void;
  onRemoveTask: (taskId: string) => void;
  onDeleteBoard: () => void;
  onAddComment: (taskId: string, text: string) => void;
  onMarkCommentsRead: (taskId: string) => void;
};

type TaskBoardNodeType = Node<TaskBoardNodeData>;

const formatCommentTime = (ts: number) => {
  const d = new Date(ts);
  const h = d.getHours().toString().padStart(2, "0");
  const m = d.getMinutes().toString().padStart(2, "0");
  return `${h}:${m}`;
};

const TaskCard = ({
  task,
  allTiles,
  onUpdate,
  onRemove,
  onAddComment,
  onMarkCommentsRead,
}: {
  task: BoardTask;
  allTiles: Array<{ id: string; name: string }>;
  onUpdate: (patch: Partial<BoardTask>) => void;
  onRemove: () => void;
  onAddComment: (text: string) => void;
  onMarkCommentsRead: () => void;
}) => {
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [showDesc, setShowDesc] = useState(false);
  const [descDraft, setDescDraft] = useState(task.description ?? "");
  const [showComments, setShowComments] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [mentionQuery, setMentionQuery] = useState("");
  const [showMentions, setShowMentions] = useState(false);
  const commentInputRef = useRef<HTMLInputElement>(null);
  const badge = PRIORITY_BADGE[task.priority];
  const assignedNames = task.assignedTileIds
    .map((id) => allTiles.find((t) => t.id === id)?.name)
    .filter(Boolean);

  const comments = task.comments ?? [];
  const unreadCount = comments.filter((c) => !c.read).length;

  const handleToggleComments = () => {
    const next = !showComments;
    setShowComments(next);
    if (next && unreadCount > 0) {
      onMarkCommentsRead();
    }
  };

  const handleSubmitComment = () => {
    const text = commentDraft.trim();
    if (!text) return;
    onAddComment(text);
    setCommentDraft("");
  };

  return (
    <div className="nodrag relative rounded-xl border border-slate-200 bg-white/90 px-3 py-2 shadow-sm">
      <Handle
        type="target"
        id={`task-${task.id}`}
        position={Position.Left}
        className="!h-2 !w-2 !border-violet-400 !bg-violet-300"
      />
      <div className="flex items-start justify-between gap-1">
        {editing ? (
          <input
            className="flex-1 rounded border border-slate-200 bg-white px-1 py-0.5 text-[11px] text-slate-800 outline-none"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => {
              if (titleDraft.trim()) onUpdate({ title: titleDraft.trim() });
              setEditing(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                setTitleDraft(task.title);
                setEditing(false);
              }
            }}
            autoFocus
          />
        ) : (
          <span
            className="flex-1 cursor-pointer text-[11px] font-semibold text-slate-800"
            onDoubleClick={() => setEditing(true)}
          >
            {task.title}
          </span>
        )}
        <button
          className="flex h-4 w-4 items-center justify-center rounded text-[10px] text-slate-400 hover:text-rose-500"
          onClick={onRemove}
          type="button"
        >
          x
        </button>
      </div>

      {/* Description */}
      {showDesc || task.description ? (
        <textarea
          className="nodrag mt-1 w-full resize-none rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] text-slate-700 outline-none focus:border-violet-300"
          rows={2}
          placeholder="Task description..."
          value={descDraft}
          onChange={(e) => setDescDraft(e.target.value)}
          onBlur={() => {
            const trimmed = descDraft.trim();
            if (trimmed !== (task.description ?? "")) {
              onUpdate({ description: trimmed || undefined });
            }
            if (!trimmed) setShowDesc(false);
          }}
          autoFocus={showDesc && !task.description}
        />
      ) : (
        <button
          className="mt-1 text-[9px] text-slate-400 hover:text-violet-500"
          type="button"
          onClick={() => setShowDesc(true)}
        >
          + add description
        </button>
      )}

      <div className="mt-1 flex flex-wrap items-center gap-1">
        <span
          className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${badge.bg} ${badge.text}`}
        >
          {task.priority}
        </span>
        <select
          className="nodrag rounded border border-slate-200 bg-white px-1 py-0.5 text-[9px] text-slate-600 outline-none"
          value={task.status}
          onChange={(e) => {
            const next = e.target.value as TaskStatus;
            const patch: Partial<BoardTask> = { status: next };
            if (next === "in_progress" && !task.startedAt) patch.startedAt = Date.now();
            if (next === "in_progress") { patch.reviewedBy = undefined; patch.reviewNote = undefined; }
            if (next === "done" || next === "cancelled") patch.completedAt = Date.now();
            onUpdate(patch);
          }}
        >
          {(ALLOWED_TRANSITIONS[task.status] ?? STATUS_OPTIONS).map((s) => (
            <option key={s} value={s}>
              {s.replace("_", " ")}
            </option>
          ))}
        </select>
        <select
          className="nodrag rounded border border-slate-200 bg-white px-1 py-0.5 text-[9px] text-slate-600 outline-none"
          value={task.priority}
          onChange={(e) => onUpdate({ priority: e.target.value as TaskPriority })}
        >
          {(["critical", "high", "medium", "low"] as TaskPriority[]).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>
      {assignedNames.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {assignedNames.map((name) => (
            <span
              key={name}
              className="rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-semibold text-violet-700"
            >
              {name}
            </span>
          ))}
        </div>
      )}
      <div className="mt-1">
        <select
          className="nodrag w-full rounded border border-slate-200 bg-white px-1 py-0.5 text-[9px] text-slate-500 outline-none"
          value=""
          onChange={(e) => {
            const tileId = e.target.value;
            if (!tileId) return;
            const current = task.assignedTileIds;
            if (current.includes(tileId)) {
              onUpdate({ assignedTileIds: current.filter((id) => id !== tileId) });
            } else {
              onUpdate({ assignedTileIds: [...current, tileId] });
            }
          }}
        >
          <option value="">+ assign agent</option>
          {allTiles.map((t) => (
            <option key={t.id} value={t.id}>
              {task.assignedTileIds.includes(t.id) ? `- ${t.name}` : `+ ${t.name}`}
            </option>
          ))}
        </select>
      </div>

      {/* Review actions — only in Review column */}
      {task.status === "review" && (
        <div className="mt-1.5 flex items-center gap-1.5">
          <button
            className="nodrag rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[9px] font-semibold text-emerald-700 hover:bg-emerald-100"
            type="button"
            onClick={() => onUpdate({ status: "done", completedAt: Date.now() })}
          >
            Approve
          </button>
          <button
            className="nodrag rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[9px] font-semibold text-rose-700 hover:bg-rose-100"
            type="button"
            onClick={() => {
              const reason = window.prompt("Rejection reason (optional):");
              onUpdate({
                status: "in_progress",
                completedAt: undefined,
              });
              if (reason?.trim()) {
                onAddComment(`Rejected: ${reason.trim()}`);
              }
            }}
          >
            Reject
          </button>
          {task.reviewedBy && (
            <span className="text-[8px] text-slate-400">
              reviewed by {task.reviewedBy}
            </span>
          )}
        </div>
      )}

      {/* Comment toggle / notification badge */}
      <div className="mt-1.5 flex items-center gap-1">
        <button
          className="text-[9px] text-slate-400 hover:text-violet-500"
          type="button"
          onClick={handleToggleComments}
        >
          {comments.length > 0
            ? `${comments.length} comment${comments.length !== 1 ? "s" : ""}`
            : "+ comment"}
        </button>
        {unreadCount > 0 && (
          <button
            className="flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-rose-500 px-1 text-[8px] font-bold text-white"
            type="button"
            onClick={handleToggleComments}
          >
            {unreadCount}
          </button>
        )}
      </div>

      {/* Comment thread */}
      {showComments && (
        <div className="mt-1 rounded-lg border border-slate-100 bg-slate-50/80 p-1.5">
          {comments.length > 0 && (
            <div className="nodrag max-h-[120px] space-y-1 overflow-y-auto">
              {comments.map((c) => (
                <div key={c.id} className="rounded bg-white px-1.5 py-1 text-[9px]">
                  <span className="font-semibold text-slate-700">{c.authorName}</span>
                  <span className="ml-1 text-slate-400">{formatCommentTime(c.createdAt)}</span>
                  <div className="text-slate-600">{c.text}</div>
                </div>
              ))}
            </div>
          )}
          <div className="relative mt-1 flex gap-1">
            <MentionAutocomplete
              agents={allTiles}
              query={mentionQuery}
              visible={showMentions}
              onSelect={(agent) => {
                // Replace the @partial with @AgentName
                const atIdx = commentDraft.lastIndexOf("@");
                if (atIdx !== -1) {
                  const before = commentDraft.slice(0, atIdx);
                  setCommentDraft(`${before}@${agent.name} `);
                }
                setShowMentions(false);
                commentInputRef.current?.focus();
              }}
            />
            <input
              ref={commentInputRef}
              className="nodrag flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] text-slate-700 outline-none focus:border-violet-300"
              placeholder="Reply... (use @ to mention)"
              value={commentDraft}
              onChange={(e) => {
                const val = e.target.value;
                setCommentDraft(val);
                // Detect @mention typing
                const atIdx = val.lastIndexOf("@");
                if (atIdx !== -1) {
                  const afterAt = val.slice(atIdx + 1);
                  // Only show autocomplete if no space after @
                  if (!afterAt.includes(" ")) {
                    setMentionQuery(afterAt);
                    setShowMentions(true);
                    return;
                  }
                }
                setShowMentions(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !showMentions) handleSubmitComment();
                if (e.key === "Escape") setShowMentions(false);
              }}
            />
            <button
              className="rounded bg-violet-500 px-1.5 py-0.5 text-[9px] font-semibold text-white hover:bg-violet-600"
              type="button"
              onClick={handleSubmitComment}
            >
              Send
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const TaskBoardNode = ({ data }: NodeProps<TaskBoardNodeType>) => {
  const {
    teamName,
    tasks,
    allTiles,
    onTeamNameChange,
    onAddTask,
    onUpdateTask,
    onRemoveTask,
    onDeleteBoard,
    onAddComment,
    onMarkCommentsRead,
  } = data;

  const [nameDraft, setNameDraft] = useState(teamName);

  const commitName = useCallback(() => {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== teamName) onTeamNameChange(trimmed);
    else setNameDraft(teamName);
  }, [nameDraft, teamName, onTeamNameChange]);

  return (
    <div className="rounded-3xl border border-violet-200 bg-white/95 shadow-xl backdrop-blur" style={{ minWidth: 820 }}>
      <div
        data-drag-handle
        className="flex cursor-grab items-center justify-between rounded-t-3xl border-b border-violet-100 bg-violet-50/80 px-4 py-2"
      >
        <input
          className="nodrag w-48 bg-transparent text-sm font-bold text-violet-800 outline-none"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        <button
          className="nodrag rounded-full border border-rose-200 bg-white px-2 py-1 text-[10px] font-semibold text-rose-600 hover:bg-rose-50"
          type="button"
          onClick={onDeleteBoard}
        >
          Delete Board
        </button>
      </div>
      <div className="grid grid-cols-5 gap-0 divide-x divide-violet-100">
        {STATUS_COLUMNS.map((col) => {
          const columnTasks = tasks.filter((t) => col.statuses.includes(t.status));
          return (
            <div key={col.label} className="flex min-h-[120px] flex-col gap-2 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-violet-500">
                {col.label}{" "}
                <span className="text-violet-300">({columnTasks.length})</span>
              </div>
              {columnTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  allTiles={allTiles}
                  onUpdate={(patch) => onUpdateTask(task.id, patch)}
                  onRemove={() => onRemoveTask(task.id)}
                  onAddComment={(text) => onAddComment(task.id, text)}
                  onMarkCommentsRead={() => onMarkCommentsRead(task.id)}
                />
              ))}
              {col.label === "Backlog" && (
                <button
                  className="nodrag mt-1 rounded-lg border border-dashed border-violet-200 py-1.5 text-[10px] font-semibold text-violet-400 hover:border-violet-400 hover:text-violet-600"
                  type="button"
                  onClick={onAddTask}
                >
                  + Add Task
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
