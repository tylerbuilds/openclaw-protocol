"use client";

import { useQuery } from "convex/react";
import { api } from "@/lib/convex/client";
import { ActivityItem } from "./ActivityItem";
import { X, Activity } from "lucide-react";
import { useEffect, useRef } from "react";

type ActivityFeedProps = {
  projectId: string;
  onClose: () => void;
};

export function ActivityFeed({ projectId, onClose }: ActivityFeedProps) {
  const activities = useQuery(api.activities.listRecent, {
    projectId,
    limit: 50,
  });

  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to top on new activity
  useEffect(() => {
    if (scrollRef.current && activities && activities.length > 0) {
      scrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [activities?.length]);

  return (
    <div className="fixed right-0 top-0 h-full w-[380px] bg-slate-900/80 backdrop-blur-xl border-l border-white/10 z-50 animate-in slide-in-from-right duration-300">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-white/10 bg-white/5">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-violet-400" />
          <h2 className="text-lg font-semibold text-white">Activity Feed</h2>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-white/10 transition-colors text-slate-400 hover:text-white"
          aria-label="Close activity feed"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Activity List */}
      <div ref={scrollRef} className="overflow-y-auto h-[calc(100%-73px)]">
        {!activities ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-slate-500 text-sm">Loading activities...</div>
          </div>
        ) : activities.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <Activity className="w-12 h-12 text-slate-600" />
            <div className="text-slate-500 text-sm">No activity yet</div>
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {activities.map((activity) => (
              <ActivityItem
                key={activity._id}
                agentName={activity.agentName}
                avatarSeed={activity.agentName ?? activity.agentId ?? "system"}
                entityType={activity.entityType}
                action={activity.action}
                details={activity.details}
                timestamp={activity.timestamp}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
