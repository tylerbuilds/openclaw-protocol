"use client";

import { type Node, type NodeProps, Handle, Position } from "@xyflow/react";
import type { AgentTile as AgentTileType, TileSize } from "@/features/canvas/state/store";
import type { GatewayModelChoice } from "@/lib/gateway/models";
import type { GatewayStatus } from "@/lib/gateway/GatewayClient";
import { AgentTile } from "./AgentTile";

export type AgentTileNodeData = {
  tile: AgentTileType;
  projectId: string | null;
  canSend: boolean;
  models: GatewayModelChoice[];
  gatewayStatus?: GatewayStatus | null;
  allTiles: Array<{ id: string; name: string }>;
  onResize: (size: TileSize) => void;
  onDelete: () => void;
  onNameChange: (name: string) => Promise<boolean>;
  onDraftChange: (value: string) => void;
  onSend: (message: string) => void;
  onModelChange: (value: string | null) => void;
  onThinkingChange: (value: string | null) => void;
  onAvatarShuffle: () => void;
  onNameShuffle: () => void;
  onParentChange: (parentId: string | null) => void;
  onLockToggle: (locked: boolean) => void;
  onTelegramTokenSave: (token: string | null) => Promise<boolean>;
  onAvatarImageChange: (url: string | null) => void;
  onWorkflowAssign: (workflowId: string) => void;
  onWorkflowUnassign: (workflowId: string) => void;
  onClearChat: () => void;
  onResizeEnd?: (size: TileSize) => void;
};

type AgentTileNodeType = Node<AgentTileNodeData>;

export const AgentTileNode = ({ data, selected }: NodeProps<AgentTileNodeType>) => {
  const {
    tile,
    projectId,
    canSend,
    models,
    gatewayStatus,
    allTiles,
    onResize,
    onDelete,
    onNameChange,
    onDraftChange,
    onSend,
    onModelChange,
    onThinkingChange,
    onAvatarShuffle,
    onNameShuffle,
    onParentChange,
    onLockToggle,
    onTelegramTokenSave,
    onAvatarImageChange,
    onWorkflowAssign,
    onWorkflowUnassign,
    onClearChat,
    onResizeEnd,
  } = data;

  const isRemote = tile.isRemote === true;
  const statusGlow =
    tile.status === "running"
      ? "shadow-emerald-500/30 ring-1 ring-emerald-500/20"
      : tile.status === "error"
        ? "shadow-rose-500/30 ring-1 ring-rose-500/20"
        : tile.role === "overseer"
          ? "shadow-amber-500/30 ring-1 ring-amber-500/20"
          : "shadow-slate-500/10";

  return (
    <div
      className={`glass-panel-modern h-full w-full rounded-3xl transition-all duration-300 ease-out hover:-translate-y-1 hover:scale-[1.01] ${
        isRemote ? "border-2 border-dashed border-teal-400/50 " : ""
      }${selected ? "shadow-xl shadow-emerald-400/20 ring-2 ring-emerald-400" : `shadow-lg ${statusGlow}`}`}
    >
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-transparent !bg-transparent"
        style={{ visibility: "hidden" }}
      />
      <AgentTile
        tile={tile}
        projectId={projectId}
        isSelected={selected}
        canSend={canSend}
        models={models}
        gatewayStatus={gatewayStatus ?? null}
        allTiles={allTiles}
        onDelete={onDelete}
        onNameChange={onNameChange}
        onDraftChange={onDraftChange}
        onSend={onSend}
        onModelChange={onModelChange}
        onThinkingChange={onThinkingChange}
        onAvatarShuffle={onAvatarShuffle}
        onNameShuffle={onNameShuffle}
        onParentChange={onParentChange}
        onLockToggle={onLockToggle}
        onTelegramTokenSave={onTelegramTokenSave}
        onAvatarImageChange={onAvatarImageChange}
        onWorkflowAssign={onWorkflowAssign}
        onWorkflowUnassign={onWorkflowUnassign}
        onClearChat={onClearChat}
        onResize={onResize}
        onResizeEnd={onResizeEnd}
      />
    </div>
  );
};
