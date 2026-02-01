import type { AgentTile } from "@/features/canvas/state/store";
import type { GatewayStatus } from "@/lib/gateway/GatewayClient";
import { AgentAvatar } from "@/features/canvas/components/AgentAvatar";

type GridViewProps = {
  tiles: AgentTile[];
  selectedTileId: string | null;
  onSelectTile: (id: string) => void;
  getStatusForTile?: (tile: { clawMeta?: { gatewayPort: number; gatewayToken?: string | null } | null }) => GatewayStatus | null;
};

const AgentGridCard = ({
  tile,
  isSelected,
  onClick,
}: {
  tile: AgentTile;
  isSelected: boolean;
  onClick: () => void;
}) => {
  const avatarSeed = tile.avatarSeed ?? tile.agentId;
  const statusColor =
    tile.status === "running"
      ? "bg-emerald-200 text-emerald-900"
      : tile.status === "error"
        ? "bg-rose-200 text-rose-900"
        : "bg-amber-200 text-amber-900";

  const lastMessage =
    tile.outputLines.length > 0
      ? tile.outputLines[tile.outputLines.length - 1].slice(0, 100)
      : tile.streamText
        ? tile.streamText.slice(0, 100)
        : null;

  const isOverseer = tile.role === "overseer";

  return (
    <button
      type="button"
      className={`mc-agent-grid-card flex flex-col items-center gap-3 rounded-3xl border bg-white/80 p-5 text-left shadow-sm backdrop-blur transition hover:shadow-md ${
        isSelected ? "border-slate-400 ring-2 ring-slate-200" : "border-slate-200"
      } ${isOverseer ? "ring-2 ring-amber-400/40" : ""}`}
      onClick={onClick}
    >
      <AgentAvatar
        seed={avatarSeed}
        name={tile.name}
        imageUrl={tile.avatarImageUrl}
        size={64}
        isSelected={isSelected}
      />
      <div className="flex w-full flex-col items-center gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          {tile.name}
        </span>
        <div className="flex items-center gap-1.5">
          <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${statusColor}`}>
            {tile.status}
          </span>
          {tile.locked ? (
            <span className="text-[9px] text-amber-500">&#128274;</span>
          ) : null}
          {tile.level ? (
            <span className="text-[9px] font-semibold uppercase text-slate-400">
              {tile.level}
            </span>
          ) : null}
        </div>
      </div>
      {lastMessage ? (
        <div className="w-full truncate rounded-xl bg-slate-50 px-3 py-2 text-[10px] text-slate-500">
          {lastMessage}
        </div>
      ) : null}
      {tile.instanceStats ? (
        <div className="text-[10px] text-slate-400">
          Tasks: {tile.instanceStats.tasksCompleted}/{tile.instanceStats.tasksCompleted + tile.instanceStats.tasksInProgress}
        </div>
      ) : null}
    </button>
  );
};

export const GridView = ({
  tiles,
  selectedTileId,
  onSelectTile,
}: GridViewProps) => {
  if (tiles.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-sm text-slate-400">No agents in this workspace.</div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto p-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tiles.map((tile) => (
          <AgentGridCard
            key={tile.id}
            tile={tile}
            isSelected={tile.id === selectedTileId}
            onClick={() => onSelectTile(tile.id)}
          />
        ))}
      </div>
    </div>
  );
};
