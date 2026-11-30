import React from "react";
import type { AmbientPalette } from "../services/colorExtractor";

interface AmbientLyricsBackdropProps {
  palette: AmbientPalette;
  intensity?: "full" | "subtle";
  className?: string;
}

export const AmbientLyricsBackdrop: React.FC<AmbientLyricsBackdropProps> = ({
  palette,
  intensity = "full",
  className = "",
}) => {
  const isFull = intensity === "full";

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      {/* Drifting Color Mesh Blobs (GPU transform3d-only animations) */}
      <div
        style={{ backgroundColor: palette.primary }}
        className={`sonus-blob-a absolute -left-[18%] -top-[22%] h-[78%] w-[78%] rounded-full blur-[90px] ${
          isFull ? "opacity-65" : "opacity-45"
        }`}
      />
      <div
        style={{ backgroundColor: palette.secondary }}
        className={`sonus-blob-b absolute -right-[16%] top-[12%] h-[72%] w-[72%] rounded-full blur-[95px] ${
          isFull ? "opacity-60" : "opacity-40"
        }`}
      />
      <div
        style={{ backgroundColor: palette.tertiary }}
        className={`sonus-blob-c absolute -bottom-[24%] left-[18%] h-[76%] w-[76%] rounded-full blur-[100px] ${
          isFull ? "opacity-55" : "opacity-35"
        }`}
      />

      {/* Nocturnal Contrast Scrim for Crisp High-Contrast Lyrics Readability */}
      <div
        className={`absolute inset-0 ${
          isFull
            ? "bg-gradient-to-b from-[#09090B]/50 via-[#09090B]/35 to-[#09090B]/80"
            : "bg-gradient-to-b from-[#09090B]/45 via-[#09090B]/30 to-[#09090B]/70"
        }`}
      />
    </div>
  );
};
