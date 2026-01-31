import type React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { AgentTile as AgentTileType, TileSize } from "@/features/canvas/state/store";
import { isTraceMarkdown, stripTraceMarkdown } from "@/lib/text/extractThinking";
import { normalizeAgentName } from "@/lib/names/agentNames";
import { Camera, Eye, EyeOff, Lock, Play, Search, Settings, Shuffle, Unlock, X, Zap } from "lucide-react";
import {
  deleteProjectTileAvatar,
  fetchN8nStatus,
  fetchN8nWorkflows,
  fetchProjectTileHeartbeat,
  fetchProjectTileWorkspaceFiles,
  triggerN8nWorkflow,
  updateProjectTileHeartbeat,
  updateProjectTileWorkspaceFiles,
  uploadProjectTileAvatar,
  type N8nWorkflowListItem,
} from "@/lib/projects/client";
import type { GatewayModelChoice } from "@/lib/gateway/models";
import type { GatewayStatus } from "@/lib/gateway/GatewayClient";
import {
  createWorkspaceFilesState,
  isWorkspaceFileName,
  WORKSPACE_FILE_META,
  WORKSPACE_FILE_NAMES,
  WORKSPACE_FILE_PLACEHOLDERS,
  type WorkspaceFileName,
} from "@/lib/projects/workspaceFiles";
import { MAX_TILE_HEIGHT, MIN_TILE_SIZE } from "@/lib/canvasTileDefaults";
import { AgentAvatar } from "./AgentAvatar";

const HEARTBEAT_INTERVAL_OPTIONS = ["15m", "30m", "1h", "2h", "6h", "12h", "24h"];

type AgentTileProps = {
  tile: AgentTileType;
  projectId: string | null;
  isSelected: boolean;
  canSend: boolean;
  models: GatewayModelChoice[];
  gatewayStatus?: GatewayStatus | null;
  allTiles: Array<{ id: string; name: string }>;
  onDelete: () => void;
  onNameChange: (name: string) => Promise<boolean>;
  onDraftChange: (value: string) => void;
  onSend: (message: string) => void;
  onModelChange: (value: string | null) => void;
  onThinkingChange: (value: string | null) => void;
  onAvatarShuffle: () => void;
  onNameShuffle: () => void;
  onParentChange: (parentId: string | null) => void;
  onLockToggle: (locked: boolean) => void;
  onTelegramTokenSave: (token: string | null) => Promise<boolean>;
  onAvatarImageChange: (url: string | null) => void;
  onWorkflowAssign: (workflowId: string) => void;
  onWorkflowUnassign: (workflowId: string) => void;
  onResize?: (size: TileSize) => void;
  onResizeEnd?: (size: TileSize) => void;
};

