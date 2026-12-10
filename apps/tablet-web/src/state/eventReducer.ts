import {
  PROTOCOL_VERSION,
  type ApprovalRequestItem,
  type ChatMessage,
  type DomainEvent,
  type FileDiffRecord,
  type MusicState,
  type SessionDetailResponse,
  type StateSnapshot,
  type ToolExecutionRecord,
} from "../protocol/types";

export interface CompletionNotice {
  id: string;
  agentId: string;
  sessionId: string;
  summary: string;
  changedFiles: string[];
  durationMs?: number;
  receivedAtMs: number;
}

export interface SessionDetailCache {
  messages: ChatMessage[];
  tools: ToolExecutionRecord[];
  diffs: FileDiffRecord[];
}

export interface DomainStoreState {
  snapshot: StateSnapshot;
  sessionDetails: Record<string, SessionDetailCache>;
  completionNotices: CompletionNotice[];
  lastConnectionNote?: string;
}

export function createEmptySnapshot(nowMs = Date.now()): StateSnapshot {
  return {
    protocolVersion: PROTOCOL_VERSION,
    seq: 0,
    serverTimeMs: nowMs,
    hostName: "",
    agents: [],
    sessions: [],
    pendingApprovals: [],
    music: {
      connected: false,
      title: "",
      artist: "",
      album: "",
      playbackState: "stopped",
      durationMs: 0,
      positionMs: 0,
      playbackRate: 0,
      serverTimestampMs: nowMs,
    },
    system: {
      hostname: "",
      osVersion: "",
      uptimeSeconds: 0,
      cpuUsagePercent: 0,
      cpuName: "",
      memoryUsedMb: 0,
      memoryTotalMb: 0,
      netRxBytesPerSec: 0,
      netTxBytesPerSec: 0,
      serverRssMb: 0,
      sampledAtMs: nowMs,
    },
  };
}

export function mergeSessionDetail(
  state: DomainStoreState,
  detail: SessionDetailResponse,
): DomainStoreState {
  const existingSessions = state.snapshot.sessions;
  const hasSession = existingSessions.some((s) => s.id === detail.session.id);
  const nextSessions = hasSession
    ? existingSessions.map((s) => (s.id === detail.session.id ? detail.session : s))
    : [detail.session, ...existingSessions];

  return {
    ...state,
    snapshot: {
      ...state.snapshot,
      sessions: nextSessions,
    },
    sessionDetails: {
      ...state.sessionDetails,
      [detail.session.id]: {
        messages: detail.messages,
        tools: detail.tools,
        diffs: detail.diffs,
      },
    },
  };
}

function upsertApproval(
  list: ApprovalRequestItem[],
  item: ApprovalRequestItem,
): ApprovalRequestItem[] {
  const idx = list.findIndex((a) => a.id === item.id);
  if (idx === -1) {
    return [...list, item];
  }
  const copy = [...list];
  copy[idx] = item;
  return copy;
}

function recomputePendingCounts(snapshot: StateSnapshot): StateSnapshot {
  const byAgent = new Map<string, number>();
  const bySession = new Map<string, number>();
  for (const item of snapshot.pendingApprovals) {
    if (item.status === "pending") {
      byAgent.set(item.agentId, (byAgent.get(item.agentId) ?? 0) + 1);
      bySession.set(item.sessionId, (bySession.get(item.sessionId) ?? 0) + 1);
    }
  }
  return {
    ...snapshot,
    agents: snapshot.agents.map((a) => ({
      ...a,
      pendingApprovalCount: byAgent.get(a.id) ?? 0,
    })),
    sessions: snapshot.sessions.map((s) => ({
      ...s,
      pendingApprovalCount: bySession.get(s.id) ?? 0,
    })),
  };
}

/**
 * Pure event reducer applying all 13+1 DomainEvents onto the store state.
 */
