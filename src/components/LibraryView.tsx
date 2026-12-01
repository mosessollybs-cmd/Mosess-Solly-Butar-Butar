import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Disc3,
  FolderPlus,
  Heart,
  Library,
  ListMusic,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import type { Playlist, Track, UserProfile } from "../types/music";
import { MemoTrackRow } from "./MemoTrackRow";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import { applyCoverQuality } from "../services/musicApi";
import { PlaylistCoverModal } from "./PlaylistCoverModal";
import { AZTrackScrubber, getTrackIndexLetter } from "./AZTrackScrubber";

type LibraryFilter = "Semua" | "Playlist" | "Album" | "Artis" | "File Offline";

export type ActiveCollection =
  | { kind: "favorites" }
  | { kind: "offline" }
  | { kind: "playlist"; id: string }
  | { kind: "album"; name: string }
  | { kind: "artist"; name: string }
  | null;

interface LibraryViewProps {
  profile: UserProfile;
  localTracks: Track[];
  savedTracks: Track[];
  playlists: Playlist[];
  allKnownTracks: Track[];
  favoriteTrackIds: Set<string>;
  offlineTrackIds: Set<string>;
  currentTrackId?: string;
  isPlaying: boolean;
  initialCollection?: ActiveCollection;
  downloadingTrackId: string | null;
  dataSaverCovers?: boolean;
  importProgress: { current: number; total: number; fileName: string } | null;
  onImportFiles: (files: FileList | File[]) => void;
  onPlayTrack: (track: Track, list?: Track[]) => void;
  onShufflePlay: (tracks: Track[]) => void;
  onToggleFavorite: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onSaveOffline: (track: Track) => void;
  onDeleteLocalTrack: (id: string) => void;
  onCreatePlaylist: (params: {
    name: string;
    description?: string;
    colorHex?: string;
  }) => void;
  onDeletePlaylist: (id: string) => void;
  onUpdatePlaylistCover: (playlistId: string, coverUrl: string) => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
}

