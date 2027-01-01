export type SourceOption = {
  id: string;
  name: string;
  note: string;
};

export const LYRICS_SOURCES: SourceOption[] = [
  { id: "lrclib", name: "LRCLIB", note: "Синхронизированные строки, открытая база" },
  { id: "lyricsovh", name: "lyrics.ovh", note: "Обычный текст без синхронизации" },
  { id: "lyrist", name: "Lyrist", note: "Обычный текст, база Musixmatch" },
  { id: "chartlyrics", name: "ChartLyrics", note: "Запасной вариант, обычный текст" },
];

export const COVER_SOURCES: SourceOption[] = [
  { id: "itunes", name: "iTunes", note: "Каталог Apple, обложки в хорошем качестве" },
  { id: "deezer", name: "Deezer", note: "Открытый каталог Deezer" },
  { id: "coverart", name: "Cover Art Archive", note: "Обложки от MusicBrainz и Internet Archive" },
  { id: "theaudiodb", name: "TheAudioDB", note: "Запасной вариант" },
];

export const DEFAULT_LYRICS_SOURCES = ["lrclib", "lyricsovh", "lyrist"];
export const DEFAULT_COVER_SOURCES = ["itunes", "deezer", "coverart"];

const LYRICS_KEY = "vemsound.sources.lyrics";
const COVERS_KEY = "vemsound.sources.covers";

function loadList(key: string, allowed: SourceOption[], defaults: string[]): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return [...defaults];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [...defaults];
    const allowedIds = new Set(allowed.map((item) => item.id));
    return parsed.filter((item): item is string => typeof item === "string" && allowedIds.has(item));
  } catch {
    return [...defaults];
  }
}

function saveList(key: string, list: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // storage may be unavailable
  }
}

export function loadLyricsSources(): string[] {
  return loadList(LYRICS_KEY, LYRICS_SOURCES, DEFAULT_LYRICS_SOURCES);
}

export function loadCoverSources(): string[] {
  return loadList(COVERS_KEY, COVER_SOURCES, DEFAULT_COVER_SOURCES);
}

export function saveLyricsSources(list: string[]): void {
  saveList(LYRICS_KEY, list);
}

export function saveCoverSources(list: string[]): void {
  saveList(COVERS_KEY, list);
}
