"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";

import type {
  Project,
  ProjectTile,
  ProjectsStore,
  TaskBoard,
  BoardTask,
  SubProject,
  Pod,
  ProjectEmailConfig,
} from "@/lib/projects/types";
import { CANVAS_BASE_ZOOM } from "@/lib/canvasDefaults";
import { MAX_TILE_HEIGHT, MIN_TILE_SIZE } from "@/lib/canvasTileDefaults";
import {
  createProjectTile as apiCreateProjectTile,
  deleteProjectTile as apiDeleteProjectTile,
  deleteProject as apiDeleteProject,
  fetchProjectsStore,
  createOrOpenProject as apiCreateOrOpenProject,
  updateProjectTile as apiUpdateProjectTile,
  saveProjectsStore,
} from "@/lib/projects/client";
import { buildSessionKey } from "@/lib/projects/sessionKey";

export type AgentStatus = "idle" | "running" | "error";

export type TilePosition = { x: number; y: number };
export type TileSize = { width: number; height: number };

export type AgentTile = ProjectTile & {
  status: AgentStatus;
  outputLines: string[];
  lastResult: string | null;
  lastDiff: string | null;
  runId: string | null;
  streamText: string | null;
  thinkingTrace: string | null;
  draft: string;
  sessionSettingsSynced: boolean;
};

export type ProjectRuntime = Omit<Project, "tiles"> & {
  tiles: AgentTile[];
  taskBoard?: TaskBoard | null;
  subProjects?: SubProject[];
  pods?: Pod[];
};

export type CanvasTransform = {
  zoom: number;
  offsetX: number;
  offsetY: number;
};

export type CanvasState = {
  projects: ProjectRuntime[];
  activeProjectId: string | null;
  selectedTileId: string | null;
  canvas: CanvasTransform;
  loading: boolean;
  error: string | null;
};

type Action =
  | { type: "loadStore"; store: ProjectsStore }
  | { type: "setError"; error: string | null }
  | { type: "setActiveProject"; projectId: string | null }
  | { type: "addProject"; project: ProjectRuntime }
  | { type: "removeProject"; projectId: string }
  | { type: "updateProject"; projectId: string; patch: Partial<ProjectRuntime> }
  | { type: "addTile"; projectId: string; tile: AgentTile }
  | { type: "removeTile"; projectId: string; tileId: string }
  | { type: "updateTile"; projectId: string; tileId: string; patch: Partial<AgentTile> }
  | { type: "appendOutput"; projectId: string; tileId: string; line: string }
  | { type: "setStream"; projectId: string; tileId: string; value: string | null }
  | { type: "selectTile"; tileId: string | null }
  | { type: "setCanvas"; patch: Partial<CanvasTransform> }
  // Task Board
  | { type: "setTaskBoard"; projectId: string; board: TaskBoard | null }
  | { type: "updateTaskBoard"; projectId: string; patch: Partial<TaskBoard> }
  | { type: "addTask"; projectId: string; task: BoardTask }
  | { type: "updateTask"; projectId: string; taskId: string; patch: Partial<BoardTask> }
  | { type: "removeTask"; projectId: string; taskId: string }
  // Sub-Projects
  | { type: "addSubProject"; projectId: string; subProject: SubProject }
  | { type: "updateSubProject"; projectId: string; subProjectId: string; patch: Partial<SubProject> }
  | { type: "removeSubProject"; projectId: string; subProjectId: string }
  // Pods
  | { type: "addPod"; projectId: string; pod: Pod }
  | { type: "updatePod"; projectId: string; podId: string; patch: Partial<Pod> }
  | { type: "removePod"; projectId: string; podId: string }
  | { type: "addTileToPod"; projectId: string; tileId: string; podId: string }
  | { type: "removeTileFromPod"; projectId: string; tileId: string }
  // Pod-level tasks
  | { type: "addPodTask"; projectId: string; podId: string; task: BoardTask }
  | { type: "updatePodTask"; projectId: string; podId: string; taskId: string; patch: Partial<BoardTask> }
  | { type: "removePodTask"; projectId: string; podId: string; taskId: string }
  // Tile-level tasks
  | { type: "addTileTask"; projectId: string; tileId: string; task: BoardTask }
  | { type: "updateTileTask"; projectId: string; tileId: string; taskId: string; patch: Partial<BoardTask> }
  | { type: "removeTileTask"; projectId: string; tileId: string; taskId: string }
  // Email config
  | { type: "setEmailConfig"; projectId: string; config: ProjectEmailConfig | null }
  // Undo / Redo
  | { type: "undo" }
  | { type: "redo" };

