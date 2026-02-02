import { useEffect, useRef, useState, useCallback } from "react";
import type { AgentTile } from "@/features/canvas/state/store";

type ConnectorLine = {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  status: string;
};

type HierarchyConnectorsProps = {
  tiles: AgentTile[];
  containerRef: React.RefObject<HTMLDivElement | null>;
  isDragging?: boolean;
};

function getStatusColor(status: string): string {
  switch (status) {
    case "running":
      return "rgb(52, 211, 153)"; // emerald-400
    case "error":
      return "rgb(251, 113, 133)"; // rose-400
    default:
      return "rgb(148, 163, 184)"; // slate-400
  }
}

export const HierarchyConnectors = ({
  tiles,
  containerRef,
  isDragging = false,
}: HierarchyConnectorsProps) => {
  const [lines, setLines] = useState<ConnectorLine[]>([]);
  const rafRef = useRef<number>(0);

  const computeLines = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const parentChildPairs: { parentId: string; childId: string; status: string }[] = [];
    const tileSet = new Set(tiles.map((t) => t.id));
    for (const tile of tiles) {
      if (tile.parentId && tileSet.has(tile.parentId)) {
        const parentTile = tiles.find((t) => t.id === tile.parentId);
        parentChildPairs.push({
          parentId: tile.parentId,
          childId: tile.id,
          status: parentTile?.status ?? "idle",
        });
      }
    }

    const containerRect = container.getBoundingClientRect();
    const scrollTop = container.scrollTop;
    const scrollLeft = container.scrollLeft;

    const nextLines: ConnectorLine[] = [];
    for (const pair of parentChildPairs) {
      const parentEl = container.querySelector(`[data-tile-id="${CSS.escape(pair.parentId)}"]`);
      const childEl = container.querySelector(`[data-tile-id="${CSS.escape(pair.childId)}"]`);
      if (!parentEl || !childEl) continue;

      const pRect = parentEl.getBoundingClientRect();
      const cRect = childEl.getBoundingClientRect();

      const x1 = pRect.left + pRect.width / 2 - containerRect.left + scrollLeft;
      const y1 = pRect.bottom - containerRect.top + scrollTop;
      const x2 = cRect.left + cRect.width / 2 - containerRect.left + scrollLeft;
      const y2 = cRect.top - containerRect.top + scrollTop;

      nextLines.push({
        key: `${pair.parentId}-${pair.childId}`,
        x1,
        y1,
        x2,
        y2,
        status: pair.status,
      });
    }

    setLines(nextLines);
  }, [tiles, containerRef]);

  useEffect(() => {
    const recompute = () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(computeLines);
    };

    recompute();

    const container = containerRef.current;
    if (container) {
      container.addEventListener("scroll", recompute);
    }
    window.addEventListener("resize", recompute);

    // Recompute after layout settles
    const timer = setTimeout(recompute, 100);

    return () => {
      cancelAnimationFrame(rafRef.current);
      clearTimeout(timer);
      if (container) {
        container.removeEventListener("scroll", recompute);
      }
      window.removeEventListener("resize", recompute);
    };
  }, [computeLines, containerRef]);

  if (lines.length === 0) return null;

  // Find SVG bounds
  const maxX = Math.max(...lines.flatMap((l) => [l.x1, l.x2])) + 20;
  const maxY = Math.max(...lines.flatMap((l) => [l.y1, l.y2])) + 20;

  return (
    <svg
      className={`hierarchy-connector pointer-events-none absolute left-0 top-0 ${isDragging ? "opacity-20" : "opacity-50"}`}
      style={{ width: maxX, height: maxY }}
      aria-hidden="true"
    >
      {lines.map((line) => {
        const midY = (line.y1 + line.y2) / 2;
        const d = `M ${line.x1} ${line.y1} C ${line.x1} ${midY}, ${line.x2} ${midY}, ${line.x2} ${line.y2}`;
        return (
          <path
            key={line.key}
            d={d}
            fill="none"
            stroke={getStatusColor(line.status)}
            strokeWidth={1.5}
            strokeDasharray={isDragging ? "4 4" : "none"}
          />
        );
      })}
    </svg>
  );
};
