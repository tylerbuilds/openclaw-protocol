import type React from "react";

type CanvasViewWrapperProps = {
  children: React.ReactNode;
};

/**
 * Thin wrapper that provides the canvas-surface background
 * and full-size container for the existing CanvasFlow component.
 */
export const CanvasViewWrapper = ({ children }: CanvasViewWrapperProps) => {
  return (
    <div className="canvas-surface relative h-full w-full overflow-hidden">
      {children}
    </div>
  );
};
