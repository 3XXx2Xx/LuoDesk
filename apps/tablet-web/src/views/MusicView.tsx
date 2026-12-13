import React, { useMemo, useRef, useState } from "react";
import { LyricPlayer } from "@applemusic-like-lyrics/react";
import "@applemusic-like-lyrics/core/style.css";
import {
  Disc3,
  Languages,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Type,
} from "lucide-react";
import { GlassButton, GlassPill, GlassSurface, useTheme } from "../design-system";
import {
  MusicPlaylistModal,
  MusicSourceBadge,
  NeteaseTransportBar,
} from "../components/NeteaseMusicControls";
import { useApp } from "../state/AppContext";
import { useInterpolatedPosition } from "../hooks/useInterpolatedPosition";
import {
  findActiveLyricIndex,
  formatDurationMs,
  toAmllLyricLines,
} from "../services/lyricAdapter";
import type { LyricLine as ProtocolLyricLine } from "../protocol/types";

type LyricFontKey = "sans" | "serif" | "rounded" | "mono";

const LYRIC_FONTS: Record<LyricFontKey, { label: string; family: string }> = {
  sans: {
    label: "现代无衬线",
    family: '"SF Pro Display", "PingFang SC", "Segoe UI Variable", system-ui, sans-serif',
  },
  serif: {
    label: "雅致衬线",
    family: '"Songti SC", "Noto Serif SC", Georgia, serif',
  },
  rounded: {
    label: "温润圆体",
    family: '"SF Pro Rounded", "Hiragino Maru Gothic ProN", "Microsoft YaHei UI", sans-serif',
  },
  mono: {
    label: "等宽极客",
    family: '"JetBrains Mono", "Cascadia Code", ui-monospace, monospace',
  },
};

interface LyricBoundaryState {
  hasError: boolean;
}

class AmllErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  LyricBoundaryState
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): LyricBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

const FallbackSyncedLyrics: React.FC<{
  lines: ProtocolLyricLine[];
  currentTimeMs: number;
  showTranslation: boolean;
  onSeek: (ms: number) => void;
}> = ({ lines, currentTimeMs, showTranslation, onSeek }) => {
  const activeIdx = findActiveLyricIndex(lines, currentTimeMs);

  return (
    <div className="amll-fallback-list">
      {lines.map((line, idx) => (
        <button
          key={`${line.startMs}-${idx}`}
          type="button"
          className={`amll-fallback-line ${idx === activeIdx ? "is-active" : idx < activeIdx ? "is-passed" : ""}`}
          onClick={() => onSeek(line.startMs)}
        >
          <span className="amll-fallback-main">{line.text}</span>
          {showTranslation && line.translatedText && (
            <span className="amll-fallback-trans">{line.translatedText}</span>
          )}
        </button>
      ))}
    </div>
  );
};

