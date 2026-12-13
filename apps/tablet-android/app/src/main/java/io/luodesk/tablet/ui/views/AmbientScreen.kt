package io.luodesk.tablet.ui.views

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.BatteryChargingFull
import androidx.compose.material.icons.rounded.CalendarToday
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.luodesk.tablet.protocol.MusicControlPayload
import io.luodesk.tablet.state.LuoDeskUiState
import io.luodesk.tablet.ui.components.NeteaseCloudMusicLogo
import io.luodesk.tablet.ui.glass.GlassStatusPill
import io.luodesk.tablet.ui.glass.LiquidGlassButton
import io.luodesk.tablet.ui.glass.LiquidGlassCapsule
import io.luodesk.tablet.ui.glass.LiquidGlassIconButton
import io.luodesk.tablet.ui.glass.LocalGlassEnv
import io.luodesk.tablet.ui.glass.VisualQuality
import kotlinx.coroutines.delay
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun AmbientScreen(
    state: LuoDeskUiState,
    onPickGlobalWallpaper: () -> Unit,
    onClearGlobalWallpaper: () -> Unit,
    onToggleNightDim: () -> Unit,
    onToggleEco: () -> Unit,
    onControlMusic: (MusicControlPayload) -> Unit,
    onEnterMusicStage: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val env = LocalGlassEnv.current
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var showDate by remember { mutableStateOf(true) }
    var shiftStep by remember { mutableIntStateOf(0) }

    LaunchedEffect(Unit) {
        while (true) {
            nowMs = System.currentTimeMillis()
            delay(1000)
        }
    }
    // Burn-in protection micro-shift every 45 seconds
    LaunchedEffect(Unit) {
        while (true) {
            delay(45_000)
            shiftStep = (shiftStep + 1) % 5
        }
    }

    val shifts = remember {
        listOf(0 to 0, 8 to -5, -7 to 6, 5 to 8, -9 to -4)
    }
    val (tx, ty) = shifts[shiftStep]
    val animX by animateDpAsState(tx.dp, tween(4000), label = "burnX")
    val animY by animateDpAsState(ty.dp, tween(4000), label = "burnY")

    val date = remember(nowMs / 1000L, state.clockOffsetMs) { Date(nowMs + state.clockOffsetMs) }
    val timeStr = remember(date) { SimpleDateFormat("HH:mm", Locale.CHINA).format(date) }
    val dateStr = remember(date) { SimpleDateFormat("yyyy年M月d日 EEEE", Locale.CHINA).format(date) }
    val music = state.snapshot.music

    Box(modifier = modifier.fillMaxSize()) {
        // Center Oversized Clock + Breathing Agent Strip
        Column(
            modifier = Modifier
                .align(Alignment.Center)
                .offset(x = animX, y = animY - 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                text = timeStr,
                color = Color.White,
                fontSize = 136.sp,
                fontWeight = FontWeight.ExtraLight,
                letterSpacing = (-4).sp,
            )
            if (showDate) {
                Text(
                    text = dateStr,
                    color = env.textSecondary,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Normal,
                )
            }

            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (state.snapshot.agents.isEmpty()) {
                    GlassStatusPill {
                        Text("桌面静谧伴随", color = env.textSecondary, fontSize = 12.5.sp)
                    }
                } else {
                    state.snapshot.agents.forEach { agent ->
                        val dotColor = when (agent.workState) {
                            "working" -> env.theme.accent
                            "waiting_approval" -> Color(0xFFF59E0B)
                            else -> Color(0xFF94A3B8)
                        }
                        val label = when (agent.workState) {
                            "working" -> "呼吸运行中"
                            "waiting_approval" -> "等待审批"
                            else -> "静默待命"
                        }
                        LiquidGlassCapsule(tint = dotColor.copy(alpha = 0.18f), borderColor = dotColor.copy(alpha = 0.42f)) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Box(Modifier.size(7.dp).clip(CircleShape).background(dotColor))
                                Text("${agent.displayName} · $label", color = env.textPrimary, fontSize = 12.5.sp)
                            }
                        }
                    }
                }
            }
        }

        // Bottom Floating Music Mini-Capsule + Quick Global Wallpaper / Ambient Controls
        Row(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 18.dp, start = 20.dp, end = 20.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (music.connected && music.title.isNotBlank()) {
                LiquidGlassCapsule {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (music.isNetease) {
                            NeteaseCloudMusicLogo(size = 20.dp)
                        } else {
                            Icon(Icons.Rounded.Album, null, tint = env.textSecondary, modifier = Modifier.size(18.dp))
                        }
                        Column(
                            modifier = Modifier.clickable(onClick = onEnterMusicStage),
                        ) {
                            Text(music.title, color = env.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(music.artist, color = env.textMuted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        LiquidGlassIconButton(
                            onClick = { onControlMusic(MusicControlPayload(action = "toggle")) },
                            size = 34.dp,
                        ) {
                            Icon(
                                imageVector = if (music.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                contentDescription = if (music.isPlaying) "暂停" else "播放",
                                tint = env.textPrimary,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
            }

            LiquidGlassCapsule {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    LiquidGlassButton(onClick = onPickGlobalWallpaper, horizontalPadding = 11.dp, verticalPadding = 6.dp) {
                        Icon(Icons.Rounded.PhotoLibrary, null, tint = env.textPrimary, modifier = Modifier.size(15.dp))
                        Text("全局壁纸", color = env.textPrimary, fontSize = 12.sp)
                    }
                    if (state.customWallpaper != null) {
                        LiquidGlassIconButton(onClick = onClearGlobalWallpaper, size = 32.dp) {
                            Icon(Icons.Rounded.DeleteOutline, "移除自定义壁纸", tint = env.textSecondary, modifier = Modifier.size(16.dp))
                        }
                    }
                    LiquidGlassButton(onClick = { showDate = !showDate }, accent = showDate, horizontalPadding = 10.dp, verticalPadding = 6.dp) {
                        Icon(Icons.Rounded.CalendarToday, null, tint = Color.White, modifier = Modifier.size(14.dp))
                        Text("日期", color = Color.White, fontSize = 12.sp)
                    }
                    LiquidGlassButton(onClick = onToggleNightDim, accent = state.nightDim, horizontalPadding = 10.dp, verticalPadding = 6.dp) {
                        Icon(Icons.Rounded.DarkMode, null, tint = Color.White, modifier = Modifier.size(14.dp))
                        Text("夜间", color = Color.White, fontSize = 12.sp)
                    }
                    LiquidGlassButton(
                        onClick = onToggleEco,
                        accent = state.quality == VisualQuality.ECO,
                        horizontalPadding = 10.dp,
                        verticalPadding = 6.dp,
                    ) {
                        Icon(Icons.Rounded.BatteryChargingFull, null, tint = Color.White, modifier = Modifier.size(14.dp))
                        Text(if (state.quality == VisualQuality.ECO) "省电中" else "低功耗", color = Color.White, fontSize = 12.sp)
                    }
                }
            }
        }
    }
}
