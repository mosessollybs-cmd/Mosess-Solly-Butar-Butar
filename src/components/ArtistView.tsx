import React, { memo, useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  Check,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Plus,
  Share2,
  Shuffle,
  Star,
} from "lucide-react";
import type { Playlist, Track } from "../types/music";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import {
  artistsShareTokens,
  deduplicateTracks,
  fetchArtistDiscography,
  isCleanMusicResult,
} from "../services/musicApi";
import {
  formatTrackPlayCount,
  getArtistAccentColor,
  getArtistMonthlyListeners,
  isArtistFollowed,
  resolveArtistSeed,
  toggleFollowArtist,
} from "../data/artistProfiles";
import { extractDominantColor } from "../services/colorExtractor";
import { formatTime } from "./MemoTrackRow";
import { ArtistLinks } from "./ArtistLinks";

interface ArtistViewProps {
  artistName: string;
  knownTracks: Track[];
  playlists: Playlist[];
  favoriteTrackIds: Set<string>;
  offlineTrackIds: Set<string>;
  currentTrackId?: string;
  isPlaying: boolean;
  downloadingTrackId: string | null;
  onBack: () => void;
  onPlayTrack: (track: Track, list?: Track[]) => void;
  onShufflePlay: (tracks: Track[]) => void;
  onToggleFavorite: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onSaveOffline: (track: Track) => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
  onSelectArtist: (artistName: string) => void;
  onNotify: (msg: string) => void;
}

const VerifiedArtistBadge: React.FC = () => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    className="h-5 w-5 shrink-0"
  >
    <path
      fill="#3D91F4"
      d="M12 1.5l2.68 1.65 3.12-.28 1.38 2.82 2.82 1.38-.28 3.12L23.37 12l-1.65 2.68.28 3.12-2.82 1.38-1.38 2.82-3.12-.28L12 22.5l-2.68-1.65-3.12.28-1.38-2.82-2.82-1.38.28-3.12L.63 12l1.65-2.68-.28-3.12 2.82-1.38 1.38-2.82 3.12.28L12 1.5z"
    />
    <path
      fill="#FFFFFF"
      d="M10.4 15.6l-3.2-3.2 1.4-1.4 1.8 1.8 4.9-4.9 1.4 1.4-6.3 6.3z"
    />
  </svg>
);

