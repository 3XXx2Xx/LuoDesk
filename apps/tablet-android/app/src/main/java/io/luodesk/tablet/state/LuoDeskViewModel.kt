package io.luodesk.tablet.state

import android.app.Application
import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.luodesk.tablet.network.LuoDeskApiClient
import io.luodesk.tablet.network.LuoDeskApiException
import io.luodesk.tablet.network.LuoDeskWsSession
import io.luodesk.tablet.network.WsCallbacks
import io.luodesk.tablet.network.WsStatus
import io.luodesk.tablet.protocol.AgentCapabilities
import io.luodesk.tablet.protocol.AgentSummary
import io.luodesk.tablet.protocol.ApprovalRequestItem
import io.luodesk.tablet.protocol.ChatMessage
import io.luodesk.tablet.protocol.CreateSessionRequest
import io.luodesk.tablet.protocol.EventEnvelope
import io.luodesk.tablet.protocol.FileDiffRecord
import io.luodesk.tablet.protocol.LuoDeskJson
import io.luodesk.tablet.protocol.LyricLine
import io.luodesk.tablet.protocol.LyricWord
import io.luodesk.tablet.protocol.MusicControlPayload
import io.luodesk.tablet.protocol.MusicLyrics
import io.luodesk.tablet.protocol.MusicPlayMode
import io.luodesk.tablet.protocol.MusicPlaylistResponse
import io.luodesk.tablet.protocol.MusicPlaylistTrack
import io.luodesk.tablet.protocol.MusicState
import io.luodesk.tablet.protocol.PairingCompleteRequest
import io.luodesk.tablet.protocol.ResolveApprovalPayload
import io.luodesk.tablet.protocol.SendMessageRequest
import io.luodesk.tablet.protocol.SessionDetailResponse
import io.luodesk.tablet.protocol.SessionSummary
import io.luodesk.tablet.protocol.StateSnapshot
import io.luodesk.tablet.protocol.SystemMetrics
import io.luodesk.tablet.protocol.ToolExecutionRecord
import io.luodesk.tablet.protocol.TransportStatus
import io.luodesk.tablet.ui.glass.CustomWallpaperConfig
import io.luodesk.tablet.ui.glass.ThemeId
import io.luodesk.tablet.ui.glass.VisualQuality
import io.luodesk.tablet.ui.glass.WallpaperMode
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import java.util.UUID
import kotlin.math.abs

enum class AppTab(val label: String) {
    DASHBOARD("仪表盘"),
    WORKBENCH("工作台"),
    MUSIC("音乐舞台"),
    AMBIENT("氛围模式"),
}

data class SessionDetailCache(
    val messages: List<ChatMessage> = emptyList(),
    val tools: List<ToolExecutionRecord> = emptyList(),
    val diffs: List<FileDiffRecord> = emptyList(),
)

data class CompletionNotice(
    val id: String,
    val agentId: String,
    val sessionId: String,
    val summary: String,
    val changedFilesCount: Int,
)

data class LuoDeskUiState(
    val activeTab: AppTab = AppTab.DASHBOARD,
    val serverBaseUrl: String = "http://127.0.0.1:17890",
    val deviceId: String? = null,
    val deviceToken: String? = null,
    val wsStatus: WsStatus = WsStatus.DISCONNECTED,
    val connectionReason: String? = null,
    val clockOffsetMs: Long = 0L,
    val rttMs: Long = 0L,
    val demoMode: Boolean = false,
    val transports: TransportStatus? = null,
    val snapshot: StateSnapshot = StateSnapshot(),
    val sessionDetails: Map<String, SessionDetailCache> = emptyMap(),
    val selectedAgentId: String? = null,
    val selectedSessionId: String? = null,
    val completionNotices: List<CompletionNotice> = emptyList(),
    val theme: ThemeId = ThemeId.LUO_CYAN,
    val quality: VisualQuality = VisualQuality.ULTRA,
    val nightDim: Boolean = false,
    val keepScreenOn: Boolean = true,
    val immersiveFullscreen: Boolean = true,
    val wallpaperMode: WallpaperMode = WallpaperMode.DYNAMIC,
    val customWallpaper: CustomWallpaperConfig? = null,
    val pairingModalOpen: Boolean = false,
    val settingsOpen: Boolean = false,
    val playlistOpen: Boolean = false,
    val playlist: MusicPlaylistResponse? = null,
    val playlistLoading: Boolean = false,
    val playlistError: String? = null,
    val toastMessage: String? = null,
) {
    val isLiveOrDemo: Boolean
        get() = wsStatus == WsStatus.CONNECTED || demoMode

    val pendingApprovals: List<ApprovalRequestItem>
        get() = snapshot.pendingApprovals.filter { it.status == "pending" }
}

class LuoDeskViewModel(application: Application) : AndroidViewModel(application) {
    private val prefs = application.getSharedPreferences("luodesk_tablet_prefs", Context.MODE_PRIVATE)
    val apiClient = LuoDeskApiClient()

    private val _uiState = MutableStateFlow(loadInitialState())
    val uiState: StateFlow<LuoDeskUiState> = _uiState.asStateFlow()

    private var wsSession: LuoDeskWsSession? = null
    private var musicMonitorJob: Job? = null
    private var trackRefreshJob: Job? = null

    init {
        val init = _uiState.value
        apiClient.configure(init.serverBaseUrl, init.deviceToken)
        refreshTransports()
        if (!init.deviceToken.isNullOrBlank()) {
            connectWebSocket()
        }
        startMusicMonitor()
    }

