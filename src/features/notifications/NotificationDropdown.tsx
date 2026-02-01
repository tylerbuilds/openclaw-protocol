"use client";

import { useEffect, useRef } from "react";
import {
  AtSign,
  UserPlus,
  MessageSquare,
  ArrowRightLeft,
  Info,
  type LucideIcon,
} from "lucide-react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/lib/convex/client";
import { relativeTime } from "@/lib/time/relativeTime";

type NotificationDropdownProps = {
  projectId: string;
  onClose: () => void;
};

const notificationIcons: Record<string, LucideIcon> = {
  mention: AtSign,
  assign: UserPlus,
  comment: MessageSquare,
  status_change: ArrowRightLeft,
  system: Info,
};

export function NotificationDropdown({
  projectId,
  onClose,
}: NotificationDropdownProps) {
  const dropdownRef = useRef<HTMLDivElement>(null);

  const notifications = useQuery(api.notifications.listAll, {
    projectId,
    targetAgentId: "user",
    limit: 20,
  });

  const markRead = useMutation(api.notifications.markRead);
  const markAllRead = useMutation(api.notifications.markAllRead);

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        onClose();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [onClose]);

  const handleMarkAllRead = async () => {
    await markAllRead({ projectId, targetAgentId: "user" });
  };

  const handleNotificationClick = async (id: string) => {
    await markRead({ id: id as never });
  };

  return (
    <div
      ref={dropdownRef}
      className="absolute right-0 top-full mt-2 w-[360px] max-h-[480px] overflow-y-auto bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-lg shadow-2xl z-50"
    >
      {/* Header */}
      <div className="sticky top-0 bg-slate-900/95 backdrop-blur-xl border-b border-white/10 px-4 py-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-200">Notifications</h3>
        {notifications && notifications.length > 0 && (
          <button
            onClick={handleMarkAllRead}
            className="text-xs text-violet-400 hover:text-violet-300 transition-colors"
          >
            Mark all read
          </button>
        )}
      </div>

      {/* Notifications list */}
      <div className="divide-y divide-white/5">
        {!notifications || notifications.length === 0 ? (
          <div className="px-4 py-8 text-center text-slate-500 text-sm">
            No notifications
          </div>
        ) : (
          notifications.map((notification) => {
            const Icon =
              notificationIcons[notification.type] || notificationIcons.system;
            const isUnread = !notification.read;

            return (
              <button
                key={notification._id}
                onClick={() => handleNotificationClick(notification._id)}
                className={`
                  w-full px-4 py-3 text-left transition-all duration-200
                  hover:bg-white/5
                  ${isUnread ? "bg-white/[0.02]" : ""}
                  ${isUnread ? "border-l-2 border-violet-500" : "border-l-2 border-transparent"}
                `}
              >
                <div className="flex gap-3">
                  <div
                    className={`
                    flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center
                    ${isUnread ? "bg-violet-500/20 text-violet-400" : "bg-white/5 text-slate-500"}
                  `}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p
                      className={`
                      text-sm leading-snug mb-1
                      ${isUnread ? "text-slate-200 font-medium" : "text-slate-400"}
                    `}
                    >
                      {notification.message}
                    </p>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      {notification.sourceAgentId && (
                        <>
                          <span className="truncate">
                            {notification.sourceAgentId}
                          </span>
                          <span>•</span>
                        </>
                      )}
                      <span>{relativeTime(notification._creationTime)}</span>
                    </div>
                  </div>
                  {isUnread && (
                    <div className="flex-shrink-0 w-2 h-2 rounded-full bg-violet-500 mt-1" />
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
