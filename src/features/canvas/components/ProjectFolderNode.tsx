"use client";

import { useState, useCallback } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";

export type ProjectFolderNodeData = {
  name: string;
  folderPath: string;
  connectedCount: number;
  onNameChange: (name: string) => void;
  onDelete: () => void;
};

type ProjectFolderNodeType = Node<ProjectFolderNodeData>;

export const ProjectFolderNode = ({ data }: NodeProps<ProjectFolderNodeType>) => {
  const { name, folderPath, connectedCount, onNameChange, onDelete } = data;
  const [nameDraft, setNameDraft] = useState(name);

  const commitName = useCallback(() => {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== name) onNameChange(trimmed);
    else setNameDraft(name);
  }, [nameDraft, name, onNameChange]);

  return (
    <div className="min-w-[180px] rounded-2xl border border-emerald-200 bg-white/95 shadow-lg backdrop-blur">
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !border-emerald-400 !bg-emerald-300"
      />
      <div
        data-drag-handle
        className="flex cursor-grab items-center justify-between rounded-t-2xl border-b border-emerald-100 bg-emerald-50/80 px-3 py-2"
      >
        <div className="flex items-center gap-1.5">
          <span className="text-base">📁</span>
          <input
            className="nodrag w-28 bg-transparent text-xs font-bold text-emerald-800 outline-none"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        </div>
        <button
          className="nodrag flex h-5 w-5 items-center justify-center rounded text-[10px] text-slate-400 hover:text-rose-500"
          type="button"
          onClick={onDelete}
        >
          x
        </button>
      </div>
      <div className="px-3 py-2">
        <div className="truncate text-[10px] text-slate-500" title={folderPath}>
          {folderPath}
        </div>
        <div className="mt-1 text-[10px] font-semibold text-emerald-600">
          Agents: {connectedCount}
        </div>
      </div>
    </div>
  );
};
