import React, { useMemo, useRef, useState } from "react";
import { LyricPlayer } from "@applemusic-like-lyrics/react";
import "@applemusic-like-lyrics/core/style.css";
import {
  Activity,
  AlertCircle,
  ArrowDownUp,
  ArrowUpRight,
  Bot,
  Cable,
  Cpu,
  Disc3,
  Folder,
  Gauge,
  HardDrive,
  Lock,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Thermometer,
} from "lucide-react";
import { GlassButton, GlassPill, GlassSurface, useTheme } from "../design-system";
import { useApp } from "../state/AppContext";
import { useInterpolatedPosition } from "../hooks/useInterpolatedPosition";
import {
  findActiveLyricIndex,
  formatDurationMs,
  toAmllLyricLines,
} from "../services/lyricAdapter";
import type { AgentWorkState, ApprovalRequestItem, SessionSummary } from "../protocol/types";

class DashAmllBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function formatRelativeAge(tsMs: number): string {
  if (!tsMs || tsMs <= 0) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
  if (diffSec < 60) return "刚刚";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

/**
 * Selects up to 2 prioritized sessions for an agent card:
 * 1) Any session with a pending approval is automatically pinned to the top (displacing least-recent normal sessions).
 * 2) Currently working sessions next.
 * 3) Most recently updated sessions last.
 */
function pickTopTwoTasks(
  agentId: string,
  sessions: SessionSummary[],
  pendingApprovals: ApprovalRequestItem[],
): Array<{ session: SessionSummary; pendingApproval?: ApprovalRequestItem }> {
  const activeApprovalsBySession = new Map<string, ApprovalRequestItem>();
  for (const app of pendingApprovals) {
    if (app.agentId === agentId && app.status === "pending") {
      if (!activeApprovalsBySession.has(app.sessionId)) {
        activeApprovalsBySession.set(app.sessionId, app);
      }
    }
  }

  const candidates = sessions
    .filter((s) => s.agentId === agentId)
    .map((session) => ({
      session,
      pendingApproval: activeApprovalsBySession.get(session.id),
    }));

  // If an approval targets a session not yet in the list, synthesize a virtual entry so it's always pinned
  for (const [sid, approval] of activeApprovalsBySession.entries()) {
    if (!candidates.some((c) => c.session.id === sid)) {
      candidates.unshift({
        session: {
          id: sid,
          agentId,
          title: approval.title || "待审批任务",
          workState: "waiting_approval",
          readOnly: false,
          protectedSelf: false,
          pendingApprovalCount: 1,
          createdAtMs: approval.createdAtMs,
          updatedAtMs: approval.createdAtMs,
        },
        pendingApproval: approval,
      });
    }
  }

  candidates.sort((a, b) => {
    const aHasApp = Boolean(a.pendingApproval) || a.session.pendingApprovalCount > 0 ? 1 : 0;
    const bHasApp = Boolean(b.pendingApproval) || b.session.pendingApprovalCount > 0 ? 1 : 0;
    if (aHasApp !== bHasApp) return bHasApp - aHasApp;

    const aWorking = a.session.workState === "working" ? 1 : 0;
    const bWorking = b.session.workState === "working" ? 1 : 0;
    if (aWorking !== bWorking) return bWorking - aWorking;

    return (b.session.updatedAtMs || 0) - (a.session.updatedAtMs || 0);
  });

  return candidates.slice(0, 2);
}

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

  const { quality } = useTheme();
  const isLiveOrDemo = connectionStatus === "connected" || demoMode;
  const music = snapshot.music;
  const coverUrl = resolveCoverUrl(music.coverUrl);
  const posMs = useInterpolatedPosition(music, clockOffsetMs, isLiveOrDemo);
  const [dragPosMs, setDragPosMs] = useState<number | null>(null);
  const draggingTrackRef = useRef(false);
  const displayPosMs = dragPosMs ?? posMs;

