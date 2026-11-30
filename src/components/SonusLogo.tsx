import React from "react";

interface SonusLogoProps {
  size?: number;
  showWordmark?: boolean;
  wordmarkClassName?: string;
  className?: string;
  withSurfaceTile?: boolean;
}

/**
 * Custom Sonus monogram: geometric acoustic frequency rings & central resonant wave
 * in Warm Amber-Coral (#FF6B35 -> #F43F5E) tuned for Obsidian Acoustic dark UI.
 */
export const SonusLogo: React.FC<SonusLogoProps> = ({
  size = 32,
  showWordmark = false,
  wordmarkClassName = "text-[17px] font-bold tracking-tight text-[#FAFAFA]",
  className = "",
  withSurfaceTile = false,
}) => {
  const uid = React.useId().replace(/:/g, "");
  const gradId = `sonus_grad_${uid}`;
  const bgId = `sonus_bg_${uid}`;

  const mark = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id={gradId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF6B35" />
          <stop offset="100%" stopColor="#F43F5E" />
        </linearGradient>
        <radialGradient id={bgId} cx="35%" cy="25%" r="75%">
          <stop offset="0%" stopColor="#261419" />
          <stop offset="60%" stopColor="#141418" />
          <stop offset="100%" stopColor="#09090B" />
        </radialGradient>
      </defs>

      {withSurfaceTile && (
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="16"
          fill={`url(#${bgId})`}
          stroke="rgba(255,255,255,0.1)"
          strokeWidth="1.5"
        />
      )}

      {/* Outer split frequency ring */}
      <path
        d="M15.8 45.2A21.5 21.5 0 0 1 45.2 15.8"
        stroke={`url(#${gradId})`}
        strokeWidth="3.5"
        strokeLinecap="round"
        opacity="0.92"
      />
      <path
        d="M48.2 18.8A21.5 21.5 0 0 1 18.8 48.2"
        stroke={`url(#${gradId})`}
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.38"
      />

      {/* Inner acoustic resonance arc */}
      <path
        d="M21.5 40.5A13.5 13.5 0 0 1 40.5 21.5"
        stroke={`url(#${gradId})`}
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.72"
      />

      {/* Balanced acoustic wave bars + resonant core */}
      <rect x="23" y="27" width="3.6" height="10" rx="1.8" fill={`url(#${gradId})`} opacity="0.85" />
      <rect x="30.2" y="21.5" width="3.8" height="21" rx="1.9" fill={`url(#${gradId})`} />
      <rect x="37.4" y="26" width="3.6" height="12" rx="1.8" fill={`url(#${gradId})`} opacity="0.85" />
    </svg>
  );

  if (!showWordmark) {
    return <span className={`inline-flex items-center justify-center ${className}`}>{mark}</span>;
  }

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      {mark}
      <span className={wordmarkClassName}>Sonus</span>
    </span>
  );
};
