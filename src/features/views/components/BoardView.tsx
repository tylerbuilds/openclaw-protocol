"use client";

import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentTile } from "@/features/canvas/state/store";
import type { TaskBoard, BoardTask, TaskComment, TaskLink, Pod, TaskPriority, TaskStatus as FullTaskStatus } from "@/lib/projects/types";
import {
  fetchN8nStatus,
  fetchN8nWorkflows,
  triggerN8nWorkflow,
  type N8nWorkflowListItem,
  type N8nStatusResult,
} from "@/lib/projects/client";

export type BoardScope =
  | { type: "project" }
  | { type: "pod"; podId: string; podName: string }
  | { type: "agent"; tileId: string; tileName: string };

type BoardViewProps = {
  taskBoard: TaskBoard | null | undefined;
  tiles: AgentTile[];
  pods?: Pod[];
  boardScope?: BoardScope;
  onBoardScopeChange?: (scope: BoardScope) => void;
  onCreateTaskBoard?: () => void;
  onUpdateTask?: (taskId: string, patch: Partial<BoardTask>) => void;
  onAddTask?: (task: BoardTask) => void;
  onRemoveTask?: (taskId: string) => void;
};

type TaskStatus = "backlog" | "todo" | "in_progress" | "review" | "done" | "cancelled";

const COLUMNS: { status: TaskStatus; label: string; color: string; bg: string }[] = [
  { status: "backlog", label: "Backlog", color: "border-slate-300", bg: "bg-slate-50/60" },
  { status: "todo", label: "To Do", color: "border-sky-300", bg: "bg-sky-50/40" },
  { status: "in_progress", label: "In Progress", color: "border-amber-300", bg: "bg-amber-50/40" },
  { status: "review", label: "Review", color: "border-violet-300", bg: "bg-violet-50/40" },
  { status: "done", label: "Done", color: "border-emerald-300", bg: "bg-emerald-50/40" },
  { status: "cancelled", label: "Cancelled", color: "border-rose-300", bg: "bg-rose-50/40" },
];

const ALL_STATUSES: { value: FullTaskStatus; label: string }[] = [
  { value: "backlog", label: "Backlog" },
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "review", label: "Review" },
  { value: "done", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
];

const ALL_PRIORITIES: { value: TaskPriority; label: string; dot: string }[] = [
  { value: "critical", label: "Critical", dot: "bg-rose-500" },
  { value: "high", label: "High", dot: "bg-orange-500" },
  { value: "medium", label: "Medium", dot: "bg-amber-500" },
  { value: "low", label: "Low", dot: "bg-slate-400" },
];

const priorityColor: Record<string, string> = {
  critical: "bg-rose-100 text-rose-700",
  high: "bg-orange-100 text-orange-700",
  medium: "bg-amber-100 text-amber-700",
  low: "bg-slate-100 text-slate-500",
};

// ---------------------------------------------------------------------------
// URL linkifier for description display
// ---------------------------------------------------------------------------
const URL_RE = /https?:\/\/[^\s<)}\]]{1,2048}/g;

/** Only allow http/https hrefs to prevent javascript:/data: XSS */
const safeHref = (url: string): string | undefined =>
  /^https?:\/\//i.test(url) ? url : undefined;

