import type { AgentTile } from "@/features/canvas/state/store";
import type { TaskBoard, BoardTask } from "@/lib/projects/types";

type BoardViewProps = {
  taskBoard: TaskBoard | null | undefined;
  tiles: AgentTile[];
  onCreateTaskBoard?: () => void;
  onUpdateTask?: (taskId: string, patch: Partial<BoardTask>) => void;
  onAddTask?: () => void;
  onRemoveTask?: (taskId: string) => void;
};

type TaskStatus = "backlog" | "todo" | "in_progress" | "review" | "done";

const COLUMNS: { status: TaskStatus; label: string; color: string }[] = [
  { status: "backlog", label: "Backlog", color: "border-slate-300" },
  { status: "todo", label: "To Do", color: "border-sky-300" },
  { status: "in_progress", label: "In Progress", color: "border-amber-300" },
  { status: "review", label: "Review", color: "border-violet-300" },
  { status: "done", label: "Done", color: "border-emerald-300" },
];

const priorityColor: Record<string, string> = {
  critical: "bg-rose-100 text-rose-700",
  high: "bg-orange-100 text-orange-700",
  medium: "bg-amber-100 text-amber-700",
  low: "bg-slate-100 text-slate-500",
};

const TaskCard = ({
  task,
  tiles,
  onDragStart,
}: {
  task: BoardTask;
  tiles: AgentTile[];
  onDragStart: (event: React.DragEvent, taskId: string) => void;
}) => {
  const assignees = task.assignedTileIds
    .map((id) => tiles.find((t) => t.id === id))
    .filter(Boolean);

  return (
    <div
      className="cursor-grab rounded-2xl border border-slate-200 bg-white/90 p-3 shadow-sm transition hover:shadow-md active:cursor-grabbing"
      draggable
      onDragStart={(e) => onDragStart(e, task.id)}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">{task.title}</span>
        <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${priorityColor[task.priority] ?? "bg-slate-100 text-slate-500"}`}>
          {task.priority}
        </span>
      </div>
      {task.description ? (
        <div className="mt-1 text-[10px] text-slate-400 line-clamp-2">
          {task.description}
        </div>
      ) : null}
      <div className="mt-2 flex items-center gap-1.5">
        {task.labels.map((label) => (
          <span key={label} className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-500">
            {label}
          </span>
        ))}
      </div>
      {assignees.length > 0 ? (
        <div className="mt-2 flex items-center gap-1">
          {assignees.map((agent) => (
            <span key={agent!.id} className="text-[9px] font-semibold text-slate-400">
              {agent!.name}
            </span>
          ))}
        </div>
      ) : null}
      {task.storyPoints ? (
        <span className="mt-1 inline-block rounded-full bg-slate-50 px-1.5 py-0.5 text-[9px] font-semibold text-slate-400">
          {task.storyPoints}pts
        </span>
      ) : null}
    </div>
  );
};

export const BoardView = ({
  taskBoard,
  tiles,
  onCreateTaskBoard,
  onUpdateTask,
  onAddTask,
}: BoardViewProps) => {
  if (!taskBoard) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="text-sm text-slate-400">No task board exists yet.</div>
          {onCreateTaskBoard ? (
            <button
              type="button"
              className="rounded-full bg-slate-900 px-5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
              onClick={onCreateTaskBoard}
            >
              Create Task Board
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const tasksByStatus = new Map<TaskStatus, BoardTask[]>();
  for (const col of COLUMNS) {
    tasksByStatus.set(col.status, []);
  }
  for (const task of taskBoard.tasks) {
    const list = tasksByStatus.get(task.status as TaskStatus);
    if (list) list.push(task);
  }

  const handleDragStart = (event: React.DragEvent, taskId: string) => {
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  };

  const handleDrop = (event: React.DragEvent, targetStatus: TaskStatus) => {
    event.preventDefault();
    const taskId = event.dataTransfer.getData("text/plain");
    if (!taskId || !onUpdateTask) return;
    onUpdateTask(taskId, { status: targetStatus });
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };

  return (
    <div className="flex h-full overflow-x-auto p-4">
      <div className="flex gap-4">
        {COLUMNS.map((col) => {
          const tasks = tasksByStatus.get(col.status) ?? [];
          return (
            <div
              key={col.status}
              className={`flex w-[280px] flex-shrink-0 flex-col rounded-2xl border-t-4 bg-slate-50/60 ${col.color}`}
              onDrop={(e) => handleDrop(e, col.status)}
              onDragOver={handleDragOver}
            >
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {col.label}
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                  {tasks.length}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-2 overflow-auto px-3 pb-3">
                {tasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    tiles={tiles}
                    onDragStart={handleDragStart}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {onAddTask ? (
        <div className="ml-4 flex items-start pt-3">
          <button
            type="button"
            className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-semibold uppercase text-slate-500 transition hover:bg-slate-50"
            onClick={onAddTask}
          >
            + Task
          </button>
        </div>
      ) : null}
    </div>
  );
};
