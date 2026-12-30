import { useMemo, useState } from "react";
import type { Track } from "../lib/audio";
import type { Playlist } from "../hooks/usePlayer";
import { formatDuration } from "../lib/tracks";

type Props = {
  tracks: Track[];
  playlists: Playlist[];
  currentId: string | null;
  isPlaying: boolean;
  onCreatePlaylist: (name: string) => string;
  onDeletePlaylist: (id: string) => void;
  onRemoveFromPlaylist: (playlistId: string, trackId: string) => void;
  onPlayPlaylist: (trackIds: string[], startIndex?: number) => void;
};

export function PlaylistsView({
  tracks,
  playlists,
  currentId,
  isPlaying,
  onCreatePlaylist,
  onDeletePlaylist,
  onRemoveFromPlaylist,
  onPlayPlaylist,
}: Props) {
  const [name, setName] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const trackMap = useMemo(() => new Map(tracks.map((track) => [track.id, track])), [tracks]);
  const selected = playlists.find((playlist) => playlist.id === selectedId) ?? null;
  const selectedTracks = selected
    ? selected.trackIds.map((id, index) => ({ id, index, track: trackMap.get(id) })).filter((item) => item.track)
    : [];

  const create = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const id = onCreatePlaylist(trimmed);
    setName("");
    setSelectedId(id);
  };

  return (
    <div className="playlists-view">
      <section className="card">
        <h2>Плейлисты</h2>
        <p className="muted">
          Создай плейлист, а потом добавляй в него треки кнопкой со значком «+» на панели плеера. Медиатека и
          плейлисты сохраняются на устройстве и остаются после перезапуска и обновления.
        </p>
        <div className="url-row">
          <input
            type="text"
            placeholder="Название плейлиста"
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") create();
            }}
          />
          <button type="button" className="btn primary" disabled={!name.trim()} onClick={create}>
            Создать
          </button>
        </div>
      </section>

      {playlists.length === 0 ? (
        <section className="card muted-card">
          <p className="muted">Плейлистов пока нет. Создай первый — например, «Любимое».</p>
        </section>
      ) : (
        <div className="playlists-grid">
          <section className="card playlist-list-card">
            <h2>Все плейлисты</h2>
            <ul className="archive-list">
              {playlists.map((playlist) => (
                <li key={playlist.id}>
                  <button
                    type="button"
                    className={selectedId === playlist.id ? "archive-item active" : "archive-item"}
                    onClick={() => setSelectedId(playlist.id)}
                  >
                    <span className="archive-meta">
                      <span className="archive-title">{playlist.name}</span>
                      <span className="archive-creator">треков: {playlist.trackIds.length}</span>
                    </span>
                    <span className="archive-open">{selectedId === playlist.id ? "Открыт" : "Открыть"}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="card playlist-detail-card">
            {!selected && <p className="muted">Выбери плейлист из списка.</p>}
            {selected && (
              <>
                <div className="playlist-head">
                  <div>
                    <h2>{selected.name}</h2>
                    <p className="muted">треков: {selected.trackIds.length}</p>
                  </div>
                  <div className="playlist-head-actions">
                    <button
                      type="button"
                      className="btn primary"
                      disabled={selectedTracks.length === 0}
                      onClick={() => onPlayPlaylist(selected.trackIds, 0)}
                    >
                      Играть
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        onDeletePlaylist(selected.id);
                        setSelectedId(null);
                      }}
                    >
                      Удалить
                    </button>
                  </div>
                </div>

                {selectedTracks.length === 0 ? (
                  <p className="muted hint">Здесь пока пусто. Нажми «+» в панели плеера, когда играет нужный трек.</p>
                ) : (
                  <ul className="track-list">
                    {selectedTracks.map(({ track, index, id }) => {
                      const active = id === currentId;
                      return (
                        <li key={id} className="playlist-track-row">
                          <button
                            type="button"
                            className={active ? "track active" : "track"}
                            onClick={() => onPlayPlaylist(selected.trackIds, index)}
                          >
                            <span className="track-index">{active && isPlaying ? "▶" : index + 1}</span>
                            {track!.cover ? (
                              <img className="track-cover" src={track!.cover} alt="" />
                            ) : (
                              <span className="track-cover placeholder" aria-hidden="true">
                                ♪
                              </span>
                            )}
                            <span className="track-meta">
                              <span className="track-title">{track!.title}</span>
                              <span className="track-artist">{track!.artist}</span>
                            </span>
                            <span className="track-duration">{formatDuration(track!.duration)}</span>
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Убрать из плейлиста"
                            aria-label="Убрать из плейлиста"
                            onClick={() => onRemoveFromPlaylist(selected.id, id)}
                          >
                            ×
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