const initialState: CanvasState = {
  projects: [],
  activeProjectId: null,
  selectedTileId: null,
  canvas: { zoom: CANVAS_BASE_ZOOM, offsetX: 0, offsetY: 0 },
  loading: true,
  error: null,
};

type HistoryState = {
  past: CanvasState[];
  present: CanvasState;
  future: CanvasState[];
};

const HISTORY_LIMIT = 30;

const NON_UNDOABLE: Set<Action["type"]> = new Set([
  "setStream", "appendOutput", "setCanvas", "selectTile",
  "loadStore", "setError", "updateTaskBoard",
]);

const clampTileHeight = (height: number) =>
  Math.min(MAX_TILE_HEIGHT, Math.max(MIN_TILE_SIZE.height, height));

const clampTileWidth = (width: number) =>
  Math.max(MIN_TILE_SIZE.width, width);

const clampTileSize = (size: TileSize): TileSize => ({
  width: clampTileWidth(size.width),
  height: clampTileHeight(size.height),
});

const createRuntimeTile = (tile: ProjectTile): AgentTile => ({
  ...tile,
  size: clampTileSize(tile.size),
  sessionKey: tile.sessionKey || buildSessionKey(tile.agentId),
  model: tile.model ?? "openai-codex/gpt-5.2-codex",
  thinkingLevel: tile.thinkingLevel ?? "low",
  avatarSeed: tile.avatarSeed ?? tile.agentId,
  avatarImageUrl: tile.avatarImageUrl ?? null,
  telegramBotToken: tile.telegramBotToken ?? null,
  locked: tile.locked ?? false,
  parentId: tile.parentId ?? null,
  source: tile.source ?? null,
  clawMeta: tile.clawMeta ?? null,
  n8nWorkflowIds: tile.n8nWorkflowIds ?? [],
  instanceStats: tile.instanceStats ?? null,
  personaSlug: tile.personaSlug ?? null,
  tasks: tile.tasks ?? [],
  status: "idle",
  outputLines: [],
  lastResult: null,
  lastDiff: null,
  runId: null,
  streamText: null,
  thinkingTrace: null,
  draft: "",
  sessionSettingsSynced: false,
});

const hydrateProject = (project: Project): ProjectRuntime => ({
  ...project,
  tiles: Array.isArray(project.tiles) ? project.tiles.map(createRuntimeTile) : [],
  taskBoard: project.taskBoard ?? null,
  subProjects: Array.isArray(project.subProjects) ? project.subProjects : [],
  pods: Array.isArray(project.pods) ? project.pods : [],
});