const ArtistViewInner: React.FC<ArtistViewProps> = ({
  artistName,
  knownTracks,
  playlists,
  favoriteTrackIds,
  offlineTrackIds,
  currentTrackId,
  isPlaying,
  downloadingTrackId,
  onBack,
  onPlayTrack,
  onShufflePlay,
  onToggleFavorite,
  onAddToQueue,
  onSaveOffline,
  onAddTrackToPlaylist,
  onSelectArtist,
  onNotify,
}) => {
  const immediateMatches = useMemo(() => {
    const matched = knownTracks.filter(
      (t) =>
        artistsShareTokens(t.artist, artistName) &&
        isCleanMusicResult(t.title, t.artist, artistName)
    );
    return deduplicateTracks(matched, 40);
  }, [knownTracks, artistName]);

  const [tracks, setTracks] = useState<Track[]>(immediateMatches);
  const [isLoading, setIsLoading] = useState<boolean>(immediateMatches.length === 0);
  const [showAllPopular, setShowAllPopular] = useState(false);
  const [isFollowing, setIsFollowing] = useState(() => isArtistFollowed(artistName));
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [openTrackMenuId, setOpenTrackMenuId] = useState<string | null>(null);
  const [accentColor, setAccentColor] = useState(() => getArtistAccentColor(artistName));

  const artistSeed = useMemo(() => resolveArtistSeed(artistName), [artistName]);
  const displayName = artistSeed?.name || artistName;

  useEffect(() => {
    setTracks(immediateMatches);
    setShowAllPopular(false);
    setIsFollowing(isArtistFollowed(artistName));
    setHeaderMenuOpen(false);
    setOpenTrackMenuId(null);
    setAccentColor(getArtistAccentColor(artistName));

    const controller = new AbortController();
    setIsLoading(true);

    fetchArtistDiscography(artistName, knownTracks, controller.signal)
      .then((hydrated) => {
        if (controller.signal.aborted) return;
        if (hydrated.length > 0) {
          setTracks(hydrated);
        }
      })
      .catch(() => {
        // retain immediateMatches gracefully
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [artistName, immediateMatches, knownTracks]);

  const heroBannerArt = useMemo(() => {
    const withRealCover = tracks.find(
      (t) => t.coverUrl && t.coverUrl !== DEFAULT_COVER_IMAGE
    );
    return withRealCover?.coverUrl || tracks[0]?.coverUrl || DEFAULT_COVER_IMAGE;
  }, [tracks]);

  useEffect(() => {
    let active = true;
    if (!heroBannerArt || heroBannerArt === DEFAULT_COVER_IMAGE) return;
    void extractDominantColor(heroBannerArt).then((col) => {
      if (active && col) {
        setAccentColor(col);
      }
    });
    return () => {
      active = false;
    };
  }, [heroBannerArt]);

  const monthlyListeners = useMemo(
    () => getArtistMonthlyListeners(artistName, tracks),
    [artistName, tracks]
  );

  const visibleTracks = showAllPopular ? tracks : tracks.slice(0, 5);
  const isArtistTrackCurrentlyPlaying = Boolean(
    isPlaying && currentTrackId && tracks.some((t) => t.id === currentTrackId)
  );

  const handleToggleFollow = () => {
    const next = toggleFollowArtist(displayName);
    setIsFollowing(next);
    onNotify(
      next
        ? `Mengikuti ${displayName}.`
        : `Berhenti mengikuti ${displayName}.`
    );
  };

  const handleShareArtist = async () => {
    const text = `Dengarkan lagu resmi dari ${displayName} di Spitifi`;
    if (navigator.share) {
      try {
        await navigator.share({ title: displayName, text });
        return;
      } catch {
        // fallback clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      onNotify("Info artis disalin ke clipboard.");
    } catch {
      onNotify(text);
    }
  };

  return (
    <div className="spitifi-view-enter space-y-6 pb-10">
      {/* Full-Bleed Sombr-Inspired Artist Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#121212]">
        <div className="relative h-[290px] sm:h-[340px] lg:h-[370px] w-full overflow-hidden">
          <img
            src={heroBannerArt}
            alt={displayName}
            referrerPolicy="no-referrer"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
            }}
            className="h-full w-full object-cover object-center scale-[1.03] brightness-90"
          />

          {/* Dominant Color Glow + Deep Bottom Vignette */}
          <div
            style={{
              background: `linear-gradient(180deg, rgba(0,0,0,0.28) 0%, ${accentColor}77 48%, rgba(12,12,14,0.94) 88%, #000000 100%)`,
            }}
            className="absolute inset-0"
          />

          {/* Top Navigation Bar inside Banner */}
          <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between p-4 sm:p-5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-black/55 px-4 text-xs font-bold text-white backdrop-blur-md border border-white/15 hover:bg-black/75 active:scale-95 spitifi-smooth-transition"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali</span>
            </button>

            {artistSeed?.genreLabel && (
              <span className="hidden sm:inline-block rounded-full bg-black/50 px-3 py-1 text-[11px] font-semibold text-white/85 backdrop-blur-md border border-white/10">
                {artistSeed.genreLabel}
              </span>
            )}
          </div>

          {/* Bottom-Left Verified Badge + Bold Artist Name + Monthly Listeners */}
          <div className="absolute inset-x-0 bottom-0 z-10 px-4 sm:px-7 pb-5 sm:pb-7 space-y-2">
            <div className="inline-flex items-center gap-2">
              <VerifiedArtistBadge />
              <span className="text-xs sm:text-sm font-semibold text-white/95 drop-shadow">
                Verified Artist
              </span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-white leading-[1.02] drop-shadow-[0_4px_24px_rgba(0,0,0,0.65)] break-words">
              {displayName}
            </h1>

            <p className="text-sm font-semibold text-neutral-200 drop-shadow">
              {monthlyListeners}
            </p>
          </div>
        </div>

        {/* Action Bar: Primary Play, Shuffle, Follow, Three-Dot Menu */}
        <div
          style={{
            background: `linear-gradient(180deg, ${accentColor}40 0%, rgba(18,18,18,0.96) 100%)`,
          }}
          className="relative flex flex-wrap items-center gap-3 px-4 sm:px-7 py-4 border-t border-white/[0.06]"
        >
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={() => onPlayTrack(tracks[0], tracks)}
              aria-label={`Putar lagu ${displayName}`}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FA243C] text-white shadow-xl hover:scale-105 hover:bg-[#FF375F] active:scale-95 spitifi-smooth-transition"
            >
              {isArtistTrackCurrentlyPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              )}
            </button>
          )}

          {tracks.length > 1 && (
            <button
              type="button"
              onClick={() => onShufflePlay(tracks)}
              aria-label={`Acak lagu ${displayName}`}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.08] text-white/90 hover:bg-white/15 hover:text-[#FA243C] active:scale-95 spitifi-smooth-transition"
            >
              <Shuffle className="h-5 w-5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleFollow}
            className={`h-11 rounded-full px-5 text-xs sm:text-sm font-bold border spitifi-smooth-transition active:scale-95 ${
              isFollowing
                ? "border-[#FA243C] bg-[#FA243C]/15 text-white hover:bg-[#FA243C]/25"
                : "border-white/35 bg-transparent text-white hover:border-white hover:bg-white/10"
            }`}
          >
            {isFollowing ? "Following" : "Follow"}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setHeaderMenuOpen((v) => !v)}
              aria-label="Opsi artis"
              className="flex h-11 w-11 items-center justify-center rounded-full text-neutral-300 hover:bg-white/10 hover:text-white"
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>

            {headerMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setHeaderMenuOpen(false)}
                />
                <div className="spitifi-fade-in absolute left-0 top-12 z-40 w-60 rounded-2xl border border-white/12 bg-[#1C1C1E]/95 p-1.5 shadow-2xl backdrop-blur-xl">
                  {tracks.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onPlayTrack(tracks[0], tracks);
                          setHeaderMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
                      >
                        <Play className="h-4 w-4 text-[#FA243C]" />
                        <span>Putar Semua Lagu Populer</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onShufflePlay(tracks);
                          setHeaderMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
                      >
                        <Shuffle className="h-4 w-4 text-[#FA243C]" />
                        <span>Acak Katalog {displayName}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          tracks.slice(0, 10).forEach((t) => onAddToQueue(t));
                          setHeaderMenuOpen(false);
                          onNotify(
                            `${Math.min(10, tracks.length)} lagu ${displayName} ditambahkan ke antrean.`
                          );
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
                      >
                        <ListPlus className="h-4 w-4 text-neutral-300" />
                        <span>Tambahkan ke Antrean</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      void handleShareArtist();
                      setHeaderMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
                  >
                    <Share2 className="h-4 w-4 text-neutral-300" />
                    <span>Bagikan Profil Artis</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* "Popular" Track List Section */}
      <section className="space-y-3 px-1">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold tracking-tight text-white">Popular</h2>
          {isLoading && (
            <span className="inline-flex items-center gap-1.5 text-xs text-neutral-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FA243C]" />
              <span>Memuat katalog resmi...</span>
            </span>
          )}
        </div>

        {tracks.length === 0 && !isLoading ? (
          <div className="rounded-2xl border border-white/10 bg-[#1C1C1E] p-8 text-center space-y-2">
            <Music2 className="mx-auto h-8 w-8 text-neutral-500" />
            <p className="text-sm font-semibold text-white">
              Belum ditemukan lagu resmi untuk {displayName}
            </p>
            <p className="text-xs text-[#8E8E93]">
              Coba periksa koneksi internet atau cari judul lagu spesifik di tab Cari.
            </p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {visibleTracks.map((track, idx) => {
              const isActive = track.id === currentTrackId;
              const isFav = favoriteTrackIds.has(track.id);
              const isOffline = offlineTrackIds.has(`local_dl_${track.id}`);
              const isDownloading = downloadingTrackId === track.id;
              const menuOpen = openTrackMenuId === track.id;
              const playCountLabel = formatTrackPlayCount(displayName, track.title, idx);

              return (
                <div
                  key={`art_pop_${track.id}`}
                  className={`group relative flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors ${
                    isActive ? "bg-[#1C1C1E]/95" : "hover:bg-[#1C1C1E]/70"
                  }`}
                >
                  {/* Number Rank / Playing Indicator */}
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, tracks)}
                    aria-label={`Putar ${track.title}`}
                    className="flex h-10 w-6 shrink-0 items-center justify-center"
                  >
                    {isActive && isPlaying ? (
                      <span className="flex h-3.5 items-end gap-[2px]">
                        <span className="w-[2.5px] rounded-full bg-[#FA243C] spitifi-eq-bar-1" />
                        <span className="w-[2.5px] rounded-full bg-[#FA243C] spitifi-eq-bar-2" />
                        <span className="w-[2.5px] rounded-full bg-[#FA243C] spitifi-eq-bar-3" />
                      </span>
                    ) : (
                      <>
                        <span
                          className={`font-mono-tabular text-sm font-semibold group-hover:hidden ${
                            isActive ? "text-[#FA243C]" : "text-[#8E8E93]"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <Play className="hidden h-4 w-4 fill-white text-white group-hover:block" />
                      </>
                    )}
                  </button>

                  {/* Square HD Cover Art */}
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, tracks)}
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
                  </button>

                  {/* Title + Explicit Badge + Collab Artist Links */}
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track, tracks)}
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
                    <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-[#8E8E93]">
                      <ArtistLinks
                        artist={track.artist}
                        onSelectArtist={onSelectArtist}
                        className="truncate"
                      />
                      <span className="sm:hidden font-mono-tabular text-[11px] text-neutral-400">
                        · {playCountLabel}
                      </span>
                    </div>
                  </div>

                  {/* Desktop Play Count Column */}
                  <span className="hidden sm:block font-mono-tabular text-xs font-medium text-[#8E8E93] tabular-nums shrink-0 pr-2">
                    {playCountLabel}
                  </span>

                  {/* Favorite Star Toggle */}
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(track)}
                    aria-label={isFav ? "Hapus dari favorit" : "Favoritkan"}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white shrink-0"
                  >
                    <Star
                      className={`h-4 w-4 transition-colors ${
                        isFav ? "fill-[#FA243C] text-[#FA243C]" : ""
                      }`}
                    />
                  </button>

                  {/* Track Duration */}
                  <span className="hidden md:inline font-mono-tabular w-11 text-right text-xs text-[#8E8E93] shrink-0">
                    {track.duration ? formatTime(track.duration) : "Full"}
                  </span>

                  {/* Three-Dot Track Action Menu */}
                  <button
                    type="button"
                    onClick={() =>
                      setOpenTrackMenuId((prev) => (prev === track.id ? null : track.id))
                    }
                    aria-label="Opsi lagu"
                    className="flex h-10 w-10 items-center justify-center rounded-full text-[#8E8E93] hover:bg-white/10 hover:text-white shrink-0"
                  >
                    <MoreHorizontal className="h-5 w-5" />
                  </button>

                  {menuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-30"
                        onClick={() => setOpenTrackMenuId(null)}
                      />
                      <div className="spitifi-fade-in absolute right-2 top-12 z-40 w-60 rounded-2xl border border-white/12 bg-[#1C1C1E]/95 p-1.5 shadow-2xl backdrop-blur-xl">
                        <button
                          type="button"
                          onClick={() => {
                            onToggleFavorite(track);
                            setOpenTrackMenuId(null);
                          }}
                          className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
                        >
                          <span>{isFav ? "Hapus dari Favorit" : "Favoritkan"}</span>
                          <Star
                            className={`h-4 w-4 ${
                              isFav ? "fill-[#FA243C] text-[#FA243C]" : "text-neutral-300"
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onAddToQueue(track);
                            setOpenTrackMenuId(null);
                          }}
                          className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
                        >
                          <span>Putar Berikutnya</span>
                          <ListPlus className="h-4 w-4 text-neutral-300" />
                        </button>

                        {track.sourceType !== "local" && (
                          <button
                            type="button"
                            disabled={isDownloading || isOffline}
                            onClick={() => {
                              onSaveOffline(track);
                              setOpenTrackMenuId(null);
                            }}
                            className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-60"
                          >
                            <span>{isOffline ? "Tersimpan Offline" : "Simpan ke Offline"}</span>
                            {isDownloading ? (
                              <Loader2 className="h-4 w-4 animate-spin text-[#FA243C]" />
                            ) : isOffline ? (
                              <Check className="h-4 w-4 text-[#FA243C]" />
                            ) : (
                              <ArrowDownToLine className="h-4 w-4 text-neutral-300" />
                            )}
                          </button>
                        )}

                        {playlists.length > 0 && (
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
                                  setOpenTrackMenuId(null);
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs text-neutral-200 hover:bg-white/10"
                              >
                                <span className="truncate">{pl.name}</span>
                                <Plus className="h-3.5 w-3.5 text-[#FA243C] shrink-0" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}

            {tracks.length > 5 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowAllPopular((v) => !v)}
                  className="px-3 py-2 text-xs font-bold text-[#8E8E93] hover:text-white transition-colors"
                >
                  {showAllPopular
                    ? "Tampilkan lebih sedikit"
                    : `Tampilkan lainnya (${tracks.length} lagu)`}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

export const ArtistView = memo(ArtistViewInner);
