import { useMemo } from "react";

import { buildAvatarDataUrl } from "@/lib/avatars/multiavatar";

type AgentAvatarProps = {
  seed: string;
  name: string;
  imageUrl?: string | null;
  size?: number;
  isSelected?: boolean;
};

export const AgentAvatar = ({
  seed,
  name,
  imageUrl,
  size = 112,
  isSelected = false,
}: AgentAvatarProps) => {
  const fallbackSrc = useMemo(() => buildAvatarDataUrl(seed), [seed]);

  return (
    <div
      className={`flex items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-white/70 shadow-sm ${isSelected ? "agent-avatar-selected" : ""}`}
      style={{ width: size, height: size }}
    >
      {imageUrl ? (
        <img
          className="h-full w-full object-cover"
          src={imageUrl}
          alt={`Avatar for ${name}`}
        />
      ) : (
        <img className="h-full w-full" src={fallbackSrc} alt={`Avatar for ${name}`} />
      )}
    </div>
  );
};