const dehydrateStore = (state: CanvasState): ProjectsStore => ({
  version: 2,
  activeProjectId: state.activeProjectId,
  projects: state.projects.map((project) => ({
    id: project.id,
    name: project.name,
    repoPath: project.repoPath,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    taskBoard: project.taskBoard ?? null,
    subProjects: project.subProjects ?? [],
    emailConfig: project.emailConfig ?? null,
    pods: (project.pods ?? []).map((pod) => ({
      ...pod,
      tasks: pod.tasks ?? [],
    })),
    tiles: project.tiles.map((tile) => ({
      id: tile.id,
      name: tile.name,
      agentId: tile.agentId,
      role: tile.role,
      sessionKey: tile.sessionKey,
      model: tile.model ?? null,
      thinkingLevel: tile.thinkingLevel ?? null,
      avatarSeed: tile.avatarSeed ?? null,
      avatarImageUrl: tile.avatarImageUrl ?? null,
      telegramBotToken: tile.telegramBotToken ?? null,
      locked: tile.locked ?? false,
      position: tile.position,
      size: tile.size,
      parentId: tile.parentId ?? null,
      source: tile.source ?? null,
      clawMeta: tile.clawMeta ?? null,
      n8nWorkflowIds: tile.n8nWorkflowIds ?? [],
      instanceStats: tile.instanceStats ?? null,
      personaSlug: tile.personaSlug ?? null,
      level: tile.level ?? null,
      sortOrder: tile.sortOrder ?? null,
      tasks: tile.tasks ?? [],
    })),
  })),
});

const updateProjectList = (
  state: CanvasState,
  updater: (projects: ProjectRuntime[]) => ProjectRuntime[]
): CanvasState => {
  return { ...state, projects: updater(state.projects) };
};

