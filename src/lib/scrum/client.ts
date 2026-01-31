type ScrumTaskCreate = {
  title: string;
  description?: string;
  priority?: string;
  assignedAgent?: string;
};

type ScrumTaskUpdate = {
  taskId: string;
  status: string;
};

type ScrumBoardResult = {
  ok: boolean;
  data: Record<string, unknown[]>;
};

type ScrumSprintStart = {
  taskId: string;
  goal: string;
  workers: Array<{ focus: string; files: string[] }>;
};

type ScrumSprintStatus = {
  sprintId: string;
  status: string;
  workers: Array<{ id: string; status: string }>;
};

async function scrumFetch<T>(
  scrumPath: string,
  options?: RequestInit
): Promise<T> {
  const method = options?.method ?? "GET";
  const encodedPath = encodeURIComponent(scrumPath);
  const res = await fetch(`/api/scrum?path=${encodedPath}`, {
    ...options,
    method,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "Unknown error");
    throw new Error(`SCRUM API error (${res.status}): ${text}`);
  }
  return res.json() as Promise<T>;
}

export const createScrumTask = (payload: ScrumTaskCreate) =>
  scrumFetch<{ ok: boolean; data: { id: string } }>("/api/tasks", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const updateScrumTaskStatus = (payload: ScrumTaskUpdate) =>
  scrumFetch<{ ok: boolean }>(`/api/tasks/${payload.taskId}`, {
    method: "PATCH",
    body: JSON.stringify({ status: payload.status }),
  });

export const getScrumBoard = () =>
  scrumFetch<ScrumBoardResult>("/api/board");

export const startSprint = (payload: ScrumSprintStart) =>
  scrumFetch<{ ok: boolean; data: { id: string } }>("/api/sprints", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getSprintStatus = (sprintId: string) =>
  scrumFetch<ScrumSprintStatus>(`/api/sprints/${sprintId}`);

export const checkScrumHealth = async (): Promise<boolean> => {
  try {
    const res = await fetch("/api/scrum?path=/health", {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    const data = await res.json() as { status?: string };
    return data.status === "healthy";
  } catch {
    return false;
  }
};
