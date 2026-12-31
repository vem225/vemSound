import { useCallback, useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { AudioEngine, type Track } from "../lib/audio";
import { clampGain, FLAT_GAINS, PRESETS, sameGains } from "../lib/equalizer";
import { localFileUrl, makeId, parseFileName } from "../lib/tracks";

const AUDIO_EXT = /\.(mp3|flac|ogg|opus|wav|m4a|aac)$/i;
const STATE_VERSION = 1;

type SavedTrack = Omit<Track, "url" | "cover"> & { coverUrl?: string };
type SavedState = { version: number; tracks: SavedTrack[]; playlists: Playlist[] };

export type RepeatMode = "off" | "all" | "one";
export type SleepTimer = number | "end" | null;

export type Playlist = {
  id: string;
  name: string;
  trackIds: string[];
};

export function usePlayer() {
  const engineRef = useRef<AudioEngine | null>(null);
  if (!engineRef.current) engineRef.current = new AudioEngine();
  const engine = engineRef.current;

  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [eqEnabled, setEqEnabled] = useState(true);
  const [gains, setGains] = useState<number[]>(FLAT_GAINS);
  const [repeatMode, setRepeatModeState] = useState<RepeatMode>("off");
  const [shuffle, setShuffleState] = useState(false);
  const [sleep, setSleepState] = useState<SleepTimer>(null);
  const [sleepLeft, setSleepLeft] = useState<number | null>(null);

  const tracksRef = useRef<Track[]>([]);
  const currentIdRef = useRef<string | null>(null);
  /** Playlist queue (track ids). Null means the whole library. */
  const queueRef = useRef<string[] | null>(null);
  const repeatRef = useRef<RepeatMode>("off");
  const shuffleRef = useRef(false);
  const sleepRef = useRef<SleepTimer>(null);

  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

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

  const playTrack = useCallback(
    (track: Track | null) => {
      currentIdRef.current = track?.id ?? null;
      setCurrentId(track?.id ?? null);
      setTime(0);
      setDuration(track?.duration ?? 0);
      engine.load(track);
      if (track) {
        void engine.play().catch(() => setIsPlaying(false));
      } else {
        setIsPlaying(false);
      }
    },
    [engine],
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
        setTime(nextTime);
        if (nextDuration > 0) setDuration(nextDuration);
      },
      onEnded: () => {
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
      onPlayState: setIsPlaying,
      onError: (message) => {
        console.error("Playback error:", message);
      },
    });
  }, [engine, playTrack, getQueue]);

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
        queueRef.current = null;
        playTrack(added[0]);
      }
    },
    [playTrack],
  );

  const addFiles = useCallback(
    (input: FileList | File[]) => {
      const files = Array.from(input).filter((file) => file.type.startsWith("audio/") || AUDIO_EXT.test(file.name));
      if (files.length === 0) return;
      const added: Track[] = files.map((file) => {
        const { artist, title } = parseFileName(file.name);
        return { id: makeId(), title, artist, url: URL.createObjectURL(file), fileName: file.name, source: "local" };
      });
      addTracks(added, !currentIdRef.current);
    },
    [addTracks],
  );

  const selectTrack = useCallback(
    (id: string) => {
      const track = tracksRef.current.find((item) => item.id === id) ?? null;
      if (track) {
        queueRef.current = null;
        playTrack(track);
      }
    },
    [playTrack],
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
      setTime(seconds);
    },
    [engine],
  );

  const setVolume = useCallback((value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    setVolumeState(clamped);
  }, []);

  const setBandGain = useCallback((index: number, value: number) => {
    setGains((prev) => prev.map((gain, i) => (i === index ? clampGain(value) : gain)));
  }, []);

  const applyPreset = useCallback((presetGains: number[]) => {
    setGains([...presetGains]);
  }, []);

  const resetEq = useCallback(() => setGains([...FLAT_GAINS]), []);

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
        queueRef.current = queueRef.current.filter((item) => item !== id);
      }
      if (currentIdRef.current === id) {
        playTrack(null);
      }
    },
    [playTrack],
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

  const playPlaylist = useCallback(
    (trackIds: string[], startIndex = 0) => {
      const all = tracksRef.current;
      const map = new Map(all.map((track) => [track.id, track]));
      const ids = trackIds.filter((id) => map.has(id));
      const start = map.get(ids[startIndex] ?? "");
      if (!start || ids.length === 0) return;
      queueRef.current = ids;
      playTrack(start);
    },
    [playTrack],
  );

  const activePresetId = PRESETS.find((preset) => sameGains(preset.gains, gains))?.id ?? null;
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
    activePresetId,
    repeatMode,
    shuffle,
    sleep,
    sleepLeft,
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
    playPlaylist,
  };
}
