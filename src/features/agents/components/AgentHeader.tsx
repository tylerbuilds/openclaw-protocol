import type React from "react";
import { useRef, useState } from "react";
import type { AgentTile } from "@/features/canvas/state/store";
import type { GatewayStatus } from "@/lib/gateway/GatewayClient";
import { normalizeAgentName } from "@/lib/names/agentNames";
import { Camera, Shuffle } from "lucide-react";
import {
  deleteProjectTileAvatar,
  uploadProjectTileAvatar,
} from "@/lib/projects/client";
import { AgentAvatar } from "@/features/canvas/components/AgentAvatar";
import { AgentStatusBadge } from "./AgentStatusBadge";

type AgentHeaderProps = {
  tile: AgentTile;
  projectId: string | null;
  isSelected: boolean;
  gatewayStatus?: GatewayStatus | null;
  onNameChange: (name: string) => Promise<boolean>;
  onNameShuffle: () => void;
  onAvatarShuffle: () => void;
  onAvatarImageChange: (url: string | null) => void;
  /** Size of avatar in pixels (default 120 for canvas, 64 for detail panel) */
  avatarSize?: number;
  /** Whether to use nodrag class (for canvas tiles) */
  canvasMode?: boolean;
};

export const AgentHeader = ({
  tile,
  projectId,
  isSelected,
  gatewayStatus,
  onNameChange,
  onNameShuffle,
  onAvatarShuffle,
  onAvatarImageChange,
  avatarSize = 120,
  canvasMode = false,
}: AgentHeaderProps) => {
  const [nameDraft, setNameDraft] = useState(tile.name);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const isLocked = tile.locked ?? false;
  const isOverseer = tile.role === "overseer";
  const avatarSeed = tile.avatarSeed ?? tile.agentId;
  const nodrag = canvasMode ? "nodrag" : "";

  // Keep name draft in sync
  const nameDraftRef = useRef(tile.name);
  if (nameDraftRef.current !== tile.name && nameDraft === nameDraftRef.current) {
    setNameDraft(tile.name);
  }
  nameDraftRef.current = tile.name;

  const commitName = async () => {
    const next = normalizeAgentName(nameDraft);
    if (!next) {
      setNameDraft(tile.name);
      return;
    }
    if (next === tile.name) return;
    const ok = await onNameChange(next);
    if (!ok) {
      setNameDraft(tile.name);
      return;
    }
    setNameDraft(next);
  };

  return (
    <div className="flex items-start justify-between gap-2">
      <div className="flex flex-1 flex-col items-center gap-2">
        <div
          className={`flex items-center gap-2 rounded-full border bg-white/90 px-3 py-1 shadow-sm ${
            isSelected ? "agent-name-selected" : "border-slate-200"
          }`}
        >
          <input
            className="w-full bg-transparent text-center text-xs font-semibold uppercase tracking-wide text-slate-700 outline-none"
            value={nameDraft}
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={() => {
              void commitName();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              }
              if (event.key === "Escape") {
                setNameDraft(tile.name);
                event.currentTarget.blur();
              }
            }}
          />
          {!isLocked ? (
            <button
              className={`${nodrag} flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-white`}
              type="button"
              aria-label="Shuffle name"
              data-testid="agent-name-shuffle"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onNameShuffle();
              }}
            >
              <Shuffle className="h-3 w-3" />
            </button>
          ) : null}
        </div>
        <div className="relative">
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file || !projectId || isLocked) return;
              setAvatarUploading(true);
              try {
                const result = await uploadProjectTileAvatar(projectId, tile.id, file);
                onAvatarImageChange(result.avatarImageUrl);
              } catch {
                // silently ignore upload errors
              } finally {
                setAvatarUploading(false);
                event.target.value = "";
              }
            }}
          />
          <div
            data-drag-handle
            className="group/avatar relative cursor-pointer"
            onClick={(event) => {
              if (isLocked) return;
              event.preventDefault();
              event.stopPropagation();
              avatarInputRef.current?.click();
            }}
          >
            <AgentAvatar
              seed={avatarSeed}
              name={tile.name}
              imageUrl={tile.avatarImageUrl}
              size={avatarSize}
              isSelected={isSelected}
            />
            {!isLocked ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-black/0 transition group-hover/avatar:bg-black/30">
                <Camera className="h-6 w-6 text-white opacity-0 transition group-hover/avatar:opacity-100" />
              </div>
            ) : null}
            {avatarUploading ? (
              <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40">
                <span className="text-[10px] font-semibold text-white">Uploading...</span>
              </div>
            ) : null}
          </div>
          <AgentStatusBadge tile={tile} gatewayStatus={gatewayStatus} />
          {!isLocked ? (
            <div className="absolute -bottom-2 -right-2 flex gap-1">
              {tile.avatarImageUrl ? (
                <button
                  className={`${nodrag} flex h-7 w-7 items-center justify-center rounded-full border border-rose-200 bg-white text-rose-500 shadow-md hover:bg-rose-50`}
                  type="button"
                  aria-label="Remove custom avatar"
                  title="Remove custom avatar"
                  onClick={async (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (!projectId) return;
                    try {
                      await deleteProjectTileAvatar(projectId, tile.id);
                      onAvatarImageChange(null);
                    } catch {
                      // silently ignore
                    }
                  }}
                >
                  <span className="text-xs font-bold">&times;</span>
                </button>
              ) : null}
              <button
                className={`${nodrag} flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-md hover:bg-white`}
                type="button"
                aria-label="Shuffle avatar"
                data-testid="agent-avatar-shuffle"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onAvatarShuffle();
                }}
              >
                <Shuffle className="h-4 w-4" />
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
