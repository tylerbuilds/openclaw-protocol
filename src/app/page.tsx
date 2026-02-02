"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// (ReactFlowInstance import removed)
import { CanvasFlow } from "@/features/canvas/components/CanvasFlow";
import { HeaderBar } from "@/features/canvas/components/HeaderBar";
import { MAX_TILE_HEIGHT, MIN_TILE_SIZE } from "@/lib/canvasTileDefaults";
import { screenToWorld, worldToScreen } from "@/features/canvas/lib/transform";
import { extractText } from "@/lib/text/extractText";
import { extractThinking, formatThinkingMarkdown } from "@/lib/text/extractThinking";
import { useGatewayConnection } from "@/lib/gateway/useGatewayConnection";
import { useGatewayPool } from "@/lib/gateway/useGatewayPool";
import type { EventFrame } from "@/lib/gateway/frames";
import type { GatewayModelChoice } from "@/lib/gateway/models";
import {
  AgentCanvasProvider,
  getActiveProject,
  useAgentCanvasStore,
} from "@/features/canvas/state/store";
import type { BoardTask, TaskComment, SubProject, Pod, ProjectTileCreateResult, ProjectEmailConfig } from "@/lib/projects/types";
import { POD_COLORS } from "@/features/canvas/components/PodNode";
import {
  checkScrumHealth,
  createScrumTask,
  updateScrumTaskStatus,
} from "@/lib/scrum/client";
import {
  createProjectDiscordChannel,
  discoverClawBuilderAgents,
  importClawBuilderAgent,
  updateProjectTile,
  updateProjectTileParent,
  deployClawBuilderAgent,
  type DiscoveredAgent,
  type AgentPreset,
} from "@/lib/projects/client";
import { createRandomAgentName, normalizeAgentName } from "@/lib/names/agentNames";
import type { AgentTile, ProjectRuntime } from "@/features/canvas/state/store";
import { logger } from "@/lib/logger";
import { useMutation } from "convex/react";
import { api } from "@/lib/convex/client";
import { extractMentions } from "@/lib/mentions/parseMentions";
import { ActivityFeed } from "@/features/activity/ActivityFeed";
import { DocumentPanel } from "@/features/documents/DocumentPanel";
import { NotificationDropdown } from "@/features/notifications/NotificationDropdown";
import { ChatPanel } from "@/features/chat/ChatPanel";
import { MissionControlLayout } from "@/features/layout/components/MissionControlLayout";
import { LeftSidebar } from "@/features/layout/components/LeftSidebar";
import { GridView } from "@/features/views/components/GridView";
import { BoardView } from "@/features/views/components/BoardView";
import { CanvasViewWrapper } from "@/features/views/components/CanvasViewWrapper";
import { AgentDetailPanel } from "@/features/agents/components/AgentDetailPanel";
import { readViewMode, writeViewMode } from "@/features/layout/state/viewMode";
import type { ViewMode } from "@/features/layout/state/viewMode";
import type { BoardScope } from "@/features/views/components/BoardView";
import { EmailSettingsPanel } from "@/features/email/components/EmailSettingsPanel";
// (CANVAS_BASE_ZOOM import removed)

type ChatEventPayload = {
  runId: string;
  sessionKey: string;
  state: "delta" | "final" | "aborted" | "error";
  message?: unknown;
  errorMessage?: string;
};

type AgentEventPayload = {
  runId: string;
  seq?: number;
  stream?: string;
  data?: Record<string, unknown>;
  sessionKey?: string;
};

const PROJECT_PROMPT_BLOCK_RE = /^(?:Project|Workspace) path:[\s\S]*?\n\s*\n/i;
const PROJECT_PROMPT_INLINE_RE = /^(?:Project|Workspace) path:[\s\S]*?memory_search\.\s*/i;
const RESET_PROMPT_RE =
  /^A new session was started via \/new or \/reset[\s\S]*?reasoning\.\s*/i;
const MESSAGE_ID_RE = /\s*\[message_id:[^\]]+\]\s*/gi;
const UI_METADATA_PREFIX_RE =
  /^(?:Project path:|Workspace path:|A new session was started via \/new or \/reset)/i;
const HEARTBEAT_PROMPT_RE = /^Read HEARTBEAT\.md if it exists\b/i;
const HEARTBEAT_PATH_RE = /Heartbeat file path:/i;

const stripUiMetadata = (text: string) => {
  if (!text) return text;
  let cleaned = text.replace(RESET_PROMPT_RE, "");
  const beforeProjectStrip = cleaned;
  cleaned = cleaned.replace(PROJECT_PROMPT_INLINE_RE, "");
  if (cleaned === beforeProjectStrip) {
    cleaned = cleaned.replace(PROJECT_PROMPT_BLOCK_RE, "");
  }
  cleaned = cleaned.replace(MESSAGE_ID_RE, "").trim();
  return cleaned;
};

const isHeartbeatPrompt = (text: string) => {
  if (!text) return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  return HEARTBEAT_PROMPT_RE.test(trimmed) || HEARTBEAT_PATH_RE.test(trimmed);
};

type ChatHistoryMessage = Record<string, unknown>;

type ChatHistoryResult = {
  sessionKey: string;
  sessionId?: string;
  messages: ChatHistoryMessage[];
  thinkingLevel?: string;
};

type GatewayConfigSnapshot = {
  config?: {
    agents?: {
      defaults?: {
        model?: string | { primary?: string; fallbacks?: string[] };
        models?: Record<string, { alias?: string }>;
      };
    };
  };
};

const buildHistoryLines = (messages: ChatHistoryMessage[]) => {
  const lines: string[] = [];
  let lastAssistant: string | null = null;
  let lastRole: string | null = null;
  for (const message of messages) {
    const role = typeof message.role === "string" ? message.role : "other";
    const extracted = extractText(message);
    const text = stripUiMetadata(extracted?.trim() ?? "");
    const thinking =
      role === "assistant" ? formatThinkingMarkdown(extractThinking(message) ?? "") : "";
    if (!text && !thinking) continue;
    if (role === "user") {
      if (text && isHeartbeatPrompt(text)) {
        continue;
      }
      if (text) {
        lines.push(`> ${text}`);
      }
      lastRole = "user";
    } else if (role === "assistant") {
      if (thinking) {
        lines.push(thinking);
      }
      if (text) {
        lines.push(text);
        lastAssistant = text;
      }
      lastRole = "assistant";
    }
  }
  const deduped: string[] = [];
  for (const line of lines) {
    if (deduped[deduped.length - 1] === line) continue;
    deduped.push(line);
  }
  return { lines: deduped, lastAssistant, lastRole };
};

const mergeHistoryWithPending = (historyLines: string[], currentLines: string[]) => {
  if (currentLines.length === 0) return historyLines;
  if (historyLines.length === 0) return historyLines;
  const merged = [...historyLines];
  let cursor = 0;
  for (const line of currentLines) {
    let foundIndex = -1;
    for (let i = cursor; i < merged.length; i += 1) {
      if (merged[i] === line) {
        foundIndex = i;
        break;
      }
    }
    if (foundIndex !== -1) {
      cursor = foundIndex + 1;
      continue;
    }
    if (line.startsWith("> ")) {
      merged.splice(cursor, 0, line);
      cursor += 1;
    }
  }
  return merged;
};

const buildProjectMessage = (project: ProjectRuntime | null, tileId: string, message: string, protocolPrompt?: string) => {
  const trimmed = message.trim();
  if (!project || !project.repoPath.trim()) {
    return trimmed;
  }
  if (trimmed.startsWith("/")) {
    return trimmed;
  }

  // Layer 1: Mission Control protocol (mandatory harness — cannot be overridden)
  let context = protocolPrompt
    ? `${protocolPrompt}\n\n`
    : "";

  // Layer 2: Workspace context
  context += `Workspace path: ${project.repoPath}. Operate within this repository. You may also read/write your agent workspace files (IDENTITY.md, USER.md, HEARTBEAT.md, TOOLS.md, MEMORY.md). Use MEMORY.md or memory/*.md directly for durable memory; do not rely on memory_search.`;

  // Layer 3: Assigned tasks
  const assignedTasks = project.taskBoard?.tasks.filter(
    (t) => t.assignedTileIds.includes(tileId) && t.status !== "done" && t.status !== "cancelled"
  ) ?? [];

  if (assignedTasks.length > 0) {
    context += "\n\nYour assigned tasks:";
    for (const task of assignedTasks) {
      const desc = task.description ? ` — ${task.description}` : "";
      context += `\n- [${task.status}] [${task.priority}] ${task.title}${desc}`;
    }
    context += "\n\nWhen you finish a task, include the marker TASK_DONE[task title] in your response (e.g. TASK_DONE[fix login bug]). You may mark multiple tasks done. This will submit your task for review — a reviewer must approve before it is marked done.";
  }

  return `${context}\n\n${trimmed}`;
};

const findTileBySessionKey = (
  projects: ProjectRuntime[],
  sessionKey: string
): { projectId: string; tileId: string } | null => {
  for (const project of projects) {
    const tile = project.tiles.find((entry) => entry.sessionKey === sessionKey);
    if (tile) {
      return { projectId: project.id, tileId: tile.id };
    }
  }
  return null;
};

const findTileByRunId = (
  projects: ProjectRuntime[],
  runId: string
): { projectId: string; tileId: string } | null => {
  for (const project of projects) {
    const tile = project.tiles.find((entry) => entry.runId === runId);
    if (tile) {
      return { projectId: project.id, tileId: tile.id };
    }
  }
  return null;
};

