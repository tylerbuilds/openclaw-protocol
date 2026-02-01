"use client";

import type React from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  ReactFlowProvider,
  useNodesState,
  MarkerType,
  type Edge,
  type Node,
  type OnMove,
} from "@xyflow/react";
import type {
  AgentTile,
  CanvasTransform,
  TilePosition,
  TileSize,
} from "@/features/canvas/state/store";
import type { GatewayModelChoice } from "@/lib/gateway/models";
import type { GatewayStatus } from "@/lib/gateway/GatewayClient";
import type { TaskBoard, BoardTask, SubProject, Pod } from "@/lib/projects/types";
import { AgentTileNode, type AgentTileNodeData } from "./AgentTileNode";
import { TaskBoardNode, type TaskBoardNodeData } from "./TaskBoardNode";
import { ProjectFolderNode, type ProjectFolderNodeData } from "./ProjectFolderNode";
import { PodNode, type PodNodeData } from "./PodNode";

type CanvasFlowProps = {
  tiles: AgentTile[];
  projectId: string | null;
  transform: CanvasTransform;
  viewportRef?: React.MutableRefObject<HTMLDivElement | null>;
  selectedTileId: string | null;
  canSend: boolean;
  models: GatewayModelChoice[];
  resolveModelsForTile?: (tile: { clawMeta?: { gatewayPort: number; gatewayToken?: string | null } | null }) => GatewayModelChoice[];
  getStatusForTile?: (tile: { clawMeta?: { gatewayPort: number; gatewayToken?: string | null } | null }) => GatewayStatus | null;
  // Task Board
  taskBoard?: TaskBoard | null;
  subProjects?: SubProject[];
  onTaskBoardMove?: (position: TilePosition) => void;
  onTeamNameChange?: (name: string) => void;
  onAddTask?: () => void;
  onUpdateTask?: (taskId: string, patch: Partial<BoardTask>) => void;
  onRemoveTask?: (taskId: string) => void;
  onDeleteBoard?: () => void;
  onAddComment?: (taskId: string, text: string) => void;
  onMarkCommentsRead?: (taskId: string) => void;
  // Sub-Projects
  onSubProjectMove?: (id: string, position: TilePosition) => void;
  onSubProjectNameChange?: (id: string, name: string) => void;
  onDeleteSubProject?: (id: string) => void;
  // Pods
  pods?: Pod[];
  onPodMove?: (id: string, position: TilePosition) => void;
  onPodNameChange?: (id: string, name: string) => void;
  onPodColorChange?: (id: string, color: string) => void;
  onDeletePod?: (id: string) => void;
  onPodAssignSubProject?: (podId: string, subProjectId: string | null) => void;
  // Pod tile membership
  onAddTileToPod?: (tileId: string, podId: string) => void;
  // Agent Swapping
  onAgentSwap?: (sourceId: string, targetId: string) => void;
  // Tile callbacks
  onSelectTile: (id: string | null) => void;
  onMoveTile: (id: string, position: TilePosition) => void;
  onResizeTile: (id: string, size: TileSize) => void;
  onDeleteTile: (id: string) => void;
  onRenameTile: (id: string, name: string) => Promise<boolean>;
  onDraftChange: (id: string, value: string) => void;
  onSend: (id: string, sessionKey: string, message: string) => void;
  onModelChange: (id: string, sessionKey: string, value: string | null) => void;
  onThinkingChange: (id: string, sessionKey: string, value: string | null) => void;
  onAvatarShuffle: (id: string) => void;
  onNameShuffle: (id: string) => void;
  onParentChange: (id: string, parentId: string | null) => void;
  onLockToggle: (id: string, locked: boolean) => void;
  onTelegramTokenSave: (id: string, token: string | null) => Promise<boolean>;
  onAvatarImageChange: (id: string, url: string | null) => void;
  onWorkflowAssign: (id: string, workflowId: string) => void;
  onWorkflowUnassign: (id: string, workflowId: string) => void;
  onClearChat: (id: string) => void;
  onUpdateTransform: (patch: Partial<CanvasTransform>) => void;
};

