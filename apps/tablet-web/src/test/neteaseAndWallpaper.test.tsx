import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LiquidGlassCanvas, ThemeProvider, useTheme } from "../design-system";
import {
  isNeteaseMusicSource,
  MusicSourceBadge,
  NeteaseTransportBar,
  nextPlayMode,
} from "../components/NeteaseMusicControls";
import type { MusicState } from "../protocol/types";

const makeMusic = (overrides: Partial<MusicState> = {}): MusicState => ({
  connected: true,
  sourceApp: "cloudmusic.exe",
  trackKey: "track-1",
  songId: 1822700915,
  title: "夢と葉桜",
  artist: "初音ミク",
  album: "V love 25",
  playbackState: "playing",
  durationMs: 254000,
  positionMs: 120000,
  playbackRate: 1,
  serverTimestampMs: Date.now(),
  liked: false,
  playMode: "list_loop",
  playlistCount: 42,
  ...overrides,
});

describe("NetEase Cloud Music badge & transport controls", () => {
  it("recognizes NetEase Cloud Music source identifiers and renders Chinese label with logo", () => {
    expect(isNeteaseMusicSource("cloudmusic.exe")).toBe(true);
    expect(isNeteaseMusicSource("NetEase.CloudMusic")).toBe(true);
    expect(isNeteaseMusicSource("Spotify.exe")).toBe(false);

    const { container, rerender } = render(<MusicSourceBadge music={makeMusic()} />);
    expect(screen.getByText("网易云音乐")).toBeTruthy();
    expect(screen.queryByText("cloudmusic.exe")).toBeNull();
    expect(container.querySelector(".netease-logo-svg")).not.toBeNull();

    rerender(<MusicSourceBadge music={makeMusic({ sourceApp: "Spotify.exe" })} />);
    expect(screen.getByText("Spotify.exe")).toBeTruthy();
    expect(container.querySelector(".netease-logo-svg")).toBeNull();
  });

  it("renders heart + play mode on left and playlist on right only when NetEase is detected", async () => {
    const onControl = vi.fn().mockResolvedValue(undefined);
    const onOpenPlaylist = vi.fn();

    const { rerender } = render(
      <NeteaseTransportBar
        music={makeMusic({ liked: false, playMode: "list_loop", playlistCount: 42 })}
        variant="dashboard"
        onControl={onControl}
        onOpenPlaylist={onOpenPlaylist}
      />,
    );

    const likeBtn = screen.getByRole("button", { name: "红心喜欢当前歌曲" });
    const modeBtn = screen.getByRole("button", { name: "播放顺序：列表循环，点击切换" });
    const playlistBtn = screen.getByRole("button", { name: "打开网易云播放列表" });

    fireEvent.click(likeBtn);
    expect(onControl).toHaveBeenCalledWith({ action: "toggle_like", liked: true });

    fireEvent.click(modeBtn);
    expect(onControl).toHaveBeenCalledWith({
      action: "set_play_mode",
      playMode: nextPlayMode("list_loop"),
    });

    fireEvent.click(playlistBtn);
    expect(onOpenPlaylist).toHaveBeenCalledTimes(1);

    // Non-NetEase player hides NetEase-specific side controls
    rerender(
      <NeteaseTransportBar
        music={makeMusic({ sourceApp: "msedge.exe" })}
        variant="dashboard"
        onControl={onControl}
        onOpenPlaylist={onOpenPlaylist}
      />,
    );
    expect(screen.queryByRole("button", { name: "打开网易云播放列表" })).toBeNull();
    expect(screen.queryByRole("button", { name: "红心喜欢当前歌曲" })).toBeNull();
  });
});

const WallpaperHarness = () => {
  const { wallpaperMode, setWallpaperMode } = useTheme();
  return (
    <div>
      <span data-testid="wp-mode">{wallpaperMode}</span>
      <button type="button" onClick={() => setWallpaperMode("dynamic")}>
        use-dynamic
      </button>
      <button type="button" onClick={() => setWallpaperMode("default")}>
        use-default
      </button>
      <LiquidGlassCanvas paused />
    </div>
  );
};

describe("Global wallpaper mode in ThemeProvider + LiquidGlassCanvas", () => {
  it("switches globally between default wallpaper and dynamic liquid glass stage", () => {
    const { container } = render(
      <ThemeProvider>
        <WallpaperHarness />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("wp-mode").textContent).toBe("default");
    expect(container.querySelector("img.lg-fixed-wallpaper")).not.toBeNull();

    fireEvent.click(screen.getByText("use-dynamic"));
    expect(screen.getByTestId("wp-mode").textContent).toBe("dynamic");
    expect(container.querySelector("img.lg-fixed-wallpaper")).toBeNull();
    expect(container.querySelector(".lg-ambient-static")).not.toBeNull();

    fireEvent.click(screen.getByText("use-default"));
    expect(screen.getByTestId("wp-mode").textContent).toBe("default");
    expect(container.querySelector("img.lg-fixed-wallpaper")).not.toBeNull();
  });
});
