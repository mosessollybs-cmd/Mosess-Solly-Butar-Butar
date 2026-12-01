import React, { memo, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  FolderPlus,
  Link2,
  Loader2,
  Search,
  Upload,
  X,
} from "lucide-react";
import type {
  ChartTrack,
  OnlineGenreCategory,
  Playlist,
  SearchMixPlaylist,
  Track,
} from "../types/music";
import { MemoTrackRow } from "./MemoTrackRow";
import { chartItemToTrack } from "./HomeView";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import { applyCoverQuality, buildSearchMixPlaylists } from "../services/musicApi";
import type { PlayTrackOptions } from "../hooks/useAuraPlayer";
import moodCalmNight from "../assets/images/mood_calm_night_1795856990767.jpg";
import moodFocusStudio from "../assets/images/mood_focus_studio_1795856992049.jpg";
import moodBeatPulse from "../assets/images/mood_beat_pulse_1795856991767.jpg";

interface GenreTile {
  id: string;
  label: string;
  category: OnlineGenreCategory | "Semua";
  bgColor: string;
  fallbackArt: string;
}

const GENRE_TILES: GenreTile[] = [
  {
    id: "pop-barat",
    label: "Pop Barat",
    category: "Pop Barat",
    bgColor: "#DC148C", // Magenta
    fallbackArt: DEFAULT_COVER_IMAGE,
  },
  {
    id: "indo-santai",
    label: "Indo Santai",
    category: "Indo Santai",
    bgColor: "#006450", // Emerald
    fallbackArt: moodCalmNight,
  },
  {
    id: "rnb-chill",
    label: "R&B & Chill",
    category: "R&B & Chill",
    bgColor: "#1E3264", // Royal Blue
    fallbackArt: moodFocusStudio,
  },
  {
    id: "hiphop",
    label: "Hip-Hop",
    category: "Hip-Hop",
    bgColor: "#8D67AB", // Violet
    fallbackArt: DEFAULT_COVER_IMAGE,
  },
  {
    id: "house-music",
    label: "House Music",
    category: "House Music",
    bgColor: "#0D7377", // Deep Emerald Teal
    fallbackArt: moodBeatPulse,
  },
  {
    id: "workout",
    label: "Phonk & Nge-Beat",
    category: "Nge-Beat / Workout",
    bgColor: "#14532D", // Dark Green
    fallbackArt: moodBeatPulse,
  },
  {
    id: "all-hits",
    label: "Top Hits Global",
    category: "Semua",
    bgColor: "#475569", // Warm Slate
    fallbackArt: DEFAULT_COVER_IMAGE,
  },
];

interface SearchViewProps {
  topHitsOriginal: ChartTrack[];
  initialShowcaseTracks: Track[];
  localTracks: Track[];
  playlists: Playlist[];
  hiddenTrackIds: Set<string>;
  favoriteTrackIds: Set<string>;
  offlineTrackIds: Set<string>;
  currentTrackId?: string;
  isPlaying: boolean;
  downloadingTrackId: string | null;
  customMixCovers?: Record<string, string>;
  dataSaverCovers?: boolean;
  searchQuery: string;
  searchResults: Track[];
  isSearchingOnline: boolean;
  isLoadingMoreSearch: boolean;
  hasMoreSearchResults: boolean;
  onSearchQueryChange: (q: string) => void;
  onSubmitSearch: (q: string) => void;
  onLoadMoreSearch: () => void;
  onClearSearch: () => void;
  onOpenMixPlaylist: (mix: SearchMixPlaylist) => void;
  onPlayUrl: (url: string) => Promise<void>;
  onImportFiles: (files: FileList | File[]) => void;
  onPlayTrack: (track: Track, list?: Track[], options?: PlayTrackOptions) => void;
  onToggleFavorite: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onSaveOffline: (track: Track) => void;
  onHideTrack: (trackId: string) => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
}

