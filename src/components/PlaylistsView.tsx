import { useMemo, useRef, useState } from "react";
import type { Track } from "../lib/audio";
import type { Playlist } from "../hooks/usePlayer";
import { baseName, formatDuration } from "../lib/tracks";
import { saveTextFile } from "../lib/files";

type Props = {
  tracks: Track[];
  playlists: Playlist[];
  currentId: string | null;
  isPlaying: boolean;
  onCreatePlaylist: (name: string) => string;
  onDeletePlaylist: (id: string) => void;
  onRemoveFromPlaylist: (playlistId: string, trackId: string) => void;
  onPlayPlaylist: (trackIds: string[], startIndex?: number) => void;
  onImportPlaylist: (name: string, trackIds: string[]) => string;
};

type ImportedEntry = { path?: string; fileName?: string; title?: string; artist?: string };

export function PlaylistsView({
  tracks,
  playlists,
  currentId,
  isPlaying,
  onCreatePlaylist,
  onDeletePlaylist,
  onRemoveFromPlaylist,
  onPlayPlaylist,
  onImportPlaylist,
}: Props) {
  const [name, setName] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const importInput = useRef<HTMLInputElement>(null);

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

  const exportPlaylist = async () => {
    if (!selected) return;
    const payload = {
      version: 1,
      name: selected.name,
      tracks: selectedTracks.map(({ track }) => ({
        title: track!.title,
        artist: track!.artist,
        album: track!.album ?? "",
        fileName: track!.fileName,
        path: track!.path ?? "",
      })),
    };
    const safeName = selected.name.replace(/[\\/:*?"<>|]/g, "_").trim() || "playlist";
    try {
      const saved = await saveTextFile(`${safeName}.vemsound.json`, JSON.stringify(payload, null, 2));
      setMessage(saved ? `Плейлист «${selected.name}» сохранён в файл.` : null);
    } catch {
      setMessage("Не удалось сохранить плейлист.");
    }
  };

  const importFile = async (file: File) => {
    try {
      const text = await file.text();
      const trimmed = text.trim();
      let playlistName = file.name.replace(/\.[^.]+$/, "");
      let entries: ImportedEntry[] = [];

      if (trimmed.startsWith("{")) {
        const parsed = JSON.parse(trimmed) as { name?: unknown; tracks?: unknown };
        if (typeof parsed.name === "string" && parsed.name.trim()) playlistName = parsed.name.trim();
        if (Array.isArray(parsed.tracks)) {
          entries = parsed.tracks
            .filter((item): item is ImportedEntry => Boolean(item && typeof item === "object"))
            .map((item) => ({
              path: typeof item.path === "string" ? item.path : undefined,
              fileName: typeof item.fileName === "string" ? item.fileName : undefined,
              title: typeof item.title === "string" ? item.title : undefined,
              artist: typeof item.artist === "string" ? item.artist : undefined,
            }));
        }
      } else if (/\.txt$/i.test(file.name)) {
        // Text list: one track per line in the format "Artist - Title".
        entries = trimmed
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line && !line.startsWith("#"))
          .map((line) => {
            const match = line.match(/^(.+?)\s+[-–—]\s+(.+)$/);
            return match
              ? { artist: match[1].trim(), title: match[2].trim() }
              : { title: line };
          });
      } else {
        // M3U / plain list: one path or file name per line.
        entries = trimmed
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line && !line.startsWith("#"))
          .map((line) => ({ path: line, fileName: baseName(line) }));
      }

      if (entries.length === 0) {
        setMessage("В файле не нашлось треков.");
        return;
      }

      const byPath = new Map<string, string>();
      const byFileName = new Map<string, string>();
      const byTitleArtist = new Map<string, string>();
      const byTitle = new Map<string, string[]>();
      for (const track of tracks) {
        if (track.path) byPath.set(track.path.toLowerCase(), track.id);
        byFileName.set(track.fileName.toLowerCase(), track.id);
        byTitleArtist.set(`${track.artist} - ${track.title}`.toLowerCase(), track.id);
        const titleKey = track.title.toLowerCase();
        byTitle.set(titleKey, [...(byTitle.get(titleKey) ?? []), track.id]);
      }

      const ids: string[] = [];
      let missing = 0;
      for (const entry of entries) {
        let found: string | undefined;
        if (entry.path) found = byPath.get(entry.path.toLowerCase());
        if (!found) {
          const fileName = entry.fileName ?? (entry.path ? baseName(entry.path) : undefined);
          if (fileName) found = byFileName.get(fileName.toLowerCase());
        }
        if (!found && entry.title && entry.artist) {
          found = byTitleArtist.get(`${entry.artist} - ${entry.title}`.toLowerCase());
        }
        // Text list fallback: match by title when the artist differs (for example "feat.").
        if (!found && entry.title) {
          const candidates = byTitle.get(entry.title.toLowerCase());
          if (candidates && candidates.length === 1) found = candidates[0];
        }
        if (!found && entry.title && entry.artist) {
          const needle = `${entry.artist} - ${entry.title}`.toLowerCase();
          const byName = [...byFileName.entries()].find(([key]) => key.replace(/\.[^.]+$/, "") === needle);
          if (byName) found = byName[1];
        }
        if (found && !ids.includes(found)) ids.push(found);
        else if (!found) missing++;
      }

      if (ids.length === 0) {
        setMessage(`Не найдено в медиатеке ни одного трека из файла (пропущено: ${missing}).`);
        return;
      }
      const id = onImportPlaylist(playlistName, ids);
      setSelectedId(id);
      setMessage(`Плейлист «${playlistName}» импортирован: треков ${ids.length}${missing > 0 ? `, не найдено: ${missing}` : ""}.`);
    } catch {
      setMessage("Не удалось прочитать файл плейлиста.");
    }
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
        <div className="playlist-io-row">
          <button type="button" className="btn small" onClick={() => importInput.current?.click()}>
            Импортировать плейлист
          </button>
          <span className="hint">
            Файл .json от vemSound, список .m3u или .txt со строками «Автор - Название трека». Треки ищутся в твоей
            медиатеке.
          </span>
          <input
            ref={importInput}
            type="file"
            accept=".json,.m3u,.m3u8,.txt,application/json,audio/x-mpegurl,text/plain"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
              event.target.value = "";
            }}
          />
        </div>
        {message && <p className="notice">{message}</p>}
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
                    <button type="button" className="btn" disabled={selectedTracks.length === 0} onClick={() => void exportPlaylist()}>
                      Экспорт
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
