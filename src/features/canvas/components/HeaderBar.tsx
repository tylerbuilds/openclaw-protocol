import type { GatewayStatus } from "@/lib/gateway/GatewayClient";
import { ViewModeToggle } from "@/features/layout/components/ViewModeToggle";
import type { ViewMode } from "@/features/layout/state/viewMode";

type HeaderBarProps = {
  projects: Array<{ id: string; name: string; tileCount?: number }>;
  activeProjectId: string | null;
  status: GatewayStatus;
  reconnecting?: boolean;
  gatewayUrl?: string;
  scrumConnected?: boolean;
  hasTaskBoard?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  onProjectChange: (projectId: string) => void;
  onCreateProject: () => void;
  onOpenProject: () => void;
  onDeleteProject: () => void;
  onNewAgent: () => void;
  onImportAgent: () => void;
  onCreateDiscordChannel: () => void;
  canCreateDiscordChannel: boolean;
  onCreateTaskBoard?: () => void;
  onCreateSubProject?: () => void;
  onCreatePod?: () => void;
  onReconnect?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  // Legacy panel toggles (kept for backward compat, hidden when viewMode is set)
  showActivityFeed?: boolean;
  showDocuments?: boolean;
  showChat?: boolean;
  onToggleActivityFeed?: () => void;
  onToggleDocuments?: () => void;
  onToggleChat?: () => void;
  notificationCount?: number;
  onToggleNotifications?: () => void;
  showNotifications?: boolean;
};

const statusDotStyles: Record<GatewayStatus, string> = {
  disconnected: "bg-slate-400",
  connecting: "bg-amber-400",
  connected: "bg-emerald-400",
};

const statusLabel: Record<GatewayStatus, string> = {
  disconnected: "Disconnected",
  connecting: "Connecting",
  connected: "Connected",
};

const reconnectingDotStyle = "bg-amber-400 animate-pulse";

