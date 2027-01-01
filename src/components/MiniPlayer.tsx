import type { Track } from "../lib/audio";

type Props = {
  track: Track | null;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
};

const svg = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "currentColor",
};

export function MiniPlayer({ track, isPlaying, onTogglePlay, onNext, onPrev, onClose }: Props) {
  return (
    <div className="mini-player">
      <div className="mini-track">
        {track?.cover ? <img className="mini-cover" src={track.cover} alt="" /> : <span className="mini-cover placeholder">♪</span>}
        <div className="mini-meta">
          <span className="mini-title">{track?.title ?? "Ничего не играет"}</span>
          <span className="mini-artist">{track?.artist ?? "vemSound"}</span>
        </div>
      </div>
      <div className="mini-controls">
        <button type="button" className="mini-btn" onClick={onPrev} disabled={!track} aria-label="Предыдущий трек">
          <svg {...svg}>
            <path d="M6 5h2v14H6zM20 5v14L9 12z" />
          </svg>
        </button>
        <button type="button" className="mini-play" onClick={onTogglePlay} aria-label={isPlaying ? "Пауза" : "Играть"}>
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
        <button type="button" className="mini-btn" onClick={onNext} disabled={!track} aria-label="Следующий трек">
          <svg {...svg}>
            <path d="M16 5h2v14h-2zM4 5v14l11-7z" />
          </svg>
        </button>
        <button type="button" className="mini-btn" onClick={onClose} title="Вернуть полное окно" aria-label="Вернуть полное окно">
          <svg {...svg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </svg>
        </button>
      </div>
    </div>
  );
}