export const AgentTile = ({
  tile,
  projectId,
  isSelected,
  canSend,
  models,
  gatewayStatus,
  allTiles,
  onDelete,
  onNameChange,
  onDraftChange,
  onSend,
  onModelChange,
  onThinkingChange,
  onAvatarShuffle,
  onNameShuffle,
  onParentChange,
  onLockToggle,
  onTelegramTokenSave,
  onAvatarImageChange,
  onWorkflowAssign,
  onWorkflowUnassign,
  onResize,
  onResizeEnd,
}: AgentTileProps) => {
  const [nameDraft, setNameDraft] = useState(tile.name);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [workspaceFiles, setWorkspaceFiles] = useState(createWorkspaceFilesState);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceFileName>(
    WORKSPACE_FILE_NAMES[0]
  );
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceSaving, setWorkspaceSaving] = useState(false);
  const [workspaceDirty, setWorkspaceDirty] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [heartbeatLoading, setHeartbeatLoading] = useState(false);
  const [heartbeatSaving, setHeartbeatSaving] = useState(false);
  const [heartbeatDirty, setHeartbeatDirty] = useState(false);
  const [heartbeatError, setHeartbeatError] = useState<string | null>(null);
  const [heartbeatOverride, setHeartbeatOverride] = useState(false);
  const [heartbeatEnabled, setHeartbeatEnabled] = useState(true);
  const [heartbeatEvery, setHeartbeatEvery] = useState("30m");
  const [heartbeatIntervalMode, setHeartbeatIntervalMode] = useState<
    "preset" | "custom"
  >("preset");
  const [heartbeatCustomMinutes, setHeartbeatCustomMinutes] = useState("45");
  const [heartbeatTargetMode, setHeartbeatTargetMode] = useState<
    "last" | "none" | "custom"
  >("last");
  const [heartbeatTargetCustom, setHeartbeatTargetCustom] = useState("");
  const [heartbeatIncludeReasoning, setHeartbeatIncludeReasoning] = useState(false);
  const [heartbeatActiveHoursEnabled, setHeartbeatActiveHoursEnabled] =
    useState(false);
  const [heartbeatActiveStart, setHeartbeatActiveStart] = useState("08:00");
  const [heartbeatActiveEnd, setHeartbeatActiveEnd] = useState("18:00");
  const [heartbeatAckMaxChars, setHeartbeatAckMaxChars] = useState("300");
  const [telegramTokenDraft, setTelegramTokenDraft] = useState("");
  const [telegramTokenVisible, setTelegramTokenVisible] = useState(false);
  const [telegramTokenSaving, setTelegramTokenSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [n8nAvailable, setN8nAvailable] = useState<boolean | null>(null);
  const [n8nWorkflows, setN8nWorkflows] = useState<N8nWorkflowListItem[]>([]);
  const [n8nLoading, setN8nLoading] = useState(false);
  const [n8nBrowseOpen, setN8nBrowseOpen] = useState(false);
  const [n8nBrowseSearch, setN8nBrowseSearch] = useState("");
  const [n8nBrowseFilter, setN8nBrowseFilter] = useState<"all" | "active" | "inactive">("all");
  const [n8nTriggerInFlight, setN8nTriggerInFlight] = useState<string | null>(null);
  const [n8nLastTriggered, setN8nLastTriggered] = useState<{ name: string; at: string } | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const draftRef = useRef<HTMLTextAreaElement | null>(null);
  const resizeStateRef = useRef<{
    active: boolean;
    axis: "height" | "width";
    startX?: number;
    startY?: number;
    startWidth?: number;
    startHeight?: number;
  } | null>(null);
  const userResizedRef = useRef(false);
  const resizeFrameRef = useRef<number | null>(null);
  const resizeSizeRef = useRef<TileSize>({
    width: tile.size.width,
    height: tile.size.height,
  });
  const resizeHandlersRef = useRef<{
    move: (event: PointerEvent) => void;
    stop: () => void;
  } | null>(null);
  const scrollOutputToBottom = useCallback(() => {
    const el = outputRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, []);

  const handleOutputWheel = useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      const el = outputRef.current;
      if (!el) return;
      event.preventDefault();
      event.stopPropagation();
      const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
      const maxLeft = Math.max(0, el.scrollWidth - el.clientWidth);
      const nextTop = Math.max(0, Math.min(maxTop, el.scrollTop + event.deltaY));
      const nextLeft = Math.max(0, Math.min(maxLeft, el.scrollLeft + event.deltaX));
      el.scrollTop = nextTop;
      el.scrollLeft = nextLeft;
    },
    []
  );

  useEffect(() => {
    const raf = requestAnimationFrame(scrollOutputToBottom);
    return () => cancelAnimationFrame(raf);
  }, [scrollOutputToBottom, tile.outputLines, tile.streamText]);

  const resizeDraft = useCallback(() => {
    const el = draftRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
    el.style.overflowY = el.scrollHeight > el.clientHeight ? "auto" : "hidden";
  }, []);

  useEffect(() => {
    setNameDraft(tile.name);
  }, [tile.name]);

  useEffect(() => {
    resizeDraft();
  }, [resizeDraft, tile.draft]);

  useEffect(() => {
    resizeSizeRef.current = {
      width: tile.size.width,
      height: tile.size.height,
    };
  }, [tile.size.height, tile.size.width]);

  const stopResize = useCallback(() => {
    if (!resizeStateRef.current?.active) return;
    resizeStateRef.current = null;
    if (resizeHandlersRef.current) {
      window.removeEventListener("pointermove", resizeHandlersRef.current.move);
      window.removeEventListener("pointerup", resizeHandlersRef.current.stop);
      window.removeEventListener("pointercancel", resizeHandlersRef.current.stop);
      resizeHandlersRef.current = null;
    }
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    if (resizeFrameRef.current !== null) {
      cancelAnimationFrame(resizeFrameRef.current);
      resizeFrameRef.current = null;
    }
    if (onResizeEnd) {
      onResizeEnd(resizeSizeRef.current);
    }
  }, [onResizeEnd]);

  const scheduleResize = useCallback(
    (size: Partial<TileSize>) => {
      resizeSizeRef.current = {
        ...resizeSizeRef.current,
        ...size,
      };
      if (resizeFrameRef.current !== null) return;
      resizeFrameRef.current = requestAnimationFrame(() => {
        resizeFrameRef.current = null;
        onResize?.(resizeSizeRef.current);
      });
    },
    [onResize]
  );

  const startHeightResize = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      if (!onResize) return;
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      const startY = event.clientY;
      const startHeight = tile.size.height;
      resizeStateRef.current = {
        active: true,
        axis: "height",
        startY,
        startHeight,
      };
      document.body.style.cursor = "row-resize";
      document.body.style.userSelect = "none";
      const move = (moveEvent: PointerEvent) => {
        if (!resizeStateRef.current?.active) return;
        const delta = moveEvent.clientY - startY;
        const nextHeight = Math.min(
          MAX_TILE_HEIGHT,
          Math.max(MIN_TILE_SIZE.height, startHeight + delta)
        );
        scheduleResize({ height: nextHeight });
      };
      const stop = () => {
        stopResize();
      };
      resizeHandlersRef.current = { move, stop };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
    },
    [onResize, scheduleResize, stopResize, tile.size.height]
  );

  const startWidthResize = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      if (!onResize) return;
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      userResizedRef.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      const startX = event.clientX;
      const startWidth = tile.size.width;
      resizeStateRef.current = {
        active: true,
        axis: "width",
        startX,
        startWidth,
      };
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      const move = (moveEvent: PointerEvent) => {
        if (!resizeStateRef.current?.active) return;
        const delta = moveEvent.clientX - startX;
        const nextWidth = Math.max(MIN_TILE_SIZE.width, startWidth + delta);
        scheduleResize({ width: nextWidth });
      };
      const stop = () => {
        stopResize();
      };
      resizeHandlersRef.current = { move, stop };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
    },
    [onResize, scheduleResize, stopResize, tile.size.width]
  );

  useEffect(() => {
    const output = outputRef.current;
    if (!output) return;
    if (resizeStateRef.current?.active || userResizedRef.current) return;
    const extra = Math.ceil(output.scrollHeight - output.clientHeight);
    if (extra <= 0) return;
    const nextHeight = Math.min(MAX_TILE_HEIGHT, tile.size.height + extra);
    if (nextHeight <= tile.size.height) return;
    if (onResizeEnd) {
      resizeSizeRef.current = { ...resizeSizeRef.current, height: nextHeight };
      onResizeEnd(resizeSizeRef.current);
    } else {
      onResize?.({ width: tile.size.width, height: nextHeight });
    }
  }, [
    onResize,
    onResizeEnd,
    tile.outputLines,
    tile.streamText,
    tile.thinkingTrace,
    tile.size.height,
    tile.size.width,
  ]);

  useEffect(() => {
    return () => stopResize();
  }, [stopResize]);

  const commitName = async () => {
    const next = normalizeAgentName(nameDraft);
    if (!next) {
      setNameDraft(tile.name);
      return;
    }
    if (next === tile.name) {
      return;
    }
    const ok = await onNameChange(next);
    if (!ok) {
      setNameDraft(tile.name);
      return;
    }
    setNameDraft(next);
  };

  const statusColor =
    tile.status === "running"
      ? "bg-emerald-200 text-emerald-900"
      : tile.status === "error"
        ? "bg-rose-200 text-rose-900"
        : "bg-amber-200 text-amber-900";
  const modelOptions = models.map((entry) => ({
    value: `${entry.provider}/${entry.id}`,
    label:
      entry.name === `${entry.provider}/${entry.id}`
        ? entry.name
        : `${entry.name} (${entry.provider}/${entry.id})`,
    reasoning: entry.reasoning,
  }));
  const modelValue = tile.model ?? "";
  const modelOptionsWithFallback =
    modelValue && !modelOptions.some((option) => option.value === modelValue)
      ? [{ value: modelValue, label: modelValue, reasoning: undefined }, ...modelOptions]
      : modelOptions;
  const selectedModel = modelOptionsWithFallback.find(
    (option) => option.value === modelValue
  );
  const allowThinking = selectedModel?.reasoning !== false;
  const showThinking = tile.status === "running" && Boolean(tile.thinkingTrace);
  const showTranscript =
    tile.outputLines.length > 0 || Boolean(tile.streamText) || showThinking;
  const avatarSeed = tile.avatarSeed ?? tile.agentId;
  const isLocked = tile.locked ?? false;
  const isOverseer = tile.role === "overseer";
  const isClawBuilder = tile.source === "clawbuilder";
  const panelBorder = isOverseer ? "border-amber-300" : "border-slate-200";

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
      const message =
        err instanceof Error ? err.message : "Failed to load workspace files.";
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
      const message =
        err instanceof Error ? err.message : "Failed to save workspace files.";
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
      const targetMode =
        target === "last" || target === "none" ? target : "custom";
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
      const message =
        err instanceof Error ? err.message : "Failed to load heartbeat settings.";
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
        heartbeatTargetMode === "custom"
          ? heartbeatTargetCustom.trim()
          : heartbeatTargetMode;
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
      const message =
        err instanceof Error ? err.message : "Failed to save heartbeat settings.";
      setHeartbeatError(message);
    } finally {
      setHeartbeatSaving(false);
    }
  }, [
    projectId,
    tile.id,
    heartbeatActiveEnd,
    heartbeatActiveHoursEnabled,
    heartbeatActiveStart,
    heartbeatAckMaxChars,
    heartbeatCustomMinutes,
    heartbeatEnabled,
    heartbeatEvery,
    heartbeatIntervalMode,
    heartbeatIncludeReasoning,
    heartbeatOverride,
    heartbeatTargetCustom,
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

  useEffect(() => {
    if (!settingsOpen) return;
    void loadWorkspaceFiles();
    void loadHeartbeat();
    void loadN8nStatus();
    void loadN8nWorkflows();
    setTelegramTokenDraft(tile.telegramBotToken ?? "");
    setTelegramTokenVisible(false);
  }, [loadWorkspaceFiles, loadHeartbeat, loadN8nStatus, loadN8nWorkflows, settingsOpen, tile.telegramBotToken]);

  useEffect(() => {
    if (!WORKSPACE_FILE_NAMES.includes(workspaceTab)) {
      setWorkspaceTab(WORKSPACE_FILE_NAMES[0]);
    }
  }, [workspaceTab]);

  const settingsModal =
    settingsOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 px-6 py-8 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Agent settings"
            onClick={() => setSettingsOpen(false)}
          >
            <div
              className="w-[min(92vw,920px)] max-h-[90vh] overflow-hidden rounded-[32px] border border-slate-200 bg-white/95 p-6 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex max-h-[calc(90vh-3rem)] flex-col gap-4 overflow-hidden">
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
                        onBlur={() => {
                          void commitName();
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.currentTarget.blur();
                          }
                          if (event.key === "Escape") {
                            setNameDraft(tile.name);
                            event.currentTarget.blur();
                          }
                        }}
                      />
                      {!isLocked ? (
                        <button
                          className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-white"
                          type="button"
                          aria-label="Shuffle name"
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            onNameShuffle();
                          }}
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
                      onClick={() => setSettingsOpen(false)}
                    >
                      Close
                    </button>
                  </div>
                </div>

                <div className="flex flex-1 flex-col gap-4 overflow-auto pr-1">
                  <div className="rounded-3xl border border-slate-200 bg-white/80 p-4">
                    <div className="grid gap-3 md:grid-cols-[1.2fr_1fr]">
                      <label className="flex flex-col gap-2 text-xs font-semibold uppercase text-slate-500">
                        <span>Model</span>
                        <select
                          className="h-10 rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                          value={tile.model ?? ""}
                          disabled={isLocked}
                          onChange={(event) => {
                            const value = event.target.value.trim();
                            onModelChange(value ? value : null);
                          }}
                        >
                          {modelOptionsWithFallback.length === 0 ? (
                            <option value="">No models found</option>
                          ) : null}
                          {modelOptionsWithFallback.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {allowThinking ? (
                        <label className="flex flex-col gap-2 text-xs font-semibold uppercase text-slate-500">
                          <span>Thinking</span>
                          <select
                            className="h-10 rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                            value={tile.thinkingLevel ?? ""}
                            disabled={isLocked}
                            onChange={(event) => {
                              const value = event.target.value.trim();
                              onThinkingChange(value ? value : null);
                            }}
                          >
                            <option value="">Default</option>
                            <option value="off">Off</option>
                            <option value="minimal">Minimal</option>
                            <option value="low">Low</option>
                            <option value="medium">Medium</option>
                            <option value="high">High</option>
                            <option value="xhigh">XHigh</option>
                            </select>
                          </label>
                      ) : (
                        <div />
                      )}
                    </div>
                    {tile.clawMeta ? (
                      <div className="mt-3 rounded-2xl border border-violet-200 bg-violet-50 p-3">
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
                    ) : null}
                    <div className="mt-4 rounded-2xl border border-slate-200 bg-white/80 p-3">
                      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Telegram
                      </div>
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
                            {telegramTokenVisible ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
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
                    <div className="mt-4 rounded-2xl border border-slate-200 bg-white/80 p-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                          <Zap className="h-3.5 w-3.5" />
                          <span>Workflows</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase">
                          <span
                            className={`inline-block h-2 w-2 rounded-full ${n8nAvailable === true ? "bg-emerald-500" : n8nAvailable === false ? "bg-rose-400" : "bg-slate-300"}`}
                          />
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
                              <div
                                key={wfId}
                                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white/90 px-3 py-2"
                              >
                                <div className="flex items-center gap-2">
                                  <Zap className="h-3 w-3 text-amber-500" />
                                  <span className="text-xs font-semibold text-slate-700">
                                    {name}
                                  </span>
                                  <span
                                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}
                                  >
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
                                    {n8nTriggerInFlight === wfId ? (
                                      "Running..."
                                    ) : (
                                      <span className="flex items-center gap-1"><Play className="h-2.5 w-2.5" /> Trigger</span>
                                    )}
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
                    <button
                      className="mt-4 w-full max-w-xs self-center rounded-full border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold uppercase text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                      type="button"
                      disabled={isLocked}
                      title={isLocked ? "Unlock to delete" : undefined}
                      onClick={onDelete}
                    >
                      {isLocked ? "Unlock to delete" : "Delete agent"}
                    </button>
                  </div>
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
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>
                  <div className="flex min-h-[420px] flex-1 flex-col rounded-3xl border border-slate-200 bg-white/80 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Workspace files
                      </div>
                      <div className="text-[11px] font-semibold uppercase text-slate-400">
                        {workspaceLoading
                          ? "Loading..."
                          : workspaceDirty
                            ? "Saving on tab change"
                            : "All changes saved"}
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

                      {workspaceTab === "HEARTBEAT.md" ? (
                        <div className="mt-4 rounded-2xl border border-slate-200 bg-white/80 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                              Heartbeat config
                            </div>
                            <div className="text-[11px] font-semibold uppercase text-slate-400">
                              {heartbeatLoading
                                ? "Loading..."
                                : heartbeatDirty
                                  ? "Unsaved changes"
                                  : "All changes saved"}
                            </div>
                          </div>
                          {heartbeatError ? (
                            <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">
                              {heartbeatError}
                            </div>
                          ) : null}
                          <label className="mt-4 flex items-center justify-between gap-3 text-xs font-semibold uppercase text-slate-500">
                            <span>Override defaults</span>
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-slate-300 text-slate-900"
                              checked={heartbeatOverride}
                              disabled={heartbeatLoading || heartbeatSaving}
                              onChange={(event) => {
                                setHeartbeatOverride(event.target.checked);
                                setHeartbeatDirty(true);
                              }}
                            />
                          </label>
                          <label className="mt-4 flex items-center justify-between gap-3 text-xs font-semibold uppercase text-slate-500">
                            <span>Enabled</span>
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-slate-300 text-slate-900"
                              checked={heartbeatEnabled}
                              disabled={heartbeatLoading || heartbeatSaving}
                              onChange={(event) => {
                                setHeartbeatEnabled(event.target.checked);
                                setHeartbeatOverride(true);
                                setHeartbeatDirty(true);
                              }}
                            />
                          </label>
                          <label className="mt-4 flex flex-col gap-2 text-xs font-semibold uppercase text-slate-500">
                            <span>Interval</span>
                            <select
                              className="h-10 rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700"
                              value={heartbeatIntervalMode === "custom" ? "custom" : heartbeatEvery}
                              disabled={heartbeatLoading || heartbeatSaving}
                              onChange={(event) => {
                                const value = event.target.value;
                                if (value === "custom") {
                                  setHeartbeatIntervalMode("custom");
                                } else {
                                  setHeartbeatIntervalMode("preset");
                                  setHeartbeatEvery(value);
                                }
                                setHeartbeatOverride(true);
                                setHeartbeatDirty(true);
                              }}
                            >
                              {HEARTBEAT_INTERVAL_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                  Every {option}
                                </option>
                              ))}
                              <option value="custom">Custom</option>
                            </select>
                          </label>
                          {heartbeatIntervalMode === "custom" ? (
                            <input
                              type="number"
                              min={1}
                              className="mt-2 h-10 w-full rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs text-slate-700 outline-none"
                              value={heartbeatCustomMinutes}
                              disabled={heartbeatLoading || heartbeatSaving}
                              onChange={(event) => {
                                setHeartbeatCustomMinutes(event.target.value);
                                setHeartbeatOverride(true);
                                setHeartbeatDirty(true);
                              }}
                              placeholder="Minutes"
                            />
                          ) : null}
                          <label className="mt-4 flex flex-col gap-2 text-xs font-semibold uppercase text-slate-500">
                            <span>Target</span>
                            <select
                              className="h-10 rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700"
                              value={heartbeatTargetMode}
                              disabled={heartbeatLoading || heartbeatSaving}
                              onChange={(event) => {
                                setHeartbeatTargetMode(
                                  event.target.value as "last" | "none" | "custom"
                                );
                                setHeartbeatOverride(true);
                                setHeartbeatDirty(true);
                              }}
                            >
                              <option value="last">Last channel</option>
                              <option value="none">No delivery</option>
                              <option value="custom">Custom</option>
                            </select>
                          </label>
                          {heartbeatTargetMode === "custom" ? (
                            <input
                              className="mt-2 h-10 w-full rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs text-slate-700 outline-none"
                              value={heartbeatTargetCustom}
                              disabled={heartbeatLoading || heartbeatSaving}
                              onChange={(event) => {
                                setHeartbeatTargetCustom(event.target.value);
                                setHeartbeatOverride(true);
                                setHeartbeatDirty(true);
                              }}
                              placeholder="Channel id (e.g., whatsapp)"
                            />
                          ) : null}
                          <label className="mt-4 flex items-center justify-between gap-3 text-xs font-semibold uppercase text-slate-500">
                            <span>Include reasoning</span>
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-slate-300 text-slate-900"
                              checked={heartbeatIncludeReasoning}
                              disabled={heartbeatLoading || heartbeatSaving}
                              onChange={(event) => {
                                setHeartbeatIncludeReasoning(event.target.checked);
                                setHeartbeatOverride(true);
                                setHeartbeatDirty(true);
                              }}
                            />
                          </label>
                          <label className="mt-4 flex items-center justify-between gap-3 text-xs font-semibold uppercase text-slate-500">
                            <span>Active hours</span>
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-slate-300 text-slate-900"
                              checked={heartbeatActiveHoursEnabled}
                              disabled={heartbeatLoading || heartbeatSaving}
                              onChange={(event) => {
                                setHeartbeatActiveHoursEnabled(event.target.checked);
                                setHeartbeatOverride(true);
                                setHeartbeatDirty(true);
                              }}
                            />
                          </label>
                          {heartbeatActiveHoursEnabled ? (
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              <input
                                type="time"
                                className="h-10 w-full rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs text-slate-700 outline-none"
                                value={heartbeatActiveStart}
                                disabled={heartbeatLoading || heartbeatSaving}
                                onChange={(event) => {
                                  setHeartbeatActiveStart(event.target.value);
                                  setHeartbeatOverride(true);
                                  setHeartbeatDirty(true);
                                }}
                              />
                              <input
                                type="time"
                                className="h-10 w-full rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs text-slate-700 outline-none"
                                value={heartbeatActiveEnd}
                                disabled={heartbeatLoading || heartbeatSaving}
                                onChange={(event) => {
                                  setHeartbeatActiveEnd(event.target.value);
                                  setHeartbeatOverride(true);
                                  setHeartbeatDirty(true);
                                }}
                              />
                            </div>
                          ) : null}
                          <label className="mt-4 flex flex-col gap-2 text-xs font-semibold uppercase text-slate-500">
                            <span>ACK max chars</span>
                            <input
                              type="number"
                              min={0}
                              className="h-10 w-full rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs text-slate-700 outline-none"
                              value={heartbeatAckMaxChars}
                              disabled={heartbeatLoading || heartbeatSaving}
                              onChange={(event) => {
                                setHeartbeatAckMaxChars(event.target.value);
                                setHeartbeatOverride(true);
                                setHeartbeatDirty(true);
                              }}
                            />
                          </label>
                          <div className="mt-4 flex items-center justify-between gap-2">
                            <div className="text-xs text-slate-400">
                              {heartbeatDirty ? "Remember to save changes." : "Up to date."}
                            </div>
                            <button
                              className="rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold uppercase text-white disabled:cursor-not-allowed disabled:bg-slate-400"
                              type="button"
                              disabled={
                                !projectId ||
                                heartbeatLoading ||
                                heartbeatSaving ||
                                !heartbeatDirty
                              }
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
                        onClick={() => setSettingsOpen(false)}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  const assignedIds = new Set(tile.n8nWorkflowIds ?? []);
  const browseFilteredWorkflows = n8nWorkflows.filter((wf) => {
    if (n8nBrowseFilter === "active" && !wf.active) return false;
    if (n8nBrowseFilter === "inactive" && wf.active) return false;
    if (n8nBrowseSearch.trim()) {
      return wf.name.toLowerCase().includes(n8nBrowseSearch.toLowerCase());
    }
    return true;
  });

  const browseWorkflowsModal =
    n8nBrowseOpen && typeof document !== "undefined"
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

  const resizeHandleClass = showTranscript
    ? isSelected
      ? "pointer-events-auto opacity-100"
      : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100"
    : "pointer-events-none opacity-0";

  return (
    <div data-tile className={`group relative flex h-full w-full flex-col gap-3 ${isOverseer ? "ring-2 ring-amber-400/60 rounded-3xl" : ""}`}>
      {settingsModal}
      {browseWorkflowsModal}
      <div className="flex flex-col gap-3 px-4 pt-4 pb-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-1 flex-col items-center gap-2">
            <div
              className={`flex items-center gap-2 rounded-full border bg-white/90 px-3 py-1 shadow-sm ${
                isSelected ? "agent-name-selected" : "border-slate-200"
              }`}
            >
              <input
                className="w-full bg-transparent text-center text-xs font-semibold uppercase tracking-wide text-slate-700 outline-none"
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                onBlur={() => {
                  void commitName();
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.currentTarget.blur();
                  }
                  if (event.key === "Escape") {
                    setNameDraft(tile.name);
                    event.currentTarget.blur();
                  }
                }}
              />
              {!isLocked ? (
                <button
                  className="nodrag flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-white"
                  type="button"
                  aria-label="Shuffle name"
                  data-testid="agent-name-shuffle"
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onNameShuffle();
                  }}
                >
                  <Shuffle className="h-3 w-3" />
                </button>
              ) : null}
            </div>
            <div className="relative">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file || !projectId || isLocked) return;
                  setAvatarUploading(true);
                  try {
                    const result = await uploadProjectTileAvatar(projectId, tile.id, file);
                    onAvatarImageChange(result.avatarImageUrl);
                  } catch {
                    // silently ignore upload errors
                  } finally {
                    setAvatarUploading(false);
                    event.target.value = "";
                  }
                }}
              />
              <div
                data-drag-handle
                className="group/avatar relative cursor-pointer"
                onClick={(event) => {
                  if (isLocked) return;
                  event.preventDefault();
                  event.stopPropagation();
                  avatarInputRef.current?.click();
                }}
              >
                <AgentAvatar
                  seed={avatarSeed}
                  name={tile.name}
                  imageUrl={tile.avatarImageUrl}
                  size={120}
                  isSelected={isSelected}
                />
                {!isLocked ? (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-black/0 transition group-hover/avatar:bg-black/30">
                    <Camera className="h-6 w-6 text-white opacity-0 transition group-hover/avatar:opacity-100" />
                  </div>
                ) : null}
                {avatarUploading ? (
                  <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40">
                    <span className="text-[10px] font-semibold text-white">Uploading...</span>
                  </div>
                ) : null}
              </div>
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
                {gatewayStatus != null ? (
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
              {!isLocked ? (
                <div className="absolute -bottom-2 -right-2 flex gap-1">
                  {tile.avatarImageUrl ? (
                    <button
                      className="nodrag flex h-7 w-7 items-center justify-center rounded-full border border-rose-200 bg-white text-rose-500 shadow-md hover:bg-rose-50"
                      type="button"
                      aria-label="Remove custom avatar"
                      title="Remove custom avatar"
                      onClick={async (event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        if (!projectId) return;
                        try {
                          await deleteProjectTileAvatar(projectId, tile.id);
                          onAvatarImageChange(null);
                        } catch {
                          // silently ignore
                        }
                      }}
                    >
                      <span className="text-xs font-bold">&times;</span>
                    </button>
                  ) : null}
                  <button
                    className="nodrag flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-md hover:bg-white"
                    type="button"
                    aria-label="Shuffle avatar"
                    data-testid="agent-avatar-shuffle"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      onAvatarShuffle();
                    }}
                  >
                    <Shuffle className="h-4 w-4" />
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
        {tile.instanceStats ? (
          <div className="flex items-center justify-center gap-3 rounded-full border border-slate-200 bg-slate-50/80 px-3 py-1">
            <span className="text-[10px] font-semibold text-slate-600">
              Tasks: {tile.instanceStats.tasksCompleted}/{tile.instanceStats.tasksCompleted + tile.instanceStats.tasksInProgress}
            </span>
            <span className="text-[10px] text-slate-300">|</span>
            <span className="text-[10px] font-semibold text-slate-600">
              Learned: {tile.instanceStats.learnings.length}
            </span>
          </div>
        ) : null}
        <div className="mt-2 flex items-end gap-2">
          <div className="relative">
            <button
              className="nodrag flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white/80 text-slate-600 transition active:scale-95 hover:bg-white"
              type="button"
              data-testid="agent-options-toggle"
              aria-label="Agent options"
              onPointerDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setSettingsOpen(true);
              }}
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
          <textarea
            ref={draftRef}
            rows={1}
            className="max-h-32 flex-1 resize-none rounded-2xl border border-slate-200 bg-white/90 px-3 py-2 text-xs text-slate-900 outline-none"
            value={tile.draft}
            onChange={(event) => {
              onDraftChange(event.target.value);
              resizeDraft();
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey) return;
              event.preventDefault();
              if (!canSend || tile.status === "running") return;
              const message = tile.draft.trim();
              if (!message) return;
              onSend(message);
            }}
            placeholder="type a message"
          />
            <button
              className="rounded-full bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-400"
              type="button"
              onClick={() => onSend(tile.draft)}
              disabled={!canSend || tile.status === "running" || !tile.draft.trim()}
            >
              Send
            </button>
        </div>
      </div>

      {showTranscript ? (
        <div
          className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border ${panelBorder} bg-white/80 px-4 pb-4 pt-4 shadow-xl backdrop-blur`}
        >
          <div
            ref={outputRef}
            className="nowheel flex-1 overflow-auto rounded-2xl border border-slate-200 bg-white/60 p-3 text-xs text-slate-700"
            onWheel={handleOutputWheel}
            data-testid="agent-transcript"
          >
            <div className="flex flex-col gap-2">
              {showThinking ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800">
                  <div className="agent-markdown">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {tile.thinkingTrace}
                    </ReactMarkdown>
                  </div>
                </div>
              ) : null}
              {(() => {
                const nodes: React.ReactNode[] = [];
                for (let index = 0; index < tile.outputLines.length; index += 1) {
                  const line = tile.outputLines[index];
                  if (isTraceMarkdown(line)) {
                    const traces = [stripTraceMarkdown(line)];
                    let cursor = index + 1;
                    while (
                      cursor < tile.outputLines.length &&
                      isTraceMarkdown(tile.outputLines[cursor])
                    ) {
                      traces.push(stripTraceMarkdown(tile.outputLines[cursor]));
                      cursor += 1;
                    }
                    nodes.push(
                      <details
                        key={`${tile.id}-trace-${index}`}
                        className="rounded-xl border border-slate-200 bg-white/80 px-2 py-1 text-[11px] text-slate-600"
                      >
                        <summary className="cursor-pointer select-none font-semibold">
                          Thinking
                        </summary>
                        <div className="agent-markdown mt-1 text-slate-700">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {traces.join("\n")}
                          </ReactMarkdown>
                        </div>
                      </details>
                    );
                    index = cursor - 1;
                    continue;
                  }
                  nodes.push(
                    <div key={`${tile.id}-line-${index}`} className="agent-markdown">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{line}</ReactMarkdown>
                    </div>
                  );
                }
                return nodes;
              })()}
              {tile.streamText ? (
                <div className="agent-markdown text-slate-500">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {tile.streamText}
                  </ReactMarkdown>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      <button
        type="button"
        aria-label="Resize tile"
        className={`nodrag absolute -bottom-2 left-6 right-6 flex h-4 cursor-row-resize touch-none items-center justify-center transition-opacity ${resizeHandleClass}`}
        onPointerDown={startHeightResize}
      >
        <span className="h-1.5 w-16 rounded-full bg-slate-300/90 shadow-sm" />
      </button>
      <button
        type="button"
        aria-label="Resize tile width"
        className={`nodrag absolute -right-2 top-6 bottom-6 flex w-4 cursor-col-resize touch-none items-center justify-center transition-opacity ${resizeHandleClass}`}
        onPointerDown={startWidthResize}
      >
        <span className="h-16 w-1.5 rounded-full bg-slate-300/90 shadow-sm" />
      </button>
    </div>
  );
};
