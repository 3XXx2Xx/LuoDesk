import { describe, expect, it } from "vitest";
import {
  findActiveLyricIndex,
  formatDurationMs,
  interpolatePlaybackPositionMs,
  toAmllLyricLines,
} from "../services/lyricAdapter";
import type { MusicLyrics } from "../protocol/types";

describe("lyricAdapter: 60fps interpolation & AMLL line conversion", () => {
  it("interpolates playback position using clockOffsetMs and clamps to durationMs", () => {
    const music = {
      playbackState: "playing" as const,
      positionMs: 10_000,
      durationMs: 60_000,
      playbackRate: 1.0,
      serverTimestampMs: 1_000_000,
    };

    // Client clock is 150ms behind server -> clockOffsetMs = +150
    const interpolated = interpolatePlaybackPositionMs(music, 1_002_000, 150);
    expect(interpolated).toBe(12_150);

    // Clamps to durationMs
    expect(interpolatePlaybackPositionMs(music, 1_100_000, 0)).toBe(60_000);

    // Paused music stays frozen at positionMs
    expect(
      interpolatePlaybackPositionMs(
        { ...music, playbackState: "paused", playbackRate: 0 },
        1_020_000,
        150,
      ),
    ).toBe(10_000);
  });

  it("converts word-level YRC and fallback LRC lines into AMLL LyricLine[]", () => {
    const lyrics: MusicLyrics = {
      trackKey: "trk-amll",
      source: "netease_yrc",
      hasWordTimings: true,
      hasTranslation: true,
      lines: [
        {
          startMs: 1000,
          endMs: 5000,
          text: "星河入梦",
          translatedText: "Starlight enters the dream",
          words: [
            { startMs: 1000, endMs: 2500, text: "星河" },
            { startMs: 2500, endMs: 5000, text: "入梦" },
          ],
        },
        {
          startMs: 6000,
          text: "回响不止",
          translatedText: "Echoes endlessly",
          isBackground: true,
        },
      ],
    };

    const converted = toAmllLyricLines(lyrics, { showTranslation: true, durationMs: 12000 });
    expect(converted).toHaveLength(2);
    expect(converted[0]?.words).toEqual([
      { startTime: 1000, endTime: 2500, word: "星河" },
      { startTime: 2500, endTime: 5000, word: "入梦" },
    ]);
    expect(converted[0]?.translatedLyric).toBe("Starlight enters the dream");
    expect(converted[1]?.words).toEqual([{ startTime: 6000, endTime: 12000, word: "回响不止" }]);
    expect(converted[1]?.isBG).toBe(true);

    // Translation disabled hides translatedLyric
    const noTrans = toAmllLyricLines(lyrics, { showTranslation: false, durationMs: 12000 });
    expect(noTrans[0]?.translatedLyric).toBe("");
  });

  it("finds active lyric index and formats mm:ss duration", () => {
    const lines = [
      { startMs: 1000, text: "A" },
      { startMs: 4000, text: "B" },
      { startMs: 9000, text: "C" },
    ];
    expect(findActiveLyricIndex(lines, 500)).toBe(-1);
    expect(findActiveLyricIndex(lines, 4200)).toBe(1);
    expect(findActiveLyricIndex(lines, 15000)).toBe(2);
    expect(formatDurationMs(186_000)).toBe("3:06");
  });
});
