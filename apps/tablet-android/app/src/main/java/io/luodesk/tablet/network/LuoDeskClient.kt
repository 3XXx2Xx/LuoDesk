package io.luodesk.tablet.network

import android.util.Log
import io.luodesk.tablet.protocol.AbortSessionRequest
import io.luodesk.tablet.protocol.ApiErrorResponse
import io.luodesk.tablet.protocol.ApprovalRequestItem
import io.luodesk.tablet.protocol.CreateSessionRequest
import io.luodesk.tablet.protocol.EventEnvelope
import io.luodesk.tablet.protocol.HealthResponse
import io.luodesk.tablet.protocol.LuoDeskJson
import io.luodesk.tablet.protocol.MusicControlPayload
import io.luodesk.tablet.protocol.MusicPlaylistResponse
import io.luodesk.tablet.protocol.MusicState
import io.luodesk.tablet.protocol.PairingCompleteRequest
import io.luodesk.tablet.protocol.PairingCompleteResponse
import io.luodesk.tablet.protocol.ResolveApprovalPayload
import io.luodesk.tablet.protocol.SendMessageRequest
import io.luodesk.tablet.protocol.SessionDetailResponse
import io.luodesk.tablet.protocol.SessionSummary
import io.luodesk.tablet.protocol.StateSnapshot
import io.luodesk.tablet.protocol.TransportStatus
import io.luodesk.tablet.protocol.WsHelloFrame
import io.luodesk.tablet.protocol.WsPingFrame
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.net.URLEncoder
import java.util.UUID
import java.util.concurrent.TimeUnit

class LuoDeskApiException(
    val status: Int,
    val code: String,
    override val message: String,
) : Exception(message)

enum class WsStatus {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    RECONNECTING,
}

