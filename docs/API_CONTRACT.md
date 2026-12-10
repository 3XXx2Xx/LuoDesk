# LuoDesk 前后端统一通信协议（API_CONTRACT.md）

> 协议版本：`v1` (`PROTOCOL_VERSION = "1.0.0"`) | 状态：**FROZEN (MVP v1)**
>
> 单一事实来源：Rust `crates/luodesk-protocol` 为强类型权威定义，并通过脚本/单元测试导出同步到 `apps/tablet-web/src/protocol/types.ts`。

---

## 1. 传输与安全约定

- **默认监听与连接通道（有线 USB / 蓝牙优先）**：
  - **有线 USB (ADB Reverse)**：服务端绑定本地端口 `17890`，自动或一键执行 `adb reverse tcp:17890 tcp:17890`，平板访问 `http://127.0.0.1:17890`（天然 Secure Context，支持 PWA 安装与 Wake Lock 常亮，零外网/局域网暴露）。
  - **有线 USB (RNDIS/NCM 网络共享)** & **蓝牙 (Bluetooth PAN)**：后端自动枚举 Windows 网卡并分类识别 USB 虚拟网卡与蓝牙个人局域网接口，在桌面管理端按「有线 USB → 蓝牙 → 局域网」顺序展示连接地址与配对二维码。
  - **绑定策略**：默认支持 `0.0.0.0:17890`（覆盖 USB RNDIS + 蓝牙 PAN + 可选局域网），也可在桌面端一键切换为「严格仅 USB ADB 模式（`127.0.0.1:17890`）」。
- **内容格式**：UTF-8 JSON（`application/json`），所有字段采用 `camelCase`（Rust 侧统一 `#[serde(rename_all = "camelCase")]`）。
- **鉴权方式**：
  - 除配对/健康检查/静态资源外，所有 `/api/v1/*` 请求必须携带 `Authorization: Bearer <deviceToken>`。
  - 写操作（发送消息、审批、中止任务、媒体控制、撤销设备）推荐附带 `X-Request-Id: <uuid>` 与 `X-Timestamp-Ms: <unix_ms>` 防重放（服务端校验 5 分钟时间窗与短期 nonce 去重）。
  - WebSocket `/ws/v1?token=<deviceToken>&lastSeq=<u64>`（也支持首个认证帧 `{ "type": "auth", "token": "..." }`，避免日志泄露时优先用首帧认证或短期票据）。
- **时间戳规范**：所有时间为 UTC Unix 毫秒整数（`i64` / `number`），如 `1796889600000`。

---

## 2. 统一错误码模型

```ts
export interface ApiErrorResponse {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
    requestId?: string;
  };
}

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
```

---

## 3. 核心数据类型定义（Rust ↔ TypeScript 1:1 映射）

### 3.1 Agent 能力与状态

```ts
export type AgentKind = "codex" | "antigravity" | "claude_code" | "gemini_cli" | "opencode";

export type AgentConnectionState = "connected" | "connecting" | "degraded" | "disconnected" | "unavailable";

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
  id: string;                 // e.g. "codex", "antigravity"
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
```

### 3.2 会话、消息、工具调用与 Diff

```ts
export interface SessionSummary {
  id: string;
  agentId: string;
  title: string;
  projectPath?: string;
  projectName?: string;
  workState: AgentWorkState;
  readOnly: boolean;          // 若受防递归守卫保护或外部独占锁，标记为 true
  protectedSelf: boolean;     // true 表示当前开发会话受防递归保护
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
```

### 3.3 审批模型（强绑定 + 幂等）

所有审批必须三元组绑定 `(agentId, sessionId, requestId)`，且每条审批具备全局唯一 `id`（`approvalId`）。

```ts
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
  id: string;                 // 全局唯一审批 ID
  requestId: string;          // 上游协议请求 ID（用于回传）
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
```

### 3.4 音乐与逐字歌词模型（兼容 AMLL）

