import React, { memo } from "react";
import {
  CheckCircle2,
  Home,
  Library,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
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
  isFavorite: boolean;
  onTogglePlay: () => void;
  onToggleFavorite: (track: Track) => void;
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
  ambientColor,
  isPlaying,
  isLoading,
  isFavorite,
  onTogglePlay,
  onToggleFavorite,
  onOpenFullPlayer,
}) => {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 lg:hidden">
      {/* Floating Adaptive Mini-Player Bar */}
      {currentTrack && (
        <div className="mx-auto w-full max-w-2xl px-2 pb-1.5">
          <div
            style={{
              backgroundColor: ambientColor || "#1E3A2F",
            }}
            className="relative flex items-center gap-2.5 overflow-hidden rounded-xl px-2.5 py-2 shadow-xl"
          >
            {/* Dark contrast scrim so white text always meets >= 4.5:1 contrast */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-black/40"
            />

            <button
              type="button"
              onClick={onOpenFullPlayer}
              className="relative z-10 flex min-w-0 flex-1 items-center gap-2.5 text-left"
            >
              <img
                src={currentTrack.coverUrl || DEFAULT_COVER_IMAGE}
                alt={currentTrack.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                }}
                className="h-10 w-10 rounded-lg object-cover shrink-0 bg-[#181818]"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-white">
                  {currentTrack.title}
                </p>
                <p className="truncate text-[11px] text-neutral-200">
                  {currentTrack.artist}
                </p>
              </div>
            </button>

            <div className="relative z-10 flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onToggleFavorite(currentTrack)}
                aria-label={isFavorite ? "Hapus dari Favorit" : "Sukai lagu"}
                className="flex h-10 w-10 items-center justify-center rounded-full text-white"
              >
                {isFavorite ? (
                  <CheckCircle2 className="h-5 w-5 fill-[#1DB954] text-[#121212]" />
                ) : (
                  <Plus className="h-5 w-5" />
                )}
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? "Jeda" : "Putar"}
                className="flex h-10 w-10 items-center justify-center rounded-full text-white active:scale-95 transition-transform"
              >
                {isLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[#1ED760]" />
                ) : isPlaying ? (
                  <Pause className="h-5 w-5 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-5 w-5 fill-current" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Width 4-Tab Bottom Navigation Bar on Phone & Tablet */}
      <nav
        aria-label="Navigasi Utama"
        className="w-full border-t border-white/[0.08] bg-[#121212] pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1"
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
                  isActive ? "text-[#1ED760]" : "text-neutral-400 hover:text-white"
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
