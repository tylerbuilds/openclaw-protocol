import type { AgentTile } from "@/features/canvas/state/store";
import type { GatewayStatus } from "@/lib/gateway/GatewayClient";
import { Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/lib/convex/client";

const RemoteFreshnessDot = ({ agentId }: { agentId: string }) => {
  const agent = useQuery(api.agents.get, { agentId });
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);
  if (!agent) return <span className="inline-block h-2 w-2 rounded-full bg-slate-300" title="Remote: Unknown" />;
  const elapsed = Date.now() - agent.lastSeen;
  const fiveMin = 5 * 60 * 1000;
  const fifteenMin = 15 * 60 * 1000;
  const color = elapsed < fiveMin ? "bg-emerald-400" : elapsed < fifteenMin ? "bg-amber-400" : "bg-rose-400";
  const label = elapsed < fiveMin ? "Online" : elapsed < fifteenMin ? "Away" : "Offline";
  return <span className={`inline-block h-2 w-2 rounded-full ${color}`} title={`Remote: ${label}`} />;
};

type AgentStatusBadgeProps = {
  tile: AgentTile;
  gatewayStatus?: GatewayStatus | null;
};

export const AgentStatusBadge = ({ tile, gatewayStatus }: AgentStatusBadgeProps) => {
  const isLocked = tile.locked ?? false;
  const isOverseer = tile.role === "overseer";
  const isClawBuilder = tile.source === "clawbuilder";
  const statusColor =
    tile.status === "running"
      ? "bg-emerald-200 text-emerald-900"
      : tile.status === "error"
        ? "bg-rose-200 text-rose-900"
        : "bg-amber-200 text-amber-900";

  return (
    <div className="pointer-events-none absolute -bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1">
      {isLocked ? (
        <span className="rounded-full bg-amber-100 border border-amber-300 px-1.5 py-1">
          <Lock className="h-2.5 w-2.5 text-amber-700" />
        </span>
      ) : null}
      {isOverseer ? (
        <span className="rounded-full bg-amber-100 border border-amber-300 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
          Overseer
        </span>
      ) : null}
      <span
        className={`rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${statusColor}`}
      >
        {tile.status}
      </span>
      {isClawBuilder ? (
        <span className="rounded-full bg-violet-100 border border-violet-300 px-1.5 py-1 text-[10px] font-semibold text-violet-700" title="ClawBuilder agent">
          CB
        </span>
      ) : null}
      {tile.level ? (
        <span
          className={`rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${
            tile.level === "lead"
              ? "bg-amber-100 border border-amber-300 text-amber-800"
              : tile.level === "specialist"
                ? "bg-slate-100 border border-slate-300 text-slate-600"
                : "bg-orange-100 border border-orange-300 text-orange-700"
          }`}
          title={`Level: ${tile.level}`}
        >
          {tile.level}
        </span>
      ) : null}
      {tile.isRemote ? (
        <span className="rounded-full bg-teal-100 border border-teal-300 px-1.5 py-1 text-[10px] font-semibold text-teal-700" title="Remote agent (VPS)">
          Remote
        </span>
      ) : null}
      {tile.isRemote ? (
        <RemoteFreshnessDot agentId={tile.agentId} />
      ) : gatewayStatus != null ? (
        <span
          className={`inline-block h-2 w-2 rounded-full ${
            gatewayStatus === "connected"
              ? "bg-emerald-400"
              : gatewayStatus === "connecting"
                ? "bg-amber-400 animate-pulse"
                : "bg-rose-400"
          }`}
          title={`Gateway: ${gatewayStatus}`}
        />
      ) : null}
    </div>
  );
};
