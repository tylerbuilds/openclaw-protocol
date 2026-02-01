import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { isTraceMarkdown, stripTraceMarkdown } from "@/lib/text/extractThinking";

type AgentChatTranscriptProps = {
  tileId: string;
  outputLines: string[];
  streamText: string | null;
  thinkingTrace: string | null;
  status: string;
  isOverseer?: boolean;
  /** Custom wheel handler to prevent canvas zoom in embedded mode */
  onWheel?: (event: React.WheelEvent<HTMLDivElement>) => void;
  /** Ref forwarding for external scroll control */
  outputRef?: React.RefObject<HTMLDivElement | null>;
};

export const AgentChatTranscript = ({
  tileId,
  outputLines,
  streamText,
  thinkingTrace,
  status,
  isOverseer = false,
  onWheel,
  outputRef: externalOutputRef,
}: AgentChatTranscriptProps) => {
  const internalOutputRef = useRef<HTMLDivElement | null>(null);
  const outputRef = externalOutputRef ?? internalOutputRef;

  const showThinking = status === "running" && Boolean(thinkingTrace);
  const showTranscript = outputLines.length > 0 || Boolean(streamText) || showThinking;
  const panelBorder = isOverseer ? "border-amber-300" : "border-slate-200";

  const scrollOutputToBottom = useCallback(() => {
    const el = outputRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [outputRef]);

  const handleOutputWheel = useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      if (onWheel) {
        onWheel(event);
        return;
      }
      const el = outputRef.current;
      if (!el) return;
      event.preventDefault();
      event.stopPropagation();
      const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
      const maxLeft = Math.max(0, el.scrollWidth - el.clientWidth);
      const nextTop = Math.max(0, Math.min(maxTop, el.scrollTop + event.deltaY));
      const nextLeft = Math.max(0, Math.min(maxLeft, el.scrollLeft + event.deltaX));
      el.scrollTop = nextTop;
      el.scrollLeft = nextLeft;
    },
    [onWheel, outputRef]
  );

  useEffect(() => {
    const raf = requestAnimationFrame(scrollOutputToBottom);
    return () => cancelAnimationFrame(raf);
  }, [scrollOutputToBottom, outputLines, streamText]);

  if (!showTranscript) return null;

  return (
    <div
      className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border ${panelBorder} bg-white/80 px-4 pb-4 pt-4 shadow-xl backdrop-blur`}
    >
      <div
        ref={outputRef}
        className="nowheel flex-1 overflow-auto rounded-2xl border border-slate-200 bg-white/60 p-3 text-xs text-slate-700"
        onWheel={handleOutputWheel}
        data-testid="agent-transcript"
      >
        <div className="flex flex-col gap-2">
          {showThinking ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800">
              <div className="agent-markdown">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {thinkingTrace}
                </ReactMarkdown>
              </div>
            </div>
          ) : null}
          {(() => {
            const nodes: React.ReactNode[] = [];
            for (let index = 0; index < outputLines.length; index += 1) {
              const line = outputLines[index];
              if (isTraceMarkdown(line)) {
                const traces = [stripTraceMarkdown(line)];
                let cursor = index + 1;
                while (
                  cursor < outputLines.length &&
                  isTraceMarkdown(outputLines[cursor])
                ) {
                  traces.push(stripTraceMarkdown(outputLines[cursor]));
                  cursor += 1;
                }
                nodes.push(
                  <details
                    key={`${tileId}-trace-${index}`}
                    className="rounded-xl border border-slate-200 bg-white/80 px-2 py-1 text-[11px] text-slate-600"
                  >
                    <summary className="cursor-pointer select-none font-semibold">
                      Thinking
                    </summary>
                    <div className="agent-markdown mt-1 text-slate-700">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {traces.join("\n")}
                      </ReactMarkdown>
                    </div>
                  </details>
                );
                index = cursor - 1;
                continue;
              }
              nodes.push(
                <div key={`${tileId}-line-${index}`} className="agent-markdown">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{line}</ReactMarkdown>
                </div>
              );
            }
            return nodes;
          })()}
          {streamText ? (
            <div className="agent-markdown text-slate-500">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {streamText}
              </ReactMarkdown>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