    private fun loadInitialState(): LuoDeskUiState {
        val baseUrl = prefs.getString(KEY_BASE_URL, "http://127.0.0.1:17890") ?: "http://127.0.0.1:17890"
        val token = prefs.getString(KEY_TOKEN, null)?.takeIf { it.isNotBlank() }
        val deviceId = prefs.getString(KEY_DEVICE_ID, null)?.takeIf { it.isNotBlank() }
        val theme = ThemeId.fromId(prefs.getString(KEY_THEME, ThemeId.LUO_CYAN.id))
        val quality = VisualQuality.fromId(prefs.getString(KEY_QUALITY, VisualQuality.ULTRA.id))
        val nightDim = prefs.getBoolean(KEY_NIGHT_DIM, false)
        val keepScreenOn = prefs.getBoolean(KEY_KEEP_AWAKE, true)
        val wpUri = prefs.getString(KEY_WP_URI, null)?.takeIf { it.isNotBlank() }
        val wpIsVideo = prefs.getBoolean(KEY_WP_IS_VIDEO, false)
        val wpName = prefs.getString(KEY_WP_NAME, "自定义壁纸") ?: "自定义壁纸"
        val customWp = wpUri?.let { CustomWallpaperConfig(it, wpIsVideo, wpName) }
        val wpModeRaw = prefs.getString(KEY_WP_MODE, null)
        val wpMode = if (wpModeRaw != null) {
            WallpaperMode.fromId(wpModeRaw)
        } else if (customWp != null) {
            WallpaperMode.CUSTOM
        } else {
            WallpaperMode.DYNAMIC
        }
        return LuoDeskUiState(
            serverBaseUrl = baseUrl,
            deviceId = deviceId,
            deviceToken = token,
            theme = theme,
            quality = quality,
            nightDim = nightDim,
            keepScreenOn = keepScreenOn,
            wallpaperMode = wpMode,
            customWallpaper = customWp,
        )
    }

    override fun onCleared() {
        wsSession?.stop()
        musicMonitorJob?.cancel()
        super.onCleared()
    }

    fun resolveCoverUrl(raw: String?): String? = apiClient.resolveAssetUrl(raw)

    fun setActiveTab(tab: AppTab) {
        _uiState.update { it.copy(activeTab = tab) }
    }

    fun setPairingModalOpen(open: Boolean) {
        _uiState.update { it.copy(pairingModalOpen = open) }
    }

    fun setSettingsOpen(open: Boolean) {
        _uiState.update { it.copy(settingsOpen = open) }
    }

    fun setPlaylistOpen(open: Boolean) {
        _uiState.update { it.copy(playlistOpen = open) }
        if (open) {
            refreshPlaylist()
        }
    }

    fun clearToast() {
        _uiState.update { it.copy(toastMessage = null) }
    }

    fun showToast(msg: String) {
        _uiState.update { it.copy(toastMessage = msg) }
    }

    fun dismissCompletionNotice(id: String) {
        _uiState.update { st -> st.copy(completionNotices = st.completionNotices.filterNot { it.id == id }) }
    }

    // ---- Visual / Global Wallpaper Settings ----

    fun setTheme(theme: ThemeId) {
        prefs.edit().putString(KEY_THEME, theme.id).apply()
        _uiState.update { it.copy(theme = theme) }
    }

    fun setQuality(quality: VisualQuality) {
        prefs.edit().putString(KEY_QUALITY, quality.id).apply()
        _uiState.update { it.copy(quality = quality) }
    }

