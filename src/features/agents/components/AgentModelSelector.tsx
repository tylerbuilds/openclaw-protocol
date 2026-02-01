import type { GatewayModelChoice } from "@/lib/gateway/models";

type AgentModelSelectorProps = {
  model: string | null | undefined;
  thinkingLevel: string | null | undefined;
  models: GatewayModelChoice[];
  isLocked: boolean;
  onModelChange: (value: string | null) => void;
  onThinkingChange: (value: string | null) => void;
};

export const AgentModelSelector = ({
  model,
  thinkingLevel,
  models,
  isLocked,
  onModelChange,
  onThinkingChange,
}: AgentModelSelectorProps) => {
  const modelOptions = models.map((entry) => ({
    value: `${entry.provider}/${entry.id}`,
    label:
      entry.name === `${entry.provider}/${entry.id}`
        ? entry.name
        : `${entry.name} (${entry.provider}/${entry.id})`,
    reasoning: entry.reasoning,
  }));
  const modelValue = model ?? "";
  const modelOptionsWithFallback =
    modelValue && !modelOptions.some((option) => option.value === modelValue)
      ? [{ value: modelValue, label: modelValue, reasoning: undefined }, ...modelOptions]
      : modelOptions;
  const selectedModel = modelOptionsWithFallback.find(
    (option) => option.value === modelValue
  );
  const allowThinking = selectedModel?.reasoning !== false;

  return (
    <div className="rounded-3xl border border-slate-200 bg-white/80 p-4">
      <div className="grid gap-3 md:grid-cols-[1.2fr_1fr]">
        <label className="flex flex-col gap-2 text-xs font-semibold uppercase text-slate-500">
          <span>Model</span>
          <select
            className="h-10 rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            value={modelValue}
            disabled={isLocked}
            onChange={(event) => {
              const value = event.target.value.trim();
              onModelChange(value ? value : null);
            }}
          >
            {modelOptionsWithFallback.length === 0 ? (
              <option value="">No models found</option>
            ) : null}
            {modelOptionsWithFallback.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {allowThinking ? (
          <label className="flex flex-col gap-2 text-xs font-semibold uppercase text-slate-500">
            <span>Thinking</span>
            <select
              className="h-10 rounded-2xl border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              value={thinkingLevel ?? ""}
              disabled={isLocked}
              onChange={(event) => {
                const value = event.target.value.trim();
                onThinkingChange(value ? value : null);
              }}
            >
              <option value="">Default</option>
              <option value="off">Off</option>
              <option value="minimal">Minimal</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="xhigh">XHigh</option>
            </select>
          </label>
        ) : (
          <div />
        )}
      </div>
    </div>
  );
};
