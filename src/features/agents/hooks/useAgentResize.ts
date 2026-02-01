import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import type { TileSize } from "@/features/canvas/state/store";
import { MAX_TILE_HEIGHT, MIN_TILE_SIZE } from "@/lib/canvasTileDefaults";

type UseAgentResizeOptions = {
  size: TileSize;
  outputLines: string[];
  streamText: string | null;
  thinkingTrace: string | null;
  onResize?: (size: TileSize) => void;
  onResizeEnd?: (size: TileSize) => void;
};

export const useAgentResize = ({
  size,
  outputLines,
  streamText,
  thinkingTrace,
  onResize,
  onResizeEnd,
}: UseAgentResizeOptions) => {
  const resizeStateRef = useRef<{
    active: boolean;
    axis: "height" | "width";
    startX?: number;
    startY?: number;
    startWidth?: number;
    startHeight?: number;
  } | null>(null);
  const userResizedRef = useRef(false);
  const resizeFrameRef = useRef<number | null>(null);
  const resizeSizeRef = useRef<TileSize>({
    width: size.width,
    height: size.height,
  });
  const resizeHandlersRef = useRef<{
    move: (event: PointerEvent) => void;
    stop: () => void;
  } | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    resizeSizeRef.current = {
      width: size.width,
      height: size.height,
    };
  }, [size.height, size.width]);

  const stopResize = useCallback(() => {
    if (!resizeStateRef.current?.active) return;
    resizeStateRef.current = null;
    if (resizeHandlersRef.current) {
      window.removeEventListener("pointermove", resizeHandlersRef.current.move);
      window.removeEventListener("pointerup", resizeHandlersRef.current.stop);
      window.removeEventListener("pointercancel", resizeHandlersRef.current.stop);
      resizeHandlersRef.current = null;
    }
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    if (resizeFrameRef.current !== null) {
      cancelAnimationFrame(resizeFrameRef.current);
      resizeFrameRef.current = null;
    }
    if (onResizeEnd) {
      onResizeEnd(resizeSizeRef.current);
    }
  }, [onResizeEnd]);

  const scheduleResize = useCallback(
    (partial: Partial<TileSize>) => {
      resizeSizeRef.current = {
        ...resizeSizeRef.current,
        ...partial,
      };
      if (resizeFrameRef.current !== null) return;
      resizeFrameRef.current = requestAnimationFrame(() => {
        resizeFrameRef.current = null;
        onResize?.(resizeSizeRef.current);
      });
    },
    [onResize]
  );

  const startHeightResize = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      if (!onResize) return;
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      const startY = event.clientY;
      const startHeight = size.height;
      resizeStateRef.current = {
        active: true,
        axis: "height",
        startY,
        startHeight,
      };
      document.body.style.cursor = "row-resize";
      document.body.style.userSelect = "none";
      const move = (moveEvent: PointerEvent) => {
        if (!resizeStateRef.current?.active) return;
        const delta = moveEvent.clientY - startY;
        const nextHeight = Math.min(
          MAX_TILE_HEIGHT,
          Math.max(MIN_TILE_SIZE.height, startHeight + delta)
        );
        scheduleResize({ height: nextHeight });
      };
      const stop = () => {
        stopResize();
      };
      resizeHandlersRef.current = { move, stop };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
    },
    [onResize, scheduleResize, stopResize, size.height]
  );

  const startWidthResize = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      if (!onResize) return;
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      userResizedRef.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      const startX = event.clientX;
      const startWidth = size.width;
      resizeStateRef.current = {
        active: true,
        axis: "width",
        startX,
        startWidth,
      };
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      const move = (moveEvent: PointerEvent) => {
        if (!resizeStateRef.current?.active) return;
        const delta = moveEvent.clientX - startX;
        const nextWidth = Math.max(MIN_TILE_SIZE.width, startWidth + delta);
        scheduleResize({ width: nextWidth });
      };
      const stop = () => {
        stopResize();
      };
      resizeHandlersRef.current = { move, stop };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
    },
    [onResize, scheduleResize, stopResize, size.width]
  );

  // Auto-expand on overflow
  useEffect(() => {
    const output = outputRef.current;
    if (!output) return;
    if (resizeStateRef.current?.active || userResizedRef.current) return;
    const extra = Math.ceil(output.scrollHeight - output.clientHeight);
    if (extra <= 0) return;
    const nextHeight = Math.min(MAX_TILE_HEIGHT, size.height + extra);
    if (nextHeight <= size.height) return;
    if (onResizeEnd) {
      resizeSizeRef.current = { ...resizeSizeRef.current, height: nextHeight };
      onResizeEnd(resizeSizeRef.current);
    } else {
      onResize?.({ width: size.width, height: nextHeight });
    }
  }, [
    onResize,
    onResizeEnd,
    outputLines,
    streamText,
    thinkingTrace,
    size.height,
    size.width,
  ]);

  // Cleanup on unmount
  useEffect(() => {
    return () => stopResize();
  }, [stopResize]);

  return {
    outputRef,
    startHeightResize,
    startWidthResize,
  };
};
