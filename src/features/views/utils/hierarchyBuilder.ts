import type { AgentTile } from "@/features/canvas/state/store";

export type TierGroup = {
  tier: number;
  label: string;
  agents: AgentTile[];
};

const TIER_LABELS: Record<number, string> = {
  0: "Leadership",
  1: "Sub-Agents",
  2: "Sub-Sub-Agents",
};

const tierLabel = (tier: number): string =>
  TIER_LABELS[tier] ?? `Tier ${tier}`;

const ROLE_PRIORITY: Record<string, number> = {
  overseer: 0,
  pm: 1,
  lead: 2,
  analyst: 3,
  coding: 4,
  research: 5,
  marketing: 6,
  content: 7,
};

const LEVEL_PRIORITY: Record<string, number> = {
  lead: 0,
  specialist: 1,
  intern: 2,
};

function compareTiles(a: AgentTile, b: AgentTile): number {
  // Role priority
  const ra = ROLE_PRIORITY[a.role] ?? 99;
  const rb = ROLE_PRIORITY[b.role] ?? 99;
  if (ra !== rb) return ra - rb;

  // Level priority
  const la = LEVEL_PRIORITY[a.level ?? ""] ?? 99;
  const lb = LEVEL_PRIORITY[b.level ?? ""] ?? 99;
  if (la !== lb) return la - lb;

  // Sort order
  const sa = a.sortOrder ?? 0;
  const sb = b.sortOrder ?? 0;
  if (sa !== sb) return sa - sb;

  // Name fallback
  return a.name.localeCompare(b.name);
}

/**
 * BFS grouping of tiles by parentId depth.
 * Tier 0 = root agents (parentId null/undefined or overseer role).
 * Orphaned tiles (parent not found) are placed at tier 0.
 */
export function buildTierGroups(tiles: AgentTile[]): TierGroup[] {
  if (tiles.length === 0) return [];

  const byId = new Map<string, AgentTile>();
  for (const t of tiles) byId.set(t.id, t);

  const childrenOf = new Map<string, AgentTile[]>();
  const roots: AgentTile[] = [];

  for (const t of tiles) {
    if (!t.parentId || !byId.has(t.parentId)) {
      roots.push(t);
    } else {
      const siblings = childrenOf.get(t.parentId) ?? [];
      siblings.push(t);
      childrenOf.set(t.parentId, siblings);
    }
  }

  const tierMap = new Map<number, AgentTile[]>();
  tierMap.set(0, roots);

  const MAX_TIER = 10;
  const visited = new Set<string>(roots.map((t) => t.id));

  // BFS with cycle guard and depth limit
  let currentTier = 0;
  let queue = [...roots];
  while (queue.length > 0) {
    const nextQueue: AgentTile[] = [];
    for (const parent of queue) {
      const children = childrenOf.get(parent.id);
      if (children) {
        const nextTier = Math.min(currentTier + 1, MAX_TIER);
        for (const child of children) {
          if (visited.has(child.id)) continue; // cycle guard
          visited.add(child.id);
          const existing = tierMap.get(nextTier) ?? [];
          existing.push(child);
          tierMap.set(nextTier, existing);
          if (nextTier < MAX_TIER) nextQueue.push(child);
        }
      }
    }
    currentTier++;
    queue = nextQueue;
  }

  // Recover orphaned tiles (in cycles or otherwise missed by BFS)
  for (const t of tiles) {
    if (!visited.has(t.id)) {
      roots.push(t);
      visited.add(t.id);
    }
  }
  tierMap.set(0, roots);

  const groups: TierGroup[] = [];
  for (const [tier, agents] of tierMap) {
    if (agents.length === 0) continue;
    agents.sort(compareTiles);
    groups.push({ tier, label: tierLabel(tier), agents });
  }
  groups.sort((a, b) => a.tier - b.tier);

  return groups;
}

/** Check if any tile has a parentId pointing to another tile in the set. */
export function hasHierarchy(tiles: AgentTile[]): boolean {
  const ids = new Set(tiles.map((t) => t.id));
  return tiles.some((t) => t.parentId && ids.has(t.parentId));
}

/** Find which tier a tile belongs to. */
export function getTierForTile(
  tileId: string,
  tierGroups: TierGroup[]
): number | null {
  for (const group of tierGroups) {
    if (group.agents.some((a) => a.id === tileId)) return group.tier;
  }
  return null;
}

/** Find the most likely parent for a tile being dropped into a given tier. */
export function findParentForTier(
  targetTier: number,
  nearTileId: string,
  tierGroups: TierGroup[],
  allTiles: AgentTile[]
): string | null {
  if (targetTier === 0) return null;

  // If dropping near a specific tile, use that tile's parent
  const nearTile = allTiles.find((t) => t.id === nearTileId);
  if (nearTile?.parentId) return nearTile.parentId;

  // Otherwise find the first agent in the tier above
  const parentTier = tierGroups.find((g) => g.tier === targetTier - 1);
  return parentTier?.agents[0]?.id ?? null;
}
