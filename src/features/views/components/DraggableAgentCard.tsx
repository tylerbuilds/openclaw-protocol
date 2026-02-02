import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import type { AgentTile } from "@/features/canvas/state/store";
import { AgentGridCard } from "./GridView";

type DraggableAgentCardProps = {
  tile: AgentTile;
  isSelected: boolean;
  onClick: () => void;
};

export const DraggableAgentCard = ({
  tile,
  isSelected,
  onClick,
}: DraggableAgentCardProps) => {
  const isOverseer = tile.role === "overseer";
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: tile.id, disabled: isOverseer });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 50 : undefined,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <AgentGridCard tile={tile} isSelected={isSelected} onClick={onClick} />
    </div>
  );
};
