import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { AudioEngine, type Track } from "../lib/audio";
import { clampGain, FLAT_GAINS, NUM_BANDS, PRESETS, sameGains, type EqPreset } from "../lib/equalizer";
import { localFileUrl, makeId, parseFileName } from "../lib/tracks";
import { isMobileDevice } from "../lib/files";

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x2000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

// Raw bytes per import chunk. Small IPC messages work on Android WebView,
// where one huge message (a whole track in base64) never gets answered.
const IMPORT_CHUNK_BYTES = 96 * 1024;

const AUDIO_EXT = /\.(mp3|flac|ogg|opus|wav|m4a|aac)$/i;
const STATE_VERSION = 1;
const POSITIONS_KEY = "vemsound.positions";
const EQ_KEY = "vemsound.eq";
const CUSTOM_PRESETS_KEY = "vemsound.eq.presets";
// v2: version 0.3.7 saved the broken default 0 into the old key.
const VOLUME_KEY = "vemsound.volume.v2";

type SavedTrack = Omit<Track, "url" | "cover"> & { coverUrl?: string };
type SavedState = { version: number; tracks: SavedTrack[]; playlists: Playlist[] };
type SavedEq = { gains: number[]; enabled: boolean };

export type RepeatMode = "off" | "all" | "one";
export type SleepTimer = number | "end" | null;

/** Live state of adding files to the library, shown as a progress bar. */
export type ImportProgress = {
  total: number;
  done: number;
  failed: number;
  current: string;
};

export type ImportResult = { added: number; failed: number };

export type Playlist = {
  id: string;
  name: string;
  trackIds: string[];
};

function loadPositions(): Record<string, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(POSITIONS_KEY) ?? "{}") as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const result: Record<string, number> = {};
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof value === "number" && Number.isFinite(value) && value > 0) result[key] = value;
      }
      return result;
    }
  } catch {
    // ignore broken storage
  }
  return {};
}

function loadEq(): SavedEq {
  try {
    const parsed = JSON.parse(localStorage.getItem(EQ_KEY) ?? "null") as Partial<SavedEq> | null;
    const gains =
      parsed && Array.isArray(parsed.gains) && parsed.gains.length === NUM_BANDS && parsed.gains.every((value) => typeof value === "number")
        ? parsed.gains.map((value) => clampGain(value as number))
        : [...FLAT_GAINS];
    return { gains, enabled: parsed ? parsed.enabled !== false : true };
  } catch {
    return { gains: [...FLAT_GAINS], enabled: true };
  }
}

function loadCustomPresets(): EqPreset[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(CUSTOM_PRESETS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is EqPreset =>
          Boolean(
            item &&
              typeof item === "object" &&
              typeof (item as EqPreset).id === "string" &&
              typeof (item as EqPreset).name === "string" &&
              Array.isArray((item as EqPreset).gains) &&
              (item as EqPreset).gains.length === NUM_BANDS,
          ),
      )
      .map((preset) => ({ ...preset, gains: preset.gains.map((value) => clampGain(Number(value) || 0)) }));
  } catch {
    return [];
  }
}

function loadVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw !== null && raw !== "") {
      const value = Number(raw);
      if (Number.isFinite(value) && value >= 0 && value <= 1) return value;
    }
  } catch {
    // ignore
  }
  return 0.9;
}

