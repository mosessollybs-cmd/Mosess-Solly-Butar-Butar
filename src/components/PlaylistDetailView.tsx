import React, { memo, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  ListMusic,
  Play,
  Plus,
  Shuffle,
} from "lucide-react";
import type { Playlist, SearchMixPlaylist, Track } from "../types/music";
import { MemoTrackRow } from "./MemoTrackRow";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import { applyCoverQuality } from "../services/musicApi";
import { PlaylistCoverModal } from "./PlaylistCoverModal";
import { AZTrackScrubber, getTrackIndexLetter } from "./AZTrackScrubber";

interface PlaylistDetailViewProps {
  mix: SearchMixPlaylist;
  playlists: Playlist[];
  favoriteTrackIds: Set<string>;
  offlineTrackIds: Set<string>;
  currentTrackId?: string;
  isPlaying: boolean;
  downloadingTrackId: string | null;
  customMixCovers?: Record<string, string>;
  dataSaverCovers?: boolean;
  onBack: () => void;
  onPlayTrack: (track: Track, list?: Track[]) => void;
  onShufflePlay: (tracks: Track[]) => void;
  onToggleSaveMix: (mix: SearchMixPlaylist) => void;
  onToggleFavorite: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onSaveOffline: (track: Track) => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
  onUpdateMixCover?: (mixId: string, coverUrl: string) => void;
}

