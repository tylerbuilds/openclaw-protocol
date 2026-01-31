"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";

export const POD_COLORS = [
  "#8b5cf6", // violet
  "#3b82f6", // blue
  "#10b981", // emerald
  "#f59e0b", // amber
  "#ef4444", // red
  "#ec4899", // pink
  "#06b6d4", // cyan
  "#84cc16", // lime
];

export type PodNodeData = {
  podId: string;
  name: string;
  color: string;
  memberCount: number;
  assignedSubProjectId?: string | null;
  assignedSubProjectName?: string | null;
  memberStatuses?: { idle: number; running: number; error: number };
  subProjects: Array<{ id: string; name: string }>;
  onNameChange: (name: string) => void;
  onColorChange: (color: string) => void;
  onDelete: () => void;
  onAssignSubProject: (subProjectId: string | null) => void;
};

const PodNodeComponent = ({ data }: NodeProps) => {
  const {
    name,
    color,
    memberCount,
    assignedSubProjectId,
    assignedSubProjectName,
    memberStatuses,
    subProjects,
    onNameChange,
    onColorChange,
    onDelete,
    onAssignSubProject,
  } = data as PodNodeData;

  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(name);
  const [showColorPicker, setShowColorPicker] = useState(false);

  // Sync name from props only when not editing
  useEffect(() => {
    if (!editing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEditValue(name);
    }
  }, [name, editing]);

  const handleNameSubmit = useCallback(() => {
    const trimmed = editValue.trim();
    if (trimmed && trimmed !== name) {
      onNameChange(trimmed);
    } else {
      setEditValue(name);
    }
    setEditing(false);
  }, [editValue, name, onNameChange]);

  return (
    <div
      className="relative rounded-2xl border-2 shadow-lg"
      style={{
        borderColor: color,
        backgroundColor: `${color}10`,
        minWidth: 280,
        minHeight: 120,
      }}
    >
      <Handle type="source" position={Position.Right} className="!bg-slate-400" />
      <Handle type="target" position={Position.Left} className="!bg-slate-400" />

      {/* Header */}
      <div
        className="flex items-center gap-2 rounded-t-xl px-3 py-2"
        style={{ backgroundColor: `${color}20` }}
        data-drag-handle
      >
        {/* Color indicator / picker toggle */}
        <button
          className="h-4 w-4 flex-shrink-0 rounded-full border border-white/50 shadow-sm"
          style={{ backgroundColor: color }}
          type="button"
          onClick={() => setShowColorPicker((prev) => !prev)}
          title="Change color"
        />

        {/* Name */}
        {editing ? (
          <input
            className="min-w-0 flex-1 rounded bg-white/80 px-1.5 py-0.5 text-xs font-semibold text-slate-800 outline-none"
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onBlur={handleNameSubmit}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleNameSubmit();
              if (e.key === "Escape") {
                setEditValue(name);
                setEditing(false);
              }
            }}
            maxLength={64}
            autoFocus
          />
        ) : (
          <span
            className="min-w-0 flex-1 cursor-text truncate text-xs font-semibold text-slate-800"
            onDoubleClick={() => {
              setEditValue(name);
              setEditing(true);
            }}
          >
            {name}
          </span>
        )}

        <span className="flex items-center gap-1 text-[10px] font-medium text-slate-500">
          {memberCount} agent{memberCount !== 1 ? "s" : ""}
          {memberStatuses && memberStatuses.running > 0 && (
            <span className="flex items-center gap-0.5">
              <span className="inline-block h-2 w-2 rounded-full bg-amber-400" />
              <span className="text-amber-600">{memberStatuses.running}</span>
            </span>
          )}
          {memberStatuses && memberStatuses.error > 0 && (
            <span className="flex items-center gap-0.5">
              <span className="inline-block h-2 w-2 rounded-full bg-red-500" />
              <span className="text-red-600">{memberStatuses.error}</span>
            </span>
          )}
        </span>

        {/* Delete */}
        <button
          className="flex h-5 w-5 items-center justify-center rounded-full text-xs text-slate-400 transition hover:bg-white/50 hover:text-red-500"
          type="button"
          onClick={() => {
            if (window.confirm(`Delete pod "${name}"?`)) onDelete();
          }}
          title="Delete pod"
          aria-label="Delete pod"
        >
          x
        </button>
      </div>

      {/* Color picker dropdown */}
      {showColorPicker ? (
        <div className="absolute left-3 top-10 z-20 flex gap-1 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
          {POD_COLORS.map((c) => (
            <button
              key={c}
              className="h-5 w-5 rounded-full border-2 transition hover:scale-110"
              style={{
                backgroundColor: c,
                borderColor: c === color ? "#1e293b" : "transparent",
              }}
              type="button"
              onClick={() => {
                onColorChange(c);
                setShowColorPicker(false);
              }}
            />
          ))}
        </div>
      ) : null}

      {/* Body */}
      <div className="px-3 py-2">
        {/* Sub-project assignment */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-medium text-slate-500">Project:</span>
          <select
            className="min-w-0 flex-1 rounded bg-white/60 px-1 py-0.5 text-[10px] font-medium text-slate-700 outline-none"
            value={assignedSubProjectId ?? ""}
            onChange={(e) =>
              onAssignSubProject(e.target.value || null)
            }
          >
            <option value="">None</option>
            {subProjects.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.name}
              </option>
            ))}
          </select>
        </div>

        {assignedSubProjectName ? (
          <div
            className="mt-1 truncate rounded-full px-2 py-0.5 text-[10px] font-semibold"
            style={{ backgroundColor: `${color}20`, color }}
          >
            {assignedSubProjectName}
          </div>
        ) : null}

        {/* Placeholder area where tiles visually belong */}
        <div className="mt-2 min-h-[40px] rounded-lg border border-dashed border-slate-300/50 p-2 text-center text-[10px] text-slate-400">
          {memberCount === 0 ? "Drag agents here" : `${memberCount} member${memberCount !== 1 ? "s" : ""}`}
        </div>
      </div>
    </div>
  );
};

export const PodNode = memo(PodNodeComponent);
