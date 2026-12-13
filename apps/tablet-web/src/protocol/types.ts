/**
 * LuoDesk Unified Protocol v1.0.0
 * Strictly matches docs/API_CONTRACT.md (FROZEN MVP v1, camelCase JSON).
 */

export const PROTOCOL_VERSION = "1.0.0" as const;

export type ErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "PAIRING_EXPIRED"
  | "PAIRING_INVALID"
  | "REPLAY_DETECTED"
  | "NOT_FOUND"
  | "AGENT_UNAVAILABLE"
  | "CAPABILITY_UNSUPPORTED"
  | "APPROVAL_ALREADY_RESOLVED"
  | "APPROVAL_SESSION_MISMATCH"
  | "APPROVAL_NOT_FOUND"
  | "PROTECTED_SESSION"
  | "INVALID_ARGUMENT"
  | "INTERNAL_ERROR";

export interface ApiErrorResponse {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
    requestId?: string;
  };
}

// 3.1 Agent capabilities & summary
export type AgentKind = "codex" | "antigravity" | "claude_code" | "gemini_cli" | "opencode";

export type AgentConnectionState =
  | "connected"
  | "connecting"
  | "degraded"
  | "disconnected"
  | "unavailable";

export type AgentWorkState = "idle" | "working" | "waiting_approval" | "completed" | "failed";

export interface AgentCapabilities {
  listSessions: boolean;
  createSession: boolean;
  sendMessage: boolean;
  abortTurn: boolean;
  streamMessages: boolean;
  toolEvents: boolean;
  fileDiffs: boolean;
  approvals: boolean;
  userInputChoices: boolean;
  attachExistingSessions: boolean;
  notes?: string;
}

export interface AgentSummary {
  id: string;
  kind: AgentKind;
  displayName: string;
  version?: string;
  connectionState: AgentConnectionState;
  workState: AgentWorkState;
  activeSessionCount: number;
  pendingApprovalCount: number;
  capabilities: AgentCapabilities;
  lastError?: string;
  updatedAtMs: number;
}

