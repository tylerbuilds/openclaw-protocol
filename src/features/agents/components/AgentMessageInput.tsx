import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import { Settings, Trash2 } from "lucide-react";

type AgentMessageInputProps = {
  draft: string;
  canSend: boolean;
  isRunning: boolean;
  hasOutput: boolean;
  onDraftChange: (value: string) => void;
  onSend: (message: string) => void;
  onSettingsOpen: () => void;
  onClearChat: () => void;
  /** Whether to use nodrag class (for canvas tiles) */
  canvasMode?: boolean;
};

export const AgentMessageInput = ({
  draft,
  canSend,
  isRunning,
  hasOutput,
  onDraftChange,
  onSend,
  onSettingsOpen,
  onClearChat,
  canvasMode = false,
}: AgentMessageInputProps) => {
  const draftRef = useRef<HTMLTextAreaElement | null>(null);

  const resizeDraft = useCallback(() => {
    const el = draftRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
    el.style.overflowY = el.scrollHeight > el.clientHeight ? "auto" : "hidden";
  }, []);

  useEffect(() => {
    resizeDraft();
  }, [resizeDraft, draft]);

  const nodrag = canvasMode ? "nodrag" : "";

  return (
    <div className="mt-2 flex items-end gap-2">
      <div className="relative">
        <button
          className={`${nodrag} flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white/80 text-slate-600 transition active:scale-95 hover:bg-white`}
          type="button"
          data-testid="agent-options-toggle"
          aria-label="Agent options"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onSettingsOpen();
          }}
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
      {hasOutput ? (
        <button
          className={`${nodrag} flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white/80 text-slate-400 transition active:scale-95 hover:bg-white hover:text-slate-600`}
          type="button"
          aria-label="Clear chat"
          title="Clear chat"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onClearChat();
          }}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      ) : null}
      <textarea
        ref={draftRef}
        rows={1}
        className="max-h-32 flex-1 resize-none rounded-2xl border border-slate-200 bg-white/90 px-3 py-2 text-xs text-slate-900 outline-none"
        value={draft}
        onChange={(event) => {
          onDraftChange(event.target.value);
          resizeDraft();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey) return;
          event.preventDefault();
          if (!canSend || isRunning) return;
          const message = draft.trim();
          if (!message) return;
          onSend(message);
        }}
        placeholder="type a message"
      />
      <button
        className="rounded-full bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-400"
        type="button"
        onClick={() => onSend(draft)}
        disabled={!canSend || isRunning || !draft.trim()}
      >
        Send
      </button>
    </div>
  );
};
