package io.luodesk.tablet.ui.views

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Cable
import androidx.compose.material.icons.rounded.DeviceThermostat
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Memory
import androidx.compose.material.icons.rounded.NorthEast
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.SmartToy
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material.icons.rounded.Storage
import androidx.compose.material.icons.rounded.SwapVert
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import io.luodesk.tablet.protocol.AgentSummary
import io.luodesk.tablet.protocol.ApprovalRequestItem
import io.luodesk.tablet.protocol.MusicControlPayload
import io.luodesk.tablet.protocol.SessionSummary
import io.luodesk.tablet.state.LuoDeskUiState
import io.luodesk.tablet.state.formatBytesRate
import io.luodesk.tablet.state.formatDurationMs
import io.luodesk.tablet.state.formatRelativeAge
import io.luodesk.tablet.ui.components.MusicSourceBadge
import io.luodesk.tablet.ui.components.NeteaseTransportBar
import io.luodesk.tablet.ui.components.WordLyricsStage
import io.luodesk.tablet.ui.glass.GlassStatusPill
import io.luodesk.tablet.ui.glass.LiquidGlassButton
import io.luodesk.tablet.ui.glass.LiquidGlassCard
import io.luodesk.tablet.ui.glass.LocalGlassEnv

@Composable
fun DashboardScreen(
    state: LuoDeskUiState,
    interpolatedPosMs: Long,
    resolveCoverUrl: (String?) -> String?,
    onOpenPairing: () -> Unit,
    onEnableDemo: () -> Unit,
    onEnterMusicStage: () -> Unit,
    onControlMusic: (MusicControlPayload) -> Unit,
    onOpenPlaylist: () -> Unit,
    onOpenWorkbench: (agentId: String, sessionId: String?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val env = LocalGlassEnv.current

    if (!state.isLiveOrDemo) {
        Box(
            modifier = modifier.fillMaxSize().padding(24.dp),
            contentAlignment = Alignment.Center,
        ) {
            LiquidGlassCard(
                modifier = Modifier.widthIn(max = 760.dp).fillMaxWidth(),
                cornerRadius = 32.dp,
            ) {
                Column(
                    modifier = Modifier.padding(34.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    GlassStatusPill(
                        tint = env.theme.accent.copy(alpha = 0.22f),
                        borderColor = env.theme.accent.copy(alpha = 0.50f),
                    ) {
                        Icon(Icons.Rounded.Cable, null, tint = env.theme.accent, modifier = Modifier.size(14.dp))
                        Text("ARM64 原生 Android 16 液态玻璃 · USB / 局域网直连", color = env.textPrimary, fontSize = 12.sp)
                    }
                    Text(
                        text = "LuoDesk 桌面液态玻璃伴侣",
                        color = env.textPrimary,
                        fontSize = 30.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = "专为 13.2 英寸横屏平板打造的纯原生 ARM64 客户端。采用 Android 16 GPU AGSL 光学折射与实时模糊，统一掌控 Codex / Antigravity 双核 Agent 与网易云逐字双语歌词舞台。",
                        color = env.textSecondary,
                        fontSize = 14.5.sp,
                        lineHeight = 22.sp,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        LiquidGlassButton(onClick = onOpenPairing, accent = true) {
                            Icon(Icons.Rounded.Shield, null, tint = Color.White, modifier = Modifier.size(17.dp))
                            Text("立即配对连接桌面端", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        }
                        LiquidGlassButton(onClick = onEnableDemo) {
                            Icon(Icons.Rounded.AutoAwesome, null, tint = env.textPrimary, modifier = Modifier.size(17.dp))
                            Text("开启离线 DEMO 体验", color = env.textPrimary, fontSize = 14.sp)
                        }
                    }
                }
            }
        }
        return
    }

    val music = state.snapshot.music
    val coverUrl = resolveCoverUrl(music.coverUrl)
    val sys = state.snapshot.system
    var dragRatio by remember(music.trackKey) { mutableStateOf<Float?>(null) }
    val displayPosMs = dragRatio?.let { (it * music.durationMs).toLong() } ?: interpolatedPosMs
    val sliderValue = if (music.durationMs > 0L) {
        (displayPosMs.toFloat() / music.durationMs.toFloat()).coerceIn(0f, 1f)
    } else 0f

    Row(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // Left Column (56%): Now Playing + Live Word-by-Word Bilingual Lyrics + NetEase Controls
        LiquidGlassCard(
            modifier = Modifier
                .weight(0.56f)
                .fillMaxHeight(),
            cornerRadius = 28.dp,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 22.dp, vertical = 18.dp),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                // Top row: NetEase Logo + Label & "沉浸歌词舞台"
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    MusicSourceBadge(music = music)
                    LiquidGlassButton(
                        onClick = onEnterMusicStage,
                        horizontalPadding = 12.dp,
                        verticalPadding = 6.dp,
                    ) {
                        Text("沉浸歌词舞台", color = env.textSecondary, fontSize = 12.5.sp)
                        Icon(Icons.Rounded.NorthEast, null, tint = env.textSecondary, modifier = Modifier.size(14.dp))
                    }
                }

                // Middle stage: Left track title + large album art, Right native word-by-word lyrics
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(22.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        modifier = Modifier.width(216.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = music.title.ifBlank { "等待桌面端音频" },
                                color = env.textPrimary,
                                fontSize = 23.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = buildString {
                                    append(music.artist.ifBlank { "连接网易云音乐或系统媒体" })
                                    if (music.album.isNotBlank()) {
                                        append(" · ")
                                        append(music.album)
                                    }
                                },
                                color = env.textSecondary,
                                fontSize = 13.sp,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }

                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .aspectRatio(1f)
                                .clip(RoundedCornerShape(22.dp))
                                .background(Color.White.copy(alpha = 0.08f))
                                .border(1.dp, Color.White.copy(alpha = 0.24f), RoundedCornerShape(22.dp))
                                .clickable(onClick = onEnterMusicStage),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (!coverUrl.isNullOrBlank()) {
                                AsyncImage(
                                    model = coverUrl,
                                    contentDescription = music.album.ifBlank { music.title },
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxSize(),
                                )
                            } else {
                                Icon(
                                    imageVector = Icons.Rounded.Album,
                                    contentDescription = null,
                                    tint = env.textMuted,
                                    modifier = Modifier.size(56.dp),
                                )
                            }
                        }
                    }

                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                    ) {
                        WordLyricsStage(
                            lines = music.lyrics?.lines.orEmpty(),
                            positionMs = displayPosMs,
                            isPlaying = music.isPlaying,
                            showTranslation = true,
                            baseFontSize = 35.sp,
                            translationFontSize = 21.sp,
                            onSeek = { ms -> onControlMusic(MusicControlPayload(action = "seek", positionMs = ms)) },
                            emptyText = if (music.connected) "暂无同步歌词，点击进入沉浸舞台" else "播放音乐后自动匹配网易云逐字歌词",
                        )
                    }
                }

                // Footer: Progress slider + NetEase 3-column Transport Bar
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text(formatDurationMs(displayPosMs), color = env.textMuted, fontSize = 12.sp)
                        Slider(
                            value = sliderValue,
                            onValueChange = { if (music.durationMs > 0L) dragRatio = it },
                            onValueChangeFinished = {
                                val target = dragRatio?.let { (it * music.durationMs).toLong() }
                                dragRatio = null
                                if (target != null && music.durationMs > 0L) {
                                    onControlMusic(MusicControlPayload(action = "seek", positionMs = target))
                                }
                            },
                            modifier = Modifier.weight(1f).height(26.dp),
                            colors = SliderDefaults.colors(
                                thumbColor = Color.White,
                                activeTrackColor = env.theme.accent,
                                inactiveTrackColor = Color.White.copy(alpha = 0.20f),
                            ),
                        )
                        Text(formatDurationMs(music.durationMs), color = env.textMuted, fontSize = 12.sp)
                    }

                    NeteaseTransportBar(
                        music = music,
                        onControl = onControlMusic,
                        onOpenPlaylist = onOpenPlaylist,
                    )
                }
            }
        }

        // Right Column (44%): Dual-Core Agent Cards + 2x3 Hardware Telemetry Card
        Column(
            modifier = Modifier
                .weight(0.44f)
                .fillMaxHeight(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Rounded.SmartToy, null, tint = env.textPrimary, modifier = Modifier.size(18.dp))
                    Text("AI Agent 实时双核", color = env.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                }
                if (state.pendingApprovals.isNotEmpty()) {
                    GlassStatusPill(
                        tint = Color(0x44F59E0B),
                        borderColor = Color(0x99F59E0B),
                    ) {
                        Text("${state.pendingApprovals.size} 条待审批", color = Color(0xFFFDE68A), fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            // Agent cards stack
            Column(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (state.snapshot.agents.isEmpty()) {
                    LiquidGlassCard(modifier = Modifier.weight(1f).fillMaxWidth(), cornerRadius = 24.dp) {
                        Box(Modifier.fillMaxSize().padding(20.dp), contentAlignment = Alignment.Center) {
                            Text("当前主机暂未注册活跃 Agent", color = env.textMuted, fontSize = 13.5.sp)
                        }
                    }
                } else {
                    state.snapshot.agents.take(2).forEach { agent ->
                        AgentDashboardCard(
                            agent = agent,
                            sessions = state.snapshot.sessions,
                            pendingApprovals = state.pendingApprovals,
                            onOpenWorkbench = onOpenWorkbench,
                            modifier = Modifier.weight(1f).fillMaxWidth(),
                        )
                    }
                }
            }

            // 2x3 Hardware Telemetry Card
            LiquidGlassCard(
                modifier = Modifier.fillMaxWidth(),
                cornerRadius = 24.dp,
            ) {
                val memUsedG = String.format("%.1f", sys.memoryUsedMb / 1024.0)
                val memTotalG = String.format("%.0f", sys.memoryTotalMb / 1024.0)
                Column(
                    modifier = Modifier.padding(horizontal = 18.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        TelemetryCell(Icons.Rounded.Memory, "CPU", "${sys.cpuUsagePercent.toInt()}%", Modifier.weight(1f))
                        TelemetryCell(
                            Icons.Rounded.DeviceThermostat,
                            "CPU温度",
                            sys.cpuTempCelsius?.let { "${it.toInt()}°C" } ?: "--",
                            Modifier.weight(1f),
                        )
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        TelemetryCell(
                            Icons.Rounded.Speed,
                            "GPU",
                            sys.gpuUsagePercent?.let { "${it.toInt()}%" } ?: "--",
                            Modifier.weight(1f),
                        )
                        TelemetryCell(
                            Icons.Rounded.DeviceThermostat,
                            "GPU温度",
                            sys.gpuTempCelsius?.let { "${it.toInt()}°C" } ?: "--",
                            Modifier.weight(1f),
                        )
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        TelemetryCell(Icons.Rounded.Storage, "RAM", "$memUsedG / ${memTotalG}G", Modifier.weight(1f))
                        TelemetryCell(
                            Icons.Rounded.SwapVert,
                            "NET",
                            "↓ ${formatBytesRate(sys.netRxBytesPerSec)}  ↑ ${formatBytesRate(sys.netTxBytesPerSec)}",
                            Modifier.weight(1f),
                            compactValue = true,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun AgentDashboardCard(
    agent: AgentSummary,
    sessions: List<SessionSummary>,
    pendingApprovals: List<ApprovalRequestItem>,
    onOpenWorkbench: (String, String?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val env = LocalGlassEnv.current
    val agentSessions = remember(agent.id, sessions, pendingApprovals) {
        val apprBySession = pendingApprovals.filter { it.agentId == agent.id }.associateBy { it.sessionId }
        sessions.filter { it.agentId == agent.id }
            .sortedWith(
                compareByDescending<SessionSummary> { apprBySession.containsKey(it.id) || it.pendingApprovalCount > 0 }
                    .thenByDescending { it.workState == "working" }
                    .thenByDescending { it.updatedAtMs }
            )
            .take(4)
    }
    val statusColor = when (agent.workState) {
        "working" -> env.theme.accent
        "waiting_approval" -> Color(0xFFF59E0B)
        "failed" -> Color(0xFFEF4444)
        else -> Color(0xFF94A3B8)
    }
    val statusText = when (agent.workState) {
        "working" -> "执行中"
        "waiting_approval" -> "待审批"
        "completed" -> "已完成"
        "failed" -> "异常"
        else -> "待命"
    }

    LiquidGlassCard(
        modifier = modifier,
        cornerRadius = 24.dp,
        borderColor = if (agent.pendingApprovalCount > 0) Color(0x99F59E0B) else null,
    ) {
        Column(
            modifier = Modifier.fillMaxSize().padding(horizontal = 15.dp, vertical = 11.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(Modifier.size(9.dp).clip(CircleShape).background(statusColor))
                    Column {
                        Text(agent.displayName, color = env.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                        val total = maxOf(agent.activeSessionCount, sessions.count { it.agentId == agent.id })
                        Text(
                            text = "$total 会话 · ${if (agent.capabilities.sendMessage) "双向控制" else "只读观测"}${if (agent.capabilities.approvals) " · 支持审批" else ""}",
                            color = env.textMuted,
                            fontSize = 11.5.sp,
                        )
                    }
                }
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    GlassStatusPill(tint = statusColor.copy(alpha = 0.22f), borderColor = statusColor.copy(alpha = 0.45f)) {
                        Text(statusText, color = env.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                    }
                    LiquidGlassButton(
                        onClick = { onOpenWorkbench(agent.id, agentSessions.firstOrNull()?.id) },
                        horizontalPadding = 10.dp,
                        verticalPadding = 5.dp,
                    ) {
                        Text("工作台", color = env.textPrimary, fontSize = 11.5.sp)
                        Icon(Icons.Rounded.NorthEast, null, tint = env.textSecondary, modifier = Modifier.size(12.dp))
                    }
                }
            }

            Column(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                if (agentSessions.isEmpty()) {
                    Text("暂无最近运行任务，点击右上角进入工作台", color = env.textMuted, fontSize = 12.sp)
                } else {
                    agentSessions.forEach { s ->
                        val isAppr = s.pendingApprovalCount > 0 || pendingApprovals.any { it.sessionId == s.id }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(1f, fill = false)
                                .clip(RoundedCornerShape(10.dp))
                                .background(
                                    if (isAppr) Color(0x33F59E0B) else Color.White.copy(alpha = 0.06f)
                                )
                                .border(
                                    1.dp,
                                    if (isAppr) Color(0x88F59E0B) else Color.White.copy(alpha = 0.10f),
                                    RoundedCornerShape(10.dp),
                                )
                                .clickable { onOpenWorkbench(agent.id, s.id) }
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Box(
                                Modifier.size(6.dp).clip(CircleShape).background(
                                    if (isAppr) Color(0xFFF59E0B) else if (s.workState == "working") env.theme.accent else Color(0xFF94A3B8)
                                )
                            )
                            if (!s.projectName.isNullOrBlank()) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(6.dp))
                                        .background(Color.White.copy(alpha = 0.10f))
                                        .padding(horizontal = 6.dp, vertical = 2.dp),
                                ) {
                                    Icon(Icons.Rounded.Folder, null, tint = env.textMuted, modifier = Modifier.size(11.dp))
                                    Text(s.projectName, color = env.textSecondary, fontSize = 10.5.sp, maxLines = 1)
                                }
                            }
                            Text(
                                text = s.title,
                                color = env.textPrimary,
                                fontSize = 12.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                text = if (isAppr) "待审批" else formatRelativeAge(s.updatedAtMs),
                                color = if (isAppr) Color(0xFFFDE68A) else env.textMuted,
                                fontSize = 11.sp,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TelemetryCell(
    icon: ImageVector,
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    compactValue: Boolean = false,
) {
    val env = LocalGlassEnv.current
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Icon(icon, null, tint = env.textMuted, modifier = Modifier.size(13.dp))
            Text(label, color = env.textMuted, fontSize = 11.5.sp)
        }
        Text(
            text = value,
            color = env.textPrimary,
            fontSize = if (compactValue) 13.5.sp else 17.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