    fun setNightDim(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_NIGHT_DIM, enabled).apply()
        _uiState.update { it.copy(nightDim = enabled) }
    }

    fun toggleKeepScreenOn() {
        val next = !_uiState.value.keepScreenOn
        prefs.edit().putBoolean(KEY_KEEP_AWAKE, next).apply()
        _uiState.update { it.copy(keepScreenOn = next) }
    }

    fun toggleImmersiveFullscreen() {
        _uiState.update { it.copy(immersiveFullscreen = !it.immersiveFullscreen) }
    }

    fun setWallpaperMode(mode: WallpaperMode) {
        prefs.edit().putString(KEY_WP_MODE, mode.id).apply()
        _uiState.update { it.copy(wallpaperMode = mode) }
    }

    fun setGlobalWallpaperUri(uri: Uri) {
        val app = getApplication<Application>()
        val cr = app.contentResolver
        runCatching {
            cr.takePersistableUriPermission(uri, android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val mime = cr.getType(uri).orEmpty()
        val isVideo = mime.startsWith("video/", ignoreCase = true)
        var name = if (isVideo) "动态视频壁纸" else "自定义图片壁纸"
        runCatching {
            cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) {
                        c.getString(idx)?.takeIf { it.isNotBlank() }?.let { name = it }
                    }
                }
            }
        }
        val cfg = CustomWallpaperConfig(uri = uri.toString(), isVideo = isVideo, name = name)
        prefs.edit()
            .putString(KEY_WP_URI, cfg.uri)
            .putBoolean(KEY_WP_IS_VIDEO, cfg.isVideo)
            .putString(KEY_WP_NAME, cfg.name)
            .putString(KEY_WP_MODE, WallpaperMode.CUSTOM.id)
            .apply()
        _uiState.update { it.copy(customWallpaper = cfg, wallpaperMode = WallpaperMode.CUSTOM) }
        showToast("已设为全局${if (isVideo) "视频" else "图片"}壁纸：$name")
    }

    fun clearCustomWallpaper() {
        prefs.edit()
            .remove(KEY_WP_URI)
            .remove(KEY_WP_IS_VIDEO)
            .remove(KEY_WP_NAME)
            .putString(KEY_WP_MODE, WallpaperMode.DYNAMIC.id)
            .apply()
        _uiState.update { it.copy(customWallpaper = null, wallpaperMode = WallpaperMode.DYNAMIC) }
    }

    // ---- Connection & Pairing ----

    fun updateServerBaseUrl(url: String) {
        val normalized = LuoDeskApiClient.normalizeBaseUrl(url)
        prefs.edit().putString(KEY_BASE_URL, normalized).apply()
        apiClient.configure(normalized, _uiState.value.deviceToken)
        _uiState.update { it.copy(serverBaseUrl = normalized) }
        refreshTransports()
        if (!_uiState.value.deviceToken.isNullOrBlank()) {
            connectWebSocket()
        }
    }

    fun refreshTransports() {
        viewModelScope.launch {
            runCatching { apiClient.getTransports() }
                .onSuccess { t -> _uiState.update { it.copy(transports = t) } }
        }
    }

    fun completePairing(
        serverUrl: String,
        codeOrToken: String,
        deviceName: String,
        onDone: (Result<Unit>) -> Unit,
    ) {
        viewModelScope.launch {
            val normalizedUrl = LuoDeskApiClient.normalizeBaseUrl(serverUrl)
            apiClient.configure(normalizedUrl, null)
            val trimmed = codeOrToken.trim()
            val isSixDigits = trimmed.length == 6 && trimmed.all { it.isDigit() }
            val result = runCatching {
                val res = apiClient.completePairing(
                    PairingCompleteRequest(
                        pairingCode = if (isSixDigits) trimmed else null,
                        pairingToken = if (isSixDigits) null else trimmed,
                        deviceName = deviceName.trim().ifEmpty { Build.MODEL ?: "Android Tablet" },
                        platform = "Android ${Build.VERSION.RELEASE} ARM64 Native",
                    )
                )
                prefs.edit()
                    .putString(KEY_BASE_URL, normalizedUrl)
                    .putString(KEY_DEVICE_ID, res.deviceId)
                    .putString(KEY_TOKEN, res.deviceToken)
                    .apply()
                apiClient.configure(normalizedUrl, res.deviceToken)
                _uiState.update {
                    it.copy(
                        serverBaseUrl = normalizedUrl,
                        deviceId = res.deviceId,
                        deviceToken = res.deviceToken,
                        demoMode = false,
                        pairingModalOpen = false,
                    )
                }
                connectWebSocket()
                Unit
            }
            onDone(result)
        }
    }

    fun disconnectAndUnpair() {
        wsSession?.stop()
        wsSession = null
        prefs.edit().remove(KEY_TOKEN).remove(KEY_DEVICE_ID).apply()
        apiClient.configure(_uiState.value.serverBaseUrl, null)
        _uiState.update {
            it.copy(
                deviceId = null,
                deviceToken = null,
                wsStatus = WsStatus.DISCONNECTED,
                snapshot = StateSnapshot(),
                sessionDetails = emptyMap(),
                completionNotices = emptyList(),
            )
        }
    }

    fun enableDemoMode() {
        if (_uiState.value.wsStatus == WsStatus.CONNECTED) {
            showToast("已连接真实桌面端，无需开启离线 DEMO")
            return
        }
        val demoSnap = createDemoSnapshot()
        _uiState.update {
            it.copy(
                demoMode = true,
                snapshot = demoSnap,
                selectedAgentId = demoSnap.agents.firstOrNull()?.id,
                selectedSessionId = demoSnap.sessions.firstOrNull()?.id,
                sessionDetails = createDemoDetails(),
                pairingModalOpen = false,
            )
        }
    }

    fun disableDemoMode() {
        _uiState.update {
            it.copy(
                demoMode = false,
                snapshot = StateSnapshot(),
                sessionDetails = emptyMap(),
            )
        }
    }

    private fun connectWebSocket() {
        wsSession?.stop()
        val session = apiClient.openWebSocket(
            scope = viewModelScope,
            callbacks = object : WsCallbacks {
                override fun onStatus(status: WsStatus, reason: String?) {
                    _uiState.update {
                        it.copy(
                            wsStatus = status,
                            connectionReason = reason,
                            demoMode = if (status == WsStatus.CONNECTED) false else it.demoMode,
                        )
                    }
                }

                override fun onSnapshot(snapshot: StateSnapshot) {
                    _uiState.update { st ->
                        st.copy(
                            demoMode = false,
                            snapshot = snapshot,
                            selectedAgentId = st.selectedAgentId ?: snapshot.agents.firstOrNull()?.id,
                            selectedSessionId = st.selectedSessionId ?: snapshot.sessions.firstOrNull()?.id,
                        )
                    }
                }

                override fun onEvent(envelope: EventEnvelope) {
                    val prevMusic = _uiState.value.snapshot.music
                    var shouldRefreshBurst = false
                    _uiState.update { st ->
                        val next = applyDomainEvent(st, envelope)
                        val curMusic = next.snapshot.music
                        val evType = envelope.event["type"]?.jsonPrimitive?.contentOrNull
                        if (evType == "MusicChanged" &&
                            (curMusic.trackKey != prevMusic.trackKey || curMusic.songId != prevMusic.songId)
                        ) {
                            shouldRefreshBurst = true
                        } else if (evType == "MusicProgressUpdated") {
                            val evTrack = envelope.event["trackKey"]?.jsonPrimitive?.contentOrNull
                            if (evTrack != null && curMusic.trackKey != null && evTrack != curMusic.trackKey) {
                                shouldRefreshBurst = true
                            }
                        }
                        next
                    }
                    if (shouldRefreshBurst) {
                        scheduleTrackSyncBurst()
                    }
                }

                override fun onClockOffset(offsetMs: Long, rttMs: Long) {
                    _uiState.update { it.copy(clockOffsetMs = offsetMs, rttMs = rttMs) }
                }

                override fun onAuthError(code: String, message: String) {
                    prefs.edit().remove(KEY_TOKEN).apply()
                    apiClient.configure(_uiState.value.serverBaseUrl, null)
                    _uiState.update {
                        it.copy(
                            deviceToken = null,
                            wsStatus = WsStatus.DISCONNECTED,
                            pairingModalOpen = true,
                            toastMessage = "设备授权失效：$message",
                        )
                    }
                }
            },
        )
        wsSession = session
        session.start()
    }

    private fun mergePolledMusicState(
        curState: LuoDeskUiState,
        latest: MusicState,
        forceTimeline: Boolean = false,
    ): LuoDeskUiState {
        val cur = curState.snapshot.music
        val now = System.currentTimeMillis()
        val curEstPos = interpolatePositionMs(cur, now, curState.clockOffsetMs)
        val latestEstPos = interpolatePositionMs(latest, now, curState.clockOffsetMs)
        val posDrifted = abs(curEstPos - latestEstPos) > 650L
        val changed = forceTimeline ||
            cur.connected != latest.connected ||
            cur.trackKey != latest.trackKey ||
            cur.songId != latest.songId ||
            cur.coverUrl != latest.coverUrl ||
            cur.liked != latest.liked ||
            cur.playMode != latest.playMode ||
            cur.playlistCount != latest.playlistCount ||
            cur.title != latest.title ||
            cur.artist != latest.artist ||
            cur.album != latest.album ||
            cur.durationMs != latest.durationMs ||
            cur.playbackState != latest.playbackState ||
            cur.playbackRate != latest.playbackRate ||
            posDrifted ||
            (cur.lyrics == null && latest.lyrics != null)
        if (!changed) return curState
        val merged = latest.copy(
            lyrics = latest.lyrics ?: if (cur.trackKey == latest.trackKey) cur.lyrics else null
        )
        return curState.copy(snapshot = curState.snapshot.copy(music = merged))
    }

    /**
     * Multi-stage refresh right after track switches so position, duration, cover, and lyrics
     * stay strictly synchronized with the PC even when CloudMusic SMTC/elog lags briefly.
     */
    private fun scheduleTrackSyncBurst() {
        trackRefreshJob?.cancel()
        trackRefreshJob = viewModelScope.launch {
            val delays = longArrayOf(450L, 900L, 1400L)
            for (waitMs in delays) {
                delay(waitMs)
                val st = _uiState.value
                if (st.demoMode || st.wsStatus != WsStatus.CONNECTED || st.deviceToken.isNullOrBlank()) {
                    break
                }
                runCatching { apiClient.getMusicState() }
                    .onSuccess { latest ->
                        _uiState.update { curState ->
                            mergePolledMusicState(curState, latest, forceTimeline = true)
                        }
                    }
            }
        }
    }

    // Periodic 3.5s music/cover/heart/duration/progress consistency monitor
    private fun startMusicMonitor() {
        musicMonitorJob?.cancel()
        musicMonitorJob = viewModelScope.launch {
            while (isActive) {
                delay(3500)
                val st = _uiState.value
                if (!st.demoMode && st.wsStatus == WsStatus.CONNECTED && !st.deviceToken.isNullOrBlank()) {
                    runCatching { apiClient.getMusicState() }
                        .onSuccess { latest ->
                            _uiState.update { curState ->
                                mergePolledMusicState(curState, latest, forceTimeline = false)
                            }
                        }
                }
            }
        }
    }

    // ---- Music Controls & Playlist ----

    fun controlMusic(payload: MusicControlPayload) {
        val st = _uiState.value
        if (st.demoMode) {
            val now = System.currentTimeMillis()
            _uiState.update { cur ->
                val m = cur.snapshot.music
                val updated = when (payload.action) {
                    "toggle" -> {
                        val playing = m.isPlaying
                        val pos = interpolatePositionMs(m, now, cur.clockOffsetMs)
                        m.copy(
                            playbackState = if (playing) "paused" else "playing",
                            playbackRate = if (playing) 0.0 else 1.0,
                            positionMs = pos,
                            serverTimestampMs = now,
                        )
                    }
                    "seek" -> m.copy(
                        positionMs = payload.positionMs ?: m.positionMs,
                        serverTimestampMs = now,
                    )
                    "toggle_like" -> m.copy(
                        liked = payload.liked ?: !(m.liked ?: false),
                        serverTimestampMs = now,
                    )
                    "set_play_mode" -> m.copy(
                        playMode = payload.playMode ?: m.playMode,
                        serverTimestampMs = now,
                    )
                    "play_track" -> m.copy(
                        songId = payload.songId ?: m.songId,
                        positionMs = 0L,
                        playbackState = "playing",
                        playbackRate = 1.0,
                        serverTimestampMs = now,
                    )
                    "next", "previous" -> m.copy(
                        positionMs = 2000L,
                        playbackState = "playing",
                        playbackRate = 1.0,
                        serverTimestampMs = now,
                    )
                    else -> m
                }
                cur.copy(snapshot = cur.snapshot.copy(music = updated))
            }
            return
        }

        viewModelScope.launch {
            runCatching { apiClient.controlMusic(payload) }
                .onSuccess {
                    if (payload.action == "next" || payload.action == "previous" || payload.action == "play_track") {
                        scheduleTrackSyncBurst()
                    }
                }
                .onFailure { err ->
                    showToast(err.message ?: "音乐控制指令执行失败")
                }
        }
    }

    fun refreshPlaylist() {
        val st = _uiState.value
        if (st.demoMode) {
            val m = st.snapshot.music
            _uiState.update {
                it.copy(
                    playlistLoading = false,
                    playlistError = null,
                    playlist = MusicPlaylistResponse(
                        sourceName = "我喜欢的音乐 (DEMO)",
                        currentSongId = m.songId ?: 1972590079L,
                        total = 3,
                        tracks = listOf(
                            MusicPlaylistTrack(
                                songId = 1972590079L,
                                title = "Midnight Call",
                                artist = "ぜったくん / kojikoji",
                                album = "Midnight Call",
                                durationMs = 228_000L,
                                displayOrder = 0,
                            ),
                            MusicPlaylistTrack(
                                songId = 1446233326L,
                                title = "田舍探花",
                                artist = "双笙（陈元汐）",
                                album = "田舍探花",
                                durationMs = 287_000L,
                                displayOrder = 1,
                            ),
                            MusicPlaylistTrack(
                                songId = 550137051L,
                                title = "何日重到苏澜桥",
                                artist = "泠鸢yousa",
                                album = "何日重到苏澜桥",
                                durationMs = 258_947L,
                                displayOrder = 2,
                            ),
                        ),
                    ),
                )
            }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(playlistLoading = true, playlistError = null) }
            runCatching { apiClient.getMusicPlaylist() }
                .onSuccess { res ->
                    _uiState.update { it.copy(playlist = res, playlistLoading = false, playlistError = null) }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            playlistLoading = false,
                            playlistError = err.message ?: "无法读取网易云当前播放列表",
                        )
                    }
                }
        }
    }

    // ---- Workbench & Approvals ----

    fun openSessionInWorkbench(agentId: String, sessionId: String? = null) {
        val targetSession = sessionId
            ?: _uiState.value.snapshot.sessions.firstOrNull { it.agentId == agentId }?.id
        _uiState.update {
            it.copy(
                selectedAgentId = agentId,
                selectedSessionId = targetSession,
                activeTab = AppTab.WORKBENCH,
            )
        }
        if (targetSession != null) {
            loadSessionDetail(targetSession)
        }
    }

    fun selectAgent(agentId: String) {
        val firstSession = _uiState.value.snapshot.sessions.firstOrNull { it.agentId == agentId }?.id
        _uiState.update { it.copy(selectedAgentId = agentId, selectedSessionId = firstSession) }
        if (firstSession != null) {
            loadSessionDetail(firstSession)
        }
    }

    fun selectSession(sessionId: String) {
        _uiState.update { it.copy(selectedSessionId = sessionId) }
        loadSessionDetail(sessionId)
    }

    fun loadSessionDetail(sessionId: String) {
        if (_uiState.value.demoMode || _uiState.value.deviceToken.isNullOrBlank()) return
        viewModelScope.launch {
            runCatching { apiClient.getSessionDetail(sessionId) }
                .onSuccess { detail ->
                    _uiState.update { st -> mergeSessionDetail(st, detail) }
                }
                .onFailure { err ->
                    showToast(err.message ?: "加载会话详情失败")
                }
        }
    }

    fun createSession(agentId: String, title: String?, projectPath: String?) {
        if (_uiState.value.demoMode) {
            val now = System.currentTimeMillis()
            val sid = "demo-session-$now"
            val summary = SessionSummary(
                id = sid,
                agentId = agentId,
                title = title?.takeIf { it.isNotBlank() } ?: "新建演示会话",
                projectPath = projectPath?.takeIf { it.isNotBlank() } ?: "D:\\luodesk",
                projectName = "luodesk",
                workState = "idle",
                createdAtMs = now,
                updatedAtMs = now,
            )
            _uiState.update { st ->
                st.copy(
                    snapshot = st.snapshot.copy(sessions = listOf(summary) + st.snapshot.sessions),
                    selectedAgentId = agentId,
                    selectedSessionId = sid,
                )
            }
            return
        }
        viewModelScope.launch {
            runCatching {
                apiClient.createSession(
                    CreateSessionRequest(
                        agentId = agentId,
                        title = title?.takeIf { it.isNotBlank() },
                        projectPath = projectPath?.takeIf { it.isNotBlank() },
                    )
                )
            }.onSuccess { created ->
                _uiState.update { st ->
                    st.copy(
                        snapshot = st.snapshot.copy(
                            sessions = listOf(created) + st.snapshot.sessions.filterNot { it.id == created.id }
                        ),
                        selectedAgentId = created.agentId,
                        selectedSessionId = created.id,
                    )
                }
                loadSessionDetail(created.id)
            }.onFailure { err ->
                showToast(err.message ?: "创建会话失败")
            }
        }
    }

    fun sendMessage(sessionId: String, agentId: String, content: String) {
        val trimmed = content.trim()
        if (trimmed.isEmpty()) return
        val now = System.currentTimeMillis()
        if (_uiState.value.demoMode) {
            val userMsg = ChatMessage(
                id = "demo-user-$now",
                sessionId = sessionId,
                agentId = agentId,
                role = "user",
                content = trimmed,
                createdAtMs = now,
                updatedAtMs = now,
            )
            val botMsg = ChatMessage(
                id = "demo-bot-$now",
                sessionId = sessionId,
                agentId = agentId,
                role = "assistant",
                content = "[DEMO 演示回复] 已收到指令：「$trimmed」。连接真实桌面端后将通过 REST/WS 双向驱动 $agentId。",
                createdAtMs = now + 200,
                updatedAtMs = now + 200,
            )
            _uiState.update { st ->
                val prev = st.sessionDetails[sessionId] ?: SessionDetailCache()
                st.copy(
                    sessionDetails = st.sessionDetails + (sessionId to prev.copy(messages = prev.messages + userMsg + botMsg))
                )
            }
            return
        }

        viewModelScope.launch {
            runCatching { apiClient.sendMessage(sessionId, SendMessageRequest(agentId, trimmed)) }
                .onSuccess {
                    val optimistic = ChatMessage(
                        id = "local-user-$now",
                        sessionId = sessionId,
                        agentId = agentId,
                        role = "user",
                        content = trimmed,
                        createdAtMs = now,
                        updatedAtMs = now,
                    )
                    _uiState.update { st ->
                        val prev = st.sessionDetails[sessionId] ?: SessionDetailCache()
                        st.copy(
                            sessionDetails = st.sessionDetails + (sessionId to prev.copy(messages = prev.messages + optimistic))
                        )
                    }
                }
                .onFailure { err ->
                    showToast(err.message ?: "发送消息失败")
                }
        }
    }

    fun abortSession(sessionId: String, agentId: String) {
        if (_uiState.value.demoMode) {
            showToast("已中止当前 DEMO 任务")
            return
        }
        viewModelScope.launch {
            runCatching { apiClient.abortSession(sessionId, agentId) }
                .onFailure { err -> showToast(err.message ?: "中止会话失败") }
        }
    }

    fun resolveApproval(item: ApprovalRequestItem, decision: String, choiceId: String? = null) {
        if (_uiState.value.demoMode) {
            _uiState.update { st ->
                val updated = st.snapshot.pendingApprovals.map {
                    if (it.id == item.id) it.copy(status = if (decision == "approve") "approved" else "denied")
                    else it
                }
                st.copy(snapshot = st.snapshot.copy(pendingApprovals = updated))
            }
            return
        }
        viewModelScope.launch {
            runCatching {
                apiClient.resolveApproval(
                    approvalId = item.id,
                    payload = ResolveApprovalPayload(
                        agentId = item.agentId,
                        sessionId = item.sessionId,
                        requestId = item.requestId,
                        decision = decision,
                        selectedChoiceId = choiceId,
                        idempotencyKey = UUID.randomUUID().toString(),
                    ),
                )
            }.onSuccess { resolved ->
                _uiState.update { st ->
                    val updated = st.snapshot.pendingApprovals.map {
                        if (it.id == resolved.id) resolved else it
                    }
                    st.copy(snapshot = st.snapshot.copy(pendingApprovals = updated))
                }
            }.onFailure { err ->
                val msg = if (err is LuoDeskApiException) err.message else "审批提交失败"
                showToast(msg)
            }
        }
    }

    // ---- Domain Event Reducer ----

    private fun mergeSessionDetail(st: LuoDeskUiState, detail: SessionDetailResponse): LuoDeskUiState {
        val hasSession = st.snapshot.sessions.any { it.id == detail.session.id }
        val nextSessions = if (hasSession) {
            st.snapshot.sessions.map { if (it.id == detail.session.id) detail.session else it }
        } else {
            listOf(detail.session) + st.snapshot.sessions
        }
        return st.copy(
            snapshot = st.snapshot.copy(sessions = nextSessions),
            sessionDetails = st.sessionDetails + (
                detail.session.id to SessionDetailCache(
                    messages = detail.messages,
                    tools = detail.tools,
                    diffs = detail.diffs,
                )
            ),
        )
    }

    private fun applyDomainEvent(st: LuoDeskUiState, envelope: EventEnvelope): LuoDeskUiState {
        val ev = envelope.event
        val type = ev["type"]?.jsonPrimitive?.contentOrNull ?: return st
        val ts = if (envelope.timestampMs > 0L) envelope.timestampMs else System.currentTimeMillis()
        val snap = st.snapshot.copy(seq = maxOf(st.snapshot.seq, envelope.seq))

        return when (type) {
            "MusicChanged" -> {
                val musicEl = ev["music"] ?: return st
                val music = runCatching { LuoDeskJson.decodeFromJsonElement<MusicState>(musicEl) }.getOrNull()
                    ?: return st
                st.copy(snapshot = snap.copy(music = music))
            }
            "MusicProgressUpdated" -> {
                val evTrack = ev["trackKey"]?.jsonPrimitive?.contentOrNull
                if (evTrack != null && snap.music.trackKey != null && evTrack != snap.music.trackKey) {
                    return st.copy(snapshot = snap)
                }
                val pos = ev["positionMs"]?.jsonPrimitive?.longOrNull ?: snap.music.positionMs
                val dur = ev["durationMs"]?.jsonPrimitive?.longOrNull ?: snap.music.durationMs
                val rate = ev["playbackRate"]?.jsonPrimitive?.doubleOrNull ?: snap.music.playbackRate
                val srvTs = ev["serverTimestampMs"]?.jsonPrimitive?.longOrNull ?: ts
                val nextMusic = snap.music.copy(
                    positionMs = pos,
                    durationMs = if (dur > 0L) dur else snap.music.durationMs,
                    playbackRate = rate,
                    playbackState = if (rate > 0.0) "playing" else "paused",
                    serverTimestampMs = srvTs,
                )
                st.copy(snapshot = snap.copy(music = nextMusic))
            }
            "MusicPaused" -> {
                val pos = ev["positionMs"]?.jsonPrimitive?.longOrNull ?: snap.music.positionMs
                val srvTs = ev["serverTimestampMs"]?.jsonPrimitive?.longOrNull ?: ts
                val nextMusic = snap.music.copy(
                    playbackState = "paused",
                    playbackRate = 0.0,
                    positionMs = pos,
                    serverTimestampMs = srvTs,
                )
                st.copy(snapshot = snap.copy(music = nextMusic))
            }
            "SystemMetricsUpdated" -> {
                val metricsEl = ev["metrics"] ?: return st
                val metrics = runCatching { LuoDeskJson.decodeFromJsonElement<SystemMetrics>(metricsEl) }.getOrNull()
                    ?: return st
                st.copy(snapshot = snap.copy(system = metrics))
            }
            "ApprovalRequested" -> {
                val appEl = ev["approval"] ?: return st
                val item = runCatching { LuoDeskJson.decodeFromJsonElement<ApprovalRequestItem>(appEl) }.getOrNull()
                    ?: return st
                val merged = snap.pendingApprovals.filterNot { it.id == item.id } + item
                st.copy(snapshot = recomputeCounts(snap.copy(pendingApprovals = merged)))
            }
            "ApprovalResolved" -> {
                val approvalId = ev["approvalId"]?.jsonPrimitive?.contentOrNull ?: return st
                val status = ev["status"]?.jsonPrimitive?.contentOrNull ?: "approved"
                val merged = snap.pendingApprovals.map {
                    if (it.id == approvalId) it.copy(status = status, resolvedAtMs = ts) else it
                }
                st.copy(snapshot = recomputeCounts(snap.copy(pendingApprovals = merged)))
            }
            "AgentStarted" -> {
                val agentId = ev["agentId"]?.jsonPrimitive?.contentOrNull ?: return st
                val sessionId = ev["sessionId"]?.jsonPrimitive?.contentOrNull ?: return st
                val title = ev["title"]?.jsonPrimitive?.contentOrNull ?: "运行中任务"
                val path = ev["projectPath"]?.jsonPrimitive?.contentOrNull
                val exists = snap.sessions.any { it.id == sessionId }
                val sessions = if (exists) {
                    snap.sessions.map {
                        if (it.id == sessionId) it.copy(title = title.ifBlank { it.title }, workState = "working", updatedAtMs = ts)
                        else it
                    }
                } else {
                    listOf(
                        SessionSummary(
                            id = sessionId,
                            agentId = agentId,
                            title = title,
                            projectPath = path,
                            projectName = path?.split('/', '\\')?.lastOrNull { it.isNotBlank() },
                            workState = "working",
                            createdAtMs = ts,
                            updatedAtMs = ts,
                        )
                    ) + snap.sessions
                }
                val agents = snap.agents.map {
                    if (it.id == agentId) it.copy(workState = "working", updatedAtMs = ts) else it
                }
                st.copy(snapshot = snap.copy(agents = agents, sessions = sessions))
            }
            "AgentWorking" -> {
                val agentId = ev["agentId"]?.jsonPrimitive?.contentOrNull ?: return st
                val sessionId = ev["sessionId"]?.jsonPrimitive?.contentOrNull ?: return st
                val detail = ev["detail"]?.jsonPrimitive?.contentOrNull
                val agents = snap.agents.map { if (it.id == agentId) it.copy(workState = "working", updatedAtMs = ts) else it }
                val sessions = snap.sessions.map {
                    if (it.id == sessionId) it.copy(workState = "working", lastMessagePreview = detail ?: it.lastMessagePreview, updatedAtMs = ts)
                    else it
                }
                st.copy(snapshot = snap.copy(agents = agents, sessions = sessions))
            }
            "AgentMessageDelta" -> {
                val agentId = ev["agentId"]?.jsonPrimitive?.contentOrNull ?: return st
                val sessionId = ev["sessionId"]?.jsonPrimitive?.contentOrNull ?: return st
                val msgId = ev["messageId"]?.jsonPrimitive?.contentOrNull ?: return st
                val role = ev["role"]?.jsonPrimitive?.contentOrNull ?: "assistant"
                val delta = ev["delta"]?.jsonPrimitive?.contentOrNull ?: ""
                val reasoning = ev["reasoningDelta"]?.jsonPrimitive?.contentOrNull
                val done = ev["done"]?.jsonPrimitive?.booleanOrNull ?: false
                val cache = st.sessionDetails[sessionId] ?: SessionDetailCache()
                val idx = cache.messages.indexOfFirst { it.id == msgId }
                val nextMessages = if (idx < 0) {
                    cache.messages + ChatMessage(
                        id = msgId,
                        sessionId = sessionId,
                        agentId = agentId,
                        role = role,
                        content = delta,
                        reasoning = reasoning,
                        isStreaming = !done,
                        createdAtMs = ts,
                        updatedAtMs = ts,
                    )
                } else {
                    cache.messages.toMutableList().also { list ->
                        val prev = list[idx]
                        list[idx] = prev.copy(
                            content = prev.content + delta,
                            reasoning = if (reasoning != null) (prev.reasoning.orEmpty() + reasoning) else prev.reasoning,
                            isStreaming = !done,
                            updatedAtMs = ts,
                        )
                    }
                }
                st.copy(
                    snapshot = snap,
                    sessionDetails = st.sessionDetails + (sessionId to cache.copy(messages = nextMessages)),
                )
            }
            "AgentToolExecuted" -> {
                val sessionId = ev["sessionId"]?.jsonPrimitive?.contentOrNull ?: return st
                val toolEl = ev["tool"] ?: return st
                val tool = runCatching { LuoDeskJson.decodeFromJsonElement<ToolExecutionRecord>(toolEl) }.getOrNull()
                    ?: return st
                val diff = ev["diff"]?.let { runCatching { LuoDeskJson.decodeFromJsonElement<FileDiffRecord>(it) }.getOrNull() }
                val cache = st.sessionDetails[sessionId] ?: SessionDetailCache()
                val tools = cache.tools.filterNot { it.id == tool.id } + tool
                val diffs = if (diff != null) cache.diffs.filterNot { it.id == diff.id } + diff else cache.diffs
                st.copy(
                    snapshot = snap,
                    sessionDetails = st.sessionDetails + (sessionId to cache.copy(tools = tools, diffs = diffs)),
                )
            }
            "AgentCompleted" -> {
                val agentId = ev["agentId"]?.jsonPrimitive?.contentOrNull ?: return st
                val sessionId = ev["sessionId"]?.jsonPrimitive?.contentOrNull ?: return st
                val summary = ev["summary"]?.jsonPrimitive?.contentOrNull ?: "任务已完成"
                val agents = snap.agents.map { if (it.id == agentId) it.copy(workState = "idle", updatedAtMs = ts) else it }
                val sessions = snap.sessions.map { if (it.id == sessionId) it.copy(workState = "completed", updatedAtMs = ts) else it }
                val notice = CompletionNotice(
                    id = envelope.eventId.ifBlank { "cmp-$ts" },
                    agentId = agentId,
                    sessionId = sessionId,
                    summary = summary,
                    changedFilesCount = 0,
                )
                st.copy(
                    snapshot = snap.copy(agents = agents, sessions = sessions),
                    completionNotices = (listOf(notice) + st.completionNotices).take(4),
                )
            }
            "AgentFailed" -> {
                val agentId = ev["agentId"]?.jsonPrimitive?.contentOrNull ?: return st
                val sessionId = ev["sessionId"]?.jsonPrimitive?.contentOrNull ?: return st
                val msg = ev["message"]?.jsonPrimitive?.contentOrNull ?: "任务执行异常"
                val agents = snap.agents.map { if (it.id == agentId) it.copy(workState = "failed", lastError = msg, updatedAtMs = ts) else it }
                val sessions = snap.sessions.map { if (it.id == sessionId) it.copy(workState = "failed", updatedAtMs = ts) else it }
                st.copy(snapshot = snap.copy(agents = agents, sessions = sessions))
            }
            else -> st.copy(snapshot = snap)
        }
    }

    private fun recomputeCounts(snap: StateSnapshot): StateSnapshot {
        val pending = snap.pendingApprovals.filter { it.status == "pending" }
        val byAgent = pending.groupingBy { it.agentId }.eachCount()
        val bySession = pending.groupingBy { it.sessionId }.eachCount()
        return snap.copy(
            agents = snap.agents.map { it.copy(pendingApprovalCount = byAgent[it.id] ?: 0) },
            sessions = snap.sessions.map { it.copy(pendingApprovalCount = bySession[it.id] ?: 0) },
        )
    }

    companion object {
        private const val KEY_BASE_URL = "server_base_url"
        private const val KEY_TOKEN = "device_token"
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_THEME = "theme_id"
        private const val KEY_QUALITY = "visual_quality"
        private const val KEY_NIGHT_DIM = "night_dim"
        private const val KEY_KEEP_AWAKE = "keep_awake"
        private const val KEY_WP_MODE = "wallpaper_mode"
        private const val KEY_WP_URI = "wallpaper_uri"
        private const val KEY_WP_IS_VIDEO = "wallpaper_is_video"
        private const val KEY_WP_NAME = "wallpaper_name"
    }
}

