import { convertFileSrc, isTauri } from "@tauri-apps/api/core";
import type { Track } from "./audio";

export function parseFileName(fileName: string): { artist: string; title: string } {
  const base = fileName.replace(/\.[^.]+$/, "").trim();
  const match = base.match(/^(.+?)\s+-\s+(.+)$/);
  if (match) return { artist: match[1].trim(), title: match[2].trim() };
  return { artist: "Неизвестный исполнитель", title: base || "Без названия" };
}

export function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Base file name from a Windows or POSIX path. */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

/** Local file URL that works inside Tauri (asset protocol). */
export function localFileUrl(path: string): string {
  if (!isTauri()) return path;
  // The "v" query keeps the browser from reusing a cached no-CORS response
  // from older app versions, which would make Web Audio output silence.
  return `${convertFileSrc(path)}?v=1`;
}

/** Builds a library track from a file saved on disk. */
export function trackFromPath(path: string, fileName: string, source: Track["source"]): Track {
  const { artist, title } = parseFileName(fileName);
  return {
    id: makeId(),
    title,
    artist,
    url: localFileUrl(path),
    fileName,
    path,
    source,
  };
}

export function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return "";
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
}

export function formatSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}