export const HeaderBar = ({
  projects,
  activeProjectId,
  status,
  reconnecting,
  gatewayUrl,
  scrumConnected,
  hasTaskBoard,
  canUndo,
  canRedo,
  viewMode,
  onViewModeChange,
  onProjectChange,
  onCreateProject,
  onOpenProject,
  onDeleteProject,
  onNewAgent,
  onImportAgent,
  onCreateDiscordChannel,
  canCreateDiscordChannel,
  onCreateTaskBoard,
  onCreateSubProject,
  onCreatePod,
  onReconnect,
  onUndo,
  onRedo,
  showActivityFeed,
  showDocuments,
  showChat,
  onToggleActivityFeed,
  onToggleDocuments,
  onToggleChat,
  notificationCount,
  onToggleNotifications,
  showNotifications,
}: HeaderBarProps) => {
  const hasProjects = projects.length > 0;
  const hasMissionControl = viewMode !== undefined && onViewModeChange !== undefined;

  return (
    <div className="glass-panel-modern w-full border-b border-white/20 bg-white/80 px-6 py-3 shadow-sm backdrop-blur-xl">
      <div className="mx-auto grid max-w-[1920px] grid-cols-[auto_1fr_auto] items-center gap-6">
        <div className="flex items-center gap-3">
          <button
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white/80 text-lg font-bold text-slate-600 shadow-sm transition hover:border-slate-400 hover:bg-white"
            type="button"
            onClick={onCreateProject}
            title="New Workspace"
            aria-label="New Workspace"
          >
            +
          </button>
          {hasProjects ? (
            <div className="relative">
              <select
                className="h-11 min-w-[200px] max-w-[min(360px,70vw)] appearance-none rounded-full border border-slate-300 bg-white/80 px-4 pr-10 text-sm font-semibold text-slate-800 shadow-sm outline-none transition focus:border-slate-400"
                onChange={(event) => onProjectChange(event.target.value)}
                value={activeProjectId ?? ""}
                aria-label="Workspace"
              >
                {!activeProjectId ? (
                  <option value="" disabled>
                    Select workspace
                  </option>
                ) : null}
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}{project.tileCount != null ? ` (${project.tileCount})` : ""}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
                v
              </span>
            </div>
          ) : (
            <span className="text-sm font-semibold text-slate-500">No workspaces</span>
          )}
        </div>

        <div className="flex items-center justify-center gap-2">
          {/* View mode toggle (Mission Control mode) */}
          {hasMissionControl ? (
            <ViewModeToggle value={viewMode} onChange={onViewModeChange} />
          ) : null}

          {onUndo ? (
            <button
              className="rounded-full border border-slate-200 bg-white/70 px-2.5 py-1 text-[10px] font-semibold uppercase text-slate-600 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo"
              aria-label="Undo"
            >
              Undo
            </button>
          ) : null}
          {onRedo ? (
            <button
              className="rounded-full border border-slate-200 bg-white/70 px-2.5 py-1 text-[10px] font-semibold uppercase text-slate-600 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo"
              aria-label="Redo"
            >
              Redo
            </button>
          ) : null}
          <div
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/70 px-3 py-1 text-xs font-semibold uppercase text-slate-600"
            title={gatewayUrl ? `Gateway: ${gatewayUrl}` : undefined}
          >
            <span
              className={`h-2 w-2 rounded-full ${reconnecting ? reconnectingDotStyle : statusDotStyles[status]}`}
              aria-hidden="true"
            />
            {reconnecting ? "Reconnecting" : statusLabel[status]}
          </div>
          {status === "disconnected" && !reconnecting && onReconnect ? (
            <button
              className="rounded-full border border-slate-300 bg-white/70 px-2.5 py-1 text-[10px] font-semibold uppercase text-slate-600 transition hover:bg-white"
              type="button"
              onClick={onReconnect}
            >
              Reconnect
            </button>
          ) : null}
          {scrumConnected !== undefined && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/70 px-2.5 py-1 text-[10px] font-semibold uppercase text-slate-500">
              <span
                className={`h-1.5 w-1.5 rounded-full ${scrumConnected ? "bg-violet-400" : "bg-slate-300"}`}
                aria-hidden="true"
              />
              SCRUM
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3">
          {/* Legacy panel toggle buttons (only shown when not in mission control mode) */}
          {!hasMissionControl && onToggleActivityFeed ? (
            <button
              className={`rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase transition ${
                showActivityFeed
                  ? "border-violet-300 bg-violet-100 text-violet-700"
                  : "border-slate-200 bg-white/70 text-slate-500 hover:bg-white"
              }`}
              type="button"
              onClick={onToggleActivityFeed}
              title="Activity Feed"
            >
              Activity
            </button>
          ) : null}
          {!hasMissionControl && onToggleDocuments ? (
            <button
              className={`rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase transition ${
                showDocuments
                  ? "border-violet-300 bg-violet-100 text-violet-700"
                  : "border-slate-200 bg-white/70 text-slate-500 hover:bg-white"
              }`}
              type="button"
              onClick={onToggleDocuments}
              title="Documents"
            >
              Docs
            </button>
          ) : null}
          {!hasMissionControl && onToggleChat ? (
            <button
              className={`rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase transition ${
                showChat
                  ? "border-sky-300 bg-sky-100 text-sky-700"
                  : "border-slate-200 bg-white/70 text-slate-500 hover:bg-white"
              }`}
              type="button"
              onClick={onToggleChat}
              title="Chat"
            >
              Chat
            </button>
          ) : null}
          {!hasMissionControl && onToggleNotifications ? (
            <button
              className={`relative rounded-full border px-2.5 py-1.5 text-[10px] font-semibold transition ${
                showNotifications
                  ? "border-violet-300 bg-violet-100 text-violet-700"
                  : "border-slate-200 bg-white/70 text-slate-500 hover:bg-white"
              }`}
              type="button"
              onClick={onToggleNotifications}
              title="Notifications"
            >
              <span aria-hidden="true">&#128276;</span>
              {(notificationCount ?? 0) > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                  {(notificationCount ?? 0) > 9 ? "9+" : notificationCount}
                </span>
              )}
            </button>
          ) : null}
          {(!hasMissionControl && (onToggleActivityFeed || onToggleDocuments || onToggleNotifications)) ? (
            <div className="mx-1 h-6 w-px bg-slate-200" />
          ) : null}
          <button
            className="btn-primary"
            type="button"
            onClick={onNewAgent}
            disabled={!activeProjectId}
          >
            New Agent
          </button>
          <button
            className="btn-secondary text-violet-700 border-violet-200 bg-violet-50/50 hover:bg-violet-50 hover:border-violet-300"
            type="button"
            onClick={onImportAgent}
            disabled={!activeProjectId}
          >
            Import Agent
          </button>
          <details className="relative">
            <summary className="btn-secondary h-10 gap-2 px-4 [&::-webkit-details-marker]:hidden">
              Canvas
              <span className="text-xs font-semibold text-slate-400">v</span>
            </summary>
            <div className="absolute right-0 mt-2 w-48 rounded-2xl border border-slate-200 bg-white/95 p-2 text-sm shadow-xl z-20">
              {!hasTaskBoard && onCreateTaskBoard ? (
                <button
                  className="flex w-full items-center rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                  type="button"
                  onClick={(event) => {
                    onCreateTaskBoard();
                    const details = event.currentTarget.closest("details") as HTMLDetailsElement | null;
                    if (details) details.open = false;
                  }}
                  disabled={!activeProjectId}
                >
                  Task Board
                </button>
              ) : null}
              {onCreateSubProject ? (
                <button
                  className="flex w-full items-center rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                  type="button"
                  onClick={(event) => {
                    onCreateSubProject();
                    const details = event.currentTarget.closest("details") as HTMLDetailsElement | null;
                    if (details) details.open = false;
                  }}
                  disabled={!activeProjectId}
                >
                  New Project
                </button>
              ) : null}
              {onCreatePod ? (
                <button
                  className="flex w-full items-center rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                  type="button"
                  onClick={(event) => {
                    onCreatePod();
                    const details = event.currentTarget.closest("details") as HTMLDetailsElement | null;
                    if (details) details.open = false;
                  }}
                  disabled={!activeProjectId}
                >
                  New Pod
                </button>
              ) : null}
            </div>
          </details>
          <a
            className="btn-secondary text-amber-700 border-amber-200 bg-amber-50/50 hover:bg-amber-50 hover:border-amber-300"
            href="http://127.0.0.1:3779/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Agent Builder
          </a>
          <details className="relative">
            <summary className="btn-secondary h-10 gap-2 px-4 [&::-webkit-details-marker]:hidden">
              Workspaces
              <span className="text-xs font-semibold text-slate-400">v</span>
            </summary>
            <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-200 bg-white/95 p-2 text-sm shadow-xl z-20">
              <button
                className="flex w-full items-center rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                type="button"
                onClick={(event) => {
                  onOpenProject();
                  const details = event.currentTarget.closest("details") as HTMLDetailsElement | null;
                  if (details) details.open = false;
                }}
              >
                Open Workspace
              </button>
              <button
                className="flex w-full items-center rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                type="button"
                onClick={(event) => {
                  onDeleteProject();
                  const details = event.currentTarget.closest("details") as HTMLDetailsElement | null;
                  if (details) details.open = false;
                }}
                disabled={!activeProjectId}
              >
                Delete Workspace
              </button>
              {canCreateDiscordChannel ? (
                <button
                  className="mt-1 flex w-full items-center rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                  type="button"
                  onClick={(event) => {
                    onCreateDiscordChannel();
                    const details = event.currentTarget.closest("details") as HTMLDetailsElement | null;
                    if (details) details.open = false;
                  }}
                >
                  Create Discord Channel
                </button>
              ) : null}
            </div>
          </details>
        </div>
      </div>
    </div>
  );
};
