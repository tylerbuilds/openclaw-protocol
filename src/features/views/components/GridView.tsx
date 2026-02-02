import { useCallback, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates } from "@dnd-kit/sortable";

import type { AgentTile } from "@/features/canvas/state/store";
import type { Pod } from "@/lib/projects/types";
import type { GatewayStatus } from "@/lib/gateway/GatewayClient";
import { AgentAvatar } from "@/features/canvas/components/AgentAvatar";
import {
  buildTierGroups,
  hasHierarchy,
  getTierForTile,
  findParentForTier,
} from "../utils/hierarchyBuilder";
import { GridTier } from "./GridTier";
import { HierarchyConnectors } from "./HierarchyConnectors";
import { DraggableAgentCard } from "./DraggableAgentCard";

type GridViewProps = {
  tiles: AgentTile[];
  pods?: Pod[];
  selectedTileId: string | null;
  onSelectTile: (id: string) => void;
  onTileReorder?: (tileId: string, sortOrder: number) => void;
  onTileReparent?: (tileId: string, parentId: string | null, sortOrder: number) => void;
  getStatusForTile?: (tile: { clawMeta?: { gatewayPort: number; gatewayToken?: string | null } | null }) => GatewayStatus | null;
  onPodNameChange?: (podId: string, name: string) => void;
  onPodColorChange?: (podId: string, color: string) => void;
  onDeletePod?: (podId: string) => void;
  onAddTileToPod?: (tileId: string, podId: string) => void;
  onRemoveTileFromPod?: (tileId: string) => void;
};

