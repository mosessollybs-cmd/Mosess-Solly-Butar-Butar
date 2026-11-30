import React, { memo } from "react";
import {
  ArrowLeft,
  Check,
  ListMusic,
  Play,
  Plus,
  Shuffle,
} from "lucide-react";
import type { Playlist, SearchMixPlaylist, Track } from "../types/music";
import { MemoTrackRow } from "./MemoTrackRow";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";

interface PlaylistDetailViewProps {
  mix: SearchMixPlaylist;
  playlists: Playlist[];
  favoriteTrackIds: Set<string>;
  offlineTrackIds: Set<string>;
  currentTrackId?: string;
  isPlaying: boolean;
  downloadingTrackId: string | null;
  onBack: () => void;
  onPlayTrack: (track: Track, list?: Track[]) => void;
  onShufflePlay: (tracks: Track[]) => void;
  onToggleSaveMix: (mix: SearchMixPlaylist) => void;
  onToggleFavorite: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onSaveOffline: (track: Track) => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
  onSelectArtist?: (artistName: string) => void;
}

const PlaylistDetailViewInner: React.FC<PlaylistDetailViewProps> = ({
  mix,
  playlists,
  favoriteTrackIds,
  offlineTrackIds,
  currentTrackId,
  isPlaying,
  downloadingTrackId,
  onBack,
  onPlayTrack,
  onShufflePlay,
  onToggleSaveMix,
  onToggleFavorite,
  onAddToQueue,
  onSaveOffline,
  onAddTrackToPlaylist,
  onSelectArtist,
}) => {
  const isSaved = playlists.some((p) => p.savedMixId === mix.id);
  const totalSec = mix.tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  const totalMin = Math.max(1, Math.round(totalSec / 60));
  const bgAccent = mix.colorHex || "#4E1B2B";

  return (
    <div className="spitifi-fade-in space-y-5 pb-8">
      <div
        style={{
          background: `linear-gradient(180deg, ${bgAccent} 0%, #1C1C1E 78%, #000000 100%)`,
        }}
        className="rounded-2xl p-4 sm:p-6 space-y-5 border border-white/10"
      >
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-full bg-black/30 px-3 py-1.5 text-xs font-bold text-neutral-100 hover:bg-black/50 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6">
          <div className="relative h-36 w-36 sm:h-44 sm:w-44 shrink-0 overflow-hidden rounded-xl bg-[#282828] shadow-2xl">
            {mix.coverUrl ? (
              <img
                src={mix.coverUrl}
                alt={mix.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                }}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#282828]">
                <ListMusic className="h-14 w-14 text-neutral-400" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <span className="inline-block rounded-md bg-black/40 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#FA243C]">
              {mix.badgeLabel || "Playlist"}
            </span>
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white break-words">
              {mix.title}
            </h1>
            {mix.description && (
              <p className="text-xs sm:text-sm text-neutral-200/85 line-clamp-2">
                {mix.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-300 pt-0.5">
              <span className="font-bold text-white">{mix.creator}</span>
              <span aria-hidden="true">·</span>
              <span>{mix.tracks.length} lagu resmi</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-[#8E8E93]">{totalMin} mnt</span>
            </div>
          </div>
        </div>

        {/* Action Row: Putar Semua, Acak, Simpan ke Koleksi */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {mix.tracks.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onPlayTrack(mix.tracks[0], mix.tracks)}
                className="inline-flex items-center gap-2 rounded-full bg-[#FA243C] px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-xl hover:scale-[1.03] hover:bg-[#FF375F] active:scale-95 transition-transform"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Putar Semua</span>
              </button>

              <button
                type="button"
                onClick={() => onShufflePlay(mix.tracks)}
                className="inline-flex items-center gap-2 rounded-full bg-[#1C1C1E] border border-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-[#2C2C2E] transition-colors"
              >
                <Shuffle className="h-4 w-4 text-[#FA243C]" />
                <span>Acak</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onToggleSaveMix(mix)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold transition-colors ${
              isSaved
                ? "bg-[#FA243C]/20 text-[#FA243C] border border-[#FA243C]/50 hover:bg-[#FA243C]/30"
                : "bg-black/40 text-white border border-white/15 hover:bg-white/10"
            }`}
          >
            {isSaved ? (
              <>
                <Check className="h-4 w-4" />
                <span>Tersimpan di Koleksi</span>
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                <span>Simpan ke Koleksi</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Track List */}
      {mix.tracks.length === 0 ? (
        <div className="rounded-xl bg-[#1C1C1E] border border-white/10 p-8 text-center">
          <p className="text-sm font-semibold text-neutral-200">
            Belum ada lagu dalam playlist ini
          </p>
        </div>
      ) : (
        <div className="space-y-0.5">
          <div className="hidden sm:flex items-center gap-3 border-b border-white/[0.08] px-2.5 pb-2 text-[11px] font-semibold text-neutral-400">
            <span className="w-5 text-center font-mono-tabular">#</span>
            <span className="flex-1">Judul</span>
            <span className="hidden md:block w-36 lg:w-44">Album</span>
            <span className="hidden xl:block w-24">Sumber</span>
            <span className="w-12 text-right">Durasi</span>
            <span className="w-24" aria-hidden="true" />
          </div>

          {mix.tracks.map((track, idx) => (
            <MemoTrackRow
              key={`mix_tr_${mix.id}_${track.id}`}
              track={track}
              rank={idx + 1}
              showAlbumColumn
              isActive={track.id === currentTrackId}
              isPlaying={isPlaying}
              isFavorite={favoriteTrackIds.has(track.id)}
              isOfflineSaved={offlineTrackIds.has(`local_dl_${track.id}`)}
              isDownloading={downloadingTrackId === track.id}
              playlists={playlists}
              onPlay={(t) => onPlayTrack(t, mix.tracks)}
              onToggleFavorite={onToggleFavorite}
              onAddToQueue={onAddToQueue}
              onSaveOffline={onSaveOffline}
              onAddTrackToPlaylist={onAddTrackToPlaylist}
              onSelectArtist={onSelectArtist}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const PlaylistDetailView = memo(PlaylistDetailViewInner);