const SearchViewInner: React.FC<SearchViewProps> = ({
  topHitsOriginal,
  initialShowcaseTracks,
  localTracks,
  playlists,
  hiddenTrackIds,
  favoriteTrackIds,
  offlineTrackIds,
  currentTrackId,
  isPlaying,
  downloadingTrackId,
  customMixCovers,
  dataSaverCovers = false,
  searchQuery,
  searchResults,
  isSearchingOnline,
  isLoadingMoreSearch,
  hasMoreSearchResults,
  onSearchQueryChange,
  onSubmitSearch,
  onLoadMoreSearch,
  onClearSearch,
  onOpenMixPlaylist,
  onPlayUrl,
  onImportFiles,
  onPlayTrack,
  onToggleFavorite,
  onAddToQueue,
  onSaveOffline,
  onHideTrack,
  onAddTrackToPlaylist,
}) => {
  const [selectedGenre, setSelectedGenre] = useState<GenreTile | null>(null);
  const [showUploadMenu, setShowUploadMenu] = useState(false);
  const [showUrlForm, setShowUrlForm] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const curatedTracks = useMemo(
    () =>
      topHitsOriginal
        .filter((c) => !hiddenTrackIds.has(c.id))
        .map(chartItemToTrack),
    [topHitsOriginal, hiddenTrackIds]
  );

  const genreTracks = useMemo(() => {
    if (!selectedGenre) return [];
    if (selectedGenre.category === "Semua") return curatedTracks;
    return curatedTracks.filter((t) => t.moodCategory === selectedGenre.category);
  }, [selectedGenre, curatedTracks]);

  const matchingLocalTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return localTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [localTracks, searchQuery]);

  const matchingCuratedTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return curatedTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [curatedTracks, searchQuery]);

  const hasQuery = searchQuery.trim().length > 0;

  const visibleSearchResults = useMemo(() => {
    if (!hasQuery) return [];
    const live = searchResults.filter((t) => !hiddenTrackIds.has(t.id));
    const merged: Track[] = [];
    const seen = new Set<string>();
    for (const item of [...matchingCuratedTracks, ...live]) {
      const key = `${item.title.toLowerCase().replace(/[^a-z0-9]/g, "")}__${item.artist
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")}`;
      if (seen.has(item.id) || seen.has(key)) continue;
      seen.add(item.id);
      seen.add(key);
      merged.push(item);
    }
    return merged;
  }, [hasQuery, searchResults, hiddenTrackIds, matchingCuratedTracks]);

  const searchMixPlaylists = useMemo(
    () =>
      hasQuery
        ? buildSearchMixPlaylists(searchQuery, visibleSearchResults, curatedTracks)
        : [],
    [hasQuery, searchQuery, visibleSearchResults, curatedTracks]
  );

  const handleFolderPick = async () => {
    const win = window as unknown as {
      showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
    };
    if (win.showDirectoryPicker) {
      try {
        const dirHandle = await win.showDirectoryPicker();
        const collected: File[] = [];
        const walk = async (dir: FileSystemDirectoryHandle) => {
          const entries = (dir as unknown as {
            values: () => AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
          }).values();
          for await (const entry of entries) {
            if (entry.kind === "file") collected.push(await entry.getFile());
            else if (entry.kind === "directory") await walk(entry);
          }
        };
        await walk(dirHandle);
        if (collected.length > 0) onImportFiles(collected);
        return;
      } catch {
        // fallback below
      }
    }
    folderInputRef.current?.click();
  };

  return (
    <div className="sonus-view-enter space-y-5 pb-6">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".mp3,.m4a,.flac,.wav,.ogg,.aac,.opus,audio/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onImportFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onImportFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Top Row: Large "Cari" + Upload File/Folder Offline button */}
      <div className="relative flex items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight text-[#FAFAFA]">Cari</h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowUrlForm((v) => !v)}
            title="Putar Link URL"
            aria-label="Putar Link URL"
            className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
              showUrlForm
                ? "bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] text-white"
                : "bg-[#18181C]/78 border border-white/[0.08] text-neutral-200 hover:bg-[#242429]"
            }`}
          >
            <Link2 className="h-4.5 w-4.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowUploadMenu((v) => !v)}
            title="Upload File / Folder Offline"
            aria-label="Upload File atau Folder Offline"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#18181C]/78 border border-white/[0.08] text-white hover:bg-[#242429] transition"
          >
            <Upload className="h-4.5 w-4.5 text-[#FF6B35]" />
          </button>
        </div>

        {showUploadMenu && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setShowUploadMenu(false)} />
            <div className="absolute right-0 top-12 z-50 w-56 rounded-2xl border border-white/[0.12] bg-[#141417] p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.92)]">
              <button
                type="button"
                onClick={() => {
                  setShowUploadMenu(false);
                  fileInputRef.current?.click();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
              >
                <Upload className="h-4 w-4 text-[#FF6B35]" />
                <span>Pilih File Audio (.mp3/.flac)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUploadMenu(false);
                  void handleFolderPick();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
              >
                <FolderPlus className="h-4 w-4 text-[#FF6B35]" />
                <span>Impor Satu Folder Musik</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Sonus Glass Search Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSelectedGenre(null);
          onSubmitSearch(searchQuery);
        }}
        className="flex items-center gap-2 rounded-xl bg-[#18181C]/78 border border-white/[0.08] backdrop-blur-xl px-3.5 py-2.5 text-white shadow-sm focus-within:border-[#FF6B35]/60 transition-colors"
      >
        <Search className="h-5 w-5 text-[#A1A1AA] shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          placeholder="Artis, lagu, lirik, dan lainnya"
          className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[#FAFAFA] placeholder:font-medium placeholder:text-[#A1A1AA] focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={onClearSearch}
            aria-label="Hapus pencarian"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <button
          type="submit"
          className="rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-95 shrink-0"
        >
          Cari
        </button>
      </form>

      {showUrlForm && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!urlInput.trim()) return;
            setUrlError(null);
            try {
              await onPlayUrl(urlInput.trim());
              setUrlInput("");
              setShowUrlForm(false);
            } catch (err) {
              setUrlError(err instanceof Error ? err.message : "URL tidak valid");
            }
          }}
          className="rounded-xl bg-[#18181C]/78 border border-white/[0.08] p-3 space-y-2 backdrop-blur-xl"
        >
          <div className="flex gap-2">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Tempel link YouTube atau URL audio (.mp3)..."
              className="min-w-0 flex-1 rounded-lg bg-[#09090B]/75 px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:ring-1 focus:ring-[#FF6B35]"
            />
            <button
              type="submit"
              className="rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-4 py-2 text-xs font-bold text-white"
            >
              Putar
            </button>
          </div>
          {urlError && <p className="text-xs text-amber-300">{urlError}</p>}
        </form>
      )}

      {/* Search Results / Genre Drilldown / Browse Grid */}
      {isSearchingOnline && visibleSearchResults.length === 0 && matchingLocalTracks.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-xl bg-[#18181C]/78 border border-white/[0.08] py-10 text-xs font-medium text-neutral-300">
          <Loader2 className="h-5 w-5 animate-spin text-[#FF6B35]" />
          <span>Mencari lagu original resmi...</span>
        </div>
      ) : hasQuery && visibleSearchResults.length === 0 && matchingLocalTracks.length === 0 ? (
        <div className="rounded-xl bg-[#18181C]/78 border border-white/[0.08] p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-neutral-200">
            Tidak ditemukan lagu untuk &ldquo;{searchQuery.trim()}&rdquo;
          </p>
          <p className="text-xs text-[#A1A1AA]">
            Coba ketik judul lagu atau nama artis lain, lalu tekan Enter.
          </p>
        </div>
      ) : visibleSearchResults.length > 0 || matchingLocalTracks.length > 0 ? (
        <div className="space-y-5">
          {matchingLocalTracks.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-sm font-bold text-[#FF6B35]">
                Di Pustaka Offline Kamu ({matchingLocalTracks.length})
              </h2>
              {matchingLocalTracks.map((track) => (
                <MemoTrackRow
                    key={`sr_loc_${track.id}`}
                    track={track}
                    isActive={track.id === currentTrackId}
                    isPlaying={isPlaying}
                    isFavorite={favoriteTrackIds.has(track.id)}
                    isOfflineSaved
                    isDownloading={false}
                    canDeleteLocal
                    playlists={playlists}
                    onPlay={(t) => onPlayTrack(t, matchingLocalTracks)}
                    onToggleFavorite={onToggleFavorite}
                    onAddToQueue={onAddToQueue}
                    onAddTrackToPlaylist={onAddTrackToPlaylist}
                  />
                ))}
            </section>
          )}

          {/* Playlist & Mix Cards (Click Opens PlaylistDetailView, NEVER auto-plays) */}
          {searchMixPlaylists.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-[#FAFAFA]">
                  Playlist &amp; Mix
                </h2>
                <span className="text-[11px] text-[#A1A1AA]">
                  Ketuk untuk buka daftar lagu
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                {searchMixPlaylists.map((mix) => {
                  const coverUrl =
                    applyCoverQuality(customMixCovers?.[mix.id] || mix.coverUrl, dataSaverCovers) ||
                    DEFAULT_COVER_IMAGE;
                  return (
                    <button
                      key={mix.id}
                      type="button"
                      onClick={() => onOpenMixPlaylist({ ...mix, coverUrl })}
                      className="group flex flex-col rounded-2xl bg-[#18181C]/78 border border-white/[0.08] p-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#242429] hover:shadow-xl"
                    >
                      <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-[#242429] shadow-[0_14px_32px_rgba(0,0,0,0.45)] ring-1 ring-white/[0.08]">
                        <img
                          src={coverUrl}
                          alt={mix.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                          }}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      </div>
                      <p className="mt-2.5 truncate text-sm font-bold text-[#FAFAFA]">
                        {mix.title}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-[#A1A1AA]">
                        {mix.badgeLabel} · {mix.tracks.length} lagu
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {visibleSearchResults.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#FAFAFA]">
                  Lagu ({visibleSearchResults.length}
                  {isSearchingOnline ? "+" : ""})
                </h2>
                <button
                  type="button"
                  onClick={onClearSearch}
                  className="text-xs font-semibold text-[#A1A1AA] hover:text-white"
                >
                  Tutup
                </button>
              </div>
              <div className="space-y-0.5">
                {visibleSearchResults.map((track) => (
                  <MemoTrackRow
                    key={`sr_on_${track.id}`}
                    track={track}
                    isActive={track.id === currentTrackId}
                    isPlaying={isPlaying}
                    isFavorite={favoriteTrackIds.has(track.id)}
                    isOfflineSaved={offlineTrackIds.has(`local_dl_${track.id}`)}
                    isDownloading={downloadingTrackId === track.id}
                    allowHide
                    playlists={playlists}
                    onPlay={(t) => onPlayTrack(t, undefined, { smartRadio: true })}
                    onToggleFavorite={onToggleFavorite}
                    onAddToQueue={onAddToQueue}
                    onSaveOffline={onSaveOffline}
                    onHideTrack={onHideTrack}
                    onAddTrackToPlaylist={onAddTrackToPlaylist}
                  />
                ))}
              </div>

              {hasMoreSearchResults && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={onLoadMoreSearch}
                    disabled={isLoadingMoreSearch}
                    className="inline-flex items-center gap-2 rounded-full bg-[#18181C]/78 border border-white/[0.08] px-5 py-2 text-xs font-bold text-white hover:bg-[#FF6B35] hover:border-[#FF6B35] transition-colors disabled:opacity-60"
                  >
                    {isLoadingMoreSearch ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Memuat lebih banyak hasil...</span>
                      </>
                    ) : (
                      <span>Muat Lebih Banyak Hasil</span>
                    )}
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      ) : selectedGenre ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setSelectedGenre(null)}
              className="inline-flex items-center gap-2 text-sm font-bold text-white hover:text-[#FF6B35]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{selectedGenre.label}</span>
            </button>
            {genreTracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(genreTracks[0], genreTracks)}
                className="rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-4 py-1.5 text-xs font-bold text-white hover:opacity-95"
              >
                Putar Semua
              </button>
            )}
          </div>
          <div className="space-y-0.5">
            {genreTracks.map((track, idx) => (
              <MemoTrackRow
                key={`g_${track.id}`}
                track={track}
                rank={idx + 1}
                isActive={track.id === currentTrackId}
                isPlaying={isPlaying}
                isFavorite={favoriteTrackIds.has(track.id)}
                isOfflineSaved={offlineTrackIds.has(`local_dl_${track.id}`)}
                isDownloading={downloadingTrackId === track.id}
                allowHide
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, genreTracks)}
                onToggleFavorite={onToggleFavorite}
                onAddToQueue={onAddToQueue}
                onSaveOffline={onSaveOffline}
                onHideTrack={onHideTrack}
                onAddTrackToPlaylist={onAddTrackToPlaylist}
              />
            ))}
          </div>
        </section>
      ) : (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-base font-extrabold text-[#FAFAFA]">
              Jelajahi Genre &amp; Suasana
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {GENRE_TILES.map((tile) => {
                const mixId = `genre_mix_${tile.id}`;
                const matchingTracks =
                  tile.category === "Semua"
                    ? curatedTracks
                    : curatedTracks.filter((t) => t.moodCategory === tile.category);
                const matchingArt =
                  applyCoverQuality(
                    customMixCovers?.[mixId] || matchingTracks[0]?.coverUrl || tile.fallbackArt,
                    dataSaverCovers
                  ) || tile.fallbackArt;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() =>
                      onOpenMixPlaylist({
                        id: mixId,
                        title: tile.label,
                        description: `Kumpulan lagu resmi bergenre ${tile.label}.`,
                        coverUrl: matchingArt,
                        creator: "Sonus Genre",
                        badgeLabel: "Playlist Genre",
                        colorHex: tile.bgColor,
                        tracks: matchingTracks,
                      })
                    }
                    style={{ backgroundColor: tile.bgColor }}
                    className="relative h-24 sm:h-28 overflow-hidden rounded-xl p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xl active:scale-[0.98]"
                  >
                    <span className="relative z-10 block max-w-[70%] text-sm sm:text-base font-extrabold leading-tight text-white">
                      {tile.label}
                    </span>
                    <img
                      src={matchingArt}
                      alt={tile.label}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = tile.fallbackArt;
                      }}
                      className="pointer-events-none absolute -bottom-2 -right-3 h-16 w-16 sm:h-20 sm:w-20 rotate-[25deg] rounded-md object-cover shadow-xl"
                    />
                  </button>
                );
              })}
            </div>
          </section>

          {/* Immediate ANGEL GERXMVP & Global Showcase on Search Open */}
          {initialShowcaseTracks.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#FAFAFA]">
                  ANGEL GERXMVP &amp; Trending Dunia
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    onSearchQueryChange("GERXMVP");
                    onSubmitSearch("GERXMVP");
                  }}
                  className="text-xs font-bold text-[#FF6B35] hover:underline"
                >
                  Cari semua GERXMVP
                </button>
              </div>
              <div className="space-y-0.5">
                {initialShowcaseTracks
                  .filter((t) => !hiddenTrackIds.has(t.id))
                  .slice(0, 16)
                  .map((track, idx) => (
                    <MemoTrackRow
                      key={`sc_${track.id}`}
                      track={track}
                      rank={idx + 1}
                      isActive={track.id === currentTrackId}
                      isPlaying={isPlaying}
                      isFavorite={favoriteTrackIds.has(track.id)}
                      isOfflineSaved={offlineTrackIds.has(`local_dl_${track.id}`)}
                      isDownloading={downloadingTrackId === track.id}
                      allowHide
                      playlists={playlists}
                      onPlay={(t) => onPlayTrack(t, undefined, { smartRadio: true })}
                      onToggleFavorite={onToggleFavorite}
                      onAddToQueue={onAddToQueue}
                      onSaveOffline={onSaveOffline}
                      onHideTrack={onHideTrack}
                      onAddTrackToPlaylist={onAddTrackToPlaylist}
                    />
                  ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};

export const SearchView = memo(SearchViewInner);