class LuoDeskApiClient(
    private val http: OkHttpClient = defaultHttpClient(),
) {
    @Volatile
    var baseUrl: String = "http://127.0.0.1:17890"
        private set

    @Volatile
    var token: String? = null
        private set

    fun configure(url: String, deviceToken: String?) {
        baseUrl = normalizeBaseUrl(url)
        token = deviceToken?.takeIf { it.isNotBlank() }
    }

    fun resolveAssetUrl(pathOrUrl: String?): String? {
        if (pathOrUrl.isNullOrBlank()) return null
        if (pathOrUrl.startsWith("http://", ignoreCase = true) ||
            pathOrUrl.startsWith("https://", ignoreCase = true) ||
            pathOrUrl.startsWith("content://", ignoreCase = true) ||
            pathOrUrl.startsWith("file://", ignoreCase = true)
        ) {
            return pathOrUrl
        }
        val path = if (pathOrUrl.startsWith("/")) pathOrUrl else "/$pathOrUrl"
        return "$baseUrl$path"
    }

    private suspend inline fun <reified T> requestJson(
        method: String,
        path: String,
        bodyJson: String? = null,
        requireAuth: Boolean = true,
    ): T = withContext(Dispatchers.IO) {
        val builder = Request.Builder()
            .url("$baseUrl$path")
            .header("Accept", "application/json")

        val authToken = token
        if (requireAuth && !authToken.isNullOrBlank()) {
            builder.header("Authorization", "Bearer $authToken")
        }
        if (method != "GET") {
            builder.header("X-Request-Id", UUID.randomUUID().toString())
            builder.header("X-Timestamp-Ms", System.currentTimeMillis().toString())
        }

        val reqBody = bodyJson?.toRequestBody(JSON_MEDIA_TYPE)
        when (method) {
            "GET" -> builder.get()
            "POST" -> builder.post(reqBody ?: "{}".toRequestBody(JSON_MEDIA_TYPE))
            "DELETE" -> builder.delete(reqBody)
            else -> builder.method(method, reqBody)
        }

        val response = try {
            http.newCall(builder.build()).execute()
        } catch (e: Exception) {
            throw LuoDeskApiException(0, "NETWORK_ERROR", e.message ?: "无法连接到 LuoDesk 桌面端")
        }

        response.use { res ->
            val raw = res.body.string()
            if (!res.isSuccessful) {
                val parsed = runCatching { LuoDeskJson.decodeFromString<ApiErrorResponse>(raw) }.getOrNull()
                if (parsed != null) {
                    throw LuoDeskApiException(res.code, parsed.error.code, parsed.error.message)
                }
                throw LuoDeskApiException(
                    res.code,
                    if (res.code == 401) "UNAUTHORIZED" else "INTERNAL_ERROR",
                    "HTTP ${res.code} ${res.message}",
                )
            }
            if (res.code == 204 || raw.isBlank()) {
                @Suppress("UNCHECKED_CAST")
                return@withContext Unit as T
            }
            LuoDeskJson.decodeFromString(raw)
        }
    }

    suspend fun getHealth(): HealthResponse =
        requestJson("GET", "/api/v1/health", requireAuth = false)

    suspend fun getTransports(): TransportStatus =
        requestJson("GET", "/api/v1/transports", requireAuth = false)

    suspend fun completePairing(req: PairingCompleteRequest): PairingCompleteResponse =
        requestJson(
            "POST",
            "/api/v1/pairing/complete",
            bodyJson = LuoDeskJson.encodeToString(req),
            requireAuth = false,
        )

    suspend fun getSnapshot(): StateSnapshot =
        requestJson("GET", "/api/v1/snapshot")

    suspend fun getMusicState(): MusicState =
        requestJson("GET", "/api/v1/music/state")

    suspend fun getMusicPlaylist(): MusicPlaylistResponse =
        requestJson("GET", "/api/v1/music/playlist")

    suspend fun controlMusic(payload: MusicControlPayload) {
        requestJson<Unit>(
            "POST",
            "/api/v1/music/control",
            bodyJson = LuoDeskJson.encodeToString(payload),
        )
    }

    suspend fun getSessionDetail(sessionId: String): SessionDetailResponse {
        val enc = URLEncoder.encode(sessionId, "UTF-8")
        return requestJson("GET", "/api/v1/sessions/$enc")
    }

    suspend fun createSession(req: CreateSessionRequest): SessionSummary =
        requestJson("POST", "/api/v1/sessions", bodyJson = LuoDeskJson.encodeToString(req))

    suspend fun sendMessage(sessionId: String, req: SendMessageRequest) {
        val enc = URLEncoder.encode(sessionId, "UTF-8")
        requestJson<Unit>(
            "POST",
            "/api/v1/sessions/$enc/messages",
            bodyJson = LuoDeskJson.encodeToString(req),
        )
    }

    suspend fun abortSession(sessionId: String, agentId: String) {
        val enc = URLEncoder.encode(sessionId, "UTF-8")
        requestJson<Unit>(
            "POST",
            "/api/v1/sessions/$enc/abort",
            bodyJson = LuoDeskJson.encodeToString(AbortSessionRequest(agentId)),
        )
    }

    suspend fun resolveApproval(
        approvalId: String,
        payload: ResolveApprovalPayload,
    ): ApprovalRequestItem {
        val enc = URLEncoder.encode(approvalId, "UTF-8")
        return requestJson(
            "POST",
            "/api/v1/approvals/$enc/resolve",
            bodyJson = LuoDeskJson.encodeToString(payload),
        )
    }

    fun openWebSocket(
        scope: CoroutineScope,
        callbacks: WsCallbacks,
    ): LuoDeskWsSession = LuoDeskWsSession(http, baseUrl, token.orEmpty(), scope, callbacks)

    companion object {
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

        fun normalizeBaseUrl(raw: String): String {
            val trimmed = raw.trim().trimEnd('/')
            return if (trimmed.isEmpty()) "http://127.0.0.1:17890" else trimmed
        }

        fun defaultHttpClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(6, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .writeTimeout(10, TimeUnit.SECONDS)
            .pingInterval(20, TimeUnit.SECONDS)
            .build()
    }
}

interface WsCallbacks {
    fun onStatus(status: WsStatus, reason: String? = null)
    fun onSnapshot(snapshot: StateSnapshot)
    fun onEvent(envelope: EventEnvelope)
    fun onClockOffset(offsetMs: Long, rttMs: Long)
    fun onAuthError(code: String, message: String)
}

class LuoDeskWsSession(
    private val http: OkHttpClient,
    private val baseUrl: String,
    private val token: String,
    private val scope: CoroutineScope,
    private val callbacks: WsCallbacks,
) {
    @Volatile
    private var closed = false

    @Volatile
    private var lastSeq: Long? = null

    @Volatile
    private var currentSocket: WebSocket? = null

    private var reconnectJob: Job? = null
    private var pingJob: Job? = null
    private var attempt = 0

    fun start() {
        closed = false
        connectNow(isReconnect = false)
    }

    fun stop() {
        closed = true
        reconnectJob?.cancel()
        pingJob?.cancel()
        currentSocket?.close(1000, "client_disconnect")
        currentSocket = null
        callbacks.onStatus(WsStatus.DISCONNECTED)
    }

    private fun wsUrl(): String {
        val wsBase = when {
            baseUrl.startsWith("https://", ignoreCase = true) -> "wss://" + baseUrl.removePrefix("https://")
            baseUrl.startsWith("http://", ignoreCase = true) -> "ws://" + baseUrl.removePrefix("http://")
            else -> "ws://$baseUrl"
        }
        val enc = URLEncoder.encode(token, "UTF-8")
        return "$wsBase/ws/v1?token=$enc"
    }

    private fun connectNow(isReconnect: Boolean) {
        if (closed) return
        callbacks.onStatus(if (isReconnect) WsStatus.RECONNECTING else WsStatus.CONNECTING)
        val req = Request.Builder().url(wsUrl()).build()
        currentSocket = http.newWebSocket(
            req,
            object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    attempt = 0
                    val hello = buildJsonObject {
                        put("type", "hello")
                        put("protocolVersion", io.luodesk.tablet.protocol.PROTOCOL_VERSION)
                        put("token", token)
                        val seq = lastSeq
                        if (seq != null) put("lastSeq", seq) else put("lastSeq", JsonNull)
                    }.toString()
                    Log.i("LuoDeskWs", "WS opened, sending hello (lastSeq=$lastSeq)")
                    webSocket.send(hello)
                    startPingLoop(webSocket)
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    handleFrame(text)
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    Log.w("LuoDeskWs", "WS failure: ${t.message}", t)
                    pingJob?.cancel()
                    if (!closed) {
                        scheduleReconnect(t.message ?: "连接中断")
                    }
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    Log.i("LuoDeskWs", "WS closed code=$code reason=$reason")
                    pingJob?.cancel()
                    if (code == 4001) {
                        closed = true
                        callbacks.onAuthError("UNAUTHORIZED", reason.ifBlank { "设备授权已失效" })
                        return
                    }
                    if (!closed) {
                        scheduleReconnect(reason.ifBlank { "连接关闭 ($code)" })
                    }
                }
            },
        )
    }

    private fun startPingLoop(ws: WebSocket) {
        pingJob?.cancel()
        pingJob = scope.launch(Dispatchers.IO) {
            while (isActive && !closed) {
                val ping = buildJsonObject {
                    put("type", "ping")
                    put("clientTimeMs", System.currentTimeMillis())
                }.toString()
                ws.send(ping)
                delay(10_000)
            }
        }
    }

    private fun scheduleReconnect(reason: String) {
        if (closed) return
        callbacks.onStatus(WsStatus.RECONNECTING, reason)
        reconnectJob?.cancel()
        reconnectJob = scope.launch(Dispatchers.IO) {
            val backoff = (1000L * (1L shl attempt.coerceAtMost(4))).coerceAtMost(12_000L)
            attempt++
            delay(backoff)
            if (!closed) {
                connectNow(isReconnect = true)
            }
        }
    }

    private fun handleFrame(raw: String) {
        val obj = runCatching { LuoDeskJson.parseToJsonElement(raw).jsonObject }.getOrNull() ?: return
        when (obj["type"]?.jsonPrimitive?.contentOrNull) {
            "snapshot" -> {
                val snapEl = obj["snapshot"] ?: return
                runCatching { LuoDeskJson.decodeFromJsonElement<StateSnapshot>(snapEl) }
                    .onSuccess { snap ->
                        lastSeq = snap.seq
                        callbacks.onStatus(WsStatus.CONNECTED)
                        callbacks.onSnapshot(snap)
                    }
            }
            "event" -> {
                val envEl = obj["envelope"] ?: return
                runCatching { LuoDeskJson.decodeFromJsonElement<EventEnvelope>(envEl) }
                    .onSuccess { env ->
                        if (env.seq > (lastSeq ?: 0L)) {
                            lastSeq = env.seq
                        }
                        callbacks.onStatus(WsStatus.CONNECTED)
                        callbacks.onEvent(env)
                    }
            }
            "pong" -> {
                val clientMs = obj["clientTimeMs"]?.jsonPrimitive?.longOrNull ?: return
                val serverMs = obj["serverTimeMs"]?.jsonPrimitive?.longOrNull ?: return
                val now = System.currentTimeMillis()
                val rtt = (now - clientMs).coerceAtLeast(0L)
                val offset = serverMs - (clientMs + rtt / 2L)
                callbacks.onClockOffset(offset, rtt)
            }
            "error" -> {
                val code = obj["code"]?.jsonPrimitive?.contentOrNull ?: "ERROR"
                val message = obj["message"]?.jsonPrimitive?.contentOrNull ?: "服务端返回错误"
                if (code == "UNAUTHORIZED" || code == "FORBIDDEN") {
                    closed = true
                    currentSocket?.close(4001, message)
                    callbacks.onAuthError(code, message)
                }
            }
        }
    }
}