const Linkified = ({ text }: { text: string }) => {
  const parts: React.ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  const re = new RegExp(URL_RE.source, "g");
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push(
      <a
        key={match.index}
        href={match[0]}
        target="_blank"
        rel="noopener noreferrer"
        className="text-blue-500 underline break-all hover:text-blue-700"
      >
        {match[0]}
      </a>,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
};

// ---------------------------------------------------------------------------
// Task Card (clickable + draggable)
// ---------------------------------------------------------------------------
const TaskCard = ({
  task,
  tiles,
  onDragStart,
  onClick,
}: {
  task: BoardTask;
  tiles: AgentTile[];
  onDragStart: (event: React.DragEvent, taskId: string) => void;
  onClick: () => void;
}) => {
  const assignees = task.assignedTileIds
    .map((id) => tiles.find((t) => t.id === id))
    .filter(Boolean);

  return (
    <div
      className="cursor-pointer rounded-2xl border border-slate-200 bg-white/90 p-3 shadow-sm transition hover:shadow-md hover:border-slate-300 active:scale-[0.98]"
      draggable
      onDragStart={(e) => onDragStart(e, task.id)}
      onClick={onClick}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700 line-clamp-2">
          {task.title || "Untitled task"}
        </span>
        <span
          className={`flex-shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${priorityColor[task.priority] ?? "bg-slate-100 text-slate-500"}`}
        >
          {task.priority}
        </span>
      </div>
      {task.description ? (
        <div className="mt-1 text-[10px] text-slate-400 line-clamp-2">
          {task.description}
        </div>
      ) : null}
      <div className="mt-2 flex items-center gap-1.5 flex-wrap">
        {task.labels.map((label) => (
          <span
            key={label}
            className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-500"
          >
            {label}
          </span>
        ))}
      </div>
      {assignees.length > 0 ? (
        <div className="mt-2 flex items-center gap-1 flex-wrap">
          {assignees.map((agent) => (
            <span
              key={agent!.id}
              className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-600"
            >
              {agent!.name}
            </span>
          ))}
        </div>
      ) : null}
      <div className="mt-2 flex items-center gap-2">
        {task.storyPoints ? (
          <span className="rounded-full bg-slate-50 px-1.5 py-0.5 text-[9px] font-semibold text-slate-400">
            {task.storyPoints}pts
          </span>
        ) : null}
        {(task.links?.length ?? 0) > 0 ? (
          <span className="text-[9px] text-blue-400">
            {task.links!.length} link{task.links!.length !== 1 ? "s" : ""}
          </span>
        ) : null}
        {(task.comments?.length ?? 0) > 0 ? (
          <span className="text-[9px] text-slate-400">
            {task.comments!.length} comment{task.comments!.length !== 1 ? "s" : ""}
          </span>
        ) : null}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Inline Add Task Form (appears at top of a column)
// ---------------------------------------------------------------------------
const InlineAddForm = ({
  onSubmit,
  onCancel,
}: {
  onSubmit: (title: string) => void;
  onCancel: () => void;
}) => {
  const [title, setTitle] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = () => {
    const trimmed = title.trim();
    if (trimmed) onSubmit(trimmed);
    else onCancel();
  };

  return (
    <div className="rounded-2xl border border-blue-200 bg-white p-3 shadow-sm">
      <input
        ref={inputRef}
        type="text"
        className="w-full text-xs font-semibold text-slate-700 outline-none placeholder:text-slate-300"
        placeholder="Task title..."
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSubmit();
          if (e.key === "Escape") onCancel();
        }}
        onBlur={handleSubmit}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Task Detail Panel (slide-over from right — Trello/Asana style)
// ---------------------------------------------------------------------------
const TaskDetailPanel = ({
  task,
  tiles,
  n8nAvailable,
  n8nWorkflows,
  n8nLoading,
  onUpdate,
  onDelete,
  onClose,
}: {
  task: BoardTask;
  tiles: AgentTile[];
  n8nAvailable: boolean;
  n8nWorkflows: N8nWorkflowListItem[];
  n8nLoading: boolean;
  onUpdate: (patch: Partial<BoardTask>) => void;
  onDelete: () => void;
  onClose: () => void;
}) => {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [editingDescription, setEditingDescription] = useState(false);
  const [labelInput, setLabelInput] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [storyPoints, setStoryPoints] = useState(task.storyPoints?.toString() ?? "");
  const [commentText, setCommentText] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [n8nBrowseOpen, setN8nBrowseOpen] = useState(false);
  const [n8nBrowseSearch, setN8nBrowseSearch] = useState("");
  const [n8nTriggering, setN8nTriggering] = useState<string | null>(null);
  const [n8nTriggerError, setN8nTriggerError] = useState<string | null>(null);
  const [n8nLastTriggered, setN8nLastTriggered] = useState<number | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Sync local state when task changes externally (e.g. drag status change)
  useEffect(() => {
    setTitle(task.title);
    setDescription(task.description ?? "");
    setStoryPoints(task.storyPoints?.toString() ?? "");
  }, [task.id, task.title, task.description, task.storyPoints]);

  // Focus title if it's empty (new task)
  useEffect(() => {
    if (!task.title) titleRef.current?.focus();
  }, [task.title]);

  // Focus description textarea when entering edit mode
  useEffect(() => {
    if (editingDescription) descRef.current?.focus();
  }, [editingDescription]);

  const commitTitle = () => {
    const trimmed = title.trim();
    if (trimmed && trimmed !== task.title) onUpdate({ title: trimmed });
    else setTitle(task.title);
  };

  const commitDescription = () => {
    setEditingDescription(false);
    if (description !== (task.description ?? "")) onUpdate({ description: description || undefined });
  };

  const commitStoryPoints = () => {
    const num = parseInt(storyPoints, 10);
    const val = Number.isNaN(num) || num <= 0 ? undefined : num;
    if (val !== task.storyPoints) onUpdate({ storyPoints: val });
  };

  const addLabel = () => {
    const trimmed = labelInput.trim();
    if (!trimmed || task.labels.includes(trimmed)) {
      setLabelInput("");
      return;
    }
    onUpdate({ labels: [...task.labels, trimmed] });
    setLabelInput("");
  };

  const removeLabel = (label: string) => {
    onUpdate({ labels: task.labels.filter((l) => l !== label) });
  };

  const toggleAssignee = (tileId: string) => {
    const has = task.assignedTileIds.includes(tileId);
    onUpdate({
      assignedTileIds: has
        ? task.assignedTileIds.filter((id) => id !== tileId)
        : [...task.assignedTileIds, tileId],
    });
  };

  const addLink = () => {
    const trimmedUrl = linkUrl.trim();
    if (!trimmedUrl) return;
    // Basic URL validation — prepend https if missing protocol
    const url = /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
    // Deduplicate
    if ((task.links ?? []).some((l) => l.url === url)) {
      setLinkUrl("");
      setLinkTitle("");
      return;
    }
    const link: TaskLink = {
      id: crypto.randomUUID(),
      url,
      title: linkTitle.trim() || undefined,
      addedAt: Date.now(),
    };
    onUpdate({ links: [...(task.links ?? []), link] });
    setLinkUrl("");
    setLinkTitle("");
  };

  const removeLink = (linkId: string) => {
    onUpdate({ links: (task.links ?? []).filter((l) => l.id !== linkId) });
  };

  const handleLinkPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text/plain").trim();
    if (/^https?:\/\//i.test(pasted)) {
      setLinkUrl(pasted);
    }
  };

  const handleLinkDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const droppedUrl = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    if (droppedUrl && /^https?:\/\//i.test(droppedUrl.trim())) {
      const url = droppedUrl.trim();
      if ((task.links ?? []).some((l) => l.url === url)) return;
      const link: TaskLink = {
        id: crypto.randomUUID(),
        url,
        addedAt: Date.now(),
      };
      onUpdate({ links: [...(task.links ?? []), link] });
    }
  };

  const addComment = () => {
    const trimmed = commentText.trim();
    if (!trimmed) return;
    const comment: TaskComment = {
      id: crypto.randomUUID(),
      authorTileId: null,
      authorName: "You",
      text: trimmed,
      createdAt: Date.now(),
      read: true,
    };
    onUpdate({ comments: [...(task.comments ?? []), comment] });
    setCommentText("");
  };

  const handleDelete = () => {
    onDelete();
    onClose();
  };

  // ── N8N helpers ──
  const assignedWorkflowIds = task.n8nWorkflowIds ?? [];
  const n8nWorkflowMap = useMemo(
    () => new Map(n8nWorkflows.map((wf) => [wf.id, wf])),
    [n8nWorkflows],
  );

  const assignWorkflow = (wfId: string) => {
    if (assignedWorkflowIds.includes(wfId)) return;
    onUpdate({ n8nWorkflowIds: [...assignedWorkflowIds, wfId] });
  };

  const removeWorkflow = (wfId: string) => {
    onUpdate({ n8nWorkflowIds: assignedWorkflowIds.filter((id) => id !== wfId) });
  };

  const handleTrigger = async (wfId: string) => {
    setN8nTriggering(wfId);
    setN8nTriggerError(null);
    try {
      await triggerN8nWorkflow(wfId, {
        taskId: task.id,
        taskTitle: task.title,
        taskStatus: task.status,
        taskPriority: task.priority,
      });
      setN8nLastTriggered(Date.now());
    } catch (err) {
      setN8nTriggerError(err instanceof Error ? err.message : "Trigger failed");
    } finally {
      setN8nTriggering(null);
    }
  };

  const isFullyConfigured = (wf: N8nWorkflowListItem) =>
    wf.active && (wf.hasWebhookTrigger ?? false);

  const browseFilteredWorkflows = n8nWorkflows.filter((wf) => {
    if (!n8nBrowseSearch.trim()) return true;
    return wf.name.toLowerCase().includes(n8nBrowseSearch.toLowerCase());
  });

  const statusLabel = ALL_STATUSES.find((s) => s.value === task.status)?.label ?? task.status;

  const closeBrowseModal = () => {
    setN8nBrowseOpen(false);
    setN8nBrowseSearch("");
  };

  const browseModal =
    n8nBrowseOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/40 px-6 py-8 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Browse N8N workflows"
            onClick={closeBrowseModal}
            onKeyDown={(e) => { if (e.key === "Escape") closeBrowseModal(); }}
          >
            <div
              className="w-[min(92vw,700px)] max-h-[80vh] overflow-hidden rounded-[32px] border border-slate-200 bg-white/95 p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Browse N8N Workflows
                </div>
                <button
                  className="rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-semibold uppercase text-slate-600"
                  type="button"
                  onClick={closeBrowseModal}
                >
                  Close
                </button>
              </div>
              <div className="mt-4 relative">
                <input
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white/80 px-3 text-xs text-slate-700 outline-none"
                  value={n8nBrowseSearch}
                  onChange={(e) => setN8nBrowseSearch(e.target.value)}
                  placeholder="Search workflows..."
                />
              </div>
              <div className="mt-4 max-h-[50vh] overflow-auto">
                {n8nLoading ? (
                  <div className="py-8 text-center text-xs text-slate-400">Loading workflows...</div>
                ) : browseFilteredWorkflows.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">No workflows found.</div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {browseFilteredWorkflows.map((wf) => {
                      const isAssigned = assignedWorkflowIds.includes(wf.id);
                      const configured = isFullyConfigured(wf);
                      return (
                        <div
                          key={wf.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white/90 px-3 py-2"
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              {/* Status icon */}
                              {configured ? (
                                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" className="flex-shrink-0 text-emerald-500">
                                  <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.2" />
                                  <path d="M4.5 7l1.8 1.8L9.5 5.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              ) : (
                                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" className="flex-shrink-0 text-amber-500">
                                  <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.2" />
                                  <path d="M7 4.5v3M7 9.5v.01" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                                </svg>
                              )}
                              <span className="text-xs font-semibold text-slate-700 truncate">{wf.name}</span>
                              {!wf.active ? (
                                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-500">
                                  Inactive
                                </span>
                              ) : null}
                            </div>
                            {wf.tags.length > 0 ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {wf.tags.map((tag) => (
                                  <span
                                    key={tag.id}
                                    className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-500"
                                  >
                                    {tag.name}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                          </div>
                          <button
                            className={`flex-shrink-0 rounded-full px-3 py-1 text-[10px] font-semibold uppercase ${
                              isAssigned
                                ? "border border-rose-200 bg-rose-50 text-rose-600"
                                : "bg-slate-900 text-white"
                            }`}
                            type="button"
                            onClick={() => {
                              if (isAssigned) removeWorkflow(wf.id);
                              else assignWorkflow(wf.id);
                            }}
                          >
                            {isAssigned ? "Remove" : "Assign"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {browseModal}
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[2px]"
        onClick={onClose}
      />
      {/* Panel */}
      <div
        ref={panelRef}
        className="fixed right-0 top-0 z-50 flex h-full w-full max-w-[540px] flex-col bg-white shadow-2xl border-l border-slate-200 animate-in slide-in-from-right duration-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${priorityColor[task.priority] ?? "bg-slate-100 text-slate-500"}`}
            >
              {task.priority}
            </span>
            <span className="text-[10px] text-slate-400 uppercase font-medium">{statusLabel}</span>
          </div>
          <button
            type="button"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            onClick={onClose}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto">
          <div className="space-y-6 px-6 py-5">
            {/* Title */}
            <input
              ref={titleRef}
              type="text"
              className="w-full text-lg font-bold text-slate-800 outline-none placeholder:text-slate-300"
              placeholder="Task title..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.currentTarget.blur();
                }
              }}
            />

            {/* Description */}
            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Description
              </label>
              {editingDescription ? (
                <textarea
                  ref={descRef}
                  className="mt-1 w-full min-h-[120px] rounded-xl border border-slate-200 p-3 text-sm text-slate-700 outline-none focus:border-blue-300 focus:ring-1 focus:ring-blue-200 resize-y placeholder:text-slate-300"
                  placeholder="Add a description... Paste URLs and they'll be auto-linked."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  onBlur={commitDescription}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setDescription(task.description ?? "");
                      setEditingDescription(false);
                    }
                  }}
                />
              ) : (
                <div
                  className="mt-1 min-h-[60px] cursor-pointer rounded-xl border border-transparent p-3 text-sm text-slate-600 transition hover:border-slate-200 hover:bg-slate-50/50 whitespace-pre-wrap"
                  onClick={() => setEditingDescription(true)}
                >
                  {description ? (
                    <Linkified text={description} />
                  ) : (
                    <span className="text-slate-300">Click to add description...</span>
                  )}
                </div>
              )}
            </div>

            {/* Status & Priority row */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Status
                </label>
                <select
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300"
                  value={task.status}
                  onChange={(e) => onUpdate({ status: e.target.value as FullTaskStatus })}
                >
                  {ALL_STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Priority
                </label>
                <select
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300"
                  value={task.priority}
                  onChange={(e) => onUpdate({ priority: e.target.value as TaskPriority })}
                >
                  {ALL_PRIORITIES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Story Points */}
            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Story Points
              </label>
              <input
                type="number"
                min="0"
                className="mt-1 w-24 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300"
                placeholder="0"
                value={storyPoints}
                onChange={(e) => setStoryPoints(e.target.value)}
                onBlur={commitStoryPoints}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
            </div>

            {/* Labels */}
            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Labels
              </label>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {task.labels.map((label) => (
                  <span
                    key={label}
                    className="group flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600"
                  >
                    {label}
                    <button
                      type="button"
                      className="ml-0.5 text-slate-400 hover:text-rose-500"
                      onClick={() => removeLabel(label)}
                    >
                      x
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  className="min-w-[100px] flex-1 rounded-lg border-none bg-transparent px-1 py-0.5 text-[11px] text-slate-600 outline-none placeholder:text-slate-300"
                  placeholder="Add label..."
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addLabel();
                    }
                  }}
                  onBlur={addLabel}
                />
              </div>
            </div>

            {/* Assignees */}
            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Assignees
              </label>
              {tiles.length > 0 ? (
                <div className="mt-1 flex flex-wrap gap-2">
                  {tiles.map((tile) => {
                    const assigned = task.assignedTileIds.includes(tile.id);
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                          assigned
                            ? "bg-indigo-100 text-indigo-700 ring-1 ring-indigo-300"
                            : "bg-slate-50 text-slate-500 hover:bg-slate-100"
                        }`}
                        onClick={() => toggleAssignee(tile.id)}
                      >
                        {tile.name}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-1 text-[11px] text-slate-300">No agents in project</div>
              )}
            </div>

            {/* Links / Resources */}
            <div
              onDrop={handleLinkDrop}
              onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}
            >
              <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Links &amp; Resources
              </label>
              {(task.links ?? []).length > 0 ? (
                <div className="mt-2 space-y-1.5">
                  {(task.links ?? []).map((link) => (
                    <div
                      key={link.id}
                      className="group flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2"
                    >
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="flex-shrink-0 text-slate-400">
                        <path d="M5.5 8.5l3-3M6 9.5l-1.15 1.15a2 2 0 01-2.83 0l-.17-.17a2 2 0 010-2.83L3 6.5M8 4.5l1.15-1.15a2 2 0 012.83 0l.17.17a2 2 0 010 2.83L11 7.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                      </svg>
                      <div className="min-w-0 flex-1">
                        <a
                          href={safeHref(link.url) ?? "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block truncate text-[12px] font-medium text-blue-600 hover:text-blue-800 hover:underline"
                          title={link.url}
                          onClick={(e) => { if (!safeHref(link.url)) e.preventDefault(); }}
                        >
                          {link.title || link.url}
                        </a>
                        {link.title ? (
                          <span className="block truncate text-[10px] text-slate-400">{link.url}</span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="flex-shrink-0 rounded p-1 text-slate-300 opacity-0 transition group-hover:opacity-100 hover:bg-slate-200 hover:text-slate-600"
                        title="Copy URL"
                        onClick={() => navigator.clipboard.writeText(link.url)}
                      >
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                          <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
                          <path d="M8 4V2.5A1.5 1.5 0 006.5 1h-4A1.5 1.5 0 001 2.5v4A1.5 1.5 0 002.5 8H4" stroke="currentColor" strokeWidth="1.2" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="flex-shrink-0 rounded p-1 text-slate-300 opacity-0 transition group-hover:opacity-100 hover:bg-rose-100 hover:text-rose-500"
                        title="Remove link"
                        onClick={() => removeLink(link.id)}
                      >
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                          <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="mt-2 space-y-1.5">
                <input
                  type="text"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300 placeholder:text-slate-300"
                  placeholder="Paste or type URL... (or drag & drop)"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  onPaste={handleLinkPaste}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addLink();
                    }
                  }}
                />
                {linkUrl.trim() ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-600 outline-none focus:border-blue-300 placeholder:text-slate-300"
                      placeholder="Link title (optional)"
                      value={linkTitle}
                      onChange={(e) => setLinkTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addLink();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                      onClick={addLink}
                    >
                      Add
                    </button>
                  </div>
                ) : null}
              </div>
              <div className="mt-1 text-[9px] text-slate-300">Paste URL and press Enter, or drag links here</div>
            </div>

            {/* Automations (N8N) */}
            <div>
              <div className="flex items-center gap-2">
                <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Automations
                </label>
                {n8nLoading ? (
                  <span className="h-2 w-2 rounded-full bg-slate-300 animate-pulse" title="Loading..." />
                ) : (
                  <span
                    className={`h-2 w-2 rounded-full ${n8nAvailable ? "bg-emerald-400" : "bg-rose-400"}`}
                    title={n8nAvailable ? "N8N connected" : "N8N offline"}
                  />
                )}
              </div>

              {/* Assigned workflows list */}
              {assignedWorkflowIds.length > 0 ? (
                <div className="mt-2 space-y-1.5">
                  {assignedWorkflowIds.map((wfId) => {
                    const wf = n8nWorkflowMap.get(wfId);
                    const name = wf?.name ?? wfId;
                    const configured = wf ? isFullyConfigured(wf) : false;
                    const triggering = n8nTriggering === wfId;
                    return (
                      <div
                        key={wfId}
                        className="group flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2"
                      >
                        {/* Status icon */}
                        {configured ? (
                          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="flex-shrink-0 text-emerald-500">
                            <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.2" />
                            <path d="M4.5 7l1.8 1.8L9.5 5.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        ) : (
                          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="flex-shrink-0 text-amber-500">
                            <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.2" />
                            <path d="M7 4.5v3M7 9.5v.01" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                          </svg>
                        )}
                        <span className="flex-1 truncate text-[12px] font-medium text-slate-700">
                          {name}
                        </span>
                        {/* Trigger button */}
                        <button
                          type="button"
                          className="flex-shrink-0 rounded-lg px-2 py-1 text-[10px] font-semibold text-slate-500 transition hover:bg-slate-200 hover:text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
                          title={!configured ? "Workflow inactive or missing webhook trigger" : "Trigger workflow"}
                          disabled={!configured || !n8nAvailable || triggering}
                          onClick={() => handleTrigger(wfId)}
                        >
                          {triggering ? "..." : "Trigger"}
                        </button>
                        {/* Remove button */}
                        <button
                          type="button"
                          className="flex-shrink-0 rounded p-1 text-slate-300 opacity-0 transition group-hover:opacity-100 hover:bg-rose-100 hover:text-rose-500"
                          title="Remove automation"
                          onClick={() => removeWorkflow(wfId)}
                        >
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                            <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                          </svg>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {/* Trigger feedback */}
              {n8nTriggerError ? (
                <div className="mt-1 text-[10px] text-rose-500">{n8nTriggerError}</div>
              ) : n8nLastTriggered ? (
                <div className="mt-1 text-[9px] text-slate-300">
                  Last triggered {new Date(n8nLastTriggered).toLocaleTimeString()}
                </div>
              ) : null}

              {/* Add Automation button */}
              <button
                type="button"
                className="mt-2 rounded-xl border border-dashed border-slate-200 px-3 py-2 text-[11px] font-medium text-slate-400 transition hover:border-slate-300 hover:text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed w-full text-left"
                disabled={!n8nAvailable || n8nLoading}
                onClick={() => setN8nBrowseOpen(true)}
              >
                + Add Automation
              </button>
            </div>

            {/* Dates */}
            <div className="flex items-center gap-4 text-[10px] text-slate-400">
              <span>Created {new Date(task.createdAt).toLocaleDateString()}</span>
              {task.startedAt ? (
                <span>Started {new Date(task.startedAt).toLocaleDateString()}</span>
              ) : null}
              {task.completedAt ? (
                <span>Completed {new Date(task.completedAt).toLocaleDateString()}</span>
              ) : null}
            </div>

            {/* Divider */}
            <hr className="border-slate-100" />

            {/* Comments */}
            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Comments
              </label>
              <div className="mt-2 space-y-3">
                {(task.comments ?? []).map((comment) => (
                  <div key={comment.id} className="rounded-xl bg-slate-50 p-3">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-slate-600">
                        {comment.authorName}
                      </span>
                      <span className="text-[10px] text-slate-300">
                        {new Date(comment.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1 text-sm text-slate-600 whitespace-pre-wrap">
                      <Linkified text={comment.text} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <textarea
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-300 resize-none placeholder:text-slate-300"
                  rows={2}
                  placeholder="Write a comment... URLs will be auto-linked."
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      addComment();
                    }
                  }}
                />
                <button
                  type="button"
                  className="self-end rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
                  disabled={!commentText.trim()}
                  onClick={addComment}
                >
                  Send
                </button>
              </div>
              <div className="mt-1 text-[9px] text-slate-300">Ctrl+Enter to send</div>
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="border-t border-slate-100 px-6 py-4">
          {showDeleteConfirm ? (
            <div className="flex items-center gap-3">
              <span className="text-xs text-rose-600 font-medium">Delete this task?</span>
              <button
                type="button"
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                onClick={handleDelete}
              >
                Confirm Delete
              </button>
              <button
                type="button"
                className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100"
                onClick={() => setShowDeleteConfirm(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-rose-500 transition hover:bg-rose-50 hover:text-rose-600"
              onClick={() => setShowDeleteConfirm(true)}
            >
              Delete task
            </button>
          )}
        </div>
      </div>
    </>
  );
};

// ---------------------------------------------------------------------------
// Resolve tasks based on scope
// ---------------------------------------------------------------------------
function resolveTasks(
  scope: BoardScope,
  taskBoard: TaskBoard | null | undefined,
  pods: Pod[],
  tiles: AgentTile[],
): BoardTask[] {
  if (scope.type === "project") {
    return taskBoard?.tasks ?? [];
  }
  if (scope.type === "pod") {
    const pod = pods.find((p) => p.id === scope.podId);
    return pod?.tasks ?? [];
  }
  if (scope.type === "agent") {
    const tile = tiles.find((t) => t.id === scope.tileId);
    return tile?.tasks ?? [];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Main Board View
// ---------------------------------------------------------------------------
export const BoardView = ({
  taskBoard,
  tiles,
  pods,
  boardScope,
  onBoardScopeChange,
  onCreateTaskBoard,
  onUpdateTask,
  onAddTask,
  onRemoveTask,
}: BoardViewProps) => {
  const scope = boardScope ?? { type: "project" as const };
  const resolvedPods = pods ?? [];
  const hasScopeOptions = resolvedPods.length > 0 || tiles.length > 0;

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [addingInColumn, setAddingInColumn] = useState<TaskStatus | null>(null);

  // ── N8N cache ──
  const [n8nAvailable, setN8nAvailable] = useState(false);
  const [n8nWorkflows, setN8nWorkflows] = useState<N8nWorkflowListItem[]>([]);
  const [n8nLoading, setN8nLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setN8nLoading(true);
    Promise.all([fetchN8nStatus(), fetchN8nWorkflows()])
      .then(([status, wfResult]) => {
        if (cancelled) return;
        setN8nAvailable(status.available);
        setN8nWorkflows(wfResult.workflows);
      })
      .catch(() => {
        if (cancelled) return;
        setN8nAvailable(false);
        setN8nWorkflows([]);
      })
      .finally(() => {
        if (!cancelled) setN8nLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  // For project scope, require task board
  if (scope.type === "project" && !taskBoard) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="text-sm text-slate-400">No task board exists yet.</div>
          {onCreateTaskBoard ? (
            <button
              type="button"
              className="rounded-full bg-slate-900 px-5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
              onClick={onCreateTaskBoard}
            >
              Create Task Board
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const tasks = resolveTasks(scope, taskBoard, resolvedPods, tiles);
  const editingTask = editingTaskId ? tasks.find((t) => t.id === editingTaskId) ?? null : null;

  const tasksByStatus = new Map<TaskStatus, BoardTask[]>();
  for (const col of COLUMNS) {
    tasksByStatus.set(col.status, []);
  }
  for (const task of tasks) {
    const list = tasksByStatus.get(task.status as TaskStatus);
    if (list) list.push(task);
  }

  const handleDragStart = (event: React.DragEvent, taskId: string) => {
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  };

  const handleDrop = (event: React.DragEvent, targetStatus: TaskStatus) => {
    event.preventDefault();
    const taskId = event.dataTransfer.getData("text/plain");
    if (!taskId || !onUpdateTask) return;
    onUpdateTask(taskId, { status: targetStatus });
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };

  const handleInlineAdd = (title: string, status: TaskStatus) => {
    const task: BoardTask = {
      id: crypto.randomUUID(),
      title,
      status,
      priority: "medium",
      assignedTileIds: [],
      labels: [],
      createdAt: Date.now(),
    };
    onAddTask?.(task);
    setAddingInColumn(null);
    setEditingTaskId(task.id);
  };

  const handleQuickAdd = () => {
    const task: BoardTask = {
      id: crypto.randomUUID(),
      title: "",
      status: "todo",
      priority: "medium",
      assignedTileIds: [],
      labels: [],
      createdAt: Date.now(),
    };
    onAddTask?.(task);
    setEditingTaskId(task.id);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Scope selector tabs */}
      {hasScopeOptions && onBoardScopeChange ? (
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 px-4 py-2">
          <ScopeTab
            label="Project"
            active={scope.type === "project"}
            onClick={() => onBoardScopeChange({ type: "project" })}
          />
          {resolvedPods.map((pod) => (
            <ScopeTab
              key={pod.id}
              label={pod.name}
              color={pod.color}
              active={scope.type === "pod" && scope.podId === pod.id}
              onClick={() =>
                onBoardScopeChange({ type: "pod", podId: pod.id, podName: pod.name })
              }
            />
          ))}
          {tiles.map((tile) => (
            <ScopeTab
              key={tile.id}
              label={tile.name}
              active={scope.type === "agent" && scope.tileId === tile.id}
              onClick={() =>
                onBoardScopeChange({
                  type: "agent",
                  tileId: tile.id,
                  tileName: tile.name,
                })
              }
            />
          ))}
        </div>
      ) : null}

      {/* Kanban board */}
      <div className="flex flex-1 overflow-x-auto p-4">
        <div className="flex gap-4">
          {COLUMNS.map((col) => {
            const colTasks = tasksByStatus.get(col.status) ?? [];
            return (
              <div
                key={col.status}
                className={`flex w-[280px] flex-shrink-0 flex-col rounded-2xl border-t-4 ${col.bg} ${col.color}`}
                onDrop={(e) => handleDrop(e, col.status)}
                onDragOver={handleDragOver}
              >
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {col.label}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                      {colTasks.length}
                    </span>
                    <button
                      type="button"
                      className="rounded-lg p-0.5 text-slate-300 transition hover:bg-white hover:text-slate-500"
                      onClick={() => setAddingInColumn(col.status)}
                      title={`Add task to ${col.label}`}
                    >
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                        <path d="M7 3v8M3 7h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                      </svg>
                    </button>
                  </div>
                </div>
                <div className="flex flex-1 flex-col gap-2 overflow-auto px-3 pb-3">
                  {addingInColumn === col.status ? (
                    <InlineAddForm
                      onSubmit={(title) => handleInlineAdd(title, col.status)}
                      onCancel={() => setAddingInColumn(null)}
                    />
                  ) : null}
                  {colTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      tiles={tiles}
                      onDragStart={handleDragStart}
                      onClick={() => setEditingTaskId(task.id)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        {onAddTask ? (
          <div className="ml-4 flex items-start pt-3">
            <button
              type="button"
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-semibold uppercase text-slate-500 transition hover:bg-slate-50"
              onClick={handleQuickAdd}
            >
              + Task
            </button>
          </div>
        ) : null}
      </div>

      {/* Task detail panel */}
      {editingTask && onUpdateTask && onRemoveTask ? (
        <TaskDetailPanel
          task={editingTask}
          tiles={tiles}
          n8nAvailable={n8nAvailable}
          n8nWorkflows={n8nWorkflows}
          n8nLoading={n8nLoading}
          onUpdate={(patch) => onUpdateTask(editingTask.id, patch)}
          onDelete={() => onRemoveTask(editingTask.id)}
          onClose={() => setEditingTaskId(null)}
        />
      ) : null}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Scope Tab Button
// ---------------------------------------------------------------------------
const ScopeTab = ({
  label,
  color,
  active,
  onClick,
}: {
  label: string;
  color?: string;
  active: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-wide transition ${
      active
        ? "bg-slate-900 text-white shadow-sm"
        : "text-slate-500 hover:text-slate-700 hover:bg-slate-100"
    }`}
    onClick={onClick}
  >
    {color ? (
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
    ) : null}
    {label}
  </button>
);
