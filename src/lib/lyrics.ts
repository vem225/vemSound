export type LyricLine = {
  /** Start time in seconds. Null for lines without timestamps (plain lyrics). */
  time: number | null;
  text: string;
};

export type LyricsData = {
  synced: string | null;
  plain: string | null;
};

const TIME_TAG = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
const WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

function toSeconds(minutes: string, seconds: string): number {
  return Number(minutes) * 60 + Number(seconds.replace(":", "."));
}

/** Parses LRC (timestamps per line) or plain text into timed lyric lines. */
export function parseLyrics(data: LyricsData | null): { lines: LyricLine[]; synced: boolean } {
  if (!data) return { lines: [], synced: false };

  const lrc = data.synced?.trim();
  if (lrc) {
    const lines: LyricLine[] = [];
    for (const raw of lrc.split(/\r?\n/)) {
      const times: number[] = [];
      let match: RegExpExecArray | null;
      TIME_TAG.lastIndex = 0;
      while ((match = TIME_TAG.exec(raw)) !== null) {
        times.push(toSeconds(match[1], match[2]));
      }
      const text = raw.replace(TIME_TAG, "").replace(WORD_TAG, "").trim();
      if (times.length === 0) {
        if (text) lines.push({ time: null, text });
        continue;
      }
      for (const time of times) {
        lines.push({ time, text: text || "♪" });
      }
    }
    lines.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
    const timed = lines.filter((line) => line.time !== null);
    if (timed.length > 0) {
      return { lines: lines.filter((line) => line.time !== null || line.text), synced: true };
    }
  }

  const plain = data.plain?.trim();
  if (plain) {
    return {
      lines: plain
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((text) => ({ time: null, text })),
      synced: false,
    };
  }

  return { lines: [], synced: false };
}

/** Index of the line that is playing at `time` (synced lyrics). */
export function activeLineIndex(lines: LyricLine[], time: number): number {
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    const at = lines[i].time;
    if (at === null) continue;
    if (at <= time + 0.15) active = i;
    else break;
  }
  return active;
}

/** Progress 0..1 of the active line until the next line starts. */
export function lineProgress(lines: LyricLine[], index: number, time: number): number {
  const current = lines[index];
  if (!current || current.time === null) return 0;
  let next: number | null = null;
  for (let i = index + 1; i < lines.length; i++) {
    if (lines[i].time !== null) {
      next = lines[i].time;
      break;
    }
  }
  const end = next ?? current.time + 6;
  const span = Math.max(0.4, end - current.time);
  return Math.max(0, Math.min(1, (time - current.time) / span));
}
