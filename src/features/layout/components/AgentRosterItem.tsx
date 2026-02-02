import type { AgentTile } from "@/features/canvas/state/store";
import { AgentAvatar } from "@/features/canvas/components/AgentAvatar";

type AgentRosterItemProps = {
  tile: AgentTile;
  isSelected: boolean;
  onClick: () => void;
};

export const AgentRosterItem = ({ tile, isSelected, onClick }: AgentRosterItemProps) => {
  const avatarSeed = tile.avatarSeed ?? tile.agentId;
  const statusDot =
    tile.status === "running"
      ? "bg-emerald-400"
      : tile.status === "error"
        ? "bg-rose-400"
        : "bg-slate-300";

  const lastMessage =
    tile.outputLines.length > 0
      ? tile.outputLines[tile.outputLines.length - 1].slice(0, 60)
      : tile.streamText
        ? tile.streamText.slice(0, 60)
        : null;

  return (
    <button
      type="button"
      className={`mc-agent-roster-item flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition ${
        isSelected
          ? "bg-slate-100 shadow-sm"
          : "hover:bg-slate-50"
      }`}
      data-selected={isSelected}
      onClick={onClick}
    >
      <div className="relative flex-shrink-0">
        <AgentAvatar
          seed={avatarSeed}
          name={tile.name}
          imageUrl={tile.avatarImageUrl}
          size={32}
        />
        <span
          className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${statusDot}`}
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-xs font-semibold text-slate-700">
            {tile.name}
          </span>
          {tile.locked ? (
            <span className="text-[9px] text-amber-500">&#128274;</span>
          ) : null}
        </div>
        {lastMessage ? (
          <div className="truncate text-[10px] text-slate-400">
            {lastMessage}
          </div>
        ) : null}
      </div>
    </button>
  );
};
