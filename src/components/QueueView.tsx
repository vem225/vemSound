import type { Track } from "../lib/audio";
import { formatDuration } from "../lib/tracks";

type Props = {
  queue: Track[];
  currentId: string | null;
  currentIndex: number;
  isPlaying: boolean;
  onPlay: (index: number) => void;
  onMove: (index: number, delta: number) => void;
  onRemove: (index: number) => void;
  onClear: () => void;
};

export function QueueView({ queue, currentId, currentIndex, isPlaying, onPlay, onMove, onRemove, onClear }: Props) {
  return (
    <div className="queue-view">
      <section className="card">
        <div className="queue-head">
          <div>
            <h2>Очередь воспроизведения</h2>
            <p className="muted">
              Треки играют в этом порядке. Стрелками можно переставить трек, крестиком — убрать из очереди.
            </p>
          </div>
          <button type="button" className="btn" onClick={onClear}>
            Вся медиатека
          </button>
        </div>
      </section>

      {queue.length === 0 ? (
        <section className="card muted-card">
          <p className="muted">Очередь пуста. Добавь треки в медиатеку или запусти плейлист.</p>
        </section>
      ) : (
        <ul className="track-list queue-list">
          {queue.map((track, index) => {
            const active = track.id === currentId;
            return (
              <li key={`${track.id}-${index}`} className="queue-row">
                <button type="button" className={active ? "track active" : "track"} onClick={() => onPlay(index)}>
                  <span className="track-index">{active && isPlaying ? "▶" : index + 1}</span>
                  {track.cover ? (
                    <img className="track-cover" src={track.cover} alt="" />
                  ) : (
                    <span className="track-cover placeholder" aria-hidden="true">
                      ♪
                    </span>
                  )}
                  <span className="track-meta">
                    <span className="track-title">{track.title}</span>
                    <span className="track-artist">
                      {track.artist}
                      {track.album ? ` · ${track.album}` : ""}
                    </span>
                  </span>
                  <span className="track-duration">{formatDuration(track.duration)}</span>
                </button>
                <div className="queue-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    title="Выше"
                    aria-label="Переставить выше"
                    disabled={index === 0}
                    onClick={() => onMove(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Ниже"
                    aria-label="Переставить ниже"
                    disabled={index === queue.length - 1}
                    onClick={() => onMove(index, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Убрать из очереди"
                    aria-label="Убрать из очереди"
                    onClick={() => onRemove(index)}
                  >
                    ×
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {currentIndex < 0 && queue.length > 0 && (
        <p className="hint queue-hint">Текущий трек не входит в эту очередь и доиграет сам.</p>
      )}
    </div>
  );
}
