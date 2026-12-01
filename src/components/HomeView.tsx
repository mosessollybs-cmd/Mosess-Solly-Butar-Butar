import React, { memo, useMemo, useState } from "react";
import {
  Disc3,
  Globe,
  Heart,
  Library,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
} from "lucide-react";
import type {
  ChartTrack,
  DynamicGenreFeedKey,
  Playlist,
  RecentPlayEntry,
  SearchMixPlaylist,
  Track,
  UserProfile,
} from "../types/music";
import { MemoTrackRow } from "./MemoTrackRow";
import { OfflineIndicator } from "./PWAInstallButton";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import { applyCoverQuality, isCleanMusicResult, upgradeArtworkToHD } from "../services/musicApi";
import moodCalmNight from "../assets/images/mood_calm_night_1795856990767.jpg";
import moodFocusStudio from "../assets/images/mood_focus_studio_1795856992049.jpg";
import moodBeatPulse from "../assets/images/mood_beat_pulse_1795856991767.jpg";

export function chartItemToTrack(item: ChartTrack): Track {
  const ytThumb = item.youtubeId
    ? `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`
    : DEFAULT_COVER_IMAGE;
  const hdCover = upgradeArtworkToHD(item.coverUrl) || ytThumb;
  return {
    id: item.id,
    youtubeId: item.youtubeId,
    title: item.title,
    artist: item.artist,
    album: item.album,
    duration: item.duration && item.duration >= 45 ? item.duration : 210,
    format: item.youtubeId ? "OFFICIAL AUDIO" : "FULL TRACK",
    coverUrl: hdCover,
    sourceType: "youtube",
    searchQuery: `${item.title} ${item.artist}`,
    downloadable: false,
    genre: item.genre,
    moodCategory: item.moodCategory,
    isExplicit: item.isExplicit,
    addedAt: Date.now(),
  };
}

type HomeFilter = "Semua" | "Musik" | "Lagu Offline" | "Hits Populer";

const DYNAMIC_GENRE_TABS: Array<{ key: DynamicGenreFeedKey; label: string }> = [
  { key: "all", label: "Semua Genre" },
  { key: "indo-hits", label: "Hits Indonesia" },
  { key: "indo-indie", label: "Indo Indie & Galau" },
  { key: "global-pop-rnb", label: "Pop & R&B Global" },
  { key: "house-music", label: "House Music" },
  { key: "phonk-electronic", label: "Phonk & Electronic" },
  { key: "chill-night", label: "Chill & Night Drive" },
  { key: "angel-gerxmvp", label: "ANGEL GERXMVP" },
];

interface HomeViewProps {
  profile: UserProfile;
  onOpenProfileDrawer: () => void;
  onOpenEQ?: () => void;
  onNavigateTab: (tab: "library" | "search" | "aidj") => void;
  onOpenMixPlaylist: (mix: SearchMixPlaylist) => void;
  onOpenLibraryCollection: (kind: "favorites" | "offline") => void;
  topHitsOriginal: ChartTrack[];
  liveGlobalCharts: ChartTrack[];
  liveIdCharts: ChartTrack[];
  isLoadingCharts: boolean;
  activeGenreFeed: DynamicGenreFeedKey;
  dynamicFeedTracks: Track[];
  isLoadingDynamicFeed: boolean;
  hasMoreDynamicFeed: boolean;
  onSelectGenreFeed: (feed: DynamicGenreFeedKey) => void;
  onRefreshDynamicFeed: () => void;
  onLoadMoreDynamicFeed: () => void;
  localTracks: Track[];
  savedTracks: Track[];
  playlists: Playlist[];
  recentEntries: RecentPlayEntry[];
  hiddenTrackIds: Set<string>;
  favoriteTrackIds: Set<string>;
  offlineTrackIds: Set<string>;
  currentTrackId?: string;
  isPlaying: boolean;
  downloadingTrackId: string | null;
  customMixCovers?: Record<string, string>;
  dataSaverCovers?: boolean;
  onPlayTrack: (track: Track, list?: Track[]) => void;
  onToggleFavorite: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onSaveOffline: (track: Track) => void;
  onHideTrack: (trackId: string) => void;
  onResetHiddenTracks: () => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
}

