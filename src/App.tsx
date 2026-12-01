import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  FolderPlus,
  Heart,
  Home,
  Library,
  ListMusic,
  Loader2,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Search,
  Settings,
  Sliders,
  Sparkles,
  Upload,
  User,
  X,
} from "lucide-react";
import type {
  ChartTrack,
  DynamicGenreFeedKey,
  Playlist,
  ProfileListeningStats,
  SearchMixPlaylist,
  Track,
  UserProfile,
} from "./types/music";
import {
  clearSonusLocalCaches,
  deleteLocalTrack,
  deletePlaylist,
  getAllLocalTracksMetadata,
  getAllPlaylists,
  getCustomMixCovers,
  getLikedTracksFromLocalStorage,
  getSavedOnlineTracks,
  removeSavedOnlineTrack,
  saveCustomMixCover,
  saveLikedTracksToLocalStorage,
  saveOnlineTrack,
  savePlaylist,
} from "./services/db";
import {
  DEFAULT_COVER_IMAGE,
  downloadOnlineTrackToOffline,
  importAudioFiles,
} from "./services/trackImporter";
import {
  applyCoverQuality,
  curatedChartToTrack,
  deduplicateTracks,
  discoverDynamicFeed,
  fetchAngelAndTrendingShowcase,
  fetchHomePopularTracks,
  hydrateMissingHDArtwork,
  searchFullTracks,
} from "./services/musicApi";
import {
  compressAvatarImageFile,
  getAllProfiles,
  getPersistedActiveProfile,
  getProfileHiddenTrackIds,
  getProfileListeningStats,
  logoutCurrentSession,
  recordProfileTrackPlay,
  saveProfileHiddenTrackIds,
  updateUserProfile,
} from "./services/authProfile";
import { INITIAL_TOP_HITS_CHART } from "./data/officialHits";
import { useAuraPlayer, type PlayTrackOptions } from "./hooks/useAuraPlayer";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import { ProfileAuthModal } from "./components/ProfileAuthModal";
import { HomeView, chartItemToTrack } from "./components/HomeView";
import { SearchView } from "./components/SearchView";
import { LibraryView, type ActiveCollection } from "./components/LibraryView";
import { PlaylistDetailView } from "./components/PlaylistDetailView";
import { AIDJView } from "./components/AIDJView";
import { ProfileSideDrawer } from "./components/ProfileSideDrawer";
import { MobileBottomNav, type AppTabId } from "./components/MobileBottomNav";
import { DesktopPlayerBar } from "./components/DesktopPlayerBar";
import {
  DesktopNowPlayingSidebar,
  type RightSidebarTab,
} from "./components/DesktopNowPlayingSidebar";
import {
  FullScreenPlayerModal,
  type FullPlayerPanelTab,
} from "./components/FullScreenPlayerModal";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { SonusLogo } from "./components/SonusLogo";

const EMPTY_STATS: ProfileListeningStats = {
  totalPlays: 0,
  recentTracks: [],
};

const RECENT_SEARCH_PREFIX = "aura_sound_recent_searches_v1_";

