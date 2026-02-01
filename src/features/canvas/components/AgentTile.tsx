import { useState } from "react";
import type { AgentTile as AgentTileType, TileSize } from "@/features/canvas/state/store";
import type { GatewayModelChoice } from "@/lib/gateway/models";
import type { GatewayStatus } from "@/lib/gateway/GatewayClient";
import { AgentHeader } from "@/features/agents/components/AgentHeader";
import { AgentChatTranscript } from "@/features/agents/components/AgentChatTranscript";
import { AgentMessageInput } from "@/features/agents/components/AgentMessageInput";
import { AgentSettingsModal } from "@/features/agents/components/AgentSettingsModal";
import { useAgentResize } from "@/features/agents/hooks/useAgentResize";

type AgentTileProps = {
  tile: AgentTileType;
  projectId: string | null;
  isSelected: boolean;
  canSend: boolean;
  models: GatewayModelChoice[];
  gatewayStatus?: GatewayStatus | null;
  allTiles: Array<{ id: string; name: string }>;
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
  onResize?: (size: TileSize) => void;
  onResizeEnd?: (size: TileSize) => void;
};

export const AgentTile = ({
  tile,
  projectId,
  isSelected,
  canSend,
  models,
  gatewayStatus,
  allTiles,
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
  onResize,
  onResizeEnd,
}: AgentTileProps) => {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const isOverseer = tile.role === "overseer";
  const showTranscript =
    tile.outputLines.length > 0 ||
    Boolean(tile.streamText) ||
    (tile.status === "running" && Boolean(tile.thinkingTrace));

  const { outputRef, startHeightResize, startWidthResize } = useAgentResize({
    size: tile.size,
    outputLines: tile.outputLines,
    streamText: tile.streamText,
    thinkingTrace: tile.thinkingTrace,
    onResize,
    onResizeEnd,
  });

  const resizeHandleClass = showTranscript
    ? isSelected
      ? "pointer-events-auto opacity-100"
      : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100"
    : "pointer-events-none opacity-0";

  return (
    <div data-tile className={`group relative flex h-full w-full flex-col gap-3 ${isOverseer ? "ring-2 ring-amber-400/60 rounded-3xl" : ""}`}>
      <AgentSettingsModal
        tile={tile}
        projectId={projectId}
        models={models}
        allTiles={allTiles}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onDelete={onDelete}
        onNameChange={onNameChange}
        onNameShuffle={onNameShuffle}
        onModelChange={onModelChange}
        onThinkingChange={onThinkingChange}
        onParentChange={onParentChange}
        onLockToggle={onLockToggle}
        onTelegramTokenSave={onTelegramTokenSave}
        onWorkflowAssign={onWorkflowAssign}
        onWorkflowUnassign={onWorkflowUnassign}
      />

      <div className="flex flex-col gap-3 px-4 pt-4 pb-4">
        <AgentHeader
          tile={tile}
          projectId={projectId}
          isSelected={isSelected}
          gatewayStatus={gatewayStatus}
          onNameChange={onNameChange}
          onNameShuffle={onNameShuffle}
          onAvatarShuffle={onAvatarShuffle}
          onAvatarImageChange={onAvatarImageChange}
          avatarSize={120}
          canvasMode={true}
        />

        {tile.instanceStats ? (
          <div className="flex items-center justify-center gap-3 rounded-full border border-slate-200 bg-slate-50/80 px-3 py-1">
            <span className="text-[10px] font-semibold text-slate-600">
              Tasks: {tile.instanceStats.tasksCompleted}/{tile.instanceStats.tasksCompleted + tile.instanceStats.tasksInProgress}
            </span>
            <span className="text-[10px] text-slate-300">|</span>
            <span className="text-[10px] font-semibold text-slate-600">
              Learned: {tile.instanceStats.learnings.length}
            </span>
          </div>
        ) : null}

        <AgentMessageInput
          draft={tile.draft}
          canSend={canSend}
          isRunning={tile.status === "running"}
          hasOutput={tile.outputLines.length > 0}
          onDraftChange={onDraftChange}
          onSend={onSend}
          onSettingsOpen={() => setSettingsOpen(true)}
          onClearChat={onClearChat}
          canvasMode={true}
        />
      </div>

      <AgentChatTranscript
        tileId={tile.id}
        outputLines={tile.outputLines}
        streamText={tile.streamText}
        thinkingTrace={tile.thinkingTrace}
        status={tile.status}
        isOverseer={isOverseer}
        outputRef={outputRef}
      />

      {/* Resize handles (canvas-specific) */}
      <button
        type="button"
        aria-label="Resize tile"
        className={`nodrag absolute -bottom-2 left-6 right-6 flex h-4 cursor-row-resize touch-none items-center justify-center transition-opacity ${resizeHandleClass}`}
        onPointerDown={startHeightResize}
      >
        <span className="h-1.5 w-16 rounded-full bg-slate-300/90 shadow-sm" />
      </button>
      <button
        type="button"
        aria-label="Resize tile width"
        className={`nodrag absolute -right-2 top-6 bottom-6 flex w-4 cursor-col-resize touch-none items-center justify-center transition-opacity ${resizeHandleClass}`}
        onPointerDown={startWidthResize}
      >
        <span className="h-16 w-1.5 rounded-full bg-slate-300/90 shadow-sm" />
      </button>
    </div>
  );
};
