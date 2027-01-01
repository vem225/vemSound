import { useEffect, useRef, useState } from "react";
import type { RepeatMode, SleepTimer } from "../hooks/usePlayer";
import type { Playlist } from "../hooks/usePlayer";
import type { Track } from "../lib/audio";

type Props = {
  track: Track | null;
  isPlaying: boolean;
  time: number;
  duration: number;
  volume: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  sleep: SleepTimer;
  sleepLeft: number | null;
  playlists: Playlist[];
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (seconds: number) => void;
  onVolume: (value: number) => void;
  onExpand: () => void;
  onCycleRepeat: () => void;
  onToggleShuffle: () => void;
  onSleepTimer: (value: SleepTimer) => void;
  onCreatePlaylist: (name: string) => string;
  onAddToPlaylist: (playlistId: string, trackId: string) => void;
  onOpenQueue: () => void;
  onMini: () => void;
  showMini: boolean;
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
}

const svgProps = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "currentColor",
};

const SLEEP_OPTIONS: { label: string; value: SleepTimer }[] = [
  { label: "Выключен", value: null },
  { label: "15 минут", value: 15 },
  { label: "30 минут", value: 30 },
  { label: "45 минут", value: 45 },
  { label: "60 минут", value: 60 },
  { label: "В конце трека", value: "end" },
];