```ts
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
  words?: LyricWord[];        // 存在逐字时间轴时提供（YRC/TTML）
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

export interface MusicState {
  connected: boolean;
  sourceApp?: string;         // e.g. "cloudmusic.exe"
  trackKey?: string;          // 稳定曲目标识
  songId?: number;            // 网易云 song_id（匹配成功时）
  title: string;
  artist: string;
  album: string;
  coverUrl?: string;          // 后端代理或本地缓存地址 `/api/v1/music/cover/<trackKey>`
  playbackState: PlaybackState;
  durationMs: number;
  positionMs: number;
  playbackRate: number;       // 正常播放 1.0，暂停 0.0
  serverTimestampMs: number;  // 用于平板端高精度插值
  lyrics?: MusicLyrics;
}
```

### 3.5 系统硬件监控与设备授权

```ts
export interface SystemMetrics {
  hostname: string;
  osVersion: string;
  uptimeSeconds: number;
  cpuUsagePercent: number;
  cpuName: string;
  memoryUsedMb: number;
  memoryTotalMb: number;
  gpuName?: string;
  gpuUsagePercent?: number;
  gpuTempCelsius?: number;
  netRxBytesPerSec: number;
  netTxBytesPerSec: number;
  serverRssMb: number;        // LuoDesk 后端自身内存占用，用于长期运行监控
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
  label: string;              // 如 "有线 USB (ADB 直连)"、"蓝牙网络 (PAN)"
  url: string;                // 如 "http://127.0.0.1:17890" 或 "http://192.168.44.1:17890"
  interfaceName?: string;
  available: boolean;
  recommended: boolean;
  secureContext: boolean;     // 127.0.0.1 或 HTTPS 为 true，原生支持 PWA & Wake Lock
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
  pairingCode: string;        // 6 位一次性数字码
  pairingToken: string;       // 二维码内嵌一次性票据
  expiresAtMs: number;
  preferredTransport: ConnectionTransport;
  endpoints: TransportEndpoint[];
  lanUrls: string[];          // 兼容字段：所有可用 URL 列表（有线/蓝牙排最前）
  qrPayload: string;          // JSON/URL 载荷，供平板扫码或有线直连
}
```

### 3.6 状态快照（StateSnapshot）

用于首次连接和断线重连的全量/增量恢复：

```ts
export interface StateSnapshot {
  protocolVersion: "1.0.0";
  seq: number;                // 当前最新事件序列号
  serverTimeMs: number;
  hostName: string;
  agents: AgentSummary[];
  sessions: SessionSummary[];
  pendingApprovals: ApprovalRequestItem[];
  music: MusicState;
  system: SystemMetrics;
}
```

---

## 4. REST API 规范 (`/api/v1`)

| 方法 | 路径 | 鉴权 | 说明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | 公开 | 服务健康检查、协议版本、运行时长 |
| `GET` | `/api/v1/transports` | 公开/本机 | 查询有线 USB (ADB/RNDIS)、蓝牙 PAN 与局域网通道状态及推荐入口 |
| `POST` | `/api/v1/transports/usb/bind` | 本机/Bearer | 执行 `adb reverse tcp:<port> tcp:<port>` 并返回当前已绑定平板设备列表 |
| `POST` | `/api/v1/pairing/session` | 仅本机/管理员 | 生成一次性配对码与二维码载荷（60-300s 有效） |
| `POST` | `/api/v1/pairing/complete` | 公开（一次性码） | 平板提交 `{ pairingCode \| pairingToken, deviceName, platform }`，换取 `{ deviceId, deviceToken, serverInfo }` |
| `GET` | `/api/v1/devices` | Bearer / 本机 | 列出已授权设备 |
| `DELETE` | `/api/v1/devices/:deviceId` | Bearer / 本机 | 撤销设备授权并强制断开其 WS 连接 |
| `GET` | `/api/v1/snapshot` | Bearer | 获取完整 `StateSnapshot` |
| `GET` | `/api/v1/agents` | Bearer | 列出所有已注册 Agent 及其 `capabilities` |
| `GET` | `/api/v1/sessions` | Bearer | 列出全部会话（支持 `?agentId=` 筛选） |
| `POST` | `/api/v1/sessions` | Bearer | 创建新会话 `{ agentId, projectPath?, title? }` |
| `GET` | `/api/v1/sessions/:sessionId` | Bearer | 获取会话详情（`session`, `messages`, `tools`, `diffs`, `approvals`） |
| `POST` | `/api/v1/sessions/:sessionId/messages` | Bearer | 向指定会话发送用户消息 `{ agentId, content }` |
| `POST` | `/api/v1/sessions/:sessionId/abort` | Bearer | 中止当前进行中的 Agent 任务 `{ agentId }` |
| `GET` | `/api/v1/approvals` | Bearer | 获取待处理与历史审批列表（支持 `?status=pending`） |
| `POST` | `/api/v1/approvals/:approvalId/resolve` | Bearer | 提交幂等审批结果 `ResolveApprovalPayload` |
| `GET` | `/api/v1/music/state` | Bearer | 获取当前播放状态与歌词 |
| `GET` | `/api/v1/music/cover/:trackKey` | 公开/Bearer | 获取当前曲目封面二进制图片（缓存） |
| `POST` | `/api/v1/music/control` | Bearer | 媒体控制 `{ action: "play" \| "pause" \| "toggle" \| "next" \| "previous" \| "seek", positionMs? }` |
| `GET` | `/api/v1/system/metrics` | Bearer | 获取最新硬件监控指标 |
| `GET` | `/api/v1/audit/approvals` | Bearer / 本机 | 查询审批审计日志 |

