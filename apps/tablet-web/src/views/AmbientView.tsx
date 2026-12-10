import React, { useEffect, useRef, useState } from "react";
import {
  BatteryCharging,
  Calendar,
  Disc3,
  ImagePlus,
  Moon,
  Pause,
  Play,
  Trash2,
} from "lucide-react";
import { GlassButton, GlassPill, GlassSurface, useTheme } from "../design-system";
import { useApp } from "../state/AppContext";
import {
  clearLocalWallpaper,
  loadLocalWallpaper,
  saveLocalWallpaper,
  type CustomWallpaperRecord,
} from "../services/wallpaperStore";

/**
 * Ambient Desk Companion Mode:
 * - Local user-imported static image or video wallpaper (IndexedDB persisted, zero copyrighted assets)
 * - Minimalist oversized clock with toggleable date
 * - Floating music mini-widget + Agent breathing status capsule
 * - Periodic OLED/LCD pixel-shift burn-in protection
 * - Night dimming & Eco low-power toggle
 */
export const AmbientView: React.FC = () => {
  const { snapshot, clockOffsetMs, controlMusic, setActiveView } = useApp();
  const { quality, setQuality, nightDim, setNightDim } = useTheme();

  const [nowDate, setNowDate] = useState(() => new Date(Date.now() + clockOffsetMs));
  const [showDate, setShowDate] = useState(true);
  const [wallpaper, setWallpaper] = useState<CustomWallpaperRecord | null>(null);
  const [burnShift, setBurnShift] = useState({ x: 0, y: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let activeUrl: string | null = null;
    void loadLocalWallpaper().then((loaded) => {
      if (loaded) {
        activeUrl = loaded.objectUrl;
        setWallpaper(loaded);
      }
    });
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowDate(new Date(Date.now() + clockOffsetMs));
    }, 1000);
    return () => clearInterval(timer);
  }, [clockOffsetMs]);

  // Burn-in protection: slow gentle micro-offset every 45 seconds (±10px)
  useEffect(() => {
    const offsets = [
      { x: 0, y: 0 },
      { x: 8, y: -5 },
      { x: -7, y: 6 },
      { x: 5, y: 8 },
      { x: -9, y: -4 },
    ];
    let step = 0;
    const timer = setInterval(() => {
      step = (step + 1) % offsets.length;
      setBurnShift(offsets[step] ?? { x: 0, y: 0 });
    }, 45_000);
    return () => clearInterval(timer);
  }, []);

  const handleImportWallpaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (wallpaper?.objectUrl) {
      URL.revokeObjectURL(wallpaper.objectUrl);
    }
    const saved = await saveLocalWallpaper(file);
    setWallpaper(saved);
    e.target.value = "";
  };

  const handleClearWallpaper = async () => {
    if (wallpaper?.objectUrl) {
      URL.revokeObjectURL(wallpaper.objectUrl);
    }
    await clearLocalWallpaper();
    setWallpaper(null);
  };

  const hours = String(nowDate.getHours()).padStart(2, "0");
  const minutes = String(nowDate.getMinutes()).padStart(2, "0");
  const dateLine = nowDate.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  });

  const workingAgents = snapshot.agents.filter(
    (a) => a.workState === "working" || a.workState === "waiting_approval",
  );
  const music = snapshot.music;

  return (
    <section className="ambient-stage" aria-label="氛围桌搭模式">
      {/* Optional local user-imported wallpaper layer */}
      {wallpaper && (
        <div className="ambient-wallpaper-layer" aria-hidden="true">
          {wallpaper.kind === "video" ? (
            <video
              src={wallpaper.objectUrl}
              autoPlay
              loop
              muted
              playsInline
              className="ambient-wallpaper-media"
            />
          ) : (
            <img
              src={wallpaper.objectUrl}
              alt="本地氛围壁纸"
              className="ambient-wallpaper-media"
            />
          )}
          <div className="ambient-wallpaper-scrim" />
        </div>
      )}

      {/* Center Clock with Burn-In Protection Micro-Shift */}
      <div
        className="ambient-center-block"
        style={{
          transform: `translate3d(${burnShift.x}px, ${burnShift.y}px, 0)`,
        }}
      >
        <div className="ambient-clock-digits" aria-label="氛围时钟">
          <span>{hours}</span>
          <span className="ambient-clock-colon">:</span>
          <span>{minutes}</span>
        </div>
        {showDate && <p className="ambient-date-line">{dateLine}</p>}

        {/* Agent Breathing Indicator */}
        <div className="ambient-agent-strip">
          {snapshot.agents.length > 0 ? (
            snapshot.agents.map((agent) => (
              <GlassPill
                key={agent.id}
                tone={
                  agent.workState === "waiting_approval"
                    ? "warning"
                    : agent.workState === "working"
                      ? "accent"
                      : "neutral"
                }
                pulse={agent.workState === "working" || agent.workState === "waiting_approval"}
              >
                <span className={`agent-status-dot is-${agent.workState}`} />
                <span>{agent.displayName}</span>
                <span>
                  {agent.workState === "working"
                    ? "呼吸运行中"
                    : agent.workState === "waiting_approval"
                      ? "等待审批"
                      : "静默待命"}
                </span>
              </GlassPill>
            ))
          ) : (
            <GlassPill tone="neutral">
              <span>{workingAgents.length > 0 ? "Agent 活跃中" : "桌面静谧伴随"}</span>
            </GlassPill>
          )}
        </div>
      </div>

      {/* Bottom Floating Music Mini-Widget + Ambient Controls */}
      <div className="ambient-bottom-row">
        {music.connected && music.title && (
          <GlassSurface elevation="floating" rounded="pill" interactive className="ambient-music-pill">
            <div className="ambient-music-inner">
              <Disc3 size={18} className={music.playbackState === "playing" ? "spin-slow" : ""} />
              <button
                type="button"
                className="ambient-music-text"
                onClick={() => setActiveView("music")}
              >
                <strong>{music.title}</strong>
                <span>{music.artist}</span>
              </button>
              <GlassButton
                size="icon"
                variant="ghost"
                aria-label={music.playbackState === "playing" ? "暂停" : "播放"}
                onClick={() => void controlMusic({ action: "toggle" })}
              >
                {music.playbackState === "playing" ? <Pause size={16} /> : <Play size={16} />}
              </GlassButton>
            </div>
          </GlassSurface>
        )}

        <GlassSurface elevation="floating" rounded="pill" className="ambient-controls-pill">
          <div className="ambient-controls-inner">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              className="sr-only"
              onChange={(e) => void handleImportWallpaper(e)}
            />
            <GlassButton
              size="sm"
              variant="ghost"
              onClick={() => fileInputRef.current?.click()}
              title="从平板本地导入静态图片或视频作为壁纸"
            >
              <ImagePlus size={15} />
              <span>导入壁纸</span>
            </GlassButton>
            {wallpaper && (
              <GlassButton
                size="sm"
                variant="ghost"
                onClick={() => void handleClearWallpaper()}
                title="移除本地壁纸并还原液态玻璃流光"
              >
                <Trash2 size={15} />
              </GlassButton>
            )}
            <GlassButton
              size="sm"
              variant={showDate ? "primary" : "ghost"}
              onClick={() => setShowDate((v) => !v)}
            >
              <Calendar size={15} />
              <span>日期</span>
            </GlassButton>
            <GlassButton
              size="sm"
              variant={nightDim ? "primary" : "ghost"}
              onClick={() => setNightDim(!nightDim)}
            >
              <Moon size={15} />
              <span>夜间</span>
            </GlassButton>
            <GlassButton
              size="sm"
              variant={quality === "eco" ? "primary" : "ghost"}
              onClick={() => setQuality(quality === "eco" ? "ultra" : "eco")}
            >
              <BatteryCharging size={15} />
              <span>{quality === "eco" ? "省电中" : "低功耗"}</span>
            </GlassButton>
          </div>
        </GlassSurface>
      </div>
    </section>
  );
};