export function PlayerBar({
  track,
  isPlaying,
  time,
  duration,
  volume,
  repeatMode,
  shuffle,
  sleep,
  sleepLeft,
  playlists,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolume,
  onExpand,
  onCycleRepeat,
  onToggleShuffle,
  onSleepTimer,
  onCreatePlaylist,
  onAddToPlaylist,
  onOpenQueue,
  onMini,
  showMini,
}: Props) {
  const progress = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;
  const [panel, setPanel] = useState<"sleep" | "playlist" | null>(null);
  const [newName, setNewName] = useState("");
  const [addedId, setAddedId] = useState<string | null>(null);
  const barRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!panel) return;
    const close = (event: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(event.target as Node)) setPanel(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanel(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [panel]);

  useEffect(() => {
    if (!addedId) return;
    const timer = window.setTimeout(() => setAddedId(null), 1200);
    return () => window.clearTimeout(timer);
  }, [addedId]);

  const repeatTitle =
    repeatMode === "off" ? "Повтор выключен" : repeatMode === "all" ? "Повтор всех треков" : "Повтор одного трека";

  const addTo = (playlistId: string) => {
    if (!track) return;
    onAddToPlaylist(playlistId, track.id);
    setAddedId(playlistId);
  };

  const createAndAdd = () => {
    if (!track) return;
    const name = newName.trim() || `Плейлист ${playlists.length + 1}`;
    const id = onCreatePlaylist(name);
    onAddToPlaylist(id, track.id);
    setNewName("");
    setAddedId(id);
  };

  return (
    <footer ref={barRef} className={track ? "player" : "player idle"}>
      <div className="player-track">
        <button
          type="button"
          className={isPlaying ? "cover playing" : "cover"}
          onClick={onExpand}
          disabled={!track}
          aria-label="Открыть текст и визуализацию"
          title="Текст и визуализация"
        >
          {track?.cover ? <img src={track.cover} alt="" /> : <span />}
        </button>
        <div className="player-meta">
          <span className="player-title">{track?.title ?? "Ничего не играет"}</span>
          <span className="player-artist">{track?.artist ?? "Добавь треки в «Мою музыку»"}</span>
        </div>

        <div className="player-extra">
          <button
            type="button"
            className={sleep !== null ? "icon-btn active" : "icon-btn"}
            disabled={!track}
            title={
              sleepLeft !== null
                ? `Таймер сна: осталось ${formatTime(sleepLeft)}`
                : sleep === "end"
                  ? "Таймер сна: в конце трека"
                  : "Таймер сна"
            }
            aria-label="Таймер сна"
            onClick={() => setPanel((value) => (value === "sleep" ? null : "sleep"))}
          >
            <svg {...svgProps} width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="13" r="7.5" />
              <path d="M12 9.5V13l2.5 1.5M9 2.5h6" />
            </svg>
          </button>
          <button
            type="button"
            className={panel === "playlist" ? "icon-btn active" : "icon-btn"}
            disabled={!track}
            title="Добавить в плейлист"
            aria-label="Добавить в плейлист"
            onClick={() => setPanel((value) => (value === "playlist" ? null : "playlist"))}
          >
            <svg {...svgProps} width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 6h11M4 11h11M4 16h7" />
              <path d="M18 13v7M14.5 16.5h7" />
            </svg>
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Очередь воспроизведения"
            aria-label="Очередь воспроизведения"
            onClick={onOpenQueue}
          >
            <svg {...svgProps} width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 6h12M4 11h12M4 16h7" />
              <path d="m15 14 5 3-5 3z" fill="currentColor" stroke="none" />
            </svg>
          </button>
          {showMini && (
            <button
              type="button"
              className="icon-btn"
              title="Мини-плеер"
              aria-label="Мини-плеер"
              onClick={onMini}
            >
              <svg {...svgProps} width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="M13 9h5v6h-5z" />
              </svg>
            </button>
          )}

          {panel === "sleep" && (
            <div className="player-popover" role="menu" aria-label="Таймер сна">
              <span className="popover-title">Таймер сна</span>
              {SLEEP_OPTIONS.map((option) => (
                <button
                  key={String(option.value)}
                  type="button"
                  className={sleep === option.value ? "popover-item active" : "popover-item"}
                  onClick={() => {
                    onSleepTimer(option.value);
                    setPanel(null);
                  }}
                >
                  <span>{option.label}</span>
                  {option.value === sleep && sleepLeft !== null && (
                    <span className="popover-hint">{formatTime(sleepLeft)}</span>
                  )}
                </button>
              ))}
              {sleepLeft !== null && <span className="popover-hint">Осталось: {formatTime(sleepLeft)}</span>}
            </div>
          )}

          {panel === "playlist" && track && (
            <div className="player-popover playlist-popover" role="menu" aria-label="Добавить в плейлист">
              <span className="popover-title">Добавить в плейлист</span>
              {playlists.length === 0 && <span className="popover-hint">Плейлистов пока нет — создай первый.</span>}
              {playlists.map((playlist) => {
                const has = playlist.trackIds.includes(track.id);
                return (
                  <button
                    key={playlist.id}
                    type="button"
                    className={has ? "popover-item active" : "popover-item"}
                    disabled={has}
                    onClick={() => addTo(playlist.id)}
                  >
                    <span>{playlist.name}</span>
                    <span className="popover-hint">
                      {has ? (addedId === playlist.id ? "Добавлено" : "Уже есть") : "Добавить"}
                    </span>
                  </button>
                );
              })}
              <div className="popover-new">
                <input
                  type="text"
                  placeholder="Новый плейлист"
                  value={newName}
                  maxLength={60}
                  onChange={(event) => setNewName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") createAndAdd();
                  }}
                />
                <button type="button" className="btn small primary" onClick={createAndAdd}>
                  +
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="player-center">
        <div className="controls">
          <button
            type="button"
            className={shuffle ? "icon-btn active" : "icon-btn"}
            onClick={onToggleShuffle}
            aria-pressed={shuffle}
            title={shuffle ? "Случайный порядок включён" : "Случайный порядок"}
            aria-label="Случайный порядок"
          >
            <svg {...svgProps} width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 4h4v4M4 20 20 4M20 16v4h-4M4 4l5 5M15 15l5 5" />
            </svg>
          </button>
          <button type="button" className="icon-btn" onClick={onPrev} disabled={!track} aria-label="Предыдущий трек">
            <svg {...svgProps}>
              <path d="M6 5h2v14H6zM20 5v14L9 12z" />
            </svg>
          </button>
          <button type="button" className="play-btn" onClick={onTogglePlay} aria-label={isPlaying ? "Пауза" : "Играть"}>
            {isPlaying ? (
              <svg {...svgProps}>
                <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
              </svg>
            ) : (
              <svg {...svgProps}>
                <path d="M7 4v16l13-8z" />
              </svg>
            )}
          </button>
          <button type="button" className="icon-btn" onClick={onNext} disabled={!track} aria-label="Следующий трек">
            <svg {...svgProps}>
              <path d="M16 5h2v14h-2zM4 5v14l11-7z" />
            </svg>
          </button>
          <button
            type="button"
            className={repeatMode !== "off" ? "icon-btn active" : "icon-btn"}
            onClick={onCycleRepeat}
            aria-pressed={repeatMode !== "off"}
            title={repeatTitle}
            aria-label={repeatTitle}
          >
            {repeatMode === "one" ? (
              <svg {...svgProps} width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 2l3 3-3 3" />
                <path d="M4 11V9a4 4 0 0 1 4-4h12" />
                <path d="M7 22l-3-3 3-3" />
                <path d="M20 13v2a4 4 0 0 1-4 4H4" />
                <path d="M11.5 10.5h1.2V15" strokeWidth="1.6" />
              </svg>
            ) : (
              <svg {...svgProps} width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 2l3 3-3 3" />
                <path d="M4 11V9a4 4 0 0 1 4-4h12" />
                <path d="M7 22l-3-3 3-3" />
                <path d="M20 13v2a4 4 0 0 1-4 4H4" />
              </svg>
            )}
          </button>
          <button type="button" className="lyrics-btn" onClick={onExpand} disabled={!track} aria-label="Текст песни">
            <svg {...svgProps} width={18} height={18}>
              <path d="M4 6h16M4 11h11M4 16h14M4 21h8" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
            <span>Текст</span>
          </button>
        </div>
        <div className="seek-row">
          <span>{formatTime(time)}</span>
          <input
            className="seek"
            type="range"
            min={0}
            max={duration > 0 ? duration : 1}
            step={0.1}
            value={Math.min(time, duration || 1)}
            disabled={!track || duration <= 0}
            style={{ ["--progress" as string]: `${progress}%` }}
            onChange={(event) => onSeek(Number(event.target.value))}
            aria-label="Позиция трека"
          />
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      <div className="player-volume">
        <svg {...svgProps} width={18} height={18}>
          <path d="M4 9v6h4l5 4V5L8 9zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          style={{ ["--progress" as string]: `${volume * 100}%` }}
          onChange={(event) => onVolume(Number(event.target.value))}
          aria-label="Громкость"
        />
      </div>
    </footer>
  );
}
