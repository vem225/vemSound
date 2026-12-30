import { useCallback, useEffect, useRef, useState } from "react";
import { AudioEngine, type Track } from "../lib/audio";
import { clampGain, FLAT_GAINS, PRESETS, sameGains } from "../lib/equalizer";

const AUDIO_EXT = /\.(mp3|flac|ogg|opus|wav|m4a|aac)$/i;

function parseFileName(fileName: string): { artist: string; title: string } {
  const base = fileName.replace(/\.[^.]+$/, "").trim();
  const match = base.match(/^(.+?)\s+-\s+(.+)$/);
  if (match) return { artist: match[1].trim(), title: match[2].trim() };
  return { artist: "Неизвестный исполнитель", title: base || "Без названия" };
}

function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function usePlayer() {
  const engineRef = useRef<AudioEngine | null>(null);
  if (!engineRef.current) engineRef.current = new AudioEngine();
  const engine = engineRef.current;

  const [tracks, setTracks] = useState<Track[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [eqEnabled, setEqEnabled] = useState(true);
  const [gains, setGains] = useState<number[]>(FLAT_GAINS);

  const tracksRef = useRef<Track[]>([]);
  const currentIdRef = useRef<string | null>(null);

  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  useEffect(() => {
    currentIdRef.current = currentId;
  }, [currentId]);

  const playTrack = useCallback(
    (track: Track | null) => {
      currentIdRef.current = track?.id ?? null;
      setCurrentId(track?.id ?? null);
      setTime(0);
      setDuration(0);
      engine.load(track);
      if (track) {
        void engine.play().catch(() => setIsPlaying(false));
      } else {
        setIsPlaying(false);
      }
    },
    [engine],
  );

  useEffect(() => {
    engine.bind({
      onTime: (nextTime, nextDuration) => {
        setTime(nextTime);
        setDuration(nextDuration);
      },
      onEnded: () => {
        const list = tracksRef.current;
        const index = list.findIndex((item) => item.id === currentIdRef.current);
        if (index >= 0 && index + 1 < list.length) {
          playTrack(list[index + 1]);
        } else {
          setIsPlaying(false);
        }
      },
      onPlayState: setIsPlaying,
    });
  }, [engine, playTrack]);

  useEffect(() => {
    engine.setVolume(volume);
  }, [engine, volume]);

  useEffect(() => {
    engine.setEq(gains, eqEnabled);
  }, [engine, gains, eqEnabled]);

  const addFiles = useCallback(
    (input: FileList | File[]) => {
      const files = Array.from(input).filter((file) => file.type.startsWith("audio/") || AUDIO_EXT.test(file.name));
      if (files.length === 0) return;
      const added: Track[] = files.map((file) => {
        const { artist, title } = parseFileName(file.name);
        return { id: makeId(), title, artist, url: URL.createObjectURL(file), fileName: file.name };
      });
      setTracks((prev) => [...prev, ...added]);
      if (!currentIdRef.current) playTrack(added[0]);
    },
    [playTrack],
  );

  const selectTrack = useCallback(
    (id: string) => {
      const track = tracksRef.current.find((item) => item.id === id) ?? null;
      if (track) playTrack(track);
    },
    [playTrack],
  );

  const togglePlay = useCallback(() => {
    if (!currentIdRef.current) {
      const first = tracksRef.current[0];
      if (first) playTrack(first);
      return;
    }
    if (isPlaying) engine.pause();
    else void engine.play().catch(() => setIsPlaying(false));
  }, [engine, isPlaying, playTrack]);

  const step = useCallback(
    (delta: number) => {
      const list = tracksRef.current;
      if (list.length === 0) return;
      const index = list.findIndex((item) => item.id === currentIdRef.current);
      const nextIndex = index < 0 ? 0 : (index + delta + list.length) % list.length;
      playTrack(list[nextIndex]);
    },
    [playTrack],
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

  const activePresetId = PRESETS.find((preset) => sameGains(preset.gains, gains))?.id ?? null;
  const currentTrack = tracks.find((track) => track.id === currentId) ?? null;

  return {
    tracks,
    currentTrack,
    currentId,
    isPlaying,
    time,
    duration,
    volume,
    eqEnabled,
    gains,
    activePresetId,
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
  };
}