const reducer = (state: CanvasState, action: Action): CanvasState => {
  switch (action.type) {
    case "loadStore": {
      const projects = action.store.projects.map(hydrateProject);
      const activeProjectId =
        action.store.activeProjectId &&
        projects.some((project) => project.id === action.store.activeProjectId)
          ? action.store.activeProjectId
          : projects[0]?.id ?? null;
      return {
        ...state,
        projects,
        activeProjectId,
        loading: false,
        error: null,
      };
    }
    case "setError":
      return { ...state, error: action.error, loading: false };
    case "setActiveProject":
      return { ...state, activeProjectId: action.projectId, selectedTileId: null };
    case "addProject":
      return updateProjectList(state, (projects) => [...projects, action.project]);
    case "removeProject":
      return updateProjectList(state, (projects) =>
        projects.filter((project) => project.id !== action.projectId)
      );
    case "updateProject":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? { ...project, ...action.patch, updatedAt: Date.now() }
            : project
        )
      );
    case "addTile":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                tiles: [...project.tiles, action.tile],
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "removeTile":
      return updateProjectList(state, (projects) =>
        projects.map((project) => {
          if (project.id !== action.projectId) return project;
          const pods = (project.pods ?? []).map((pod) =>
            pod.tileIds.includes(action.tileId)
              ? { ...pod, tileIds: pod.tileIds.filter((id) => id !== action.tileId) }
              : pod
          );
          return {
            ...project,
            tiles: project.tiles
              .filter((tile) => tile.id !== action.tileId)
              .map((tile) =>
                tile.parentId === action.tileId ? { ...tile, parentId: null } : tile
              ),
            pods,
            updatedAt: Date.now(),
          };
        })
      );
    case "updateTile":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                tiles: project.tiles.map((tile) =>
                  tile.id === action.tileId
                    ? {
                        ...tile,
                        ...action.patch,
                        size: action.patch.size
                          ? clampTileSize(action.patch.size)
                          : tile.size,
                      }
                    : tile
                ),
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "appendOutput":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                tiles: project.tiles.map((tile) =>
                  tile.id === action.tileId
                    ? { ...tile, outputLines: [...tile.outputLines, action.line] }
                    : tile
                ),
              }
            : project
        )
      );
    case "setStream":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                tiles: project.tiles.map((tile) =>
                  tile.id === action.tileId ? { ...tile, streamText: action.value } : tile
                ),
              }
            : project
        )
      );
    case "selectTile":
      return { ...state, selectedTileId: action.tileId };
    case "setCanvas":
      return { ...state, canvas: { ...state.canvas, ...action.patch } };
    // Task Board actions
    case "setTaskBoard":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? { ...project, taskBoard: action.board, updatedAt: Date.now() }
            : project
        )
      );
    case "updateTaskBoard":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId && project.taskBoard
            ? { ...project, taskBoard: { ...project.taskBoard, ...action.patch }, updatedAt: Date.now() }
            : project
        )
      );
    case "addTask":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId && project.taskBoard
            ? {
                ...project,
                taskBoard: {
                  ...project.taskBoard,
                  tasks: [...project.taskBoard.tasks, action.task],
                },
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "updateTask":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId && project.taskBoard
            ? {
                ...project,
                taskBoard: {
                  ...project.taskBoard,
                  tasks: project.taskBoard.tasks.map((task) =>
                    task.id === action.taskId ? { ...task, ...action.patch } : task
                  ),
                },
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "removeTask":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId && project.taskBoard
            ? {
                ...project,
                taskBoard: {
                  ...project.taskBoard,
                  tasks: project.taskBoard.tasks.filter((task) => task.id !== action.taskId),
                },
                updatedAt: Date.now(),
              }
            : project
        )
      );
    // Sub-Project actions
    case "addSubProject":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                subProjects: [...(project.subProjects ?? []), action.subProject],
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "updateSubProject":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                subProjects: (project.subProjects ?? []).map((sp) =>
                  sp.id === action.subProjectId ? { ...sp, ...action.patch } : sp
                ),
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "removeSubProject":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                subProjects: (project.subProjects ?? []).filter(
                  (sp) => sp.id !== action.subProjectId
                ),
                updatedAt: Date.now(),
              }
            : project
        )
      );
    // Pod actions
    case "addPod":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                pods: [...(project.pods ?? []), action.pod],
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "updatePod":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                pods: (project.pods ?? []).map((pod) =>
                  pod.id === action.podId ? { ...pod, ...action.patch } : pod
                ),
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "removePod":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                pods: (project.pods ?? []).filter((pod) => pod.id !== action.podId),
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "addTileToPod":
      return updateProjectList(state, (projects) =>
        projects.map((project) => {
          if (project.id !== action.projectId) return project;
          if (!project.tiles.some((t) => t.id === action.tileId)) return project;
          const pods = (project.pods ?? []).map((pod) => {
            if (pod.id === action.podId) {
              return pod.tileIds.includes(action.tileId)
                ? pod
                : { ...pod, tileIds: [...pod.tileIds, action.tileId] };
            }
            return pod.tileIds.includes(action.tileId)
              ? { ...pod, tileIds: pod.tileIds.filter((id) => id !== action.tileId) }
              : pod;
          });
          return { ...project, pods, updatedAt: Date.now() };
        })
      );
    case "removeTileFromPod":
      return updateProjectList(state, (projects) =>
        projects.map((project) => {
          if (project.id !== action.projectId) return project;
          const pods = (project.pods ?? []).map((pod) =>
            pod.tileIds.includes(action.tileId)
              ? { ...pod, tileIds: pod.tileIds.filter((id) => id !== action.tileId) }
              : pod
          );
          return { ...project, pods, updatedAt: Date.now() };
        })
      );
    // Pod-level task actions
    case "addPodTask":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                pods: (project.pods ?? []).map((pod) =>
                  pod.id === action.podId
                    ? { ...pod, tasks: [...(pod.tasks ?? []), action.task] }
                    : pod
                ),
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "updatePodTask":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                pods: (project.pods ?? []).map((pod) =>
                  pod.id === action.podId
                    ? {
                        ...pod,
                        tasks: (pod.tasks ?? []).map((task) =>
                          task.id === action.taskId ? { ...task, ...action.patch } : task
                        ),
                      }
                    : pod
                ),
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "removePodTask":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                pods: (project.pods ?? []).map((pod) =>
                  pod.id === action.podId
                    ? { ...pod, tasks: (pod.tasks ?? []).filter((task) => task.id !== action.taskId) }
                    : pod
                ),
                updatedAt: Date.now(),
              }
            : project
        )
      );
    // Tile-level task actions
    case "addTileTask":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                tiles: project.tiles.map((tile) =>
                  tile.id === action.tileId
                    ? { ...tile, tasks: [...(tile.tasks ?? []), action.task] }
                    : tile
                ),
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "updateTileTask":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                tiles: project.tiles.map((tile) =>
                  tile.id === action.tileId
                    ? {
                        ...tile,
                        tasks: (tile.tasks ?? []).map((task) =>
                          task.id === action.taskId ? { ...task, ...action.patch } : task
                        ),
                      }
                    : tile
                ),
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "removeTileTask":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? {
                ...project,
                tiles: project.tiles.map((tile) =>
                  tile.id === action.tileId
                    ? { ...tile, tasks: (tile.tasks ?? []).filter((task) => task.id !== action.taskId) }
                    : tile
                ),
                updatedAt: Date.now(),
              }
            : project
        )
      );
    case "setEmailConfig":
      return updateProjectList(state, (projects) =>
        projects.map((project) =>
          project.id === action.projectId
            ? { ...project, emailConfig: action.config, updatedAt: Date.now() }
            : project
        )
      );
    default:
      return state;
  }
};

