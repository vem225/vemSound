import { useEffect, useMemo, useRef } from "react";
import type { RepeatMode } from "../hooks/usePlayer";
import type { Track } from "../lib/audio";
import { activeLineIndex, lineProgress, type LyricLine } from "../lib/lyrics";
import { formatDuration } from "../lib/tracks";
import { Visualizer, type VisualizerMode, type VisualizerEffects } from "./Visualizer";

export type LyricsState = {
  status: "idle" | "loading" | "ready" | "empty" | "error";
  lines: LyricLine[];
  synced: boolean;
  error?: string;
};

type Props = {
  track: Track;
  isPlaying: boolean;
  time: number;
  duration: number;
  lyrics: LyricsState;
  visualizer: boolean;
  visualizerMode: VisualizerMode;
  visualizerEffects: VisualizerEffects;
  volume: number;
  lyricsOffset: number;
  onLyricsOffset: (delta: number) => void;
  repeatMode: RepeatMode;
  shuffle: boolean;
  onCycleRepeat: () => void;
  onToggleShuffle: () => void;
  onToggleVisualizer: () => void;
  onVisualizerMode: (mode: VisualizerMode) => void;
  onToggleVisualizerEffect: (key: keyof VisualizerEffects) => void;
  onVolume: (value: number) => void;
  getAnalyser: () => AnalyserNode | null;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (seconds: number) => void;
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, "0")}`;
}

const svg = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "currentColor",
};

export function NowPlaying({
  track,
  isPlaying,
  time,
  duration,
  lyrics,
  visualizer,
  visualizerMode,
  visualizerEffects,
  volume,
  lyricsOffset,
  onLyricsOffset,
  repeatMode,
  shuffle,
  onCycleRepeat,
  onToggleShuffle,
  onToggleVisualizer,
  onVisualizerMode,
  onToggleVisualizerEffect,
  onVolume,
  getAnalyser,
  onClose,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
}: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const lyricsTime = Math.max(0, time + lyricsOffset);
  const active = useMemo(
    () => (lyrics.synced ? activeLineIndex(lyrics.lines, lyricsTime) : -1),
    [lyrics.lines, lyrics.synced, lyricsTime],
  );
  const progress = lyrics.synced && active >= 0 ? lineProgress(lyrics.lines, active, lyricsTime) : 0;
  const seekProgress = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;

  useEffect(() => {
    const container = listRef.current;
    const node = active >= 0 ? lineRefs.current[active] : null;
    if (!container || !node) return;
    const target = node.offsetTop - container.clientHeight / 2 + node.clientHeight / 2;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollTo({ top: Math.max(0, target), behavior: reduce ? "auto" : "smooth" });
  }, [active, lyrics.lines]);

  const coverStyle = track.cover ? { backgroundImage: `url("${track.cover}")` } : undefined;

  return (
    <section className="now-playing" aria-label="Сейчас играет">
      <div className="np-backdrop" style={coverStyle} aria-hidden="true" />
      <Visualizer getAnalyser={getAnalyser} playing={isPlaying} enabled={visualizer} mode={visualizerMode} effects={visualizerEffects} />

      <header className="np-top">
        <button type="button" className="np-btn" onClick={onClose} aria-label="Свернуть">
          <svg {...svg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
          <span>Свернуть</span>
        </button>
        <div className="np-top-center">
          <span className="np-label">Сейчас играет</span>
          {lyrics.status === "ready" && lyrics.synced && (
            <div className="np-offset" title="Сдвиг текста, если строки отстают или спешат">
              <button type="button" className="np-offset-btn" onClick={() => onLyricsOffset(-0.5)} aria-label="Текст раньше на 0,5 секунды">
                −0,5с
              </button>
              <span className="np-offset-value">
                {lyricsOffset > 0 ? "+" : ""}
                {lyricsOffset.toFixed(1)}с
              </span>
              <button type="button" className="np-offset-btn" onClick={() => onLyricsOffset(0.5)} aria-label="Текст позже на 0,5 секунды">
                +0,5с
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          className={visualizer ? "np-btn active" : "np-btn"}
          onClick={onToggleVisualizer}
          aria-pressed={visualizer}
        >
          <svg {...svg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M3 14c2 0 2-4 4-4s2 4 4 4 2-6 4-6 2 6 4 6 2-3 2-3" />
          </svg>
          <span>Светомузыка</span>
        </button>
      </header>

      <div className="np-body">
        <div className="np-left">
          <div className={isPlaying ? "np-art playing" : "np-art"} style={coverStyle}>
            {!track.cover && <span aria-hidden="true">♪</span>}
            <i className="np-ring r1" aria-hidden="true" />
            <i className="np-ring r2" aria-hidden="true" />
          </div>
          <div className="np-meta">
            <h2 className="np-title">{track.title}</h2>
            <p className="np-artist">
              {track.artist}
              {track.album ? ` · ${track.album}` : ""}
            </p>
          </div>

          <div className="np-seek">
            <span>{formatTime(time)}</span>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 1}
              step={0.1}
              value={Math.min(time, duration || 1)}
              disabled={duration <= 0}
              style={{ ["--progress" as string]: `${seekProgress}%` }}
              onChange={(event) => onSeek(Number(event.target.value))}
              aria-label="Позиция трека"
            />
            <span>{formatTime(duration || track.duration || 0)}</span>
          </div>

          <div className="np-volume">
            <svg {...svg} width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M4 9v6h4l5 4V5L8 9zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" />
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

          <div className="np-controls">
            <button
              type="button"
              className={shuffle ? "np-icon active" : "np-icon"}
              onClick={onToggleShuffle}
              aria-pressed={shuffle}
              title={shuffle ? "Случайный порядок включён" : "Случайный порядок"}
              aria-label="Случайный порядок"
            >
              <svg {...svg} width={19} height={19} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 4h4v4M4 20 20 4M20 16v4h-4M4 4l5 5M15 15l5 5" />
              </svg>
            </button>
            <button type="button" className="np-icon" onClick={onPrev} aria-label="Предыдущий трек">
              <svg {...svg}>
                <path d="M6 5h2v14H6zM20 5v14L9 12z" />
              </svg>
            </button>
            <button type="button" className="np-play" onClick={onTogglePlay} aria-label={isPlaying ? "Пауза" : "Играть"}>
              {isPlaying ? (
                <svg {...svg}>
                  <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
                </svg>
              ) : (
                <svg {...svg}>
                  <path d="M7 4v16l13-8z" />
                </svg>
            )}
            </button>
            <button type="button" className="np-icon" onClick={onNext} aria-label="Следующий трек">
              <svg {...svg}>
                <path d="M16 5h2v14h-2zM4 5v14l11-7z" />
              </svg>
            </button>
            <button
              type="button"
              className={repeatMode !== "off" ? "np-icon active" : "np-icon"}
              onClick={onCycleRepeat}
              aria-pressed={repeatMode !== "off"}
              title={repeatMode === "off" ? "Повтор выключен" : repeatMode === "all" ? "Повтор всех треков" : "Повтор одного трека"}
              aria-label="Повтор"
            >
              <svg {...svg} width={19} height={19} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 2l3 3-3 3" />
                <path d="M4 11V9a4 4 0 0 1 4-4h12" />
                <path d="M7 22l-3-3 3-3" />
                <path d="M20 13v2a4 4 0 0 1-4 4H4" />
                {repeatMode === "one" && <path d="M11.5 10.5h1.2V15" strokeWidth="1.6" />}
              </svg>
            </button>
          </div>

          {visualizer && (
            <div className="np-visualizer-settings">
              <label className="np-vs-row">
                <span>Режим светомузыки</span>
                <select value={visualizerMode} onChange={(event) => onVisualizerMode(event.target.value as VisualizerMode)}>
                  <option value="bars">Бары</option>
                  <option value="wave">Волна</option>
                  <option value="circle">Круг</option>
                  <option value="particles">Частицы</option>
                  <option value="clouds">Облака</option>
                  <option value="spectrum">Спектр</option>
                  <option value="pulse">Пульс</option>
                </select>
              </label>
              <div className="np-effects">
                {(
                  [
                    ["clouds", "Облака"],
                    ["bars", "Бары"],
                    ["wave", "Волна"],
                    ["particles", "Частицы"],
                    ["glow", "Свечение"],
                    ["mirror", "Отражение"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="np-effect">
                    <input
                      type="checkbox"
                      checked={visualizerEffects[key]}
                      onChange={() => onToggleVisualizerEffect(key)}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="np-lyrics-wrap">
          {lyrics.status === "loading" && (
            <div className="np-lyrics-state">
              <span className="np-spinner" aria-hidden="true" />
              <p>Ищу текст песни…</p>
            </div>
          )}
          {lyrics.status === "error" && (
            <div className="np-lyrics-state">
              <p>Текст не загрузился</p>
              <span className="hint">{lyrics.error}</span>
            </div>
          )}
          {lyrics.status === "empty" && (
            <div className="np-lyrics-state">
              <p>Текста для этой песни пока нет</p>
              <span className="hint">Поиск идёт по открытой базе LRCLIB. Попробуй другой трек.</span>
            </div>
          )}
          {lyrics.status === "ready" && (
            <div className={lyrics.synced ? "np-lyrics synced" : "np-lyrics"} ref={listRef}>
              {!lyrics.synced && (
                <span className="np-lyrics-badge">
                  {formatDuration(duration || track.duration)}
                  {" · "}текст без синхронизации
                </span>
              )}
              {lyrics.lines.map((line, index) => {
                const isActive = index === active;
                const isPast = active >= 0 && index < active;
                const style = isActive ? { ["--fill" as string]: `${Math.round(progress * 100)}%` } : undefined;
                return (
                  <p
                    key={`${line.time ?? "p"}-${index}`}
                    ref={(node) => {
                      lineRefs.current[index] = node;
                    }}
                    className={isActive ? "np-line active" : isPast ? "np-line past" : "np-line"}
                    style={style}
                    onClick={() => {
                      if (line.time !== null) onSeek(Math.max(0, line.time - lyricsOffset));
                    }}
                  >
                    {line.text}
                  </p>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