fun interpolatePositionMs(music: MusicState, nowMs: Long, clockOffsetMs: Long): Long {
    if (!music.isPlaying || music.playbackRate <= 0.0) {
        return music.positionMs.coerceAtLeast(0L)
    }
    val elapsed = (nowMs + clockOffsetMs - music.serverTimestampMs).coerceAtLeast(0L)
    val est = music.positionMs + (elapsed * music.playbackRate).toLong()
    return if (music.durationMs > 0L) est.coerceIn(0L, music.durationMs) else est.coerceAtLeast(0L)
}

fun formatDurationMs(ms: Long): String {
    val totalSec = (ms / 1000L).coerceAtLeast(0L)
    val m = totalSec / 60L
    val s = totalSec % 60L
    return "$m:${s.toString().padStart(2, '0')}"
}

fun formatBytesRate(bytesPerSec: Double): String = when {
    bytesPerSec >= 1024.0 * 1024.0 -> String.format("%.1f MB/s", bytesPerSec / (1024.0 * 1024.0))
    bytesPerSec >= 1024.0 -> String.format("%.0f KB/s", bytesPerSec / 1024.0)
    else -> String.format("%.0f B/s", bytesPerSec.coerceAtLeast(0.0))
}

fun formatRelativeAge(tsMs: Long): String {
    if (tsMs <= 0L) return ""
    val diffSec = ((System.currentTimeMillis() - tsMs) / 1000L).coerceAtLeast(0L)
    return when {
        diffSec < 60L -> "刚刚"
        diffSec < 3600L -> "${diffSec / 60}m"
        diffSec < 86400L -> "${diffSec / 3600}h"
        else -> "${diffSec / 86400}d"
    }
}