const historyReducer = (history: HistoryState, action: Action): HistoryState => {
  if (action.type === "undo") {
    if (history.past.length === 0) return history;
    const previous = history.past[history.past.length - 1];
    return {
      past: history.past.slice(0, -1),
      present: previous,
      future: [history.present, ...history.future],
    };
  }
  if (action.type === "redo") {
    if (history.future.length === 0) return history;
    const next = history.future[0];
    return {
      past: [...history.past, history.present],
      present: next,
      future: history.future.slice(1),
    };
  }

  const newPresent = reducer(history.present, action);
  if (newPresent === history.present) return history;

  if (NON_UNDOABLE.has(action.type)) {
    return { ...history, present: newPresent };
  }

  const past = [...history.past, history.present].slice(-HISTORY_LIMIT);
  return { past, present: newPresent, future: [] };
};

const initialHistory: HistoryState = {
  past: [],
  present: initialState,
  future: [],
};

type StoreContextValue = {
  state: CanvasState;
  dispatch: React.Dispatch<Action>;
  canUndo: boolean;
  canRedo: boolean;
  createTile: (
    projectId: string,
    name: string,
    role: ProjectTile["role"]
  ) => Promise<{ tile: ProjectTile; warnings: string[] } | null>;
  refreshStore: () => Promise<void>;
  createOrOpenProject: (
    payload: { name: string } | { path: string }
  ) => Promise<{ warnings: string[] } | null>;
  deleteProject: (projectId: string) => Promise<{ warnings: string[] } | null>;
  deleteTile: (
    projectId: string,
    tileId: string
  ) => Promise<{ warnings: string[] } | null>;
  renameTile: (
    projectId: string,
    tileId: string,
    name: string
  ) => Promise<{ warnings: string[] } | { error: string } | null>;
  updateTile: (
    projectId: string,
    tileId: string,
    payload: {
      avatarSeed?: string | null;
      avatarImageUrl?: string | null;
      telegramBotToken?: string | null;
      locked?: boolean;
    }
  ) => Promise<{ warnings: string[] } | { error: string } | null>;
};

const StoreContext = createContext<StoreContextValue | null>(null);

