package io.luodesk.tablet.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

const val PROTOCOL_VERSION = "1.0.0"

val LuoDeskJson = Json {
    ignoreUnknownKeys = true
    isLenient = true
    encodeDefaults = true
    explicitNulls = false
}

@Serializable
data class ApiErrorResponse(
    val error: ApiErrorBody,
)

@Serializable
data class ApiErrorBody(
    val code: String = "INTERNAL_ERROR",
    val message: String = "",
    val requestId: String? = null,
)

@Serializable
data class AgentCapabilities(
    val listSessions: Boolean = false,
    val createSession: Boolean = false,
    val sendMessage: Boolean = false,
    val abortTurn: Boolean = false,
    val streamMessages: Boolean = false,
    val toolEvents: Boolean = false,
    val fileDiffs: Boolean = false,
    val approvals: Boolean = false,
    val userInputChoices: Boolean = false,
    val attachExistingSessions: Boolean = false,
    val notes: String? = null,
)

@Serializable
data class AgentSummary(
    val id: String,
    val kind: String = "codex",
    val displayName: String,
    val version: String? = null,
    val connectionState: String = "disconnected",
    val workState: String = "idle",
    val activeSessionCount: Int = 0,
    val pendingApprovalCount: Int = 0,
    val capabilities: AgentCapabilities = AgentCapabilities(),
    val lastError: String? = null,
    val updatedAtMs: Long = 0L,
)

@Serializable
data class SessionSummary(
    val id: String,
    val agentId: String,
    val title: String,
    val projectPath: String? = null,
    val projectName: String? = null,
    val workState: String = "idle",
    val readOnly: Boolean = false,
    val protectedSelf: Boolean = false,
    val pendingApprovalCount: Int = 0,
    val lastMessagePreview: String? = null,
    val createdAtMs: Long = 0L,
    val updatedAtMs: Long = 0L,
)

@Serializable
data class ChatMessage(
    val id: String,
    val sessionId: String,
    val agentId: String,
    val role: String,
    val content: String,
    val reasoning: String? = null,
    val isStreaming: Boolean = false,
    val createdAtMs: Long = 0L,
    val updatedAtMs: Long = 0L,
)

@Serializable
data class ToolExecutionRecord(
    val id: String,
    val sessionId: String,
    val agentId: String,
    val toolName: String,
    val summary: String,
    val command: String? = null,
    val filePath: String? = null,
    val outputPreview: String? = null,
    val status: String = "running",
    val startedAtMs: Long = 0L,
    val finishedAtMs: Long? = null,
)

@Serializable
data class FileDiffRecord(
    val id: String,
    val sessionId: String,
    val agentId: String,
    val filePath: String,
    val changeType: String = "modify",
    val unifiedDiff: String = "",
    val addedLines: Int = 0,
    val removedLines: Int = 0,
    val updatedAtMs: Long = 0L,
)

@Serializable
data class ApprovalChoiceOption(
    val id: String,
    val label: String,
    val description: String? = null,
)

@Serializable
data class ApprovalRequestItem(
    val id: String,
    val requestId: String,
    val agentId: String,
    val sessionId: String,
    val kind: String = "other",
    val title: String = "",
    val description: String = "",
    val command: String? = null,
    val filePaths: List<String> = emptyList(),
    val diffPreview: String? = null,
    val riskLevel: String = "medium",
    val choices: List<ApprovalChoiceOption>? = null,
    val status: String = "pending",
    val createdAtMs: Long = 0L,
    val resolvedAtMs: Long? = null,
    val resolvedByDeviceId: String? = null,
    val resolutionNote: String? = null,
)

@Serializable
data class ResolveApprovalPayload(
    val agentId: String,
    val sessionId: String,
    val requestId: String,
    val decision: String,
    val selectedChoiceId: String? = null,
    val note: String? = null,
    val idempotencyKey: String,
)

@Serializable
data class LyricWord(
    val startMs: Long,
    val endMs: Long,
    val text: String,
)

@Serializable
data class LyricLine(
    val startMs: Long,
    val endMs: Long? = null,
    val text: String,
    val translatedText: String? = null,
    val romanizedText: String? = null,
    val words: List<LyricWord>? = null,
    val isBackground: Boolean? = null,
)

@Serializable
data class MusicLyrics(
    val trackKey: String = "",
    val source: String = "none",
    val hasWordTimings: Boolean = false,
    val hasTranslation: Boolean = false,
    val lines: List<LyricLine> = emptyList(),
    val rawLrc: String? = null,
    val rawYrc: String? = null,
    val rawTranslatedLrc: String? = null,
)

@Serializable
enum class MusicPlayMode {
    @SerialName("order")
    ORDER,

    @SerialName("list_loop")
    LIST_LOOP,

    @SerialName("single_loop")
    SINGLE_LOOP,

    @SerialName("shuffle")
    SHUFFLE;

    fun next(): MusicPlayMode = when (this) {
        LIST_LOOP -> SINGLE_LOOP
        SINGLE_LOOP -> SHUFFLE
        SHUFFLE -> ORDER
        ORDER -> LIST_LOOP
    }

    fun label(): String = when (this) {
        LIST_LOOP -> "列表循环"
        SINGLE_LOOP -> "单曲循环"
        SHUFFLE -> "随机播放"
        ORDER -> "顺序播放"
    }
}

