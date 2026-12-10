import React, { useMemo } from "react";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  Bot,
  Cable,
  Disc3,
  HardDrive,
  Pause,
  Play,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Wifi,
} from "lucide-react";
import { GlassButton, GlassPill, GlassSurface } from "../design-system";
import { useApp } from "../state/AppContext";
import { useInterpolatedPosition } from "../hooks/useInterpolatedPosition";
import { findActiveLyricIndex, formatDurationMs } from "../services/lyricAdapter";
import type { AgentWorkState } from "../protocol/types";

function workStateBadge(state: AgentWorkState): {
  label: string;
  tone: "neutral" | "accent" | "success" | "warning" | "danger";
} {
  switch (state) {
    case "working":
      return { label: "执行中", tone: "accent" };
    case "waiting_approval":
      return { label: "待审批", tone: "warning" };
    case "completed":
      return { label: "已完成", tone: "success" };
    case "failed":
      return { label: "异常", tone: "danger" };
    default:
      return { label: "待命", tone: "neutral" };
  }
}

function formatRate(bytesPerSec: number): string {
  if (bytesPerSec >= 1024 * 1024) {
    return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  if (bytesPerSec >= 1024) {
    return `${Math.round(bytesPerSec / 1024)} KB/s`;
  }
  return `${Math.round(bytesPerSec)} B/s`;
}

export const DashboardView: React.FC = () => {
  const {
    snapshot,
    connectionStatus,
    demoMode,
    enableDemoMode,
    setPairingModalOpen,
    setActiveView,
    openSessionInWorkbench,
    controlMusic,
    resolveCoverUrl,
    clockOffsetMs,
  } = useApp();

  const isLiveOrDemo = connectionStatus === "connected" || demoMode;
  const music = snapshot.music;
  const coverUrl = resolveCoverUrl(music.coverUrl);
  const posMs = useInterpolatedPosition(music, clockOffsetMs, isLiveOrDemo);

  const lyricLines = music.lyrics?.lines ?? [];
  const activeLyricIdx = useMemo(
    () => findActiveLyricIndex(lyricLines, posMs),
    [lyricLines, posMs],
  );

  const previewLines = useMemo(() => {
    if (lyricLines.length === 0) return [];
    const center = Math.max(0, activeLyricIdx);
    const start = Math.max(0, center - 1);
    const end = Math.min(lyricLines.length, start + 4);
    return lyricLines.slice(start, end).map((line, i) => ({
      line,
      isActive: start + i === activeLyricIdx,
    }));
  }, [lyricLines, activeLyricIdx]);

  if (!isLiveOrDemo) {
    return (
      <section className="dashboard-unpaired-stage">
        <GlassSurface elevation="elevated" interactive rounded="xl" className="unpaired-hero-card">
          <div className="unpaired-hero-badge">
            <GlassPill tone="accent">
              <Cable size={14} />
              <span>有线 USB / 蓝牙优先 · 本地私有</span>
            </GlassPill>
          </div>
          <h1 className="unpaired-hero-title">LuoDesk 桌面液态玻璃伴侣</h1>
          <p className="unpaired-hero-desc">
            将你的 13.2 英寸横屏平板变为 Codex 与 Antigravity 的实时控制枢纽，以及 Apple Music 级逐字歌词桌搭舞台。
            默认通过有线 USB（<code>http://127.0.0.1:17890</code>）或蓝牙 PAN 直连 Windows 桌面端。
          </p>
          <div className="unpaired-hero-actions">
            <GlassButton
              variant="primary"
              size="lg"
              onClick={() => setPairingModalOpen(true)}
            >
              <ShieldCheck size={18} />
              <span>立即配对连接桌面端</span>
            </GlassButton>
            <GlassButton variant="default" size="lg" onClick={enableDemoMode}>
              <Sparkles size={18} />
              <span>开启离线 DEMO 体验</span>
            </GlassButton>
          </div>
          <div className="unpaired-hero-hints">
            <div>
              <strong>USB ADB 直连</strong>
              <span>电脑运行桌面端后自动建立反向隧道，平板访问 127.0.0.1:17890 原生支持 PWA 全屏与常亮。</span>
            </div>
            <div>
              <strong>严格数据诚实</strong>
              <span>未连入真实服务前绝不伪造实时指标；离线预览始终带醒目 DEMO 标识，连入后自动切换真实流。</span>
            </div>
          </div>
        </GlassSurface>
      </section>
    );
  }

  const progressPct = music.durationMs > 0 ? Math.min(100, (posMs / music.durationMs) * 100) : 0;
  const sys = snapshot.system;
  const memGbUsed = (sys.memoryUsedMb / 1024).toFixed(1);
  const memGbTotal = (sys.memoryTotalMb / 1024).toFixed(0);
  const pendingTotal = snapshot.pendingApprovals.filter((a) => a.status === "pending").length;

  return (
    <section className="dashboard-grid" aria-label="智能仪表盘">
      {/* Left Hero Focus (~56%): Now Playing + Live Lyrics + Album Halo */}
      <GlassSurface elevation="elevated" interactive rounded="xl" className="dash-music-hero">
        <div className="dash-music-top">
          <div className="dash-music-eyebrow">
            <Disc3 size={15} className={music.playbackState === "playing" ? "spin-slow" : ""} />
            <span>{music.connected ? music.sourceApp || "正在播放" : "未检测到媒体播放"}</span>
          </div>
          <GlassButton
            size="sm"
            variant="ghost"
            onClick={() => setActiveView("music")}
            aria-label="进入沉浸音乐舞台"
          >
            <span>沉浸歌词舞台</span>
            <ArrowUpRight size={14} />
          </GlassButton>
        </div>

        <div className="dash-music-body">
          <div className="dash-album-wrap">
            <div className="dash-album-halo" aria-hidden="true" />
            {coverUrl ? (
              <img src={coverUrl} alt={music.album || music.title} className="dash-album-art" />
            ) : (
              <div className="dash-album-placeholder">
                <Disc3 size={48} />
              </div>
            )}
          </div>

          <div className="dash-music-meta">
            <h1 className="dash-track-title">{music.title || "等待桌面端音频"}</h1>
            <p className="dash-track-sub">
              {music.artist || "连接网易云音乐或系统 SMTC 媒体"}
              {music.album ? ` · ${music.album}` : ""}
            </p>

            {/* Live synced lyric preview */}
            <div className="dash-lyric-preview" onClick={() => setActiveView("music")}>
              {previewLines.length > 0 ? (
                previewLines.map(({ line, isActive }, idx) => (
                  <div
                    key={`${line.startMs}-${idx}`}
                    className={`dash-lyric-line ${isActive ? "is-active" : ""}`}
                  >
                    <p className="dash-lyric-main">{line.text}</p>
                    {isActive && line.translatedText && (
                      <p className="dash-lyric-trans">{line.translatedText}</p>
                    )}
                  </div>
                ))
              ) : (
                <p className="dash-lyric-empty">
                  {music.connected ? "暂无同步歌词，点击进入沉浸舞台" : "播放音乐后自动匹配网易云逐字歌词"}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="dash-music-footer">
          <div className="dash-progress-row">
            <span className="dash-time-code">{formatDurationMs(posMs)}</span>
            <div
              className="dash-progress-track"
              role="progressbar"
              aria-valuenow={Math.round(progressPct)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="dash-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <span className="dash-time-code">{formatDurationMs(music.durationMs)}</span>
          </div>

          <div className="dash-transport-controls">
            <GlassButton
              size="icon"
              variant="ghost"
              aria-label="上一首"
              onClick={() => void controlMusic({ action: "previous" })}
            >
              <SkipBack size={18} />
            </GlassButton>
            <GlassButton
              size="lg"
              variant="primary"
              aria-label={music.playbackState === "playing" ? "暂停" : "播放"}
              onClick={() => void controlMusic({ action: "toggle" })}
              className="dash-play-btn"
            >
              {music.playbackState === "playing" ? <Pause size={20} /> : <Play size={20} />}
            </GlassButton>
            <GlassButton
              size="icon"
              variant="ghost"
              aria-label="下一首"
              onClick={() => void controlMusic({ action: "next" })}
            >
              <SkipForward size={18} />
            </GlassButton>
          </div>
        </div>
      </GlassSurface>

      {/* Right Column (~44%): Dual-Core Agent Cards + Restrained System Pulse */}
      <div className="dash-right-stack">
        <div className="dash-agents-header">
          <div className="dash-agents-title">
            <Bot size={16} />
            <h2>AI Agent 实时双核</h2>
          </div>
          {pendingTotal > 0 && (
            <GlassPill tone="warning" pulse>
              <AlertCircle size={13} />
              <span>{pendingTotal} 条待审批</span>
            </GlassPill>
          )}
        </div>

        <div className="dash-agents-list">
          {snapshot.agents.length === 0 ? (
            <GlassSurface elevation="base" rounded="xl" className="dash-agent-empty">
              <p>当前主机暂未注册活跃 Agent。请在桌面端启动 Codex 或 Antigravity 适配器。</p>
            </GlassSurface>
          ) : (
            snapshot.agents.map((agent) => {
              const badge = workStateBadge(agent.workState);
              const agentSessions = snapshot.sessions.filter((s) => s.agentId === agent.id);
              const latestSession = agentSessions[0];
              const totalSessions = Math.max(agentSessions.length, agent.activeSessionCount);
              return (
                <GlassSurface
                  key={agent.id}
                  elevation="elevated"
                  interactive
                  rounded="xl"
                  tone={agent.pendingApprovalCount > 0 ? "warning" : "default"}
                  className="dash-agent-card"
                  onClick={() => openSessionInWorkbench(agent.id, latestSession?.id)}
                >
                  <div className="dash-agent-card-head">
                    <div className="dash-agent-identity">
                      <span className={`agent-status-dot is-${agent.workState}`} />
                      <div>
                        <h3>{agent.displayName}</h3>
                        <span className="dash-agent-ver">
                          {agent.kind} {agent.version ? `· ${agent.version}` : ""}
                        </span>
                      </div>
                    </div>
                    <div className="dash-agent-badges">
                      <GlassPill tone={badge.tone}>{badge.label}</GlassPill>
                      {agent.pendingApprovalCount > 0 && (
                        <GlassPill tone="danger">{agent.pendingApprovalCount} 审批</GlassPill>
                      )}
                    </div>
                  </div>

                  <p className="dash-agent-summary">
                    {latestSession?.lastMessagePreview ||
                      latestSession?.title ||
                      agent.capabilities.notes ||
                      "空闲待命，点击进入工作台"}
                  </p>

                  <div className="dash-agent-foot">
                    <div className="dash-cap-tags">
                      <span>
                        {totalSessions} 会话
                        {agent.activeSessionCount > 0 ? ` (${agent.activeSessionCount} 活跃)` : ""}
                      </span>
                      {agent.capabilities.sendMessage ? (
                        <span>双向控制</span>
                      ) : (
                        <span>只读观测</span>
                      )}
                      {agent.capabilities.approvals && <span>支持审批</span>}
                    </div>
                    <span className="dash-agent-enter">
                      进入工作台 <ArrowUpRight size={14} />
                    </span>
                  </div>
                </GlassSurface>
              );
            })
          )}
        </div>

        {/* Restrained System Telemetry Strip */}
        <GlassSurface elevation="base" rounded="xl" className="dash-telemetry-strip">
          <div className="telemetry-item">
            <span className="telemetry-label">
              <Activity size={13} /> CPU
            </span>
            <strong>{sys.cpuUsagePercent.toFixed(0)}%</strong>
          </div>
          <div className="telemetry-item">
            <span className="telemetry-label">
              <HardDrive size={13} /> RAM
            </span>
            <strong>
              {memGbUsed}/{memGbTotal}G
            </strong>
          </div>
          {sys.gpuUsagePercent !== undefined && (
            <div className="telemetry-item">
              <span className="telemetry-label">GPU</span>
              <strong>
                {sys.gpuUsagePercent.toFixed(0)}%
                {sys.gpuTempCelsius !== undefined ? ` · ${sys.gpuTempCelsius}°C` : ""}
              </strong>
            </div>
          )}
          <div className="telemetry-item">
            <span className="telemetry-label">
              <Wifi size={13} /> NET
            </span>
            <strong>↓{formatRate(sys.netRxBytesPerSec)}</strong>
          </div>
        </GlassSurface>
      </div>
    </section>
  );
};
