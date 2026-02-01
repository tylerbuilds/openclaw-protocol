import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { AgentTile as AgentTileType } from "@/features/canvas/state/store";
import type { GatewayModelChoice } from "@/lib/gateway/models";
import { normalizeAgentName } from "@/lib/names/agentNames";
import { Eye, EyeOff, Lock, Play, Search, Shuffle, Unlock, X, Zap } from "lucide-react";
import {
  fetchN8nStatus,
  fetchN8nWorkflows,
  fetchProjectTileHeartbeat,
  fetchProjectTileWorkspaceFiles,
  triggerN8nWorkflow,
  updateProjectTileHeartbeat,
  updateProjectTileWorkspaceFiles,
  type N8nWorkflowListItem,
} from "@/lib/projects/client";
import {
  createWorkspaceFilesState,
  isWorkspaceFileName,
  WORKSPACE_FILE_META,
  WORKSPACE_FILE_NAMES,
  WORKSPACE_FILE_PLACEHOLDERS,
  type WorkspaceFileName,
} from "@/lib/projects/workspaceFiles";
import { AgentModelSelector } from "./AgentModelSelector";

const HEARTBEAT_INTERVAL_OPTIONS = ["15m", "30m", "1h", "2h", "6h", "12h", "24h"];

type AgentSettingsModalProps = {
  tile: AgentTileType;
  projectId: string | null;
  models: GatewayModelChoice[];
  allTiles: Array<{ id: string; name: string }>;
  open: boolean;
  onClose: () => void;
  onDelete: () => void;
  onNameChange: (name: string) => Promise<boolean>;
  onNameShuffle: () => void;
  onModelChange: (value: string | null) => void;
  onThinkingChange: (value: string | null) => void;
  onParentChange: (parentId: string | null) => void;
  onLockToggle: (locked: boolean) => void;
  onTelegramTokenSave: (token: string | null) => Promise<boolean>;
  onWorkflowAssign: (workflowId: string) => void;
  onWorkflowUnassign: (workflowId: string) => void;
};

