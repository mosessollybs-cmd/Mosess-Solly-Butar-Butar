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

export function serializeSyncedLyrics(lines: SyncedLyricLine[]): string {
  return lines
    .slice()
    .sort((a, b) => a.time - b.time)
    .map((l) => `${formatLrcTimestamp(l.time)} ${l.text}`.trim())
    .join("\n");
}
