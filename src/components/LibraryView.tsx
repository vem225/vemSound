import { useEffect, useMemo, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Track } from "../lib/audio";
import { baseName, formatDuration, localFileUrl, trackFromPath } from "../lib/tracks";
import { useLanguage } from "../contexts/LanguageContext";


type ScannedTrack = {
  path: string;
  title: string;
  artist: string;
  album?: string;
  duration: number;
  cover?: string;
};

type Props = {
  tracks: Track[];
  currentId: string | null;
  isPlaying: boolean;
  onAddFiles: (files: FileList | File[]) => void;
  onAddTracks: (tracks: Track[]) => void;
  onSelectTrack: (id: string) => void;
  onRemoveTrack: (id: string) => void;
};

export function LibraryView({ tracks, currentId, isPlaying, onAddFiles, onAddTracks, onSelectTrack, onRemoveTrack }: Props) {
  const { t } = useLanguage();
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Focus the search field when the user presses "/" anywhere in the app.
  useEffect(() => {
    const focusSearch = () => {
      const input = searchInput.current;
      if (!input) return;
      input.focus();
      input.select();
    };
    window.addEventListener("vemsound:focus-search", focusSearch);
    return () => window.removeEventListener("vemsound:focus-search", focusSearch);
  }, []);

  const addFiles = async () => {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!isTauri() || isMobile) {
      filesInput.current?.click();
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const scanned = await invoke<ScannedTrack[]>("pick_audio_files");
      if (!scanned || scanned.length === 0) return;
      const added: Track[] = scanned.map((item) => {
        const track = trackFromPath(item.path, baseName(item.path), "local");
        return {
          ...track,
          title: item.title || track.title,
          artist: item.artist || track.artist,
          album: item.album,
          duration: item.duration || undefined,
          cover: item.cover ? localFileUrl(item.cover) : undefined,
          coverPath: item.cover,
        };
      });
      onAddTracks(added);
      setMessage(t("library.added", { n: added.length }));
    } catch (error) {
      setMessage(typeof error === "string" ? error : t("library.scanFailed"));
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return tracks;
    return tracks.filter((track) =>
      [track.title, track.artist, track.album ?? "", track.fileName].some((field) => field.toLowerCase().includes(needle)),
    );
  }, [tracks, query]);

  const addFolder = async () => {
    // On Android the system folder picker is not available: use the web folder input.
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!isTauri() || isMobile) {
      folderInput.current?.click();
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const folder = await invoke<string | null>("pick_music_folder");
      if (!folder) return;
      const scanned = await invoke<ScannedTrack[]>("scan_folder", { path: folder });
      if (scanned.length === 0) {
        setMessage(t("library.noAudio"));
        return;
      }
      const added: Track[] = scanned.map((item) => {
        const track = trackFromPath(item.path, baseName(item.path), "local");
        return {
          ...track,
          title: item.title || track.title,
          artist: item.artist || track.artist,
          album: item.album,
          duration: item.duration || undefined,
          cover: item.cover ? localFileUrl(item.cover) : undefined,
          coverPath: item.cover,
        };
      });
      onAddTracks(added);
      setMessage(t("library.added", { n: added.length }));
    } catch (error) {
      setMessage(typeof error === "string" ? error : t("library.scanFailed"));
    } finally {
      setBusy(false);
    }
  };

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
        <button type="button" className="btn primary" disabled={busy} onClick={() => void addFiles()}>
          {t("library.addTracks")}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void addFolder()}>
          {busy ? t("library.scanning") : t("library.addFolder")}
        </button>
        <div className="search-wrap">
          <input
            ref={searchInput}
            className="search-input"
            type="search"
            placeholder={t("library.search")}
            value={query}
            title="Поиск (клавиша /)"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setQuery("");
                event.currentTarget.blur();
              }
            }}
          />
          <kbd className="search-kbd">/</kbd>
        </div>
        {message && <span className="hint">{message}</span>}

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
          <h2>{t("library.empty.title")}</h2>
          <p>{t("library.empty.text")}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty">
          <h2>{t("library.noResults.title")}</h2>
          <p>{t("library.noResults.text")}</p>
        </div>
      ) : (
        <ul className="track-list">
          {filtered.map((track, index) => {
            const active = track.id === currentId;
            return (
              <li key={track.id} className="library-track-row">
                <button
                  type="button"
                  className={active ? "track active" : "track"}
                  onClick={() => onSelectTrack(track.id)}
                >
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
                  <span className="track-ext">{track.fileName.split(".").pop()?.toUpperCase() ?? ""}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={t("library.remove")}
                  aria-label={`${t("library.remove")} ${track.title}`}
                  onClick={() => onRemoveTrack(track.id)}
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
