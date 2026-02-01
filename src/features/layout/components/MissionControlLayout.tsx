import type React from "react";

type MissionControlLayoutProps = {
  header: React.ReactNode;
  sidebar: React.ReactNode;
  main: React.ReactNode;
  detail?: React.ReactNode;
};

export const MissionControlLayout = ({
  header,
  sidebar,
  main,
  detail,
}: MissionControlLayoutProps) => {
  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden">
      {/* Header (fixed height) */}
      <div className="z-50 flex-shrink-0">{header}</div>

      {/* Body: sidebar + main + detail */}
      <div className="flex min-h-0 flex-1">
        {/* Left sidebar */}
        {sidebar}

        {/* Main panel */}
        <div className="min-w-0 flex-1 overflow-hidden">
          {main}
        </div>

        {/* Detail panel (conditional) */}
        {detail}
      </div>
    </div>
  );
};