const AgentCanvasPage = () => {
  const { client, status, reconnecting, gatewayUrl, connect: gatewayConnect } = useGatewayConnection();
  const { pool, getClientForTile, getStatusForTile, getModelsForTile, loadModelsForTile } = useGatewayPool();

  const {
    state,
    dispatch,
    canUndo,
    canRedo,
    createTile,
    createOrOpenProject,
    deleteProject,
    deleteTile,
    renameTile,
    updateTile,
  } = useAgentCanvasStore();
  const project = getActiveProject(state);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [showOpenProjectForm, setShowOpenProjectForm] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectPath, setProjectPath] = useState("");
  const [projectWarnings, setProjectWarnings] = useState<string[]>([]);
  const [openProjectWarnings, setOpenProjectWarnings] = useState<string[]>([]);
  const historyInFlightRef = useRef<Set<string>>(new Set());
  const historyPollsRef = useRef<Map<string, number>>(new Map());
  const telegramChatIdCacheRef = useRef<Map<string, string>>(new Map());
  const stateRef = useRef(state);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [gatewayModels, setGatewayModels] = useState<GatewayModelChoice[]>([]);
  const [gatewayModelsError, setGatewayModelsError] = useState<string | null>(null);
  const [staticModels, setStaticModels] = useState<GatewayModelChoice[]>([]);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [discoveredAgents, setDiscoveredAgents] = useState<DiscoveredAgent[]>([]);
  const [agentPresets, setAgentPresets] = useState<AgentPreset[]>([]);
  const [importLoading, setImportLoading] = useState(false);
  const [externalName, setExternalName] = useState("");
  const [externalPort, setExternalPort] = useState("");
  const [externalToken, setExternalToken] = useState("");
  const [scrumConnected, setScrumConnected] = useState<boolean | undefined>(undefined);
  const [showSubProjectForm, setShowSubProjectForm] = useState(false);
  const [subProjectName, setSubProjectName] = useState("");
  // Legacy panel toggle state removed — Activity, Documents, Chat, and
  // Notifications now live inside the LeftSidebar tabs.
  const [viewMode, setViewMode] = useState<ViewMode>(() => readViewMode());
  const [boardScope, setBoardScope] = useState<BoardScope>({ type: "project" });
  const [showEmailSettings, setShowEmailSettings] = useState(false);
  const [protocolPrompt, setProtocolPrompt] = useState<string>("");
  const sendConvexMessage = useMutation(api.messages.send);
  const createConvexTask = useMutation(api.tasks.create);
  const transitionConvexTask = useMutation(api.tasks.transition);
  const reviewConvexTask = useMutation(api.tasks.review);
  // flowInstance removed (zoom controls live in the bottom-right ReactFlow Controls).

  const tiles = useMemo(() => project?.tiles ?? [], [project?.tiles]);
  const errorMessage = state.error ?? gatewayModelsError;

  const resolveConfiguredModelKey = useCallback(
    (raw: string, models?: Record<string, { alias?: string }>) => {
      const trimmed = raw.trim();
      if (!trimmed) return null;
      if (trimmed.includes("/")) return trimmed;
      if (models) {
        const target = Object.entries(models).find(
          ([, entry]) => entry?.alias?.trim().toLowerCase() === trimmed.toLowerCase()
        );
        if (target?.[0]) return target[0];
      }
      return `anthropic/${trimmed}`;
    },
    []
  );

  const buildAllowedModelKeys = useCallback(
    (snapshot: GatewayConfigSnapshot | null) => {
      const allowedList: string[] = [];
      const allowedSet = new Set<string>();
      const defaults = snapshot?.config?.agents?.defaults;
      const modelDefaults = defaults?.model;
      const modelAliases = defaults?.models;
      const pushKey = (raw?: string | null) => {
        if (!raw) return;
        const resolved = resolveConfiguredModelKey(raw, modelAliases);
        if (!resolved) return;
        if (allowedSet.has(resolved)) return;
        allowedSet.add(resolved);
        allowedList.push(resolved);
      };
      if (typeof modelDefaults === "string") {
        pushKey(modelDefaults);
      } else if (modelDefaults && typeof modelDefaults === "object") {
        pushKey(modelDefaults.primary ?? null);
        for (const fallback of modelDefaults.fallbacks ?? []) {
          pushKey(fallback);
        }
      }
      if (modelAliases) {
        for (const key of Object.keys(modelAliases)) {
          pushKey(key);
        }
      }
      return allowedList;
    },
    [resolveConfiguredModelKey]
  );

  const computeNewTilePosition = useCallback(
    (tileSize: { width: number; height: number }) => {
      if (!project) {
        return { x: 80, y: 200 };
      }

      if (viewportSize.width === 0 || viewportSize.height === 0) {
        const offset = project.tiles.length * 36;
        return { x: 80 + offset, y: 200 + offset };
      }

      const safeTop = 140;
      const edgePadding = 24;
      const step = 80;
      const maxRings = 12;
      const zoom = state.canvas.zoom;

      const effectiveSize = {
        width: Math.max(tileSize.width, MIN_TILE_SIZE.width),
        height: Math.max(tileSize.height, MIN_TILE_SIZE.height),
      };

      const minCenterY = safeTop + (effectiveSize.height * zoom) / 2;
      const screenCenter = {
        x: viewportSize.width / 2,
        y: Math.max(viewportSize.height / 2, minCenterY),
      };
      const worldCenter = screenToWorld(state.canvas, screenCenter);
      const base = {
        x: worldCenter.x - effectiveSize.width / 2,
        y: worldCenter.y - effectiveSize.height / 2,
      };

      const rectsOverlap = (
        a: { x: number; y: number; width: number; height: number },
        b: { x: number; y: number; width: number; height: number },
        padding = 0
      ) => {
        const ax = a.x - padding;
        const ay = a.y - padding;
        const aw = a.width + padding * 2;
        const ah = a.height + padding * 2;
        const bx = b.x;
        const by = b.y;
        const bw = b.width;
        const bh = b.height;
        return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
      };

      const candidateFits = (candidate: { x: number; y: number }) => {
        const screen = worldToScreen(state.canvas, candidate);
        const tileWidth = effectiveSize.width * zoom;
        const tileHeight = effectiveSize.height * zoom;
        return (
          screen.x >= edgePadding &&
          screen.y >= safeTop &&
          screen.x + tileWidth <= viewportSize.width - edgePadding &&
          screen.y + tileHeight <= viewportSize.height - edgePadding
        );
      };

      const candidateOverlaps = (candidate: { x: number; y: number }) => {
        const rect = {
          x: candidate.x,
          y: candidate.y,
          width: effectiveSize.width,
          height: effectiveSize.height,
        };
        return project.tiles.some((tile) =>
          rectsOverlap(
            rect,
            {
              x: tile.position.x,
              y: tile.position.y,
              width: Math.max(tile.size.width, MIN_TILE_SIZE.width),
              height: Math.max(tile.size.height, MIN_TILE_SIZE.height),
            },
            24
          )
        );
      };

      for (let ring = 0; ring <= maxRings; ring += 1) {
        for (let dx = -ring; dx <= ring; dx += 1) {
          for (let dy = -ring; dy <= ring; dy += 1) {
            if (ring > 0 && Math.abs(dx) !== ring && Math.abs(dy) !== ring) {
              continue;
            }
            const candidate = {
              x: base.x + dx * step,
              y: base.y + dy * step,
            };
            if (!candidateFits(candidate)) continue;
            if (!candidateOverlaps(candidate)) return candidate;
          }
        }
      }

      return base;
    },
    [project, state.canvas, viewportSize]
  );

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (status !== "connected") {
      setGatewayModels([]);
      setGatewayModelsError(null);
      return;
    }
    let cancelled = false;
    const loadModels = async () => {
      let configSnapshot: GatewayConfigSnapshot | null = null;
      try {
        configSnapshot = await client.call<GatewayConfigSnapshot>("config.get", {});
      } catch (err) {
        logger.error("Failed to load gateway config.", err);
      }
      try {
        const result = await client.call<{ models: GatewayModelChoice[] }>(
          "models.list",
          {}
        );
        if (cancelled) return;
        const catalog = Array.isArray(result.models) ? result.models : [];
        const allowedKeys = buildAllowedModelKeys(configSnapshot);
        if (allowedKeys.length === 0) {
          setGatewayModels(catalog);
          setGatewayModelsError(null);
          return;
        }
        const filtered = catalog.filter((entry) =>
          allowedKeys.includes(`${entry.provider}/${entry.id}`)
        );
        const filteredKeys = new Set(
          filtered.map((entry) => `${entry.provider}/${entry.id}`)
        );
        const extras: GatewayModelChoice[] = [];
        for (const key of allowedKeys) {
          if (filteredKeys.has(key)) continue;
          const [provider, id] = key.split("/");
          if (!provider || !id) continue;
          extras.push({ provider, id, name: key });
        }
        setGatewayModels([...filtered, ...extras]);
        setGatewayModelsError(null);
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : "Failed to load models.";
        setGatewayModelsError(message);
        setGatewayModels([]);
        logger.error("Failed to load gateway models.", err);
      }
    };
    void loadModels();
    return () => {
      cancelled = true;
    };
  }, [buildAllowedModelKeys, client, status]);

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setViewportSize({ width, height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch("/api/models", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { models: GatewayModelChoice[] };
        if (cancelled) return;
        setStaticModels(Array.isArray(data.models) ? data.models : []);
      } catch {
        // Static catalog is best-effort; gateway models are the primary source.
      }
    };
    void load();
    return () => { cancelled = true; };
  }, []);

  const mergedModels = useMemo(() => {
    if (gatewayModels.length > 0) {
      const gatewayKeys = new Set(
        gatewayModels.map((m) => `${m.provider}/${m.id}`)
      );
      const extras = staticModels.filter(
        (m) => !gatewayKeys.has(`${m.provider}/${m.id}`)
      );
      return [...gatewayModels, ...extras];
    }
    return staticModels;
  }, [gatewayModels, staticModels]);

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    writeViewMode(mode);
  }, []);

  const resolveModelsForTile = useCallback(
    (tile: { clawMeta?: { gatewayPort: number; gatewayToken?: string | null } | null }): GatewayModelChoice[] => {
      const perTile = getModelsForTile(tile);
      if (perTile !== null) return perTile;
      // Trigger async load for this tile's gateway if not yet loaded
      loadModelsForTile(tile, client);
      return mergedModels;
    },
    [client, getModelsForTile, loadModelsForTile, mergedModels]
  );

  const handleNewAgent = useCallback(async () => {
    if (!project) return;
    const name = createRandomAgentName();
    const result = await createTile(project.id, name, "coding");
    if (!result) return;

    const nextPosition = computeNewTilePosition(result.tile.size);
    dispatch({
      type: "updateTile",
      projectId: project.id,
      tileId: result.tile.id,
      patch: { position: nextPosition },
    });
    dispatch({ type: "selectTile", tileId: result.tile.id });
  }, [computeNewTilePosition, createTile, dispatch, project]);

  const loadTileHistory = useCallback(
    async (projectId: string, tileId: string) => {
      const currentProject = stateRef.current.projects.find(
        (entry) => entry.id === projectId
      );
      const tile = currentProject?.tiles.find((entry) => entry.id === tileId);
      const sessionKey = tile?.sessionKey?.trim();
      if (!tile || !sessionKey) return;
      if (historyInFlightRef.current.has(sessionKey)) return;

      historyInFlightRef.current.add(sessionKey);
      const tileClient = getClientForTile(tile, client);
      try {
        const result = await tileClient.call<ChatHistoryResult>("chat.history", {
          sessionKey,
          limit: 200,
        });
        const { lines, lastAssistant, lastRole } = buildHistoryLines(
          result.messages ?? []
        );
        if (lines.length === 0) return;
        const currentLines = tile.outputLines;
        const mergedLines = mergeHistoryWithPending(lines, currentLines);
        const isSame =
          mergedLines.length === currentLines.length &&
          mergedLines.every((line, index) => line === currentLines[index]);
        if (isSame) {
          if (!tile.runId && tile.status === "running" && lastRole === "assistant") {
            dispatch({
              type: "updateTile",
              projectId,
              tileId,
              patch: { status: "idle", runId: null, streamText: null, thinkingTrace: null },
            });
          }
          return;
        }
        const patch: Partial<AgentTile> = {
          outputLines: mergedLines,
          lastResult: lastAssistant ?? null,
        };
        if (!tile.runId && tile.status === "running" && lastRole === "assistant") {
          patch.status = "idle";
          patch.runId = null;
          patch.streamText = null;
          patch.thinkingTrace = null;
        }
        dispatch({
          type: "updateTile",
          projectId,
          tileId,
          patch,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to load chat history.";
        console.error(msg);
      } finally {
        historyInFlightRef.current.delete(sessionKey);
      }
    },
    [client, dispatch, getClientForTile]
  );

  const startHistoryPolling = useCallback(
    (projectId: string, tileId: string) => {
      const pollKey = `${projectId}:${tileId}`;
      const existing = historyPollsRef.current.get(pollKey);
      if (existing) {
        window.clearTimeout(existing);
        historyPollsRef.current.delete(pollKey);
      }

      let attempts = 0;
      const maxAttempts = 40;
      const poll = async () => {
        historyPollsRef.current.delete(pollKey);
        attempts += 1;
        await loadTileHistory(projectId, tileId);
        const currentProject = stateRef.current.projects.find(
          (entry) => entry.id === projectId
        );
        const tile = currentProject?.tiles.find((entry) => entry.id === tileId);
        if (!tile || tile.status !== "running") {
          return;
        }
        if (attempts >= maxAttempts) {
          return;
        }
        const timeoutId = window.setTimeout(poll, 1000);
        historyPollsRef.current.set(pollKey, timeoutId);
      };

      const timeoutId = window.setTimeout(poll, 1000);
      historyPollsRef.current.set(pollKey, timeoutId);
    },
    [loadTileHistory]
  );

  const handleSend = useCallback(
    async (tileId: string, sessionKey: string, message: string) => {
      if (!project) return;
      const trimmed = message.trim();
      if (!trimmed) return;
      const isResetCommand = /^\/(reset|new)(\s|$)/i.test(trimmed);
      const runId = crypto.randomUUID();
      const tile = project.tiles.find((entry) => entry.id === tileId);
      if (!tile) {
        dispatch({
          type: "appendOutput",
          projectId: project.id,
          tileId,
          line: "Error: Tile not found.",
        });
        return;
      }
      if (isResetCommand) {
        dispatch({
          type: "updateTile",
          projectId: project.id,
          tileId,
          patch: { outputLines: [], streamText: null, thinkingTrace: null, lastResult: null },
        });
      }
      dispatch({
        type: "updateTile",
        projectId: project.id,
        tileId,
        patch: { status: "running", runId, streamText: "", thinkingTrace: null, draft: "" },
      });
      dispatch({
        type: "appendOutput",
        projectId: project.id,
        tileId,
        line: `> ${trimmed}`,
      });
      try {
        if (!sessionKey) {
          throw new Error("Missing session key for tile.");
        }
        const tileClient = getClientForTile(tile, client);
        if (!tile.sessionSettingsSynced) {
          await tileClient.call("sessions.patch", {
            key: sessionKey,
            model: tile.model ?? null,
            thinkingLevel: tile.thinkingLevel ?? null,
          });
          dispatch({
            type: "updateTile",
            projectId: project.id,
            tileId,
            patch: { sessionSettingsSynced: true },
          });
        }
        // Auto-move assigned "todo" tasks to "in_progress" when messaging an agent
        const todoTasks = project.taskBoard?.tasks.filter(
          (t) => t.assignedTileIds.includes(tileId) && t.status === "todo"
        ) ?? [];
        for (const task of todoTasks) {
          dispatch({
            type: "updateTask",
            projectId: project.id,
            taskId: task.id,
            patch: { status: "in_progress", startedAt: Date.now() },
          });
        }

        await tileClient.call("chat.send", {
          sessionKey,
          message: buildProjectMessage(project, tileId, trimmed, protocolPrompt),
          deliver: false,
          idempotencyKey: runId,
        });
        startHistoryPolling(project.id, tileId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Gateway error";
        dispatch({
          type: "updateTile",
          projectId: project.id,
          tileId,
          patch: { status: "error", runId: null, streamText: null, thinkingTrace: null },
        });
        dispatch({
          type: "appendOutput",
          projectId: project.id,
          tileId,
          line: `Error: ${msg}`,
        });
      }
    },
    [client, dispatch, getClientForTile, project, startHistoryPolling]
  );

  useEffect(() => {
    const polls = historyPollsRef.current;
    return () => {
      for (const timeoutId of polls.values()) {
        window.clearTimeout(timeoutId);
      }
      polls.clear();
    };
  }, []);

  useEffect(() => {
    if (status !== "connected") return;
    if (!project) return;
    const tilesToLoad = project.tiles.filter(
      (tile) => tile.outputLines.length === 0 && tile.sessionKey?.trim()
    );
    if (tilesToLoad.length === 0) return;
    let cancelled = false;
    const loadHistory = async () => {
      for (const tile of tilesToLoad) {
        if (cancelled) return;
        await loadTileHistory(project.id, tile.id);
      }
    };
    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [loadTileHistory, project, status]);

  const handleModelChange = useCallback(
    async (tileId: string, sessionKey: string, value: string | null) => {
      if (!project) return;
      const tile = project.tiles.find((t) => t.id === tileId);
      const tileClient = tile ? getClientForTile(tile, client) : client;
      dispatch({
        type: "updateTile",
        projectId: project.id,
        tileId,
        patch: { model: value, sessionSettingsSynced: false },
      });
      try {
        await tileClient.call("sessions.patch", {
          key: sessionKey,
          model: value ?? null,
        });
        dispatch({
          type: "updateTile",
          projectId: project.id,
          tileId,
          patch: { sessionSettingsSynced: true },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to set model.";
        dispatch({
          type: "appendOutput",
          projectId: project.id,
          tileId,
          line: `Model update failed: ${msg}`,
        });
      }
    },
    [client, dispatch, getClientForTile, project]
  );

  const handleThinkingChange = useCallback(
    async (tileId: string, sessionKey: string, value: string | null) => {
      if (!project) return;
      const tile = project.tiles.find((t) => t.id === tileId);
      const tileClient = tile ? getClientForTile(tile, client) : client;
      dispatch({
        type: "updateTile",
        projectId: project.id,
        tileId,
        patch: { thinkingLevel: value, sessionSettingsSynced: false },
      });
      try {
        await tileClient.call("sessions.patch", {
          key: sessionKey,
          thinkingLevel: value ?? null,
        });
        dispatch({
          type: "updateTile",
          projectId: project.id,
          tileId,
          patch: { sessionSettingsSynced: true },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to set thinking level.";
        dispatch({
          type: "appendOutput",
          projectId: project.id,
          tileId,
          line: `Thinking update failed: ${msg}`,
        });
      }
    },
    [client, dispatch, getClientForTile, project]
  );

  const handleGatewayChatEvent = useCallback((event: EventFrame) => {
    if (event.event !== "chat") return;
    const payload = event.payload as ChatEventPayload | undefined;
    if (!payload?.sessionKey) return;
    const projects = stateRef.current.projects;
    const match = findTileBySessionKey(projects, payload.sessionKey);
    if (!match) return;

    const matchedProject = projects.find((entry) => entry.id === match.projectId);
    const tile = matchedProject?.tiles.find((entry) => entry.id === match.tileId);
    const role =
      payload.message && typeof payload.message === "object"
        ? (payload.message as Record<string, unknown>).role
        : null;
    if (role === "user") {
      return;
    }
    const nextTextRaw = extractText(payload.message);
    const nextText = nextTextRaw ? stripUiMetadata(nextTextRaw) : null;
    const nextThinking = extractThinking(payload.message);
    if (payload.state === "delta") {
      if (typeof nextTextRaw === "string" && UI_METADATA_PREFIX_RE.test(nextTextRaw.trim())) {
        return;
      }
      if (nextThinking) {
        dispatch({
          type: "updateTile",
          projectId: match.projectId,
          tileId: match.tileId,
          patch: { thinkingTrace: nextThinking, status: "running" },
        });
      }
      if (typeof nextText === "string") {
        dispatch({
          type: "setStream",
          projectId: match.projectId,
          tileId: match.tileId,
          value: nextText,
        });
        dispatch({
          type: "updateTile",
          projectId: match.projectId,
          tileId: match.tileId,
          patch: { status: "running" },
        });
      }
      return;
    }

    if (payload.state === "final") {
      const thinkingText = nextThinking ?? tile?.thinkingTrace ?? null;
      const thinkingLine = thinkingText ? formatThinkingMarkdown(thinkingText) : "";
      if (thinkingLine) {
        dispatch({
          type: "appendOutput",
          projectId: match.projectId,
          tileId: match.tileId,
          line: thinkingLine,
        });
      }
      if (typeof nextText === "string") {
        dispatch({
          type: "appendOutput",
          projectId: match.projectId,
          tileId: match.tileId,
          line: nextText,
        });
        dispatch({
          type: "updateTile",
          projectId: match.projectId,
          tileId: match.tileId,
          patch: { lastResult: nextText },
        });
      }
      dispatch({
        type: "updateTile",
        projectId: match.projectId,
        tileId: match.tileId,
        patch: { streamText: null, thinkingTrace: null },
      });

      // Auto-move tasks to "done" when agent signals TASK_DONE[title]
      if (typeof nextText === "string" && nextText.includes("TASK_DONE[")) {
        const doneRe = /TASK_DONE\[([^\]]+)\]/gi;
        let doneMatch;
        while ((doneMatch = doneRe.exec(nextText)) !== null) {
          const doneTitle = doneMatch[1].trim().toLowerCase();
          const matchedProj = projects.find((p) => p.id === match.projectId);
          const board = matchedProj?.taskBoard;
          if (board) {
            const doneTask = board.tasks.find(
              (t) =>
                t.assignedTileIds.includes(match.tileId) &&
                t.status !== "done" &&
                t.status !== "cancelled" &&
                t.title.trim().toLowerCase().includes(doneTitle)
            );
            if (doneTask) {
              dispatch({
                type: "updateTask",
                projectId: match.projectId,
                taskId: doneTask.id,
                patch: { status: "done", completedAt: Date.now() },
              });
            }
          }
        }
      }

      // Detect whether this is a question for comment/notification logic
      const QUESTION_WORDS_RE = /^(should|can|could|would|how|what|where|when|why|which|do|does|is|are|shall)\b/i;
      const trimmedEnd = typeof nextText === "string" ? nextText.trimEnd() : "";
      const isQuestion = trimmedEnd.length > 0 && (trimmedEnd.endsWith("?") || QUESTION_WORDS_RE.test(trimmedEnd));

      // Auto-clear unread agent comments when agent sends a non-question response
      // (indicates the user's reply was processed, so the question badge can clear)
      if (typeof nextText === "string" && !isQuestion) {
        const matchedProj = projects.find((p) => p.id === match.projectId);
        const board = matchedProj?.taskBoard;
        if (board) {
          for (const task of board.tasks) {
            if (!task.assignedTileIds.includes(match.tileId)) continue;
            const hasUnread = task.comments?.some(
              (c) => c.authorTileId === match.tileId && !c.read
            );
            if (hasUnread) {
              dispatch({
                type: "updateTask",
                projectId: match.projectId,
                taskId: task.id,
                patch: {
                  comments: task.comments!.map((c) =>
                    c.authorTileId === match.tileId && !c.read ? { ...c, read: true } : c
                  ),
                },
              });
            }
          }
        }
      }

      // Auto-create comment on assigned tasks when agent asks a question
      if (typeof nextText === "string" && nextText.length > 0 && isQuestion) {
        const matchedProj = projects.find((p) => p.id === match.projectId);
        const board = matchedProj?.taskBoard;
        if (board) {
          const agentTile = matchedProj?.tiles.find((t) => t.id === match.tileId);
          const targetTask =
            board.tasks.find(
              (t) => t.assignedTileIds.includes(match.tileId) && t.status === "in_progress"
            ) ??
            board.tasks.find((t) => t.assignedTileIds.includes(match.tileId));
          if (targetTask) {
            const commentText = trimmedEnd.length > 200 ? trimmedEnd.slice(0, 197) + "..." : trimmedEnd;
            const comment: TaskComment = {
              id: crypto.randomUUID(),
              authorTileId: match.tileId,
              authorName: agentTile?.name ?? "Agent",
              text: commentText,
              createdAt: Date.now(),
              read: false,
            };
            const existing = targetTask.comments ?? [];
            dispatch({
              type: "updateTask",
              projectId: match.projectId,
              taskId: targetTask.id,
              patch: { comments: [...existing, comment] },
            });

            // Send Telegram notification via the agent's own gateway (fire-and-forget)
            if (agentTile) {
              const tileClient = getClientForTile(agentTile, client);
              const cacheKey = agentTile.clawMeta?.gatewayPort
                ? String(agentTile.clawMeta.gatewayPort)
                : "default";
              void (async () => {
                try {
                  let chatId = telegramChatIdCacheRef.current.get(cacheKey);
                  if (chatId === undefined) {
                    const cfg = await tileClient.call<{
                      config?: { channels?: { telegram?: { allowFrom?: (string | number)[] } } };
                    }>("config.get", {});
                    const allowFrom = cfg?.config?.channels?.telegram?.allowFrom;
                    if (Array.isArray(allowFrom) && allowFrom.length > 0) {
                      chatId = String(allowFrom[0]);
                      telegramChatIdCacheRef.current.set(cacheKey, chatId);
                    }
                  }
                  if (chatId) {
                    const agentName = agentTile.name ?? "Agent";
                    const taskTitle = targetTask.title;
                    await tileClient.call("send", {
                      channel: "telegram",
                      to: chatId,
                      text: `\u{1F4AC} ${agentName} asks about "${taskTitle}":\n\n${commentText}`,
                    });
                  }
                } catch {
                  // Telegram notification is best-effort
                }
              })();
            }
          }
        }
      }
      return;
    }

    if (payload.state === "aborted") {
      dispatch({
        type: "appendOutput",
        projectId: match.projectId,
        tileId: match.tileId,
        line: "Run aborted.",
      });
      dispatch({
        type: "updateTile",
        projectId: match.projectId,
        tileId: match.tileId,
        patch: { streamText: null, thinkingTrace: null },
      });
      return;
    }

    if (payload.state === "error") {
      dispatch({
        type: "appendOutput",
        projectId: match.projectId,
        tileId: match.tileId,
        line: payload.errorMessage ? `Error: ${payload.errorMessage}` : "Run error.",
      });
      dispatch({
        type: "updateTile",
        projectId: match.projectId,
        tileId: match.tileId,
        patch: { streamText: null, thinkingTrace: null },
      });
    }
  }, [client, dispatch, getClientForTile]);

  const handleGatewayAgentEvent = useCallback((event: EventFrame) => {
    if (event.event !== "agent") return;
    const payload = event.payload as AgentEventPayload | undefined;
    if (!payload?.runId) return;
    const projects = stateRef.current.projects;
    const directMatch = payload.sessionKey
      ? findTileBySessionKey(projects, payload.sessionKey)
      : null;
    const match = directMatch ?? findTileByRunId(projects, payload.runId);
    if (!match) return;
    if (payload.stream !== "lifecycle") return;
    const matchedProject = projects.find((entry) => entry.id === match.projectId);
    const tile = matchedProject?.tiles.find((entry) => entry.id === match.tileId);
    if (!tile) return;
    const phase = typeof payload.data?.phase === "string" ? payload.data.phase : "";
    if (phase === "start") {
      dispatch({
        type: "updateTile",
        projectId: match.projectId,
        tileId: match.tileId,
        patch: { status: "running", runId: payload.runId },
      });
      return;
    }
    if (phase === "end") {
      if (tile.runId && tile.runId !== payload.runId) return;
      dispatch({
        type: "updateTile",
        projectId: match.projectId,
        tileId: match.tileId,
        patch: { status: "idle", runId: null, streamText: null, thinkingTrace: null },
      });
      return;
    }
    if (phase === "error") {
      if (tile.runId && tile.runId !== payload.runId) return;
      dispatch({
        type: "updateTile",
        projectId: match.projectId,
        tileId: match.tileId,
        patch: { status: "error", runId: null, streamText: null, thinkingTrace: null },
      });
    }
  }, [dispatch]);

  // Subscribe default gateway client to events
  useEffect(() => client.onEvent(handleGatewayChatEvent), [client, handleGatewayChatEvent]);
  useEffect(() => client.onEvent(handleGatewayAgentEvent), [client, handleGatewayAgentEvent]);

  // Subscribe per-agent pool clients to events
  useEffect(() => pool.onEvent(handleGatewayChatEvent), [pool, handleGatewayChatEvent]);
  useEffect(() => pool.onEvent(handleGatewayAgentEvent), [pool, handleGatewayAgentEvent]);

  // Zoom controls are available in the bottom-right of the canvas.

  const handleProjectCreate = useCallback(async () => {
    if (!projectName.trim()) {
      setProjectWarnings(["Workspace name is required."]);
      return;
    }
    const result = await createOrOpenProject({ name: projectName.trim() });
    if (!result) return;
    setProjectWarnings(result.warnings);
    setProjectName("");
    setShowProjectForm(false);
  }, [createOrOpenProject, projectName]);

  const handleProjectOpen = useCallback(async () => {
    if (!projectPath.trim()) {
      setOpenProjectWarnings(["Workspace path is required."]);
      return;
    }
    const result = await createOrOpenProject({ path: projectPath.trim() });
    if (!result) return;
    setOpenProjectWarnings(result.warnings);
    setProjectPath("");
    setShowOpenProjectForm(false);
  }, [createOrOpenProject, projectPath]);

  const handleProjectDelete = useCallback(async () => {
    if (!project) return;
    const expected = `DELETE ${project.name}`;
    const confirmation = window.prompt(
      `Type "${expected}" to confirm workspace deletion.`
    );
    if (confirmation === null) return; // user pressed Cancel
    if (confirmation.trim().toUpperCase() !== expected.toUpperCase()) {
      window.alert(
        `Deletion cancelled — confirmation text didn't match.\n\nExpected: ${expected}\nYou typed: ${confirmation}`
      );
      return;
    }
    const result = await deleteProject(project.id);
    if (result?.warnings.length) {
      window.alert(result.warnings.join("\n"));
    }
  }, [deleteProject, project]);

  const handleCreateDiscordChannel = useCallback(async () => {
    if (!project) return;
    if (!state.selectedTileId) {
      window.alert("Select an agent tile first.");
      return;
    }
    const tile = project.tiles.find((entry) => entry.id === state.selectedTileId);
    if (!tile) {
      window.alert("Selected agent not found.");
      return;
    }
    try {
      const result = await createProjectDiscordChannel(project.id, {
        agentId: tile.agentId,
        agentName: tile.name,
      });
      const notice = `Created Discord channel #${result.channelName} for ${tile.name}.`;
      if (result.warnings.length) {
        window.alert(`${notice}\n${result.warnings.join("\n")}`);
      } else {
        window.alert(notice);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to create Discord channel.";
      window.alert(message);
    }
  }, [project, state.selectedTileId]);

  const handleTileDelete = useCallback(
    async (tileId: string) => {
      if (!project) return;
      const result = await deleteTile(project.id, tileId);
      if (result?.warnings.length) {
        window.alert(result.warnings.join("\n"));
      }
    },
    [deleteTile, project]
  );

  const handleAvatarShuffle = useCallback(
    async (tileId: string) => {
      if (!project) return;
      const avatarSeed = crypto.randomUUID();
      const result = await updateTile(project.id, tileId, { avatarSeed });
      if (!result) return;
      if ("error" in result) {
        window.alert(result.error);
        return;
      }
      if (result.warnings.length > 0) {
        window.alert(result.warnings.join("\n"));
      }
    },
    [project, updateTile]
  );

  const handleNameShuffle = useCallback(
    async (tileId: string) => {
      if (!project) return;
      const name = createRandomAgentName();
      const result = await renameTile(project.id, tileId, normalizeAgentName(name));
      if (!result) return;
      if ("error" in result) {
        window.alert(result.error);
        return;
      }
      if (result.warnings.length > 0) {
        window.alert(result.warnings.join("\n"));
      }
    },
    [project, renameTile]
  );

  const handleParentChange = useCallback(
    async (tileId: string, parentId: string | null) => {
      if (!project) return;
      dispatch({
        type: "updateTile",
        projectId: project.id,
        tileId,
        patch: { parentId },
      });
      try {
        const result = await updateProjectTileParent(project.id, tileId, parentId);
        if (result.warnings.length > 0) {
          window.alert(result.warnings.join("\n"));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to update parent.";
        dispatch({
          type: "appendOutput",
          projectId: project.id,
          tileId,
          line: `Parent update failed: ${msg}`,
        });
      }
    },
    [dispatch, project]
  );

  const handleTileReorder = useCallback(
    async (tileId: string, sortOrder: number) => {
      if (!project) return;
      const tile = project.tiles.find((t) => t.id === tileId);
      const prevSortOrder = tile?.sortOrder ?? null;
      dispatch({
        type: "updateTile",
        projectId: project.id,
        tileId,
        patch: { sortOrder },
      });
      try {
        await updateProjectTile(project.id, tileId, { sortOrder });
      } catch {
        dispatch({
          type: "updateTile",
          projectId: project.id,
          tileId,
          patch: { sortOrder: prevSortOrder },
        });
      }
    },
    [dispatch, project]
  );

  const handleTileReparent = useCallback(
    async (tileId: string, parentId: string | null, sortOrder: number) => {
      if (!project) return;
      const tile = project.tiles.find((t) => t.id === tileId);
      const prevParentId = tile?.parentId ?? null;
      const prevSortOrder = tile?.sortOrder ?? null;
      dispatch({
        type: "updateTile",
        projectId: project.id,
        tileId,
        patch: { parentId, sortOrder },
      });
      try {
        await updateProjectTile(project.id, tileId, { parentId, sortOrder });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to reparent.";
        dispatch({
          type: "updateTile",
          projectId: project.id,
          tileId,
          patch: { parentId: prevParentId, sortOrder: prevSortOrder },
        });
        dispatch({
          type: "appendOutput",
          projectId: project.id,
          tileId,
          line: `Reparent failed: ${msg}`,
        });
      }
    },
    [dispatch, project]
  );

  const handleLockToggle = useCallback(
    async (tileId: string, locked: boolean) => {
      if (!project) return;
      const result = await updateTile(project.id, tileId, { locked });
      if (!result) return;
      if ("error" in result) {
        window.alert(result.error);
      }
    },
    [project, updateTile]
  );

  const handleTelegramTokenSave = useCallback(
    async (tileId: string, token: string | null): Promise<boolean> => {
      if (!project) return false;
      const result = await updateTile(project.id, tileId, { telegramBotToken: token });
      if (!result) return false;
      if ("error" in result) {
        window.alert(result.error);
        return false;
      }
      return true;
    },
    [project, updateTile]
  );

  const handleAvatarImageChange = useCallback(
    (tileId: string, url: string | null) => {
      if (!project) return;
      dispatch({
        type: "updateTile",
        projectId: project.id,
        tileId,
        patch: { avatarImageUrl: url },
      });
    },
    [dispatch, project]
  );

  const handleImportAgent = useCallback(async () => {
    if (!project) return;
    setShowImportDialog(true);
    setImportLoading(true);
    try {
      const result = await discoverClawBuilderAgents();
      setDiscoveredAgents(result.agents);
      setAgentPresets(result.presets ?? []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to discover agents.";
      window.alert(msg);
      setDiscoveredAgents([]);
      setAgentPresets([]);
    } finally {
      setImportLoading(false);
    }
  }, [project]);

  const handleImportAgentSelect = useCallback(
    async (agent: DiscoveredAgent) => {
      if (!project) return;
      const moltyTile = project.tiles.find((t) => t.role === "overseer");
      const parentTileId = moltyTile?.id ?? null;
      try {
        const result = await importClawBuilderAgent(
          project.id,
          agent,
          parentTileId
        );
        dispatch({ type: "loadStore", store: result.store });
        setShowImportDialog(false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to import agent.";
        window.alert(msg);
      }
    },
    [dispatch, project]
  );

  const handleDeployPreset = useCallback(
    async (preset: AgentPreset) => {
      if (!project) return;
      const moltyTile = project.tiles.find((t) => t.role === "overseer");
      const parentTileId = moltyTile?.id ?? null;
      try {
        const deployResult = await deployClawBuilderAgent(project.id, {
          name: preset.name,
          slug: preset.id,
          parentTileId,
        });
        const agent: DiscoveredAgent = {
          slug: deployResult.slug,
          profileName: preset.name,
          stateDir: deployResult.clawMeta.stateDir,
          gatewayPort: deployResult.clawMeta.gatewayPort,
          gatewayToken: deployResult.clawMeta.gatewayToken ?? null,
          serviceName: deployResult.clawMeta.serviceName ?? null,
          hasSoulFile: true,
        };
        const importResult = await importClawBuilderAgent(
          project.id,
          agent,
          parentTileId
        );
        dispatch({ type: "loadStore", store: importResult.store });
        setShowImportDialog(false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to deploy agent.";
        window.alert(msg);
      }
    },
    [dispatch, project]
  );

  const handleImportExternal = useCallback(async () => {
    if (!project) return;
    const name = externalName.trim();
    const port = parseInt(externalPort, 10);
    if (!name) { window.alert("Agent name is required."); return; }
    if (!port || port <= 0) { window.alert("A valid gateway port is required."); return; }
    const moltyTile = project.tiles.find((t) => t.role === "overseer");
    const parentTileId = moltyTile?.id ?? null;
    try {
      const res = await fetch(`/api/projects/${project.id}/tiles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          role: "coding" as const,
          parentId: parentTileId,
          source: "external" as const,
          gatewayPort: port,
          gatewayToken: externalToken.trim() || null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`);
      }
      const result = (await res.json()) as ProjectTileCreateResult;
      dispatch({ type: "loadStore", store: result.store });
      setExternalName("");
      setExternalPort("");
      setExternalToken("");
      setShowImportDialog(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to add external agent.";
      window.alert(msg);
    }
  }, [dispatch, externalName, externalPort, externalToken, project]);

  // Auto-import clawbuilder agents with SOUL.md that aren't already in the project
  const autoImportDoneRef = useRef(false);
  useEffect(() => {
    if (!project) return;
    if (state.loading) return;
    if (autoImportDoneRef.current) return;
    autoImportDoneRef.current = true;

    const existingSlugs = new Set(
      project.tiles
        .filter((t) => t.source === "clawbuilder" && t.clawMeta?.profileSlug)
        .map((t) => t.clawMeta!.profileSlug)
    );

    void (async () => {
      try {
        const result = await discoverClawBuilderAgents();
        const toImport = result.agents.filter(
          (agent) => agent.hasSoulFile && !existingSlugs.has(agent.slug)
        );
        if (toImport.length === 0) return;

        const moltyTile = project.tiles.find((t) => t.role === "overseer");
        const parentTileId = moltyTile?.id ?? null;

        for (const agent of toImport) {
          try {
            const importResult = await importClawBuilderAgent(
              project.id,
              agent,
              parentTileId
            );
            dispatch({ type: "loadStore", store: importResult.store });
          } catch (err) {
            logger.warn(
              `Auto-import of ${agent.slug} failed: ${err instanceof Error ? err.message : "unknown"}`
            );
          }
        }
      } catch {
        // Auto-import is best-effort; manual import dialog still available
      }
    })();
  }, [dispatch, project, state.loading]);

  const handleWorkflowAssign = useCallback(
    async (tileId: string, workflowId: string) => {
      if (!project) return;
      const tile = project.tiles.find((t) => t.id === tileId);
      if (!tile) return;
      const current = tile.n8nWorkflowIds ?? [];
      if (current.includes(workflowId)) return;
      const next = [...current, workflowId];
      dispatch({
        type: "updateTile",
        projectId: project.id,
        tileId,
        patch: { n8nWorkflowIds: next },
      });
      try {
        await updateProjectTile(project.id, tileId, { n8nWorkflowIds: next });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to assign workflow.";
        dispatch({
          type: "updateTile",
          projectId: project.id,
          tileId,
          patch: { n8nWorkflowIds: current },
        });
        window.alert(msg);
      }
    },
    [dispatch, project]
  );

  const handleWorkflowUnassign = useCallback(
    async (tileId: string, workflowId: string) => {
      if (!project) return;
      const tile = project.tiles.find((t) => t.id === tileId);
      if (!tile) return;
      const current = tile.n8nWorkflowIds ?? [];
      const next = current.filter((id) => id !== workflowId);
      dispatch({
        type: "updateTile",
        projectId: project.id,
        tileId,
        patch: { n8nWorkflowIds: next },
      });
      try {
        await updateProjectTile(project.id, tileId, { n8nWorkflowIds: next });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to unassign workflow.";
        dispatch({
          type: "updateTile",
          projectId: project.id,
          tileId,
          patch: { n8nWorkflowIds: current },
        });
        window.alert(msg);
      }
    },
    [dispatch, project]
  );

  // --- SCRUM-MCP health polling ---
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      const ok = await checkScrumHealth();
      if (!cancelled) setScrumConnected(ok);
    };
    void poll();
    const interval = setInterval(poll, 15000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  // --- Mission Control protocol loading ---
  useEffect(() => {
    if (!project?.id) { setProtocolPrompt(""); return; }
    let cancelled = false;
    fetch(`/api/projects/${project.id}/protocol`)
      .then((res) => (res.ok ? res.text() : ""))
      .then((text) => { if (!cancelled) setProtocolPrompt(text); })
      .catch(() => { if (!cancelled) setProtocolPrompt(""); });
    return () => { cancelled = true; };
  }, [project?.id]);

  // --- Task Board handlers ---
  const handleCreateTaskBoard = useCallback(() => {
    if (!project) return;
    if (project.taskBoard) return;
    const board = {
      id: crypto.randomUUID(),
      teamName: project.name,
      position: { x: -300, y: 100 },
      size: { width: 560, height: 400 },
      tasks: [],
    };
    dispatch({ type: "setTaskBoard", projectId: project.id, board });
  }, [dispatch, project]);

  const handleDeleteTaskBoard = useCallback(() => {
    if (!project) return;
    if (!window.confirm("Delete the task board? Tasks will be lost.")) return;
    dispatch({ type: "setTaskBoard", projectId: project.id, board: null });
  }, [dispatch, project]);

  const handleTeamNameChange = useCallback((name: string) => {
    if (!project) return;
    dispatch({ type: "updateTaskBoard", projectId: project.id, patch: { teamName: name } });
  }, [dispatch, project]);

  const handleTaskBoardMove = useCallback((position: { x: number; y: number }) => {
    if (!project) return;
    dispatch({ type: "updateTaskBoard", projectId: project.id, patch: { position } });
  }, [dispatch, project]);

  const handleAddTask = useCallback(() => {
    if (!project) return;
    const task: BoardTask = {
      id: crypto.randomUUID(),
      title: "New task",
      status: "todo",
      priority: "medium",
      assignedTileIds: [],
      labels: [],
      createdAt: Date.now(),
    };
    dispatch({ type: "addTask", projectId: project.id, task });
  }, [dispatch, project]);

  const handleUpdateTask = useCallback((taskId: string, patch: Partial<BoardTask>) => {
    if (!project) return;
    dispatch({ type: "updateTask", projectId: project.id, taskId, patch });

    const task = project.taskBoard?.tasks.find((t) => t.id === taskId);
    if (!task) return;

    // Best-effort SCRUM sync for status changes
    if (patch.status && scrumConnected) {
      void (async () => {
        try {
          if (task.scrumTaskId) {
            await updateScrumTaskStatus({
              taskId: task.scrumTaskId,
              status: patch.status!,
            });
          } else if (patch.status !== "backlog") {
            const assignedTile =
              task.assignedTileIds.length > 0
                ? project.tiles.find((t) => t.id === task.assignedTileIds[0])
                : null;
            const result = await createScrumTask({
              title: task.title,
              description: task.description,
              priority: task.priority,
              assignedAgent: assignedTile?.agentId,
            });
            if (result.ok && result.data?.id) {
              dispatch({
                type: "updateTask",
                projectId: project.id,
                taskId,
                patch: { scrumTaskId: result.data.id },
              });
            }
          }
        } catch {
          // SCRUM sync is best-effort
        }
      })();
    }

    // Best-effort Convex sync for status changes
    if (patch.status && task.convexTaskId) {
      void (async () => {
        try {
          // If approved from review, use the review mutation
          if (task.status === "review" && patch.status === "done") {
            await reviewConvexTask({
              id: task.convexTaskId as never,
              approved: true,
              reviewerId: "user",
            });
          } else if (task.status === "review" && patch.status === "in_progress") {
            await reviewConvexTask({
              id: task.convexTaskId as never,
              approved: false,
              reviewerId: "user",
              note: (patch as { reviewNote?: string }).reviewNote,
            });
          } else {
            await transitionConvexTask({
              id: task.convexTaskId as never,
              status: patch.status!,
            });
          }
        } catch {
          // Convex sync is best-effort
        }
      })();
    }

    // If task has no convexTaskId yet and status is moving past backlog, create in Convex
    if (patch.status && !task.convexTaskId && patch.status !== "backlog") {
      void (async () => {
        try {
          const assignedAgentIds = task.assignedTileIds
            .map((tid) => project.tiles.find((t) => t.id === tid)?.agentId)
            .filter((id): id is string => Boolean(id));
          const convexId = await createConvexTask({
            projectId: project.id,
            title: task.title,
            description: task.description,
            status: patch.status!,
            priority: task.priority,
            assignedAgentIds,
            labels: task.labels,
            createdBy: "user",
          });
          dispatch({
            type: "updateTask",
            projectId: project.id,
            taskId,
            patch: { convexTaskId: convexId },
          });
        } catch {
          // Convex create is best-effort
        }
      })();
    }
  }, [dispatch, project, scrumConnected, createConvexTask, transitionConvexTask, reviewConvexTask]);

  const handleRemoveTask = useCallback((taskId: string) => {
    if (!project) return;
    dispatch({ type: "removeTask", projectId: project.id, taskId });
  }, [dispatch, project]);

  // --- Scoped task handlers (for BoardView scope selector) ---
  const handleScopedAddTask = useCallback((task: BoardTask) => {
    if (!project) return;
    if (boardScope.type === "project") {
      dispatch({ type: "addTask", projectId: project.id, task });
    } else if (boardScope.type === "pod") {
      dispatch({ type: "addPodTask", projectId: project.id, podId: boardScope.podId, task });
    } else if (boardScope.type === "agent") {
      dispatch({ type: "addTileTask", projectId: project.id, tileId: boardScope.tileId, task });
    }
  }, [boardScope, dispatch, project]);

  const handleScopedUpdateTask = useCallback((taskId: string, patch: Partial<BoardTask>) => {
    if (!project) return;
    if (boardScope.type === "project") {
      dispatch({ type: "updateTask", projectId: project.id, taskId, patch });
    } else if (boardScope.type === "pod") {
      dispatch({ type: "updatePodTask", projectId: project.id, podId: boardScope.podId, taskId, patch });
    } else if (boardScope.type === "agent") {
      dispatch({ type: "updateTileTask", projectId: project.id, tileId: boardScope.tileId, taskId, patch });
    }
  }, [boardScope, dispatch, project]);

  const handleScopedRemoveTask = useCallback((taskId: string) => {
    if (!project) return;
    if (boardScope.type === "project") {
      dispatch({ type: "removeTask", projectId: project.id, taskId });
    } else if (boardScope.type === "pod") {
      dispatch({ type: "removePodTask", projectId: project.id, podId: boardScope.podId, taskId });
    } else if (boardScope.type === "agent") {
      dispatch({ type: "removeTileTask", projectId: project.id, tileId: boardScope.tileId, taskId });
    }
  }, [boardScope, dispatch, project]);

  const handleBoardScopeChange = useCallback((scope: BoardScope) => {
    setBoardScope(scope);
  }, []);

  const handleSaveEmailConfig = useCallback((config: ProjectEmailConfig) => {
    if (!project) return;
    dispatch({ type: "setEmailConfig", projectId: project.id, config });
    setShowEmailSettings(false);
  }, [dispatch, project]);

  const handleAddComment = useCallback((taskId: string, text: string) => {
    if (!project) return;
    const comment: TaskComment = {
      id: crypto.randomUUID(),
      authorTileId: null,
      authorName: "You",
      text,
      createdAt: Date.now(),
      read: true,
    };
    const task = project.taskBoard?.tasks.find((t) => t.id === taskId);
    const existing = task?.comments ?? [];
    dispatch({
      type: "updateTask",
      projectId: project.id,
      taskId,
      patch: { comments: [...existing, comment] },
    });

    // Dual-write to Convex: send as a message so @mentions auto-create notifications
    const mentions = extractMentions(text);
    if (mentions.length > 0) {
      sendConvexMessage({
        projectId: project.id,
        taskId,
        fromAgentId: "user",
        fromAgentName: "You",
        authorType: "user",
        content: text,
      }).catch((err) => logger.warn("Convex comment sync failed:", err));
    }
  }, [dispatch, project, sendConvexMessage]);

  const handleMarkCommentsRead = useCallback((taskId: string) => {
    if (!project) return;
    const task = project.taskBoard?.tasks.find((t) => t.id === taskId);
    const existing = task?.comments ?? [];
    if (existing.every((c) => c.read)) return;
    dispatch({
      type: "updateTask",
      projectId: project.id,
      taskId,
      patch: { comments: existing.map((c) => (c.read ? c : { ...c, read: true })) },
    });
  }, [dispatch, project]);

  // --- Sub-Project handlers ---
  const handleCreateSubProject = useCallback(async () => {
    if (!project) return;
    const name = subProjectName.trim();
    if (!name) return;
    try {
      const res = await fetch(`/api/projects/${project.id}/subprojects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) throw new Error("Failed to create sub-project.");
      const sp = (await res.json()) as SubProject;
      dispatch({ type: "addSubProject", projectId: project.id, subProject: sp });
      setSubProjectName("");
      setShowSubProjectForm(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed.";
      window.alert(msg);
    }
  }, [dispatch, project, subProjectName]);

  const handleSubProjectMove = useCallback((id: string, position: { x: number; y: number }) => {
    if (!project) return;
    dispatch({ type: "updateSubProject", projectId: project.id, subProjectId: id, patch: { position } });
  }, [dispatch, project]);

  const handleSubProjectNameChange = useCallback((id: string, name: string) => {
    if (!project) return;
    dispatch({ type: "updateSubProject", projectId: project.id, subProjectId: id, patch: { name } });
  }, [dispatch, project]);

  const handleDeleteSubProject = useCallback((id: string) => {
    if (!project) return;
    dispatch({ type: "removeSubProject", projectId: project.id, subProjectId: id });
  }, [dispatch, project]);

  // --- Agent Swapping ---
  const handleAgentSwap = useCallback((sourceId: string, targetId: string) => {
    if (!project) return;
    const source = project.tiles.find((t) => t.id === sourceId);
    const target = project.tiles.find((t) => t.id === targetId);
    if (!source || !target) return;
    if (!window.confirm(`Replace ${target.name} with a new ${source.name} instance?`)) return;
    dispatch({
      type: "updateTile",
      projectId: project.id,
      tileId: targetId,
      patch: {
        name: source.name,
        personaSlug: source.personaSlug ?? null,
      },
    });
  }, [dispatch, project]);

  // --- Pod handlers ---
  const handleCreatePod = useCallback(() => {
    if (!project) return;
    const existingPods = project.pods ?? [];
    const colorIndex = existingPods.length % POD_COLORS.length;
    const podSize = { width: 280, height: 120 }; // matches POD_NODE_SIZE in CanvasFlow
    const nextPosition = computeNewTilePosition(podSize);
    const pod: Pod = {
      id: crypto.randomUUID(),
      name: `Pod ${existingPods.length + 1}`,
      color: POD_COLORS[colorIndex],
      tileIds: [],
      assignedSubProjectId: null,
      position: nextPosition,
      createdAt: Date.now(),
    };
    dispatch({ type: "addPod", projectId: project.id, pod });
  }, [computeNewTilePosition, dispatch, project]);

  const handlePodMove = useCallback((podId: string, position: { x: number; y: number }) => {
    if (!project) return;
    dispatch({ type: "updatePod", projectId: project.id, podId, patch: { position } });
  }, [dispatch, project]);

  const handlePodNameChange = useCallback((podId: string, name: string) => {
    if (!project) return;
    dispatch({ type: "updatePod", projectId: project.id, podId, patch: { name } });
  }, [dispatch, project]);

  const handlePodColorChange = useCallback((podId: string, color: string) => {
    if (!project) return;
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return;
    dispatch({ type: "updatePod", projectId: project.id, podId, patch: { color } });
  }, [dispatch, project]);

  const handleDeletePod = useCallback((podId: string) => {
    if (!project) return;
    dispatch({ type: "removePod", projectId: project.id, podId });
  }, [dispatch, project]);

  const handlePodAssignSubProject = useCallback((podId: string, subProjectId: string | null) => {
    if (!project) return;
    dispatch({ type: "updatePod", projectId: project.id, podId, patch: { assignedSubProjectId: subProjectId } });
  }, [dispatch, project]);

  const handleAddTileToPod = useCallback((tileId: string, podId: string) => {
    if (!project) return;
    dispatch({ type: "addTileToPod", projectId: project.id, tileId, podId });
  }, [dispatch, project]);

  const handleRemoveTileFromPod = useCallback((tileId: string) => {
    if (!project) return;
    dispatch({ type: "removeTileFromPod", projectId: project.id, tileId });
  }, [dispatch, project]);

  const handleClearChat = useCallback((tileId: string) => {
    if (!project) return;
    dispatch({
      type: "updateTile",
      projectId: project.id,
      tileId,
      patch: { outputLines: [], streamText: null, thinkingTrace: null, lastResult: null },
    });
  }, [dispatch, project]);

  const selectedTile = state.selectedTileId
    ? tiles.find((t) => t.id === state.selectedTileId) ?? null
    : null;

  const isCanvasMode = viewMode === "canvas";

  // --- Build layout sections ---

  const headerNode = (
    <HeaderBar
      projects={state.projects.map((entry) => ({ id: entry.id, name: entry.name, tileCount: entry.tiles.length }))}
      activeProjectId={state.activeProjectId}
      status={status}
      reconnecting={reconnecting}
      gatewayUrl={gatewayUrl}
      scrumConnected={scrumConnected}
      canUndo={canUndo}
      canRedo={canRedo}
      hasTaskBoard={Boolean(project?.taskBoard)}
      viewMode={viewMode}
      onViewModeChange={handleViewModeChange}
      onCreateTaskBoard={handleCreateTaskBoard}
      onCreateSubProject={() => {
        setShowSubProjectForm((prev) => !prev);
        setSubProjectName("");
      }}
      onProjectChange={(id) => {
        dispatch({
          type: "setActiveProject",
          projectId: id.trim() ? id : null,
        });
        setBoardScope({ type: "project" });
      }}
      onCreateProject={() => {
        setProjectWarnings([]);
        setOpenProjectWarnings([]);
        setShowOpenProjectForm(false);
        setShowProjectForm((prev) => !prev);
      }}
      onOpenProject={() => {
        setProjectWarnings([]);
        setOpenProjectWarnings([]);
        setShowProjectForm(false);
        setShowOpenProjectForm((prev) => !prev);
      }}
      onDeleteProject={handleProjectDelete}
      onNewAgent={handleNewAgent}
      onImportAgent={handleImportAgent}
      onCreateDiscordChannel={handleCreateDiscordChannel}
      canCreateDiscordChannel={Boolean(project && project.tiles.length > 0)}
      onReconnect={() => void gatewayConnect()}
      onUndo={() => dispatch({ type: "undo" })}
      onRedo={() => dispatch({ type: "redo" })}
      onCreatePod={handleCreatePod}
      onEmailSettings={() => setShowEmailSettings(true)}
    />
  );

  const sidebarNode = isCanvasMode ? null : (
    <LeftSidebar
      tiles={tiles}
      pods={project?.pods ?? []}
      selectedTileId={state.selectedTileId}
      projectId={project?.id ?? null}
      onSelectTile={(id) => dispatch({ type: "selectTile", tileId: id })}
      renderActivity={project ? () => (
        <ActivityFeed projectId={project.id} onClose={() => {}} />
      ) : undefined}
      renderDocuments={project ? () => (
        <DocumentPanel projectId={project.id} onClose={() => {}} />
      ) : undefined}
      renderChat={project ? () => (
        <ChatPanel projectId={project.id} onClose={() => {}} />
      ) : undefined}
      renderNotifications={project ? () => (
        <NotificationDropdown projectId={project.id} onClose={() => {}} />
      ) : undefined}
    />
  );

  const canvasFlowNode = (
    <CanvasFlow
      tiles={tiles}
      projectId={project?.id ?? null}
      transform={state.canvas}
      viewportRef={viewportRef}
      selectedTileId={state.selectedTileId}
      canSend
      models={mergedModels}
      resolveModelsForTile={resolveModelsForTile}
      getStatusForTile={getStatusForTile}
      taskBoard={project?.taskBoard ?? null}
      subProjects={project?.subProjects ?? []}
      onTaskBoardMove={handleTaskBoardMove}
      onTeamNameChange={handleTeamNameChange}
      onAddTask={handleAddTask}
      onUpdateTask={handleUpdateTask}
      onRemoveTask={handleRemoveTask}
      onDeleteBoard={handleDeleteTaskBoard}
      onAddComment={handleAddComment}
      onMarkCommentsRead={handleMarkCommentsRead}
      onSubProjectMove={handleSubProjectMove}
      onSubProjectNameChange={handleSubProjectNameChange}
      onDeleteSubProject={handleDeleteSubProject}
      pods={project?.pods ?? []}
      onPodMove={handlePodMove}
      onPodNameChange={handlePodNameChange}
      onPodColorChange={handlePodColorChange}
      onDeletePod={handleDeletePod}
      onPodAssignSubProject={handlePodAssignSubProject}
      onAddTileToPod={handleAddTileToPod}
      onAgentSwap={handleAgentSwap}
      onSelectTile={(id) => dispatch({ type: "selectTile", tileId: id })}
      onMoveTile={(id, position) =>
        project
          ? dispatch({
              type: "updateTile",
              projectId: project.id,
              tileId: id,
              patch: { position },
            })
          : null
      }
      onResizeTile={(id, size) =>
        project
          ? dispatch({
              type: "updateTile",
              projectId: project.id,
              tileId: id,
              patch: {
                size: {
                  height: Math.min(
                    MAX_TILE_HEIGHT,
                    Math.max(size.height, MIN_TILE_SIZE.height)
                  ),
                  width: Math.max(size.width, MIN_TILE_SIZE.width),
                },
              },
            })
          : null
      }
      onDeleteTile={handleTileDelete}
      onRenameTile={(id, name) => {
        if (!project) return Promise.resolve(false);
        return renameTile(project.id, id, name).then((result) => {
          if (!result) return false;
          if ("error" in result) {
            window.alert(result.error);
            return false;
          }
          if (result.warnings.length > 0) {
            window.alert(result.warnings.join("\n"));
          }
          return true;
        });
      }}
      onDraftChange={(id, value) =>
        project
          ? dispatch({
              type: "updateTile",
              projectId: project.id,
              tileId: id,
              patch: { draft: value },
            })
          : null
      }
      onSend={handleSend}
      onModelChange={handleModelChange}
      onThinkingChange={handleThinkingChange}
      onAvatarShuffle={handleAvatarShuffle}
      onNameShuffle={handleNameShuffle}
      onParentChange={handleParentChange}
      onLockToggle={handleLockToggle}
      onTelegramTokenSave={handleTelegramTokenSave}
      onAvatarImageChange={handleAvatarImageChange}
      onWorkflowAssign={handleWorkflowAssign}
      onWorkflowUnassign={handleWorkflowUnassign}
      onClearChat={handleClearChat}
      onUpdateTransform={(patch) => dispatch({ type: "setCanvas", patch })}
    />
  );

  let mainNode: React.ReactNode;
  if (viewMode === "grid") {
    mainNode = (
      <GridView
        tiles={tiles}
        pods={project?.pods ?? []}
        selectedTileId={state.selectedTileId}
        onSelectTile={(id) => dispatch({ type: "selectTile", tileId: id })}
        onTileReorder={handleTileReorder}
        onTileReparent={handleTileReparent}
        getStatusForTile={getStatusForTile}
        onPodNameChange={handlePodNameChange}
        onPodColorChange={handlePodColorChange}
        onDeletePod={handleDeletePod}
        onAddTileToPod={handleAddTileToPod}
        onRemoveTileFromPod={handleRemoveTileFromPod}
      />
    );
  } else if (viewMode === "board") {
    mainNode = (
      <BoardView
        taskBoard={project?.taskBoard ?? null}
        tiles={tiles}
        pods={project?.pods ?? []}
        boardScope={boardScope}
        onBoardScopeChange={handleBoardScopeChange}
        onCreateTaskBoard={handleCreateTaskBoard}
        onUpdateTask={handleScopedUpdateTask}
        onAddTask={handleScopedAddTask}
        onRemoveTask={handleScopedRemoveTask}
      />
    );
  } else {
    mainNode = (
      <CanvasViewWrapper>
        {canvasFlowNode}
      </CanvasViewWrapper>
    );
  }

  const detailNode = !isCanvasMode && selectedTile ? (
    <AgentDetailPanel
      tile={selectedTile}
      projectId={project?.id ?? null}
      canSend
      models={resolveModelsForTile(selectedTile)}
      gatewayStatus={getStatusForTile(selectedTile)}
      allTiles={tiles.map((t) => ({ id: t.id, name: t.name }))}
      onClose={() => dispatch({ type: "selectTile", tileId: null })}
      onDelete={() => handleTileDelete(selectedTile.id)}
      onNameChange={(name) => {
        if (!project) return Promise.resolve(false);
        return renameTile(project.id, selectedTile.id, name).then((result) => {
          if (!result) return false;
          if ("error" in result) {
            window.alert(result.error);
            return false;
          }
          if (result.warnings.length > 0) {
            window.alert(result.warnings.join("\n"));
          }
          return true;
        });
      }}
      onDraftChange={(value) =>
        project
          ? dispatch({
              type: "updateTile",
              projectId: project.id,
              tileId: selectedTile.id,
              patch: { draft: value },
            })
          : undefined
      }
      onSend={(message) => handleSend(selectedTile.id, selectedTile.sessionKey ?? "", message)}
      onModelChange={(value) => handleModelChange(selectedTile.id, selectedTile.sessionKey ?? "", value)}
      onThinkingChange={(value) => handleThinkingChange(selectedTile.id, selectedTile.sessionKey ?? "", value)}
      onAvatarShuffle={() => handleAvatarShuffle(selectedTile.id)}
      onNameShuffle={() => handleNameShuffle(selectedTile.id)}
      onParentChange={(parentId) => handleParentChange(selectedTile.id, parentId)}
      onLockToggle={(locked) => handleLockToggle(selectedTile.id, locked)}
      onTelegramTokenSave={(token) => handleTelegramTokenSave(selectedTile.id, token)}
      onAvatarImageChange={(url) => handleAvatarImageChange(selectedTile.id, url)}
      onWorkflowAssign={(wfId) => handleWorkflowAssign(selectedTile.id, wfId)}
      onWorkflowUnassign={(wfId) => handleWorkflowUnassign(selectedTile.id, wfId)}
      onClearChat={() => handleClearChat(selectedTile.id)}
    />
  ) : null;

  return (
    <>
      <MissionControlLayout
        header={headerNode}
        sidebar={sidebarNode}
        main={mainNode}
        detail={detailNode}
      />

      {/* Overlay modals */}
      {state.loading ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 pointer-events-none">
          <div className="pointer-events-auto glass-panel px-6 py-6 text-slate-700">Loading workspaces…</div>
        </div>
      ) : null}

      {showProjectForm ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 bg-black/10">
          <div className="glass-panel w-full max-w-lg px-6 py-6">
            <div className="flex flex-col gap-4">
              <div className="grid gap-4">
                <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
                  Workspace name
                  <input
                    className="h-11 rounded-full border border-slate-300 bg-white/80 px-4 text-sm text-slate-900 outline-none"
                    value={projectName}
                    onChange={(event) => setProjectName(event.target.value)}
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  className="btn-primary px-5 py-2 text-sm"
                  type="button"
                  onClick={handleProjectCreate}
                >
                  Create Workspace
                </button>
                <button
                  className="rounded-full border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-700"
                  type="button"
                  onClick={() => setShowProjectForm(false)}
                >
                  Cancel
                </button>
              </div>
              {projectWarnings.length > 0 ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-700">
                  {projectWarnings.join(" ")}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {showOpenProjectForm ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 bg-black/10">
          <div className="glass-panel w-full max-w-lg px-6 py-6">
            <div className="flex flex-col gap-4">
              <div className="grid gap-4">
                <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
                  Workspace path
                  <input
                    className="h-11 rounded-full border border-slate-300 bg-white/80 px-4 text-sm text-slate-900 outline-none"
                    value={projectPath}
                    onChange={(event) => setProjectPath(event.target.value)}
                    placeholder="/Users/you/repos/my-workspace"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  className="btn-primary px-5 py-2 text-sm"
                  type="button"
                  onClick={handleProjectOpen}
                >
                  Open Workspace
                </button>
                <button
                  className="rounded-full border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-700"
                  type="button"
                  onClick={() => setShowOpenProjectForm(false)}
                >
                  Cancel
                </button>
              </div>
              {openProjectWarnings.length > 0 ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-700">
                  {openProjectWarnings.join(" ")}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {errorMessage ? (
        <div className="fixed top-20 left-1/2 z-50 -translate-x-1/2">
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700 shadow-lg">
            {errorMessage}
          </div>
        </div>
      ) : null}

      {showImportDialog ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-12 pb-12 bg-black/10 overflow-y-auto">
          <div className="glass-panel w-full max-w-lg px-6 py-6">
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-slate-700">
                  Import Agent
                </div>
                <button
                  className="rounded-full border border-slate-300 px-4 py-1.5 text-xs font-semibold text-slate-600"
                  type="button"
                  onClick={() => setShowImportDialog(false)}
                >
                  Close
                </button>
              </div>
              {importLoading ? (
                <div className="text-xs text-slate-500">Discovering agents...</div>
              ) : (
                <div className="flex flex-col gap-3">
                  {discoveredAgents.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Deployed Agents</div>
                      {discoveredAgents.map((agent) => (
                        <div
                          key={agent.slug}
                          className={`flex items-center justify-between rounded-2xl border px-4 py-3 ${
                            agent.source === "external"
                              ? "border-amber-200 bg-amber-50/60"
                              : "border-slate-200 bg-white/80"
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-slate-800">
                                {agent.profileName}
                              </span>
                              {agent.source === "external" ? (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-semibold uppercase text-amber-700">
                                  External
                                </span>
                              ) : null}
                            </div>
                            <div className="text-xs text-slate-500">
                              {agent.gatewayPort ? `Port ${agent.gatewayPort}` : "PersonaBuilder"} &middot; {agent.slug}
                              {agent.serviceName ? ` · ${agent.serviceName}` : ""}
                            </div>
                          </div>
                          <button
                            className={`rounded-full px-4 py-1.5 text-xs font-semibold text-white transition ${
                              agent.source === "external"
                                ? "bg-amber-600 hover:bg-amber-700"
                                : "bg-violet-600 hover:bg-violet-700"
                            }`}
                            type="button"
                            onClick={() => void handleImportAgentSelect(agent)}
                          >
                            Import
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {agentPresets.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Templates</div>
                      {agentPresets
                        .filter((p) => !discoveredAgents.some((a) => a.slug === p.id))
                        .map((preset) => (
                        <div
                          key={preset.id}
                          className="flex items-center justify-between rounded-2xl border border-dashed border-slate-300 bg-white/60 px-4 py-3"
                        >
                          <div>
                            <div className="text-sm font-semibold text-slate-700">
                              {preset.name}
                            </div>
                            <div className="text-xs text-slate-400">
                              {preset.archetype} &middot; {preset.desc}
                            </div>
                          </div>
                          <button
                            className="rounded-full border border-violet-300 bg-violet-50 px-4 py-1.5 text-xs font-semibold text-violet-700 transition hover:bg-violet-100"
                            type="button"
                            onClick={() => void handleDeployPreset(preset)}
                          >
                            Deploy
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {/* External agent section */}
                  <div className="flex flex-col gap-2">
                    <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">External</div>
                    <div className="rounded-2xl border border-slate-200 bg-white/80 px-4 py-3">
                      <div className="flex flex-col gap-2">
                        <input
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-slate-400"
                          type="text"
                          placeholder="Agent name (e.g. Zeus)"
                          value={externalName}
                          onChange={(e) => setExternalName(e.target.value)}
                        />
                        <div className="flex gap-2">
                          <input
                            className="w-28 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-slate-400"
                            type="number"
                            placeholder="Port"
                            value={externalPort}
                            onChange={(e) => setExternalPort(e.target.value)}
                          />
                          <input
                            className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-slate-400"
                            type="text"
                            placeholder="Gateway token (optional)"
                            value={externalToken}
                            onChange={(e) => setExternalToken(e.target.value)}
                          />
                        </div>
                        <button
                          className="self-end rounded-full bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
                          type="button"
                          disabled={!externalName.trim() || !externalPort.trim()}
                          onClick={() => void handleImportExternal()}
                        >
                          Add External
                        </button>
                      </div>
                    </div>
                  </div>
                  {discoveredAgents.length === 0 && agentPresets.length === 0 ? (
                    <div className="text-xs text-slate-500">
                      No deployed agents found. Use{" "}
                      <a
                        href="http://127.0.0.1:3779/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-violet-600 underline hover:text-violet-700"
                      >
                        Agent Builder
                      </a>{" "}
                      to create agents, or add an external agent above.
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {showSubProjectForm ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 bg-black/10">
          <div className="glass-panel w-full max-w-lg px-6 py-6">
            <div className="flex flex-col gap-4">
              <div className="grid gap-4">
                <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
                  Sub-project name
                  <input
                    className="h-11 rounded-full border border-slate-300 bg-white/80 px-4 text-sm text-slate-900 outline-none"
                    value={subProjectName}
                    onChange={(event) => setSubProjectName(event.target.value)}
                    placeholder="e.g. backend-api"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  className="rounded-full bg-emerald-600 px-5 py-2 text-sm font-semibold text-white"
                  type="button"
                  onClick={handleCreateSubProject}
                >
                  Create Sub-Project
                </button>
                <button
                  className="rounded-full border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-700"
                  type="button"
                  onClick={() => setShowSubProjectForm(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {showEmailSettings && project ? (
        <EmailSettingsPanel
          config={project.emailConfig ?? null}
          agentNames={tiles.map((t) => t.name)}
          onSave={handleSaveEmailConfig}
          onClose={() => setShowEmailSettings(false)}
        />
      ) : null}

      {!project && !state.loading ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center pointer-events-none">
          <div className="pointer-events-auto glass-panel px-6 py-8 text-slate-600">
            Create a workspace to begin.
          </div>
        </div>
      ) : null}
    </>
  );
};

export default function Home() {
  return (
    <AgentCanvasProvider>
      <AgentCanvasPage />
    </AgentCanvasProvider>
  );
}
