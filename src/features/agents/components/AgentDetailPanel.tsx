import { useState } from "react";
import type { AgentTile } from "@/features/canvas/state/store";
import type { GatewayModelChoice } from "@/lib/gateway/models";
import type { GatewayStatus } from "@/lib/gateway/GatewayClient";
import { X } from "lucide-react";
import { AgentHeader } from "./AgentHeader";
import { AgentChatTranscript } from "./AgentChatTranscript";
import { AgentMessageInput } from "./AgentMessageInput";
import { AgentSettingsModal } from "./AgentSettingsModal";

type AgentDetailPanelProps = {
  tile: AgentTile;
  projectId: string | null;
  canSend: boolean;
  models: GatewayModelChoice[];
  gatewayStatus?: GatewayStatus | null;
  allTiles: Array<{ id: string; name: string }>;
  onClose: () => void;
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
};

export const AgentDetailPanel = ({
  tile,
  projectId,
  canSend,
  models,
  gatewayStatus,
  allTiles,
  onClose,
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
}: AgentDetailPanelProps) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const isOverseer = tile.role === "overseer";

  return (
    <div className={`flex h-full w-[480px] flex-col border-l border-slate-200 bg-white/90 backdrop-blur ${isOverseer ? "ring-2 ring-inset ring-amber-400/40" : ""}`}>
      {/* Panel header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Agent Detail
        </div>
        <button
          className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50"
          type="button"
          aria-label="Close detail panel"
          onClick={onClose}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Agent header / avatar */}
      <div className="flex flex-col items-center gap-3 px-4 py-4">
        <AgentHeader
          tile={tile}
          projectId={projectId}
          isSelected={true}
          gatewayStatus={gatewayStatus}
          onNameChange={onNameChange}
          onNameShuffle={onNameShuffle}
          onAvatarShuffle={onAvatarShuffle}
          onAvatarImageChange={onAvatarImageChange}
          avatarSize={80}
          canvasMode={false}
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
      </div>

      {/* Chat transcript (scrollable) */}
      <div className="min-h-0 flex-1 overflow-hidden px-4 pb-2">
        <AgentChatTranscript
          tileId={tile.id}
          outputLines={tile.outputLines}
          streamText={tile.streamText}
          thinkingTrace={tile.thinkingTrace}
          status={tile.status}
          isOverseer={isOverseer}
        />
      </div>

      {/* Message input */}
      <div className="border-t border-slate-200 px-4 py-3">
        <AgentMessageInput
          draft={tile.draft}
          canSend={canSend}
          isRunning={tile.status === "running"}
          hasOutput={tile.outputLines.length > 0}
          onDraftChange={onDraftChange}
          onSend={onSend}
          onSettingsOpen={() => setSettingsOpen(true)}
          onClearChat={onClearChat}
          canvasMode={false}
        />
      </div>

      {/* Settings modal */}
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
    </div>
  );
};