### 4.1 精确 REST 请求与响应 DTO（FROZEN）

- **列表端点**（`GET /api/v1/devices`、`GET /api/v1/agents`、`GET /api/v1/sessions`、`GET /api/v1/approvals`、`GET /api/v1/audit/approvals`）：直接返回顶层 JSON 数组 `[...]`，**不**外包 `{ items: [...] }`。
- **无返回值动作端点**（`DELETE /api/v1/devices/:deviceId`、`POST /api/v1/sessions/:sessionId/messages`、`POST /api/v1/sessions/:sessionId/abort`、`POST /api/v1/music/control`）：成功一律返回 **`204 No Content`**（空响应体）。
- **精确 DTO 定义**：

```ts
export interface HealthResponse {
  status: string;           // "ok"
  protocolVersion: string;  // "1.0.0"
  uptimeSeconds: number;
  hostName: string;
}

export interface PairingCompleteRequest {
  pairingCode?: string;
  pairingToken?: string;
  deviceName: string;
  platform: string;
}

export interface PairingServerInfo {
  hostName: string;
  protocolVersion: string;
}

export interface PairingCompleteResponse {
  deviceId: string;
  deviceToken: string;
  serverInfo: PairingServerInfo;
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

export interface AbortSessionRequest {
  agentId: string;
}

export interface SessionDetailResponse {
  session: SessionSummary;
  messages: ChatMessage[];
  tools: ToolExecutionRecord[];
  diffs: FileDiffRecord[];
  approvals: ApprovalRequestItem[];
}

export interface MusicControlPayload {
  action: "play" | "pause" | "toggle" | "next" | "previous" | "seek";
  positionMs?: number;
}

export interface ApprovalAuditEntry {
  id: number;
  approvalId: string;
  requestId: string;
  agentId: string;
  sessionId: string;
  kind: ApprovalKind;
  riskLevel: RiskLevel;
  decision: "approve" | "deny";
  resolvedByDeviceId?: string;
  note?: string;
  idempotencyKey: string;
  createdAtMs: number;
}
```
- `POST /api/v1/transports/usb/bind` 成功返回最新 `TransportStatus`（`200 OK`）。
- `POST /api/v1/sessions` 成功返回新建 `SessionSummary`（`201 Created` 或 `200 OK`）。
- `POST /api/v1/approvals/:approvalId/resolve` 成功返回更新后的 `ApprovalRequestItem`（`200 OK`）。

---

## 5. WebSocket 事件协议 (`/ws/v1`)

### 5.1 连接与断线恢复流程

