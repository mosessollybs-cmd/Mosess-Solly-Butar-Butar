import React, { memo, useState } from "react";
import {
  ArrowDownToLine,
  Check,
  EyeOff,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Play,
  Plus,
  Star,
  Trash2,
} from "lucide-react";
import type { Playlist, Track } from "../types/music";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import { ArtistLinks } from "./ArtistLinks";

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export interface MemoTrackRowProps {
  track: Track;
  rank?: number;
  isActive: boolean;
  isPlaying?: boolean;
  isFavorite: boolean;
  isOfflineSaved: boolean;
  isDownloading: boolean;
  allowHide?: boolean;
  canDeleteLocal?: boolean;
  showAlbumColumn?: boolean;
  playlistId?: string;
  playlists?: Playlist[];
  onPlay: (track: Track) => void;
  onToggleFavorite: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onSaveOffline?: (track: Track) => void;
  onHideTrack?: (trackId: string) => void;
  onDeleteLocal?: (trackId: string) => void;
  onAddTrackToPlaylist?: (playlistId: string, trackId: string) => void;
  onRemoveTrackFromPlaylist?: (playlistId: string, trackId: string) => void;
  onSelectArtist?: (artistName: string) => void;
}

const TrackRowInner: React.FC<MemoTrackRowProps> = ({
  track,
  rank,
  isActive,
  isPlaying = false,
  isFavorite,
  isOfflineSaved,
  isDownloading,
  allowHide,
  canDeleteLocal,
  showAlbumColumn = false,
  playlistId,
  playlists,
  onPlay,
  onToggleFavorite,
  onAddToQueue,
  onSaveOffline,
  onHideTrack,
  onDeleteLocal,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onSelectArtist,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      className={`group relative flex items-center gap-3 px-2 py-2.5 border-b border-white/10 last:border-b-0 rounded-lg transition-colors duration-150 ${
        isActive ? "bg-[#1C1C1E]/90" : "hover:bg-[#1C1C1E]/65"
      }`}
    >
      {/* Left Favorite Star Indicator (★) + Optional Subtle Rank */}
      <div className="flex w-4 shrink-0 items-center justify-center">
        {isFavorite ? (
          <button
            type="button"
            onClick={() => onToggleFavorite(track)}
            aria-label="Hapus dari favorit"
            title="Lagu Favorit"
            className="flex h-6 w-4 items-center justify-center"
          >
            <Star className="h-3 w-3 fill-[#FA243C] text-[#FA243C]" />
          </button>
        ) : typeof rank === "number" ? (
          <span
            className={`font-mono-tabular text-[11px] font-medium ${
              isActive ? "text-[#FA243C]" : "text-[#8E8E93]"
            }`}
          >
            {rank}
          </span>
        ) : null}
      </div>

      {/* Rounded-lg HD Album Cover Thumbnail with Smooth Equalizer Overlay */}
      <button
        type="button"
        onClick={() => onPlay(track)}
        aria-label={`Putar ${track.title}`}
        className="relative h-12 w-12 overflow-hidden rounded-lg bg-[#1C1C1E] ring-1 ring-white/[0.08] shrink-0"
      >
        <img
          src={track.coverUrl || DEFAULT_COVER_IMAGE}
          alt={track.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
          }}
          className="h-full w-full object-cover object-center"
        />
        {isActive && isPlaying ? (
          <span
            aria-label="Sedang diputar"
            className="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-[1px]"
          >
            <span className="flex h-4 items-end gap-[2.5px]">
              <span className="w-[3px] rounded-full bg-[#FA243C] spitifi-eq-bar-1" />
              <span className="w-[3px] rounded-full bg-[#FA243C] spitifi-eq-bar-2" />
              <span className="w-[3px] rounded-full bg-[#FA243C] spitifi-eq-bar-3" />
            </span>
          </span>
        ) : (
          <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
            <Play className="h-4 w-4 fill-white text-white" />
          </span>
        )}
      </button>

      {/* Clean White Title (+ Small Gray E Explicit Badge) & Clickable Artist */}
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onPlay(track)}
          className="flex max-w-full items-center gap-1.5 text-left"
        >
          <span
            className={`truncate text-[15px] font-semibold leading-tight ${
              isActive ? "text-[#FA243C]" : "text-white"
            }`}
          >
            {track.title}
          </span>
          {track.isExplicit && (
            <span
              title="Eksplisit"
              className="inline-flex h-[14px] min-w-[14px] shrink-0 items-center justify-center rounded-[3px] bg-white/20 px-1 text-[9px] font-bold leading-none text-neutral-300"
            >
              E
            </span>
          )}
        </button>
        <div className="mt-0.5 truncate text-[13px] text-[#8E8E93]">
          <ArtistLinks artist={track.artist} onSelectArtist={onSelectArtist} />
          {track.sourceType === "local" ? " · Offline" : ""}
        </div>
      </div>

      {showAlbumColumn && (
        <span className="hidden md:block w-36 lg:w-44 truncate text-xs text-[#8E8E93] shrink-0">
          {track.album || "Official Studio"}
        </span>
      )}

      {showAlbumColumn && (
        <span className="hidden xl:block w-24 truncate text-[11px] text-neutral-500 shrink-0">
          {track.sourceType === "local" ? "Lokal" : "Studio"}
        </span>
      )}

      <span className="hidden sm:inline font-mono-tabular text-xs text-[#8E8E93] shrink-0">
        {track.duration ? formatTime(track.duration) : "Full"}
      </span>

      {/* Apple Music Three-Dot Quick Action Menu (•••) */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Opsi lagu"
          className="flex h-10 w-10 items-center justify-center rounded-full text-[#8E8E93] hover:bg-white/10 hover:text-white transition-colors"
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>
      </div>

      {menuOpen && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setMenuOpen(false)}
          />
          <div className="spitifi-fade-in absolute right-2 top-12 z-40 w-60 rounded-2xl border border-white/12 bg-[#1C1C1E]/95 p-1.5 shadow-2xl backdrop-blur-xl">
            <button
              type="button"
              onClick={() => {
                onToggleFavorite(track);
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
            >
              <span>{isFavorite ? "Hapus dari Favorit" : "Favoritkan"}</span>
              <Star
                className={`h-4 w-4 ${
                  isFavorite ? "fill-[#FA243C] text-[#FA243C]" : "text-neutral-300"
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                onAddToQueue(track);
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
            >
              <span>Putar Berikutnya</span>
              <ListPlus className="h-4 w-4 text-neutral-300" />
            </button>

            {track.sourceType !== "local" && onSaveOffline && (
              <button
                type="button"
                disabled={isDownloading || isOfflineSaved}
                onClick={() => {
                  onSaveOffline(track);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-60"
              >
                <span>{isOfflineSaved ? "Tersimpan Offline" : "Simpan ke Offline"}</span>
                {isDownloading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#FA243C]" />
                ) : isOfflineSaved ? (
                  <Check className="h-4 w-4 text-[#FA243C]" />
                ) : (
                  <ArrowDownToLine className="h-4 w-4 text-neutral-300" />
                )}
              </button>
            )}

            {!playlistId && playlists && playlists.length > 0 && onAddTrackToPlaylist && (
              <div className="my-1 border-t border-white/10 pt-1">
                <p className="px-3 py-1 text-[10px] font-semibold text-[#8E8E93]">
                  Tambah ke Playlist
                </p>
                {playlists.slice(0, 4).map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      onAddTrackToPlaylist(pl.id, track.id);
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs text-neutral-200 hover:bg-white/10"
                  >
                    <span className="truncate">{pl.name}</span>
                    <Plus className="h-3.5 w-3.5 text-[#FA243C] shrink-0" />
                  </button>
                ))}
              </div>
            )}

            {allowHide && onHideTrack && (
              <button
                type="button"
                onClick={() => {
                  onHideTrack(track.id);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[#FF453A] hover:bg-[#FA243C]/15"
              >
                <span>Sembunyikan Lagu</span>
                <EyeOff className="h-4 w-4" />
              </button>
            )}

            {playlistId && onRemoveTrackFromPlaylist && (
              <button
                type="button"
                onClick={() => {
                  onRemoveTrackFromPlaylist(playlistId, track.id);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[#FF453A] hover:bg-[#FA243C]/15"
              >
                <span>Hapus dari Playlist</span>
                <Trash2 className="h-4 w-4" />
              </button>
            )}

            {canDeleteLocal && !playlistId && onDeleteLocal && (
              <button
                type="button"
                onClick={() => {
                  onDeleteLocal(track.id);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[#FF453A] hover:bg-[#FA243C]/15"
              >
                <span>Hapus File Offline</span>
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export const MemoTrackRow = memo(TrackRowInner);
