import React, { memo } from "react";
import {
  Home,
  Library,
  Loader2,
  Pause,
  Play,
  Search,
  SkipForward,
  Sparkles,
} from "lucide-react";
import type { Track } from "../types/music";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";

export type AppTabId = "home" | "search" | "library" | "aidj";

interface MobileBottomNavProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
  currentTrack: Track | null;
  ambientColor: string;
  isPlaying: boolean;
  isLoading: boolean;
  isFavorite?: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  onToggleFavorite?: (track: Track) => void;
  onOpenFullPlayer: () => void;
}

const TABS: Array<{
  id: AppTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "home", label: "Home", icon: Home },
  { id: "search", label: "Cari", icon: Search },
  { id: "library", label: "Koleksi Kamu", icon: Library },
  { id: "aidj", label: "AI DJ", icon: Sparkles },
];

const MobileBottomNavInner: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  currentTrack,
  isPlaying,
  isLoading,
  onTogglePlay,
  onNext,
  onOpenFullPlayer,
}) => {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 lg:hidden">
      {/* Compact Rounded Floating Glass Mini-Player Pill */}
      {currentTrack && (
        <div className="mx-auto w-full max-w-2xl px-3 pb-2">
          <div className="relative flex items-center gap-3 overflow-hidden rounded-full border border-white/[0.08] bg-[#18181C]/82 px-2.5 py-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.75)] backdrop-blur-xl">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenFullPlayer}
                aria-label="Buka Now Playing layar penuh"
                className="shrink-0 rounded-full active:scale-95 transition-transform"
              >
                <img
                  src={currentTrack.coverUrl || DEFAULT_COVER_IMAGE}
                  alt={currentTrack.title}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                  }}
                  className="h-10 w-10 rounded-full object-cover object-center ring-1 ring-white/15 bg-[#09090B]"
                />
              </button>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={onOpenFullPlayer}
                  className="block w-full truncate text-left text-[13px] font-bold text-[#FAFAFA] leading-tight hover:underline"
                >
                  {currentTrack.title}
                </button>
                <p className="truncate text-[11px] text-[#A1A1AA] leading-tight mt-0.5">
                  {currentTrack.artist}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-0.5 pr-1 shrink-0">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? "Jeda" : "Putar"}
                className="flex h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/10 active:scale-95 transition-transform"
              >
                {isLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[#FF6B35]" />
                ) : isPlaying ? (
                  <Pause className="h-5 w-5 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-5 w-5 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                aria-label="Lagu berikutnya"
                className="flex h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/10 active:scale-95 transition-transform"
              >
                <SkipForward className="h-5 w-5 fill-current" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ergonomic Floating/Docked Obsidian Glass Bottom Navigation */}
      <nav
        aria-label="Navigasi Utama"
        className="w-full border-t border-white/[0.08] bg-[#18181C]/86 backdrop-blur-xl pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-4 items-center">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 px-1 transition-all active:scale-95 ${
                  isActive ? "text-[#FF6B35]" : "text-[#A1A1AA] hover:text-white"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="truncate max-w-full text-[10px] font-semibold tracking-tight">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export const MobileBottomNav = memo(MobileBottomNavInner);
