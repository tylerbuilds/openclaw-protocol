"use client";

import { Bell } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@/lib/convex/client";

type NotificationBellProps = {
  projectId: string;
  onClick: () => void;
  isOpen: boolean;
};

export function NotificationBell({
  projectId,
  onClick,
  isOpen,
}: NotificationBellProps) {
  const unreadNotifications = useQuery(api.notifications.getUnread, {
    projectId,
    targetAgentId: "user",
  });

  const unreadCount = unreadNotifications?.length ?? 0;
  const displayCount = unreadCount > 9 ? "9+" : unreadCount.toString();

  return (
    <button
      onClick={onClick}
      className={`
        relative p-2 rounded-lg transition-all duration-200
        ${
          isOpen
            ? "bg-white/10 text-violet-400"
            : "bg-white/5 text-slate-400 hover:bg-white/10 hover:text-slate-200"
        }
      `}
      aria-label="Notifications"
      aria-expanded={isOpen}
    >
      <Bell className="w-5 h-5" />
      {unreadCount > 0 && (
        <span
          className="
            absolute -top-1 -right-1
            min-w-[18px] h-[18px] px-1
            flex items-center justify-center
            text-[10px] font-semibold
            bg-red-500 text-white
            rounded-full
            shadow-lg shadow-red-500/50
          "
        >
          {displayCount}
        </span>
      )}
    </button>
  );
}
