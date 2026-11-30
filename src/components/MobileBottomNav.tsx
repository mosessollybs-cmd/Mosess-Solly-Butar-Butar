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
import { ArtistLinks } from "./ArtistLinks";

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
  onSelectArtist?: (artistName: string) => void;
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
  onSelectArtist,
}) => {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 lg:hidden">
      {/* Apple Music Style Floating Pill Mini-Player Bar */}
      {currentTrack && (
        <div className="mx-auto w-full max-w-2xl px-3 pb-2">
          <div className="relative flex items-center gap-3 overflow-hidden rounded-full border border-white/12 bg-[#1C1C1E]/85 px-2.5 py-2 shadow-[0_14px_36px_rgba(0,0,0,0.75)] backdrop-blur-xl">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenFullPlayer}
                aria-label="Buka Now Playing layar penuh"
                className="shrink-0 rounded-full"
              >
                <img
                  src={currentTrack.coverUrl || DEFAULT_COVER_IMAGE}
                  alt={currentTrack.title}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                  }}
                  className="h-10 w-10 rounded-full object-cover object-center ring-1 ring-white/15 bg-black"
                />
              </button>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={onOpenFullPlayer}
                  className="block w-full truncate text-left text-[13px] font-bold text-white leading-tight hover:underline"
                >
                  {currentTrack.title}
                </button>
                <div className="truncate text-[11px] text-[#8E8E93] leading-tight mt-0.5">
                  <ArtistLinks
                    artist={currentTrack.artist}
                    onSelectArtist={onSelectArtist}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-0.5 pr-1 shrink-0">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? "Jeda" : "Putar"}
                className="flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/10 active:scale-95 transition-transform"
              >
                {isLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[#FA243C]" />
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
                className="flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/10 active:scale-95 transition-transform"
              >
                <SkipForward className="h-5 w-5 fill-current" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Apple Music Translucent Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi Utama"
        className="w-full border-t border-white/10 bg-[#1C1C1E]/85 backdrop-blur-xl pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1"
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
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                  isActive ? "text-[#FA243C]" : "text-[#8E8E93] hover:text-white"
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
