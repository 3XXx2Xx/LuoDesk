import { useEffect, useState } from "react";
import type { MusicState } from "../protocol/types";
import { interpolatePlaybackPositionMs } from "../services/lyricAdapter";

/**
 * 60fps requestAnimationFrame playback position interpolator.
 * Synchronizes instantaneously on track change, seek, pause, or clock offset update.
 */
export function useInterpolatedPosition(
  music: MusicState,
  clockOffsetMs: number,
  enabled = true,
): number {
  const [positionMs, setPositionMs] = useState<number>(() =>
    interpolatePlaybackPositionMs(music, Date.now(), clockOffsetMs),
  );

  useEffect(() => {
    setPositionMs(interpolatePlaybackPositionMs(music, Date.now(), clockOffsetMs));

    if (!enabled || music.playbackState !== "playing" || music.playbackRate <= 0) {
      return;
    }

    let rafId = 0;
    const tick = () => {
      setPositionMs(interpolatePlaybackPositionMs(music, Date.now(), clockOffsetMs));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafId);
  }, [
    enabled,
    music.trackKey,
    music.playbackState,
    music.positionMs,
    music.durationMs,
    music.playbackRate,
    music.serverTimestampMs,
    clockOffsetMs,
  ]);

  return positionMs;
}
