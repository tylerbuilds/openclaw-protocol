"use client";

import multiavatar from "@multiavatar/multiavatar";
import DOMPurify from "isomorphic-dompurify";
import { relativeTime } from "@/lib/time/relativeTime";

type ActivityItemProps = {
  agentName?: string;
  avatarSeed?: string;
  entityType: string;
  action: string;
  details?: string;
  timestamp: number;
};

const entityTypeColors: Record<string, string> = {
  task: "bg-violet-500/20 text-violet-300 border-violet-500/30",
  message: "bg-blue-500/20 text-blue-300 border-blue-500/30",
  document: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
  agent: "bg-amber-500/20 text-amber-300 border-amber-500/30",
  system: "bg-slate-500/20 text-slate-300 border-slate-500/30",
};

function sanitizeSeed(seed: string): string {
  return seed.replace(/[^a-zA-Z0-9 _-]/g, "");
}

export function ActivityItem({
  agentName = "System",
  avatarSeed = "system",
  entityType,
  action,
  details,
  timestamp,
}: ActivityItemProps) {
  const safeSeed = sanitizeSeed(avatarSeed);
  const avatarSvg = DOMPurify.sanitize(multiavatar(safeSeed), {
    USE_PROFILES: { svg: true },
  });
  const badgeColor =
    entityTypeColors[entityType.toLowerCase()] || entityTypeColors.system;

  return (
    <div className="flex items-start gap-3 px-4 py-3 border-b border-white/5 hover:bg-white/5 transition-colors">
      {/* Avatar */}
      <div
        className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0 ring-1 ring-white/10"
        dangerouslySetInnerHTML={{ __html: avatarSvg }}
      />

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 flex-wrap">
          <span className="text-violet-400 font-medium text-sm">
            {agentName}
          </span>
          <span className="text-slate-400 text-sm">{action}</span>
          <span
            className={`px-1.5 py-0.5 rounded text-xs font-medium border ${badgeColor}`}
          >
            {entityType}
          </span>
        </div>
        {details && (
          <p className="text-slate-500 text-xs mt-1 truncate">{details}</p>
        )}
      </div>

      {/* Timestamp */}
      <time className="text-slate-500 text-xs flex-shrink-0">
        {relativeTime(timestamp)}
      </time>
    </div>
  );
}