export function applyDomainEvent(
  state: DomainStoreState,
  event: DomainEvent,
  seq?: number,
  timestampMs = Date.now(),
): DomainStoreState {
  const nextSeq = seq !== undefined ? Math.max(state.snapshot.seq, seq) : state.snapshot.seq;
  const baseSnapshot: StateSnapshot = {
    ...state.snapshot,
    seq: nextSeq,
  };

  switch (event.type) {
    case "AgentStarted": {
      const exists = baseSnapshot.sessions.some((s) => s.id === event.sessionId);
      const sessions = exists
        ? baseSnapshot.sessions.map((s) =>
            s.id === event.sessionId
              ? { ...s, title: event.title || s.title, workState: "working" as const, updatedAtMs: timestampMs }
              : s,
          )
        : [
            {
              id: event.sessionId,
              agentId: event.agentId,
              title: event.title,
              projectPath: event.projectPath,
              projectName: event.projectPath?.split(/[\\/]/).filter(Boolean).pop(),
              workState: "working" as const,
              readOnly: false,
              protectedSelf: false,
              pendingApprovalCount: 0,
              createdAtMs: timestampMs,
              updatedAtMs: timestampMs,
            },
            ...baseSnapshot.sessions,
          ];
      const agents = baseSnapshot.agents.map((a) =>
        a.id === event.agentId
          ? {
              ...a,
              workState: "working" as const,
              activeSessionCount: sessions.filter((s) => s.agentId === a.id).length,
              updatedAtMs: timestampMs,
            }
          : a,
      );
      return { ...state, snapshot: { ...baseSnapshot, agents, sessions } };
    }

    case "AgentWorking": {
      const agents = baseSnapshot.agents.map((a) =>
        a.id === event.agentId ? { ...a, workState: "working" as const, updatedAtMs: timestampMs } : a,
      );
      const sessions = baseSnapshot.sessions.map((s) =>
        s.id === event.sessionId
          ? {
              ...s,
              workState: "working" as const,
              lastMessagePreview: event.detail ?? s.lastMessagePreview,
              updatedAtMs: timestampMs,
            }
          : s,
      );
      return { ...state, snapshot: { ...baseSnapshot, agents, sessions } };
    }

    case "AgentMessageDelta": {
      const detail = state.sessionDetails[event.sessionId] ?? {
        messages: [],
        tools: [],
        diffs: [],
      };
      const existingIdx = detail.messages.findIndex((m) => m.id === event.messageId);
      let nextMessages: ChatMessage[];
      let previewText = event.delta;

      if (existingIdx === -1) {
        const created: ChatMessage = {
          id: event.messageId,
          sessionId: event.sessionId,
          agentId: event.agentId,
          role: event.role,
          content: event.delta,
          reasoning: event.reasoningDelta,
          isStreaming: !event.done,
          createdAtMs: timestampMs,
          updatedAtMs: timestampMs,
        };
        nextMessages = [...detail.messages, created];
        previewText = created.content;
      } else {
        const prev = detail.messages[existingIdx]!;
        const updated: ChatMessage = {
          ...prev,
          content: prev.content + event.delta,
          reasoning:
            event.reasoningDelta !== undefined
              ? `${prev.reasoning ?? ""}${event.reasoningDelta}`
              : prev.reasoning,
          isStreaming: !event.done,
          updatedAtMs: timestampMs,
        };
        nextMessages = [...detail.messages];
        nextMessages[existingIdx] = updated;
        previewText = updated.content;
      }

      const trimmedPreview = previewText.replace(/\s+/g, " ").trim().slice(0, 110);
      const sessions = baseSnapshot.sessions.map((s) =>
        s.id === event.sessionId
          ? {
              ...s,
              lastMessagePreview: trimmedPreview || s.lastMessagePreview,
              updatedAtMs: timestampMs,
            }
          : s,
      );

      return {
        ...state,
        snapshot: { ...baseSnapshot, sessions },
        sessionDetails: {
          ...state.sessionDetails,
          [event.sessionId]: {
            ...detail,
            messages: nextMessages,
          },
        },
      };
    }

    case "AgentToolExecuted": {
      const detail = state.sessionDetails[event.sessionId] ?? {
        messages: [],
        tools: [],
        diffs: [],
      };
      const toolIdx = detail.tools.findIndex((t) => t.id === event.tool.id);
      const nextTools =
        toolIdx === -1
          ? [...detail.tools, event.tool]
          : detail.tools.map((t, i) => (i === toolIdx ? event.tool : t));

      let nextDiffs = detail.diffs;
      if (event.diff) {
        const diffIdx = detail.diffs.findIndex((d) => d.id === event.diff!.id);
        nextDiffs =
          diffIdx === -1
            ? [...detail.diffs, event.diff]
            : detail.diffs.map((d, i) => (i === diffIdx ? event.diff! : d));
      }

      return {
        ...state,
        snapshot: baseSnapshot,
        sessionDetails: {
          ...state.sessionDetails,
          [event.sessionId]: {
            ...detail,
            tools: nextTools,
            diffs: nextDiffs,
          },
        },
      };
    }

    case "ApprovalRequested": {
      const pendingApprovals = upsertApproval(baseSnapshot.pendingApprovals, event.approval);
      const agents = baseSnapshot.agents.map((a) =>
        a.id === event.approval.agentId
          ? { ...a, workState: "waiting_approval" as const, updatedAtMs: timestampMs }
          : a,
      );
      const sessions = baseSnapshot.sessions.map((s) =>
        s.id === event.approval.sessionId
          ? { ...s, workState: "waiting_approval" as const, updatedAtMs: timestampMs }
          : s,
      );
      return {
        ...state,
        snapshot: recomputePendingCounts({
          ...baseSnapshot,
          agents,
          sessions,
          pendingApprovals,
        }),
      };
    }

    case "ApprovalResolved": {
      const pendingApprovals = baseSnapshot.pendingApprovals.filter(
        (item) => item.id !== event.approvalId,
      );
      const hasMoreForSession = pendingApprovals.some(
        (item) => item.sessionId === event.sessionId && item.status === "pending",
      );
      const hasMoreForAgent = pendingApprovals.some(
        (item) => item.agentId === event.agentId && item.status === "pending",
      );
      const agents = baseSnapshot.agents.map((a) =>
        a.id === event.agentId && !hasMoreForAgent && a.workState === "waiting_approval"
          ? { ...a, workState: "working" as const, updatedAtMs: event.resolvedAtMs }
          : a,
      );
      const sessions = baseSnapshot.sessions.map((s) =>
        s.id === event.sessionId && !hasMoreForSession && s.workState === "waiting_approval"
          ? { ...s, workState: "working" as const, updatedAtMs: event.resolvedAtMs }
          : s,
      );
      return {
        ...state,
        snapshot: recomputePendingCounts({
          ...baseSnapshot,
          agents,
          sessions,
          pendingApprovals,
        }),
      };
    }

    case "AgentCompleted": {
      const agents = baseSnapshot.agents.map((a) =>
        a.id === event.agentId ? { ...a, workState: "completed" as const, updatedAtMs: timestampMs } : a,
      );
      const sessions = baseSnapshot.sessions.map((s) =>
        s.id === event.sessionId
          ? {
              ...s,
              workState: "completed" as const,
              lastMessagePreview: event.summary || s.lastMessagePreview,
              updatedAtMs: timestampMs,
            }
          : s,
      );
      const notice: CompletionNotice = {
        id: `done-${event.sessionId}-${timestampMs}`,
        agentId: event.agentId,
        sessionId: event.sessionId,
        summary: event.summary,
        changedFiles: event.changedFiles,
        durationMs: event.durationMs,
        receivedAtMs: timestampMs,
      };
      return {
        ...state,
        snapshot: { ...baseSnapshot, agents, sessions },
        completionNotices: [notice, ...state.completionNotices].slice(0, 5),
      };
    }

    case "AgentFailed": {
      const agents = baseSnapshot.agents.map((a) =>
        a.id === event.agentId
          ? {
              ...a,
              workState: "failed" as const,
              lastError: `${event.errorCode}: ${event.message}`,
              updatedAtMs: timestampMs,
            }
          : a,
      );
      const sessions = baseSnapshot.sessions.map((s) =>
        s.id === event.sessionId
          ? {
              ...s,
              workState: "failed" as const,
              lastMessagePreview: event.message,
              updatedAtMs: timestampMs,
            }
          : s,
      );
      return { ...state, snapshot: { ...baseSnapshot, agents, sessions } };
    }

    case "MusicChanged": {
      return {
        ...state,
        snapshot: {
          ...baseSnapshot,
          music: event.music,
        },
      };
    }

    case "MusicProgressUpdated": {
      const nextMusic: MusicState = {
        ...baseSnapshot.music,
        connected: true,
        trackKey: event.trackKey || baseSnapshot.music.trackKey,
        positionMs: event.positionMs,
        durationMs: event.durationMs || baseSnapshot.music.durationMs,
        playbackRate: event.playbackRate,
        playbackState: event.playbackRate > 0 ? "playing" : "paused",
        serverTimestampMs: event.serverTimestampMs,
      };
      return { ...state, snapshot: { ...baseSnapshot, music: nextMusic } };
    }

    case "MusicPaused": {
      const nextMusic: MusicState = {
        ...baseSnapshot.music,
        playbackState: "paused",
        positionMs: event.positionMs,
        playbackRate: 0,
        serverTimestampMs: event.serverTimestampMs,
      };
      return { ...state, snapshot: { ...baseSnapshot, music: nextMusic } };
    }

    case "SystemMetricsUpdated": {
      return {
        ...state,
        snapshot: {
          ...baseSnapshot,
          system: event.metrics,
        },
      };
    }

    case "ConnectionLost": {
      return {
        ...state,
        snapshot: baseSnapshot,
        lastConnectionNote: event.reason,
      };
    }

    case "ConnectionRestored": {
      return {
        ...state,
        snapshot: baseSnapshot,
        lastConnectionNote: undefined,
      };
    }
  }
}