export const MusicView: React.FC = () => {
  const { snapshot, clockOffsetMs, controlMusic, resolveCoverUrl } = useApp();
  const { quality } = useTheme();
  const music = snapshot.music;

  const [fontKey, setFontKey] = useState<LyricFontKey>("sans");
  const [fontScale, setFontScale] = useState(1.0);
  const [showTranslation, setShowTranslation] = useState(true);
  const [stageExpanded, setStageExpanded] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);

  const currentTimeMs = useInterpolatedPosition(music, clockOffsetMs, true);
  const [dragPosMs, setDragPosMs] = useState<number | null>(null);
  const draggingRangeRef = useRef(false);
  const displayPosMs = dragPosMs ?? currentTimeMs;
  const coverUrl = resolveCoverUrl(music.coverUrl);
  const [coverRetry, setCoverRetry] = useState(0);
  const effectiveCoverUrl = useMemo(() => {
    if (!coverUrl) return undefined;
    if (coverRetry <= 0) return coverUrl;
    const sep = coverUrl.includes("?") ? "&" : "?";
    return `${coverUrl}${sep}r=${coverRetry}`;
  }, [coverUrl, coverRetry]);
  React.useEffect(() => {
    setCoverRetry(0);
  }, [coverUrl]);

  const amllLines = useMemo(
    () =>
      toAmllLyricLines(music.lyrics, {
        showTranslation,
        durationMs: music.durationMs,
      }),
    [music.lyrics, showTranslation, music.durationMs],
  );

  const progressPct =
    music.durationMs > 0 ? Math.min(100, (displayPosMs / music.durationMs) * 100) : 0;

  const handleSeekBar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextMs = Number(e.target.value);
    if (!Number.isFinite(nextMs)) return;
    if (draggingRangeRef.current) {
      setDragPosMs(nextMs);
    } else {
      void controlMusic({ action: "seek", positionMs: nextMs });
    }
  };

  const commitSeekBar = (rawValue: string) => {
    if (!draggingRangeRef.current) return;
    draggingRangeRef.current = false;
    const nextMs = Number(rawValue);
    setDragPosMs(null);
    if (Number.isFinite(nextMs)) {
      void controlMusic({ action: "seek", positionMs: nextMs });
    }
  };

  const cycleFont = () => {
    const keys: LyricFontKey[] = ["sans", "serif", "rounded", "mono"];
    const nextIdx = (keys.indexOf(fontKey) + 1) % keys.length;
    setFontKey(keys[nextIdx] ?? "sans");
  };

  const rawLines = music.lyrics?.lines ?? [];

  return (
    <section
      className={`music-stage-layout ${stageExpanded ? "is-expanded" : ""}`}
      aria-label="沉浸式音乐舞台"
    >
      {/* Left: Album halo, track metadata, 60fps progress & controls */}
      {!stageExpanded && (
        <GlassSurface elevation="elevated" rounded="xl" className="music-left-panel">
          <div className="music-cover-stage">
            <div className="music-cover-glow" aria-hidden="true" />
            {effectiveCoverUrl ? (
              <img
                key={effectiveCoverUrl}
                src={effectiveCoverUrl}
                alt={music.title || "Album Art"}
                className="music-cover-img"
                onError={() => {
                  if (coverRetry < 2) {
                    window.setTimeout(() => setCoverRetry((n) => n + 1), 800);
                  }
                }}
              />
            ) : (
              <div className="music-cover-placeholder">
                <Disc3 size={72} />
              </div>
            )}
          </div>

          <div className="music-track-info">
            <div className="music-source-row">
              <GlassPill tone="accent">
                {music.lyrics?.hasWordTimings ? "AMLL 逐字同步" : "AMLL 歌词舞台"}
              </GlassPill>
              {music.sourceApp && (
                <span className="music-source-app">
                  <MusicSourceBadge music={music} compact />
                </span>
              )}
            </div>
            <h1 className="music-title">{music.title || "等待音乐播放"}</h1>
            <p className="music-artist">
              {music.artist || "未连接音频源"}
              {music.album ? ` · ${music.album}` : ""}
            </p>
          </div>

          <div className="music-seek-area">
            <input
              type="range"
              className="music-range"
              min={0}
              max={Math.max(1, music.durationMs)}
              value={Math.min(music.durationMs || 1, displayPosMs)}
              onPointerDown={() => {
                draggingRangeRef.current = true;
              }}
              onChange={handleSeekBar}
              onPointerUp={(e) => commitSeekBar(e.currentTarget.value)}
              onPointerCancel={() => {
                draggingRangeRef.current = false;
                setDragPosMs(null);
              }}
              aria-label="播放进度条"
              style={{
                touchAction: "none",
                background: `linear-gradient(to right, var(--lg-accent) ${progressPct}%, rgba(255,255,255,0.18) ${progressPct}%)`,
              }}
            />
            <div className="music-time-row">
              <span>{formatDurationMs(displayPosMs)}</span>
              <span>{formatDurationMs(music.durationMs)}</span>
            </div>
          </div>

          <NeteaseTransportBar
            music={music}
            variant="stage"
            onControl={controlMusic}
            onOpenPlaylist={() => setPlaylistOpen(true)}
          />
        </GlassSurface>
      )}

      <MusicPlaylistModal open={playlistOpen} onClose={() => setPlaylistOpen(false)} />

      {/* Right: AMLL LyricPlayer Stage */}
      <GlassSurface elevation="base" rounded="xl" className="music-lyrics-panel">
        <div className="music-lyrics-toolbar">
          <div className="music-toolbar-group">
            <GlassButton size="sm" variant="ghost" onClick={cycleFont} title="切换歌词字体">
              <Type size={14} />
              <span>{LYRIC_FONTS[fontKey].label}</span>
            </GlassButton>
            <GlassButton
              size="icon"
              variant="ghost"
              aria-label="缩小歌词字号"
              onClick={() => setFontScale((s) => Math.max(0.75, Number((s - 0.1).toFixed(2))))}
            >
              <Minus size={14} />
            </GlassButton>
            <span className="music-scale-label">{Math.round(fontScale * 100)}%</span>
            <GlassButton
              size="icon"
              variant="ghost"
              aria-label="放大歌词字号"
              onClick={() => setFontScale((s) => Math.min(1.45, Number((s + 0.1).toFixed(2))))}
            >
              <Plus size={14} />
            </GlassButton>
            <GlassButton
              size="sm"
              variant={showTranslation ? "primary" : "ghost"}
              active={showTranslation}
              onClick={() => setShowTranslation((v) => !v)}
            >
              <Languages size={14} />
              <span>双语</span>
            </GlassButton>
          </div>

          <GlassButton
            size="sm"
            variant="ghost"
            onClick={() => setStageExpanded((e) => !e)}
            aria-label={stageExpanded ? "显示左侧封面" : "全宽沉浸歌词"}
          >
            {stageExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{stageExpanded ? "双栏" : "沉浸"}</span>
          </GlassButton>
        </div>

        <div
          className="amll-stage-host"
          style={
            {
              fontFamily: LYRIC_FONTS[fontKey].family,
              fontSize: `${Math.round(30 * fontScale)}px`,
              "--amll-lp-color": "var(--lg-text-primary)",
              "--amll-lp-hover-bg-color": "rgba(255,255,255,0.08)",
            } as React.CSSProperties
          }
        >
          {amllLines.length > 0 ? (
            <AmllErrorBoundary
              fallback={
                <FallbackSyncedLyrics
                  lines={rawLines}
                  currentTimeMs={currentTimeMs}
                  showTranslation={showTranslation}
                  onSeek={(ms) => void controlMusic({ action: "seek", positionMs: ms })}
                />
              }
            >
              <LyricPlayer
                className="amll-player-canvas"
                lyricLines={amllLines}
                currentTime={Math.round(currentTimeMs)}
                playing={music.playbackState === "playing"}
                alignAnchor="center"
                alignPosition={0.44}
                enableSpring={quality !== "eco"}
                enableBlur={quality === "ultra"}
                enableScale={quality !== "eco"}
                wordFadeWidth={0.5}
                onLyricLineClick={(ev) => {
                  const line = amllLines[ev.lineIndex];
                  if (line) {
                    void controlMusic({ action: "seek", positionMs: line.startTime });
                  }
                }}
              />
            </AmllErrorBoundary>
          ) : (
            <div className="music-empty-lyrics">
              <Disc3 size={38} />
              <h3>暂无同步歌词</h3>
              <p>开始播放音乐后，后端将自动从网易云/本地缓存推送逐字时间轴歌词至 AMLL 舞台。</p>
            </div>
          )}
        </div>
      </GlassSurface>
    </section>
  );
};
