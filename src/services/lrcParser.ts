export interface SyncedLyricLine {
  time: number; // seconds
  text: string;
}

export interface ParsedLyricsResult {
  isSynced: boolean;
  lines: SyncedLyricLine[];
  plainLines: string[];
}

const TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_REGEX = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
const META_TAG_REGEX = /^\[(ar|ti|al|au|by|length|re|ve|tool):.*\]$/i;

export function formatLrcTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const centis = Math.floor((safe - Math.floor(safe)) * 100);
  return `[${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(
    centis
  ).padStart(2, "0")}]`;
}

export function formatLyricBadgeTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function parseLyrics(raw: string): ParsedLyricsResult {
  if (!raw || !raw.trim()) {
    return { isSynced: false, lines: [], plainLines: [] };
  }

  const rawLines = raw.split(/\r?\n/);
  let offsetSec = 0;

  for (const line of rawLines) {
    const offMatch = line.trim().match(OFFSET_REGEX);
    if (offMatch) {
      offsetSec = Number(offMatch[1]) / 1000;
    }
  }

  const syncedLines: SyncedLyricLine[] = [];
  const plainLines: string[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (OFFSET_REGEX.test(trimmed) || META_TAG_REGEX.test(trimmed)) continue;

    TIMESTAMP_REGEX.lastIndex = 0;
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = TIMESTAMP_REGEX.exec(trimmed)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] || "0";
      const frac =
        fracRaw.length === 3
          ? Number(fracRaw) / 1000
          : fracRaw.length === 2
          ? Number(fracRaw) / 100
          : Number(fracRaw) / 10;
      const totalSec = Math.max(0, mins * 60 + secs + frac - offsetSec);
      timestamps.push(totalSec);
    }

    const strippedText = trimmed.replace(TIMESTAMP_REGEX, "").trim();

    if (timestamps.length > 0) {
      for (const ts of timestamps) {
        syncedLines.push({
          time: ts,
          text: strippedText,
        });
      }
    } else if (strippedText) {
      plainLines.push(strippedText);
    }
  }

  if (syncedLines.length > 0) {
    syncedLines.sort((a, b) => a.time - b.time);
    return {
      isSynced: true,
      lines: syncedLines,
      plainLines: syncedLines.map((l) => l.text).filter(Boolean),
    };
  }

  return {
    isSynced: false,
    lines: [],
    plainLines,
  };
}

export function getActiveLyricIndex(
  lines: SyncedLyricLine[],
  currentTime: number,
  leadSeconds = 0.15
): number {
  if (lines.length === 0) return -1;
  const target = currentTime + leadSeconds;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= target) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export interface LyricDisplayItem {
  kind: "lyric" | "instrumental";
  time: number;
  endTime: number;
  text: string;
  lineIndex: number;
}

const INSTRUMENTAL_REGEX = /^(?:\.\.\.|···|♪+|\[?\s*instrumental\s*\]?|\[?\s*musik\s*\]?|\[?\s*interlude\s*\]?)$/i;

export function buildLyricDisplayItems(
  lines: SyncedLyricLine[],
  totalDuration = 0
): LyricDisplayItem[] {
  if (lines.length === 0) return [];
  const items: LyricDisplayItem[] = [];

  // Long intro instrumental gap (>= 5s before the very first lyric line)
  if (lines[0].time >= 5) {
    items.push({
      kind: "instrumental",
      time: 0,
      endTime: lines[0].time,
      text: "",
      lineIndex: -1,
    });
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nextTime =
      i + 1 < lines.length
        ? lines[i + 1].time
        : Math.max(line.time + 5, totalDuration || line.time + 6);

    const trimmed = line.text.trim();
    const isExplicitBlank = !trimmed || INSTRUMENTAL_REGEX.test(trimmed);

    if (isExplicitBlank) {
      items.push({
        kind: "instrumental",
        time: line.time,
        endTime: nextTime,
        text: "",
        lineIndex: i,
      });
    } else {
      items.push({
        kind: "lyric",
        time: line.time,
        endTime: nextTime,
        text: trimmed,
        lineIndex: i,
      });

      // Interlude instrumental gap >= 6.5s between consecutive sung lines
      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        const gap = nextLine.time - line.time;
        if (gap >= 6.5 && nextLine.text.trim()) {
          const gapStart = line.time + 3.2;
          if (nextLine.time - gapStart >= 3.2) {
            items.push({
              kind: "instrumental",
              time: gapStart,
              endTime: nextLine.time,
              text: "",
              lineIndex: -1,
            });
          }
        }
      }
    }
  }

  return items;
}

export function serializeSyncedLyrics(lines: SyncedLyricLine[]): string {
  return lines
    .slice()
    .sort((a, b) => a.time - b.time)
    .map((l) => `${formatLrcTimestamp(l.time)} ${l.text}`.trim())
    .join("\n");
}
