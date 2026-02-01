export type ViewMode = "grid" | "board" | "canvas";

const KEY = "openclaw-view-mode";

export const readViewMode = (): ViewMode => {
  if (typeof window === "undefined") return "canvas";
  const stored = localStorage.getItem(KEY);
  if (stored === "grid" || stored === "board" || stored === "canvas") return stored;
  return "canvas";
};

export const writeViewMode = (mode: ViewMode): void => {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY, mode);
};