// 3.2 Sessions, messages, tool executions & diffs
export interface SessionSummary {
  id: string;
  agentId: string;
  title: string;
  projectPath?: string;
  projectName?: string;
  workState: AgentWorkState;
  readOnly: boolean;
  protectedSelf: boolean;
  pendingApprovalCount: number;
  lastMessagePreview?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type MessageRole = "user" | "assistant" | "system" | "tool";

export interface ChatMessage {
  id: string;
  sessionId: string;
  agentId: string;
  role: MessageRole;
  content: string;
  reasoning?: string;
  isStreaming: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export type ToolStatus = "running" | "succeeded" | "failed" | "denied";

export interface ToolExecutionRecord {
  id: string;
  sessionId: string;
  agentId: string;
  toolName: string;
  summary: string;
  command?: string;
  filePath?: string;
  outputPreview?: string;
  status: ToolStatus;
  startedAtMs: number;
  finishedAtMs?: number;
}

export interface FileDiffRecord {
  id: string;
  sessionId: string;
  agentId: string;
  filePath: string;
  changeType: "create" | "modify" | "delete" | "rename";
  unifiedDiff: string;
  addedLines: number;
  removedLines: number;
  updatedAtMs: number;
}

// 3.3 Approval model (triple-bound + idempotent)
export type ApprovalKind =
  | "command_execution"
  | "file_change"
  | "permission_escalation"
  | "user_choice"
  | "other";

export type RiskLevel = "low" | "medium" | "high" | "critical";

export type ApprovalStatus = "pending" | "approved" | "denied" | "expired" | "cancelled";

export interface ApprovalChoiceOption {
  id: string;
  label: string;
  description?: string;
}

export interface ApprovalRequestItem {
  id: string;
  requestId: string;
  agentId: string;
  sessionId: string;
  kind: ApprovalKind;
  title: string;
  description: string;
  command?: string;
  filePaths: string[];
  diffPreview?: string;
  riskLevel: RiskLevel;
  choices?: ApprovalChoiceOption[];
  status: ApprovalStatus;
  createdAtMs: number;
  resolvedAtMs?: number;
  resolvedByDeviceId?: string;
  resolutionNote?: string;
}

export interface ResolveApprovalPayload {
  agentId: string;
  sessionId: string;
  requestId: string;
  decision: "approve" | "deny";
  selectedChoiceId?: string;
  note?: string;
  idempotencyKey: string;
}

// 3.4 Music & word-level lyrics (AMLL compatible)
export type PlaybackState = "playing" | "paused" | "stopped";

export interface LyricWord {
  startMs: number;
  endMs: number;
  text: string;
}

export interface LyricLine {
  startMs: number;
  endMs?: number;
  text: string;
  translatedText?: string;
  romanizedText?: string;
  words?: LyricWord[];
  isBackground?: boolean;
}

export interface MusicLyrics {
  trackKey: string;
  source: "netease_yrc" | "netease_lrc" | "cache" | "none";
  hasWordTimings: boolean;
  hasTranslation: boolean;
  lines: LyricLine[];
  rawLrc?: string;
  rawYrc?: string;
  rawTranslatedLrc?: string;
}

export type MusicPlayMode = "order" | "list_loop" | "single_loop" | "shuffle";

export interface MusicState {
  connected: boolean;
  sourceApp?: string;
  trackKey?: string;
  songId?: number;
  title: string;
  artist: string;
  album: string;
  coverUrl?: string;
  playbackState: PlaybackState;
  durationMs: number;
  positionMs: number;
  playbackRate: number;
  serverTimestampMs: number;
  liked?: boolean;
  playMode?: MusicPlayMode;
  playlistCount?: number;
  lyrics?: MusicLyrics;
}

export type MusicControlAction =
  | "play"
  | "pause"
  | "toggle"
  | "next"
  | "previous"
  | "seek"
  | "toggle_like"
  | "set_play_mode"
  | "play_track";

export interface MusicControlPayload {
  action: MusicControlAction;
  positionMs?: number;
  liked?: boolean;
  playMode?: MusicPlayMode;
  songId?: number;
}

export interface MusicPlaylistTrack {
  songId: number;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  coverUrl?: string;
  sourceName?: string;
  displayOrder: number;
}

export interface MusicPlaylistResponse {
  sourceName?: string;
  currentSongId?: number;
  total: number;
  tracks: MusicPlaylistTrack[];
}

// 3.5 System hardware metrics, transports & device authorization
export interface SystemMetrics {
  hostname: string;
  osVersion: string;
  uptimeSeconds: number;
  cpuUsagePercent: number;
  cpuName: string;
  cpuTempCelsius?: number;
  memoryUsedMb: number;
  memoryTotalMb: number;
  gpuName?: string;
  gpuUsagePercent?: number;
  gpuTempCelsius?: number;
  netRxBytesPerSec: number;
  netTxBytesPerSec: number;
  serverRssMb: number;
  sampledAtMs: number;
}

export interface PairedDevice {
  deviceId: string;
  deviceName: string;
  platform: string;
  createdAtMs: number;
  lastSeenAtMs: number;
  revoked: boolean;
}

export type ConnectionTransport = "usb_adb" | "usb_rndis" | "bluetooth_pan" | "lan_wifi";

export interface TransportEndpoint {
  transport: ConnectionTransport;
  label: string;
  url: string;
  interfaceName?: string;
  available: boolean;
  recommended: boolean;
  secureContext: boolean;
  detail?: string;
}

export interface TransportStatus {
  adbAvailable: boolean;
  adbDevices: string[];
  adbReverseActive: boolean;
  usbTetherDetected: boolean;
  bluetoothPanDetected: boolean;
  bindAddress: string;
  port: number;
  endpoints: TransportEndpoint[];
}

export interface PairingSessionInfo {
  pairingCode: string;
  pairingToken: string;
  expiresAtMs: number;
  preferredTransport: ConnectionTransport;
  endpoints: TransportEndpoint[];
  lanUrls: string[];
  qrPayload: string;
}

// 3.6 State snapshot
export interface StateSnapshot {
  protocolVersion: typeof PROTOCOL_VERSION;
  seq: number;
  serverTimeMs: number;
  hostName: string;
  agents: AgentSummary[];
  sessions: SessionSummary[];
  pendingApprovals: ApprovalRequestItem[];
  music: MusicState;
  system: SystemMetrics;
}

// REST endpoint DTOs
export interface HealthResponse {
  status: string;
  protocolVersion: string;
  uptimeSeconds?: number;
  hostName?: string;
}

export interface PairingCompleteRequest {
  pairingCode?: string;
  pairingToken?: string;
  deviceName: string;
  platform: string;
}

export interface PairingCompleteResponse {
  deviceId: string;
  deviceToken: string;
  serverInfo?: {
    hostName?: string;
    protocolVersion?: string;
  };
}

export interface SessionDetailResponse {
  session: SessionSummary;
  messages: ChatMessage[];
  tools: ToolExecutionRecord[];
  diffs: FileDiffRecord[];
  approvals: ApprovalRequestItem[];
}

export interface CreateSessionRequest {
  agentId: string;
  projectPath?: string;
  title?: string;
}

export interface SendMessageRequest {
  agentId: string;
  content: string;
}

// 5.2 WebSocket frames & 13 domain events (+ ConnectionRestored)
export interface EventEnvelope {
  seq: number;
  eventId: string;
  timestampMs: number;
  event: DomainEvent;
}

export type DomainEvent =
  | {
      type: "AgentStarted";
      agentId: string;
      sessionId: string;
      title: string;
      projectPath?: string;
    }
  | {
      type: "AgentWorking";
      agentId: string;
      sessionId: string;
      detail?: string;
    }
  | {
      type: "AgentMessageDelta";
      agentId: string;
      sessionId: string;
      messageId: string;
      role: MessageRole;
      delta: string;
      reasoningDelta?: string;
      done: boolean;
    }
  | {
      type: "AgentToolExecuted";
      agentId: string;
      sessionId: string;
      tool: ToolExecutionRecord;
      diff?: FileDiffRecord;
    }
  | {
      type: "ApprovalRequested";
      approval: ApprovalRequestItem;
    }
  | {
      type: "ApprovalResolved";
      approvalId: string;
      requestId: string;
      agentId: string;
      sessionId: string;
      status: ApprovalStatus;
      resolvedByDeviceId?: string;
      resolvedAtMs: number;
    }
  | {
      type: "AgentCompleted";
      agentId: string;
      sessionId: string;
      summary: string;
      changedFiles: string[];
      durationMs?: number;
    }
  | {
      type: "AgentFailed";
      agentId: string;
      sessionId: string;
      errorCode: string;
      message: string;
    }
  | {
      type: "MusicChanged";
      music: MusicState;
    }
  | {
      type: "MusicProgressUpdated";
      trackKey: string;
      positionMs: number;
      durationMs: number;
      playbackRate: number;
      serverTimestampMs: number;
    }
  | {
      type: "MusicPaused";
      trackKey?: string;
      positionMs: number;
      serverTimestampMs: number;
    }
  | {
      type: "SystemMetricsUpdated";
      metrics: SystemMetrics;
    }
  | {
      type: "ConnectionLost";
      reason: string;
    }
  | {
      type: "ConnectionRestored";
      recoveredFromSeq?: number;
    };

export type WsClientFrame =
  | {
      type: "hello";
      protocolVersion: typeof PROTOCOL_VERSION;
      token: string;
      lastSeq: number | null;
    }
  | {
      type: "ping";
      clientTimeMs: number;
    };

export type WsServerFrame =
  | {
      type: "snapshot";
      snapshot: StateSnapshot;
    }
  | {
      type: "event";
      envelope: EventEnvelope;
    }
  | {
      type: "pong";
      clientTimeMs: number;
      serverTimeMs: number;
    }
  | {
      type: "error";
      code: ErrorCode;
      message: string;
    };