const POD_NODE_SIZE = { width: 280, height: 120 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyNode = Node<any>;

const CanvasFlowInner = ({
  tiles,
  projectId,
  transform,
  viewportRef,
  selectedTileId,
  canSend,
  models,
  resolveModelsForTile,
  getStatusForTile,
  taskBoard,
  subProjects,
  onTaskBoardMove,
  onTeamNameChange,
  onAddTask,
  onUpdateTask,
  onRemoveTask,
  onDeleteBoard,
  onAddComment,
  onMarkCommentsRead,
  onSubProjectMove,
  onSubProjectNameChange,
  onDeleteSubProject,
  pods,
  onPodMove,
  onPodNameChange,
  onPodColorChange,
  onDeletePod,
  onPodAssignSubProject,
  onAddTileToPod,
  onAgentSwap,
  onSelectTile,
  onMoveTile,
  onResizeTile,
  onDeleteTile,
  onRenameTile,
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
  onClearChat,
  onUpdateTransform,
}: CanvasFlowProps) => {
  const nodeTypes = useMemo(
    () => ({
      agentTile: AgentTileNode,
      taskBoard: TaskBoardNode,
      projectFolder: ProjectFolderNode,
      pod: PodNode,
    }),
    []
  );
  const resizeOverridesRef = useRef<Map<string, TileSize>>(new Map());
  const dragOriginsRef = useRef<Map<string, TilePosition>>(new Map());
  const handlersRef = useRef({
    onMoveTile,
    onResizeTile,
    onDeleteTile,
    onRenameTile,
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
    onClearChat,
    onTaskBoardMove,
    onTeamNameChange,
    onAddTask,
    onUpdateTask,
    onRemoveTask,
    onDeleteBoard,
    onAddComment,
    onMarkCommentsRead,
    onSubProjectMove,
    onSubProjectNameChange,
    onDeleteSubProject,
    onAgentSwap,
    onAddTileToPod,
    onPodMove,
    onPodNameChange,
    onPodColorChange,
    onDeletePod,
    onPodAssignSubProject,
  });

  useEffect(() => {
    handlersRef.current = {
      onMoveTile,
      onResizeTile,
      onDeleteTile,
      onRenameTile,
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
      onClearChat,
      onTaskBoardMove,
      onTeamNameChange,
      onAddTask,
      onUpdateTask,
      onRemoveTask,
      onDeleteBoard,
      onAddComment,
      onMarkCommentsRead,
      onSubProjectMove,
      onSubProjectNameChange,
      onDeleteSubProject,
      onAgentSwap,
      onAddTileToPod,
      onPodMove,
      onPodNameChange,
      onPodColorChange,
      onDeletePod,
      onPodAssignSubProject,
    };
  }, [
    onMoveTile,
    onResizeTile,
    onDeleteTile,
    onRenameTile,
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
    onClearChat,
    onTaskBoardMove,
    onTeamNameChange,
    onAddTask,
    onUpdateTask,
    onRemoveTask,
    onDeleteBoard,
    onAddComment,
    onMarkCommentsRead,
    onSubProjectMove,
    onSubProjectNameChange,
    onDeleteSubProject,
    onAgentSwap,
    onAddTileToPod,
    onPodMove,
    onPodNameChange,
    onPodColorChange,
    onDeletePod,
    onPodAssignSubProject,
  ]);

  const [nodes, setNodes, onNodesChange] = useNodesState<AnyNode>([]);

  const tileIds = useMemo(() => new Set(tiles.map((t) => t.id)), [tiles]);

  // --- Edges ---

  const hierarchyEdges = useMemo<Edge[]>(() => {
    return tiles
      .filter((tile) => tile.parentId && tileIds.has(tile.parentId))
      .map((tile) => ({
        id: `edge-${tile.parentId}-${tile.id}`,
        source: tile.parentId!,
        target: tile.id,
        type: "smoothstep",
        animated: true,
        style: { stroke: "#64748b", strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: "#64748b" },
      }));
  }, [tiles, tileIds]);

  const assignmentEdges = useMemo<Edge[]>(() => {
    if (!taskBoard) return [];
    const edges: Edge[] = [];
    const boardNodeId = `board-${taskBoard.id}`;
    for (const task of taskBoard.tasks) {
      for (const tileId of task.assignedTileIds) {
        if (!tileIds.has(tileId)) continue;
        edges.push({
          id: `assign-${tileId}-${task.id}`,
          source: tileId,
          target: boardNodeId,
          targetHandle: `task-${task.id}`,
          type: "smoothstep",
          animated: false,
          style: { stroke: "#8b5cf6", strokeWidth: 1.5, strokeDasharray: "6 3" },
          markerEnd: { type: MarkerType.ArrowClosed, color: "#8b5cf6" },
        });
      }
    }
    return edges;
  }, [taskBoard, tileIds]);

  const subProjectEdges = useMemo<Edge[]>(() => {
    if (!subProjects) return [];
    const edges: Edge[] = [];
    for (const sp of subProjects) {
      const folderNodeId = `folder-${sp.id}`;
      for (const tileId of sp.connectedTileIds) {
        if (!tileIds.has(tileId)) continue;
        edges.push({
          id: `sp-${tileId}-${sp.id}`,
          source: tileId,
          target: folderNodeId,
          type: "smoothstep",
          animated: false,
          style: { stroke: "#10b981", strokeWidth: 1.5, strokeDasharray: "4 4" },
          markerEnd: { type: MarkerType.ArrowClosed, color: "#10b981" },
        });
      }
    }
    return edges;
  }, [subProjects, tileIds]);

  const podProjectEdges = useMemo<Edge[]>(() => {
    if (!pods || !subProjects) return [];
    const edges: Edge[] = [];
    for (const pod of pods) {
      if (!pod.assignedSubProjectId) continue;
      const sp = subProjects.find((s) => s.id === pod.assignedSubProjectId);
      if (!sp) continue;
      edges.push({
        id: `pod-sp-${pod.id}-${sp.id}`,
        source: `pod-${pod.id}`,
        target: `folder-${sp.id}`,
        type: "smoothstep",
        animated: false,
        style: { stroke: "#14b8a6", strokeWidth: 1.5, strokeDasharray: "6 3" },
        markerEnd: { type: MarkerType.ArrowClosed, color: "#14b8a6" },
      });
    }
    return edges;
  }, [pods, subProjects]);

  const podMemberEdges = useMemo<Edge[]>(() => {
    if (!pods) return [];
    const edges: Edge[] = [];
    for (const pod of pods) {
      const podNodeId = `pod-${pod.id}`;
      for (const tileId of pod.tileIds) {
        if (!tileIds.has(tileId)) continue;
        edges.push({
          id: `pod-member-${pod.id}-${tileId}`,
          source: tileId,
          target: podNodeId,
          type: "smoothstep",
          animated: false,
          style: { stroke: pod.color, strokeWidth: 1.5, opacity: 0.5 },
        });
      }
    }
    return edges;
  }, [pods, tileIds]);

  const allEdges = useMemo(
    () => [...hierarchyEdges, ...assignmentEdges, ...subProjectEdges, ...podProjectEdges, ...podMemberEdges],
    [hierarchyEdges, assignmentEdges, subProjectEdges, podProjectEdges, podMemberEdges]
  );

  // --- Node size helpers ---

  const updateNodeSize = useCallback(
    (id: string, size: TileSize) => {
      resizeOverridesRef.current.set(id, size);
      setNodes((prevNodes) =>
        prevNodes.map((node) =>
          node.id === id ? { ...node, width: size.width, height: size.height } : node
        )
      );
    },
    [setNodes]
  );

  const commitNodeSize = useCallback(
    (id: string, size: TileSize) => {
      updateNodeSize(id, size);
      handlersRef.current.onResizeTile(id, size);
    },
    [updateNodeSize]
  );

  const allTilesSummary = useMemo(
    () => tiles.map((t) => ({ id: t.id, name: t.name })),
    [tiles]
  );

  // --- Build nodes ---

  const nodesFromTiles = useMemo<AnyNode[]>(() => {
    const tileNodes: AnyNode[] = tiles.map((tile) => ({
      id: tile.id,
      type: "agentTile",
      position: tile.position,
      width: tile.size.width,
      height: tile.size.height,
      dragHandle: "[data-drag-handle]",
      data: {
        tile,
        projectId,
        canSend,
        models: resolveModelsForTile ? resolveModelsForTile(tile) : models,
        gatewayStatus: getStatusForTile ? getStatusForTile(tile) : null,
        allTiles: allTilesSummary,
        onResize: (size: TileSize) => updateNodeSize(tile.id, size),
        onResizeEnd: (size: TileSize) => commitNodeSize(tile.id, size),
        onDelete: () => handlersRef.current.onDeleteTile(tile.id),
        onNameChange: (name: string) => handlersRef.current.onRenameTile(tile.id, name),
        onDraftChange: (value: string) => handlersRef.current.onDraftChange(tile.id, value),
        onSend: (message: string) =>
          handlersRef.current.onSend(tile.id, tile.sessionKey, message),
        onModelChange: (value: string | null) =>
          handlersRef.current.onModelChange(tile.id, tile.sessionKey, value),
        onThinkingChange: (value: string | null) =>
          handlersRef.current.onThinkingChange(tile.id, tile.sessionKey, value),
        onAvatarShuffle: () => handlersRef.current.onAvatarShuffle(tile.id),
        onNameShuffle: () => handlersRef.current.onNameShuffle(tile.id),
        onParentChange: (parentId: string | null) =>
          handlersRef.current.onParentChange(tile.id, parentId),
        onLockToggle: (locked: boolean) =>
          handlersRef.current.onLockToggle(tile.id, locked),
        onTelegramTokenSave: (token: string | null) =>
          handlersRef.current.onTelegramTokenSave(tile.id, token),
        onAvatarImageChange: (url: string | null) =>
          handlersRef.current.onAvatarImageChange(tile.id, url),
        onWorkflowAssign: (workflowId: string) =>
          handlersRef.current.onWorkflowAssign(tile.id, workflowId),
        onWorkflowUnassign: (workflowId: string) =>
          handlersRef.current.onWorkflowUnassign(tile.id, workflowId),
        onClearChat: () => handlersRef.current.onClearChat(tile.id),
      } satisfies AgentTileNodeData,
    }));

    // Task Board node
    if (taskBoard) {
      const boardNodeId = `board-${taskBoard.id}`;
      // eslint-disable-next-line react-hooks/refs
      tileNodes.push({
        id: boardNodeId,
        type: "taskBoard",
        position: taskBoard.position,
        dragHandle: "[data-drag-handle]",
        data: {
          teamName: taskBoard.teamName,
          boardId: taskBoard.id,
          tasks: taskBoard.tasks,
          allTiles: allTilesSummary,
          onTeamNameChange: (name: string) => handlersRef.current.onTeamNameChange?.(name),
          onAddTask: () => handlersRef.current.onAddTask?.(),
          onUpdateTask: (taskId: string, patch: Partial<BoardTask>) =>
            handlersRef.current.onUpdateTask?.(taskId, patch),
          onRemoveTask: (taskId: string) => handlersRef.current.onRemoveTask?.(taskId),
          onDeleteBoard: () => handlersRef.current.onDeleteBoard?.(),
          onAddComment: (taskId: string, text: string) =>
            handlersRef.current.onAddComment?.(taskId, text),
          onMarkCommentsRead: (taskId: string) =>
            handlersRef.current.onMarkCommentsRead?.(taskId),
        } satisfies TaskBoardNodeData,
      });
    }

    // Sub-Project folder nodes
    if (subProjects) {
      for (const sp of subProjects) {
        const folderNodeId = `folder-${sp.id}`;
        // eslint-disable-next-line react-hooks/refs
        tileNodes.push({
          id: folderNodeId,
          type: "projectFolder",
          position: sp.position,
          dragHandle: "[data-drag-handle]",
          data: {
            name: sp.name,
            folderPath: sp.folderPath,
            connectedCount: sp.connectedTileIds.filter((id) => tileIds.has(id)).length,
            onNameChange: (name: string) =>
              handlersRef.current.onSubProjectNameChange?.(sp.id, name),
            onDelete: () => handlersRef.current.onDeleteSubProject?.(sp.id),
          } satisfies ProjectFolderNodeData,
        });
      }
    }

    // Pod nodes
    if (pods) {
      const subProjectList = (subProjects ?? []).map((sp) => ({ id: sp.id, name: sp.name }));
      for (const pod of pods) {
        const podNodeId = `pod-${pod.id}`;
        const assignedSp = pod.assignedSubProjectId
          ? subProjects?.find((sp) => sp.id === pod.assignedSubProjectId)
          : null;
        const memberTiles = pod.tileIds
            .map((id) => tiles.find((t) => t.id === id))
            .filter((t): t is AgentTile => t !== undefined);
        const memberStatuses = {
            idle: memberTiles.filter((t) => t.status === "idle").length,
            running: memberTiles.filter((t) => t.status === "running").length,
            error: memberTiles.filter((t) => t.status === "error").length,
          };
        // eslint-disable-next-line react-hooks/refs
        tileNodes.push({
          id: podNodeId,
          type: "pod",
          position: pod.position,
          dragHandle: "[data-drag-handle]",
          data: {
            podId: pod.id,
            name: pod.name,
            color: pod.color,
            memberCount: pod.tileIds.filter((id) => tileIds.has(id)).length,
            assignedSubProjectId: pod.assignedSubProjectId ?? null,
            assignedSubProjectName: assignedSp?.name ?? null,
            memberStatuses,
            subProjects: subProjectList,
            onNameChange: (name: string) =>
              handlersRef.current.onPodNameChange?.(pod.id, name),
            onColorChange: (color: string) =>
              handlersRef.current.onPodColorChange?.(pod.id, color),
            onDelete: () => handlersRef.current.onDeletePod?.(pod.id),
            onAssignSubProject: (subProjectId: string | null) =>
              handlersRef.current.onPodAssignSubProject?.(pod.id, subProjectId),
          } satisfies PodNodeData,
        });
      }
    }

    return tileNodes;
  }, [
    allTilesSummary,
    canSend,
    commitNodeSize,
    getStatusForTile,
    models,
    pods,
    projectId,
    resolveModelsForTile,
    subProjects,
    taskBoard,
    tileIds,
    tiles,
    updateNodeSize,
  ]);

  useEffect(() => {
    setNodes(() =>
      nodesFromTiles.map((node) => {
        const override = resizeOverridesRef.current.get(node.id);
        if (!override) return node;
        const widthDelta = Math.abs(override.width - (node.width ?? 0));
        const heightDelta = Math.abs(override.height - (node.height ?? 0));
        if (widthDelta < 0.5 && heightDelta < 0.5) {
          resizeOverridesRef.current.delete(node.id);
          return node;
        }
        return { ...node, width: override.width, height: override.height };
      })
    );
  }, [nodesFromTiles, setNodes]);

  const handleMove: OnMove = useCallback(
    (_event, viewport) => {
      onUpdateTransform({
        zoom: viewport.zoom,
        offsetX: viewport.x,
        offsetY: viewport.y,
      });
    },
    [onUpdateTransform]
  );

  const handleNodeDragStart = useCallback(
    (_: React.MouseEvent, node: AnyNode) => {
      dragOriginsRef.current.set(node.id, { ...node.position });
    },
    []
  );

  const handleNodeDragStop = useCallback(
    (_: React.MouseEvent, node: AnyNode) => {
      // Route to correct handler based on node type
      if (node.type === "taskBoard") {
        handlersRef.current.onTaskBoardMove?.(node.position);
      } else if (node.type === "pod") {
        const podId = node.id.replace("pod-", "");
        handlersRef.current.onPodMove?.(podId, node.position);
      } else if (node.type === "projectFolder") {
        const spId = node.id.replace("folder-", "");
        handlersRef.current.onSubProjectMove?.(spId, node.position);
      } else {
        // Agent tile - check for pod overlap first, then swap overlap
        if (node.type === "agentTile") {
          const draggedRect = {
            x: node.position.x,
            y: node.position.y,
            w: (node.width as number) ?? 300,
            h: (node.height as number) ?? 400,
          };

          // Check overlap with pod nodes
          if (handlersRef.current.onAddTileToPod && pods) {
            for (const pod of pods) {
              const podRect = {
                x: pod.position.x,
                y: pod.position.y,
                w: POD_NODE_SIZE.width,
                h: POD_NODE_SIZE.height,
              };
              const overlapX = draggedRect.x < podRect.x + podRect.w && draggedRect.x + draggedRect.w > podRect.x;
              const overlapY = draggedRect.y < podRect.y + podRect.h && draggedRect.y + draggedRect.h > podRect.y;
              if (overlapX && overlapY) {
                handlersRef.current.onAddTileToPod(node.id, pod.id);
                onMoveTile(node.id, node.position);
                dragOriginsRef.current.delete(node.id);
                return;
              }
            }
          }

          // Check for agent swap overlap
          if (handlersRef.current.onAgentSwap) {
            for (const tile of tiles) {
              if (tile.id === node.id) continue;
              const tileRect = {
                x: tile.position.x,
                y: tile.position.y,
                w: tile.size.width,
                h: tile.size.height,
              };
              const overlapX = draggedRect.x < tileRect.x + tileRect.w && draggedRect.x + draggedRect.w > tileRect.x;
              const overlapY = draggedRect.y < tileRect.y + tileRect.h && draggedRect.y + draggedRect.h > tileRect.y;
              if (overlapX && overlapY) {
                const origin = dragOriginsRef.current.get(node.id);
                handlersRef.current.onAgentSwap(node.id, tile.id);
                // Snap back to original position
                if (origin) {
                  onMoveTile(node.id, origin);
                }
                dragOriginsRef.current.delete(node.id);
                return;
              }
            }
          }
        }
        onMoveTile(node.id, node.position);
      }
      dragOriginsRef.current.delete(node.id);
    },
    [onMoveTile, pods, tiles]
  );

  const handleNodeClick = useCallback(
    (_: React.MouseEvent, node: AnyNode) => {
      if (node.id === selectedTileId) return;
      onSelectTile(node.id);
    },
    [onSelectTile, selectedTileId]
  );

  const handleSelectionChange = useCallback(
    ({ nodes: selectedNodes }: { nodes: AnyNode[] }) => {
      const nextSelection = selectedNodes[0]?.id ?? null;
      if (nextSelection === selectedTileId) return;
      onSelectTile(nextSelection);
    },
    [onSelectTile, selectedTileId]
  );

  const setViewportRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (viewportRef) {
        viewportRef.current = node;
      }
    },
    [viewportRef]
  );

  return (
    <ReactFlow
      ref={setViewportRef}
      className="canvas-surface h-full w-full"
      data-canvas-viewport
      nodes={nodes}
      edges={allEdges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onNodeDragStart={handleNodeDragStart}
      onNodeDragStop={handleNodeDragStop}
      onNodeClick={handleNodeClick}
      onSelectionChange={handleSelectionChange}
      onPaneClick={() => {
        if (selectedTileId !== null) {
          onSelectTile(null);
        }
      }}
      onMove={handleMove}
      fitView
      fitViewOptions={{ padding: 0.2 }}
      minZoom={0.1}
      maxZoom={2}
      defaultViewport={{
        x: transform.offsetX,
        y: transform.offsetY,
        zoom: transform.zoom,
      }}
    >
      <Background />
      <MiniMap />
      <Controls />
    </ReactFlow>
  );
};

export const CanvasFlow = (props: CanvasFlowProps) => (
  <ReactFlowProvider>
    <CanvasFlowInner {...props} />
  </ReactFlowProvider>
);
