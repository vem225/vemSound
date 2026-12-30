import type { Track } from "../lib/audio";

type Props = {
  track: Track | null;
  isPlaying: boolean;
  time: number;
  duration: number;
  volume: number;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (seconds: number) => void;
  onVolume: (value: number) => void;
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

export function PlayerBar({
  track,
  isPlaying,
  time,
  duration,
  volume,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolume,
}: Props) {
  const progress = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;

  return (
    <footer className={track ? "player" : "player idle"}>
      <div className="player-track">
        <div className={isPlaying ? "cover playing" : "cover"} aria-hidden="true">
          <span />
        </div>
        <div className="player-meta">
          <span className="player-title">{track?.title ?? "Ничего не играет"}</span>
          <span className="player-artist">{track?.artist ?? "Добавь треки в «Мою музыку»"}</span>
        </div>
      </div>

      <div className="player-center">
        <div className="controls">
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
