import React, { useState } from "react";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ#".split("");

export function getTrackIndexLetter(title: string): string {
  const cleaned = title.trim().replace(/^[^a-zA-Z0-9]+/, "");
  const first = cleaned.charAt(0).toUpperCase();
  if (first >= "A" && first <= "Z") return first;
  return "#";
}

interface AZTrackScrubberProps {
  availableLetters: Set<string>;
  onJumpToLetter: (letter: string) => void;
}

export const AZTrackScrubber: React.FC<AZTrackScrubberProps> = ({
  availableLetters,
  onJumpToLetter,
}) => {
  const [activeLetter, setActiveLetter] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const triggerLetter = (letter: string) => {
    if (!availableLetters.has(letter)) return;
    setActiveLetter(letter);
    onJumpToLetter(letter);
  };

  const handlePointerScrub = (clientX: number, clientY: number) => {
    const el = document.elementFromPoint(clientX, clientY);
    const letter = el?.getAttribute("data-az-letter");
    if (letter && availableLetters.has(letter)) {
      if (letter !== activeLetter) {
        triggerLetter(letter);
      }
    }
  };

  return (
    <div
      aria-label="Navigasi cepat huruf A sampai Z"
      className="sticky top-20 z-20 flex flex-col items-center select-none touch-none py-1 px-0.5 rounded-full bg-white/[0.03] border border-white/[0.05] shrink-0"
      onPointerDown={(e) => {
        setIsDragging(true);
        handlePointerScrub(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (!isDragging) return;
        handlePointerScrub(e.clientX, e.clientY);
      }}
      onPointerUp={() => {
        setIsDragging(false);
        window.setTimeout(() => setActiveLetter(null), 650);
      }}
      onPointerCancel={() => {
        setIsDragging(false);
        setActiveLetter(null);
      }}
    >
      {activeLetter && (
        <div className="pointer-events-none fixed right-14 top-1/2 -translate-y-1/2 z-40 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#18181C]/95 border border-white/15 text-lg font-extrabold text-[#FF6B35] shadow-2xl backdrop-blur-xl">
          {activeLetter}
        </div>
      )}
      {ALPHABET.map((letter) => {
        const hasMatch = availableLetters.has(letter);
        const isCurrent = activeLetter === letter;
        return (
          <button
            key={letter}
            type="button"
            data-az-letter={letter}
            disabled={!hasMatch}
            onClick={() => {
              triggerLetter(letter);
              window.setTimeout(() => setActiveLetter(null), 650);
            }}
            className={`flex h-4 w-5 items-center justify-center text-[10px] font-bold leading-none transition-colors ${
              isCurrent
                ? "text-[#FF6B35] scale-125"
                : hasMatch
                ? "text-neutral-300 hover:text-white"
                : "text-neutral-600/45 cursor-default"
            }`}
          >
            {letter}
          </button>
        );
      })}
    </div>
  );
};
