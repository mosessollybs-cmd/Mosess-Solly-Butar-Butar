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
        className={`spitifi-blob-a absolute -left-[18%] -top-[22%] h-[78%] w-[78%] rounded-full blur-[90px] ${
          isFull ? "opacity-65" : "opacity-45"
        }`}
      />
      <div
        style={{ backgroundColor: palette.secondary }}
        className={`spitifi-blob-b absolute -right-[16%] top-[12%] h-[72%] w-[72%] rounded-full blur-[95px] ${
          isFull ? "opacity-60" : "opacity-40"
        }`}
      />
      <div
        style={{ backgroundColor: palette.tertiary }}
        className={`spitifi-blob-c absolute -bottom-[24%] left-[18%] h-[76%] w-[76%] rounded-full blur-[100px] ${
          isFull ? "opacity-55" : "opacity-35"
        }`}
      />

      {/* Nocturnal Contrast Scrim for Crisp High-Contrast Lyrics Readability */}
      <div
        className={`absolute inset-0 ${
          isFull
            ? "bg-gradient-to-b from-black/45 via-black/35 to-black/75"
            : "bg-gradient-to-b from-black/40 via-black/30 to-black/65"
        }`}
      />
    </div>
  );
};