private fun createDemoSnapshot(): StateSnapshot {
    val now = System.currentTimeMillis()
    return StateSnapshot(
        seq = 1,
        serverTimeMs = now,
        hostName = "DEMO-WORKSTATION",
        agents = listOf(
            AgentSummary(
                id = "antigravity",
                kind = "antigravity",
                displayName = "Antigravity",
                connectionState = "connected",
                workState = "working",
                activeSessionCount = 2,
                capabilities = AgentCapabilities(
                    listSessions = true,
                    sendMessage = true,
                    streamMessages = true,
                ),
                updatedAtMs = now,
            ),
            AgentSummary(
                id = "codex",
                kind = "codex",
                displayName = "Codex",
                connectionState = "connected",
                workState = "waiting_approval",
                activeSessionCount = 2,
                pendingApprovalCount = 1,
                capabilities = AgentCapabilities(
                    listSessions = true,
                    createSession = true,
                    sendMessage = true,
                    abortTurn = true,
                    approvals = true,
                ),
                updatedAtMs = now,
            ),
        ),
        sessions = listOf(
            SessionSummary(
                id = "demo-ag-1",
                agentId = "antigravity",
                title = "LuoDesk Native Android 16 Liquid Glass App",
                projectName = "luodesk",
                workState = "working",
                updatedAtMs = now - 12_000L,
            ),
            SessionSummary(
                id = "demo-codex-1",
                agentId = "codex",
                title = "NetEase YRC Lyrics & Cover Monitor",
                projectName = "luodesk",
                workState = "waiting_approval",
                pendingApprovalCount = 1,
                updatedAtMs = now - 45_000L,
            ),
        ),
        pendingApprovals = listOf(
            ApprovalRequestItem(
                id = "demo-appr-1",
                requestId = "req-demo-1",
                agentId = "codex",
                sessionId = "demo-codex-1",
                kind = "command_execution",
                title = "运行 Rust 全量单元测试验证",
                description = "Codex 请求在 D:\\luodesk 执行 cargo test --workspace。",
                command = "cargo test --workspace",
                riskLevel = "medium",
                status = "pending",
                createdAtMs = now - 8_000L,
            )
        ),
        music = MusicState(
            connected = true,
            sourceApp = "cloudmusic.exe",
            trackKey = "demo-midnight-call",
            songId = 1972590079L,
            title = "Midnight Call",
            artist = "ぜったくん / kojikoji",
            album = "Midnight Call (Demo)",
            playbackState = "playing",
            durationMs = 228_000L,
            positionMs = 15_500L,
            playbackRate = 1.0,
            serverTimestampMs = now,
            liked = true,
            playMode = MusicPlayMode.LIST_LOOP,
            playlistCount = 261,
            lyrics = MusicLyrics(
                trackKey = "demo-midnight-call",
                source = "netease_yrc",
                hasWordTimings = true,
                hasTranslation = true,
                lines = listOf(
                    LyricLine(
                        startMs = 15_240L,
                        endMs = 18_320L,
                        text = "midnight 今日の夜なにしてる",
                        translatedText = "夜半 今晚在做什么",
                        words = listOf(
                            LyricWord(15_240L, 16_380L, "midnight "),
                            LyricWord(16_380L, 17_170L, "今日の夜"),
                            LyricWord(17_170L, 18_320L, "なにしてる"),
                        ),
                    ),
                    LyricLine(
                        startMs = 18_940L,
                        endMs = 21_980L,
                        text = "midnight 明日夜なにしてる",
                        translatedText = "夜半 明晚在做什么",
                        words = listOf(
                            LyricWord(18_940L, 20_000L, "midnight "),
                            LyricWord(20_000L, 21_060L, "明日夜"),
                            LyricWord(21_060L, 21_980L, "なにしてる"),
                        ),
                    ),
                    LyricLine(
                        startMs = 22_640L,
                        endMs = 25_570L,
                        text = "midnight だいたいはNetflix",
                        translatedText = "午夜时分 基本都是Netflix",
                    ),
                    LyricLine(
                        startMs = 25_850L,
                        endMs = 27_600L,
                        text = "それもいいけど",
                        translatedText = "虽然那也不错",
                    ),
                    LyricLine(
                        startMs = 27_770L,
                        endMs = 29_400L,
                        text = "どれもいいけど",
                        translatedText = "哪个都不错",
                    ),
                ),
            ),
        ),
        system = SystemMetrics(
            hostname = "DEMO-WORKSTATION",
            cpuUsagePercent = 18.0,
            cpuTempCelsius = 56.0,
            gpuUsagePercent = 22.0,
            gpuTempCelsius = 47.0,
            memoryUsedMb = 15_900.0,
            memoryTotalMb = 32_768.0,
            netRxBytesPerSec = 420_000.0,
            netTxBytesPerSec = 88_000.0,
            serverRssMb = 72.0,
            sampledAtMs = now,
        ),
    )
}

