import React, { memo, useState } from "react";
import {
  ArrowDownToLine,
  Check,
  CheckCircle2,
  EyeOff,
  ListPlus,
  Loader2,
  MoreVertical,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import type { Playlist, Track } from "../types/music";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";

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
}) => {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      className={`group relative flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors duration-150 ${
        isActive ? "bg-[#282828]" : "hover:bg-[#232323]"
      }`}
    >
      {typeof rank === "number" &&
        (isActive && isPlaying ? (
          <span
            aria-label="Sedang diputar"
            className="flex h-4 w-5 items-end justify-center gap-[2px] shrink-0"
          >
            <span className="w-[3px] rounded-full bg-[#1ED760] spitifi-eq-bar-1" />
            <span className="w-[3px] rounded-full bg-[#1ED760] spitifi-eq-bar-2" />
            <span className="w-[3px] rounded-full bg-[#1ED760] spitifi-eq-bar-3" />
          </span>
        ) : (
          <span
            className={`font-mono-tabular w-5 text-center text-xs font-semibold shrink-0 ${
              isActive ? "text-[#1DB954]" : "text-neutral-400"
            }`}
          >
            {rank}
          </span>
        ))}

      <button
        type="button"
        onClick={() => onPlay(track)}
        aria-label={`Putar ${track.title}`}
        className="relative h-12 w-12 overflow-hidden rounded-md bg-[#282828] shrink-0"
      >
        <img
          src={track.coverUrl || DEFAULT_COVER_IMAGE}
          alt={track.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
          }}
          className="h-full w-full object-cover"
        />
        {isActive && isPlaying && typeof rank !== "number" ? (
          <span className="absolute inset-0 flex items-center justify-center bg-black/55">
            <span className="flex h-4 items-end gap-[2px]">
              <span className="w-[3px] rounded-full bg-[#1ED760] spitifi-eq-bar-1" />
              <span className="w-[3px] rounded-full bg-[#1ED760] spitifi-eq-bar-2" />
              <span className="w-[3px] rounded-full bg-[#1ED760] spitifi-eq-bar-3" />
            </span>
          </span>
        ) : (
          <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
            <Play className="h-4 w-4 fill-white text-white" />
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => onPlay(track)}
        className="min-w-0 flex-1 text-left"
      >
        <p
          className={`truncate text-sm font-semibold ${
            isActive ? "text-[#1ED760]" : "text-white"
          }`}
        >
          {track.title}
        </p>
        <p className="truncate text-xs text-neutral-400">
          {track.artist}
          {track.sourceType === "local" ? " · Offline" : ""}
        </p>
      </button>

      {showAlbumColumn && (
        <span className="hidden md:block w-36 lg:w-44 truncate text-xs text-neutral-400 shrink-0">
          {track.album || "Official Studio"}
        </span>
      )}

      {showAlbumColumn && (
        <span className="hidden xl:block w-24 truncate text-[11px] text-neutral-500 shrink-0">
          {track.sourceType === "local" ? "Lokal" : "Studio"}
        </span>
      )}

      <span className="hidden sm:inline font-mono-tabular text-xs text-neutral-400 shrink-0">
        {track.duration ? formatTime(track.duration) : "Full"}
      </span>

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={() => onToggleFavorite(track)}
          aria-label={isFavorite ? "Hapus dari Lagu yang Disukai" : "Sukai lagu"}
          title={isFavorite ? "Tersimpan di Lagu yang Disukai" : "Sukai lagu"}
          className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full text-neutral-300 hover:text-white transition-colors"
        >
          {isFavorite ? (
            <CheckCircle2 className="h-5 w-5 fill-[#1DB954] text-[#121212]" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onAddToQueue(track)}
          aria-label="Tambahkan ke Antrean"
          title="Tambahkan ke Antrean"
          className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-[#1ED760] transition-colors"
        >
          <ListPlus className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Opsi lagu lainnya"
          className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white transition-colors"
        >
          <MoreVertical className="h-4 w-4" />
        </button>
      </div>

      {menuOpen && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setMenuOpen(false)}
          />
          <div className="absolute right-2 top-12 z-40 w-56 rounded-xl border border-white/10 bg-[#282828] p-1.5 shadow-2xl">
            <button
              type="button"
              onClick={() => {
                onAddToQueue(track);
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-white hover:bg-white/10"
            >
              <ListPlus className="h-4 w-4 text-neutral-300" />
              <span>Tambahkan ke Antrean</span>
            </button>

            {track.sourceType !== "local" && onSaveOffline && (
              <button
                type="button"
                disabled={isDownloading || isOfflineSaved}
                onClick={() => {
                  onSaveOffline(track);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-white hover:bg-white/10 disabled:opacity-60"
              >
                {isDownloading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#1DB954]" />
                ) : isOfflineSaved ? (
                  <Check className="h-4 w-4 text-[#1DB954]" />
                ) : (
                  <ArrowDownToLine className="h-4 w-4 text-neutral-300" />
                )}
                <span>{isOfflineSaved ? "Tersimpan Offline" : "Simpan ke Offline"}</span>
              </button>
            )}

            {!playlistId && playlists && playlists.length > 0 && onAddTrackToPlaylist && (
              <div className="my-1 border-t border-white/10 pt-1">
                <p className="px-3 py-1 text-[10px] font-semibold text-neutral-400">
                  Masukkan ke Playlist
                </p>
                {playlists.slice(0, 4).map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      onAddTrackToPlaylist(pl.id, track.id);
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs text-neutral-200 hover:bg-white/10"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#1DB954]" />
                    <span className="truncate">{pl.name}</span>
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
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-300 hover:bg-rose-500/15"
              >
                <EyeOff className="h-4 w-4" />
                <span>Tidak Tertarik (Sembunyikan)</span>
              </button>
            )}

            {playlistId && onRemoveTrackFromPlaylist && (
              <button
                type="button"
                onClick={() => {
                  onRemoveTrackFromPlaylist(playlistId, track.id);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-300 hover:bg-rose-500/15"
              >
                <Trash2 className="h-4 w-4" />
                <span>Hapus dari Playlist</span>
              </button>
            )}

            {canDeleteLocal && !playlistId && onDeleteLocal && (
              <button
                type="button"
                onClick={() => {
                  onDeleteLocal(track.id);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-300 hover:bg-rose-500/15"
              >
                <Trash2 className="h-4 w-4" />
                <span>Hapus File Offline</span>
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export const MemoTrackRow = memo(TrackRowInner);
