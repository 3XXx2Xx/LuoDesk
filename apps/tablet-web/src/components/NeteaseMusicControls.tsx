import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Disc3,
  Heart,
  ListMusic,
  ListOrdered,
  LocateFixed,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import { GlassButton, GlassPill, GlassSurface } from "../design-system";
import type {
  MusicControlPayload,
  MusicPlayMode,
  MusicPlaylistResponse,
  MusicState,
} from "../protocol/types";
import { formatDurationMs } from "../services/lyricAdapter";
import { useApp } from "../state/AppContext";

export function isNeteaseMusicSource(sourceApp?: string): boolean {
  if (!sourceApp) return false;
  return /cloudmusic|netease|网易云/i.test(sourceApp);
}

export const NeteaseCloudMusicLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 18,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`netease-logo-svg ${className}`.trim()}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="ncm-bg-grad" x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FF2A42" />
        <stop offset="100%" stopColor="#C20C0C" />
      </linearGradient>
    </defs>
    <circle cx="16" cy="16" r="15" fill="url(#ncm-bg-grad)" />
    <circle cx="16" cy="16" r="14.25" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
    {/* Iconic NetEase Cloud Music spiral treble-clef mark */}
    <path
      d="M17.9 8.2c2.1-.6 4.1.6 4.6 2.5.2.7-.2 1.4-.9 1.6-.7.2-1.4-.2-1.6-.9-.2-.7-.8-1-1.4-.8-.6.2-.9.8-.8 1.5l.6 2.3c2.8.8 4.8 3.2 4.8 6.2 0 3.7-3.1 6.7-7.1 6.7-4.3 0-7.6-3.3-7.6-7.6 0-3.3 2.1-6.1 5.2-7.1.7-.2 1.4.2 1.6.8.2.7-.2 1.4-.8 1.6-2 .6-3.4 2.5-3.4 4.7 0 2.9 2.2 5.1 5 5.1 2.6 0 4.6-1.9 4.6-4.2 0-1.8-1.1-3.3-2.9-3.9l.8 3.1c.4 1.6-.5 3.2-2.1 3.6-1.5.4-3.1-.5-3.5-2-.4-1.5.5-3.1 2.1-3.5.3-.1.6-.1.9-.1l-.6-2.3-.9-3.3c-.4-1.9.7-3.8 2.5-4.4Zm-1.5 11.4c-.3-.1-.6-.1-.9 0-.5.1-.8.6-.6 1.1.1.5.6.8 1.1.6.5-.1.8-.6.6-1.1l-.2-.6Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const MusicSourceBadge: React.FC<{
  music: MusicState;
  compact?: boolean;
}> = ({ music, compact = false }) => {
  const isNetease = music.connected && isNeteaseMusicSource(music.sourceApp);

  if (isNetease) {
    return (
      <span className={`music-source-badge is-netease ${compact ? "is-compact" : ""}`}>
        <NeteaseCloudMusicLogo size={compact ? 16 : 19} />
        <span>网易云音乐</span>
      </span>
    );
  }

  return (
    <span className={`music-source-badge ${compact ? "is-compact" : ""}`}>
      <Disc3 size={compact ? 14 : 15} className={music.playbackState === "playing" ? "spin-slow" : ""} />
      <span>{music.connected ? music.sourceApp || "正在播放" : "未检测到媒体播放"}</span>
    </span>
  );
};

const PLAY_MODE_CYCLE: MusicPlayMode[] = ["list_loop", "single_loop", "shuffle", "order"];

const PLAY_MODE_META: Record<
  MusicPlayMode,
  { label: string; Icon: React.FC<{ size?: number }> }
> = {
  list_loop: { label: "列表循环", Icon: Repeat },
  single_loop: { label: "单曲循环", Icon: Repeat1 },
  shuffle: { label: "随机播放", Icon: Shuffle },
  order: { label: "顺序播放", Icon: ListOrdered },
};

