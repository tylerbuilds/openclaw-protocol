import { useState } from "react";
import type { AgentTile } from "@/features/canvas/state/store";
import type { Pod } from "@/lib/projects/types";
import { AgentRosterItem } from "./AgentRosterItem";

type SidebarTab = "agents" | "activity" | "docs" | "chat" | "notifications";

type LeftSidebarProps = {
  tiles: AgentTile[];
  pods: Pod[];
  selectedTileId: string | null;
  projectId: string | null;
  onSelectTile: (id: string) => void;
  /** Render prop for Activity tab content */
  renderActivity?: () => React.ReactNode;
  /** Render prop for Documents tab content */
  renderDocuments?: () => React.ReactNode;
  /** Render prop for Chat tab content */
  renderChat?: () => React.ReactNode;
  /** Render prop for Notifications tab content */
  renderNotifications?: () => React.ReactNode;
};

const tabs: { id: SidebarTab; label: string; icon: string }[] = [
  { id: "agents", label: "Agents", icon: "👤" },
  { id: "activity", label: "Activity", icon: "⚡" },
  { id: "docs", label: "Docs", icon: "📄" },
  { id: "chat", label: "Chat", icon: "💬" },
  { id: "notifications", label: "Notifs", icon: "🔔" },
];

export const LeftSidebar = ({
  tiles,
  pods,
  selectedTileId,
  projectId,
  onSelectTile,
  renderActivity,
  renderDocuments,
  renderChat,
  renderNotifications,
}: LeftSidebarProps) => {
  const [activeTab, setActiveTab] = useState<SidebarTab>("agents");

  // Group tiles by pod
  const podMap = new Map<string, Pod>();
  for (const pod of pods) {
    podMap.set(pod.id, pod);
  }
  const tileIdToPod = new Map<string, string>();
  for (const pod of pods) {
    for (const tid of pod.tileIds) {
      tileIdToPod.set(tid, pod.id);
    }
  }
  const ungroupedTiles = tiles.filter((t) => !tileIdToPod.has(t.id));
  const podGroups = pods
    .map((pod) => ({
      pod,
      tiles: tiles.filter((t) => pod.tileIds.includes(t.id)),
    }))
    .filter((g) => g.tiles.length > 0);

  // Task summary
  const runningCount = tiles.filter((t) => t.status === "running").length;
  const errorCount = tiles.filter((t) => t.status === "error").length;

  return (
    <div className="mc-sidebar flex h-full w-[260px] flex-shrink-0 flex-col border-r border-slate-200 bg-white/60 backdrop-blur">
      {/* Tab bar */}
      <div className="flex border-b border-slate-200">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`flex-1 px-1 py-2.5 text-center text-[10px] font-semibold uppercase tracking-wide transition ${
              activeTab === tab.id
                ? "border-b-2 border-slate-900 text-slate-900"
                : "text-slate-400 hover:text-slate-600"
            }`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span className="mr-1" aria-hidden="true">{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-auto">
        {activeTab === "agents" ? (
          <div className="flex flex-col gap-1 p-2">
            {/* Task summary bar */}
            {projectId ? (
              <div className="mb-2 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                <span className="text-[10px] font-semibold text-slate-500">
                  {tiles.length} agent{tiles.length !== 1 ? "s" : ""}
                </span>
                {runningCount > 0 ? (
                  <span className="text-[10px] font-semibold text-emerald-600">
                    {runningCount} running
                  </span>
                ) : null}
                {errorCount > 0 ? (
                  <span className="text-[10px] font-semibold text-rose-600">
                    {errorCount} error
                  </span>
                ) : null}
              </div>
            ) : null}

            {/* Pod groups */}
            {podGroups.map(({ pod, tiles: podTiles }) => (
              <div key={pod.id} className="mb-2">
                <div className="flex items-center gap-2 px-2 py-1">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: pod.color }}
                  />
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {pod.name}
                  </span>
                  {(pod.tasks?.length ?? 0) > 0 ? (
                    <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[8px] font-semibold text-indigo-600">
                      {pod.tasks!.length}
                    </span>
                  ) : null}
                </div>
                {podTiles.map((tile) => (
                  <AgentRosterItem
                    key={tile.id}
                    tile={tile}
                    isSelected={tile.id === selectedTileId}
                    onClick={() => onSelectTile(tile.id)}
                  />
                ))}
              </div>
            ))}

            {/* Ungrouped agents */}
            {ungroupedTiles.length > 0 && podGroups.length > 0 ? (
              <div className="px-2 py-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Ungrouped
                </span>
              </div>
            ) : null}
            {ungroupedTiles.map((tile) => (
              <AgentRosterItem
                key={tile.id}
                tile={tile}
                isSelected={tile.id === selectedTileId}
                onClick={() => onSelectTile(tile.id)}
              />
            ))}

            {tiles.length === 0 && projectId ? (
              <div className="px-3 py-6 text-center text-xs text-slate-400">
                No agents yet. Create one from the header.
              </div>
            ) : null}
            {!projectId ? (
              <div className="px-3 py-6 text-center text-xs text-slate-400">
                Select a workspace to see agents.
              </div>
            ) : null}
          </div>
        ) : null}

        {activeTab === "activity" ? (
          <div className="p-2">
            {renderActivity ? renderActivity() : (
              <div className="px-3 py-6 text-center text-xs text-slate-400">
                No activity feed available.
              </div>
            )}
          </div>
        ) : null}

        {activeTab === "docs" ? (
          <div className="p-2">
            {renderDocuments ? renderDocuments() : (
              <div className="px-3 py-6 text-center text-xs text-slate-400">
                No documents available.
              </div>
            )}
          </div>
        ) : null}

        {activeTab === "chat" ? (
          <div className="flex h-full flex-col">
            {renderChat ? renderChat() : (
              <div className="px-3 py-6 text-center text-xs text-slate-400">
                No chat available.
              </div>
            )}
          </div>
        ) : null}

        {activeTab === "notifications" ? (
          <div className="p-2">
            {renderNotifications ? renderNotifications() : (
              <div className="px-3 py-6 text-center text-xs text-slate-400">
                No notifications.
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