@Serializable
data class MusicState(
    val connected: Boolean = false,
    val sourceApp: String? = null,
    val trackKey: String? = null,
    val songId: Long? = null,
    val title: String = "",
    val artist: String = "",
    val album: String = "",
    val coverUrl: String? = null,
    val playbackState: String = "stopped",
    val durationMs: Long = 0L,
    val positionMs: Long = 0L,
    val playbackRate: Double = 0.0,
    val serverTimestampMs: Long = 0L,
    val liked: Boolean? = null,
    val playMode: MusicPlayMode? = null,
    val playlistCount: Int? = null,
    val lyrics: MusicLyrics? = null,
) {
    val isNetease: Boolean
        get() = connected && sourceApp != null &&
            (sourceApp.contains("cloudmusic", ignoreCase = true) ||
                sourceApp.contains("netease", ignoreCase = true) ||
                sourceApp.contains("网易云"))

    val isPlaying: Boolean
        get() = playbackState == "playing"
}

@Serializable
data class MusicControlPayload(
    val action: String,
    val positionMs: Long? = null,
    val liked: Boolean? = null,
    val playMode: MusicPlayMode? = null,
    val songId: Long? = null,
)

@Serializable
data class MusicPlaylistTrack(
    val songId: Long,
    val title: String = "",
    val artist: String = "",
    val album: String = "",
    val durationMs: Long = 0L,
    val coverUrl: String? = null,
    val sourceName: String? = null,
    val displayOrder: Long = 0L,
)

@Serializable
data class MusicPlaylistResponse(
    val sourceName: String? = null,
    val currentSongId: Long? = null,
    val total: Int = 0,
    val tracks: List<MusicPlaylistTrack> = emptyList(),
)

@Serializable
data class SystemMetrics(
    val hostname: String = "",
    val osVersion: String = "",
    val uptimeSeconds: Long = 0L,
    val cpuUsagePercent: Double = 0.0,
    val cpuName: String = "",
    val cpuTempCelsius: Double? = null,
    val memoryUsedMb: Double = 0.0,
    val memoryTotalMb: Double = 0.0,
    val gpuName: String? = null,
    val gpuUsagePercent: Double? = null,
    val gpuTempCelsius: Double? = null,
    val netRxBytesPerSec: Double = 0.0,
    val netTxBytesPerSec: Double = 0.0,
    val serverRssMb: Double = 0.0,
    val sampledAtMs: Long = 0L,
)

@Serializable
data class TransportEndpoint(
    val transport: String = "usb_adb",
    val label: String = "",
    val url: String = "",
    val interfaceName: String? = null,
    val available: Boolean = false,
    val recommended: Boolean = false,
    val secureContext: Boolean = false,
    val detail: String? = null,
)

@Serializable
data class TransportStatus(
    val adbAvailable: Boolean = false,
    val adbDevices: List<String> = emptyList(),
    val adbReverseActive: Boolean = false,
    val usbTetherDetected: Boolean = false,
    val bluetoothPanDetected: Boolean = false,
    val bindAddress: String = "0.0.0.0",
    val port: Int = 17890,
    val endpoints: List<TransportEndpoint> = emptyList(),
)

@Serializable
data class StateSnapshot(
    val protocolVersion: String = PROTOCOL_VERSION,
    val seq: Long = 0L,
    val serverTimeMs: Long = 0L,
    val hostName: String = "",
    val agents: List<AgentSummary> = emptyList(),
    val sessions: List<SessionSummary> = emptyList(),
    val pendingApprovals: List<ApprovalRequestItem> = emptyList(),
    val music: MusicState = MusicState(),
    val system: SystemMetrics = SystemMetrics(),
)

@Serializable
data class HealthResponse(
    val status: String = "",
    val protocolVersion: String = PROTOCOL_VERSION,
    val uptimeSeconds: Long = 0L,
    val hostName: String = "",
)

@Serializable
data class PairingCompleteRequest(
    val pairingCode: String? = null,
    val pairingToken: String? = null,
    val deviceName: String,
    val platform: String,
)

@Serializable
data class PairingServerInfo(
    val hostName: String = "",
    val protocolVersion: String = PROTOCOL_VERSION,
)

@Serializable
data class PairingCompleteResponse(
    val deviceId: String,
    val deviceToken: String,
    val serverInfo: PairingServerInfo? = null,
)

@Serializable
data class SessionDetailResponse(
    val session: SessionSummary,
    val messages: List<ChatMessage> = emptyList(),
    val tools: List<ToolExecutionRecord> = emptyList(),
    val diffs: List<FileDiffRecord> = emptyList(),
    val approvals: List<ApprovalRequestItem> = emptyList(),
)

@Serializable
data class CreateSessionRequest(
    val agentId: String,
    val projectPath: String? = null,
    val title: String? = null,
)

@Serializable
data class SendMessageRequest(
    val agentId: String,
    val content: String,
)

@Serializable
data class AbortSessionRequest(
    val agentId: String,
)

@Serializable
data class EventEnvelope(
    val seq: Long = 0L,
    val eventId: String = "",
    val timestampMs: Long = 0L,
    val event: JsonObject,
)

@Serializable
data class WsHelloFrame(
    val type: String = "hello",
    val protocolVersion: String = PROTOCOL_VERSION,
    val token: String,
    val lastSeq: Long? = null,
)

@Serializable
data class WsPingFrame(
    val type: String = "ping",
    val clientTimeMs: Long,
)