export function nextPlayMode(current?: MusicPlayMode): MusicPlayMode {
  if (!current) return "list_loop";
  const idx = PLAY_MODE_CYCLE.indexOf(current);
  return PLAY_MODE_CYCLE[(idx + 1) % PLAY_MODE_CYCLE.length] ?? "list_loop";
}

export const NeteaseTransportBar: React.FC<{
  music: MusicState;
  variant: "dashboard" | "stage";
  onControl: (payload: MusicControlPayload) => Promise<void>;
  onOpenPlaylist: () => void;
}> = ({ music, variant, onControl, onOpenPlaylist }) => {
  const isNetease = music.connected && isNeteaseMusicSource(music.sourceApp);
  const [likeBusy, setLikeBusy] = useState(false);
  const [modeBusy, setModeBusy] = useState(false);

  const activeMode: MusicPlayMode = music.playMode ?? "list_loop";
  const modeMeta = PLAY_MODE_META[activeMode];
  const ModeIcon = modeMeta.Icon;

  const handleToggleLike = async () => {
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      await onControl({ action: "toggle_like", liked: !music.liked });
    } catch {
      // toast handled in AppContext
    } finally {
      setLikeBusy(false);
    }
  };

  const handleCycleMode = async () => {
    if (modeBusy) return;
    const target = nextPlayMode(music.playMode);
    setModeBusy(true);
    try {
      await onControl({ action: "set_play_mode", playMode: target });
    } catch {
      // toast handled in AppContext
    } finally {
      setModeBusy(false);
    }
  };

  const iconSize = variant === "stage" ? 20 : 18;
  const sideIconSize = variant === "stage" ? 18 : 17;
  const playIconSize = variant === "stage" ? 22 : 20;

  if (!isNetease) {
    return (
      <div className={variant === "stage" ? "music-controls-row" : "dash-transport-controls"}>
        <GlassButton
          size="icon"
          variant="ghost"
          aria-label="上一首"
          onClick={() => void onControl({ action: "previous" }).catch(() => {})}
        >
          <SkipBack size={iconSize} />
        </GlassButton>
        <GlassButton
          size="lg"
          variant="primary"
          aria-label={music.playbackState === "playing" ? "暂停" : "播放"}
          className={variant === "stage" ? "music-play-main" : "dash-play-btn"}
          onClick={() => void onControl({ action: "toggle" }).catch(() => {})}
        >
          {music.playbackState === "playing" ? (
            <Pause size={playIconSize} />
          ) : (
            <Play size={playIconSize} />
          )}
        </GlassButton>
        <GlassButton
          size="icon"
          variant="ghost"
          aria-label="下一首"
          onClick={() => void onControl({ action: "next" }).catch(() => {})}
        >
          <SkipForward size={iconSize} />
        </GlassButton>
      </div>
    );
  }

  return (
    <div
      className={`netease-transport-bar ${variant === "stage" ? "is-stage" : "is-dashboard"}`}
      aria-label="网易云音乐播放控制"
    >
      {/* Left: Heart (红心) & Play Order (播放顺序) */}
      <div className="netease-transport-side is-left">
        <GlassButton
          size="icon"
          variant="ghost"
          disabled={likeBusy || !music.songId}
          active={Boolean(music.liked)}
          aria-pressed={Boolean(music.liked)}
          aria-label={music.liked ? "取消红心喜欢" : "红心喜欢当前歌曲"}
          title={music.liked ? "已红心喜欢（点击取消）" : "红心喜欢"}
          className={`netease-side-btn netease-like-btn ${music.liked ? "is-liked" : ""}`}
          onClick={() => void handleToggleLike()}
        >
          <Heart
            size={sideIconSize}
            fill={music.liked ? "currentColor" : "none"}
          />
        </GlassButton>

        <GlassButton
          size="icon"
          variant="ghost"
          disabled={modeBusy}
          aria-label={`播放顺序：${modeMeta.label}，点击切换`}
          title={`播放顺序：${modeMeta.label}（点击切换）`}
          className={`netease-side-btn netease-mode-btn ${music.playMode ? "is-known" : ""}`}
          onClick={() => void handleCycleMode()}
        >
          <ModeIcon size={sideIconSize} />
        </GlassButton>
      </div>

      {/* Center: Prev / Play-Pause / Next */}
      <div className="netease-transport-center">
        <GlassButton
          size="icon"
          variant="ghost"
          aria-label="上一首"
          onClick={() => void onControl({ action: "previous" }).catch(() => {})}
        >
          <SkipBack size={iconSize} />
        </GlassButton>
        <GlassButton
          size="lg"
          variant="primary"
          aria-label={music.playbackState === "playing" ? "暂停" : "播放"}
          className={variant === "stage" ? "music-play-main" : "dash-play-btn"}
          onClick={() => void onControl({ action: "toggle" }).catch(() => {})}
        >
          {music.playbackState === "playing" ? (
            <Pause size={playIconSize} />
          ) : (
            <Play size={playIconSize} />
          )}
        </GlassButton>
        <GlassButton
          size="icon"
          variant="ghost"
          aria-label="下一首"
          onClick={() => void onControl({ action: "next" }).catch(() => {})}
        >
          <SkipForward size={iconSize} />
        </GlassButton>
      </div>

      {/* Right: Playlist (播放列表) */}
      <div className="netease-transport-side is-right">
        <GlassButton
          size="icon"
          variant="ghost"
          aria-label="打开网易云播放列表"
          title={
            music.playlistCount
              ? `当前播放列表（${music.playlistCount} 首）`
              : "打开当前播放列表"
          }
          className="netease-side-btn netease-playlist-btn"
          onClick={onOpenPlaylist}
        >
          <ListMusic size={sideIconSize} />
          {music.playlistCount !== undefined && music.playlistCount > 0 && (
            <span className="netease-playlist-count">
              {music.playlistCount > 999 ? "999+" : music.playlistCount}
            </span>
          )}
        </GlassButton>
      </div>
    </div>
  );
};

