import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileDiff,
  Folder,
  FolderGit2,
  FolderOpen,
  Lock,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Square,
  Terminal,
  Wrench,
} from "lucide-react";
import { GlassButton, GlassModal, GlassPill, GlassSurface } from "../design-system";
import { useApp } from "../state/AppContext";
import { SafeMarkdown } from "../components/SafeMarkdown";
import { DiffViewer } from "../components/DiffViewer";
import { LuoDeskApiError } from "../services/api";
import type { SessionSummary, ToolExecutionRecord } from "../protocol/types";

function formatShortAge(tsMs: number): string {
  if (!tsMs || tsMs <= 0) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
  if (diffSec < 60) return "刚刚";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

interface ProjectGroup {
  key: string;
  name: string;
  projectPath?: string;
  latestMs: number;
  sessions: SessionSummary[];
}

const ToolCard: React.FC<{ tool: ToolExecutionRecord }> = ({ tool }) => {
  const [open, setOpen] = useState(tool.status === "running" || tool.status === "failed");

  const statusTone =
    tool.status === "succeeded"
      ? "success"
      : tool.status === "failed" || tool.status === "denied"
        ? "danger"
        : "accent";

  return (
    <div className="wb-tool-card">
      <button
        type="button"
        className="wb-tool-head"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <div className="wb-tool-head-left">
          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          <Wrench size={14} />
          <strong>{tool.toolName}</strong>
          <span className="wb-tool-summary">{tool.summary}</span>
        </div>
        <GlassPill tone={statusTone}>{tool.status}</GlassPill>
      </button>

      {open && (
        <div className="wb-tool-body">
          {tool.command && (
            <div className="wb-tool-meta-line">
              <Terminal size={13} />
              <code>{tool.command}</code>
            </div>
          )}
          {tool.filePath && (
            <div className="wb-tool-meta-line">
              <FolderGit2 size={13} />
              <code>{tool.filePath}</code>
            </div>
          )}
          {tool.outputPreview && <pre className="wb-tool-output">{tool.outputPreview}</pre>}
        </div>
      )}
    </div>
  );
};

export const WorkbenchView: React.FC = () => {
  const {
    snapshot,
    sessionDetails,
    selectedAgentId,
    selectedSessionId,
    openSessionInWorkbench,
    loadSessionDetail,
    createSession,
    sendMessage,
    abortSession,
  } = useApp();

  const activeAgent = useMemo(
    () =>
      snapshot.agents.find((a) => a.id === selectedAgentId) ?? snapshot.agents[0] ?? null,
    [snapshot.agents, selectedAgentId],
  );

  const agentSessions = useMemo(
    () =>
      activeAgent
        ? snapshot.sessions.filter((s) => s.agentId === activeAgent.id)
        : snapshot.sessions,
    [snapshot.sessions, activeAgent],
  );

  const activeSession = useMemo(
    () =>
      agentSessions.find((s) => s.id === selectedSessionId) ?? agentSessions[0] ?? null,
    [agentSessions, selectedSessionId],
  );

  const detail = activeSession ? sessionDetails[activeSession.id] : undefined;

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newProjectPath, setNewProjectPath] = useState("");
  const [showDiffs, setShowDiffs] = useState(true);
  const [filterQuery, setFilterQuery] = useState("");
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});

  const projectGroups = useMemo<ProjectGroup[]>(() => {
    const q = filterQuery.trim().toLowerCase();
    const map = new Map<string, ProjectGroup>();
    for (const s of agentSessions) {
      if (q) {
        const haystack = `${s.title} ${s.projectName ?? ""} ${s.projectPath ?? ""}`.toLowerCase();
        if (!haystack.includes(q)) continue;
      }
      const name = s.projectName?.trim() || "其他会话";
      const key = s.projectPath?.trim() || name;
      let group = map.get(key);
      if (!group) {
        group = {
          key,
          name,
          projectPath: s.projectPath,
          latestMs: s.updatedAtMs || 0,
          sessions: [],
        };
        map.set(key, group);
      }
      group.sessions.push(s);
      if ((s.updatedAtMs || 0) > group.latestMs) {
        group.latestMs = s.updatedAtMs || 0;
      }
    }
    const list = Array.from(map.values());
    for (const g of list) {
      g.sessions.sort((a, b) => {
        if (a.pendingApprovalCount !== b.pendingApprovalCount) {
          return b.pendingApprovalCount - a.pendingApprovalCount;
        }
        return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
      });
    }
    list.sort((a, b) => b.latestMs - a.latestMs);
    return list;
  }, [agentSessions, filterQuery]);

  const toggleProject = (key: string, currentlyOpen: boolean) => {
    setCollapsedProjects((prev) => ({ ...prev, [key]: currentlyOpen }));
  };

  useEffect(() => {
    if (activeSession && !sessionDetails[activeSession.id]) {
      void loadSessionDetail(activeSession.id);
    }
  }, [activeSession, sessionDetails, loadSessionDetail]);

  const isLocked =
    !activeAgent ||
    !activeSession ||
    activeSession.readOnly ||
    activeSession.protectedSelf ||
    !activeAgent.capabilities.sendMessage;

  const lockReason = !activeAgent
    ? "暂无可用 Agent"
    : !activeSession
      ? "请先选择或新建一个会话"
      : activeSession.protectedSelf
        ? "此会话受防递归守卫保护（protectedSelf: true），仅支持只读观测，禁止自指写入"
        : activeSession.readOnly
          ? "此会话处于只读保护状态"
          : !activeAgent.capabilities.sendMessage
            ? `${activeAgent.displayName} 当前仅支持只读观测，未开放消息写入能力`
            : "";

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked || !activeAgent || !activeSession || !draft.trim()) return;
    setSending(true);
    setSendError(null);
    try {
      await sendMessage(activeSession.id, activeAgent.id, draft);
      setDraft("");
    } catch (err) {
      setSendError(
        err instanceof LuoDeskApiError
          ? `${err.code}: ${err.message}`
          : "发送消息失败，请检查桌面服务连接",
      );
    } finally {
      setSending(false);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAgent) return;
    try {
      await createSession({
        agentId: activeAgent.id,
        title: newTitle.trim() || undefined,
        projectPath: newProjectPath.trim() || undefined,
      });
      setNewTitle("");
      setNewProjectPath("");
      setCreateOpen(false);
    } catch (err) {
      setSendError(err instanceof LuoDeskApiError ? err.message : "新建会话失败");
    }
  };

  const canAbort =
    Boolean(activeAgent?.capabilities.abortTurn) &&
    Boolean(activeSession) &&
    !activeSession?.readOnly &&
    !activeSession?.protectedSelf &&
    (activeSession?.workState === "working" || activeSession?.workState === "waiting_approval");

  return (
    <section className="workbench-layout" aria-label="Agent 工作台">
      {/* Left rail: Agent selector + capability matrix + session list */}
      <GlassSurface elevation="elevated" rounded="xl" className="wb-sidebar">
        <div className="wb-agent-tabs" role="tablist" aria-label="Agent 切换">
          {snapshot.agents.map((agent) => {
            const active = activeAgent?.id === agent.id;
            return (
              <button
                key={agent.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`wb-agent-tab ${active ? "is-active" : ""}`}
                onClick={() => openSessionInWorkbench(agent.id)}
              >
                <span className={`agent-status-dot is-${agent.workState}`} />
                <span>{agent.displayName}</span>
                {agent.pendingApprovalCount > 0 && (
                  <span className="wb-mini-badge">{agent.pendingApprovalCount}</span>
                )}
              </button>
            );
          })}
        </div>

        {activeAgent && (
          <div className="wb-cap-panel">
            <div className="wb-cap-chips">
              <GlassPill tone={activeAgent.capabilities.sendMessage ? "success" : "neutral"}>
                {activeAgent.capabilities.sendMessage ? "双向对话" : "只读模式"}
              </GlassPill>
              <GlassPill tone={activeAgent.capabilities.approvals ? "accent" : "neutral"}>
                {activeAgent.capabilities.approvals ? "支持审批" : "无审批通道"}
              </GlassPill>
              <GlassPill tone={activeAgent.capabilities.fileDiffs ? "accent" : "neutral"}>
                {activeAgent.capabilities.fileDiffs ? "实时 Diff" : "无 Diff"}
              </GlassPill>
            </div>
            {activeAgent.capabilities.notes && (
              <p className="wb-cap-note">{activeAgent.capabilities.notes}</p>
            )}
          </div>
        )}

        <div className="wb-sessions-head">
          <span>项目 ({projectGroups.length}) · {agentSessions.length} 会话</span>
          <GlassButton
            size="sm"
            variant="primary"
            disabled={!activeAgent?.capabilities.createSession}
            title={
              activeAgent?.capabilities.createSession
                ? "创建新会话"
                : "当前 Agent 不支持从平板新建会话"
            }
            onClick={() => setCreateOpen(true)}
          >
            <Plus size={14} />
            <span>新建</span>
          </GlassButton>
        </div>

        <div className="wb-filter-box">
          <Search size={13} />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="筛选项目或对话标题…"
            aria-label="筛选项目或对话标题"
          />
        </div>

        <div className="wb-sessions-scroll">
          {projectGroups.length === 0 ? (
            <div className="wb-empty-note">当前 Agent 暂无匹配的项目或会话记录。</div>
          ) : (
            projectGroups.map((group, groupIndex) => {
              const containsActive = group.sessions.some((s) => s.id === activeSession?.id);
              const defaultOpen = groupIndex < 4 || containsActive || Boolean(filterQuery.trim());
              const isCollapsed = collapsedProjects[group.key] ?? !defaultOpen;
              const isOpen = !isCollapsed;
              return (
                <div key={group.key} className="wb-project-group">
                  <button
                    type="button"
                    className="wb-project-head"
                    onClick={() => toggleProject(group.key, isOpen)}
                    aria-expanded={isOpen}
                    title={group.projectPath || group.name}
                  >
                    <span className="wb-project-head-left">
                      {isOpen ? <FolderOpen size={14} /> : <Folder size={14} />}
                      <span className="wb-project-name">{group.name}</span>
                    </span>
                    <span className="wb-project-count">{group.sessions.length}</span>
                  </button>

                  {isOpen && (
                    <div className="wb-project-sessions">
                      {group.sessions.map((session) => {
                        const selected = activeSession?.id === session.id;
                        const isWorking = session.workState === "working";
                        return (
                          <button
                            key={session.id}
                            type="button"
                            className={`wb-session-row ${selected ? "is-selected" : ""}`}
                            onClick={() => openSessionInWorkbench(session.agentId, session.id)}
                          >
                            <span className="wb-session-row-title">{session.title}</span>
                            <span className="wb-session-row-right">
                              {session.protectedSelf && (
                                <Lock size={11} className="wb-lock-icon" aria-label="防递归保护" />
                              )}
                              {session.pendingApprovalCount > 0 ? (
                                <span className="wb-mini-badge">
                                  {session.pendingApprovalCount}
                                </span>
                              ) : isWorking ? (
                                <span className="wb-live-dot" aria-label="运行中" />
                              ) : (
                                <span className="wb-session-age">
                                  {formatShortAge(session.updatedAtMs)}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </GlassSurface>

      {/* Right stage: Streaming Markdown + Tools + Unified Diffs + Bidirectional Composer */}
      <GlassSurface elevation="elevated" rounded="xl" className="wb-main">
        {activeSession ? (
          <>
            <div className="wb-main-header">
              <div>
                <div className="wb-main-title-row">
                  <h2>{activeSession.title}</h2>
                  {activeSession.protectedSelf && (
                    <GlassPill tone="warning">
                      <Lock size={12} />
                      <span>防递归受保护 · 只读</span>
                    </GlassPill>
                  )}
                </div>
                {activeSession.projectPath && (
                  <p className="wb-main-path">
                    <FolderGit2 size={13} />
                    <span>{activeSession.projectPath}</span>
                  </p>
                )}
              </div>

              <div className="wb-main-actions">
                {(detail?.diffs.length ?? 0) > 0 && (
                  <GlassButton
                    size="sm"
                    variant={showDiffs ? "primary" : "ghost"}
                    onClick={() => setShowDiffs((v) => !v)}
                  >
                    <FileDiff size={14} />
                    <span>Diff ({detail?.diffs.length})</span>
                  </GlassButton>
                )}
                {canAbort && activeAgent && (
                  <GlassButton
                    size="sm"
                    variant="danger"
                    onClick={() => void abortSession(activeSession.id, activeAgent.id)}
                  >
                    <Square size={13} />
                    <span>中止任务</span>
                  </GlassButton>
                )}
              </div>
            </div>

            {(activeSession.protectedSelf || activeSession.readOnly) && (
              <div className="wb-protected-banner">
                <ShieldAlert size={16} />
                <span>{lockReason}</span>
              </div>
            )}

            <div className="wb-timeline">
              {(detail?.messages ?? []).length === 0 ? (
                <div className="wb-timeline-empty">
                  <p>该会话尚无消息记录。发送一条指令以开始协作。</p>
                </div>
              ) : (
                (detail?.messages ?? []).map((msg) => (
                  <article key={msg.id} className={`wb-message is-${msg.role}`}>
                    <div className="wb-message-meta">
                      <strong>
                        {msg.role === "user"
                          ? "你"
                          : msg.role === "assistant"
                            ? activeAgent?.displayName ?? msg.agentId
                            : msg.role === "system"
                              ? "系统"
                              : "工具"}
                      </strong>
                      {msg.isStreaming && <GlassPill tone="accent">流式输出中…</GlassPill>}
                    </div>

                    {msg.reasoning && (
                      <details className="wb-reasoning-box">
                        <summary>思维链 / 推理过程</summary>
                        <pre>{msg.reasoning}</pre>
                      </details>
                    )}

                    <SafeMarkdown content={msg.content} />
                  </article>
                ))
              )}

              {/* Tool execution cards */}
              {(detail?.tools ?? []).length > 0 && (
                <div className="wb-section-block">
                  <h3 className="wb-block-label">工具调用轨迹 ({detail!.tools.length})</h3>
                  <div className="wb-tools-stack">
                    {detail!.tools.map((tool) => (
                      <ToolCard key={tool.id} tool={tool} />
                    ))}
                  </div>
                </div>
              )}

              {/* Unified Diff records */}
              {showDiffs && (detail?.diffs ?? []).length > 0 && (
                <div className="wb-section-block">
                  <h3 className="wb-block-label">文件变更 Diff ({detail!.diffs.length})</h3>
                  <div className="wb-diffs-stack">
                    {detail!.diffs.map((diff) => (
                      <div key={diff.id} className="wb-diff-item">
                        <div className="wb-diff-item-head">
                          <code>{diff.filePath}</code>
                          <span className="wb-diff-stats">
                            <span className="stat-add">+{diff.addedLines}</span>
                            <span className="stat-del">-{diff.removedLines}</span>
                          </span>
                        </div>
                        <DiffViewer unifiedDiff={diff.unifiedDiff} maxHeight={240} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Bidirectional Composer */}
            <form className="wb-composer" onSubmit={(e) => void handleSend(e)}>
              {sendError && <div className="wb-composer-error">{sendError}</div>}
              <div className="wb-composer-row">
                <textarea
                  className="lg-textarea"
                  rows={2}
                  disabled={isLocked || sending}
                  placeholder={
                    isLocked
                      ? lockReason
                      : `向 ${activeAgent?.displayName ?? "Agent"} 发送指令（Ctrl+Enter 发送）…`
                  }
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      void handleSend(e);
                    }
                  }}
                />
                <GlassButton
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={isLocked || sending || !draft.trim()}
                >
                  <Send size={16} />
                  <span>{sending ? "发送中" : "发送"}</span>
                </GlassButton>
              </div>
            </form>
          </>
        ) : (
          <div className="wb-timeline-empty">
            <p>请选择左侧会话，或点击「新建」开启一个 Agent 协作会话。</p>
          </div>
        )}
      </GlassSurface>

      {/* Create Session Modal */}
      <GlassModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={`新建 ${activeAgent?.displayName ?? "Agent"} 会话`}
        maxWidth={520}
      >
        <form className="create-session-form" onSubmit={(e) => void handleCreateSession(e)}>
          <label className="pairing-field">
            <span>会话标题（可选）</span>
            <input
              type="text"
              className="lg-input"
              placeholder="例如：审查鉴权模块边界条件"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </label>
          <label className="pairing-field">
            <span>工作区项目路径（可选）</span>
            <input
              type="text"
              className="lg-input"
              placeholder="例如：D:\luodesk"
              value={newProjectPath}
              onChange={(e) => setNewProjectPath(e.target.value)}
            />
          </label>
          <div className="create-session-actions">
            <GlassButton variant="ghost" onClick={() => setCreateOpen(false)}>
              取消
            </GlassButton>
            <GlassButton type="submit" variant="primary">
              创建会话
            </GlassButton>
          </div>
        </form>
      </GlassModal>
    </section>
  );
};