1. 平板建立 WS 连接 `ws://<host>:17890/ws/v1`（若已配对，首帧发送 `{ "type": "hello", "protocolVersion": "1.0.0", "token": "<deviceToken>", "lastSeq": <number | null> }`）。
2. 服务端校验 `token`：
   - 失败 → 返回 `{ "type": "error", "code": "UNAUTHORIZED", "message": "..." }` 并以 Close Code `4001` 关闭。
   - 成功 →
     - 若 `lastSeq` 为空，或服务端事件环形缓冲区已覆盖 `lastSeq` 之后的事件 → 发送 `{ "type": "snapshot", "snapshot": StateSnapshot }`。
     - 若 `lastSeq` 命中增量缓冲 → 依次补发 `(lastSeq, currentSeq]` 的 `{ "type": "event", "envelope": EventEnvelope }`。
3. 心跳：客户端每 15s 发送 `{ "type": "ping", "clientTimeMs": ... }`，服务端立即回复 `{ "type": "pong", "clientTimeMs": ..., "serverTimeMs": ... }`（客户端借此计算时钟偏移以校准歌词时间戳）。
4. 断线重连：客户端采用指数退避（1s → 2s → 4s → 最大 15s）并保留 `lastSeq`，断线时本地触发 `ConnectionLost` 提示，恢复后合并快照/增量并触发 `ConnectionRestored`。

### 5.2 事件信封与 13 类核心事件

```ts
export interface EventEnvelope {
  seq: number;
  eventId: string;
  timestampMs: number;
  event: DomainEvent;
}

export type DomainEvent =
  | { type: "AgentStarted"; agentId: string; sessionId: string; title: string; projectPath?: string }
  | { type: "AgentWorking"; agentId: string; sessionId: string; detail?: string }
  | { type: "AgentMessageDelta"; agentId: string; sessionId: string; messageId: string; role: MessageRole; delta: string; reasoningDelta?: string; done: boolean }
  | { type: "AgentToolExecuted"; agentId: string; sessionId: string; tool: ToolExecutionRecord; diff?: FileDiffRecord }
  | { type: "ApprovalRequested"; approval: ApprovalRequestItem }
  | { type: "ApprovalResolved"; approvalId: string; requestId: string; agentId: string; sessionId: string; status: ApprovalStatus; resolvedByDeviceId?: string; resolvedAtMs: number }
  | { type: "AgentCompleted"; agentId: string; sessionId: string; summary: string; changedFiles: string[]; durationMs?: number }
  | { type: "AgentFailed"; agentId: string; sessionId: string; errorCode: string; message: string }
  | { type: "MusicChanged"; music: MusicState }
  | { type: "MusicProgressUpdated"; trackKey: string; positionMs: number; durationMs: number; playbackRate: number; serverTimestampMs: number }
  | { type: "MusicPaused"; trackKey?: string; positionMs: number; serverTimestampMs: number }
  | { type: "SystemMetricsUpdated"; metrics: SystemMetrics }
  | { type: "ConnectionLost"; reason: string }
  | { type: "ConnectionRestored"; recoveredFromSeq?: number };
```

### 5.3 审批幂等与冲突规则

- 服务端对 `POST /api/v1/approvals/:approvalId/resolve` 执行原子事务检查：
  1. 验证 `approval.agentId === payload.agentId && approval.sessionId === payload.sessionId && approval.requestId === payload.requestId`，不匹配返回 `409 APPROVAL_SESSION_MISMATCH`。
  2. 若 `approval.status !== "pending"`：
     - 若 `idempotencyKey` 与上次相同 → 返回 `200 OK`（幂等重放安全）；
     - 若为不同操作重复提交 → 返回 `409 APPROVAL_ALREADY_RESOLVED`。
  3. 调用对应 `AgentAdapter::resolve_approval(...)` 回传上游，并写入 `approval_audit_log` 表，广播 `ApprovalResolved` 事件关闭所有已连接平板上的审批浮层。
  4. **绝对禁止**任何自动批准危险操作（`riskLevel === "high" | "critical"` 或任何未获用户明确点击的命令/文件写操作）。