export const MusicPlaylistModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const { snapshot, getMusicPlaylist, controlMusic } = useApp();
  const [playlist, setPlaylist] = useState<MusicPlaylistResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [playingId, setPlayingId] = useState<number | null>(null);
  const activeRowRef = useRef<HTMLButtonElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getMusicPlaylist();
      setPlaylist(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "无法读取网易云当前播放列表");
    } finally {
      setLoading(false);
    }
  }, [getMusicPlaylist]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    void load();
  }, [open, load]);

  const currentSongId = snapshot.music.songId ?? playlist?.currentSongId;

  const filteredTracks = useMemo(() => {
    const tracks = playlist?.tracks ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q),
    );
  }, [playlist, query]);

  const scrollToCurrent = useCallback(() => {
    activeRowRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  useEffect(() => {
    if (!open || loading || !playlist || query.trim()) return;
    const timer = window.setTimeout(() => {
      activeRowRef.current?.scrollIntoView({ behavior: "auto", block: "center" });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, loading, playlist, query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleSelectTrack = async (songId: number) => {
    if (playingId === songId) return;
    setPlayingId(songId);
    try {
      await controlMusic({ action: "play_track", songId });
    } catch {
      // toast shown by AppContext
    } finally {
      setPlayingId(null);
    }
  };

  const popover = (
    <AnimatePresence>
      {open && (
        <motion.div
          className="playlist-popover-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
        >
          <motion.aside
            className="playlist-popover-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="当前播放列表"
            initial={{ opacity: 0, x: 38, y: 20, scale: 0.93 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 26, y: 16, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 380, damping: 30, mass: 0.8 }}
            onClick={(e) => e.stopPropagation()}
          >
            <GlassSurface
              elevation="floating"
              rounded="xl"
              refraction
              className="playlist-glass-surface"
            >
              <div className="playlist-popover-head">
                <div className="playlist-popover-title-wrap">
                  <div className="playlist-popover-title-row">
                    <NeteaseCloudMusicLogo size={20} />
                    <h2>当前播放列表</h2>
                    {playlist && (
                      <GlassPill tone="accent">{playlist.total} 首</GlassPill>
                    )}
                  </div>
                  <p className="playlist-popover-subtitle">
                    {playlist?.sourceName || "同步本机网易云音乐当前队列"}
                  </p>
                </div>
                <GlassButton
                  size="icon"
                  variant="ghost"
                  aria-label="关闭播放列表"
                  className="playlist-close-btn"
                  onClick={onClose}
                >
                  <X size={17} />
                </GlassButton>
              </div>

              <div className="playlist-modal-body">
                <div className="playlist-toolbar">
                  <div className="playlist-search-wrap">
                    <Search size={14} className="playlist-search-icon" />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="搜索歌名、歌手或专辑…"
                      className="playlist-search-input"
                      aria-label="搜索播放列表"
                    />
                  </div>
                  <div className="playlist-toolbar-actions">
                    {currentSongId !== undefined && (
                      <GlassButton
                        size="icon"
                        variant="ghost"
                        onClick={scrollToCurrent}
                        aria-label="定位当前歌曲"
                        title="定位到当前正在播放的歌曲"
                        className="playlist-tool-icon-btn"
                      >
                        <LocateFixed size={15} />
                      </GlassButton>
                    )}
                    <GlassButton
                      size="icon"
                      variant="ghost"
                      onClick={() => void load()}
                      disabled={loading}
                      aria-label="刷新播放列表"
                      title="刷新播放列表"
                      className="playlist-tool-icon-btn"
                    >
                      <RefreshCw size={15} className={loading ? "spin-slow" : ""} />
                    </GlassButton>
                  </div>
                </div>

                {error && (
                  <div className="playlist-empty-state">
                    <p>{error}</p>
                  </div>
                )}

                {!error && loading && !playlist && (
                  <div className="playlist-empty-state">
                    <Disc3 size={28} className="spin-slow" />
                    <p>正在读取网易云音乐播放列表…</p>
                  </div>
                )}

                {!error && playlist && filteredTracks.length === 0 && (
                  <div className="playlist-empty-state">
                    <p>{query.trim() ? "没有找到匹配的歌曲" : "当前播放列表为空"}</p>
                  </div>
                )}

                {!error && filteredTracks.length > 0 && (
                  <div className="playlist-track-list" role="listbox" aria-label="播放列表曲目">
                    {filteredTracks.map((track, idx) => {
                      const isCurrent =
                        currentSongId !== undefined && track.songId === currentSongId;
                      const isSwitching = playingId === track.songId;
                      return (
                        <button
                          key={`${track.songId}-${track.displayOrder}-${idx}`}
                          ref={isCurrent ? activeRowRef : undefined}
                          type="button"
                          role="option"
                          aria-selected={isCurrent}
                          className={`playlist-track-row ${isCurrent ? "is-current" : ""} ${isSwitching ? "is-switching" : ""}`}
                          onClick={() => void handleSelectTrack(track.songId)}
                        >
                          <span className="playlist-track-idx">
                            {isCurrent ? (
                              <span className="playlist-eq-bars" aria-label="正在播放">
                                <i />
                                <i />
                                <i />
                              </span>
                            ) : (
                              track.displayOrder + 1
                            )}
                          </span>

                          {track.coverUrl ? (
                            <img
                              src={track.coverUrl}
                              alt=""
                              loading="lazy"
                              className="playlist-track-cover"
                            />
                          ) : (
                            <span
                              className="playlist-track-cover is-placeholder"
                              aria-hidden="true"
                            >
                              <Disc3 size={16} />
                            </span>
                          )}

                          <span className="playlist-track-meta">
                            <strong className="playlist-track-title">{track.title}</strong>
                            <span className="playlist-track-sub">
                              {track.artist || "未知歌手"}
                              {track.album ? ` · ${track.album}` : ""}
                            </span>
                          </span>

                          <span className="playlist-track-right">
                            {isCurrent && <GlassPill tone="accent">播放中</GlassPill>}
                            <span className="playlist-track-dur">
                              {track.durationMs > 0 ? formatDurationMs(track.durationMs) : "--:--"}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </GlassSurface>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === "undefined") {
    return popover;
  }
  return createPortal(popover, document.body);
};
