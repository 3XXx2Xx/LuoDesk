import type { LyricLine as AmllLyricLine, LyricWord as AmllLyricWord } from "@applemusic-like-lyrics/core";
import type { LyricLine as ProtocolLyricLine, MusicLyrics, MusicState } from "../protocol/types";

/**
 * Client-side high-precision 60fps playback position interpolation.
 * Strictly follows docs/API_CONTRACT.md:
 *   positionMs + (nowMs + clockOffsetMs - serverTimestampMs) * playbackRate
 */
export function interpolatePlaybackPositionMs(
  music: Pick<
    MusicState,
    "playbackState" | "positionMs" | "durationMs" | "playbackRate" | "serverTimestampMs"
  >,
  nowMs: number,
  clockOffsetMs = 0,
): number {
  const basePos = Number.isFinite(music.positionMs) ? music.positionMs : 0;
  const maxDuration = music.durationMs > 0 ? music.durationMs : Number.MAX_SAFE_INTEGER;

  if (music.playbackState !== "playing" || music.playbackRate <= 0) {
    return Math.round(Math.min(maxDuration, Math.max(0, basePos)));
  }

  const elapsed = Math.max(0, nowMs + clockOffsetMs - music.serverTimestampMs);
  const interpolated = basePos + elapsed * music.playbackRate;
  return Math.round(Math.min(maxDuration, Math.max(0, interpolated)));
}

/**
 * Convert LuoDesk protocol MusicLyrics lines to `@applemusic-like-lyrics/core` LyricLine[].
 */
export function toAmllLyricLines(
  lyrics: MusicLyrics | undefined,
  options?: {
    showTranslation?: boolean;
    showRomanization?: boolean;
    durationMs?: number;
  },
): AmllLyricLine[] {
  if (!lyrics || lyrics.lines.length === 0) {
    return [];
  }

  const showTranslation = options?.showTranslation ?? true;
  const showRomanization = options?.showRomanization ?? false;
  const fallbackEnd = options?.durationMs ?? 0;

  return lyrics.lines.map((line: ProtocolLyricLine, idx: number) => {
    const nextLine = lyrics.lines[idx + 1];
    const startTime = Math.max(0, Math.round(line.startMs));
    const computedEnd =
      line.endMs !== undefined
        ? Math.max(startTime + 120, Math.round(line.endMs))
        : nextLine
          ? Math.max(startTime + 120, Math.round(nextLine.startMs))
          : Math.max(startTime + 3500, Math.round(fallbackEnd));

    const words: AmllLyricWord[] =
      line.words && line.words.length > 0
        ? line.words.map((w) => ({
            startTime: Math.max(0, Math.round(w.startMs)),
            endTime: Math.max(Math.round(w.startMs) + 30, Math.round(w.endMs)),
            word: w.text,
          }))
        : [
            {
              startTime,
              endTime: computedEnd,
              word: line.text,
            },
          ];

    return {
      words,
      translatedLyric: showTranslation ? line.translatedText ?? "" : "",
      romanLyric: showRomanization ? line.romanizedText ?? "" : "",
      startTime,
      endTime: computedEnd,
      isBG: Boolean(line.isBackground),
      isDuet: false,
    };
  });
}

/**
 * Locate the currently active lyric line index for Dashboard preview & fallback display.
 */
export function findActiveLyricIndex(lines: ProtocolLyricLine[], positionMs: number): number {
  if (lines.length === 0) return -1;
  let active = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line && line.startMs <= positionMs + 80) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export function formatDurationMs(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
