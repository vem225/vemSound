import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { LogicalSize } from "@tauri-apps/api/dpi";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { EqualizerView } from "./components/EqualizerView";
import { ImportView } from "./components/ImportView";
import { LibraryView } from "./components/LibraryView";
import { MiniPlayer } from "./components/MiniPlayer";
import { NowPlaying, type LyricsState } from "./components/NowPlaying";
import { OnlineView } from "./components/OnlineView";
import { PlayerBar } from "./components/PlayerBar";
import { PlaylistsView } from "./components/PlaylistsView";
import { QueueView } from "./components/QueueView";
import { SettingsView } from "./components/SettingsView";
import { Sidebar, type ViewId } from "./components/Sidebar";
import { UpdateBanner } from "./components/UpdateBanner";
import { usePlayer } from "./hooks/usePlayer";
import { listen } from "@tauri-apps/api/event";
import { useLanguage } from "./contexts/LanguageContext";
import type { Track } from "./lib/audio";
import type { VisualizerMode, VisualizerEffects } from "./components/Visualizer";
import { parseLyrics } from "./lib/lyrics";
import { isMobileDevice } from "./lib/files";
import {
  loadCoverSources,
  loadLyricsSources,
  saveCoverSources,
  saveLyricsSources,
} from "./lib/sources";

const EMPTY_LYRICS: LyricsState = { status: "idle", lines: [], synced: false };
const IS_IMPORT_WINDOW = new URLSearchParams(window.location.search).get("import") === "1";
const VISUALIZER_KEY = "vemsound.visualizer";
const VISUALIZER_MODE_KEY = "vemsound.visualizer.mode";
const VISUALIZER_EFFECTS_KEY = "vemsound.visualizer.effects";
const LYRICS_OFFSET_KEY = "vemsound.lyrics.offset";
const DEFAULT_VISUALIZER_EFFECTS: VisualizerEffects = {
  clouds: true,
  bars: true,
  wave: true,
  particles: true,
  glow: true,
  mirror: false,
};

type LyricsResponse = { synced: string | null; plain: string | null };