export const AgentGridCard = ({
  tile,
  isSelected,
  onClick,
}: {
  tile: AgentTile;
  isSelected: boolean;
  onClick: () => void;
}) => {
  const avatarSeed = tile.avatarSeed ?? tile.agentId;
  const statusColor =
    tile.status === "running"
      ? "bg-emerald-200 text-emerald-900"
      : tile.status === "error"
        ? "bg-rose-200 text-rose-900"
        : "bg-amber-200 text-amber-900";

  const lastMessage =
    tile.outputLines.length > 0
      ? tile.outputLines[tile.outputLines.length - 1].slice(0, 100)
      : tile.streamText
        ? tile.streamText.slice(0, 100)
        : null;

  const isOverseer = tile.role === "overseer";

  return (
    <button
      type="button"
      data-tile-id={tile.id}
      className={`mc-agent-grid-card flex flex-col items-center gap-3 rounded-3xl border bg-white/80 p-5 text-left shadow-sm backdrop-blur transition hover:shadow-md ${
        isSelected ? "border-slate-400 ring-2 ring-slate-200" : "border-slate-200"
      } ${isOverseer ? "ring-2 ring-amber-400/40" : ""}`}
      onClick={onClick}
    >
      <AgentAvatar
        seed={avatarSeed}
        name={tile.name}
        imageUrl={tile.avatarImageUrl}
        size={64}
        isSelected={isSelected}
      />
      <div className="flex w-full flex-col items-center gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          {tile.name}
        </span>
        <div className="flex items-center gap-1.5">
          <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${statusColor}`}>
            {tile.status}
          </span>
          {tile.locked ? (
            <span className="text-[9px] text-amber-500">&#128274;</span>
          ) : null}
          {tile.level ? (
            <span className="text-[9px] font-semibold uppercase text-slate-400">
              {tile.level}
            </span>
          ) : null}
        </div>
      </div>
      {lastMessage ? (
        <div className="w-full truncate rounded-xl bg-slate-50 px-3 py-2 text-[10px] text-slate-500">
          {lastMessage}
        </div>
      ) : null}
      {tile.instanceStats ? (
        <div className="text-[10px] text-slate-400">
          Tasks: {tile.instanceStats.tasksCompleted}/{tile.instanceStats.tasksCompleted + tile.instanceStats.tasksInProgress}
        </div>
      ) : null}
      {(tile.tasks?.length ?? 0) > 0 ? (
        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[9px] font-semibold text-indigo-600">
          {tile.tasks!.length} task{tile.tasks!.length !== 1 ? "s" : ""}
        </span>
      ) : null}
    </button>
  );
};

function computeSortOrder(
  agents: AgentTile[],
  activeId: string,
  overId: string
): number {
  const filtered = agents.filter((a) => a.id !== activeId);
  const overIndex = filtered.findIndex((a) => a.id === overId);
  if (overIndex < 0) return (filtered.length + 1) * 10;

  if (overIndex === 0) {
    // Insert before the first item
    const first = filtered[0]?.sortOrder ?? 10;
    return first - 10;
  }

  const before = filtered[overIndex - 1]?.sortOrder ?? 0;
  const at = filtered[overIndex]?.sortOrder ?? (before + 20);

  // If gap is too small, renormalize the whole list first
  if (at - before < 2) {
    // Compute a fresh slot: renormalize positions conceptually
    return before + 1;
  }

  return Math.round((before + at) / 2);
}

export const GridView = ({
  tiles,
  pods,
  selectedTileId,
  onSelectTile,
  onTileReorder,
  onTileReparent,
  onPodNameChange,
  onPodColorChange,
  onDeletePod,
  onAddTileToPod,
  onRemoveTileFromPod,
}: GridViewProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const hasPods = (pods?.length ?? 0) > 0;
  const showHierarchy = useMemo(() => !hasPods && hasHierarchy(tiles), [tiles, hasPods]);
  const tierGroups = useMemo(
    () => (showHierarchy ? buildTierGroups(tiles) : []),
    [tiles, showHierarchy]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const activeTile = activeDragId
    ? tiles.find((t) => t.id === activeDragId) ?? null
    : null;

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  }, []);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      setActiveDragId(null);
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const activeId = String(active.id);
      const overId = String(over.id);

      if (!showHierarchy) {
        // Flat mode: just reorder
        const order = computeSortOrder(tiles, activeId, overId);
        onTileReorder?.(activeId, order);
        return;
      }

      const draggedTier = getTierForTile(activeId, tierGroups);

      // over target may be a tile ID or a tier droppable zone ("tier-N")
      let targetTier = getTierForTile(overId, tierGroups);
      let resolvedOverTileId = overId;

      if (targetTier === null) {
        // Check if dropped on a tier droppable zone
        const tierMatch = overId.match(/^tier-(\d+)$/);
        if (tierMatch) {
          targetTier = Number(tierMatch[1]);
          // Use the last tile in the target tier as reference (append to end)
          const targetGroup = tierGroups.find((g) => g.tier === targetTier);
          resolvedOverTileId = targetGroup?.agents[targetGroup.agents.length - 1]?.id ?? "";
        } else {
          return; // Unknown drop target
        }
      }

      if (draggedTier === null) return;

      if (draggedTier === targetTier) {
        // Same tier: reorder
        const group = tierGroups.find((g) => g.tier === draggedTier);
        if (!group) return;
        const order = computeSortOrder(group.agents, activeId, resolvedOverTileId);
        onTileReorder?.(activeId, order);
      } else {
        // Cross tier: reparent
        const newParentId = findParentForTier(
          targetTier,
          resolvedOverTileId,
          tierGroups,
          tiles
        );
        const targetGroup = tierGroups.find((g) => g.tier === targetTier);
        const order = targetGroup
          ? computeSortOrder(targetGroup.agents, activeId, resolvedOverTileId)
          : 0;
        onTileReparent?.(activeId, newParentId, order);
      }
    },
    [tiles, tierGroups, showHierarchy, onTileReorder, onTileReparent]
  );

  const handleDragCancel = useCallback(() => {
    setActiveDragId(null);
  }, []);

  if (tiles.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-sm text-slate-400">No agents in this workspace.</div>
      </div>
    );
  }

  // Pod-grouped grid
  if (hasPods && pods) {
    const tileIdToPod = new Map<string, string>();
    for (const pod of pods) {
      for (const tid of pod.tileIds) {
        tileIdToPod.set(tid, pod.id);
      }
    }
    const ungrouped = tiles.filter((t) => !tileIdToPod.has(t.id));

    return (
      <div className="h-full overflow-auto p-6">
        <div className="flex flex-col gap-6">
          {pods.map((pod) => {
            const podTiles = tiles.filter((t) => pod.tileIds.includes(t.id));
            return (
              <PodGroupContainer
                key={pod.id}
                pod={pod}
                agentCount={podTiles.length}
                onPodNameChange={onPodNameChange}
                onPodColorChange={onPodColorChange}
                onDeletePod={onDeletePod}
                onDropTile={onAddTileToPod ? (tileId) => onAddTileToPod(tileId, pod.id) : undefined}
              >
                {podTiles.length === 0 ? (
                  <div className="py-4 text-center text-[10px] text-slate-400">
                    Drop agents here or use the pod picker below
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {podTiles.map((tile) => (
                      <AgentCardWithPodControls
                        key={tile.id}
                        tile={tile}
                        isSelected={tile.id === selectedTileId}
                        onClick={() => onSelectTile(tile.id)}
                        currentPodId={pod.id}
                        pods={pods}
                        onAssignPod={onAddTileToPod}
                        onRemoveFromPod={onRemoveTileFromPod}
                      />
                    ))}
                  </div>
                )}
              </PodGroupContainer>
            );
          })}
          {ungrouped.length > 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/40 p-4">
              <div className="mb-3 flex items-center gap-2 px-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Ungrouped
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold text-slate-400">
                  {ungrouped.length}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {ungrouped.map((tile) => (
                  <AgentCardWithPodControls
                    key={tile.id}
                    tile={tile}
                    isSelected={tile.id === selectedTileId}
                    onClick={() => onSelectTile(tile.id)}
                    pods={pods}
                    onAssignPod={onAddTileToPod}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // Flat grid (no hierarchy)
  if (!showHierarchy) {
    const tileIds = tiles.map((t) => t.id);
    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="h-full overflow-auto p-6">
          <SortableContext items={tileIds} strategy={rectSortingStrategy}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {tiles.map((tile) => (
                <DraggableAgentCard
                  key={tile.id}
                  tile={tile}
                  isSelected={tile.id === selectedTileId}
                  onClick={() => onSelectTile(tile.id)}
                />
              ))}
            </div>
          </SortableContext>
        </div>
        <DragOverlay>
          {activeTile ? (
            <div className="mc-agent-grid-card drag-overlay">
              <AgentGridCard
                tile={activeTile}
                isSelected={false}
                onClick={() => {}}
              />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    );
  }

  // Hierarchy grid with tiers + DnD
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div ref={containerRef} className="relative h-full overflow-auto p-6">
        <HierarchyConnectors
          tiles={tiles}
          containerRef={containerRef}
          isDragging={activeDragId !== null}
        />
        <div className="relative z-10 flex flex-col gap-8">
          {tierGroups.map((group) => (
            <GridTier key={group.tier} label={group.label} tier={group.tier}>
              <SortableContext
                items={group.agents.map((a) => a.id)}
                strategy={rectSortingStrategy}
              >
                {group.agents.map((tile) => (
                  <DraggableAgentCard
                    key={tile.id}
                    tile={tile}
                    isSelected={tile.id === selectedTileId}
                    onClick={() => onSelectTile(tile.id)}
                  />
                ))}
              </SortableContext>
            </GridTier>
          ))}
        </div>
      </div>
      <DragOverlay>
        {activeTile ? (
          <div className="mc-agent-grid-card drag-overlay">
            <AgentGridCard
              tile={activeTile}
              isSelected={false}
              onClick={() => {}}
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
};

// --- Pod Group Container (droppable) ---

import { POD_COLORS } from "@/features/canvas/components/PodNode";

const DRAG_TILE_MIME = "application/x-tile-id";

const PodGroupContainer = ({
  pod,
  agentCount,
  children,
  onPodNameChange,
  onPodColorChange,
  onDeletePod,
  onDropTile,
}: {
  pod: Pod;
  agentCount?: number;
  children: React.ReactNode;
  onPodNameChange?: (podId: string, name: string) => void;
  onPodColorChange?: (podId: string, color: string) => void;
  onDeletePod?: (podId: string) => void;
  onDropTile?: (tileId: string) => void;
}) => {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(pod.name);
  const [showColors, setShowColors] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const handleNameSubmit = () => {
    const trimmed = editName.trim();
    if (trimmed && trimmed !== pod.name) {
      onPodNameChange?.(pod.id, trimmed);
    }
    setEditing(false);
  };

  const handleNativeDragOver = (e: React.DragEvent) => {
    if (!onDropTile) return;
    if (e.dataTransfer.types.includes(DRAG_TILE_MIME)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDragOver(true);
    }
  };

  const handleNativeDragLeave = () => setDragOver(false);

  const handleNativeDrop = (e: React.DragEvent) => {
    setDragOver(false);
    if (!onDropTile) return;
    const tileId = e.dataTransfer.getData(DRAG_TILE_MIME);
    if (tileId) {
      e.preventDefault();
      onDropTile(tileId);
    }
  };

  return (
    <div
      className={`rounded-2xl border-t-4 p-4 backdrop-blur transition-colors ${dragOver ? "bg-white/80 ring-2 ring-offset-1" : "bg-white/50"}`}
      style={{ borderTopColor: pod.color, ...(dragOver ? { ringColor: pod.color } : {}) }}
      onDragOver={handleNativeDragOver}
      onDragLeave={handleNativeDragLeave}
      onDrop={handleNativeDrop}
    >
      <div className="mb-3 flex items-center gap-2 px-1">
        <span
          className="h-3 w-3 shrink-0 cursor-pointer rounded-full"
          style={{ backgroundColor: pod.color }}
          onClick={() => setShowColors((v) => !v)}
        />
        {editing ? (
          <input
            className="rounded border border-slate-300 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 outline-none focus:border-slate-400"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            onBlur={handleNameSubmit}
            onKeyDown={(e) => { if (e.key === "Enter") handleNameSubmit(); if (e.key === "Escape") setEditing(false); }}
            autoFocus
          />
        ) : (
          <span
            className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-slate-600"
            onDoubleClick={() => { setEditName(pod.name); setEditing(true); }}
          >
            {pod.name}
          </span>
        )}
        {agentCount !== undefined ? (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold text-slate-400">
            {agentCount}
          </span>
        ) : null}
        {(pod.tasks?.length ?? 0) > 0 ? (
          <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[9px] font-semibold text-indigo-600">
            {pod.tasks!.length} task{pod.tasks!.length !== 1 ? "s" : ""}
          </span>
        ) : null}
        {onDeletePod ? (
          <button
            type="button"
            className="ml-auto text-[10px] text-slate-400 transition hover:text-rose-500"
            onClick={() => onDeletePod(pod.id)}
            title="Delete pod"
          >
            x
          </button>
        ) : null}
      </div>
      {showColors ? (
        <div className="mb-3 flex items-center gap-1.5 px-1">
          {POD_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`h-5 w-5 rounded-full border-2 transition ${pod.color === c ? "border-slate-600 scale-110" : "border-transparent hover:scale-105"}`}
              style={{ backgroundColor: c }}
              onClick={() => { onPodColorChange?.(pod.id, c); setShowColors(false); }}
            />
          ))}
        </div>
      ) : null}
      {children}
    </div>
  );
};

// --- Agent card wrapper with pod assignment controls ---

const AgentCardWithPodControls = ({
  tile,
  isSelected,
  onClick,
  currentPodId,
  pods,
  onAssignPod,
  onRemoveFromPod,
}: {
  tile: AgentTile;
  isSelected: boolean;
  onClick: () => void;
  currentPodId?: string;
  pods: Pod[];
  onAssignPod?: (tileId: string, podId: string) => void;
  onRemoveFromPod?: (tileId: string) => void;
}) => {
  const [showPicker, setShowPicker] = useState(false);

  const handleNativeDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData(DRAG_TILE_MIME, tile.id);
    e.dataTransfer.effectAllowed = "move";
  };

  return (
    <div className="group relative" draggable onDragStart={handleNativeDragStart}>
      <AgentGridCard tile={tile} isSelected={isSelected} onClick={onClick} />
      {/* Pod assignment controls overlay */}
      <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
        {currentPodId && onRemoveFromPod ? (
          <button
            type="button"
            className="rounded-full bg-white/90 px-1.5 py-0.5 text-[9px] font-semibold text-rose-500 shadow-sm transition hover:bg-rose-50"
            onClick={(e) => { e.stopPropagation(); onRemoveFromPod(tile.id); }}
            title="Remove from pod"
          >
            Ungroup
          </button>
        ) : null}
        {onAssignPod ? (
          <div className="relative">
            <button
              type="button"
              className="rounded-full bg-white/90 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-600 shadow-sm transition hover:bg-indigo-50"
              onClick={(e) => { e.stopPropagation(); setShowPicker((v) => !v); }}
              title="Assign to pod"
            >
              {currentPodId ? "Move" : "Add to pod"}
            </button>
            {showPicker ? (
              <div className="absolute right-0 top-full z-20 mt-1 w-36 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                {pods
                  .filter((p) => p.id !== currentPodId)
                  .map((pod) => (
                    <button
                      key={pod.id}
                      type="button"
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[10px] font-semibold text-slate-600 transition hover:bg-slate-50"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAssignPod(tile.id, pod.id);
                        setShowPicker(false);
                      }}
                    >
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: pod.color }} />
                      {pod.name}
                    </button>
                  ))}
                {pods.filter((p) => p.id !== currentPodId).length === 0 ? (
                  <div className="px-2 py-1.5 text-[10px] text-slate-400">No other pods</div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};
