import { useRef, useState } from "react";
import type { Track } from "../lib/audio";

type Props = {
  tracks: Track[];
  currentId: string | null;
  isPlaying: boolean;
  onAddFiles: (files: FileList | File[]) => void;
  onSelectTrack: (id: string) => void;
};

export function LibraryView({ tracks, currentId, isPlaying, onAddFiles, onSelectTrack }: Props) {
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <div
      className={dragging ? "library dragging" : "library"}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (event.dataTransfer.files.length > 0) onAddFiles(event.dataTransfer.files);
      }}
    >
      <div className="library-actions">
        <button type="button" className="btn primary" onClick={() => filesInput.current?.click()}>
          Добавить треки
        </button>
        <button type="button" className="btn" onClick={() => folderInput.current?.click()}>
          Добавить папку
        </button>
        <span className="hint">MP3, FLAC, OGG, OPUS, WAV, M4A · или перетащи файлы сюда</span>

        <input
          ref={filesInput}
          type="file"
          accept="audio/*,.mp3,.flac,.ogg,.opus,.wav,.m4a,.aac"
          multiple
          hidden
          onChange={(event) => {
            if (event.target.files) onAddFiles(event.target.files);
            event.target.value = "";
          }}
        />
        {/* webkitdirectory is not in React's type map, so spread it */}
        <input
          ref={folderInput}
          type="file"
          multiple
          hidden
          {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
          onChange={(event) => {
            if (event.target.files) onAddFiles(event.target.files);
            event.target.value = "";
          }}
        />
      </div>

      {tracks.length === 0 ? (
        <div className="empty">
          <div className="empty-art" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <h2>Здесь пока тихо</h2>
          <p>Добавь свою музыку — файлы или целую папку. Файлы не загружаются в сеть, всё остаётся на устройстве.</p>
        </div>
      ) : (
        <ul className="track-list">
          {tracks.map((track, index) => {
            const active = track.id === currentId;
            return (
              <li key={track.id}>
                <button
                  type="button"
                  className={active ? "track active" : "track"}
                  onClick={() => onSelectTrack(track.id)}
                >
                  <span className="track-index">{active && isPlaying ? "▶" : index + 1}</span>
                  <span className="track-meta">
                    <span className="track-title">{track.title}</span>
                    <span className="track-artist">{track.artist}</span>
                  </span>
                  <span className="track-ext">{track.fileName.split(".").pop()?.toUpperCase() ?? ""}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