export default function App() {
  const [view, setView] = useState<ViewId>("library");
  const [nowOpen, setNowOpen] = useState(false);
  const [mini, setMini] = useState(false);
  const [visualizer, setVisualizer] = useState(() => {
    try {
      return localStorage.getItem(VISUALIZER_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>(() => {
    try {
      const saved = localStorage.getItem(VISUALIZER_MODE_KEY);
      return (saved as VisualizerMode) || "bars";
    } catch {
      return "bars";
    }
  });
  const [visualizerEffects, setVisualizerEffects] = useState<VisualizerEffects>(() => {
    try {
      const saved = localStorage.getItem(VISUALIZER_EFFECTS_KEY);
      if (saved) return { ...DEFAULT_VISUALIZER_EFFECTS, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_VISUALIZER_EFFECTS;
  });
  const [lyricsOffset, setLyricsOffset] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(LYRICS_OFFSET_KEY));
      if (Number.isFinite(saved) && saved >= -10 && saved <= 10) return saved;
    } catch {
      // ignore
    }
    return 0;
  });
  const [lyricsSources, setLyricsSources] = useState<string[]>(loadLyricsSources);
  const [coverSources, setCoverSources] = useState<string[]>(loadCoverSources);
  const lyricsKey = lyricsSources.join(",");
  const coverKey = coverSources.join(",");
  const [lyrics, setLyrics] = useState<LyricsState>(EMPTY_LYRICS);
  const lyricsCache = useRef(new Map<string, LyricsState>());
  const coverTried = useRef(new Set<string>());
  const durationRef = useRef(0);
  const lastVolumeRef = useRef(0.9);

  const player = usePlayer();
  const addTracksRef = useRef(player.addTracks);
  useEffect(() => {
    addTracksRef.current = player.addTracks;
  }, [player.addTracks]);

  useEffect(() => {
    if (IS_IMPORT_WINDOW || !isTauri()) return;
    let unlisten: (() => void) | undefined;
    void listen<{ tracks?: Track[] }>("import:completed", (event) => {
      const tracks = event.payload?.tracks;
      if (tracks && tracks.length > 0) addTracksRef.current(tracks);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  // Tray menu actions: play/pause, next, previous.
  const playerRef = useRef(player);
  const viewRef = useRef(view);
  const nowOpenRef = useRef(nowOpen);
  const miniRef = useRef(mini);
  useEffect(() => {
    playerRef.current = player;
    viewRef.current = view;
    nowOpenRef.current = nowOpen;
    miniRef.current = mini;
  });

  useEffect(() => {
    if (IS_IMPORT_WINDOW || !isTauri()) return;
    let unlisten: (() => void) | undefined;
    void listen<string>("tray:action", (event) => {
      const action = event.payload;
      const current = playerRef.current;
      if (action === "play") current.togglePlay();
      else if (action === "next") current.next();
      else if (action === "prev") current.prev();
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  // Global keyboard shortcuts.
  useEffect(() => {
    if (IS_IMPORT_WINDOW) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      const current = playerRef.current;

      if (event.key === "Escape") {
        if (nowOpenRef.current) {
          event.preventDefault();
          setNowOpen(false);
        }
        return;
      }
      if (event.key === " ") {
        if (tag === "BUTTON" || tag === "A") return;
        event.preventDefault();
        current.togglePlay();
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        const max = current.duration > 0 ? current.duration : current.time + 5;
        current.seek(Math.min(max, current.time + 5));
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        current.seek(Math.max(0, current.time - 5));
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        current.setVolume(Math.min(1, current.volume + 0.05));
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        current.setVolume(Math.max(0, current.volume - 0.05));
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "m") {
        event.preventDefault();
        if (current.volume > 0) {
          lastVolumeRef.current = current.volume;
          current.setVolume(0);
        } else {
          current.setVolume(lastVolumeRef.current || 0.5);
        }
        return;
      }
      if (key === "n") {
        current.next();
        return;
      }
      if (key === "p") {
        current.prev();
        return;
      }
      if (event.key === "/") {
        event.preventDefault();
        if (viewRef.current !== "library") setView("library");
        window.setTimeout(() => window.dispatchEvent(new Event("vemsound:focus-search")), 40);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const { t } = useLanguage();
  const currentTrack = player.currentTrack;
  const trackId = currentTrack?.id ?? null;
  durationRef.current = player.duration;

  useEffect(() => {
    try {
      localStorage.setItem(VISUALIZER_KEY, visualizer ? "on" : "off");
    } catch {
      // storage may be unavailable; the toggle still works for this session
    }
  }, [visualizer]);
  useEffect(() => {
    try {
      localStorage.setItem(VISUALIZER_MODE_KEY, visualizerMode);
    } catch {
      // ignore
    }
  }, [visualizerMode]);
  useEffect(() => {
    try {
      localStorage.setItem(VISUALIZER_EFFECTS_KEY, JSON.stringify(visualizerEffects));
    } catch {
      // ignore
    }
  }, [visualizerEffects]);
  useEffect(() => {
    try {
      localStorage.setItem(LYRICS_OFFSET_KEY, String(lyricsOffset));
    } catch {
      // ignore
    }
  }, [lyricsOffset]);
  useEffect(() => {
    saveLyricsSources(lyricsSources);
    lyricsCache.current.clear();
  }, [lyricsKey, lyricsSources]);
  useEffect(() => {
    saveCoverSources(coverSources);
    coverTried.current.clear();
  }, [coverKey, coverSources]);

  // Lyrics: synced lines from LRCLIB, cached per track.
  useEffect(() => {
    if (!trackId || !currentTrack) {
      setLyrics(EMPTY_LYRICS);
      return;
    }
    const cached = lyricsCache.current.get(trackId);
    if (cached) {
      setLyrics(cached);
      return;
    }
    if (!isTauri()) {
      const empty: LyricsState = { status: "empty", lines: [], synced: false };
      lyricsCache.current.set(trackId, empty);
      setLyrics(empty);
      return;
    }

    if (lyricsSources.length === 0) {
      const empty: LyricsState = { status: "empty", lines: [], synced: false };
      setLyrics(empty);
      return;
    }

    let cancelled = false;
    setLyrics({ status: "loading", lines: [], synced: false });
    const title = currentTrack.title;
    const artist = currentTrack.artist;
    const album = currentTrack.album ?? null;
    const duration = currentTrack.duration && currentTrack.duration > 0 ? currentTrack.duration : null;

    invoke<LyricsResponse>("fetch_lyrics", { title, artist, album, duration, sources: lyricsSources })
      .then((response) => {
        const parsed = parseLyrics(response);
        const next: LyricsState =
          parsed.lines.length > 0
            ? { status: "ready", lines: parsed.lines, synced: parsed.synced }
            : { status: "empty", lines: [], synced: false };
        lyricsCache.current.set(trackId, next);
        if (!cancelled) setLyrics(next);
      })
      .catch((error: unknown) => {
        const next: LyricsState = {
          status: "error",
          lines: [],
          synced: false,
          error: typeof error === "string" ? error : "Сервис текстов недоступен.",
        };
        lyricsCache.current.set(trackId, next);
        if (!cancelled) setLyrics(next);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, lyricsKey]);

  // Cover: fill missing covers from free public search APIs.
  useEffect(() => {
    if (!trackId || !currentTrack || currentTrack.cover || !isTauri()) return;
    if (coverSources.length === 0) return;
    if (coverTried.current.has(trackId)) return;
    coverTried.current.add(trackId);
    const title = currentTrack.title;
    const artist = currentTrack.artist;
    const album = currentTrack.album ?? null;
    invoke<string | null>("fetch_cover", { title, artist, album, sources: coverSources })
      .then((url) => {
        if (url) player.setTrackCover(trackId, url);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, currentTrack?.cover, coverKey]);

  const handleAddedTrack = (track: Track) => {
    player.addTracks([track], true);
  };

  const openNowPlaying = () => {
    if (!currentTrack) return;
    setNowOpen(true);
    void player.resumeContext();
  };

  const setMiniMode = async (on: boolean) => {
    setMini(on);
    if (!isTauri() || isMobileDevice()) return;
    try {
      const win = getCurrentWindow();
      if (on) {
        await win.setAlwaysOnTop(true);
        await win.setMinSize(new LogicalSize(320, 110));
        await win.setSize(new LogicalSize(380, 130));
      } else {
        await win.setSize(new LogicalSize(1120, 720));
        await win.setAlwaysOnTop(false);
        await win.setMinSize(new LogicalSize(880, 600));
      }
    } catch {
      // window controls are optional; the mini layout still works inside the window
    }
  };

  if (IS_IMPORT_WINDOW) {
    return <ImportView />;
  }

  if (mini) {
    return (
      <div className="mini-root">
        <MiniPlayer
          track={currentTrack}
          isPlaying={player.isPlaying}
          onTogglePlay={player.togglePlay}
          onNext={player.next}
          onPrev={player.prev}
          onClose={() => void setMiniMode(false)}
        />
      </div>
    );
  }

  return (
    <div className="app">
      <Sidebar view={view} onNavigate={setView} />

      <main className="main">
        <header className="topbar">
          <h1>{t(`app.title.${view}`)}</h1>
          {currentTrack && view !== "library" && <span className="topbar-track">{currentTrack.title}</span>}
        </header>

        <UpdateBanner onOpenSettings={() => setView("settings")} />

        <div className="content">
          {view === "library" && (
            <LibraryView
              tracks={player.tracks}
              currentId={player.currentId}
              isPlaying={player.isPlaying}
              onAddFiles={player.addFiles}
              onAddTracks={player.addTracks}
              onSelectTrack={player.selectTrack}
              onRemoveTrack={player.removeTrack}
            />
          )}
          {view === "online" && <OnlineView onTrackAdded={handleAddedTrack} />}
          {view === "playlists" && (
            <PlaylistsView
              tracks={player.tracks}
              playlists={player.playlists}
              currentId={player.currentId}
              isPlaying={player.isPlaying}
              onCreatePlaylist={player.createPlaylist}
              onDeletePlaylist={player.deletePlaylist}
              onRemoveFromPlaylist={player.removeFromPlaylist}
              onPlayPlaylist={player.playPlaylist}
              onImportPlaylist={player.importPlaylist}
            />
          )}
          {view === "queue" && (
            <QueueView
              queue={player.queue}
              currentId={player.currentId}
              currentIndex={player.currentQueueIndex}
              isPlaying={player.isPlaying}
              onPlay={player.playQueueAt}
              onMove={player.queueMove}
              onRemove={player.queueRemove}
              onClear={player.queueClear}
            />
          )}
          {view === "equalizer" && (
            <EqualizerView
              gains={player.gains}
              enabled={player.eqEnabled}
              activePresetId={player.activePresetId}
              customPresets={player.customPresets}
              onToggle={player.setEqEnabled}
              onGain={player.setBandGain}
              onPreset={player.applyPreset}
              onReset={player.resetEq}
              onSavePreset={player.saveCustomPreset}
              onDeletePreset={player.deleteCustomPreset}
              onImportPresets={player.importCustomPresets}
            />
          )}
          {view === "settings" && (
            <SettingsView
              lyricsSources={lyricsSources}
              coverSources={coverSources}
              onLyricsSources={setLyricsSources}
              onCoverSources={setCoverSources}
            />
          )}
        </div>
      </main>

      {!(nowOpen && currentTrack) && (
        <PlayerBar
          track={currentTrack}
          isPlaying={player.isPlaying}
          time={player.time}
          duration={player.duration}
          volume={player.volume}
          repeatMode={player.repeatMode}
          shuffle={player.shuffle}
          sleep={player.sleep}
          sleepLeft={player.sleepLeft}
          playlists={player.playlists}
          onTogglePlay={player.togglePlay}
          onNext={player.next}
          onPrev={player.prev}
          onSeek={player.seek}
          onVolume={player.setVolume}
          onExpand={openNowPlaying}
          onCycleRepeat={player.cycleRepeat}
          onToggleShuffle={player.toggleShuffle}
          onSleepTimer={player.setSleepTimer}
          onCreatePlaylist={player.createPlaylist}
          onAddToPlaylist={player.addToPlaylist}
          onOpenQueue={() => setView("queue")}
          onMini={() => void setMiniMode(true)}
          showMini={!isMobileDevice()}
        />
      )}

      {nowOpen && currentTrack && (
        <NowPlaying
          track={currentTrack}
          isPlaying={player.isPlaying}
          time={player.time}
          duration={player.duration || currentTrack.duration || 0}
          lyrics={lyrics}
          lyricsOffset={lyricsOffset}
          onLyricsOffset={(delta) => setLyricsOffset((value) => Math.max(-10, Math.min(10, Math.round((value + delta) * 2) / 2)))}
          visualizer={visualizer}
          visualizerMode={visualizerMode}
          visualizerEffects={visualizerEffects}
          volume={player.volume}
          repeatMode={player.repeatMode}
          shuffle={player.shuffle}
          onCycleRepeat={player.cycleRepeat}
          onToggleShuffle={player.toggleShuffle}
          onToggleVisualizer={() => setVisualizer((value) => !value)}
          onVisualizerMode={setVisualizerMode}
          onToggleVisualizerEffect={(key) =>
            setVisualizerEffects((prev) => ({ ...prev, [key]: !prev[key] }))
          }
          onVolume={player.setVolume}
          getAnalyser={player.getAnalyser}
          onClose={() => setNowOpen(false)}
          onTogglePlay={player.togglePlay}
          onNext={player.next}
          onPrev={player.prev}
          onSeek={player.seek}
        />
      )}
    </div>
  );
}