const LibraryViewInner: React.FC<LibraryViewProps> = ({
  profile,
  localTracks,
  savedTracks,
  playlists,
  allKnownTracks,
  favoriteTrackIds,
  offlineTrackIds,
  currentTrackId,
  isPlaying,
  initialCollection = null,
  downloadingTrackId,
  dataSaverCovers = false,
  importProgress,
  onImportFiles,
  onPlayTrack,
  onShufflePlay,
  onToggleFavorite,
  onAddToQueue,
  onSaveOffline,
  onDeleteLocalTrack,
  onCreatePlaylist,
  onDeletePlaylist,
  onUpdatePlaylistCover,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
}) => {
  const [filter, setFilter] = useState<LibraryFilter>("Semua");
  const [showInlineSearch, setShowInlineSearch] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCoverModal, setShowCoverModal] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [newPlaylistDesc, setNewPlaylistDesc] = useState("");
  const [newPlaylistColor, setNewPlaylistColor] = useState("#1E3A2F");
  const [activeCollection, setActiveCollection] = useState<ActiveCollection>(initialCollection);

  useEffect(() => {
    setActiveCollection(initialCollection);
  }, [initialCollection]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const collectionRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());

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

  // Group Albums & Artists from local/saved tracks plus official Pamungkas discography albums
  const albumGroups = useMemo(() => {
    const map = new Map<string, Track[]>();
    const addToAlbum = (albumKey: string, t: Track) => {
      const arr = map.get(albumKey) ?? [];
      if (
        !arr.some(
          (x) =>
            x.id === t.id ||
            (x.title.toLowerCase() === t.title.toLowerCase() &&
              x.artist.toLowerCase() === t.artist.toLowerCase())
        )
      ) {
        arr.push(t);
      }
      map.set(albumKey, arr);
    };

    for (const t of [...localTracks, ...savedTracks]) {
      addToAlbum(t.album || "Single", t);
    }

    const pamungkasCatalog = allKnownTracks.filter((t) => /^pamungkas$/i.test(t.artist));
    for (const t of pamungkasCatalog) {
      addToAlbum("Pamungkas — Semua Album", t);
      addToAlbum(t.album || "Pamungkas Singles", t);
    }

    return Array.from(map.entries()).map(([name, tracks]) => ({
      name,
      tracks,
      cover: tracks[0]?.coverUrl || DEFAULT_COVER_IMAGE,
      artist: tracks[0]?.artist || "Various Artists",
    }));
  }, [localTracks, savedTracks, allKnownTracks]);

  const artistGroups = useMemo(() => {
    const map = new Map<string, Track[]>();
    for (const t of [...localTracks, ...savedTracks]) {
      const key = t.artist || "Unknown Artist";
      const arr = map.get(key) ?? [];
      if (!arr.some((x) => x.id === t.id)) arr.push(t);
      map.set(key, arr);
    }
    return Array.from(map.entries()).map(([name, tracks]) => ({
      name,
      tracks,
      cover: tracks[0]?.coverUrl || DEFAULT_COVER_IMAGE,
    }));
  }, [localTracks, savedTracks]);

  const FILTERS: LibraryFilter[] = ["Playlist", "Album", "Artis", "File Offline"];
  const q = searchText.trim().toLowerCase();

  // Drilldown view inside a specific collection
  if (activeCollection) {
    let title = "";
    let subtitle = "";
    let tracks: Track[] = [];
    let isPlaylistId: string | undefined;
    let isOfflineCollection = false;
    let headerAccent = "#27272E";
    let coverArt: string | null = null;
    let badgeLabel = "Playlist";

    if (activeCollection.kind === "favorites") {
      title = "Lagu yang Disukai";
      subtitle = `${profile.username} · ${savedTracks.length} lagu`;
      tracks = savedTracks;
      headerAccent = "#7F1D1D";
    } else if (activeCollection.kind === "offline") {
      title = "File Musik Offline";
      subtitle = `${profile.username} · ${localTracks.length} lagu tersimpan di perangkat`;
      tracks = localTracks;
      isOfflineCollection = true;
      badgeLabel = "Penyimpanan Lokal";
      headerAccent = "#7C2D12";
    } else if (activeCollection.kind === "playlist") {
      const pl = playlists.find((p) => p.id === activeCollection.id);
      title = pl?.name || "Playlist";
      if (pl) {
        const fromIds = pl.trackIds
          .map(
            (id) =>
              allKnownTracks.find((t) => t.id === id) ||
              pl.cachedTracks?.find((t) => t.id === id)
          )
          .filter((t): t is Track => Boolean(t));
        tracks = fromIds.length > 0 ? fromIds : pl.cachedTracks || [];
      }
      subtitle = pl?.description
        ? `${pl.description} · ${tracks.length} lagu`
        : `${profile.username} · ${tracks.length} lagu`;
      isPlaylistId = pl?.id;
      headerAccent = pl?.colorHex || "#4E1B2B";
      coverArt = applyCoverQuality(pl?.coverUrl || tracks[0]?.coverUrl, dataSaverCovers) || null;
    } else if (activeCollection.kind === "album") {
      const group = albumGroups.find((a) => a.name === activeCollection.name);
      title = activeCollection.name;
      tracks = group?.tracks || [];
      subtitle = `${group?.artist || ""} · ${tracks.length} lagu`;
      badgeLabel = "Album";
      coverArt = applyCoverQuality(group?.cover, dataSaverCovers) || null;
    } else if (activeCollection.kind === "artist") {
      const group = artistGroups.find((a) => a.name === activeCollection.name);
      title = activeCollection.name;
      tracks = group?.tracks || [];
      subtitle = `${tracks.length} lagu tersimpan`;
      badgeLabel = "Artis";
      coverArt = applyCoverQuality(group?.cover, dataSaverCovers) || null;
    }

    const totalSec = tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
    const totalMin = Math.round(totalSec / 60);

    const availableLetters = new Set<string>();
    const firstIndexByLetter = new Map<string, number>();
    tracks.forEach((t, idx) => {
      const letter = getTrackIndexLetter(t.title);
      availableLetters.add(letter);
      if (!firstIndexByLetter.has(letter)) firstIndexByLetter.set(letter, idx);
    });

    const handleJumpToLetter = (letter: string) => {
      const idx = firstIndexByLetter.get(letter);
      if (idx === undefined) return;
      collectionRowRefs.current.get(idx)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    };

    return (
      <div className="sonus-fade-in space-y-5 pb-10">
        <div
          style={{
            background: `radial-gradient(circle at 50% 0%, ${headerAccent}CC 0%, #18181C 62%, #09090B 100%)`,
          }}
          className="rounded-3xl border border-white/[0.08] px-4 py-5 sm:px-8 sm:py-7"
        >
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActiveCollection(null)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#09090B]/50 backdrop-blur-md px-3.5 py-1.5 text-xs font-bold text-neutral-100 hover:bg-[#09090B]/75 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali ke Koleksi</span>
            </button>

            {isPlaylistId && (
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

          <div className="mt-4 flex flex-col items-center text-center">
            {activeCollection.kind === "favorites" ? (
              <div className="flex aspect-square w-48 sm:w-60 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF6B35] to-[#F43F5E] shadow-[0_24px_60px_rgba(244,63,94,0.35)]">
                <Heart className="h-16 w-16 fill-white text-white" />
              </div>
            ) : activeCollection.kind === "offline" ? (
              <div className="flex aspect-square w-48 sm:w-60 items-center justify-center rounded-2xl bg-[#FF6B35]/20 border border-[#FF6B35]/40 shadow-[0_24px_60px_rgba(0,0,0,0.6)]">
                <Library className="h-16 w-16 text-[#FF6B35]" />
              </div>
            ) : coverArt ? (
              <div className="group relative aspect-square w-48 sm:w-60 overflow-hidden rounded-2xl bg-[#242429] shadow-[0_24px_60px_rgba(0,0,0,0.65)] ring-1 ring-white/10">
                <img
                  src={coverArt}
                  alt={title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                {isPlaylistId && (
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
            ) : (
              <div className="group relative flex aspect-square w-48 sm:w-60 items-center justify-center rounded-2xl bg-[#242429] shadow-[0_24px_60px_rgba(0,0,0,0.65)] ring-1 ring-white/10">
                <ListMusic className="h-16 w-16 text-neutral-400" />
                {isPlaylistId && (
                  <button
                    type="button"
                    onClick={() => setShowCoverModal(true)}
                    aria-label="Ubah gambar sampul playlist"
                    className="absolute bottom-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-md hover:bg-[#FF6B35]"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}

            <div className="mt-5 max-w-xl space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF6B35]">
                {badgeLabel}
              </p>
              <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#FAFAFA] break-words">
                {title}
              </h2>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 text-xs text-neutral-300 tabular-nums">
                <img
                  src={profile.avatarUrl}
                  alt={profile.username}
                  className="h-5 w-5 rounded-full object-cover"
                />
                <span>{subtitle}</span>
                {totalMin > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#A1A1AA]">{totalMin} mnt</span>
                  </>
                )}
              </div>
            </div>

            {/* Apple Music Centered Action Row */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {tracks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => onShufflePlay(tracks)}
                    aria-label="Putar Acak"
                    title="Putar Acak"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.1] border border-white/[0.12] text-white hover:bg-white/[0.18] active:scale-95 transition"
                  >
                    <Shuffle className="h-4.5 w-4.5 text-[#FF6B35]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onPlayTrack(tracks[0], tracks)}
                    aria-label="Putar semua"
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-7 text-sm font-extrabold text-white shadow-xl shadow-[#FF6B35]/25 hover:scale-105 hover:opacity-95 active:scale-95 transition-transform"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Putar Semua</span>
                  </button>
                </>
              )}

              {isPlaylistId && (
                <button
                  type="button"
                  onClick={() => setShowCoverModal(true)}
                  aria-label="Ganti cover playlist"
                  title="Ganti Cover Playlist"
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.1] border border-white/[0.12] text-white hover:bg-white/[0.18] active:scale-95 transition"
                >
                  <Camera className="h-4.5 w-4.5 text-neutral-200" />
                </button>
              )}

              {isOfflineCollection && (
                <>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-11 items-center gap-1.5 rounded-full bg-[#18181C]/80 border border-white/[0.1] px-4 text-xs font-bold text-white hover:bg-[#242429]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#FF6B35]" />
                    <span>+ Tambah File</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleFolderPick()}
                    className="inline-flex h-11 items-center gap-1.5 rounded-full bg-[#18181C]/80 border border-white/[0.1] px-4 text-xs font-semibold text-white hover:bg-[#242429]"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-[#FF6B35]" />
                    <span>Impor Folder</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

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

        {tracks.length === 0 ? (
          <div className="rounded-2xl bg-[#18181C]/78 border border-white/[0.08] p-8 text-center">
            <p className="text-sm font-semibold text-neutral-200">Koleksi ini masih kosong</p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Tambahkan lagu dari menu opsi (•••) pada lagu mana pun.
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-1.5">
            <div className="min-w-0 flex-1 divide-y divide-white/[0.05]">
              {/* Desktop Table Column Header */}
              <div className="hidden sm:flex items-center gap-3 border-b border-white/[0.08] px-2.5 pb-2 text-[11px] font-semibold text-[#A1A1AA]">
                <span className="w-5 text-center tabular-nums">#</span>
                <span className="flex-1">Judul</span>
                <span className="hidden md:block w-36 lg:w-44">Album</span>
                <span className="hidden xl:block w-24">Sumber</span>
                <span className="w-12 text-right tabular-nums">Durasi</span>
                <span className="w-20" aria-hidden="true" />
              </div>

              {tracks.map((track, idx) => (
                <div
                  key={`col_${track.id}`}
                  ref={(el) => {
                    if (el) collectionRowRefs.current.set(idx, el);
                    else collectionRowRefs.current.delete(idx);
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
                    canDeleteLocal={track.sourceType === "local"}
                    playlistId={isPlaylistId}
                    playlists={playlists}
                    onPlay={(t) => onPlayTrack(t, tracks)}
                    onToggleFavorite={onToggleFavorite}
                    onAddToQueue={onAddToQueue}
                    onSaveOffline={onSaveOffline}
                    onDeleteLocal={onDeleteLocalTrack}
                    onAddTrackToPlaylist={onAddTrackToPlaylist}
                    onRemoveTrackFromPlaylist={onRemoveTrackFromPlaylist}
                  />
                </div>
              ))}
            </div>

            {tracks.length >= 6 && (
              <AZTrackScrubber
                availableLetters={availableLetters}
                onJumpToLetter={handleJumpToLetter}
              />
            )}
          </div>
        )}

        {isPlaylistId && (
          <PlaylistCoverModal
            isOpen={showCoverModal}
            playlistTitle={title}
            currentCoverUrl={coverArt || undefined}
            tracks={tracks}
            onSelectCover={(url) => onUpdatePlaylistCover(isPlaylistId, url)}
            onClose={() => setShowCoverModal(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-6">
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

      {/* Header: Koleksi Kamu + Search & + */}
      <div className="relative flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={profile.avatarUrl}
            alt={profile.username}
            className="h-8 w-8 rounded-full object-cover shrink-0"
          />
          <h1 className="truncate text-xl sm:text-2xl font-extrabold tracking-tight text-white">
            Koleksi Kamu
          </h1>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowInlineSearch((v) => !v);
                setSearchText("");
              }}
              aria-label="Cari di koleksi"
              className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-200 hover:bg-[#18181C]"
            >
              <Search className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setShowAddMenu((v) => !v)}
              aria-label="Buat playlist atau tambah file offline"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[#FF6B35] hover:bg-[#18181C]"
            >
              <Plus className="h-6 w-6" />
            </button>
          </div>

          {showAddMenu && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setShowAddMenu(false)} />
              <div className="absolute right-0 top-12 z-40 w-60 rounded-2xl border border-white/[0.08] bg-[#18181C]/95 backdrop-blur-xl p-1.5 shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddMenu(false);
                    setShowCreateModal(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
                >
                  <ListMusic className="h-4 w-4 text-[#FF6B35]" />
                  <span>Buat Playlist Baru</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddMenu(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
                >
                  <Upload className="h-4 w-4 text-[#FF6B35]" />
                  <span>Tambah File Audio Offline</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddMenu(false);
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

        {importProgress && (
          <p className="rounded-lg bg-[#FF6B35]/15 px-3.5 py-2 text-xs font-medium text-[#FF6B35]">
            Mengimpor {importProgress.current}/{importProgress.total}: {importProgress.fileName}
          </p>
        )}

        {showInlineSearch && (
          <div className="flex items-center gap-2 rounded-xl bg-[#18181C]/78 border border-white/[0.08] px-3 py-2 backdrop-blur-md">
            <Search className="h-4 w-4 text-[#A1A1AA]" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter playlist, album, artis, atau lagu offline..."
              className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-[#A1A1AA] focus:outline-none"
            />
            {searchText && (
              <button type="button" onClick={() => setSearchText("")}>
                <X className="h-4 w-4 text-[#A1A1AA]" />
              </button>
            )}
          </div>
        )}

        {/* Create Playlist Modal */}
        {showCreateModal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newPlaylistName.trim()) return;
              onCreatePlaylist({
                name: newPlaylistName.trim(),
                description: newPlaylistDesc.trim() || undefined,
                colorHex: newPlaylistColor,
              });
              setNewPlaylistName("");
              setNewPlaylistDesc("");
              setShowCreateModal(false);
            }}
            className="sonus-fade-in rounded-2xl border border-white/[0.08] bg-[#18181C]/90 backdrop-blur-xl p-4 space-y-3"
          >
            <p className="text-sm font-bold text-[#FAFAFA]">Buat Playlist Baru</p>
            <input
              type="text"
              autoFocus
              required
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="Nama playlist (misal: Malam Santai, House Club)..."
              className="w-full rounded-lg bg-[#09090B]/75 border border-white/[0.08] px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:ring-1 focus:ring-[#FF6B35]"
            />
            <input
              type="text"
              value={newPlaylistDesc}
              onChange={(e) => setNewPlaylistDesc(e.target.value)}
              placeholder="Deskripsi singkat (opsional)..."
              className="w-full rounded-lg bg-[#09090B]/75 border border-white/[0.08] px-3.5 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:ring-1 focus:ring-[#FF6B35]"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {["#4E1B2B", "#1E3264", "#5038A0", "#7A1F4B", "#0D7377"].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setNewPlaylistColor(hex)}
                    style={{ backgroundColor: hex }}
                    aria-label={`Pilih warna ${hex}`}
                    className={`h-6 w-6 rounded-full border-2 transition ${
                      newPlaylistColor === hex ? "border-white scale-110" : "border-transparent"
                    }`}
                  />
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-full px-4 py-1.5 text-xs font-semibold text-neutral-300 hover:text-white"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-4 py-1.5 text-xs font-bold text-white hover:opacity-95"
                >
                  Buat
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Filter Pills */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
          {filter !== "Semua" && (
            <button
              type="button"
              onClick={() => setFilter("Semua")}
              aria-label="Reset filter"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#18181C] text-neutral-200 hover:bg-[#242429] shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {FILTERS.map((f) => {
            const active = filter === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(active ? "Semua" : f)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] text-white"
                    : "border border-white/[0.08] bg-[#18181C]/78 text-white hover:bg-[#242429]"
                }`}
              >
                {f}
              </button>
            );
          })}
        </div>

      {/* Vertical Collection List (Rounded-xl Cover + Title + Type · Creator) */}
      <div className="divide-y divide-white/[0.05]">
        {(filter === "Semua" || filter === "Playlist") &&
          (!q || "lagu yang disukai".includes(q)) && (
              <button
                type="button"
                onClick={() => setActiveCollection({ kind: "favorites" })}
                className="flex w-full items-center gap-3.5 rounded-xl p-2.5 text-left transition-colors hover:bg-[#18181C]/80"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF6B35] to-[#F43F5E] shrink-0 shadow-lg shadow-[#FF6B35]/20">
                  <Heart className="h-6 w-6 fill-white text-white" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[#FAFAFA]">Lagu yang Disukai</p>
                  <p className="truncate text-xs text-[#A1A1AA]">
                    Playlist · {savedTracks.length} lagu · {profile.username}
                  </p>
                </div>
              </button>
            )}

          {(filter === "Semua" || filter === "File Offline") &&
            (!q || "file musik offline".includes(q)) && (
              <button
                type="button"
                onClick={() => setActiveCollection({ kind: "offline" })}
                className="flex w-full items-center gap-3.5 rounded-xl p-2.5 text-left transition-colors hover:bg-[#18181C]/80"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#FF6B35]/20 border border-[#FF6B35]/30 shrink-0 shadow-lg">
                  <Library className="h-6 w-6 text-[#FF6B35]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[#FAFAFA]">File Musik Offline</p>
                  <p className="truncate text-xs text-[#A1A1AA]">
                    Penyimpanan Lokal · {localTracks.length} lagu
                  </p>
                </div>
              </button>
          )}

        {(filter === "Semua" || filter === "Playlist") &&
          playlists
            .filter((pl) => !q || pl.name.toLowerCase().includes(q))
            .map((pl) => {
              const firstTrack =
                allKnownTracks.find((t) => pl.trackIds.includes(t.id)) ||
                pl.cachedTracks?.[0];
              const thumb = applyCoverQuality(pl.coverUrl || firstTrack?.coverUrl, dataSaverCovers);
              return (
                <div
                  key={pl.id}
                  className="flex items-center gap-3.5 rounded-xl p-2.5 transition-colors hover:bg-[#18181C]/80"
                >
                  <button
                    type="button"
                    onClick={() => setActiveCollection({ kind: "playlist", id: pl.id })}
                    className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={pl.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-14 w-14 rounded-xl object-cover shrink-0 bg-[#282828] shadow-lg"
                      />
                    ) : (
                      <div
                        style={pl.colorHex ? { backgroundColor: pl.colorHex } : undefined}
                        className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#282828] shrink-0 shadow-lg"
                      >
                        <ListMusic className="h-6 w-6 text-white/80" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">{pl.name}</p>
                      <p className="truncate text-xs text-neutral-400">
                        Playlist · {pl.trackIds.length} lagu · {profile.username}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePlaylist(pl.id)}
                    aria-label={`Hapus playlist ${pl.name}`}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-500 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}

        {filter === "Album" &&
          albumGroups
            .filter(
              (a) =>
                !q ||
                a.name.toLowerCase().includes(q) ||
                a.artist.toLowerCase().includes(q)
            )
            .map((album) => (
              <button
                key={`alb_${album.name}`}
                type="button"
                onClick={() => setActiveCollection({ kind: "album", name: album.name })}
                className="flex w-full items-center gap-3.5 rounded-xl p-2.5 text-left transition-colors hover:bg-[#18181C]/80"
              >
                <img
                  src={applyCoverQuality(album.cover, dataSaverCovers) || album.cover}
                  alt={album.name}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-xl object-cover shrink-0 bg-[#282828] shadow-lg"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">{album.name}</p>
                  <p className="truncate text-xs text-neutral-400">
                    Album · {album.artist} · {album.tracks.length} lagu
                  </p>
                </div>
              </button>
            ))}

        {filter === "Artis" &&
          artistGroups
            .filter((a) => !q || a.name.toLowerCase().includes(q))
            .map((artist) => (
              <button
                key={`art_${artist.name}`}
                type="button"
                onClick={() => setActiveCollection({ kind: "artist", name: artist.name })}
                className="flex w-full items-center gap-3.5 rounded-lg p-2 text-left transition-colors hover:bg-[#18181C]"
              >
                <img
                  src={artist.cover}
                  alt={artist.name}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-full object-cover shrink-0 bg-[#242429]"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">{artist.name}</p>
                  <p className="truncate text-xs text-[#A1A1AA]">
                    Artis · {artist.tracks.length} lagu tersimpan
                  </p>
                </div>
              </button>
            ))}

        {filter === "File Offline" &&
          localTracks
            .filter(
              (t) =>
                !q ||
                t.title.toLowerCase().includes(q) ||
                t.artist.toLowerCase().includes(q)
            )
            .map((track) => (
              <MemoTrackRow
                key={`lib_off_${track.id}`}
                track={track}
                isActive={track.id === currentTrackId}
                isPlaying={isPlaying}
                isFavorite={favoriteTrackIds.has(track.id)}
                isOfflineSaved
                isDownloading={false}
                canDeleteLocal
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, localTracks)}
                onToggleFavorite={onToggleFavorite}
                onAddToQueue={onAddToQueue}
                onDeleteLocal={onDeleteLocalTrack}
                onAddTrackToPlaylist={onAddTrackToPlaylist}
              />
            ))}

        {filter === "Album" && albumGroups.length === 0 && (
          <div className="flex flex-col items-center py-10 text-center text-xs text-neutral-400">
            <Disc3 className="h-8 w-8 text-neutral-600 mb-2" />
            Belum ada album tersimpan. Sukai lagu atau tambahkan file offline.
          </div>
        )}

        {filter === "Artis" && artistGroups.length === 0 && (
          <div className="flex flex-col items-center py-10 text-center text-xs text-neutral-400">
            <User className="h-8 w-8 text-neutral-600 mb-2" />
            Belum ada artis tersimpan. Sukai lagu atau tambahkan file offline.
          </div>
        )}
      </div>
    </div>
  );
};

export const LibraryView = memo(LibraryViewInner);