export const AgentCanvasProvider = ({ children }: { children: ReactNode }) => {
  const [history, dispatch] = useReducer(historyReducer, initialHistory);
  const state = history.present;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const lastSavedRef = useRef<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshStore = useCallback(async () => {
    try {
      const store = await fetchProjectsStore();
      dispatch({ type: "loadStore", store });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load workspaces.";
      dispatch({ type: "setError", error: message });
    }
  }, []);

  useEffect(() => {
    void refreshStore();
  }, [refreshStore]);

  useEffect(() => {
    if (state.loading) return;
    const payload = dehydrateStore(state);
    const serialized = JSON.stringify(payload);
    if (serialized === lastSavedRef.current) return;

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      void saveProjectsStore(payload).then(() => {
        lastSavedRef.current = serialized;
      });
    }, 250);
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, [state]);

  const createTile = useCallback(
    async (projectId: string, name: string, role: ProjectTile["role"]) => {
      try {
        const result = await apiCreateProjectTile(projectId, { name, role });
        dispatch({ type: "loadStore", store: result.store });
        return { tile: result.tile, warnings: result.warnings };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to create tile.";
        dispatch({ type: "setError", error: message });
        return null;
      }
    },
    [dispatch]
  );

  const createOrOpenProject = useCallback(
    async (payload: { name: string } | { path: string }) => {
    try {
      const result = await apiCreateOrOpenProject(payload);
      dispatch({ type: "loadStore", store: result.store });
      return { warnings: result.warnings };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to create or open workspace.";
      dispatch({ type: "setError", error: message });
      return null;
    }
  }, []);

  const deleteProject = useCallback(async (projectId: string) => {
    try {
      const result = await apiDeleteProject(projectId);
      dispatch({ type: "loadStore", store: result.store });
      return { warnings: result.warnings };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to delete workspace.";
      dispatch({ type: "setError", error: message });
      return null;
    }
  }, []);

  const deleteTile = useCallback(async (projectId: string, tileId: string) => {
    try {
      const result = await apiDeleteProjectTile(projectId, tileId);
      dispatch({ type: "loadStore", store: result.store });
      return { warnings: result.warnings };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to delete tile.";
      dispatch({ type: "setError", error: message });
      return null;
    }
  }, []);

  const renameTile = useCallback(
    async (projectId: string, tileId: string, name: string) => {
      const project = state.projects.find((item) => item.id === projectId);
      const tile = project?.tiles.find((item) => item.id === tileId);
      if (tile) {
        dispatch({ type: "updateTile", projectId, tileId, patch: { name } });
      }
      try {
        const result = await apiUpdateProjectTile(projectId, tileId, { name });
        return { warnings: result.warnings };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to rename tile.";
        if (tile) {
          dispatch({
            type: "updateTile",
            projectId,
            tileId,
            patch: { name: tile.name },
          });
        }
        dispatch({ type: "setError", error: message });
        return { error: message };
      }
    },
    [dispatch, state.projects]
  );

  const updateTile = useCallback(
    async (
      projectId: string,
      tileId: string,
      payload: {
        avatarSeed?: string | null;
        avatarImageUrl?: string | null;
        telegramBotToken?: string | null;
        locked?: boolean;
      }
    ) => {
      const project = state.projects.find((item) => item.id === projectId);
      const tile = project?.tiles.find((item) => item.id === tileId);
      if (tile) {
        dispatch({ type: "updateTile", projectId, tileId, patch: payload });
      }
      try {
        const result = await apiUpdateProjectTile(projectId, tileId, payload);
        return { warnings: result.warnings };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to update tile.";
        if (tile) {
          dispatch({
            type: "updateTile",
            projectId,
            tileId,
            patch: {
              avatarSeed: tile.avatarSeed ?? null,
              avatarImageUrl: tile.avatarImageUrl ?? null,
              telegramBotToken: tile.telegramBotToken ?? null,
              locked: tile.locked ?? false,
            },
          });
        }
        dispatch({ type: "setError", error: message });
        return { error: message };
      }
    },
    [dispatch, state.projects]
  );

  const value = useMemo<StoreContextValue>(() => {
    return {
      state,
      dispatch,
      canUndo,
      canRedo,
      createTile,
      refreshStore,
      createOrOpenProject,
      deleteProject,
      deleteTile,
      renameTile,
      updateTile,
    };
  }, [
    state,
    canUndo,
    canRedo,
    createTile,
    refreshStore,
    createOrOpenProject,
    deleteProject,
    deleteTile,
    renameTile,
    updateTile,
  ]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export const useAgentCanvasStore = () => {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error("AgentCanvasProvider is missing.");
  }
  return ctx;
};

export const getActiveProject = (state: CanvasState): ProjectRuntime | null => {
  return state.projects.find((project) => project.id === state.activeProjectId) ?? null;
};