function loadRecentSearches(profileId?: string): string[] {
  if (!profileId) return [];
  try {
    const raw = localStorage.getItem(`${RECENT_SEARCH_PREFIX}${profileId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string").slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(profileId: string, query: string): string[] {
  const clean = query.trim();
  if (!clean) return loadRecentSearches(profileId);
  const existing = loadRecentSearches(profileId).filter(
    (item) => item.toLowerCase() !== clean.toLowerCase()
  );
  const next = [clean, ...existing].slice(0, 8);
  try {
    localStorage.setItem(`${RECENT_SEARCH_PREFIX}${profileId}`, JSON.stringify(next));
  } catch {
    // ignore storage quota
  }
  return next;
}

export default function App() {
  // Permanent Auto-Login: hydrate active session synchronously from localStorage
  const [activeProfile, setActiveProfile] = useState<UserProfile | null>(() =>
    getPersistedActiveProfile()
  );
  const [knownProfiles, setKnownProfiles] = useState<UserProfile[]>(() =>
    getAllProfiles()
  );

  const [listeningStats, setListeningStats] = useState<ProfileListeningStats>(() =>
    activeProfile ? getProfileListeningStats(activeProfile.id) : EMPTY_STATS
  );

  const handleTrackStarted = useCallback(
    (track: Track) => {
      if (!activeProfile) return;
      const updated = recordProfileTrackPlay(activeProfile.id, track);
      setListeningStats(updated);
    },
    [activeProfile]
  );

  const player = useAuraPlayer(activeProfile?.id, handleTrackStarted);
  const {
    currentTrack,
    queue,
    queueIndex,
    playHistory,
    isPlaying,
    isUsingIframe,
    audioMode,
    audioStatusReason,
    duration,
    isLoadingTrack,
    ambientColor,
    ambientPalette,
    settings,
    sleepRemaining,
    sleepAtTrackEnd,
    campurMode,
    analyserRef,
    ytContainerRef,
    subscribeTime,
    playTrack,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    addToQueue,
    removeFromQueue,
    reorderQueue,
    clearPlayHistory,
    setQueueTracks,
    setVolume,
    toggleShuffle,
    cycleRepeatMode,
    toggleCampurMode,
    setEQPreset,
    setEQBand,
    toggleBassBoost,
    updateSettings,
    resetDSPSettings,
    setSleepTimer,
    setSleepAtTrackEnd,
  } = player;

  const isOnline = useOnlineStatus();

  const quickFileInputRef = useRef<HTMLInputElement | null>(null);
  const quickFolderInputRef = useRef<HTMLInputElement | null>(null);
  const topAvatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const desktopSearchInputRef = useRef<HTMLInputElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const searchDropdownRef = useRef<HTMLDivElement | null>(null);
  const profileButtonRef = useRef<HTMLButtonElement | null>(null);
  const profileDropdownRef = useRef<HTMLDivElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [savedTracks, setSavedTracks] = useState<Track[]>(() =>
    getLikedTracksFromLocalStorage(activeProfile?.id)
  );
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [customMixCovers, setCustomMixCovers] = useState<Record<string, string>>(() =>
    getCustomMixCovers(activeProfile?.id)
  );
  const [hiddenTrackIds, setHiddenTrackIds] = useState<Set<string>>(new Set());

  // Start immediately with the curated catalog (including ANGEL GERXMVP), then enrich live HD art & unlimited feeds
  const [topHitsOriginal, setTopHitsOriginal] = useState<ChartTrack[]>(
    INITIAL_TOP_HITS_CHART
  );
  const [liveGlobalCharts, setLiveGlobalCharts] = useState<ChartTrack[]>([]);
  const [liveIdCharts, setLiveIdCharts] = useState<ChartTrack[]>([]);
  const [isLoadingCharts, setIsLoadingCharts] = useState<boolean>(false);

  const [activeGenreFeed, setActiveGenreFeed] = useState<DynamicGenreFeedKey>("all");
  const [dynamicFeedTracks, setDynamicFeedTracks] = useState<Track[]>(() =>
    INITIAL_TOP_HITS_CHART.slice(0, 28).map(curatedChartToTrack)
  );
  const [dynamicFeedPage, setDynamicFeedPage] = useState<number>(0);
  const [isLoadingDynamicFeed, setIsLoadingDynamicFeed] = useState<boolean>(false);
  const [hasMoreDynamicFeed, setHasMoreDynamicFeed] = useState<boolean>(true);

  const [initialShowcaseTracks, setInitialShowcaseTracks] = useState<Track[]>(() =>
    INITIAL_TOP_HITS_CHART.filter((item) =>
      /gerxmvp|say3am/i.test(`${item.title} ${item.artist}`)
    ).map(curatedChartToTrack)
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searchPage, setSearchPage] = useState<number>(0);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [isLoadingMoreSearch, setIsLoadingMoreSearch] = useState(false);
  const [hasMoreSearchResults, setHasMoreSearchResults] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadRecentSearches(activeProfile?.id)
  );
  const [desktopSearchFocused, setDesktopSearchFocused] = useState(false);

  const dynamicFeedAbortRef = useRef<AbortController | null>(null);

  const [importProgress, setImportProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<AppTabId>("home");
  const [tabHistory, setTabHistory] = useState<AppTabId[]>(["home"]);
  const [tabHistoryIdx, setTabHistoryIdx] = useState(0);
  const [activeMixPlaylist, setActiveMixPlaylist] = useState<SearchMixPlaylist | null>(null);
  const [libraryInitialCollection, setLibraryInitialCollection] =
    useState<ActiveCollection>(null);

  const [showCreatePlaylistModal, setShowCreatePlaylistModal] = useState(false);
  const [sidebarPlaylistName, setSidebarPlaylistName] = useState("");
  const [sidebarPlaylistDesc, setSidebarPlaylistDesc] = useState("");
  const [sidebarPlaylistColor, setSidebarPlaylistColor] = useState("#4E1B2B");

  const [leftSidebarExpanded, setLeftSidebarExpanded] = useState(false);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(true);
  const [rightSidebarTab, setRightSidebarTab] = useState<RightSidebarTab>("now");

  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);
  const [profileDrawerTab, setProfileDrawerTab] = useState<"overview" | "recent" | "eq" | "settings">("overview");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [searchDropdownPos, setSearchDropdownPos] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const [profileDropdownPos, setProfileDropdownPos] = useState<{
    top: number;
    right: number;
  } | null>(null);

  // Strictly FALSE on initial start: land directly on Home with compact Mini-Player
  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState(false);
  const [fullPlayerInitialTab, setFullPlayerInitialTab] =
    useState<FullPlayerPanelTab>("stage");

  const [downloadingTrackId, setDownloadingTrackId] = useState<string | null>(null);
  const [offlineNotice, setOfflineNotice] = useState<string | null>(null);

  const showToast = useCallback((message: string, durationMs = 3000) => {
    setOfflineNotice(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setOfflineNotice((prev) => (prev === message ? null : prev));
    }, durationMs);
  }, []);

  useEffect(() => {
    if (player.playbackError) {
      showToast(player.playbackError, 3200);
    }
  }, [player.playbackError, showToast]);

  const navigateTab = useCallback(
    (tab: AppTabId) => {
      setActiveMixPlaylist(null);
      if (tab !== "library") {
        setLibraryInitialCollection(null);
      }
      setActiveTab(tab);
      setTabHistory((prev) => {
        const current = prev[tabHistoryIdx];
        if (current === tab) return prev;
        const sliced = prev.slice(0, tabHistoryIdx + 1);
        const next = [...sliced, tab].slice(-12);
        setTabHistoryIdx(next.length - 1);
        return next;
      });
    },
    [tabHistoryIdx]
  );

  const handleNavBack = useCallback(() => {
    if (tabHistoryIdx <= 0) return;
    setActiveMixPlaylist(null);
    const nextIdx = tabHistoryIdx - 1;
    setTabHistoryIdx(nextIdx);
    setActiveTab(tabHistory[nextIdx]);
  }, [tabHistory, tabHistoryIdx]);

  const handleNavForward = useCallback(() => {
    if (tabHistoryIdx >= tabHistory.length - 1) return;
    setActiveMixPlaylist(null);
    const nextIdx = tabHistoryIdx + 1;
    setTabHistoryIdx(nextIdx);
    setActiveTab(tabHistory[nextIdx]);
  }, [tabHistory, tabHistoryIdx]);

  // Ctrl+K / Ctrl+L shortcut to focus search bar cleanly like Spotify Desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "l" || e.key.toLowerCase() === "k")) {
        e.preventDefault();
        desktopSearchInputRef.current?.focus();
        setDesktopSearchFocused(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const reloadLibraryData = useCallback(async () => {
    const pid = activeProfile?.id;
    const [locals, saved, pls] = await Promise.all([
      getAllLocalTracksMetadata(),
      getSavedOnlineTracks(pid),
      getAllPlaylists(pid),
    ]);
    setLocalTracks(locals);
    setSavedTracks(saved);
    setPlaylists(pls);
    return locals;
  }, [activeProfile?.id]);

  // Keep portaled desktop Quick Search dropdown anchored + auto-close on scroll/outside-click
  useLayoutEffect(() => {
    if (!desktopSearchFocused) {
      setSearchDropdownPos(null);
      return;
    }
    const updatePos = () => {
      const rect = searchBoxRef.current?.getBoundingClientRect();
      if (rect) {
        setSearchDropdownPos({
          top: rect.bottom + 8,
          left: rect.left,
          width: rect.width,
        });
      }
    };
    updatePos();
    window.addEventListener("resize", updatePos);
    return () => window.removeEventListener("resize", updatePos);
  }, [desktopSearchFocused]);

  useEffect(() => {
    if (!desktopSearchFocused) return;
    const isInsideSearch = (target: EventTarget | null) =>
      Boolean(
        target instanceof Node &&
          (searchBoxRef.current?.contains(target) || searchDropdownRef.current?.contains(target))
      );
    const onScrollOrWheel = (e: Event) => {
      if (
        targetIsInside(e.target, searchDropdownRef.current)
      ) {
        return;
      }
      setDesktopSearchFocused(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (isInsideSearch(e.target)) return;
      setDesktopSearchFocused(false);
    };
    const mainEl = mainScrollRef.current;
    mainEl?.addEventListener("scroll", onScrollOrWheel, { passive: true });
    window.addEventListener("scroll", onScrollOrWheel, { capture: true, passive: true });
    window.addEventListener("wheel", onScrollOrWheel, { capture: true, passive: true });
    window.addEventListener("touchmove", onScrollOrWheel, { capture: true, passive: true });
    window.addEventListener("pointerdown", onPointerDown, { capture: true });
    return () => {
      mainEl?.removeEventListener("scroll", onScrollOrWheel);
      window.removeEventListener("scroll", onScrollOrWheel, { capture: true });
      window.removeEventListener("wheel", onScrollOrWheel, { capture: true });
      window.removeEventListener("touchmove", onScrollOrWheel, { capture: true });
      window.removeEventListener("pointerdown", onPointerDown, { capture: true });
    };
  }, [desktopSearchFocused]);

  // Keep portaled desktop Profile Account menu anchored + auto-close on scroll/outside-click
  useLayoutEffect(() => {
    if (!accountMenuOpen) {
      setProfileDropdownPos(null);
      return;
    }
    const updatePos = () => {
      const rect = profileButtonRef.current?.getBoundingClientRect();
      if (rect) {
        setProfileDropdownPos({
          top: rect.bottom + 8,
          right: Math.max(12, window.innerWidth - rect.right),
        });
      }
    };
    updatePos();
    window.addEventListener("resize", updatePos);
    return () => window.removeEventListener("resize", updatePos);
  }, [accountMenuOpen]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const isInsideProfile = (target: EventTarget | null) =>
      Boolean(
        target instanceof Node &&
          (profileButtonRef.current?.contains(target) ||
            profileDropdownRef.current?.contains(target))
      );
    const onScrollOrWheel = (e: Event) => {
      if (targetIsInside(e.target, profileDropdownRef.current)) return;
      setAccountMenuOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (isInsideProfile(e.target)) return;
      setAccountMenuOpen(false);
    };
    const mainEl = mainScrollRef.current;
    mainEl?.addEventListener("scroll", onScrollOrWheel, { passive: true });
    window.addEventListener("scroll", onScrollOrWheel, { capture: true, passive: true });
    window.addEventListener("wheel", onScrollOrWheel, { capture: true, passive: true });
    window.addEventListener("touchmove", onScrollOrWheel, { capture: true, passive: true });
    window.addEventListener("pointerdown", onPointerDown, { capture: true });
    return () => {
      mainEl?.removeEventListener("scroll", onScrollOrWheel);
      window.removeEventListener("scroll", onScrollOrWheel, { capture: true });
      window.removeEventListener("wheel", onScrollOrWheel, { capture: true });
      window.removeEventListener("touchmove", onScrollOrWheel, { capture: true });
      window.removeEventListener("pointerdown", onPointerDown, { capture: true });
    };
  }, [accountMenuOpen]);

  function targetIsInside(target: EventTarget | null, el: HTMLElement | null): boolean {
    return Boolean(el && target instanceof Node && el.contains(target));
  }

  // Load profile-scoped library, hidden tracks, recent searches, and listening stats on login/switch
  useEffect(() => {
    if (!activeProfile) {
      setListeningStats(EMPTY_STATS);
      setRecentSearches([]);
      setSavedTracks([]);
      setCustomMixCovers({});
      return;
    }
    const storedHidden = getProfileHiddenTrackIds(activeProfile.id);
    setHiddenTrackIds(new Set(storedHidden));
    setListeningStats(getProfileListeningStats(activeProfile.id));
    setRecentSearches(loadRecentSearches(activeProfile.id));
    setSavedTracks(getLikedTracksFromLocalStorage(activeProfile.id));
    setCustomMixCovers(getCustomMixCovers(activeProfile.id));

    void reloadLibraryData().then((locals) => {
      if (locals.length > 0 && queue.length === 0 && !currentTrack) {
        setQueueTracks(locals, false);
      }
    });
  }, [activeProfile, reloadLibraryData]);

  // Real-time Home population with full-duration tracks (Audius + curated HD covers)
  useEffect(() => {
    if (!activeProfile) return;
    if (!isOnline) {
      setTopHitsOriginal((prev) => (prev.length > 0 ? prev : INITIAL_TOP_HITS_CHART));
      setIsLoadingCharts(false);
      return;
    }

    const controller = new AbortController();
    setIsLoadingCharts(true);

    fetchHomePopularTracks(controller.signal)
      .then(({ featuredHits, globalHits, indoHits }) => {
        if (controller.signal.aborted) return;
        if (featuredHits.length > 0) {
          setTopHitsOriginal(featuredHits);
          setLiveGlobalCharts(globalHits);
          setLiveIdCharts(indoHits);
          if (queue.length === 0 && !currentTrack) {
            setQueueTracks(featuredHits.slice(0, 12).map(chartItemToTrack), false);
          }
        } else {
          setTopHitsOriginal(INITIAL_TOP_HITS_CHART);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setTopHitsOriginal((prev) => (prev.length > 0 ? prev : INITIAL_TOP_HITS_CHART));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingCharts(false);
      });

    return () => {
      controller.abort();
    };
  }, [activeProfile, isOnline]);

  // Hydrate Unlimited Dynamic Feed & ANGEL GERXMVP Showcase on startup / online restore
  const loadDynamicGenrePage = useCallback(
    async (feedKey: DynamicGenreFeedKey, page: number, append: boolean) => {
      if (!isOnline) {
        setHasMoreDynamicFeed(false);
        return;
      }
      if (dynamicFeedAbortRef.current) {
        dynamicFeedAbortRef.current.abort();
      }
      const controller = new AbortController();
      dynamicFeedAbortRef.current = controller;

      setIsLoadingDynamicFeed(true);
      try {
        const { tracks, hasMore } = await discoverDynamicFeed(
          feedKey,
          page,
          28,
          controller.signal
        );
        if (controller.signal.aborted) return;
        setDynamicFeedPage(page);
        setHasMoreDynamicFeed(hasMore);
        setDynamicFeedTracks((prev) =>
          append ? deduplicateTracks([...prev, ...tracks], 500) : tracks
        );
        void hydrateMissingHDArtwork(tracks, controller.signal, 10).then((hydrated) => {
          if (controller.signal.aborted) return;
          setDynamicFeedTracks((prev) =>
            prev.map((item) => hydrated.find((h) => h.id === item.id) || item)
          );
        });
      } catch {
        // retain existing tracks cleanly
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingDynamicFeed(false);
        }
      }
    },
    [isOnline]
  );

  useEffect(() => {
    if (!activeProfile) return;
    void loadDynamicGenrePage(activeGenreFeed, 0, false);

    if (isOnline) {
      const ctrl = new AbortController();
      fetchAngelAndTrendingShowcase(ctrl.signal)
        .then((tracks) => {
          if (!ctrl.signal.aborted && tracks.length > 0) {
            setInitialShowcaseTracks(tracks);
          }
        })
        .catch(() => {});
      return () => ctrl.abort();
    }
  }, [activeProfile, isOnline, activeGenreFeed, loadDynamicGenrePage]);

  const handleSelectGenreFeed = useCallback((feed: DynamicGenreFeedKey) => {
    setActiveGenreFeed(feed);
    setDynamicFeedPage(0);
    setHasMoreDynamicFeed(true);
  }, []);

  const handleRefreshDynamicFeed = useCallback(() => {
    const nextSeedPage = (dynamicFeedPage + 1) % 12;
    void loadDynamicGenrePage(activeGenreFeed, nextSeedPage, false);
  }, [activeGenreFeed, dynamicFeedPage, loadDynamicGenrePage]);

  const handleLoadMoreDynamicFeed = useCallback(() => {
    if (isLoadingDynamicFeed) return;
    void loadDynamicGenrePage(activeGenreFeed, dynamicFeedPage + 1, true);
  }, [activeGenreFeed, dynamicFeedPage, isLoadingDynamicFeed, loadDynamicGenrePage]);

  const favoriteTrackIds = useMemo(
    () => new Set(savedTracks.map((t) => t.id)),
    [savedTracks]
  );

  const offlineTrackIds = useMemo(
    () => new Set(localTracks.map((t) => t.id)),
    [localTracks]
  );

  const allKnownTracks = useMemo(() => {
    const seen = new Map<string, Track>();
    for (const t of localTracks) seen.set(t.id, t);
    for (const t of savedTracks) if (!seen.has(t.id)) seen.set(t.id, t);
    for (const t of searchResults) if (!seen.has(t.id)) seen.set(t.id, t);
    for (const t of dynamicFeedTracks) if (!seen.has(t.id)) seen.set(t.id, t);
    for (const t of initialShowcaseTracks) if (!seen.has(t.id)) seen.set(t.id, t);
    for (const c of [...topHitsOriginal, ...liveGlobalCharts, ...liveIdCharts]) {
      if (!seen.has(c.id)) seen.set(c.id, chartItemToTrack(c));
    }
    return Array.from(seen.values());
  }, [
    localTracks,
    savedTracks,
    searchResults,
    dynamicFeedTracks,
    initialShowcaseTracks,
    topHitsOriginal,
    liveGlobalCharts,
    liveIdCharts,
  ]);

  // Zero-delay instant client-side matches across local + curated + dynamic + saved tracks
  const instantSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [] as Track[];
    return allKnownTracks
      .filter(
        (t) =>
          !hiddenTrackIds.has(t.id) &&
          (t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            t.album.toLowerCase().includes(q) ||
            (t.genre && t.genre.toLowerCase().includes(q)))
      )
      .slice(0, 14);
  }, [allKnownTracks, hiddenTrackIds, searchQuery]);

  const pamungkasMixes = useMemo<SearchMixPlaylist[]>(() => {
    const pamungkasTracks = topHitsOriginal
      .filter((c) => !hiddenTrackIds.has(c.id) && /^pamungkas$/i.test(c.artist))
      .map(chartItemToTrack);
    if (pamungkasTracks.length === 0) return [];
    const pickCover = (mixId: string, list: Track[]) =>
      applyCoverQuality(
        customMixCovers[mixId] || list[0]?.coverUrl || DEFAULT_COVER_IMAGE,
        settings.dataSaverCovers
      ) || DEFAULT_COVER_IMAGE;
    const byAlbum = (re: RegExp) => pamungkasTracks.filter((t) => re.test(t.album));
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
  }, [topHitsOriginal, hiddenTrackIds, customMixCovers, settings.dataSaverCovers]);

  const dropdownMatchingPamungkasMixes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [] as SearchMixPlaylist[];
    return pamungkasMixes.filter(
      (m) =>
        "pamungkas".includes(q) ||
        q.includes("pamungkas") ||
        m.title.toLowerCase().includes(q) ||
        m.tracks.some((t) => t.title.toLowerCase().includes(q))
    );
  }, [pamungkasMixes, searchQuery]);

  const executeLiveOnlineSearch = useCallback(
    async (rawQuery: string, recordRecent = false) => {
      const q = rawQuery.trim();
      if (!q) {
        if (searchAbortRef.current) searchAbortRef.current.abort();
        setSearchResults([]);
        setSearchPage(0);
        setHasMoreSearchResults(false);
        setIsSearchingOnline(false);
        return;
      }
      if (recordRecent && activeProfile) {
        setRecentSearches(saveRecentSearch(activeProfile.id, q));
      }
      if (!isOnline) {
        if (recordRecent) showToast("Pencarian online membutuhkan koneksi internet.");
        return;
      }

      if (searchAbortRef.current) {
        searchAbortRef.current.abort();
      }
      const controller = new AbortController();
      searchAbortRef.current = controller;

      setIsSearchingOnline(true);
      setSearchPage(0);
      try {
        const tracks = await searchFullTracks(q, 65, controller.signal, 0);
        if (controller.signal.aborted) return;
        setSearchResults(tracks);
        setHasMoreSearchResults(tracks.length >= 15);
        void hydrateMissingHDArtwork(tracks, controller.signal, 12).then((hydrated) => {
          if (controller.signal.aborted) return;
          setSearchResults((prev) =>
            prev.map((item) => hydrated.find((h) => h.id === item.id) || item)
          );
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        if (recordRecent) {
          showToast(err instanceof Error ? err.message : "Pencarian lagu online gagal.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingOnline(false);
        }
      }
    },
    [activeProfile, isOnline, showToast]
  );

  const handleLoadMoreSearch = useCallback(async () => {
    const q = searchQuery.trim();
    if (!q || !isOnline || isLoadingMoreSearch) return;
    const nextPage = searchPage + 1;
    setIsLoadingMoreSearch(true);
    try {
      const more = await searchFullTracks(q, 50, undefined, nextPage);
      setSearchPage(nextPage);
      if (more.length === 0) {
        setHasMoreSearchResults(false);
      } else {
        setSearchResults((prev) => deduplicateTracks([...prev, ...more], 400));
        setHasMoreSearchResults(more.length >= 10);
      }
    } catch {
      setHasMoreSearchResults(false);
    } finally {
      setIsLoadingMoreSearch(false);
    }
  }, [searchQuery, isOnline, isLoadingMoreSearch, searchPage]);

  // Live 250ms debounced full-track multi-API Search query (or instant via Enter)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      if (searchAbortRef.current) searchAbortRef.current.abort();
      setSearchResults([]);
      setSearchPage(0);
      setHasMoreSearchResults(false);
      setIsSearchingOnline(false);
      return;
    }
    if (q.length < 2 || !isOnline) return;
    const timer = setTimeout(() => {
      void executeLiveOnlineSearch(q, false);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, isOnline, executeLiveOnlineSearch]);

  const handleSubmitSearch = useCallback(
    async (rawQuery: string) => {
      await executeLiveOnlineSearch(rawQuery, true);
    },
    [executeLiveOnlineSearch]
  );

  const handleClearSearch = useCallback(() => {
    if (searchAbortRef.current) searchAbortRef.current.abort();
    setSearchQuery("");
    setSearchResults([]);
    setSearchPage(0);
    setHasMoreSearchResults(false);
    setIsSearchingOnline(false);
  }, []);

  const handlePlayUrl = useCallback(
    async (rawUrl: string) => {
      if (!isOnline) {
        throw new Error("Memutar URL online membutuhkan koneksi internet.");
      }
      const isYoutube = /youtube\.com|youtu\.be|music\.youtube\.com/i.test(rawUrl);
      if (isYoutube) {
        try {
          const resp = await fetch(`/api/online/youtube-info?url=${encodeURIComponent(rawUrl)}`);
          if (resp.ok) {
            const track = (await resp.json()) as Track;
            await playTrack({ ...track, addedAt: Date.now() }, undefined, { smartRadio: true });
            return;
          }
        } catch {
          // fallback for static Vercel deploy
        }
        const ytMatch = rawUrl.match(/(?:v=|youtu\.be\/|shorts\/)([a-zA-Z0-9_-]{11})/);
        if (!ytMatch) throw new Error("URL YouTube tidak valid.");
        const vid = ytMatch[1];
        await playTrack(
          {
            id: `yt_${vid}`,
            youtubeId: vid,
            title: "YouTube Audio Track",
            artist: "YouTube Stream",
            album: "Direct Link",
            duration: 210,
            format: "FULL TRACK",
            coverUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            sourceType: "youtube",
            addedAt: Date.now(),
          },
          undefined,
          { smartRadio: true }
        );
        return;
      }

      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        throw new Error("Masukkan URL YouTube atau direct audio (.mp3) yang valid.");
      }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new Error("URL harus diawali https:// atau http://");
      }
      const streamTrack: Track = {
        id: `stream_${Date.now()}`,
        title: parsed.pathname.split("/").pop() || parsed.hostname,
        artist: "Direct Stream URL",
        album: parsed.hostname,
        duration: 0,
        format: "STREAM FULL",
        coverUrl: DEFAULT_COVER_IMAGE,
        streamUrl: parsed.toString(),
        sourceType: "stream",
        downloadable: true,
        addedAt: Date.now(),
      };
      await playTrack(streamTrack);
    },
    [isOnline, playTrack]
  );

  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      const added = await importAudioFiles(files, (current, total, fileName) => {
        setImportProgress({ current, total, fileName });
      });
      setImportProgress(null);
      await reloadLibraryData();

      if (added.length > 0) {
        showToast(`${added.length} lagu offline ditambahkan ke perangkat.`);
        if (!currentTrack) {
          void playTrack(added[0], added);
        }
      }

      setTimeout(() => {
        void reloadLibraryData();
      }, 2800);
    },
    [currentTrack, playTrack, reloadLibraryData, showToast]
  );

  const handleFolderPick = useCallback(async () => {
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
            if (entry.kind === "file") {
              collected.push(await entry.getFile());
            } else if (entry.kind === "directory") {
              await walk(entry);
            }
          }
        };
        await walk(dirHandle);
        if (collected.length > 0) {
          await handleImportFiles(collected);
        }
        return;
      } catch {
        // user cancelled or API unsupported, fallback to hidden input
      }
    }
    quickFolderInputRef.current?.click();
  }, [handleImportFiles]);

  const handleDeleteLocalTrack = useCallback(
    async (id: string) => {
      await deleteLocalTrack(id);
      await reloadLibraryData();
      showToast("Lagu offline dihapus dari perangkat.");
    },
    [reloadLibraryData, showToast]
  );

  const handleToggleFavorite = useCallback(
    (track: Track) => {
      if (!activeProfile) return;
      const exists = favoriteTrackIds.has(track.id);
      const nextSaved = exists
        ? savedTracks.filter((t) => t.id !== track.id)
        : [{ ...track, addedAt: Date.now() }, ...savedTracks.filter((t) => t.id !== track.id)];

      // Immediately update React state + localStorage so Liked Songs count reflects instantly
      setSavedTracks(nextSaved);
      saveLikedTracksToLocalStorage(nextSaved, activeProfile.id);

      if (exists) {
        void removeSavedOnlineTrack(track.id, activeProfile.id);
      } else {
        void saveOnlineTrack({ ...track, addedAt: Date.now() }, activeProfile.id);
      }
    },
    [activeProfile, favoriteTrackIds, savedTracks]
  );

  const handleHideTrack = useCallback(
    (trackId: string) => {
      if (!activeProfile) return;
      setHiddenTrackIds((prev) => {
        const next = new Set(prev);
        next.add(trackId);
        saveProfileHiddenTrackIds(activeProfile.id, Array.from(next));
        return next;
      });
      showToast("Lagu disembunyikan dari daftar rekomendasi.");
    },
    [activeProfile, showToast]
  );

  const handleHideAndSkip = useCallback(
    (trackId: string) => {
      handleHideTrack(trackId);
      if (currentTrack?.id === trackId) {
        nextTrack();
      }
    },
    [currentTrack?.id, handleHideTrack, nextTrack]
  );

  const handleResetHiddenTracks = useCallback(() => {
    if (!activeProfile) return;
    setHiddenTrackIds(new Set());
    saveProfileHiddenTrackIds(activeProfile.id, []);
    showToast("Semua lagu tersembunyi telah dipulihkan.");
  }, [activeProfile, showToast]);

  const handleCreatePlaylist = useCallback(
    async (params: {
      name: string;
      description?: string;
      colorHex?: string;
      coverUrl?: string;
      tracks?: Track[];
      savedMixId?: string;
    }) => {
      if (!activeProfile) return;
      const trackList = params.tracks || [];
      const pl: Playlist = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: params.name,
        description: params.description,
        colorHex: params.colorHex,
        coverUrl: params.coverUrl || trackList[0]?.coverUrl,
        savedMixId: params.savedMixId,
        trackIds: trackList.map((t) => t.id),
        cachedTracks: trackList.length > 0 ? trackList : undefined,
        createdAt: Date.now(),
        profileId: activeProfile.id,
      };
      await savePlaylist(pl, activeProfile.id);
      await reloadLibraryData();
      showToast(`Playlist "${params.name}" disimpan ke Koleksi Kamu.`);
    },
    [activeProfile, reloadLibraryData, showToast]
  );

  const handleDeletePlaylist = useCallback(
    async (id: string) => {
      await deletePlaylist(id, activeProfile?.id);
      await reloadLibraryData();
      showToast("Playlist dihapus dari Koleksi Kamu.");
    },
    [activeProfile?.id, reloadLibraryData, showToast]
  );

  const handleUpdatePlaylistCover = useCallback(
    async (playlistId: string, coverUrl: string) => {
      if (!activeProfile) return;
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;
      await savePlaylist({ ...target, coverUrl }, activeProfile.id);
      await reloadLibraryData();
      showToast("Cover playlist berhasil diperbarui.");
    },
    [activeProfile, playlists, reloadLibraryData, showToast]
  );

  const handleUpdateMixCover = useCallback(
    (mixId: string, coverUrl: string) => {
      if (!activeProfile) return;
      const next = saveCustomMixCover(mixId, coverUrl, activeProfile.id);
      setCustomMixCovers(next);
      setActiveMixPlaylist((prev) =>
        prev && prev.id === mixId ? { ...prev, coverUrl } : prev
      );
      showToast("Cover playlist berhasil diperbarui.");
    },
    [activeProfile, showToast]
  );

  const handleClearLocalCache = useCallback(async () => {
    await clearSonusLocalCaches();
    showToast("Cache lirik & artwork sementara dibersihkan.");
  }, [showToast]);

  const handleToggleSaveMix = useCallback(
    async (mix: SearchMixPlaylist) => {
      if (!activeProfile) return;
      const existing = playlists.find((p) => p.savedMixId === mix.id);
      if (existing) {
        await deletePlaylist(existing.id, activeProfile.id);
        await reloadLibraryData();
        showToast(`"${mix.title}" dihapus dari Koleksi Kamu.`);
        return;
      }
      await handleCreatePlaylist({
        name: mix.title,
        description: mix.description,
        colorHex: mix.colorHex,
        coverUrl: mix.coverUrl,
        tracks: mix.tracks,
        savedMixId: mix.id,
      });
    },
    [activeProfile, playlists, handleCreatePlaylist, reloadLibraryData, showToast]
  );

  const handleAddTrackToPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      if (!activeProfile) return;
      const target = playlists.find((p) => p.id === playlistId);
      if (!target || target.trackIds.includes(trackId)) return;
      const trackObj = allKnownTracks.find((t) => t.id === trackId);
      const nextCached = trackObj
        ? [...(target.cachedTracks || []).filter((t) => t.id !== trackId), trackObj]
        : target.cachedTracks;
      await savePlaylist(
        {
          ...target,
          trackIds: [...target.trackIds, trackId],
          cachedTracks: nextCached,
          coverUrl: target.coverUrl || trackObj?.coverUrl,
        },
        activeProfile.id
      );
      await reloadLibraryData();
      showToast(`Ditambahkan ke "${target.name}".`);
    },
    [activeProfile, allKnownTracks, playlists, reloadLibraryData, showToast]
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      if (!activeProfile) return;
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;
      await savePlaylist(
        {
          ...target,
          trackIds: target.trackIds.filter((id) => id !== trackId),
          cachedTracks: target.cachedTracks?.filter((t) => t.id !== trackId),
        },
        activeProfile.id
      );
      await reloadLibraryData();
    },
    [activeProfile, playlists, reloadLibraryData]
  );

  const handleSaveOfflineTrack = useCallback(
    async (track: Track) => {
      if (downloadingTrackId) return;
      setDownloadingTrackId(track.id);
      try {
        await downloadOnlineTrackToOffline(track);
        await reloadLibraryData();
        showToast(`"${track.title}" tersimpan ke Musik Offline Lokal.`);
        setTimeout(() => {
          void reloadLibraryData();
        }, 2800);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Gagal menyimpan lagu ke penyimpanan offline.",
          3600
        );
      } finally {
        setDownloadingTrackId(null);
      }
    },
    [downloadingTrackId, reloadLibraryData, showToast]
  );

  const handleUpdateAvatar = useCallback(
    (avatarUrl: string) => {
      if (!activeProfile) return;
      const updated = updateUserProfile(activeProfile.id, { avatarUrl });
      if (updated) {
        setActiveProfile(updated);
        setKnownProfiles(getAllProfiles());
        showToast("Foto profil berhasil diperbarui.");
      }
    },
    [activeProfile, showToast]
  );

  const handleTopAvatarFileUpload = async (file: File) => {
    try {
      const dataUrl = await compressAvatarImageFile(file);
      handleUpdateAvatar(dataUrl);
      setAccountMenuOpen(false);
    } catch {
      showToast("Format gambar tidak didukung.");
    }
  };

  const handlePlayTrack = useCallback(
    (track: Track, list?: Track[], options?: PlayTrackOptions) => {
      void playTrack(track, list, options);
    },
    [playTrack]
  );

  const handleShufflePlay = useCallback(
    (tracks: Track[]) => {
      if (tracks.length === 0) return;
      const shuffled = [...tracks].sort(() => Math.random() - 0.5);
      void playTrack(shuffled[0], shuffled);
    },
    [playTrack]
  );

  const handleOpenMixPlaylist = useCallback((mix: SearchMixPlaylist) => {
    setActiveMixPlaylist(mix);
  }, []);

  const handleOpenLibraryCollection = useCallback(
    (col: ActiveCollection) => {
      setActiveMixPlaylist(null);
      setLibraryInitialCollection(col);
      navigateTab("library");
    },
    [navigateTab]
  );

  const handleTogglePlayPause = useCallback(() => {
    void togglePlayPause();
  }, [togglePlayPause]);

  const handleOpenProfileDrawer = useCallback(() => {
    setProfileDrawerTab("overview");
    setProfileDrawerOpen(true);
  }, []);

  const handleOpenMobileEQ = useCallback(() => {
    setProfileDrawerTab("eq");
    setProfileDrawerOpen(true);
  }, []);

  const handleNavigateFromHome = useCallback(
    (tab: "library" | "search" | "aidj") => {
      navigateTab(tab);
    },
    [navigateTab]
  );

  const handleOpenFullPlayer = useCallback(() => {
    setFullPlayerInitialTab("stage");
    setIsNowPlayingOpen(true);
  }, []);

  const handleOpenFullTab = useCallback((tab: "lyrics" | "eq" | "queue") => {
    setFullPlayerInitialTab(tab);
    setIsNowPlayingOpen(true);
  }, []);

  const handleClearQueue = useCallback(() => {
    setQueueTracks([]);
  }, [setQueueTracks]);

  const handleLogoutSwitchProfile = useCallback(() => {
    logoutCurrentSession();
    setKnownProfiles(getAllProfiles());
    setActiveProfile(null);
    setAccountMenuOpen(false);
    setProfileDrawerOpen(false);
  }, []);

  // Handle PWA Home Screen shortcut query (?shortcut=campur|favorites|search) once logged in
  const shortcutHandledRef = useRef(false);
  useEffect(() => {
    if (!activeProfile || shortcutHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const shortcut = params.get("shortcut");
    if (!shortcut) return;
    shortcutHandledRef.current = true;

    if (shortcut === "favorites") {
      handleOpenLibraryCollection({ kind: "favorites" });
    } else if (shortcut === "search") {
      navigateTab("search");
    } else if (shortcut === "campur") {
      if (!campurMode) toggleCampurMode();
      const mixed = INITIAL_TOP_HITS_CHART.map(curatedChartToTrack).sort(() => Math.random() - 0.5);
      if (mixed.length > 0) {
        void playTrack(mixed[0], mixed, { smartRadio: true });
      }
    }

    try {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl || "/");
    } catch {
      // ignore history errors
    }
  }, [activeProfile, campurMode, handleOpenLibraryCollection, navigateTab, playTrack, toggleCampurMode]);

  // Permanent Auto-Login Gate: render auth screen only when no persistent session exists
  if (!activeProfile) {
    return (
      <ProfileAuthModal
        existingProfiles={knownProfiles}
        onAuthenticated={(profile) => {
          setKnownProfiles(getAllProfiles());
          setActiveProfile(profile);
        }}
      />
    );
  }

  const isCurrentFavorite = Boolean(currentTrack && favoriteTrackIds.has(currentTrack.id));
  const isCurrentOfflineSaved = Boolean(
    currentTrack && offlineTrackIds.has(`local_dl_${currentTrack.id}`)
  );

  const dropdownOnlineMatches = searchResults
    .filter((t) => !hiddenTrackIds.has(t.id))
    .slice(0, 14);
  const dropdownTracks = deduplicateTracks(
    [...instantSearchMatches, ...dropdownOnlineMatches],
    15
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#09090B] text-[#FAFAFA] lg:h-screen lg:overflow-hidden">
      {/* Hidden Quick File, Folder & Profile Photo Inputs */}
      <input
        ref={quickFileInputRef}
        type="file"
        multiple
        accept=".mp3,.m4a,.flac,.wav,.ogg,.aac,.opus,audio/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleImportFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={quickFolderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleImportFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={topAvatarFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleTopAvatarFileUpload(f);
          e.target.value = "";
        }}
      />

      {/* Persistent Off-Screen YouTube IFrame Audio Engine (200x200 bottom:-210px opacity:0.01 so browser never blocks audio) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-[210px] right-0 -z-10 h-[200px] w-[200px] overflow-hidden opacity-[0.01]"
      >
        <div ref={ytContainerRef} className="h-[200px] w-[200px]" />
      </div>

      {/* Lightweight Toast Notification */}
      {offlineNotice && (
        <div className="pointer-events-none fixed inset-x-0 top-4 lg:top-16 z-[60] flex justify-center px-4">
          <div className="rounded-full bg-[#18181C]/92 backdrop-blur-xl border border-white/[0.12] px-4 py-2 text-xs font-semibold text-[#FAFAFA] shadow-2xl">
            {offlineNotice}
          </div>
        </div>
      )}

      {/* Desktop Top Global Navigation & Instant Search Bar (Solid background, no backdrop-filter trap) */}
      <header className="relative z-40 hidden lg:flex h-14 shrink-0 items-center justify-between gap-4 bg-[#09090B] px-3 border-b border-white/[0.08]">
        {/* Left: Brand + Back/Forward Arrows */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => navigateTab("home")}
            className="flex items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-[#18181C] transition-colors"
            title="Sonus Home"
          >
            <SonusLogo
              size={30}
              showWordmark
              withSurfaceTile
              wordmarkClassName="text-sm font-black tracking-[0.06em] text-[#FAFAFA]"
            />
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={tabHistoryIdx <= 0}
              onClick={handleNavBack}
              aria-label="Halaman sebelumnya"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#18181C] border border-white/[0.08] text-neutral-300 hover:text-white disabled:opacity-35"
            >
              <ChevronLeft className="h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              disabled={tabHistoryIdx >= tabHistory.length - 1}
              onClick={handleNavForward}
              aria-label="Halaman berikutnya"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#18181C] border border-white/[0.08] text-neutral-300 hover:text-white disabled:opacity-35"
            >
              <ChevronRight className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Center: Circular Home Icon + Wide Pill Search Bar with Zero-Delay Dropdown */}
        <div className="relative flex flex-1 max-w-[560px] items-center gap-2">
          <button
            type="button"
            onClick={() => navigateTab("home")}
            aria-label="Home"
            title="Home"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/[0.08] transition-colors ${
              activeTab === "home"
                ? "bg-[#242429] text-[#FF6B35]"
                : "bg-[#18181C] text-[#A1A1AA] hover:text-white"
            }`}
          >
            <Home className="h-5 w-5" />
          </button>

          <div ref={searchBoxRef} className="relative flex-1">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setDesktopSearchFocused(false);
                navigateTab("search");
                void handleSubmitSearch(searchQuery);
              }}
              className="flex h-10 w-full items-center gap-2.5 rounded-full bg-[#18181C]/90 border border-white/[0.08] px-3.5 hover:bg-[#242429] focus-within:ring-2 focus-within:ring-[#FF6B35]/75 transition-colors"
            >
              <Search className="h-4.5 w-4.5 text-[#A1A1AA] shrink-0" />
              <input
                ref={desktopSearchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setDesktopSearchFocused(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setDesktopSearchFocused(true);
                }}
                placeholder="Apa yang ingin kamu putar?"
                className="min-w-0 flex-1 bg-transparent text-sm text-[#FAFAFA] placeholder:text-[#A1A1AA] focus:outline-none"
              />
              {isSearchingOnline && (
                <Loader2 className="h-4 w-4 animate-spin text-[#FF6B35] shrink-0" />
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Hapus kata kunci"
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <span className="hidden xl:inline rounded border border-white/15 px-1.5 py-0.5 tabular-nums text-[10px] text-[#A1A1AA]">
                Ctrl L
              </span>
            </form>

            {/* Instant Search & Recent Searches Dropdown (Portaled to document.body at z-[90] with Solid #141417) */}
            {desktopSearchFocused &&
              searchDropdownPos &&
              createPortal(
                <>
                  <div
                    className="fixed inset-0 z-[80]"
                    onClick={() => setDesktopSearchFocused(false)}
                    onWheel={() => setDesktopSearchFocused(false)}
                    onTouchMove={() => setDesktopSearchFocused(false)}
                  />
                  <div
                    ref={searchDropdownRef}
                    style={{
                      top: `${searchDropdownPos.top}px`,
                      left: `${searchDropdownPos.left}px`,
                      width: `${searchDropdownPos.width}px`,
                    }}
                    className="aura-scroll fixed z-[90] max-h-[420px] overflow-y-auto rounded-2xl border border-white/[0.14] bg-[#141417] p-3 shadow-[0_24px_64px_rgba(0,0,0,0.96)] space-y-2"
                  >
                {searchQuery.trim() ? (
                  <>
                    <div className="flex items-center justify-between px-2">
                      <span className="text-xs font-bold text-[#FAFAFA]">
                        Hasil Cepat {isSearchingOnline ? "· Mencari..." : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDesktopSearchFocused(false);
                          navigateTab("search");
                          void handleSubmitSearch(searchQuery);
                        }}
                        className="text-[11px] font-semibold text-[#FF6B35] hover:underline"
                      >
                        Lihat semua di Cari
                      </button>
                    </div>

                    {dropdownMatchingPamungkasMixes.length > 0 && (
                      <div className="space-y-1 border-b border-white/[0.08] pb-2">
                        <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#FF6B35]">
                          Album &amp; Koleksi Pamungkas
                        </p>
                        {dropdownMatchingPamungkasMixes.slice(0, 4).map((mix) => (
                          <button
                            key={`drop_mix_${mix.id}`}
                            type="button"
                            onClick={() => {
                              setDesktopSearchFocused(false);
                              handleOpenMixPlaylist(mix);
                            }}
                            className="flex w-full items-center gap-3 rounded-lg p-1.5 text-left hover:bg-white/10 transition-colors"
                          >
                            <img
                              src={mix.coverUrl}
                              alt={mix.title}
                              referrerPolicy="no-referrer"
                              className="h-10 w-10 rounded-lg object-cover bg-[#242429] shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-[#FAFAFA]">
                                {mix.title}
                              </p>
                              <p className="truncate text-xs text-[#A1A1AA]">
                                {mix.badgeLabel} · Pamungkas · {mix.tracks.length} lagu
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {dropdownTracks.length === 0 && dropdownMatchingPamungkasMixes.length === 0 ? (
                      <p className="px-2 py-4 text-center text-xs text-neutral-400">
                        {isSearchingOnline
                          ? "Mencari rekaman resmi..."
                          : "Tekan Enter untuk mencari lagu resmi online."}
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {dropdownTracks.map((tr) => {
                          const liked = favoriteTrackIds.has(tr.id);
                          const playRow = () => {
                            if (activeProfile && searchQuery.trim()) {
                              setRecentSearches(saveRecentSearch(activeProfile.id, tr.title));
                            }
                            setDesktopSearchFocused(false);
                            handlePlayTrack(tr, undefined, { smartRadio: true });
                          };
                          return (
                            <div
                              key={`top_drop_${tr.id}`}
                              className="flex w-full items-center gap-2 rounded-lg p-1.5 hover:bg-white/10 transition-colors"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-3 p-0.5">
                                <button
                                  type="button"
                                  onClick={playRow}
                                  aria-label={`Putar ${tr.title}`}
                                  className="shrink-0 rounded-lg"
                                >
                                  <img
                                    src={tr.coverUrl || DEFAULT_COVER_IMAGE}
                                    alt={tr.title}
                                    referrerPolicy="no-referrer"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                                    }}
                                    className="h-10 w-10 rounded-lg object-cover bg-[#242429]"
                                  />
                                </button>
                                <div className="min-w-0 flex-1">
                                  <button
                                    type="button"
                                    onClick={playRow}
                                    className="block max-w-full truncate text-left text-sm font-semibold text-[#FAFAFA] hover:underline"
                                  >
                                    {tr.title}
                                  </button>
                                  <div className="truncate text-xs text-[#A1A1AA]">
                                    {tr.sourceType === "local" ? "Offline" : "Lagu"} · {tr.artist}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={playRow}
                                  aria-label={`Putar ${tr.title}`}
                                  className="flex h-8 w-8 items-center justify-center rounded-full text-[#FF6B35] hover:bg-white/10 shrink-0"
                                >
                                  <Play className="h-4 w-4" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  addToQueue(tr);
                                  showToast(`"${tr.title}" ditambahkan ke antrean.`);
                                }}
                                aria-label="Tambahkan ke Antrean"
                                title="Tambahkan ke Antrean"
                                className="flex h-8 w-8 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/10 hover:text-[#FF6B35] shrink-0"
                              >
                                <ListMusic className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleFavorite(tr);
                                }}
                                aria-label={liked ? "Hapus dari favorit" : "Sukai lagu"}
                                className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-300 hover:bg-white/10 hover:text-white shrink-0"
                              >
                                {liked ? (
                                  <Heart className="h-4 w-4 fill-[#FF6B35] text-[#FF6B35]" />
                                ) : (
                                  <Plus className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <p className="px-2 text-xs font-bold text-white">
                      {recentSearches.length === 0
                        ? "Rekomendasi ANGEL GERXMVP & Populer"
                        : "Pencarian Terakhir"}
                    </p>
                    {recentSearches.length === 0 ? (
                      <div className="space-y-1">
                        {initialShowcaseTracks.slice(0, 6).map((tr) => {
                          const playSuggested = () => {
                            setDesktopSearchFocused(false);
                            handlePlayTrack(tr, undefined, { smartRadio: true });
                          };
                          return (
                            <div
                              key={`sug_${tr.id}`}
                              className="flex w-full items-center gap-3 rounded-lg p-2 hover:bg-white/10 transition-colors"
                            >
                              <button
                                type="button"
                                onClick={playSuggested}
                                aria-label={`Putar ${tr.title}`}
                                className="shrink-0 rounded-lg"
                              >
                                <img
                                  src={tr.coverUrl || DEFAULT_COVER_IMAGE}
                                  alt={tr.title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src =
                                      DEFAULT_COVER_IMAGE;
                                  }}
                                  className="h-10 w-10 rounded-lg object-cover bg-[#242429]"
                                />
                              </button>
                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={playSuggested}
                                  className="block max-w-full truncate text-left text-sm font-semibold text-[#FAFAFA] hover:underline"
                                >
                                  {tr.title}
                                </button>
                                <div className="truncate text-xs text-[#A1A1AA]">
                                  Lagu · {tr.artist}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {recentSearches.map((term) => (
                          <button
                            key={`rec_q_${term}`}
                            type="button"
                            onClick={() => {
                              setSearchQuery(term);
                              setDesktopSearchFocused(false);
                              navigateTab("search");
                              void executeLiveOnlineSearch(term, false);
                            }}
                            className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-white/10 transition-colors"
                          >
                            <Clock className="h-4 w-4 text-neutral-400 shrink-0" />
                            <span className="truncate text-sm font-medium text-white">
                              {term}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
                  </div>
                </>,
                document.body
              )}
          </div>
        </div>

        {/* Right: Sonus AI DJ + Offline Import + Profile Avatar Account Dropdown */}
        <div className="relative flex items-center gap-2 shrink-0">
          <PWAInstallButton />

          <button
            type="button"
            onClick={() => navigateTab("aidj")}
            title="Sonus AI DJ"
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
              activeTab === "aidj"
                ? "bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] text-white shadow-lg shadow-[#FF6B35]/20"
                : "bg-[#18181C] border border-white/[0.08] text-[#FAFAFA] hover:bg-[#242429]"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI DJ</span>
          </button>

          <button
            type="button"
            onClick={() => quickFileInputRef.current?.click()}
            title="Tambah File Audio Offline"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#18181C] border border-white/[0.08] px-3 py-1.5 text-xs font-semibold text-[#FAFAFA] hover:bg-[#242429] transition-colors"
          >
            <Upload className="h-3.5 w-3.5 text-[#FF6B35]" />
            <span>Impor Offline</span>
          </button>

          <button
            ref={profileButtonRef}
            type="button"
            onClick={() => setAccountMenuOpen((v) => !v)}
            aria-label="Menu Akun"
            title={activeProfile.username}
            className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 border-[#242429] hover:scale-105 hover:border-[#FF6B35] transition"
          >
            <img
              src={activeProfile.avatarUrl}
              alt={activeProfile.username}
              className="h-full w-full object-cover"
            />
          </button>

          {accountMenuOpen &&
            profileDropdownPos &&
            createPortal(
              <>
                <div
                  className="fixed inset-0 z-[80]"
                  onClick={() => setAccountMenuOpen(false)}
                  onWheel={() => setAccountMenuOpen(false)}
                  onTouchMove={() => setAccountMenuOpen(false)}
                />
                <div
                  ref={profileDropdownRef}
                  style={{
                    top: `${profileDropdownPos.top}px`,
                    right: `${profileDropdownPos.right}px`,
                  }}
                  className="fixed z-[90] w-60 rounded-2xl border border-white/[0.14] bg-[#141417] p-1.5 shadow-[0_24px_64px_rgba(0,0,0,0.96)]"
                >
                <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-3 py-2.5 mb-1">
                  <img
                    src={activeProfile.avatarUrl}
                    alt={activeProfile.username}
                    className="h-9 w-9 rounded-full object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#FAFAFA]">
                      {activeProfile.username}
                    </p>
                    <p className="text-[11px] text-[#FF6B35]">Auto-Login Aktif</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => topAvatarFileInputRef.current?.click()}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#FAFAFA] hover:bg-white/10"
                >
                  <Camera className="h-4 w-4 text-[#FF6B35]" />
                  <span>Ganti Foto Profil (Upload)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setProfileDrawerTab("overview");
                    setProfileDrawerOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#FAFAFA] hover:bg-white/10"
                >
                  <User className="h-4 w-4 text-neutral-300" />
                  <span>Profil &amp; Statistik</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setProfileDrawerTab("settings");
                    setProfileDrawerOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#FAFAFA] hover:bg-white/10"
                >
                  <Settings className="h-4 w-4 text-neutral-300" />
                  <span>Pengaturan &amp; Timer</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setRightSidebarOpen(true);
                    setRightSidebarTab("eq");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#FAFAFA] hover:bg-white/10"
                >
                  <Sliders className="h-4 w-4 text-neutral-300" />
                  <span>Equalizer &amp; DSP Audio</span>
                </button>

                <div className="my-1 border-t border-white/[0.08]" />

                <button
                  type="button"
                  onClick={handleLogoutSwitchProfile}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#F43F5E] hover:bg-[#F43F5E]/15"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Keluar / Ganti Akun</span>
                </button>
                </div>
              </>,
              document.body
            )}
        </div>
      </header>

      {/* Main 3-Column Desktop Workspace (or centered Mobile Viewport) */}
      <div className="relative z-10 flex flex-1 min-h-0 lg:gap-2 lg:px-2 lg:pt-2">
        {/* Desktop Collapsible Left Library Rail */}
        <aside
          className={`hidden lg:flex shrink-0 flex-col justify-between rounded-xl bg-[#18181C]/78 backdrop-blur-xl border border-white/[0.08] p-2.5 transition-all duration-150 ${
            leftSidebarExpanded ? "w-[255px]" : "w-[72px]"
          }`}
        >
          <div className="space-y-3">
            {/* Collapse Toggle + Plus Import */}
            <div
              className={`flex items-center ${
                leftSidebarExpanded ? "justify-between px-1" : "flex-col gap-2"
              }`}
            >
              <button
                type="button"
                onClick={() => setLeftSidebarExpanded((v) => !v)}
                title={leftSidebarExpanded ? "Perkecil Sidebar" : "Perluas Koleksi Kamu"}
                aria-label="Toggle ukuran sidebar koleksi"
                className="flex h-10 items-center gap-2 rounded-lg px-2 text-neutral-300 hover:bg-[#242429] hover:text-white"
              >
                {leftSidebarExpanded ? (
                  <PanelLeftClose className="h-5 w-5 shrink-0" />
                ) : (
                  <PanelLeftOpen className="h-5 w-5 shrink-0" />
                )}
                {leftSidebarExpanded && (
                  <span className="text-sm font-bold whitespace-nowrap">Koleksi Kamu</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowCreatePlaylistModal(true)}
                title="Buat Playlist Baru"
                aria-label="Buat Playlist Baru"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#242429] text-neutral-200 hover:bg-gradient-to-r hover:from-[#FF6B35] hover:to-[#F43F5E] hover:text-white transition-colors"
              >
                <Plus className="h-4.5 w-4.5" />
              </button>
            </div>

            {/* Library Tiles: Liked Songs + Musik Offline + Playlists */}
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => handleOpenLibraryCollection({ kind: "favorites" })}
                title="Lagu yang Disukai"
                className={`flex w-full items-center gap-3 rounded-lg p-1.5 transition-colors hover:bg-[#242429] ${
                  leftSidebarExpanded ? "justify-start" : "justify-center"
                }`}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-gradient-to-br from-[#FF6B35] to-[#F43F5E] shrink-0">
                  <Heart className="h-5 w-5 fill-white text-white" />
                </div>
                {leftSidebarExpanded && (
                  <div className="min-w-0 text-left">
                    <p className="truncate text-xs font-bold text-[#FAFAFA]">
                      Lagu yang Disukai
                    </p>
                    <p className="truncate text-[11px] text-[#A1A1AA]">
                      Playlist · {savedTracks.length} lagu
                    </p>
                  </div>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleOpenLibraryCollection({ kind: "offline" })}
                title="Musik Offline"
                className={`flex w-full items-center gap-3 rounded-lg p-1.5 transition-colors hover:bg-[#242429] ${
                  leftSidebarExpanded ? "justify-start" : "justify-center"
                }`}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#FF6B35]/20 border border-[#FF6B35]/30 shrink-0">
                  <Library className="h-5 w-5 text-[#FF6B35]" />
                </div>
                {leftSidebarExpanded && (
                  <div className="min-w-0 text-left">
                    <p className="truncate text-xs font-bold text-[#FAFAFA]">
                      Musik Offline
                    </p>
                    <p className="truncate text-[11px] text-[#A1A1AA]">
                      Lokal · {localTracks.length} lagu
                    </p>
                  </div>
                )}
              </button>

              {pamungkasMixes[0] && (
                <button
                  type="button"
                  onClick={() => handleOpenMixPlaylist(pamungkasMixes[0])}
                  title="Semua Lagu Pamungkas"
                  className={`flex w-full items-center gap-3 rounded-lg p-1.5 transition-colors hover:bg-[#242429] ${
                    leftSidebarExpanded ? "justify-start" : "justify-center"
                  }`}
                >
                  <img
                    src={pamungkasMixes[0].coverUrl}
                    alt={pamungkasMixes[0].title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 rounded-lg object-cover shrink-0 bg-[#242429]"
                  />
                  {leftSidebarExpanded && (
                    <div className="min-w-0 text-left">
                      <p className="truncate text-xs font-bold text-[#FAFAFA]">
                        Pamungkas · Semua Album
                      </p>
                      <p className="truncate text-[11px] text-[#A1A1AA]">
                        Album · {pamungkasMixes[0].tracks.length} lagu
                      </p>
                    </div>
                  )}
                </button>
              )}

              {playlists.slice(0, 8).map((pl) => {
                const firstTrack =
                  allKnownTracks.find((t) => pl.trackIds.includes(t.id)) ||
                  pl.cachedTracks?.[0];
                const thumb = pl.coverUrl || firstTrack?.coverUrl;
                return (
                  <button
                    key={`rail_pl_${pl.id}`}
                    type="button"
                    onClick={() => handleOpenLibraryCollection({ kind: "playlist", id: pl.id })}
                    title={pl.name}
                    className={`flex w-full items-center gap-3 rounded-lg p-1.5 transition-colors hover:bg-[#242429] ${
                      leftSidebarExpanded ? "justify-start" : "justify-center"
                    }`}
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={pl.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 rounded-lg object-cover shrink-0 bg-[#242429]"
                      />
                    ) : (
                      <div
                        style={pl.colorHex ? { backgroundColor: pl.colorHex } : undefined}
                        className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#242429] shrink-0"
                      >
                        <ListMusic className="h-5 w-5 text-white/80" />
                      </div>
                    )}
                    {leftSidebarExpanded && (
                      <div className="min-w-0 text-left">
                        <p className="truncate text-xs font-bold text-[#FAFAFA]">{pl.name}</p>
                        <p className="truncate text-[11px] text-[#A1A1AA]">
                          Playlist · {pl.trackIds.length} lagu
                        </p>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Folder Import Trigger */}
          <div className="border-t border-white/[0.08] pt-2.5 space-y-1.5">
            <button
              type="button"
              onClick={() => void handleFolderPick()}
              title="Impor Folder Musik"
              aria-label="Impor Folder Musik"
              className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-xs font-semibold text-neutral-300 hover:bg-[#242429] hover:text-white ${
                leftSidebarExpanded ? "justify-start" : "justify-center"
              }`}
            >
              <FolderPlus className="h-5 w-5 text-[#FF6B35] shrink-0" />
              {leftSidebarExpanded && <span className="truncate">Impor Folder</span>}
            </button>
          </div>
        </aside>

        {/* Scrollable Center Main Stage */}
        <main
          ref={mainScrollRef}
          className="aura-scroll flex-1 min-w-0 bg-[#09090B] px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-40 lg:rounded-xl lg:overflow-y-auto lg:px-6 lg:py-5"
        >
          <div className="mx-auto w-full md:max-w-3xl lg:max-w-none">
            {activeMixPlaylist ? (
              <PlaylistDetailView
                mix={activeMixPlaylist}
                playlists={playlists}
                favoriteTrackIds={favoriteTrackIds}
                offlineTrackIds={offlineTrackIds}
                currentTrackId={currentTrack?.id}
                isPlaying={isPlaying}
                downloadingTrackId={downloadingTrackId}
                customMixCovers={customMixCovers}
                dataSaverCovers={settings.dataSaverCovers}
                onBack={() => setActiveMixPlaylist(null)}
                onPlayTrack={handlePlayTrack}
                onShufflePlay={handleShufflePlay}
                onToggleSaveMix={(mix) => void handleToggleSaveMix(mix)}
                onToggleFavorite={handleToggleFavorite}
                onAddToQueue={addToQueue}
                onSaveOffline={handleSaveOfflineTrack}
                onAddTrackToPlaylist={handleAddTrackToPlaylist}
                onUpdateMixCover={handleUpdateMixCover}
              />
            ) : (
              <>
                {activeTab === "home" && (
                  <HomeView
                    profile={activeProfile}
                    onOpenProfileDrawer={handleOpenProfileDrawer}
                    onOpenEQ={handleOpenMobileEQ}
                    onNavigateTab={handleNavigateFromHome}
                    onOpenMixPlaylist={handleOpenMixPlaylist}
                    onOpenLibraryCollection={(kind) =>
                      handleOpenLibraryCollection({ kind })
                    }
                    topHitsOriginal={topHitsOriginal}
                    liveGlobalCharts={liveGlobalCharts}
                    liveIdCharts={liveIdCharts}
                    isLoadingCharts={isLoadingCharts}
                    activeGenreFeed={activeGenreFeed}
                    dynamicFeedTracks={dynamicFeedTracks}
                    isLoadingDynamicFeed={isLoadingDynamicFeed}
                    hasMoreDynamicFeed={hasMoreDynamicFeed}
                    onSelectGenreFeed={handleSelectGenreFeed}
                    onRefreshDynamicFeed={handleRefreshDynamicFeed}
                    onLoadMoreDynamicFeed={handleLoadMoreDynamicFeed}
                    localTracks={localTracks}
                    savedTracks={savedTracks}
                    playlists={playlists}
                    recentEntries={listeningStats.recentTracks}
                    hiddenTrackIds={hiddenTrackIds}
                    favoriteTrackIds={favoriteTrackIds}
                    offlineTrackIds={offlineTrackIds}
                    currentTrackId={currentTrack?.id}
                    isPlaying={isPlaying}
                    downloadingTrackId={downloadingTrackId}
                    customMixCovers={customMixCovers}
                    dataSaverCovers={settings.dataSaverCovers}
                    onPlayTrack={handlePlayTrack}
                    onToggleFavorite={handleToggleFavorite}
                    onAddToQueue={addToQueue}
                    onSaveOffline={handleSaveOfflineTrack}
                    onHideTrack={handleHideTrack}
                    onResetHiddenTracks={handleResetHiddenTracks}
                    onAddTrackToPlaylist={handleAddTrackToPlaylist}
                  />
                )}

                {activeTab === "search" && (
                  <SearchView
                    topHitsOriginal={topHitsOriginal}
                    initialShowcaseTracks={initialShowcaseTracks}
                    localTracks={localTracks}
                    playlists={playlists}
                    hiddenTrackIds={hiddenTrackIds}
                    favoriteTrackIds={favoriteTrackIds}
                    offlineTrackIds={offlineTrackIds}
                    currentTrackId={currentTrack?.id}
                    isPlaying={isPlaying}
                    downloadingTrackId={downloadingTrackId}
                    customMixCovers={customMixCovers}
                    dataSaverCovers={settings.dataSaverCovers}
                    searchQuery={searchQuery}
                    searchResults={searchResults}
                    isSearchingOnline={isSearchingOnline}
                    isLoadingMoreSearch={isLoadingMoreSearch}
                    hasMoreSearchResults={hasMoreSearchResults}
                    onSearchQueryChange={setSearchQuery}
                    onSubmitSearch={handleSubmitSearch}
                    onLoadMoreSearch={handleLoadMoreSearch}
                    onClearSearch={handleClearSearch}
                    onOpenMixPlaylist={handleOpenMixPlaylist}
                    onPlayUrl={handlePlayUrl}
                    onImportFiles={handleImportFiles}
                    onPlayTrack={handlePlayTrack}
                    onToggleFavorite={handleToggleFavorite}
                    onAddToQueue={addToQueue}
                    onSaveOffline={handleSaveOfflineTrack}
                    onHideTrack={handleHideTrack}
                    onAddTrackToPlaylist={handleAddTrackToPlaylist}
                  />
                )}

                {activeTab === "library" && (
                  <LibraryView
                    profile={activeProfile}
                    localTracks={localTracks}
                    savedTracks={savedTracks}
                    playlists={playlists}
                    allKnownTracks={allKnownTracks}
                    favoriteTrackIds={favoriteTrackIds}
                    offlineTrackIds={offlineTrackIds}
                    currentTrackId={currentTrack?.id}
                    isPlaying={isPlaying}
                    initialCollection={libraryInitialCollection}
                    downloadingTrackId={downloadingTrackId}
                    dataSaverCovers={settings.dataSaverCovers}
                    importProgress={importProgress}
                    onImportFiles={handleImportFiles}
                    onPlayTrack={handlePlayTrack}
                    onShufflePlay={handleShufflePlay}
                    onToggleFavorite={handleToggleFavorite}
                    onAddToQueue={addToQueue}
                    onSaveOffline={handleSaveOfflineTrack}
                    onDeleteLocalTrack={handleDeleteLocalTrack}
                    onCreatePlaylist={(p) => void handleCreatePlaylist(p)}
                    onDeletePlaylist={handleDeletePlaylist}
                    onUpdatePlaylistCover={(id, url) => void handleUpdatePlaylistCover(id, url)}
                    onAddTrackToPlaylist={handleAddTrackToPlaylist}
                    onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
                  />
                )}

                {activeTab === "aidj" && (
                  <AIDJView
                    localTracks={localTracks}
                    onPlayTrack={handlePlayTrack}
                    onApplyEQPreset={setEQPreset}
                  />
                )}
              </>
            )}
          </div>
        </main>

        {/* Desktop Right Now Playing Sidebar */}
        <DesktopNowPlayingSidebar
          open={rightSidebarOpen}
          activeTab={rightSidebarTab}
          onChangeTab={setRightSidebarTab}
          onClose={() => setRightSidebarOpen(false)}
          track={currentTrack}
          queue={queue}
          queueIndex={queueIndex}
          playHistory={playHistory}
          campurMode={campurMode}
          ambientColor={ambientColor}
          ambientPalette={ambientPalette}
          isPlaying={isPlaying}
          isLoading={isLoadingTrack}
          isUsingIframe={isUsingIframe}
          audioMode={audioMode}
          audioStatusReason={audioStatusReason}
          duration={duration}
          settings={settings}
          analyserRef={analyserRef}
          isFavorite={isCurrentFavorite}
          subscribeTime={subscribeTime}
          onToggleFavorite={handleToggleFavorite}
          onHideAndSkip={handleHideAndSkip}
          onOpenFullLyrics={() => handleOpenFullTab("lyrics")}
          onOpenFullPlayer={handleOpenFullPlayer}
          onSelectPreset={setEQPreset}
          onChangeBand={setEQBand}
          onToggleBassBoost={toggleBassBoost}
          onUpdateSettings={updateSettings}
          onResetDSP={resetDSPSettings}
          onToggleCampurMode={toggleCampurMode}
          onSelectQueueTrack={handlePlayTrack}
          onRemoveQueueIndex={removeFromQueue}
          onReorderQueue={reorderQueue}
          onClearQueue={handleClearQueue}
          onClearHistory={clearPlayHistory}
        />
      </div>

      {/* Desktop Symmetrical Bottom Player Bar */}
      <DesktopPlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        isLoading={isLoadingTrack}
        duration={duration}
        volume={settings.volume}
        shuffle={settings.shuffle}
        repeatMode={settings.repeatMode}
        isFavorite={isCurrentFavorite}
        subscribeTime={subscribeTime}
        onTogglePlay={handleTogglePlayPause}
        onNext={nextTrack}
        onPrev={prevTrack}
        onSeek={seekTo}
        onVolumeChange={setVolume}
        onToggleShuffle={toggleShuffle}
        onCycleRepeat={cycleRepeatMode}
        onToggleFavorite={handleToggleFavorite}
        rightSidebarOpen={rightSidebarOpen}
        onToggleRightSidebar={() => setRightSidebarOpen((v) => !v)}
        onOpenFullPlayer={handleOpenFullPlayer}
        onOpenFullTab={(tab) => {
          if (tab === "eq" || tab === "queue") {
            setRightSidebarOpen(true);
            setRightSidebarTab(tab);
          } else {
            handleOpenFullTab(tab);
          }
        }}
      />

      {/* Mobile Floating Pill Mini-Player + Translucent Bottom Navigation */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={navigateTab}
        currentTrack={currentTrack}
        ambientColor={ambientColor}
        isPlaying={isPlaying}
        isLoading={isLoadingTrack}
        isFavorite={isCurrentFavorite}
        onTogglePlay={handleTogglePlayPause}
        onNext={nextTrack}
        onToggleFavorite={handleToggleFavorite}
        onOpenFullPlayer={handleOpenFullPlayer}
      />

      {/* Profile Slide-In Side Drawer */}
      <ProfileSideDrawer
        open={profileDrawerOpen}
        initialSection={profileDrawerTab}
        onClose={() => setProfileDrawerOpen(false)}
        profile={activeProfile}
        stats={listeningStats}
        localCount={localTracks.length}
        favoriteCount={savedTracks.length}
        playlistCount={playlists.length}
        hiddenCount={hiddenTrackIds.size}
        settings={settings}
        isUsingIframe={isUsingIframe}
        campurMode={campurMode}
        sleepRemaining={sleepRemaining}
        sleepAtTrackEnd={sleepAtTrackEnd}
        onUpdateAvatar={handleUpdateAvatar}
        onSelectPreset={setEQPreset}
        onChangeBand={setEQBand}
        onToggleBassBoost={toggleBassBoost}
        onUpdateSettings={updateSettings}
        onResetDSP={resetDSPSettings}
        onToggleCampurMode={toggleCampurMode}
        onSetSleepTimer={setSleepTimer}
        onSetSleepAtTrackEnd={setSleepAtTrackEnd}
        onClearLocalCache={handleClearLocalCache}
        onPlayTrack={handlePlayTrack}
        onResetHiddenTracks={handleResetHiddenTracks}
        onLogout={handleLogoutSwitchProfile}
      />

      {/* Full-Screen Now Playing Modal (Clean Split-View) */}
      <FullScreenPlayerModal
        open={isNowPlayingOpen}
        initialTab={fullPlayerInitialTab}
        onClose={() => setIsNowPlayingOpen(false)}
        track={currentTrack}
        queue={queue}
        queueIndex={queueIndex}
        playHistory={playHistory}
        playlists={playlists}
        ambientColor={ambientColor}
        ambientPalette={ambientPalette}
        isPlaying={isPlaying}
        isLoading={isLoadingTrack}
        isUsingIframe={isUsingIframe}
        audioMode={audioMode}
        audioStatusReason={audioStatusReason}
        duration={duration}
        volume={settings.volume}
        settings={settings}
        sleepRemaining={sleepRemaining}
        sleepAtTrackEnd={sleepAtTrackEnd}
        campurMode={campurMode}
        isFavorite={isCurrentFavorite}
        isOfflineSaved={isCurrentOfflineSaved}
        isDownloadingOffline={downloadingTrackId === currentTrack?.id}
        subscribeTime={subscribeTime}
        onTogglePlay={handleTogglePlayPause}
        onNext={nextTrack}
        onPrev={prevTrack}
        onSeek={seekTo}
        onVolumeChange={setVolume}
        onToggleShuffle={toggleShuffle}
        onCycleRepeat={cycleRepeatMode}
        onToggleCampurMode={toggleCampurMode}
        onSetSleepTimer={setSleepTimer}
        onSetSleepAtTrackEnd={setSleepAtTrackEnd}
        onToggleFavorite={handleToggleFavorite}
        onAddTrackToPlaylist={handleAddTrackToPlaylist}
        onHideAndSkip={handleHideAndSkip}
        onSaveOffline={handleSaveOfflineTrack}
        onSelectPreset={setEQPreset}
        onChangeBand={setEQBand}
        onToggleBassBoost={toggleBassBoost}
        onUpdateSettings={updateSettings}
        onResetDSP={resetDSPSettings}
        onSelectQueueTrack={handlePlayTrack}
        onRemoveQueueIndex={removeFromQueue}
        onReorderQueue={reorderQueue}
        onClearQueue={handleClearQueue}
        onClearHistory={clearPlayHistory}
        onNotify={showToast}
      />

      {/* Sidebar + Create New Playlist Modal */}
      {showCreatePlaylistModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Buat Playlist Baru"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!sidebarPlaylistName.trim()) return;
              await handleCreatePlaylist({
                name: sidebarPlaylistName.trim(),
                description: sidebarPlaylistDesc.trim() || undefined,
                colorHex: sidebarPlaylistColor,
              });
              setSidebarPlaylistName("");
              setSidebarPlaylistDesc("");
              setShowCreatePlaylistModal(false);
            }}
            className="sonus-fade-in w-full max-w-sm rounded-2xl border border-white/[0.08] bg-[#18181C]/95 backdrop-blur-xl p-5 text-[#FAFAFA] shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold">Buat Playlist Baru</h3>
              <button
                type="button"
                onClick={() => setShowCreatePlaylistModal(false)}
                aria-label="Tutup"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                  Nama Playlist
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={sidebarPlaylistName}
                  onChange={(e) => setSidebarPlaylistName(e.target.value)}
                  placeholder="Misal: House Night, Malam Santai..."
                  className="w-full rounded-lg border border-white/10 bg-[#09090B] px-3.5 py-2.5 text-sm text-[#FAFAFA] placeholder:text-neutral-500 focus:border-[#FF6B35] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                  Deskripsi (Opsional)
                </label>
                <input
                  type="text"
                  value={sidebarPlaylistDesc}
                  onChange={(e) => setSidebarPlaylistDesc(e.target.value)}
                  placeholder="Kumpulan lagu favoritku..."
                  className="w-full rounded-lg border border-white/10 bg-[#09090B] px-3.5 py-2 text-xs text-[#FAFAFA] placeholder:text-neutral-500 focus:border-[#FF6B35] focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-neutral-300 mb-1.5">
                  Warna Sampul
                </span>
                <div className="flex items-center gap-2">
                  {["#4E1B2B", "#1E3264", "#5038A0", "#7A1F4B", "#0D7377"].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setSidebarPlaylistColor(hex)}
                      style={{ backgroundColor: hex }}
                      aria-label={`Pilih warna ${hex}`}
                      className={`h-7 w-7 rounded-full border-2 transition ${
                        sidebarPlaylistColor === hex
                          ? "border-white scale-110"
                          : "border-transparent"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreatePlaylistModal(false)}
                className="rounded-full px-4 py-2 text-xs font-semibold text-neutral-300 hover:text-white"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!sidebarPlaylistName.trim()}
                className="rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-5 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                Simpan Playlist
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