export function usePlayer() {
  const engineRef = useRef<AudioEngine | null>(null);
  if (!engineRef.current) engineRef.current = new AudioEngine();
  const engine = engineRef.current;

  const savedEq = useMemo(loadEq, []);

  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(loadVolume);
  const [eqEnabled, setEqEnabledState] = useState(savedEq.enabled);
  const [gains, setGains] = useState<number[]>(savedEq.gains);
  const [customPresets, setCustomPresets] = useState<EqPreset[]>(loadCustomPresets);
  const [repeatMode, setRepeatModeState] = useState<RepeatMode>("off");
  const [shuffle, setShuffleState] = useState(false);
  const [sleep, setSleepState] = useState<SleepTimer>(null);
  const [sleepLeft, setSleepLeft] = useState<number | null>(null);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const importingRef = useRef(false);
  /** Explicit queue (track ids). Null means the whole library in its current order. */
  const [queueIds, setQueueIds] = useState<string[] | null>(null);

  const tracksRef = useRef<Track[]>([]);
  const currentIdRef = useRef<string | null>(null);
  const queueRef = useRef<string[] | null>(null);
  const repeatRef = useRef<RepeatMode>("off");
  const shuffleRef = useRef(false);
  const sleepRef = useRef<SleepTimer>(null);
  const positionsRef = useRef<Record<string, number>>(loadPositions());
  const lastTimeRef = useRef(0);
  const lastSavedAtRef = useRef(0);

  const setQueue = useCallback((ids: string[] | null) => {
    queueRef.current = ids;
    setQueueIds(ids);
  }, []);

  const persistPositions = useCallback(() => {
    try {
      localStorage.setItem(POSITIONS_KEY, JSON.stringify(positionsRef.current));
    } catch {
      // storage may be unavailable
    }
  }, []);

  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  useEffect(() => {
    try {
      localStorage.setItem(VOLUME_KEY, String(volume));
    } catch {
      // ignore
    }
  }, [volume]);

  useEffect(() => {
    try {
      localStorage.setItem(EQ_KEY, JSON.stringify({ gains, enabled: eqEnabled } satisfies SavedEq));
    } catch {
      // ignore
    }
  }, [gains, eqEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(customPresets));
    } catch {
      // ignore
    }
  }, [customPresets]);

  // Restore the saved library and playlists from the app data folder.
  // Files with a path on disk survive restarts and app updates.
  useEffect(() => {
    if (!isTauri()) {
      setHydrated(true);
      return;
    }
    let cancelled = false;
    invoke<string | null>("load_library")
      .then((raw) => {
        if (cancelled || !raw) return;
        const parsed = JSON.parse(raw) as Partial<SavedState>;
        const restored: Track[] = (Array.isArray(parsed.tracks) ? parsed.tracks : [])
          .filter((item): item is SavedTrack => Boolean(item && typeof item.id === "string" && typeof item.path === "string" && item.path))
          .map((item) => ({
            ...item,
            url: localFileUrl(item.path as string),
            cover: item.coverPath ? localFileUrl(item.coverPath) : item.coverUrl,
          }));
        const restoredPlaylists = (Array.isArray(parsed.playlists) ? parsed.playlists : []).filter(
          (item): item is Playlist => Boolean(item && typeof item.id === "string" && Array.isArray(item.trackIds)),
        );
        if (restored.length > 0) setTracks(restored);
        if (restoredPlaylists.length > 0) setPlaylists(restoredPlaylists);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Save the library and playlists on every change.
  useEffect(() => {
    if (!hydrated || !isTauri()) return;
    const savedTracks: SavedTrack[] = tracks
      .filter((track) => Boolean(track.path))
      .map((track) => {
        const { url: _url, cover, ...rest } = track;
        return { ...rest, coverUrl: cover && /^https?:\/\//i.test(cover) ? cover : undefined };
      });
    const data = JSON.stringify({ version: STATE_VERSION, tracks: savedTracks, playlists } satisfies SavedState);
    void invoke("save_library", { data }).catch(() => undefined);
  }, [tracks, playlists, hydrated]);

  useEffect(() => {
    currentIdRef.current = currentId;
  }, [currentId]);

  useEffect(() => {
    repeatRef.current = repeatMode;
  }, [repeatMode]);

  useEffect(() => {
    shuffleRef.current = shuffle;
  }, [shuffle]);

  useEffect(() => {
    sleepRef.current = sleep;
  }, [sleep]);

  useEffect(() => () => persistPositions(), [persistPositions]);

  const playTrack = useCallback(
    (track: Track | null) => {
      // Keep the position of the track that is leaving.
      const leavingId = currentIdRef.current;
      if (leavingId && lastTimeRef.current > 1) {
        positionsRef.current[leavingId] = lastTimeRef.current;
        persistPositions();
      }
      currentIdRef.current = track?.id ?? null;
      setCurrentId(track?.id ?? null);
      let startAt = track ? positionsRef.current[track.id] ?? 0 : 0;
      if (track?.duration && startAt > track.duration - 3) startAt = 0;
      lastTimeRef.current = startAt;
      setTime(startAt);
      setDuration(track?.duration ?? 0);
      engine.load(track, startAt);
      if (track) {
        void engine.play().catch(() => setIsPlaying(false));
      } else {
        setIsPlaying(false);
      }
    },
    [engine, persistPositions],
  );

  const getQueue = useCallback((): Track[] => {
    const all = tracksRef.current;
    const ids = queueRef.current;
    if (!ids) return all;
    const map = new Map(all.map((track) => [track.id, track]));
    return ids.map((id) => map.get(id)).filter((track): track is Track => Boolean(track));
  }, []);

  useEffect(() => {
    engine.bind({
      onTime: (nextTime, nextDuration) => {
        lastTimeRef.current = nextTime;
        setTime(nextTime);
        if (nextDuration > 0) setDuration(nextDuration);
        // Remember the playback position roughly once per second.
        const id = currentIdRef.current;
        if (id) {
          const now = Date.now();
          if (now - lastSavedAtRef.current > 1000) {
            lastSavedAtRef.current = now;
            if (nextTime > 1 && (nextDuration <= 0 || nextTime < nextDuration - 2)) {
              positionsRef.current[id] = nextTime;
            } else {
              delete positionsRef.current[id];
            }
            persistPositions();
          }
        }
      },
      onEnded: () => {
        const endedId = currentIdRef.current;
        if (endedId) {
          delete positionsRef.current[endedId];
          persistPositions();
        }
        lastTimeRef.current = 0;
        // Sleep timer "at the end of the track": stop after this song.
        if (sleepRef.current === "end") {
          sleepRef.current = null;
          setSleepState(null);
          setSleepLeft(null);
          setIsPlaying(false);
          return;
        }
        const list = getQueue();
        if (list.length === 0) {
          setIsPlaying(false);
          return;
        }
        const index = list.findIndex((item) => item.id === currentIdRef.current);

        if (repeatRef.current === "one" && index >= 0) {
          playTrack(list[index]);
          return;
        }
        if (shuffleRef.current && list.length > 1) {
          let nextIndex = index;
          while (nextIndex === index) nextIndex = Math.floor(Math.random() * list.length);
          playTrack(list[nextIndex]);
          return;
        }
        if (index >= 0 && index + 1 < list.length) {
          playTrack(list[index + 1]);
        } else if (repeatRef.current === "all") {
          playTrack(list[0]);
        } else {
          setIsPlaying(false);
        }
      },
      onPlayState: (playing) => {
        setIsPlaying(playing);
        if (!playing) {
          const id = currentIdRef.current;
          if (id && lastTimeRef.current > 1) {
            positionsRef.current[id] = lastTimeRef.current;
            persistPositions();
          }
        }
      },
      onError: (message) => {
        console.error("Playback error:", message);
      },
    });
  }, [engine, playTrack, getQueue, persistPositions]);

  useEffect(() => {
    engine.setVolume(volume);
  }, [engine, volume]);

  useEffect(() => {
    engine.setEq(gains, eqEnabled);
  }, [engine, gains, eqEnabled]);

  // Sleep timer countdown in minutes.
  useEffect(() => {
    if (typeof sleep !== "number") {
      setSleepLeft(null);
      return;
    }
    const endAt = Date.now() + sleep * 60_000;
    setSleepLeft(sleep * 60);
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
      setSleepLeft(left);
      if (left <= 0) {
        window.clearInterval(timer);
        engine.pause();
        setSleepState(null);
        setSleepLeft(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sleep, engine]);

  const addTracks = useCallback(
    (added: Track[], playFirst = false) => {
      if (added.length === 0) return;
      setTracks((prev) => [...prev, ...added]);
      if (playFirst) {
        setQueue(null);
        playTrack(added[0]);
      }
    },
    [playTrack, setQueue],
  );

  const addFiles = useCallback(
    async (input: FileList | File[]): Promise<ImportResult> => {
      const files = Array.from(input).filter((file) => file.type.startsWith("audio/") || AUDIO_EXT.test(file.name));
      if (files.length === 0 || importingRef.current) return { added: 0, failed: 0 };
      importingRef.current = true;
      const mobile = isTauri() && isMobileDevice();
      const total = files.length;
      const pending: Track[] = [];
      let addedCount = 0;
      let failed = 0;
      const flush = () => {
        if (pending.length === 0) return;
        const batch = pending.splice(0, pending.length);
        addedCount += batch.length;
        addTracks(batch, !currentIdRef.current);
      };
      const report = (index: number) => {
        setImportProgress({ total, done: index, failed, current: files[index]?.name ?? "" });
      };
      report(0);
      try {
        for (let index = 0; index < total; index++) {
          const file = files[index];
          report(index);
          const { artist, title } = parseFileName(file.name);
          // On Android a picked file has no stable path after restart. Copy it to
          // app storage, so the library entry survives closing the app.
          if (mobile) {
            let startedPath: string | null = null;
            try {
              const started = await invoke<{ path: string; fileName: string }>("import_audio_begin", {
                fileName: file.name,
              });
              startedPath = started.path;
              const bytes = new Uint8Array(await file.arrayBuffer());
              for (let offset = 0; offset < bytes.length; offset += IMPORT_CHUNK_BYTES) {
                const slice = bytes.subarray(offset, offset + IMPORT_CHUNK_BYTES);
                await invoke("import_audio_chunk", {
                  path: started.path,
                  dataBase64: toBase64(slice),
                });
              }
              const saved = await invoke<{ path: string; fileName: string }>("import_audio_finish", {
                path: started.path,
              });
              pending.push({
                id: makeId(),
                title,
                artist,
                url: localFileUrl(saved.path),
                path: saved.path,
                fileName: saved.fileName || file.name,
                source: "local",
              });
            } catch (error) {
              console.error("Could not save the file on the device:", error);
              failed += 1;
              if (startedPath) {
                void invoke("import_audio_cancel", { path: startedPath }).catch(() => undefined);
              }
            }
          } else {
            pending.push({ id: makeId(), title, artist, url: URL.createObjectURL(file), fileName: file.name, source: "local" });
          }
          // Add finished tracks in small batches, so the list grows during a long import
          // and the library is saved even if the app is closed in the middle.
          if (pending.length >= 5 || index === total - 1) flush();
          // Paint the progress bar and keep the web view responsive.
          await new Promise((resolve) => window.setTimeout(resolve, 0));
        }
        flush();
      } finally {
        importingRef.current = false;
        setImportProgress(null);
      }
      return { added: addedCount, failed };
    },
    [addTracks],
  );

  const selectTrack = useCallback(
    (id: string) => {
      const track = tracksRef.current.find((item) => item.id === id) ?? null;
      if (track) {
        setQueue(null);
        playTrack(track);
      }
    },
    [playTrack, setQueue],
  );

  const togglePlay = useCallback(() => {
    if (!currentIdRef.current) {
      const first = getQueue()[0] ?? tracksRef.current[0];
      if (first) playTrack(first);
      return;
    }
    if (isPlaying) engine.pause();
    else void engine.play().catch(() => setIsPlaying(false));
  }, [engine, isPlaying, playTrack, getQueue]);

  const step = useCallback(
    (delta: number) => {
      const list = getQueue();
      if (list.length === 0) return;
      const index = list.findIndex((item) => item.id === currentIdRef.current);
      if (shuffleRef.current && list.length > 1) {
        let nextIndex = index;
        while (nextIndex === index) nextIndex = Math.floor(Math.random() * list.length);
        playTrack(list[nextIndex]);
        return;
      }
      const nextIndex = index < 0 ? 0 : (index + delta + list.length) % list.length;
      playTrack(list[nextIndex]);
    },
    [playTrack, getQueue],
  );

  const next = useCallback(() => step(1), [step]);
  const prev = useCallback(() => step(-1), [step]);

  const seek = useCallback(
    (seconds: number) => {
      engine.seek(seconds);
      lastTimeRef.current = seconds;
      setTime(seconds);
    },
    [engine],
  );

  const setVolume = useCallback((value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    setVolumeState(clamped);
  }, []);

  const setEqEnabled = useCallback((enabled: boolean) => setEqEnabledState(enabled), []);

  const setBandGain = useCallback((index: number, value: number) => {
    setGains((prev) => prev.map((gain, i) => (i === index ? clampGain(value) : gain)));
  }, []);

  const applyPreset = useCallback((presetGains: number[]) => {
    setGains([...presetGains]);
  }, []);

  const resetEq = useCallback(() => setGains([...FLAT_GAINS]), []);

  const saveCustomPreset = useCallback(
    (name: string): string | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const id = `custom-${makeId()}`;
      setCustomPresets((prev) => [...prev.filter((preset) => preset.name.toLowerCase() !== trimmed.toLowerCase()), { id, name: trimmed, gains: [...gains] }]);
      return id;
    },
    [gains],
  );

  const deleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => prev.filter((preset) => preset.id !== id));
  }, []);

  const importCustomPresets = useCallback((incoming: EqPreset[]) => {
    const clean = incoming
      .filter(
        (preset) =>
          preset &&
          typeof preset.name === "string" &&
          preset.name.trim() &&
          Array.isArray(preset.gains) &&
          preset.gains.length === NUM_BANDS &&
          preset.gains.every((value) => typeof value === "number" && Number.isFinite(value)),
      )
      .map((preset, index) => ({
        id: typeof preset.id === "string" && preset.id ? preset.id : `custom-import-${Date.now()}-${index}`,
        name: preset.name.trim().slice(0, 40),
        gains: preset.gains.map((value) => clampGain(value)),
      }));
    if (clean.length === 0) return 0;
    setCustomPresets((prev) => {
      const next = [...prev];
      for (const preset of clean) {
        const at = next.findIndex((item) => item.name.toLowerCase() === preset.name.toLowerCase());
        if (at >= 0) next[at] = { ...preset, id: next[at].id };
        else next.push(preset);
      }
      return next;
    });
    return clean.length;
  }, []);

  const setTrackCover = useCallback((id: string, cover: string) => {
    setTracks((prev) => prev.map((track) => (track.id === id && !track.cover ? { ...track, cover } : track)));
  }, []);

  const removeTrack = useCallback(
    (id: string) => {
      setTracks((prev) => prev.filter((track) => track.id !== id));
      setPlaylists((prev) =>
        prev.map((playlist) =>
          playlist.trackIds.includes(id)
            ? { ...playlist, trackIds: playlist.trackIds.filter((item) => item !== id) }
            : playlist,
        ),
      );
      if (queueRef.current) {
        setQueue(queueRef.current.filter((item) => item !== id));
      }
      if (positionsRef.current[id] !== undefined) {
        delete positionsRef.current[id];
        persistPositions();
      }
      if (currentIdRef.current === id) {
        playTrack(null);
      }
    },
    [playTrack, persistPositions, setQueue],
  );

  const getAnalyser = useCallback(() => engine.getAnalyser(), [engine]);
  const resumeContext = useCallback(() => engine.resumeContext(), [engine]);

  const setRepeatMode = useCallback((mode: RepeatMode) => {
    setRepeatModeState(mode);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatModeState((prev) => (prev === "off" ? "all" : prev === "all" ? "one" : "off"));
  }, []);

  const setShuffle = useCallback((value: boolean) => {
    setShuffleState(value);
  }, []);

  const toggleShuffle = useCallback(() => setShuffleState((value) => !value), []);

  const setSleepTimer = useCallback((value: number | "end" | null) => {
    if (typeof value === "number") {
      setSleepState(value > 0 ? value : null);
    } else {
      setSleepState(value);
    }
  }, []);

  const createPlaylist = useCallback((name: string, firstTrackId?: string): string => {
    const id = makeId();
    const trimmed = name.trim() || "Новый плейлист";
    setPlaylists((prev) => [...prev, { id, name: trimmed, trackIds: firstTrackId ? [firstTrackId] : [] }]);
    return id;
  }, []);

  const deletePlaylist = useCallback((id: string) => {
    setPlaylists((prev) => prev.filter((playlist) => playlist.id !== id));
  }, []);

  const addToPlaylist = useCallback((id: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((playlist) =>
        playlist.id === id && !playlist.trackIds.includes(trackId)
          ? { ...playlist, trackIds: [...playlist.trackIds, trackId] }
          : playlist,
      ),
    );
  }, []);

  const removeFromPlaylist = useCallback((id: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((playlist) =>
        playlist.id === id ? { ...playlist, trackIds: playlist.trackIds.filter((item) => item !== trackId) } : playlist,
      ),
    );
  }, []);

  const importPlaylist = useCallback((name: string, trackIds: string[]): string => {
    const id = makeId();
    const trimmed = name.trim() || "Импортированный плейлист";
    const unique = Array.from(new Set(trackIds));
    setPlaylists((prev) => [...prev, { id, name: trimmed, trackIds: unique }]);
    return id;
  }, []);

  const playPlaylist = useCallback(
    (trackIds: string[], startIndex = 0) => {
      const all = tracksRef.current;
      const map = new Map(all.map((track) => [track.id, track]));
      const ids = trackIds.filter((id) => map.has(id));
      const start = map.get(ids[startIndex] ?? "");
      if (!start || ids.length === 0) return;
      setQueue(ids);
      playTrack(start);
    },
    [playTrack, setQueue],
  );

  // ----- queue actions -----

  const queue = useMemo(() => {
    if (!queueIds) return tracks;
    const map = new Map(tracks.map((track) => [track.id, track]));
    return queueIds.map((id) => map.get(id)).filter((track): track is Track => Boolean(track));
  }, [queueIds, tracks]);

  const currentQueueIndex = currentId ? queue.findIndex((track) => track.id === currentId) : -1;

  const playQueueAt = useCallback(
    (index: number) => {
      const ids = queueRef.current ?? tracksRef.current.map((track) => track.id);
      const track = tracksRef.current.find((item) => item.id === ids[index]) ?? null;
      if (!track) return;
      if (queueRef.current) setQueue([...queueRef.current]);
      playTrack(track);
    },
    [playTrack, setQueue],
  );

  const queueMove = useCallback(
    (index: number, delta: number) => {
      const ids = [...(queueRef.current ?? tracksRef.current.map((track) => track.id))];
      const target = index + delta;
      if (index < 0 || index >= ids.length || target < 0 || target >= ids.length) return;
      [ids[index], ids[target]] = [ids[target], ids[index]];
      setQueue(ids);
    },
    [setQueue],
  );

  const queueRemove = useCallback(
    (index: number) => {
      const ids = [...(queueRef.current ?? tracksRef.current.map((track) => track.id))];
      if (index < 0 || index >= ids.length) return;
      ids.splice(index, 1);
      setQueue(ids);
    },
    [setQueue],
  );

  const queueClear = useCallback(() => {
    setQueue(null);
  }, [setQueue]);

  const activePresetId =
    [...PRESETS, ...customPresets].find((preset) => sameGains(preset.gains, gains))?.id ?? null;
  const currentTrack = tracks.find((track) => track.id === currentId) ?? null;

  return {
    tracks,
    playlists,
    currentTrack,
    currentId,
    isPlaying,
    time,
    duration,
    volume,
    eqEnabled,
    gains,
    customPresets,
    activePresetId,
    repeatMode,
    shuffle,
    sleep,
    sleepLeft,
    importProgress,
    queue,
    currentQueueIndex,
    addTracks,
    addFiles,
    selectTrack,
    togglePlay,
    next,
    prev,
    seek,
    setVolume,
    setEqEnabled,
    setBandGain,
    applyPreset,
    resetEq,
    saveCustomPreset,
    deleteCustomPreset,
    importCustomPresets,
    setTrackCover,
    removeTrack,
    getAnalyser,
    resumeContext,
    setRepeatMode,
    cycleRepeat,
    setShuffle,
    toggleShuffle,
    setSleepTimer,
    createPlaylist,
    deletePlaylist,
    addToPlaylist,
    removeFromPlaylist,
    importPlaylist,
    playPlaylist,
    playQueueAt,
    queueMove,
    queueRemove,
    queueClear,
  };
}