private fun createDemoDetails(): Map<String, SessionDetailCache> {
    val now = System.currentTimeMillis()
    return mapOf(
        "demo-codex-1" to SessionDetailCache(
            messages = listOf(
                ChatMessage(
                    id = "m1",
                    sessionId = "demo-codex-1",
                    agentId = "codex",
                    role = "user",
                    content = "请修复网易云 YRC 逐字歌词翻译与专辑封面同步监测。",
                    createdAtMs = now - 90_000L,
                    updatedAtMs = now - 90_000L,
                ),
                ChatMessage(
                    id = "m2",
                    sessionId = "demo-codex-1",
                    agentId = "codex",
                    role = "assistant",
                    reasoning = "检查 ytlrc 与 tlyric 容差匹配，确认 600ms 内一对一对齐。",
                    content = "已完成 `ytlrc` 优先解析、600ms 容差对齐以及旧 SQLite 缓存自动修复，全部 65 个工作区测试通过。",
                    createdAtMs = now - 40_000L,
                    updatedAtMs = now - 40_000L,
                ),
            ),
            diffs = listOf(
                FileDiffRecord(
                    id = "d1",
                    sessionId = "demo-codex-1",
                    agentId = "codex",
                    filePath = "crates/luodesk-music/src/lib.rs",
                    changeType = "modify",
                    addedLines = 48,
                    removedLines = 6,
                    unifiedDiff = "@@ -298,6 +298,9 @@\n+ (\"ytv\", \"-1\".into()),\n+ (\"rv\", \"-1\".into()),\n+ (\"yrv\", \"-1\".into()),",
                    updatedAtMs = now - 40_000L,
                )
            ),
        )
    )
}