  const computeTrackMs = (el: HTMLDivElement, clientX: number): number => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || music.durationMs <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(ratio * music.durationMs);
  };

  const lyricLines = music.lyrics?.lines ?? [];
  const amllLines = useMemo(
    () =>
      toAmllLyricLines(music.lyrics, {
        showTranslation: true,
        durationMs: music.durationMs,
      }),
    [music.lyrics, music.durationMs],
  );
  const activeLyricIdx = useMemo(
    () => findActiveLyricIndex(lyricLines, posMs),
    [lyricLines, posMs],
  );

  const previewLines = useMemo(() => {
    if (lyricLines.length === 0) return [];
    const totalVisible = 10;
    const active = Math.max(0, activeLyricIdx);
    const maxStart = Math.max(0, lyricLines.length - totalVisible);
    const start = Math.min(maxStart, Math.max(0, active - 4));
    const end = Math.min(lyricLines.length, start + totalVisible);
    return lyricLines.slice(start, end).map((line, i) => {
      const realIdx = start + i;
      const distance = Math.abs(realIdx - active);
      return {
        line,
        realIdx,
        isActive: realIdx === activeLyricIdx,
        distance,
      };
    });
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

  const progressPct =
    music.durationMs > 0 ? Math.min(100, (displayPosMs / music.durationMs) * 100) : 0;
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

        <div className="dash-music-stage">
          {/* Left sub-column: Title + Artist above large rounded-square Album Art */}
          <div className="dash-music-left">
            <div className="dash-music-titles">
              <h1 className="dash-track-title" title={music.title}>
                {music.title || "等待桌面端音频"}
              </h1>
              <p className="dash-track-sub" title={music.artist}>
                {music.artist || "连接网易云音乐或系统 SMTC 媒体"}
                {music.album ? ` · ${music.album}` : ""}
              </p>
            </div>

            <div
              className="dash-album-wrap is-large"
              onClick={() => setActiveView("music")}
              role="button"
              tabIndex={0}
              title="点击进入全屏沉浸歌词舞台"
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") setActiveView("music");
              }}
            >
              <div className="dash-album-halo" aria-hidden="true" />
              {coverUrl ? (
                <img src={coverUrl} alt={music.album || music.title} className="dash-album-art" />
              ) : (
                <div className="dash-album-placeholder">
                  <Disc3 size={52} />
                </div>
              )}
            </div>
          </div>

          {/* Right sub-column: Native AMLL LyricPlayer with large auto-wrapping text strictly inside bounds */}
          <div className="dash-amll-host" aria-label="AMLL 实时同步歌词">
            {amllLines.length > 0 ? (
              <DashAmllBoundary
                fallback={
                  <div className="dash-lyric-waterfall" onClick={() => setActiveView("music")}>
                    {previewLines.map(({ line, realIdx, isActive, distance }) => (
                      <div
                        key={`${line.startMs}-${realIdx}`}
                        className={`dash-wf-line ${isActive ? "is-active" : distance <= 2 ? "is-near" : "is-far"}`}
                      >
                        <p className="dash-wf-main">{line.text}</p>
                        {isActive && line.translatedText && (
                          <p className="dash-wf-trans">{line.translatedText}</p>
                        )}
                      </div>
                    ))}
                  </div>
                }
              >
                <LyricPlayer
                  className="dash-amll-player"
                  lyricLines={amllLines}
                  currentTime={Math.round(posMs)}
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
              </DashAmllBoundary>
            ) : (
              <div className="dash-lyric-empty-wrap" onClick={() => setActiveView("music")}>
                <p className="dash-lyric-empty">
                  {music.connected ? "暂无同步歌词，点击进入沉浸舞台" : "播放音乐后自动匹配网易云逐字歌词"}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="dash-music-footer">
          <div className="dash-progress-row">
            <span className="dash-time-code">{formatDurationMs(displayPosMs)}</span>
            <div
              className="dash-progress-track is-interactive"
              role="slider"
              tabIndex={0}
              aria-label="拖动或点击校准播放进度"
              aria-valuenow={Math.round(progressPct)}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{ touchAction: "none" }}
              onPointerDown={(e) => {
                if (music.durationMs <= 0) return;
                draggingTrackRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragPosMs(computeTrackMs(e.currentTarget, e.clientX));
              }}
              onPointerMove={(e) => {
                if (!draggingTrackRef.current || music.durationMs <= 0) return;
                setDragPosMs(computeTrackMs(e.currentTarget, e.clientX));
              }}
              onPointerUp={(e) => {
                if (!draggingTrackRef.current) return;
                draggingTrackRef.current = false;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                const targetMs = computeTrackMs(e.currentTarget, e.clientX);
                setDragPosMs(null);
                if (music.durationMs > 0) {
                  void controlMusic({
                    action: "seek",
                    positionMs: targetMs,
                  });
                }
              }}
              onPointerCancel={() => {
                draggingTrackRef.current = false;
                setDragPosMs(null);
              }}
            >
              <div className="dash-progress-fill" style={{ width: `${progressPct}%` }} />
              <span className="dash-progress-thumb" style={{ left: `${progressPct}%` }} />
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

        <div className="dash-agents-list is-split-two">
          {snapshot.agents.length === 0 ? (
            <GlassSurface elevation="base" rounded="xl" className="dash-agent-empty">
              <p>当前主机暂未注册活跃 Agent。请在桌面端启动 Codex 或 Antigravity 适配器。</p>
            </GlassSurface>
          ) : (
            snapshot.agents.map((agent) => {
              const badge = workStateBadge(agent.workState);
              const agentSessions = snapshot.sessions.filter((s) => s.agentId === agent.id);
              const topTasks = pickTopTwoTasks(
                agent.id,
                snapshot.sessions,
                snapshot.pendingApprovals,
              );
              const totalSessions = Math.max(agentSessions.length, agent.activeSessionCount);
              const hasApproval =
                agent.pendingApprovalCount > 0 ||
                topTasks.some((t) => Boolean(t.pendingApproval));
              return (
                <GlassSurface
                  key={agent.id}
                  elevation="elevated"
                  rounded="xl"
                  tone={hasApproval ? "warning" : "default"}
                  className="dash-agent-card is-split-half"
                >
                  <div className="dash-agent-card-head">
                    <div className="dash-agent-identity">
                      <span className={`agent-status-dot is-${agent.workState}`} />
                      <div>
                        <h3>{agent.displayName}</h3>
                        <span className="dash-agent-ver">
                          {totalSessions} 会话 ·{" "}
                          {agent.capabilities.sendMessage ? "双向控制" : "只读观测"}
                          {agent.capabilities.approvals ? " · 支持审批" : ""}
                        </span>
                      </div>
                    </div>
                    <div className="dash-agent-badges">
                      <GlassPill tone={badge.tone}>{badge.label}</GlassPill>
                      {agent.pendingApprovalCount > 0 && (
                        <GlassPill tone="danger" pulse>
                          {agent.pendingApprovalCount} 审批
                        </GlassPill>
                      )}
                      <button
                        type="button"
                        className="dash-agent-enter-btn"
                        onClick={() => openSessionInWorkbench(agent.id, topTasks[0]?.session.id)}
                      >
                        工作台 <ArrowUpRight size={13} />
                      </button>
                    </div>
                  </div>

                  <div className="dash-agent-tasks">
                    {topTasks.length === 0 ? (
                      <div className="dash-task-empty">暂无最近运行任务，点击右上角进入工作台</div>
                    ) : (
                      topTasks.map(({ session, pendingApproval }) => {
                        const isPinnedApproval =
                          Boolean(pendingApproval) || session.pendingApprovalCount > 0;
                        return (
                          <button
                            key={session.id}
                            type="button"
                            className={`dash-task-row ${isPinnedApproval ? "is-approval-pinned" : ""}`}
                            onClick={() => openSessionInWorkbench(agent.id, session.id)}
                          >
                            <div className="dash-task-main">
                              {isPinnedApproval ? (
                                <ShieldAlert size={14} className="dash-task-approval-icon" />
                              ) : (
                                <span className={`agent-status-dot is-${session.workState}`} />
                              )}
                              {session.projectName && (
                                <span className="dash-task-project">
                                  <Folder size={11} />
                                  {session.projectName}
                                </span>
                              )}
                              <span className="dash-task-title">{session.title}</span>
                              {session.protectedSelf && (
                                <Lock size={11} className="wb-lock-icon" aria-label="受保护只读" />
                              )}
                            </div>
                            <div className="dash-task-right">
                              {isPinnedApproval ? (
                                <GlassPill tone="warning" pulse>
                                  待审批 · 置顶
                                </GlassPill>
                              ) : (
                                <span className="dash-task-age">
                                  {formatRelativeAge(session.updatedAtMs)}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </GlassSurface>
              );
            })
          )}
        </div>

        {/* 2x3 Hardware Telemetry Card: CPU / CPU Temp / GPU / GPU Temp / RAM / NET */}
        <GlassSurface elevation="elevated" rounded="xl" className="dash-telemetry-card">
          <div className="dash-telemetry-grid">
            <div className="telemetry-cell">
              <span className="telemetry-label">
                <Cpu size={13} /> CPU
              </span>
              <strong>{sys.cpuUsagePercent.toFixed(0)}%</strong>
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label">
                <Activity size={13} /> CPU温度
              </span>
              <strong>
                {sys.cpuTempCelsius !== undefined ? `${Math.round(sys.cpuTempCelsius)}°C` : "--"}
              </strong>
            </div>

            <div className="telemetry-cell" title={sys.gpuName || "GPU"}>
              <span className="telemetry-label">
                <Gauge size={13} /> GPU
              </span>
              <strong>
                {sys.gpuUsagePercent !== undefined ? `${Math.round(sys.gpuUsagePercent)}%` : "--"}
              </strong>
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label">
                <Thermometer size={13} /> GPU温度
              </span>
              <strong>
                {sys.gpuTempCelsius !== undefined ? `${Math.round(sys.gpuTempCelsius)}°C` : "--"}
              </strong>
            </div>

            <div className="telemetry-cell">
              <span className="telemetry-label">
                <HardDrive size={13} /> RAM
              </span>
              <strong>
                {memGbUsed} / {memGbTotal}G
              </strong>
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label">
                <ArrowDownUp size={13} /> NET
              </span>
              <strong className="telemetry-net-val">
                <span>↓ {formatRate(sys.netRxBytesPerSec)}</span>
                <span>↑ {formatRate(sys.netTxBytesPerSec)}</span>
              </strong>
            </div>
          </div>
        </GlassSurface>
      </div>
    </section>
  );
};
