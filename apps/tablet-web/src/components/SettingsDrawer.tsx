import React, { useRef } from "react";
import { Check, Cpu, Film, Image, ImagePlus, Palette, Shield, Sparkles, Trash2 } from "lucide-react";
import {
  GlassButton,
  GlassModal,
  GlassPill,
  GlassSwitch,
  QUALITY_SPECS,
  THEME_LIST,
  useTheme,
  type VisualQuality,
  type WallpaperMode,
} from "../design-system";
import { useApp } from "../state/AppContext";

export const SettingsDrawer: React.FC = () => {
  const {
    themeId,
    setThemeId,
    quality,
    setQuality,
    nightDim,
    setNightDim,
    wallpaperMode,
    setWallpaperMode,
    customWallpaper,
    importGlobalWallpaper,
    clearGlobalWallpaper,
  } = useTheme();
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const {
    settingsOpen,
    setSettingsOpen,
    aboutOpen,
    setAboutOpen,
    autoHideDock,
    setAutoHideDock,
    wakeLockActive,
    wakeLockSupported,
    toggleWakeLock,
    demoMode,
    triggerDemoApproval,
    triggerDemoCompletion,
  } = useApp();

  const handleImportWallpaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await importGlobalWallpaper(file);
    e.target.value = "";
  };

  const wallpaperModes: Array<{ id: WallpaperMode; label: string; desc: string }> = [
    {
      id: "custom",
      label: "自定义全局壁纸",
      desc: customWallpaper
        ? `${customWallpaper.kind === "video" ? "动态视频" : "静态图片"} · ${customWallpaper.name}`
        : "从设备导入图片或视频，全局覆盖所有视图",
    },
    {
      id: "default",
      label: "默认壁纸",
      desc: "使用内置默认静态背景并叠加液态玻璃可读性柔光层",
    },
    {
      id: "dynamic",
      label: "动态液态流光",
      desc: "根据主题或专辑封面实时渲染流体光晕背景",
    },
  ];

  return (
    <>
      <GlassModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Liquid Glass 视觉与性能"
        subtitle="自定义主题光谱、三档光学渲染质量与平板常驻交互行为。"
        maxWidth={780}
      >
        <div className="settings-stack">
          {/* Global Wallpaper selector */}
          <section className="settings-section">
            <div className="settings-section-title">
              <Image size={16} />
              <h3>全局壁纸设置（所有页面生效）</h3>
            </div>
            <input
              ref={wallpaperInputRef}
              type="file"
              accept="image/*,video/*"
              className="sr-only"
              onChange={(e) => void handleImportWallpaper(e)}
            />
            <div className="quality-grid">
              {wallpaperModes.map((item) => {
                const active =
                  wallpaperMode === item.id && (item.id !== "custom" || Boolean(customWallpaper));
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`quality-card ${active ? "is-active" : ""}`}
                    onClick={() => {
                      if (item.id === "custom" && !customWallpaper) {
                        wallpaperInputRef.current?.click();
                        return;
                      }
                      setWallpaperMode(item.id);
                    }}
                    aria-pressed={active}
                  >
                    <div className="quality-card-head">
                      <strong>{item.label}</strong>
                      {active && <GlassPill tone="accent">生效中</GlassPill>}
                    </div>
                    <p>{item.desc}</p>
                  </button>
                );
              })}
            </div>
            <div className="wallpaper-settings-bar">
              {customWallpaper && (
                <div className="wallpaper-preview-chip">
                  {customWallpaper.kind === "video" ? (
                    <span className="wallpaper-preview-thumb is-video" aria-hidden="true">
                      <Film size={16} />
                    </span>
                  ) : (
                    <img
                      src={customWallpaper.objectUrl}
                      alt={customWallpaper.name}
                      className="wallpaper-preview-thumb"
                    />
                  )}
                  <div className="wallpaper-preview-meta">
                    <strong>{customWallpaper.name}</strong>
                    <span>
                      {customWallpaper.kind === "video" ? "全局动态视频壁纸" : "全局静态图片壁纸"} · 本地持久化
                    </span>
                  </div>
                </div>
              )}
              <div className="wallpaper-settings-actions">
                <GlassButton
                  size="sm"
                  variant="primary"
                  onClick={() => wallpaperInputRef.current?.click()}
                >
                  <ImagePlus size={15} />
                  <span>{customWallpaper ? "更换全局壁纸" : "导入图片 / 视频"}</span>
                </GlassButton>
                {customWallpaper && (
                  <GlassButton
                    size="sm"
                    variant="ghost"
                    onClick={() => void clearGlobalWallpaper()}
                    title="移除自定义壁纸并恢复默认壁纸"
                  >
                    <Trash2 size={15} />
                    <span>移除自定义</span>
                  </GlassButton>
                )}
              </div>
            </div>
          </section>

          {/* Theme selector */}
          <section className="settings-section">
            <div className="settings-section-title">
              <Palette size={16} />
              <h3>六大预设液态玻璃主题</h3>
            </div>
            <div className="theme-grid">
              {THEME_LIST.map((theme) => {
                const active = theme.id === themeId;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    className={`theme-tile ${active ? "is-active" : ""}`}
                    onClick={() => setThemeId(theme.id)}
                    aria-pressed={active}
                  >
                    <div className="theme-swatch-orb">
                      <span style={{ background: theme.swatch[0] }} />
                      <span style={{ background: theme.swatch[1] }} />
                      <span style={{ background: theme.swatch[2] }} />
                    </div>
                    <div className="theme-tile-meta">
                      <strong>{theme.name}</strong>
                      <span>{theme.subtitle}</span>
                    </div>
                    {active && (
                      <span className="theme-tile-check" aria-hidden="true">
                        <Check size={14} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Performance degradation tiers */}
          <section className="settings-section">
            <div className="settings-section-title">
              <Cpu size={16} />
              <h3>光学渲染质量档位（性能降级）</h3>
            </div>
            <div className="quality-grid">
              {(["ultra", "balanced", "eco"] as VisualQuality[]).map((qid) => {
                const spec = QUALITY_SPECS[qid];
                const active = quality === qid;
                return (
                  <button
                    key={qid}
                    type="button"
                    className={`quality-card ${active ? "is-active" : ""}`}
                    onClick={() => setQuality(qid)}
                    aria-pressed={active}
                  >
                    <div className="quality-card-head">
                      <strong>{spec.label}</strong>
                      {active && <GlassPill tone="accent">当前</GlassPill>}
                    </div>
                    <p>{spec.description}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Switches */}
          <section className="settings-section">
            <div className="settings-section-title">
              <Sparkles size={16} />
              <h3>平板常驻与显示选项</h3>
            </div>
            <div className="settings-switches">
              <GlassSwitch
                id="sw-wakelock"
                checked={wakeLockActive}
                onChange={() => void toggleWakeLock()}
                label="Screen Wake Lock 屏幕常亮"
                description={
                  wakeLockSupported
                    ? "保持平板桌面常驻不自动息屏（有线 USB 127.0.0.1 原生支持）"
                    : "当前环境暂不支持 Wake Lock（请通过有线 USB http://127.0.0.1:17890 打开）"
                }
              />
              <GlassSwitch
                id="sw-autohide"
                checked={autoHideDock}
                onChange={setAutoHideDock}
                label="底部悬浮导航栏自动隐藏"
                description="空闲 3.8 秒自动收起，轻触屏幕底部微光把手即可呼出"
              />
              <GlassSwitch
                id="sw-nightdim"
                checked={nightDim}
                onChange={setNightDim}
                label="夜间柔和降暗蒙版"
                description="在夜间桌搭时降低整体背光对比度，减少炫目"
              />
            </div>
          </section>

          {demoMode && (
            <section className="settings-section">
              <div className="settings-section-title">
                <Shield size={16} />
                <h3>DEMO 联动事件测试工具</h3>
              </div>
              <div className="demo-trigger-row">
                <GlassButton
                  variant="warning"
                  size="sm"
                  onClick={() => {
                    setSettingsOpen(false);
                    triggerDemoApproval();
                  }}
                >
                  触发高危审批浮层 (ApprovalRequested)
                </GlassButton>
                <GlassButton
                  variant="success"
                  size="sm"
                  onClick={() => {
                    setSettingsOpen(false);
                    triggerDemoCompletion();
                  }}
                >
                  触发任务完成胶囊 (AgentCompleted)
                </GlassButton>
              </div>
            </section>
          )}
        </div>
      </GlassModal>

      <GlassModal
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        title="关于 LuoDesk · 开源与合规声明"
        subtitle="Protocol v1.0.0 · Liquid Glass Tablet Companion"
        maxWidth={620}
      >
        <div className="about-content">
          <p>
            <strong>LuoDesk</strong> 是一款面向桌面多 AI Agent（Codex / Antigravity 等）与高质感同步歌词的开源平板伴侣终端。
          </p>
          <div className="about-license-card">
            <div className="about-license-head">
              <GlassPill tone="accent">AGPL-3.0-only</GlassPill>
              <span>开源许可证合规</span>
            </div>
            <p>
              本项目完整采用 <strong>GNU Affero General Public License v3.0 (AGPL-3.0-only)</strong> 发布。
            </p>
            <p>
              沉浸式音乐歌词舞台直接集成了开源项目{" "}
              <strong>@applemusic-like-lyrics/react</strong> 与{" "}
              <strong>@applemusic-like-lyrics/core</strong>（AMLL，AGPL-3.0-only）。
            </p>
            <p>
              内置全部主题（包括 <code>luo-cyan</code> 原创天青光谱）均为纯原创光学参数配色，不包含任何第三方版权角色图像或闭源壁纸素材。
            </p>
          </div>
        </div>
      </GlassModal>
    </>
  );
};