const PlaylistDetailViewInner: React.FC<PlaylistDetailViewProps> = ({
  mix,
  playlists,
  favoriteTrackIds,
  offlineTrackIds,
  currentTrackId,
  isPlaying,
  downloadingTrackId,
  customMixCovers,
  dataSaverCovers = false,
  onBack,
  onPlayTrack,
  onShufflePlay,
  onToggleSaveMix,
  onToggleFavorite,
  onAddToQueue,
  onSaveOffline,
  onAddTrackToPlaylist,
  onUpdateMixCover,
}) => {
  const [showCoverModal, setShowCoverModal] = useState(false);
  const trackRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const isSaved = playlists.some((p) => p.savedMixId === mix.id);
  const totalSec = mix.tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  const totalMin = Math.max(1, Math.round(totalSec / 60));
  const bgAccent = mix.colorHex || "#4E1B2B";

  const activeCoverUrl = useMemo(() => {
    const raw = customMixCovers?.[mix.id] || mix.coverUrl;
    return applyCoverQuality(raw, dataSaverCovers) || DEFAULT_COVER_IMAGE;
  }, [customMixCovers, mix.id, mix.coverUrl, dataSaverCovers]);

  const { availableLetters, firstIndexByLetter } = useMemo(() => {
    const letters = new Set<string>();
    const map = new Map<string, number>();
    mix.tracks.forEach((t, idx) => {
      const l = getTrackIndexLetter(t.title);
      letters.add(l);
      if (!map.has(l)) map.set(l, idx);
    });
    return { availableLetters: letters, firstIndexByLetter: map };
  }, [mix.tracks]);

  const handleJumpToLetter = (letter: string) => {
    const idx = firstIndexByLetter.get(letter);
    if (idx === undefined) return;
    const node = trackRowRefs.current.get(idx);
    node?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="sonus-fade-in space-y-5 pb-10">
      {/* Apple Music Centered Playlist Hero */}
      <div
        style={{
          background: `radial-gradient(circle at 50% 0%, ${bgAccent}CC 0%, #18181C 62%, #09090B 100%)`,
        }}
        className="relative rounded-3xl px-4 py-5 sm:px-8 sm:py-7 border border-white/[0.08] overflow-hidden"
      >
        {/* Top Action Navigation */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#09090B]/50 backdrop-blur-md px-3.5 py-1.5 text-xs font-bold text-neutral-100 hover:bg-[#09090B]/75 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali</span>
          </button>

          {onUpdateMixCover && (
            <button
              type="button"
              onClick={() => setShowCoverModal(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#09090B]/50 backdrop-blur-md border border-white/10 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#09090B]/75 transition-colors"
            >
              <Camera className="h-3.5 w-3.5 text-[#FF6B35]" />
              <span>Ganti Cover</span>
            </button>
          )}
        </div>

        {/* Centered Large Artwork + Title + 3-Button Row */}
        <div className="mt-4 flex flex-col items-center text-center">
          <div className="group relative aspect-square w-52 sm:w-64 overflow-hidden rounded-2xl bg-[#242429] shadow-[0_24px_60px_rgba(0,0,0,0.65)] ring-1 ring-white/10">
            {activeCoverUrl ? (
              <img
                src={activeCoverUrl}
                alt={mix.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                }}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#242429]">
                <ListMusic className="h-16 w-16 text-neutral-400" />
              </div>
            )}
            {onUpdateMixCover && (
              <button
                type="button"
                onClick={() => setShowCoverModal(true)}
                aria-label="Ubah gambar sampul playlist"
                className="absolute bottom-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-md opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity hover:bg-[#FF6B35]"
              >
                <Camera className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="mt-5 max-w-xl space-y-1.5">
            <span className="inline-block text-[11px] font-bold uppercase tracking-widest text-[#FF6B35]">
              {mix.badgeLabel || "Playlist"}
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#FAFAFA] break-words">
              {mix.title}
            </h1>
            {mix.description && (
              <p className="text-xs sm:text-sm text-neutral-300/90 line-clamp-2 max-w-md mx-auto">
                {mix.description}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-neutral-300 pt-0.5 tabular-nums">
              <span className="font-bold text-white">{mix.creator}</span>
              <span aria-hidden="true">·</span>
              <span>{mix.tracks.length} lagu resmi</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#A1A1AA]">{totalMin} mnt</span>
            </div>
          </div>

          {/* Apple Music 3-Button Centered Action Row */}
          <div className="mt-5 flex items-center justify-center gap-3">
            {mix.tracks.length > 0 && (
              <button
                type="button"
                onClick={() => onShufflePlay(mix.tracks)}
                aria-label="Putar Acak"
                title="Putar Acak"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.1] border border-white/[0.12] text-white backdrop-blur-md hover:bg-white/[0.18] active:scale-95 transition"
              >
                <Shuffle className="h-4.5 w-4.5 text-[#FF6B35]" />
              </button>
            )}

            {mix.tracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(mix.tracks[0], mix.tracks)}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-7 text-sm font-extrabold text-white shadow-xl shadow-[#FF6B35]/25 hover:scale-[1.03] hover:opacity-95 active:scale-95 transition-transform"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Putar Semua</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleSaveMix(mix)}
              aria-label={isSaved ? "Tersimpan di Koleksi" : "Simpan ke Koleksi"}
              title={isSaved ? "Tersimpan di Koleksi" : "Simpan ke Koleksi"}
              className={`flex h-11 w-11 items-center justify-center rounded-full border transition active:scale-95 ${
                isSaved
                  ? "bg-[#FF6B35]/20 text-[#FF6B35] border-[#FF6B35]/50 hover:bg-[#FF6B35]/30"
                  : "bg-white/[0.1] text-white border-white/[0.12] hover:bg-white/[0.18]"
              }`}
            >
              {isSaved ? <Check className="h-4.5 w-4.5" /> : <Plus className="h-4.5 w-4.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Track List + A–Z Right-Edge Quick-Jump Scrubber */}
      {mix.tracks.length === 0 ? (
        <div className="rounded-2xl bg-[#18181C]/78 border border-white/[0.08] p-8 text-center">
          <p className="text-sm font-semibold text-neutral-200">
            Belum ada lagu dalam playlist ini
          </p>
        </div>
      ) : (
        <div className="flex items-start gap-1.5">
          <div className="min-w-0 flex-1 divide-y divide-white/[0.05]">
            <div className="hidden sm:flex items-center gap-3 border-b border-white/[0.08] px-2.5 pb-2 text-[11px] font-semibold text-[#A1A1AA]">
              <span className="w-5 text-center tabular-nums">#</span>
              <span className="flex-1">Judul</span>
              <span className="hidden md:block w-36 lg:w-44">Album</span>
              <span className="hidden xl:block w-24">Sumber</span>
              <span className="w-12 text-right tabular-nums">Durasi</span>
              <span className="w-24" aria-hidden="true" />
            </div>

            {mix.tracks.map((track, idx) => (
              <div
                key={`mix_tr_${mix.id}_${track.id}`}
                ref={(el) => {
                  if (el) trackRowRefs.current.set(idx, el);
                  else trackRowRefs.current.delete(idx);
                }}
              >
                <MemoTrackRow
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
                />
              </div>
            ))}
          </div>

          {mix.tracks.length >= 6 && (
            <AZTrackScrubber
              availableLetters={availableLetters}
              onJumpToLetter={handleJumpToLetter}
            />
          )}
        </div>
      )}

      {onUpdateMixCover && (
        <PlaylistCoverModal
          isOpen={showCoverModal}
          playlistTitle={mix.title}
          currentCoverUrl={activeCoverUrl}
          tracks={mix.tracks}
          onSelectCover={(url) => onUpdateMixCover(mix.id, url)}
          onClose={() => setShowCoverModal(false)}
        />
      )}
    </div>
  );
};

export const PlaylistDetailView = memo(PlaylistDetailViewInner);