export const AgentSettingsModal = ({
  tile,
  projectId,
  models,
  allTiles,
  open,
  onClose,
  onDelete,
  onNameChange,
  onNameShuffle,
  onModelChange,
  onThinkingChange,
  onParentChange,
  onLockToggle,
  onTelegramTokenSave,
  onWorkflowAssign,
  onWorkflowUnassign,
}: AgentSettingsModalProps) => {
  const isLocked = tile.locked ?? false;

  // Name
  const [nameDraft, setNameDraft] = useState(tile.name);

  // Workspace files
  const [workspaceFiles, setWorkspaceFiles] = useState(createWorkspaceFilesState);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceFileName>(WORKSPACE_FILE_NAMES[0]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceSaving, setWorkspaceSaving] = useState(false);
  const [workspaceDirty, setWorkspaceDirty] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Heartbeat
  const [heartbeatLoading, setHeartbeatLoading] = useState(false);
  const [heartbeatSaving, setHeartbeatSaving] = useState(false);
  const [heartbeatDirty, setHeartbeatDirty] = useState(false);
  const [heartbeatError, setHeartbeatError] = useState<string | null>(null);
  const [heartbeatOverride, setHeartbeatOverride] = useState(false);
  const [heartbeatEnabled, setHeartbeatEnabled] = useState(true);
  const [heartbeatEvery, setHeartbeatEvery] = useState("30m");
  const [heartbeatIntervalMode, setHeartbeatIntervalMode] = useState<"preset" | "custom">("preset");
  const [heartbeatCustomMinutes, setHeartbeatCustomMinutes] = useState("45");
  const [heartbeatTargetMode, setHeartbeatTargetMode] = useState<"last" | "none" | "custom">("last");
  const [heartbeatTargetCustom, setHeartbeatTargetCustom] = useState("");
  const [heartbeatIncludeReasoning, setHeartbeatIncludeReasoning] = useState(false);
  const [heartbeatActiveHoursEnabled, setHeartbeatActiveHoursEnabled] = useState(false);
  const [heartbeatActiveStart, setHeartbeatActiveStart] = useState("08:00");
  const [heartbeatActiveEnd, setHeartbeatActiveEnd] = useState("18:00");
  const [heartbeatAckMaxChars, setHeartbeatAckMaxChars] = useState("300");

  // Telegram
  const [telegramTokenDraft, setTelegramTokenDraft] = useState("");
  const [telegramTokenVisible, setTelegramTokenVisible] = useState(false);
  const [telegramTokenSaving, setTelegramTokenSaving] = useState(false);

  // N8N
  const [n8nAvailable, setN8nAvailable] = useState<boolean | null>(null);
  const [n8nWorkflows, setN8nWorkflows] = useState<N8nWorkflowListItem[]>([]);
  const [n8nLoading, setN8nLoading] = useState(false);
  const [n8nBrowseOpen, setN8nBrowseOpen] = useState(false);
  const [n8nBrowseSearch, setN8nBrowseSearch] = useState("");
  const [n8nBrowseFilter, setN8nBrowseFilter] = useState<"all" | "active" | "inactive">("all");
  const [n8nTriggerInFlight, setN8nTriggerInFlight] = useState<string | null>(null);
  const [n8nLastTriggered, setN8nLastTriggered] = useState<{ name: string; at: string } | null>(null);

  // ---- Loaders ----

  const loadWorkspaceFiles = useCallback(async () => {
    if (!projectId) return;
    setWorkspaceLoading(true);
    setWorkspaceError(null);
    try {
      const result = await fetchProjectTileWorkspaceFiles(projectId, tile.id);
      const nextState = createWorkspaceFilesState();
      for (const file of result.files) {
        if (!isWorkspaceFileName(file.name)) continue;
        nextState[file.name] = {
          content: file.content ?? "",
          exists: Boolean(file.exists),
        };
      }
      setWorkspaceFiles(nextState);
      setWorkspaceDirty(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load workspace files.";
      setWorkspaceError(message);
    } finally {
      setWorkspaceLoading(false);
    }
  }, [projectId, tile.id]);

  const saveWorkspaceFiles = useCallback(async () => {
    if (!projectId) return;
    setWorkspaceSaving(true);
    setWorkspaceError(null);
    try {
      const payload = {
        files: WORKSPACE_FILE_NAMES.map((name) => ({
          name,
          content: workspaceFiles[name].content,
        })),
      };
      const result = await updateProjectTileWorkspaceFiles(projectId, tile.id, payload);
      const nextState = createWorkspaceFilesState();
      for (const file of result.files) {
        if (!isWorkspaceFileName(file.name)) continue;
        nextState[file.name] = {
          content: file.content ?? "",
          exists: Boolean(file.exists),
        };
      }
      setWorkspaceFiles(nextState);
      setWorkspaceDirty(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to save workspace files.";
      setWorkspaceError(message);
    } finally {
      setWorkspaceSaving(false);
    }
  }, [projectId, tile.id, workspaceFiles]);

  const handleWorkspaceTabChange = useCallback(
    (nextTab: WorkspaceFileName) => {
      if (nextTab === workspaceTab) return;
      if (workspaceDirty && !workspaceSaving) {
        void saveWorkspaceFiles();
      }
      setWorkspaceTab(nextTab);
    },
    [saveWorkspaceFiles, workspaceDirty, workspaceSaving, workspaceTab]
  );

  const loadHeartbeat = useCallback(async () => {
    if (!projectId) return;
    setHeartbeatLoading(true);
    setHeartbeatError(null);
    try {
      const result = await fetchProjectTileHeartbeat(projectId, tile.id);
      const every = result.heartbeat.every ?? "30m";
      const enabled = every !== "0m";
      const isPreset = HEARTBEAT_INTERVAL_OPTIONS.includes(every);
      if (isPreset) {
        setHeartbeatIntervalMode("preset");
      } else {
        setHeartbeatIntervalMode("custom");
        const parsed =
          every.endsWith("m")
            ? Number.parseInt(every, 10)
            : every.endsWith("h")
              ? Number.parseInt(every, 10) * 60
              : Number.parseInt(every, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          setHeartbeatCustomMinutes(String(parsed));
        }
      }
      const target = result.heartbeat.target ?? "last";
      const targetMode = target === "last" || target === "none" ? target : "custom";
      setHeartbeatOverride(result.hasOverride);
      setHeartbeatEnabled(enabled);
      setHeartbeatEvery(enabled ? every : "30m");
      setHeartbeatTargetMode(targetMode);
      setHeartbeatTargetCustom(targetMode === "custom" ? target : "");
      setHeartbeatIncludeReasoning(Boolean(result.heartbeat.includeReasoning));
      if (result.heartbeat.activeHours) {
        setHeartbeatActiveHoursEnabled(true);
        setHeartbeatActiveStart(result.heartbeat.activeHours.start);
        setHeartbeatActiveEnd(result.heartbeat.activeHours.end);
      } else {
        setHeartbeatActiveHoursEnabled(false);
      }
      if (typeof result.heartbeat.ackMaxChars === "number") {
        setHeartbeatAckMaxChars(String(result.heartbeat.ackMaxChars));
      } else {
        setHeartbeatAckMaxChars("300");
      }
      setHeartbeatDirty(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load heartbeat settings.";
      setHeartbeatError(message);
    } finally {
      setHeartbeatLoading(false);
    }
  }, [projectId, tile.id]);

  const saveHeartbeat = useCallback(async () => {
    if (!projectId) return;
    setHeartbeatSaving(true);
    setHeartbeatError(null);
    try {
      const target =
        heartbeatTargetMode === "custom" ? heartbeatTargetCustom.trim() : heartbeatTargetMode;
      let every = heartbeatEnabled ? heartbeatEvery.trim() : "0m";
      if (heartbeatEnabled && heartbeatIntervalMode === "custom") {
        const customValue = Number.parseInt(heartbeatCustomMinutes, 10);
        if (!Number.isFinite(customValue) || customValue <= 0) {
          setHeartbeatError("Custom interval must be a positive number.");
          setHeartbeatSaving(false);
          return;
        }
        every = `${customValue}m`;
      }
      const ackParsed = Number.parseInt(heartbeatAckMaxChars, 10);
      const ackMaxChars = Number.isFinite(ackParsed) ? ackParsed : 300;
      const activeHours =
        heartbeatActiveHoursEnabled && heartbeatActiveStart && heartbeatActiveEnd
          ? { start: heartbeatActiveStart, end: heartbeatActiveEnd }
          : null;
      const result = await updateProjectTileHeartbeat(projectId, tile.id, {
        override: heartbeatOverride,
        heartbeat: {
          every,
          target: target || "last",
          includeReasoning: heartbeatIncludeReasoning,
          ackMaxChars,
          activeHours,
        },
      });
      setHeartbeatOverride(result.hasOverride);
      setHeartbeatDirty(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to save heartbeat settings.";
      setHeartbeatError(message);
    } finally {
      setHeartbeatSaving(false);
    }
  }, [
    projectId, tile.id, heartbeatActiveEnd, heartbeatActiveHoursEnabled,
    heartbeatActiveStart, heartbeatAckMaxChars, heartbeatCustomMinutes,
    heartbeatEnabled, heartbeatEvery, heartbeatIntervalMode,
    heartbeatIncludeReasoning, heartbeatOverride, heartbeatTargetCustom,
    heartbeatTargetMode,
  ]);

  const loadN8nStatus = useCallback(async () => {
    try {
      const result = await fetchN8nStatus();
      setN8nAvailable(result.available);
    } catch {
      setN8nAvailable(false);
    }
  }, []);

  const loadN8nWorkflows = useCallback(async () => {
    setN8nLoading(true);
    try {
      const result = await fetchN8nWorkflows();
      setN8nWorkflows(result.workflows);
    } catch {
      setN8nWorkflows([]);
    } finally {
      setN8nLoading(false);
    }
  }, []);

  const handleTriggerWorkflow = useCallback(
    async (workflowId: string, workflowName: string) => {
      setN8nTriggerInFlight(workflowId);
      try {
        await triggerN8nWorkflow(workflowId);
        const now = new Date();
        setN8nLastTriggered({
          name: workflowName,
          at: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to trigger workflow.";
        window.alert(msg);
      } finally {
        setN8nTriggerInFlight(null);
      }
    },
    []
  );

  // ---- Initialize on open ----

  useEffect(() => {
    if (!open) return;
    void loadWorkspaceFiles();
    void loadHeartbeat();
    void loadN8nStatus();
    void loadN8nWorkflows();
    setNameDraft(tile.name);
    setTelegramTokenDraft(tile.telegramBotToken ?? "");
    setTelegramTokenVisible(false);
  }, [loadWorkspaceFiles, loadHeartbeat, loadN8nStatus, loadN8nWorkflows, open, tile.telegramBotToken, tile.name]);

  useEffect(() => {
    if (!WORKSPACE_FILE_NAMES.includes(workspaceTab)) {
      setWorkspaceTab(WORKSPACE_FILE_NAMES[0]);
    }
  }, [workspaceTab]);

  const commitName = async () => {
    const next = normalizeAgentName(nameDraft);
    if (!next) { setNameDraft(tile.name); return; }
    if (next === tile.name) return;
    const ok = await onNameChange(next);
    if (!ok) { setNameDraft(tile.name); return; }
    setNameDraft(next);
  };

  // ---- Workflow browse ----
  const assignedIds = new Set(tile.n8nWorkflowIds ?? []);
  const browseFilteredWorkflows = n8nWorkflows.filter((wf) => {
    if (n8nBrowseFilter === "active" && !wf.active) return false;
    if (n8nBrowseFilter === "inactive" && wf.active) return false;
    if (n8nBrowseSearch.trim()) {
      return wf.name.toLowerCase().includes(n8nBrowseSearch.toLowerCase());
    }
    return true;
  });

  if (!open || typeof document === "undefined") return null;

  const browseWorkflowsModal = n8nBrowseOpen
    ? createPortal(
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/40 px-6 py-8 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Browse N8N workflows"
          onClick={() => setN8nBrowseOpen(false)}
        >
          <div
            className="w-[min(92vw,700px)] max-h-[80vh] overflow-hidden rounded-[32px] border border-slate-200 bg-white/95 p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Browse N8N Workflows
              </div>
              <button
                className="rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-semibold uppercase text-slate-600"
                type="button"
                onClick={() => setN8nBrowseOpen(false)}
              >
                Close
              </button>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white/80 pl-9 pr-3 text-xs text-slate-700 outline-none"
                  value={n8nBrowseSearch}
                  onChange={(e) => setN8nBrowseSearch(e.target.value)}
                  placeholder="Search workflows..."
                />
              </div>
              <select
                className="h-9 rounded-xl border border-slate-200 bg-white/80 px-3 text-[11px] font-semibold text-slate-700"
                value={n8nBrowseFilter}
                onChange={(e) => setN8nBrowseFilter(e.target.value as "all" | "active" | "inactive")}
              >
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="mt-4 max-h-[50vh] overflow-auto">
              {n8nLoading ? (
                <div className="py-8 text-center text-xs text-slate-400">Loading workflows...</div>
              ) : browseFilteredWorkflows.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">No workflows found.</div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {browseFilteredWorkflows.map((wf) => {
                    const isAssigned = assignedIds.has(wf.id);
                    return (
                      <div
                        key={wf.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-white/90 px-3 py-2"
                      >
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-700">{wf.name}</span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${wf.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}
                            >
                              {wf.active ? "Active" : "Inactive"}
                            </span>
                          </div>
                          {wf.tags.length > 0 ? (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {wf.tags.map((tag) => (
                                <span
                                  key={tag.id}
                                  className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-500"
                                >
                                  {tag.name}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                        <button
                          className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase ${
                            isAssigned
                              ? "border border-rose-200 bg-rose-50 text-rose-600"
                              : "bg-slate-900 text-white"
                          }`}
                          type="button"
                          onClick={() => {
                            if (isAssigned) {
                              onWorkflowUnassign(wf.id);
                            } else {
                              onWorkflowAssign(wf.id);
                            }
                          }}
                        >
                          {isAssigned ? "Unassign" : "Assign"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 px-6 py-8 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Agent settings"
        onClick={onClose}
      >
        <div
          className="w-[min(92vw,920px)] max-h-[90vh] overflow-hidden rounded-[32px] border border-slate-200 bg-white/95 p-6 shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex max-h-[calc(90vh-3rem)] flex-col gap-4 overflow-hidden">
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Agent settings
                  </div>
                  {isLocked ? (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-700">
                      Locked
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 flex items-center gap-2 rounded-full border border-slate-200 bg-white/90 px-3 py-1 shadow-sm">
                  <input
                    className="w-full bg-transparent text-sm font-semibold uppercase tracking-wide text-slate-700 outline-none disabled:cursor-not-allowed disabled:opacity-50"
                    value={nameDraft}
                    disabled={isLocked}
                    onChange={(event) => setNameDraft(event.target.value)}
                    onBlur={() => { void commitName(); }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur();
                      if (event.key === "Escape") { setNameDraft(tile.name); event.currentTarget.blur(); }
                    }}
                  />
                  {!isLocked ? (
                    <button
                      className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-white"
                      type="button"
                      aria-label="Shuffle name"
                      onClick={(event) => { event.preventDefault(); event.stopPropagation(); onNameShuffle(); }}
                    >
                      <Shuffle className="h-3 w-3" />
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  className={`flex h-9 w-9 items-center justify-center rounded-full border ${isLocked ? "border-amber-300 bg-amber-50 text-amber-700" : "border-slate-200 bg-white text-slate-600"} hover:bg-white`}
                  type="button"
                  aria-label={isLocked ? "Unlock agent" : "Lock agent"}
                  title={isLocked ? "Unlock agent" : "Lock agent"}
                  onClick={() => onLockToggle(!isLocked)}
                >
                  {isLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                </button>
                <button
                  className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold uppercase text-slate-600"
                  type="button"
                  onClick={onClose}
                >
                  Close
                </button>
              </div>
            </div>

            {/* Scrollable content */}
            <div className="flex flex-1 flex-col gap-4 overflow-auto pr-1">
              {/* Model & Thinking */}
              <AgentModelSelector
                model={tile.model}
                thinkingLevel={tile.thinkingLevel}
                models={models}
                isLocked={isLocked}
                onModelChange={onModelChange}
                onThinkingChange={onThinkingChange}
              />

              {/* ClawBuilder info */}
              {tile.clawMeta ? (
                <div className="rounded-3xl border border-slate-200 bg-white/80 p-4">
                  <div className="rounded-2xl border border-violet-200 bg-violet-50 p-3">
                    <div className="text-xs font-semibold uppercase text-violet-600">ClawBuilder</div>
                    <div className="mt-1 text-xs text-violet-700">
                      Gateway port: <span className="font-mono font-semibold">{tile.clawMeta.gatewayPort}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-violet-700">
                      Profile: <span className="font-semibold">{tile.clawMeta.profileSlug}</span>
                    </div>
                    {tile.clawMeta.serviceName ? (
                      <div className="mt-0.5 text-xs text-violet-700">
                        Service: <span className="font-semibold">{tile.clawMeta.serviceName}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* Telegram */}
              <div className="rounded-3xl border border-slate-200 bg-white/80 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Telegram</div>
                <div className="mt-2 flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      className="h-9 w-full rounded-xl border border-slate-200 bg-white/80 px-3 pr-8 text-xs text-slate-700 outline-none disabled:cursor-not-allowed disabled:opacity-50"
                      type={telegramTokenVisible ? "text" : "password"}
                      value={telegramTokenDraft}
                      disabled={isLocked}
                      placeholder="Bot token"
                      onChange={(event) => setTelegramTokenDraft(event.target.value)}
                    />
                    <button
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      type="button"
                      tabIndex={-1}
                      aria-label={telegramTokenVisible ? "Hide token" : "Show token"}
                      onClick={() => setTelegramTokenVisible((v) => !v)}
                    >
                      {telegramTokenVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <button
                    className="rounded-full bg-slate-900 px-3 py-2 text-[11px] font-semibold uppercase text-white disabled:cursor-not-allowed disabled:bg-slate-400"
                    type="button"
                    disabled={isLocked || telegramTokenSaving}
                    onClick={async () => {
                      setTelegramTokenSaving(true);
                      try {
                        const token = telegramTokenDraft.trim() || null;
                        await onTelegramTokenSave(token);
                      } finally {
                        setTelegramTokenSaving(false);
                      }
                    }}
                  >
                    {telegramTokenSaving ? "Saving..." : "Save"}
                  </button>
                </div>
                {tile.telegramBotToken ? (
                  <div className="mt-1 text-[11px] text-slate-400">
                    Stored token: {tile.telegramBotToken.length > 4
                      ? "\u2022".repeat(Math.min(16, tile.telegramBotToken.length - 4)) + tile.telegramBotToken.slice(-4)
                      : "\u2022".repeat(tile.telegramBotToken.length)}
                  </div>
                ) : null}
              </div>

              {/* Workflows */}
              <div className="rounded-3xl border border-slate-200 bg-white/80 p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <Zap className="h-3.5 w-3.5" />
                    <span>Workflows</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase">
                    <span className={`inline-block h-2 w-2 rounded-full ${n8nAvailable === true ? "bg-emerald-500" : n8nAvailable === false ? "bg-rose-400" : "bg-slate-300"}`} />
                    <span className={n8nAvailable === true ? "text-emerald-700" : n8nAvailable === false ? "text-rose-600" : "text-slate-400"}>
                      N8N {n8nAvailable === true ? "Connected" : n8nAvailable === false ? "Offline" : "Checking..."}
                    </span>
                  </div>
                </div>
                {(tile.n8nWorkflowIds ?? []).length > 0 ? (
                  <div className="mt-3 flex flex-col gap-2">
                    <div className="text-[11px] font-semibold uppercase text-slate-400">Assigned Workflows</div>
                    {(tile.n8nWorkflowIds ?? []).map((wfId) => {
                      const wf = n8nWorkflows.find((w) => w.id === wfId);
                      const name = wf?.name ?? `Workflow ${wfId}`;
                      const active = wf?.active ?? false;
                      return (
                        <div key={wfId} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white/90 px-3 py-2">
                          <div className="flex items-center gap-2">
                            <Zap className="h-3 w-3 text-amber-500" />
                            <span className="text-xs font-semibold text-slate-700">{name}</span>
                            <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                              {active ? "Active" : "Inactive"}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              className="rounded-full bg-slate-900 px-2.5 py-1 text-[10px] font-semibold uppercase text-white disabled:cursor-not-allowed disabled:bg-slate-400"
                              type="button"
                              disabled={isLocked || n8nTriggerInFlight === wfId || n8nAvailable !== true}
                              onClick={() => void handleTriggerWorkflow(wfId, name)}
                            >
                              {n8nTriggerInFlight === wfId ? "Running..." : <span className="flex items-center gap-1"><Play className="h-2.5 w-2.5" /> Trigger</span>}
                            </button>
                            <button
                              className="rounded-full border border-slate-200 px-2 py-1 text-[10px] font-semibold uppercase text-slate-500 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                              type="button"
                              disabled={isLocked}
                              onClick={() => onWorkflowUnassign(wfId)}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-3 text-[11px] text-slate-400">
                    No workflows assigned. Browse and assign workflows below.
                  </div>
                )}
                <button
                  className="mt-3 w-full rounded-full border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold uppercase text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  type="button"
                  disabled={isLocked || n8nAvailable !== true}
                  onClick={() => setN8nBrowseOpen(true)}
                >
                  + Browse Workflows
                </button>
                {n8nLastTriggered ? (
                  <div className="mt-2 text-[10px] text-slate-400">
                    Last triggered: {n8nLastTriggered.name} at {n8nLastTriggered.at}
                  </div>
                ) : null}
              </div>

              {/* Delete */}
              <button
                className="w-full max-w-xs self-center rounded-full border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold uppercase text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                type="button"
                disabled={isLocked}
                title={isLocked ? "Unlock to delete" : undefined}
                onClick={onDelete}
              >
                {isLocked ? "Unlock to delete" : "Delete agent"}
              </button>

              {/* Parent agent */}
              <div className="rounded-3xl border border-slate-200 bg-white/80 p-4">
                <label className="flex flex-col gap-2 text-xs font-semibold uppercase text-slate-500">
                  <span>Parent agent</span>
                  <select
                    className="h-10 rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700"
                    value={tile.parentId ?? ""}
                    onChange={(event) => {
                      const value = event.target.value.trim();
                      onParentChange(value || null);
                    }}
                  >
                    <option value="">None</option>
                    {allTiles
                      .filter((t) => t.id !== tile.id)
                      .map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                  </select>
                </label>
              </div>

              {/* Workspace files */}
              <div className="flex min-h-[420px] flex-1 flex-col rounded-3xl border border-slate-200 bg-white/80 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Workspace files
                  </div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">
                    {workspaceLoading ? "Loading..." : workspaceDirty ? "Saving on tab change" : "All changes saved"}
                  </div>
                </div>
                {workspaceError ? (
                  <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">
                    {workspaceError}
                  </div>
                ) : null}
                <div className="mt-4 flex flex-wrap items-end gap-2">
                  {WORKSPACE_FILE_NAMES.map((name) => {
                    const active = name === workspaceTab;
                    const label = WORKSPACE_FILE_META[name].title.replace(".md", "");
                    return (
                      <button
                        key={name}
                        type="button"
                        className={`rounded-t-2xl border px-3 py-2 text-[11px] font-semibold uppercase tracking-wide transition ${
                          active
                            ? "border-slate-200 bg-white text-slate-900 shadow-sm"
                            : "border-transparent bg-slate-100/60 text-slate-500 hover:bg-white"
                        }`}
                        onClick={() => handleWorkspaceTabChange(name)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 flex-1 overflow-auto rounded-2xl border border-slate-200 bg-white/90 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-800">
                        {WORKSPACE_FILE_META[workspaceTab].title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {WORKSPACE_FILE_META[workspaceTab].hint}
                      </div>
                    </div>
                    {!workspaceFiles[workspaceTab].exists ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold uppercase text-amber-700">
                        new
                      </span>
                    ) : null}
                  </div>
                  <textarea
                    className="mt-4 min-h-[220px] w-full resize-y rounded-2xl border border-slate-200 bg-white/80 px-3 py-2 text-xs text-slate-800 outline-none"
                    value={workspaceFiles[workspaceTab].content}
                    placeholder={
                      workspaceFiles[workspaceTab].content.trim().length === 0
                        ? WORKSPACE_FILE_PLACEHOLDERS[workspaceTab]
                        : undefined
                    }
                    disabled={workspaceLoading || workspaceSaving}
                    onChange={(event) => {
                      const value = event.target.value;
                      setWorkspaceFiles((prev) => ({
                        ...prev,
                        [workspaceTab]: { ...prev[workspaceTab], content: value },
                      }));
                      setWorkspaceDirty(true);
                    }}
                  />

                  {/* Heartbeat config */}
                  {workspaceTab === "HEARTBEAT.md" ? (
                    <div className="mt-4 rounded-2xl border border-slate-200 bg-white/80 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Heartbeat config
                        </div>
                        <div className="text-[11px] font-semibold uppercase text-slate-400">
                          {heartbeatLoading ? "Loading..." : heartbeatDirty ? "Unsaved changes" : "All changes saved"}
                        </div>
                      </div>
                      {heartbeatError ? (
                        <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">
                          {heartbeatError}
                        </div>
                      ) : null}
                      <label className="mt-4 flex items-center justify-between gap-3 text-xs font-semibold uppercase text-slate-500">
                        <span>Override defaults</span>
                        <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-slate-900" checked={heartbeatOverride} disabled={heartbeatLoading || heartbeatSaving} onChange={(event) => { setHeartbeatOverride(event.target.checked); setHeartbeatDirty(true); }} />
                      </label>
                      <label className="mt-4 flex items-center justify-between gap-3 text-xs font-semibold uppercase text-slate-500">
                        <span>Enabled</span>
                        <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-slate-900" checked={heartbeatEnabled} disabled={heartbeatLoading || heartbeatSaving} onChange={(event) => { setHeartbeatEnabled(event.target.checked); setHeartbeatOverride(true); setHeartbeatDirty(true); }} />
                      </label>
                      <label className="mt-4 flex flex-col gap-2 text-xs font-semibold uppercase text-slate-500">
                        <span>Interval</span>
                        <select className="h-10 rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700" value={heartbeatIntervalMode === "custom" ? "custom" : heartbeatEvery} disabled={heartbeatLoading || heartbeatSaving} onChange={(event) => { const value = event.target.value; if (value === "custom") { setHeartbeatIntervalMode("custom"); } else { setHeartbeatIntervalMode("preset"); setHeartbeatEvery(value); } setHeartbeatOverride(true); setHeartbeatDirty(true); }}>
                          {HEARTBEAT_INTERVAL_OPTIONS.map((option) => (
                            <option key={option} value={option}>Every {option}</option>
                          ))}
                          <option value="custom">Custom</option>
                        </select>
                      </label>
                      {heartbeatIntervalMode === "custom" ? (
                        <input type="number" min={1} className="mt-2 h-10 w-full rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs text-slate-700 outline-none" value={heartbeatCustomMinutes} disabled={heartbeatLoading || heartbeatSaving} onChange={(event) => { setHeartbeatCustomMinutes(event.target.value); setHeartbeatOverride(true); setHeartbeatDirty(true); }} placeholder="Minutes" />
                      ) : null}
                      <label className="mt-4 flex flex-col gap-2 text-xs font-semibold uppercase text-slate-500">
                        <span>Target</span>
                        <select className="h-10 rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700" value={heartbeatTargetMode} disabled={heartbeatLoading || heartbeatSaving} onChange={(event) => { setHeartbeatTargetMode(event.target.value as "last" | "none" | "custom"); setHeartbeatOverride(true); setHeartbeatDirty(true); }}>
                          <option value="last">Last channel</option>
                          <option value="none">No delivery</option>
                          <option value="custom">Custom</option>
                        </select>
                      </label>
                      {heartbeatTargetMode === "custom" ? (
                        <input className="mt-2 h-10 w-full rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs text-slate-700 outline-none" value={heartbeatTargetCustom} disabled={heartbeatLoading || heartbeatSaving} onChange={(event) => { setHeartbeatTargetCustom(event.target.value); setHeartbeatOverride(true); setHeartbeatDirty(true); }} placeholder="Channel id (e.g., whatsapp)" />
                      ) : null}
                      <label className="mt-4 flex items-center justify-between gap-3 text-xs font-semibold uppercase text-slate-500">
                        <span>Include reasoning</span>
                        <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-slate-900" checked={heartbeatIncludeReasoning} disabled={heartbeatLoading || heartbeatSaving} onChange={(event) => { setHeartbeatIncludeReasoning(event.target.checked); setHeartbeatOverride(true); setHeartbeatDirty(true); }} />
                      </label>
                      <label className="mt-4 flex items-center justify-between gap-3 text-xs font-semibold uppercase text-slate-500">
                        <span>Active hours</span>
                        <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-slate-900" checked={heartbeatActiveHoursEnabled} disabled={heartbeatLoading || heartbeatSaving} onChange={(event) => { setHeartbeatActiveHoursEnabled(event.target.checked); setHeartbeatOverride(true); setHeartbeatDirty(true); }} />
                      </label>
                      {heartbeatActiveHoursEnabled ? (
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          <input type="time" className="h-10 w-full rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs text-slate-700 outline-none" value={heartbeatActiveStart} disabled={heartbeatLoading || heartbeatSaving} onChange={(event) => { setHeartbeatActiveStart(event.target.value); setHeartbeatOverride(true); setHeartbeatDirty(true); }} />
                          <input type="time" className="h-10 w-full rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs text-slate-700 outline-none" value={heartbeatActiveEnd} disabled={heartbeatLoading || heartbeatSaving} onChange={(event) => { setHeartbeatActiveEnd(event.target.value); setHeartbeatOverride(true); setHeartbeatDirty(true); }} />
                        </div>
                      ) : null}
                      <label className="mt-4 flex flex-col gap-2 text-xs font-semibold uppercase text-slate-500">
                        <span>ACK max chars</span>
                        <input type="number" min={0} className="h-10 w-full rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs text-slate-700 outline-none" value={heartbeatAckMaxChars} disabled={heartbeatLoading || heartbeatSaving} onChange={(event) => { setHeartbeatAckMaxChars(event.target.value); setHeartbeatOverride(true); setHeartbeatDirty(true); }} />
                      </label>
                      <div className="mt-4 flex items-center justify-between gap-2">
                        <div className="text-xs text-slate-400">
                          {heartbeatDirty ? "Remember to save changes." : "Up to date."}
                        </div>
                        <button
                          className="rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold uppercase text-white disabled:cursor-not-allowed disabled:bg-slate-400"
                          type="button"
                          disabled={!projectId || heartbeatLoading || heartbeatSaving || !heartbeatDirty}
                          onClick={() => void saveHeartbeat()}
                        >
                          {heartbeatSaving ? "Saving..." : "Save heartbeat"}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200 pt-4">
                  <div className="text-xs text-slate-400">
                    {workspaceDirty ? "Auto-save on tab switch." : "Up to date."}
                  </div>
                  <button
                    className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold uppercase text-slate-600"
                    type="button"
                    onClick={onClose}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      {browseWorkflowsModal}
    </>,
    document.body
  );
};
