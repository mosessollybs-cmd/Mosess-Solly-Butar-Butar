import React from "react";
import type { AmbientPalette } from "../services/colorExtractor";

interface AmbientLyricsBackdropProps {
  palette: AmbientPalette;
  intensity?: "full" | "subtle" | "balanced" | "vibrant";
  className?: string;
}

export const AmbientLyricsBackdrop: React.FC<AmbientLyricsBackdropProps> = ({
  palette,
  intensity = "full",
  className = "",
}) => {
  const isVibrant = intensity === "vibrant" || intensity === "full";
  const isSubtle = intensity === "subtle";

  const blobAOpacity = isVibrant ? "opacity-70" : isSubtle ? "opacity-40" : "opacity-55";
  const blobBOpacity = isVibrant ? "opacity-65" : isSubtle ? "opacity-35" : "opacity-50";
  const blobCOpacity = isVibrant ? "opacity-60" : isSubtle ? "opacity-30" : "opacity-45";

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      {/* Drifting Color Mesh Blobs (GPU transform3d-only animations) */}
      <div
        style={{ backgroundColor: palette.primary }}
        className={`sonus-blob-a absolute -left-[18%] -top-[22%] h-[78%] w-[78%] rounded-full blur-[90px] ${blobAOpacity}`}
      />
      <div
        style={{ backgroundColor: palette.secondary }}
        className={`sonus-blob-b absolute -right-[16%] top-[12%] h-[72%] w-[72%] rounded-full blur-[95px] ${blobBOpacity}`}
      />
      <div
        style={{ backgroundColor: palette.tertiary }}
        className={`sonus-blob-c absolute -bottom-[24%] left-[18%] h-[76%] w-[76%] rounded-full blur-[100px] ${blobCOpacity}`}
      />

      {/* Nocturnal Contrast Scrim for Crisp High-Contrast Lyrics Readability */}
      <div
        className={`absolute inset-0 ${
          isVibrant
            ? "bg-gradient-to-b from-[#09090B]/48 via-[#09090B]/32 to-[#09090B]/78"
            : "bg-gradient-to-b from-[#09090B]/45 via-[#09090B]/30 to-[#09090B]/72"
        }`}
      />
    </div>
  );
};