const HomeViewInner: React.FC<HomeViewProps> = ({
  profile,
  onOpenProfileDrawer,
  onOpenEQ,
  onNavigateTab,
  onOpenMixPlaylist,
  onOpenLibraryCollection,
  topHitsOriginal,
  liveGlobalCharts,
  liveIdCharts,
  isLoadingCharts,
  activeGenreFeed,
  dynamicFeedTracks,
  isLoadingDynamicFeed,
  hasMoreDynamicFeed,
  onSelectGenreFeed,
  onRefreshDynamicFeed,
  onLoadMoreDynamicFeed,
  localTracks,
  savedTracks,
  playlists,
  recentEntries,
  hiddenTrackIds,
  favoriteTrackIds,
  offlineTrackIds,
  currentTrackId,
  isPlaying,
  downloadingTrackId,
  customMixCovers,
  dataSaverCovers = false,
  onPlayTrack,
  onToggleFavorite,
  onAddToQueue,
  onSaveOffline,
  onHideTrack,
  onResetHiddenTracks,
  onAddTrackToPlaylist,
}) => {
  const [filter, setFilter] = useState<HomeFilter>("Semua");
  const [activeMoodHint, setActiveMoodHint] = useState<string | null>(null);

  const isCleanOfficial = (title: string, artist: string) =>
    isCleanMusicResult(title, artist);

  const curatedTracks = useMemo(
    () =>
      topHitsOriginal
        .filter((c) => !hiddenTrackIds.has(c.id) && isCleanOfficial(c.title, c.artist))
        .map(chartItemToTrack),
    [topHitsOriginal, hiddenTrackIds]
  );

  const liveReleaseTracks = useMemo(() => {
    // Lead with Official Original + ANGEL GERXMVP curated hits, then append clean live chart hits
    const curatedKeys = new Set(
      curatedTracks.map((t) => `${t.title.toLowerCase()}__${t.artist.toLowerCase()}`)
    );
    const extraCharts = [...liveGlobalCharts, ...liveIdCharts]
      .filter(
        (c) =>
          !hiddenTrackIds.has(c.id) &&
          isCleanOfficial(c.title, c.artist) &&
          !curatedKeys.has(`${c.title.toLowerCase()}__${c.artist.toLowerCase()}`)
      )
      .map(chartItemToTrack);
    return [...curatedTracks.slice(0, 10), ...extraCharts.slice(0, 6)];
  }, [liveGlobalCharts, liveIdCharts, curatedTracks, hiddenTrackIds]);

  const popBaratTracks = useMemo(
    () => curatedTracks.filter((t) => t.moodCategory === "Pop Barat"),
    [curatedTracks]
  );
  const indoSantaiTracks = useMemo(
    () => curatedTracks.filter((t) => t.moodCategory === "Indo Santai"),
    [curatedTracks]
  );
  const ngeBeatTracks = useMemo(
    () => curatedTracks.filter((t) => t.moodCategory === "Nge-Beat / Workout"),
    [curatedTracks]
  );
  const malamTracks = useMemo(
    () => curatedTracks.filter((t) => t.moodCategory === "R&B & Chill"),
    [curatedTracks]
  );

  const houseMusicTracks = useMemo(
    () => curatedTracks.filter((t) => t.moodCategory === "House Music"),
    [curatedTracks]
  );
  const angelTracks = useMemo(
    () => curatedTracks.filter((t) => /gerxmvp|say3am/i.test(`${t.title} ${t.artist}`)),
    [curatedTracks]
  );

  const pamungkasTracks = useMemo(
    () => curatedTracks.filter((t) => /^pamungkas$/i.test(t.artist)),
    [curatedTracks]
  );

  const pamungkasAlbums = useMemo<SearchMixPlaylist[]>(() => {
    if (pamungkasTracks.length === 0) return [];
    const byAlbum = (re: RegExp) => pamungkasTracks.filter((t) => re.test(t.album));
    const pickCover = (mixId: string, list: Track[]) =>
      applyCoverQuality(customMixCovers?.[mixId] || list[0]?.coverUrl || DEFAULT_COVER_IMAGE, dataSaverCovers) ||
      DEFAULT_COVER_IMAGE;

    const specs: Array<{
      id: string;
      title: string;
      badgeLabel: string;
      description: string;
      colorHex: string;
      tracks: Track[];
    }> = [
      {
        id: "pamungkas_all_albums",
        title: "Semua Lagu Pamungkas",
        badgeLabel: "Koleksi Lengkap",
        description: "Seluruh lagu hits & album studio resmi Pamungkas dalam satu koleksi.",
        colorHex: "#4E1B2B",
        tracks: pamungkasTracks,
      },
      {
        id: "pamungkas_album_walk_the_talk",
        title: "Walk the Talk",
        badgeLabel: "Album Studio",
        description: "Album debut resmi Pamungkas (One Only, Kenangan Manis, Monolog, Jejak).",
        colorHex: "#6B2737",
        tracks: byAlbum(/^walk the talk$/i),
      },
      {
        id: "pamungkas_album_flying_solo",
        title: "Flying Solo",
        badgeLabel: "Album Studio",
        description: "Album studio kedua Pamungkas (To The Bone, Flying Solo, Untitled).",
        colorHex: "#1E3A5F",
        tracks: byAlbum(/^flying solo$/i),
      },
      {
        id: "pamungkas_album_solipsism",
        title: "Solipsism & 0.2",
        badgeLabel: "Album Studio",
        description: "Solipsism & Solipsism 0.2 (I Don't Wanna Be Alone, Deeper, Live Forever).",
        colorHex: "#312E81",
        tracks: byAlbum(/^solipsism/i),
      },
      {
        id: "pamungkas_album_hardcore_romance",
        title: "Hardcore Romance",
        badgeLabel: "Album Studio",
        description: "Rilisan Hardcore Romance (One Bad Day, I Love About You, Wanna Be Yours).",
        colorHex: "#7F1D1D",
        tracks: byAlbum(/^hardcore romance$/i),
      },
      {
        id: "pamungkas_album_birdy",
        title: "Birdy",
        badgeLabel: "Album Studio",
        description: "Album Birdy resmi oleh Pamungkas (Birdy, Begin Again, A Day That Feels Better).",
        colorHex: "#0F766E",
        tracks: byAlbum(/^birdy$/i),
      },
      {
        id: "pamungkas_album_singles",
        title: "Single & EP Pilihan",
        badgeLabel: "Single & EP",
        description: "Pupus, Risalah Hati, Putus, Kemarin, dan Berapa Kali Kita Akan Saling Memaafkan.",
        colorHex: "#3F3F46",
        tracks: byAlbum(/pupus|putus|kemarin|berapa kali/i),
      },
    ];

    return specs
      .filter((s) => s.tracks.length > 0)
      .map((s) => ({
        id: s.id,
        title: s.title,
        description: s.description,
        coverUrl: pickCover(s.id, s.tracks),
        creator: "Pamungkas",
        badgeLabel: s.badgeLabel,
        colorHex: s.colorHex,
        tracks: s.tracks,
      }));
  }, [pamungkasTracks, customMixCovers, dataSaverCovers]);

  // Clicking ANY shortcut opens its Playlist Detail / Library Collection (NEVER auto-plays!)
  const shortcuts = useMemo(() => {
    const pickCover = (mixId: string, fallback: string) =>
      applyCoverQuality(customMixCovers?.[mixId] || fallback, dataSaverCovers) || fallback;

    const houseCover = pickCover("home_mix_house_music", houseMusicTracks[0]?.coverUrl || moodBeatPulse);
    const angelCover = pickCover("home_mix_angel_gerxmvp", angelTracks[0]?.coverUrl || DEFAULT_COVER_IMAGE);
    const baratCover = pickCover("home_mix_pop_barat", popBaratTracks[0]?.coverUrl || DEFAULT_COVER_IMAGE);
    const indoCover = pickCover("home_mix_indo_santai", indoSantaiTracks[0]?.coverUrl || DEFAULT_COVER_IMAGE);
    const beatCover = pickCover("home_mix_nge_beat", ngeBeatTracks[0]?.coverUrl || moodBeatPulse);
    const malamCover = pickCover("home_mix_lagu_malam", malamTracks[0]?.coverUrl || moodCalmNight);

    return [
      {
        id: "liked",
        title: "Lagu yang Disukai",
        cover: applyCoverQuality(savedTracks[0]?.coverUrl, dataSaverCovers) || DEFAULT_COVER_IMAGE,
        icon: Heart,
        onClick: () => {
          onOpenLibraryCollection("favorites");
        },
      },
      {
        id: "offline",
        title: "Musik Offline",
        cover: applyCoverQuality(localTracks[0]?.coverUrl, dataSaverCovers) || moodFocusStudio,
        icon: Library,
        onClick: () => {
          onOpenLibraryCollection("offline");
        },
      },
      {
        id: "house",
        title: "House Music",
        cover: houseCover,
        icon: Disc3,
        onClick: () => {
          onOpenMixPlaylist({
            id: "home_mix_house_music",
            title: "House Music Essentials",
            description: "Deep House, Tropical House, dan Tech House pilihan resmi studio.",
            coverUrl: houseCover,
            creator: "Sonus Club",
            badgeLabel: "House Music",
            colorHex: "#0D7377",
            tracks: houseMusicTracks,
          });
        },
      },
      {
        id: "angel",
        title: "ANGEL GERXMVP Mix",
        cover: angelCover,
        icon: Sparkles,
        onClick: () => {
          onOpenMixPlaylist({
            id: "home_mix_angel_gerxmvp",
            title: "This Is GERXMVP",
            description: "Katalog lengkap ANGEL, Sigilkrush, VORTEXX, dan kolaborasi resmi GERXMVP.",
            coverUrl: angelCover,
            creator: "Sonus Kurasi",
            badgeLabel: "Playlist Artis",
            colorHex: "#4E1B2B",
            tracks: angelTracks,
          });
        },
      },
      {
        id: "barat",
        title: "Top Hits Barat",
        cover: baratCover,
        icon: Globe,
        onClick: () => {
          onOpenMixPlaylist({
            id: "home_mix_pop_barat",
            title: "Top Hits Barat",
            description: "Rilisan Pop & Global populer resmi sesuai tangga lagu Spotify.",
            coverUrl: baratCover,
            creator: "Sonus Global",
            badgeLabel: "Playlist Kurasi",
            colorHex: "#7A1F4B",
            tracks: popBaratTracks,
          });
        },
      },
      {
        id: "indo",
        title: "Indo Santai",
        cover: indoCover,
        icon: Disc3,
        onClick: () => {
          onOpenMixPlaylist({
            id: "home_mix_indo_santai",
            title: "Indo Santai",
            description: "Hits Indonesia dan indie pilihan dari Pamungkas, Tulus, Hindia, hingga Bernadya.",
            coverUrl: indoCover,
            creator: "Sonus Indonesia",
            badgeLabel: "Playlist Kurasi",
            colorHex: "#006450",
            tracks: indoSantaiTracks,
          });
        },
      },
      {
        id: "beat",
        title: "Nge-Beat Lari",
        cover: beatCover,
        icon: Sparkles,
        onClick: () => {
          onOpenMixPlaylist({
            id: "home_mix_nge_beat",
            title: "Nge-Beat & Phonk Workout",
            description: "Trek berenergi tinggi untuk olahraga, lari, dan night drive.",
            coverUrl: beatCover,
            creator: "Sonus Workout",
            badgeLabel: "Mix Energi",
            colorHex: "#1E3A2F",
            tracks: ngeBeatTracks,
          });
        },
      },
      {
        id: "malam",
        title: "Lagu Malam",
        cover: malamCover,
        icon: Disc3,
        onClick: () => {
          onOpenMixPlaylist({
            id: "home_mix_lagu_malam",
            title: "Lagu Malam & R&B Chill",
            description: "R&B lembut dan nuansa malam tenang dari SZA, NIKI, Frank Ocean, hingga keshi.",
            coverUrl: malamCover,
            creator: "Sonus Malam",
            badgeLabel: "Chill Mix",
            colorHex: "#1E3264",
            tracks: malamTracks,
          });
        },
      },
      ...(pamungkasAlbums[0]
        ? [
            {
              id: "pamungkas_all",
              title: "Pamungkas · Semua Album",
              cover: pamungkasAlbums[0].coverUrl,
              icon: Disc3,
              onClick: () => {
                onOpenMixPlaylist(pamungkasAlbums[0]);
              },
            },
          ]
        : []),
    ];
  }, [
    savedTracks,
    localTracks,
    houseMusicTracks,
    angelTracks,
    popBaratTracks,
    indoSantaiTracks,
    ngeBeatTracks,
    malamTracks,
    pamungkasAlbums,
    customMixCovers,
    dataSaverCovers,
    onOpenLibraryCollection,
    onOpenMixPlaylist,
  ]);

  const visibleReleaseList = useMemo(() => {
    if (filter === "Lagu Offline") return localTracks;
    if (filter === "Hits Populer") return curatedTracks.slice(0, 24);
    const filteredDynamic = dynamicFeedTracks.filter((t) => !hiddenTrackIds.has(t.id));
    if (filteredDynamic.length > 0) return filteredDynamic;
    return liveReleaseTracks;
  }, [filter, localTracks, curatedTracks, dynamicFeedTracks, hiddenTrackIds, liveReleaseTracks]);

  const recommendedList = useMemo(() => {
    if (filter === "Lagu Offline") return localTracks.slice(0, 20);
    if (activeMoodHint === "Top Hits Barat") return popBaratTracks;
    if (activeMoodHint === "Indo Santai") return indoSantaiTracks;
    if (activeMoodHint === "Nge-Beat Lari") return ngeBeatTracks;
    if (activeMoodHint === "Lagu Malam") return malamTracks;
    return curatedTracks.slice(0, 24);
  }, [
    filter,
    localTracks,
    activeMoodHint,
    popBaratTracks,
    indoSantaiTracks,
    ngeBeatTracks,
    malamTracks,
    curatedTracks,
  ]);

  const recentTracksList = useMemo(() => {
    const history = recentEntries.map((r) => r.track).filter((t) => !hiddenTrackIds.has(t.id));
    if (history.length > 0) return history.slice(0, 12);
    return curatedTracks.slice(24, 42);
  }, [recentEntries, hiddenTrackIds, curatedTracks]);

  const FILTERS: HomeFilter[] = ["Semua", "Musik", "Lagu Offline", "Hits Populer"];

  const heroShowcaseTracks = useMemo(
    () => (curatedTracks.length > 0 ? curatedTracks : liveReleaseTracks).slice(0, 3),
    [curatedTracks, liveReleaseTracks]
  );

  return (
    <div className="sonus-view-enter space-y-5 pb-6">
      {/* Top Filter Bar: Avatar + Filter Chips + Mobile 1-Tap EQ (First Fold on Mobile!) */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenProfileDrawer}
          aria-label="Buka panel profil"
          className="lg:hidden h-9 w-9 overflow-hidden rounded-full border border-white/15 shrink-0 hover:scale-105 transition-transform"
        >
          <img
            src={profile.avatarUrl}
            alt={profile.username}
            className="h-full w-full object-cover"
          />
        </button>

        <div className="no-scrollbar flex flex-1 items-center gap-2 overflow-x-auto">
          {FILTERS.map((f) => {
            const active = filter === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setFilter(f);
                  setActiveMoodHint(null);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] text-white shadow-sm shadow-[#FF6B35]/20"
                    : "border border-white/[0.08] bg-[#18181C]/78 text-white backdrop-blur-md hover:bg-[#242429]"
                }`}
              >
                {f}
              </button>
            );
          })}
        </div>

        {onOpenEQ && (
          <button
            type="button"
            onClick={onOpenEQ}
            aria-label="Buka 5-Band Equalizer"
            title="5-Band Equalizer"
            className="lg:hidden flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.08] bg-[#18181C]/78 text-[#FF6B35] hover:bg-[#242429] shrink-0"
          >
            <Sliders className="h-4 w-4" />
          </button>
        )}

        <OfflineIndicator />
      </div>

      {/* Spotify Desktop/Tablet Featured Showcase Hero Banner (Hidden on narrow mobile so Shortcuts stay top-fold) */}
      {heroShowcaseTracks.length > 0 && (
        <section
          aria-label="Sorotan Resmi"
          className="hidden sm:block relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#2D1610] via-[#18181C]/90 to-[#09090B] p-4 md:p-5 border border-white/[0.08] backdrop-blur-xl"
        >
          <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6">
            {/* 3-Panel Studio Art Collage */}
            <div className="relative flex h-28 md:h-36 w-full md:w-[280px] xl:w-[310px] shrink-0 overflow-hidden rounded-xl bg-[#18181C] shadow-xl">
              {heroShowcaseTracks.map((item, idx) => (
                <img
                  key={`hero_art_${item.id}_${idx}`}
                  src={item.coverUrl || DEFAULT_COVER_IMAGE}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                  }}
                  className="h-full w-1/3 object-cover border-r border-black/30 last:border-r-0"
                />
              ))}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090B]/80 via-[#09090B]/15 to-transparent flex items-end p-2.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-white">
                  Hits Original Pilihan
                </p>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2 text-xs text-neutral-300">
                <img
                  src={profile.avatarUrl}
                  alt={profile.username}
                  className="h-5 w-5 rounded-full object-cover"
                />
                <span className="font-bold text-[#FAFAFA]">Sonus Studio</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#A1A1AA]">Global &amp; Indonesia</span>
              </div>

              <h1 className="text-2xl xl:text-3xl font-black tracking-tight text-[#FAFAFA]">
                Top Hits Original
              </h1>
              <p className="text-xs sm:text-sm text-neutral-300 line-clamp-2">
                {heroShowcaseTracks.map((t) => `${t.artist} - ${t.title}`).join(" · ")}
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onPlayTrack(curatedTracks[0] || liveReleaseTracks[0], curatedTracks)}
                  className="rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-5 py-2 text-xs font-extrabold text-white shadow-lg shadow-[#FF6B35]/20 hover:opacity-95 active:scale-95 sonus-smooth-transition"
                >
                  Dengarkan sekarang
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const mixed = [...curatedTracks].sort(() => Math.random() - 0.5);
                    if (mixed.length > 0) onPlayTrack(mixed[0], mixed);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#18181C]/80 border border-white/[0.08] px-4 py-2 text-xs font-bold text-[#FF6B35] hover:bg-[#242429] active:scale-95 sonus-smooth-transition"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Campur-Campur</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab("library")}
                  className="rounded-full bg-[#18181C]/80 border border-white/[0.08] px-4 py-2 text-xs font-bold text-white hover:bg-[#242429] active:scale-95 sonus-smooth-transition"
                >
                  Koleksi Kamu
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Quick Shortcut Grid (2-col Mobile, 3-4-col Tablet/Desktop) */}
      <section aria-label="Pintasan Cepat">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2">
          {shortcuts.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={sc.onClick}
              className="flex h-12 items-center gap-2.5 overflow-hidden rounded-xl bg-[#18181C]/78 border border-white/[0.08] backdrop-blur-md pr-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#242429] hover:shadow-lg"
            >
              <img
                src={sc.cover}
                alt={sc.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                }}
                className="h-12 w-12 object-cover shrink-0 bg-[#242429]"
              />
              <span className="line-clamp-2 text-xs font-bold leading-tight text-[#FAFAFA]">
                {sc.title}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Pamungkas Discography & Full Album Collection */}
      {filter !== "Lagu Offline" && pamungkasAlbums.length > 0 && (
        <section aria-label="Album Pamungkas" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold tracking-tight text-[#FAFAFA]">
              Album &amp; Koleksi Pamungkas
            </h2>
            <span className="text-[11px] font-semibold text-[#A1A1AA]">
              {pamungkasTracks.length} lagu resmi
            </span>
          </div>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 sm:overflow-visible">
            {pamungkasAlbums.map((albumMix) => (
              <button
                key={albumMix.id}
                type="button"
                onClick={() => onOpenMixPlaylist(albumMix)}
                className="group flex w-36 sm:w-auto shrink-0 flex-col rounded-2xl bg-[#18181C]/78 border border-white/[0.08] p-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#242429] hover:shadow-xl"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#242429] shadow-lg ring-1 ring-white/[0.08]">
                  <img
                    src={albumMix.coverUrl}
                    alt={albumMix.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                    }}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <p className="mt-2 truncate text-xs font-bold text-[#FAFAFA]">
                  {albumMix.title}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#A1A1AA]">
                  {albumMix.tracks.length} lagu · {albumMix.badgeLabel}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Section 1: Eksplorasi Katalog Tanpa Batas & Genre Dinamis */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold tracking-tight text-white">
            {filter === "Lagu Offline"
              ? "Musik Offline di Perangkat"
              : filter === "Hits Populer"
                ? "Hits Populer Pilihan"
                : "Jelajahi Katalog Tanpa Batas"}
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            {filter !== "Lagu Offline" && filter !== "Hits Populer" && (
              <button
                type="button"
                onClick={onRefreshDynamicFeed}
                disabled={isLoadingDynamicFeed}
                title="Segarkan daftar lagu"
                className="inline-flex items-center gap-1 rounded-full bg-[#18181C]/78 border border-white/[0.08] px-3 py-1 text-[11px] font-semibold text-neutral-200 hover:bg-[#242429] hover:text-white disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isLoadingDynamicFeed ? "animate-spin text-[#FF6B35]" : ""}`}
                />
                <span>Segarkan</span>
              </button>
            )}
            {visibleReleaseList.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(visibleReleaseList[0], visibleReleaseList)}
                className="sm:hidden inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-3 py-1 text-[11px] font-bold text-white"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Putar</span>
              </button>
            )}
            {hiddenTrackIds.size > 0 && (
              <button
                type="button"
                onClick={onResetHiddenTracks}
                className="inline-flex items-center gap-1 rounded-full bg-[#18181C]/78 border border-white/[0.08] px-3 py-1 text-[11px] font-semibold text-neutral-300 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Pulihkan ({hiddenTrackIds.size})</span>
              </button>
            )}
          </div>
        </div>

        {/* Dynamic Genre Feed Selector Tabs */}
        {filter !== "Lagu Offline" && filter !== "Hits Populer" && (
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
            {DYNAMIC_GENRE_TABS.map((tab) => {
              const active = activeGenreFeed === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onSelectGenreFeed(tab.key)}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-[#FF6B35]/20 text-[#FF6B35] border border-[#FF6B35]/50"
                      : "bg-[#18181C]/78 text-neutral-300 border border-white/[0.08] hover:bg-[#242429] hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {(isLoadingCharts || isLoadingDynamicFeed) && visibleReleaseList.length === 0 ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-14 rounded-lg bg-[#18181C]" />
            ))}
          </div>
        ) : visibleReleaseList.length === 0 ? (
          <div className="rounded-xl bg-[#18181C]/78 border border-white/[0.08] p-5 text-center backdrop-blur-md">
            <p className="text-sm font-semibold text-neutral-200">
              {filter === "Lagu Offline"
                ? "Belum ada file audio lokal di perangkat"
                : "Daftar lagu belum tersedia"}
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              {filter === "Lagu Offline"
                ? "Buka tab Koleksi Kamu atau Cari untuk menambahkan file .mp3, .m4a, atau .flac."
                : "Periksa koneksi internet atau coba pilih genre lain."}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="space-y-0.5">
              {visibleReleaseList.map((track, idx) => (
                <MemoTrackRow
                  key={`rel_${track.id}`}
                  track={track}
                  rank={idx + 1}
                  isActive={track.id === currentTrackId}
                  isPlaying={isPlaying}
                  isFavorite={favoriteTrackIds.has(track.id)}
                  isOfflineSaved={offlineTrackIds.has(`local_dl_${track.id}`)}
                  isDownloading={downloadingTrackId === track.id}
                  allowHide={track.sourceType !== "local"}
                  canDeleteLocal={track.sourceType === "local"}
                  playlists={playlists}
                  onPlay={(t) => onPlayTrack(t, visibleReleaseList)}
                  onToggleFavorite={onToggleFavorite}
                  onAddToQueue={onAddToQueue}
                  onSaveOffline={onSaveOffline}
                  onHideTrack={onHideTrack}
                  onAddTrackToPlaylist={onAddTrackToPlaylist}
                />
              ))}
            </div>

            {filter !== "Lagu Offline" && filter !== "Hits Populer" && hasMoreDynamicFeed && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={onLoadMoreDynamicFeed}
                  disabled={isLoadingDynamicFeed}
                  className="inline-flex items-center gap-2 rounded-full bg-[#18181C]/78 border border-white/[0.08] px-5 py-2 text-xs font-bold text-white hover:bg-[#FF6B35] hover:border-[#FF6B35] transition-colors disabled:opacity-60"
                >
                  {isLoadingDynamicFeed ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Memuat lebih banyak lagu...</span>
                    </>
                  ) : (
                    <span>Muat Lebih Banyak ({visibleReleaseList.length} lagu dimuat)</span>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 2: Direkomendasikan Untukmu */}
      {recommendedList.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold tracking-tight text-[#FAFAFA]">
              {activeMoodHint
                ? `Direkomendasikan · ${activeMoodHint}`
                : "Direkomendasikan Untukmu"}
            </h2>
            {activeMoodHint && (
              <button
                type="button"
                onClick={() => setActiveMoodHint(null)}
                className="text-xs font-semibold text-[#FF6B35] hover:underline"
              >
                Lihat Semua
              </button>
            )}
          </div>
          <div className="space-y-0.5">
            {recommendedList.map((track) => (
              <MemoTrackRow
                key={`rec_${track.id}`}
                track={track}
                isActive={track.id === currentTrackId}
                isPlaying={isPlaying}
                isFavorite={favoriteTrackIds.has(track.id)}
                isOfflineSaved={offlineTrackIds.has(`local_dl_${track.id}`)}
                isDownloading={downloadingTrackId === track.id}
                allowHide={track.sourceType !== "local"}
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, recommendedList)}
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

      {/* Section 3: Sering Kamu Putar Baru-Baru Ini */}
      {recentTracksList.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold tracking-tight text-[#FAFAFA]">
            {recentEntries.length > 0
              ? "Sering Kamu Putar Baru-Baru Ini"
              : "Hits Pilihan Hari Ini"}
          </h2>
          <div className="space-y-0.5">
            {recentTracksList.map((track) => (
              <MemoTrackRow
                key={`hist_${track.id}`}
                track={track}
                isActive={track.id === currentTrackId}
                isPlaying={isPlaying}
                isFavorite={favoriteTrackIds.has(track.id)}
                isOfflineSaved={offlineTrackIds.has(`local_dl_${track.id}`)}
                isDownloading={downloadingTrackId === track.id}
                allowHide={track.sourceType !== "local"}
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, recentTracksList)}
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
  );
};

export const HomeView = memo(HomeViewInner);
