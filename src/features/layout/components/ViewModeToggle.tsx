import type { ViewMode } from "@/features/layout/state/viewMode";

type ViewModeToggleProps = {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
};

const modes: { value: ViewMode; label: string; icon: string }[] = [
  { value: "grid", label: "Grid", icon: "⊞" },
  { value: "board", label: "Board", icon: "☰" },
  { value: "canvas", label: "Canvas", icon: "◎" },
];

export const ViewModeToggle = ({ value, onChange }: ViewModeToggleProps) => {
  return (
    <div className="inline-flex items-center rounded-full border border-slate-200 bg-white/70 p-0.5">
      {modes.map((mode) => (
        <button
          key={mode.value}
          type="button"
          className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-wide transition ${
            value === mode.value
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-500 hover:text-slate-700"
          }`}
          onClick={() => onChange(mode.value)}
          aria-label={`Switch to ${mode.label} view`}
        >
          <span aria-hidden="true">{mode.icon}</span>
          {mode.label}
        </button>
      ))}
    </div>
  );
};
