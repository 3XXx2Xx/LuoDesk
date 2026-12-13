//! Frozen LuoDesk wire protocol v1.0.0.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const PROTOCOL_VERSION: &str = "1.0.0";

macro_rules! wire_enum {
    ($name:ident, $rename:literal, $($v:ident),+ $(,)?) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
        #[serde(rename_all = $rename)]
        pub enum $name { $($v),+ }
    };
}
wire_enum!(
    ErrorCode,
    "SCREAMING_SNAKE_CASE",
    Unauthorized,
    Forbidden,
    PairingExpired,
    PairingInvalid,
    ReplayDetected,
    NotFound,
    AgentUnavailable,
    CapabilityUnsupported,
    ApprovalAlreadyResolved,
    ApprovalSessionMismatch,
    ApprovalNotFound,
    ProtectedSession,
    InvalidArgument,
    InternalError
);
wire_enum!(
    AgentKind,
    "snake_case",
    Codex,
    Antigravity,
    ClaudeCode,
    GeminiCli,
    Opencode
);
wire_enum!(
    AgentConnectionState,
    "snake_case",
    Connected,
    Connecting,
    Degraded,
    Disconnected,
    Unavailable
);
wire_enum!(
    AgentWorkState,
    "snake_case",
    Idle,
    Working,
    WaitingApproval,
    Completed,
    Failed
);
wire_enum!(MessageRole, "snake_case", User, Assistant, System, Tool);
wire_enum!(ToolStatus, "snake_case", Running, Succeeded, Failed, Denied);
wire_enum!(ChangeType, "snake_case", Create, Modify, Delete, Rename);
wire_enum!(
    ApprovalKind,
    "snake_case",
    CommandExecution,
    FileChange,
    PermissionEscalation,
    UserChoice,
    Other
);
wire_enum!(RiskLevel, "snake_case", Low, Medium, High, Critical);
wire_enum!(
    ApprovalStatus,
    "snake_case",
    Pending,
    Approved,
    Denied,
    Expired,
    Cancelled
);
wire_enum!(ApprovalDecision, "snake_case", Approve, Deny);
wire_enum!(PlaybackState, "snake_case", Playing, Paused, Stopped);
wire_enum!(
    LyricsSource,
    "snake_case",
    NeteaseYrc,
    NeteaseLrc,
    Cache,
    None
);
wire_enum!(
    ConnectionTransport,
    "snake_case",
    UsbAdb,
    UsbRndis,
    BluetoothPan,
    LanWifi
);
wire_enum!(
    MusicPlayMode,
    "snake_case",
    Order,
    ListLoop,
    SingleLoop,
    Shuffle
);
wire_enum!(
    MusicAction,
    "snake_case",
    Play,
    Pause,
    Toggle,
    Next,
    Previous,
    Seek,
    ToggleLike,
    SetPlayMode,
    PlayTrack
);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiErrorResponse {
    pub error: ApiError,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    pub code: ErrorCode,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<BTreeMap<String, serde_json::Value>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request_id: Option<String>,
}
impl ApiError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            details: None,
            request_id: None,
        }
    }
}
impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{:?}: {}", self.code, self.message)
    }
}
impl std::error::Error for ApiError {}
pub type ApiResult<T> = Result<T, ApiError>;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentCapabilities {
    pub list_sessions: bool,
    pub create_session: bool,
    pub send_message: bool,
    pub abort_turn: bool,
    pub stream_messages: bool,
    pub tool_events: bool,
    pub file_diffs: bool,
    pub approvals: bool,
    pub user_input_choices: bool,
    pub attach_existing_sessions: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentSummary {
    pub id: String,
    pub kind: AgentKind,
    pub display_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    pub connection_state: AgentConnectionState,
    pub work_state: AgentWorkState,
    pub active_session_count: u32,
    pub pending_approval_count: u32,
    pub capabilities: AgentCapabilities,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_error: Option<String>,
    pub updated_at_ms: i64,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub id: String,
    pub agent_id: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project_name: Option<String>,
    pub work_state: AgentWorkState,
    pub read_only: bool,
    pub protected_self: bool,
    pub pending_approval_count: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_message_preview: Option<String>,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    pub session_id: String,
    pub agent_id: String,
    pub role: MessageRole,
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reasoning: Option<String>,
    pub is_streaming: bool,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolExecutionRecord {
    pub id: String,
    pub session_id: String,
    pub agent_id: String,
    pub tool_name: String,
    pub summary: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output_preview: Option<String>,
    pub status: ToolStatus,
    pub started_at_ms: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub finished_at_ms: Option<i64>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDiffRecord {
    pub id: String,
    pub session_id: String,
    pub agent_id: String,
    pub file_path: String,
    pub change_type: ChangeType,
    pub unified_diff: String,
    pub added_lines: u32,
    pub removed_lines: u32,
    pub updated_at_ms: i64,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalChoiceOption {
    pub id: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalRequestItem {
    pub id: String,
    pub request_id: String,
    pub agent_id: String,
    pub session_id: String,
    pub kind: ApprovalKind,
    pub title: String,
    pub description: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    pub file_paths: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub diff_preview: Option<String>,
    pub risk_level: RiskLevel,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub choices: Option<Vec<ApprovalChoiceOption>>,
    pub status: ApprovalStatus,
    pub created_at_ms: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resolved_at_ms: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resolved_by_device_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resolution_note: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolveApprovalPayload {
    pub agent_id: String,
    pub session_id: String,
    pub request_id: String,
    pub decision: ApprovalDecision,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub selected_choice_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    pub idempotency_key: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricWord {
    pub start_ms: i64,
    pub end_ms: i64,
    pub text: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub start_ms: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub end_ms: Option<i64>,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translated_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub romanized_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub words: Option<Vec<LyricWord>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_background: Option<bool>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicLyrics {
    pub track_key: String,
    pub source: LyricsSource,
    pub has_word_timings: bool,
    pub has_translation: bool,
    pub lines: Vec<LyricLine>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub raw_lrc: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub raw_yrc: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub raw_translated_lrc: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicState {
    pub connected: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_app: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub track_key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub song_id: Option<u64>,
    pub title: String,
    pub artist: String,
    pub album: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover_url: Option<String>,
    pub playback_state: PlaybackState,
    pub duration_ms: i64,
    pub position_ms: i64,
    pub playback_rate: f64,
    pub server_timestamp_ms: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lyrics: Option<MusicLyrics>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub liked: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub play_mode: Option<MusicPlayMode>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub playlist_count: Option<u32>,
}
impl Default for MusicState {
    fn default() -> Self {
        Self {
            connected: false,
            source_app: None,
            track_key: None,
            song_id: None,
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            cover_url: None,
            playback_state: PlaybackState::Stopped,
            duration_ms: 0,
            position_ms: 0,
            playback_rate: 0.0,
            server_timestamp_ms: 0,
            lyrics: None,
            liked: None,
            play_mode: None,
            playlist_count: None,
        }
    }
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemMetrics {
    pub hostname: String,
    pub os_version: String,
    pub uptime_seconds: u64,
    pub cpu_usage_percent: f32,
    pub cpu_name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cpu_temp_celsius: Option<f32>,
    pub memory_used_mb: f64,
    pub memory_total_mb: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gpu_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gpu_usage_percent: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gpu_temp_celsius: Option<f32>,
    pub net_rx_bytes_per_sec: f64,
    pub net_tx_bytes_per_sec: f64,
    pub server_rss_mb: f64,
    pub sampled_at_ms: i64,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedDevice {
    pub device_id: String,
    pub device_name: String,
    pub platform: String,
    pub created_at_ms: i64,
    pub last_seen_at_ms: i64,
    pub revoked: bool,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransportEndpoint {
    pub transport: ConnectionTransport,
    pub label: String,
    pub url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub interface_name: Option<String>,
    pub available: bool,
    pub recommended: bool,
    pub secure_context: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransportStatus {
    pub adb_available: bool,
    pub adb_devices: Vec<String>,
    pub adb_reverse_active: bool,
    pub usb_tether_detected: bool,
    pub bluetooth_pan_detected: bool,
    pub bind_address: String,
    pub port: u16,
    pub endpoints: Vec<TransportEndpoint>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingSessionInfo {
    pub pairing_code: String,
    pub pairing_token: String,
    pub expires_at_ms: i64,
    pub preferred_transport: ConnectionTransport,
    pub endpoints: Vec<TransportEndpoint>,
    pub lan_urls: Vec<String>,
    pub qr_payload: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StateSnapshot {
    pub protocol_version: String,
    pub seq: u64,
    pub server_time_ms: i64,
    pub host_name: String,
    pub agents: Vec<AgentSummary>,
    pub sessions: Vec<SessionSummary>,
    pub pending_approvals: Vec<ApprovalRequestItem>,
    pub music: MusicState,
    pub system: SystemMetrics,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventEnvelope {
    pub seq: u64,
    pub event_id: String,
    pub timestamp_ms: i64,
    pub event: DomainEvent,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum DomainEvent {
    AgentStarted {
        agent_id: String,
        session_id: String,
        title: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        project_path: Option<String>,
    },
    AgentWorking {
        agent_id: String,
        session_id: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        detail: Option<String>,
    },
    AgentMessageDelta {
        agent_id: String,
        session_id: String,
        message_id: String,
        role: MessageRole,
        delta: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        reasoning_delta: Option<String>,
        done: bool,
    },
    AgentToolExecuted {
        agent_id: String,
        session_id: String,
        tool: ToolExecutionRecord,
        #[serde(skip_serializing_if = "Option::is_none")]
        diff: Option<FileDiffRecord>,
    },
    ApprovalRequested {
        approval: ApprovalRequestItem,
    },
    ApprovalResolved {
        approval_id: String,
        request_id: String,
        agent_id: String,
        session_id: String,
        status: ApprovalStatus,
        #[serde(skip_serializing_if = "Option::is_none")]
        resolved_by_device_id: Option<String>,
        resolved_at_ms: i64,
    },
    AgentCompleted {
        agent_id: String,
        session_id: String,
        summary: String,
        changed_files: Vec<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        duration_ms: Option<u64>,
    },
    AgentFailed {
        agent_id: String,
        session_id: String,
        error_code: String,
        message: String,
    },
    MusicChanged {
        music: MusicState,
    },
    MusicProgressUpdated {
        track_key: String,
        position_ms: i64,
        duration_ms: i64,
        playback_rate: f64,
        server_timestamp_ms: i64,
    },
    MusicPaused {
        #[serde(skip_serializing_if = "Option::is_none")]
        track_key: Option<String>,
        position_ms: i64,
        server_timestamp_ms: i64,
    },
    SystemMetricsUpdated {
        metrics: SystemMetrics,
    },
    ConnectionLost {
        reason: String,
    },
    ConnectionRestored {
        #[serde(skip_serializing_if = "Option::is_none")]
        recovered_from_seq: Option<u64>,
    },
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum WsClientMessage {
    Hello {
        protocol_version: String,
        token: String,
        last_seq: Option<u64>,
    },
    Ping {
        client_time_ms: i64,
    },
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
#[allow(clippy::large_enum_variant)]
pub enum WsServerMessage {
    Snapshot {
        snapshot: StateSnapshot,
    },
    Event {
        envelope: EventEnvelope,
    },
    Pong {
        client_time_ms: i64,
        server_time_ms: i64,
    },
    Error {
        code: ErrorCode,
        message: String,
    },
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDetail {
    pub session: SessionSummary,
    pub messages: Vec<ChatMessage>,
    pub tools: Vec<ToolExecutionRecord>,
    pub diffs: Vec<FileDiffRecord>,
    pub approvals: Vec<ApprovalRequestItem>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSessionPayload {
    pub agent_id: String,
    pub project_path: Option<String>,
    pub title: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendMessagePayload {
    pub agent_id: String,
    pub content: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicControlPayload {
    pub action: MusicAction,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub position_ms: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub liked: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub play_mode: Option<MusicPlayMode>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub song_id: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicPlaylistTrack {
    pub song_id: u64,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cover_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_name: Option<String>,
    pub display_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicPlaylistResponse {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current_song_id: Option<u64>,
    pub total: usize,
    pub tracks: Vec<MusicPlaylistTrack>,
}

pub type WsClientFrame = WsClientMessage;
pub type WsServerFrame = WsServerMessage;
pub type SessionDetailResponse = SessionDetail;
pub type CreateSessionRequest = CreateSessionPayload;
pub type SendMessageRequest = SendMessagePayload;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthResponse {
    pub status: String,
    pub protocol_version: String,
    pub uptime_seconds: u64,
    pub host_name: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingCompleteRequest {
    pub pairing_code: Option<String>,
    pub pairing_token: Option<String>,
    pub device_name: String,
    pub platform: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingServerInfo {
    pub host_name: String,
    pub protocol_version: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingCompleteResponse {
    pub device_id: String,
    pub device_token: String,
    pub server_info: PairingServerInfo,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AbortSessionRequest {
    pub agent_id: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalAuditEntry {
    pub id: String,
    pub approval_id: String,
    pub request_id: String,
    pub agent_id: String,
    pub session_id: String,
    pub kind: ApprovalKind,
    pub risk_level: RiskLevel,
    pub decision: ApprovalDecision,
    pub resolved_by_device_id: String,
    pub note: Option<String>,
    pub idempotency_key: String,
    pub created_at_ms: i64,
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn frozen_json_roundtrip() {
        let input = serde_json::json!({"type":"AgentMessageDelta","agentId":"codex","sessionId":"s","messageId":"m","role":"assistant","delta":"你","reasoningDelta":"why","done":false});
        let event: DomainEvent = serde_json::from_value(input.clone()).unwrap();
        assert_eq!(serde_json::to_value(event).unwrap(), input);
        assert_eq!(
            serde_json::to_value(ConnectionTransport::UsbAdb).unwrap(),
            "usb_adb"
        );
        assert_eq!(
            serde_json::to_value(ErrorCode::ApprovalSessionMismatch).unwrap(),
            "APPROVAL_SESSION_MISMATCH"
        );
        let hello = serde_json::json!({"type":"hello","protocolVersion":"1.0.0","token":"t","lastSeq":null});
        assert_eq!(
            serde_json::to_value(serde_json::from_value::<WsClientMessage>(hello.clone()).unwrap())
                .unwrap(),
            hello
        );
    }
}
