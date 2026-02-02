import type { ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";

type GridTierProps = {
  label: string;
  tier: number;
  children: ReactNode;
};

export const GridTier = ({ label, tier, children }: GridTierProps) => {
  const { setNodeRef, isOver } = useDroppable({
    id: `tier-${tier}`,
  });

  return (
    <div
      ref={setNodeRef}
      className={`grid-tier ${isOver ? "drag-over-valid" : ""}`}
      data-tier={tier}
    >
      <div className="grid-tier-header">
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
          {label}
        </span>
        <div className="ml-3 h-px flex-1 bg-slate-200/60" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {children}
      </div>
    </div>
  );
};
