"use client";

import { useCallback, useState } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { BoardTask, TaskStatus, TaskPriority } from "@/lib/projects/types";

const STATUS_COLUMNS: { label: string; statuses: TaskStatus[] }[] = [
  { label: "To Do", statuses: ["backlog", "todo"] },
  { label: "Doing", statuses: ["in_progress", "review"] },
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
};

type TaskBoardNodeType = Node<TaskBoardNodeData>;

const TaskCard = ({
  task,
  allTiles,
  onUpdate,
  onRemove,
}: {
  task: BoardTask;
  allTiles: Array<{ id: string; name: string }>;
  onUpdate: (patch: Partial<BoardTask>) => void;
  onRemove: () => void;
}) => {
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title);
  const badge = PRIORITY_BADGE[task.priority];
  const assignedNames = task.assignedTileIds
    .map((id) => allTiles.find((t) => t.id === id)?.name)
    .filter(Boolean);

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
            if (next === "done" || next === "cancelled") patch.completedAt = Date.now();
            onUpdate(patch);
          }}
        >
          {STATUS_OPTIONS.map((s) => (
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
  } = data;

  const [nameDraft, setNameDraft] = useState(teamName);

  const commitName = useCallback(() => {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== teamName) onTeamNameChange(trimmed);
    else setNameDraft(teamName);
  }, [nameDraft, teamName, onTeamNameChange]);

  return (
    <div className="rounded-3xl border border-violet-200 bg-white/95 shadow-xl backdrop-blur" style={{ minWidth: 520 }}>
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
      <div className="grid grid-cols-3 gap-0 divide-x divide-violet-100">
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
                />
              ))}
              {col.label === "To Do" && (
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
