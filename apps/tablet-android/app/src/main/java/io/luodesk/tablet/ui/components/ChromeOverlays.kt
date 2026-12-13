package io.luodesk.tablet.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Cable
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.FullscreenExit
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.LinkOff
import androidx.compose.material.icons.rounded.Memory
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material.icons.rounded.WbSunny
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.luodesk.tablet.network.WsStatus
import io.luodesk.tablet.protocol.ApprovalRequestItem
import io.luodesk.tablet.state.AppTab
import io.luodesk.tablet.state.CompletionNotice
import io.luodesk.tablet.state.LuoDeskUiState
import io.luodesk.tablet.ui.glass.GlassStatusPill
import io.luodesk.tablet.ui.glass.LiquidGlassButton
import io.luodesk.tablet.ui.glass.LiquidGlassCapsule
import io.luodesk.tablet.ui.glass.LiquidGlassCard
import io.luodesk.tablet.ui.glass.LiquidGlassIconButton
import io.luodesk.tablet.ui.glass.LocalGlassEnv
import io.luodesk.tablet.ui.glass.ThemeId
import io.luodesk.tablet.ui.glass.VisualQuality
import io.luodesk.tablet.ui.glass.WallpaperMode
import kotlinx.coroutines.delay
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun TopStatusBar(
    state: LuoDeskUiState,
    onOpenPairing: () -> Unit,
    onToggleKeepAwake: () -> Unit,
    onToggleFullscreen: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val env = LocalGlassEnv.current
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            nowMs = System.currentTimeMillis()
            delay(1000)
        }
    }
    val date = remember(nowMs / 1000L, state.clockOffsetMs) { Date(nowMs + state.clockOffsetMs) }
    val timeText = remember(date) { SimpleDateFormat("HH:mm", Locale.CHINA).format(date) }
    val dateText = remember(date) { SimpleDateFormat("M月d日EEE", Locale.CHINA).format(date) }

    val (connLabel, connColor) = when {
        state.demoMode -> "DEMO 演示模式" to Color(0xFFFBBF24)
        state.wsStatus == WsStatus.CONNECTED -> {
            val isUsb = state.serverBaseUrl.contains("127.0.0.1") || state.serverBaseUrl.contains("localhost")
            (if (isUsb) "USB 有线直连" else "局域网已连接") to Color(0xFF34D399)
        }
        state.wsStatus == WsStatus.CONNECTING || state.wsStatus == WsStatus.RECONNECTING ->
            "连接桌面端中…" to Color(0xFF60A5FA)
        else -> "未配对连接" to Color(0xFFF87171)
    }

    val sys = state.snapshot.system
    val ramPct = if (sys.memoryTotalMb > 0.0) ((sys.memoryUsedMb / sys.memoryTotalMb) * 100.0).toInt() else 0

    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Left: Clock + Date + Transport pill
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = timeText,
                color = env.textPrimary,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = dateText,
                color = env.textSecondary,
                fontSize = 13.sp,
            )
            LiquidGlassCapsule(
                tint = connColor.copy(alpha = 0.20f),
                borderColor = connColor.copy(alpha = 0.48f),
                modifier = Modifier.clickable(onClick = onOpenPairing),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Cable,
                        contentDescription = null,
                        tint = connColor,
                        modifier = Modifier.size(14.dp),
                    )
                    Text(
                        text = connLabel,
                        color = env.textPrimary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }
        }

        // Right: Telemetry + Keep-Awake + Fullscreen + Settings
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (state.isLiveOrDemo) {
                LiquidGlassCapsule {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Memory,
                            contentDescription = null,
                            tint = env.textMuted,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = "CPU ${sys.cpuUsagePercent.toInt()}%  ·  RAM $ramPct%  ·  RSS ${sys.serverRssMb.toInt()}MB",
                            color = env.textSecondary,
                            fontSize = 12.sp,
                        )
                    }
                }
            }

            LiquidGlassButton(
                onClick = onToggleKeepAwake,
                accent = state.keepScreenOn,
                horizontalPadding = 12.dp,
                verticalPadding = 6.dp,
            ) {
                Icon(
                    imageVector = Icons.Rounded.WbSunny,
                    contentDescription = null,
                    tint = if (state.keepScreenOn) env.theme.accent else env.textMuted,
                    modifier = Modifier.size(15.dp),
                )
                Text(
                    text = if (state.keepScreenOn) "常亮中" else "常亮",
                    color = env.textPrimary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                )
            }

            LiquidGlassIconButton(onClick = onToggleFullscreen, size = 34.dp) {
                Icon(
                    imageVector = if (state.immersiveFullscreen) Icons.Rounded.FullscreenExit else Icons.Rounded.Fullscreen,
                    contentDescription = "沉浸全屏",
                    tint = env.textPrimary,
                    modifier = Modifier.size(18.dp),
                )
            }

            LiquidGlassIconButton(onClick = onOpenSettings, size = 34.dp) {
                Icon(
                    imageVector = Icons.Rounded.Settings,
                    contentDescription = "全局设置与壁纸",
                    tint = env.textPrimary,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
    }
}

@Composable
fun FloatingNavDock(
    activeTab: AppTab,
    pendingApprovalCount: Int,
    onSelectTab: (AppTab) -> Unit,
    modifier: Modifier = Modifier,
) {
    val env = LocalGlassEnv.current
    LiquidGlassCapsule(
        modifier = modifier,
        tint = env.surfaceTintElevated,
        refractionHeight = 14.dp,
        refractionAmount = 28.dp,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            AppTab.entries.forEach { tab ->
                val selected = tab == activeTab
                val icon = when (tab) {
                    AppTab.DASHBOARD -> Icons.Rounded.Dashboard
                    AppTab.WORKBENCH -> Icons.Rounded.Terminal
                    AppTab.MUSIC -> Icons.Rounded.MusicNote
                    AppTab.AMBIENT -> Icons.Rounded.AutoAwesome
                }
                Row(
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(
                            if (selected) env.theme.accent.copy(alpha = 0.28f) else Color.Transparent
                        )
                        .border(
                            1.dp,
                            if (selected) env.theme.accent.copy(alpha = 0.56f) else Color.Transparent,
                            CircleShape,
                        )
                        .clickable { onSelectTab(tab) }
                        .padding(horizontal = 16.dp, vertical = 9.dp),
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = tab.label,
                        tint = if (selected) Color.White else env.textSecondary,
                        modifier = Modifier.size(17.dp),
                    )
                    Text(
                        text = tab.label,
                        color = if (selected) Color.White else env.textSecondary,
                        fontSize = 13.5.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                    )
                    if (tab == AppTab.WORKBENCH && pendingApprovalCount > 0) {
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(Color(0xFFF59E0B))
                                .padding(horizontal = 6.dp, vertical = 1.dp)
                        ) {
                            Text(
                                text = pendingApprovalCount.toString(),
                                color = Color(0xFF1F1202),
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsGlassSheet(
    open: Boolean,
    state: LuoDeskUiState,
    onClose: () -> Unit,
    onPickWallpaper: () -> Unit,
    onClearWallpaper: () -> Unit,
    onSelectWallpaperMode: (WallpaperMode) -> Unit,
    onSelectTheme: (ThemeId) -> Unit,
    onSelectQuality: (VisualQuality) -> Unit,
    onToggleKeepAwake: () -> Unit,
    onToggleNightDim: (Boolean) -> Unit,
) {
    val env = LocalGlassEnv.current
    AnimatedVisibility(
        visible = open,
        enter = fadeIn(),
        exit = fadeOut(),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0x52040B16))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = onClose,
                ),
            contentAlignment = Alignment.Center,
        ) {
            LiquidGlassCard(
                modifier = Modifier
                    .widthIn(max = 760.dp)
                    .fillMaxWidth(0.82f)
                    .fillMaxHeight(0.86f)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    ),
                cornerRadius = 28.dp,
                tint = env.surfaceTintPopover,
                blurRadius = 32.dp,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(22.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text(
                                text = "Liquid Glass 全局视觉与壁纸设置",
                                color = env.textPrimary,
                                fontSize = 19.sp,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                text = "Android 16 原生 AGSL GPU 折射引擎 · 全局壁纸对所有页面生效",
                                color = env.textMuted,
                                fontSize = 12.5.sp,
                            )
                        }
                        LiquidGlassIconButton(onClick = onClose, size = 36.dp) {
                            Icon(Icons.Rounded.Close, "关闭设置", tint = env.textPrimary)
                        }
                    }

                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(18.dp),
                    ) {
                        // 1. Global Wallpaper Section
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("全局壁纸设置（仪表盘 / 工作台 / 音乐舞台 / 氛围模式通用）", color = env.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                WallpaperMode.entries.forEach { mode ->
                                    val active = state.wallpaperMode == mode &&
                                        (mode != WallpaperMode.CUSTOM || state.customWallpaper != null)
                                    val shape = RoundedCornerShape(16.dp)
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(shape)
                                            .background(
                                                if (active) env.theme.accent.copy(alpha = 0.22f)
                                                else Color.White.copy(alpha = 0.06f)
                                            )
                                            .border(
                                                1.dp,
                                                if (active) env.theme.accent.copy(alpha = 0.56f)
                                                else Color.White.copy(alpha = 0.14f),
                                                shape,
                                            )
                                            .clickable {
                                                if (mode == WallpaperMode.CUSTOM && state.customWallpaper == null) {
                                                    onPickWallpaper()
                                                } else {
                                                    onSelectWallpaperMode(mode)
                                                }
                                            }
                                            .padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Text(mode.label, color = env.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                                        Text(
                                            text = when (mode) {
                                                WallpaperMode.CUSTOM -> state.customWallpaper?.name ?: "从平板相册选择图片或视频"
                                                WallpaperMode.DEFAULT -> "原创多色静谧光谱（低功耗无动画）"
                                                WallpaperMode.DYNAMIC -> "原生 AGSL 120fps 流体光场"
                                            },
                                            color = env.textMuted,
                                            fontSize = 11.5.sp,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }

                            Row(
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                LiquidGlassButton(onClick = onPickWallpaper, accent = true) {
                                    Icon(Icons.Rounded.PhotoLibrary, null, tint = Color.White, modifier = Modifier.size(16.dp))
                                    Text(
                                        text = if (state.customWallpaper != null) "更换全局图片 / 视频壁纸" else "从平板选择图片 / 视频",
                                        color = Color.White,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                }
                                if (state.customWallpaper != null) {
                                    LiquidGlassButton(onClick = onClearWallpaper) {
                                        Icon(Icons.Rounded.DeleteOutline, null, tint = env.textSecondary, modifier = Modifier.size(16.dp))
                                        Text("恢复默认", color = env.textSecondary, fontSize = 13.sp)
                                    }
                                }
                            }
                        }

                        // 2. 6 Liquid Glass Theme Palettes
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("六大液态玻璃光谱主题", color = env.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                ThemeId.entries.forEach { t ->
                                    val selected = t == state.theme
                                    val shape = RoundedCornerShape(16.dp)
                                    Row(
                                        modifier = Modifier
                                            .width(216.dp)
                                            .clip(shape)
                                            .background(
                                                if (selected) t.accent.copy(alpha = 0.22f)
                                                else Color.White.copy(alpha = 0.06f)
                                            )
                                            .border(
                                                1.dp,
                                                if (selected) t.accent.copy(alpha = 0.65f)
                                                else Color.White.copy(alpha = 0.14f),
                                                shape,
                                            )
                                            .clickable { onSelectTheme(t) }
                                            .padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(28.dp)
                                                .clip(CircleShape)
                                                .background(t.orbPrimary)
                                                .border(2.dp, t.orbSecondary, CircleShape)
                                        )
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(t.displayName, color = env.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                            Text(t.subtitle, color = env.textMuted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                        if (selected) {
                                            Icon(Icons.Rounded.Check, null, tint = t.accent, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                        }

                        // 3. Optical Quality Tiers
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("GPU 光学渲染质量档位", color = env.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                VisualQuality.entries.forEach { q ->
                                    val active = q == state.quality
                                    val shape = RoundedCornerShape(16.dp)
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(shape)
                                            .background(
                                                if (active) env.theme.accent.copy(alpha = 0.22f)
                                                else Color.White.copy(alpha = 0.06f)
                                            )
                                            .border(
                                                1.dp,
                                                if (active) env.theme.accent.copy(alpha = 0.56f)
                                                else Color.White.copy(alpha = 0.14f),
                                                shape,
                                            )
                                            .clickable { onSelectQuality(q) }
                                            .padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Text(q.label, color = env.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                                        Text(q.description, color = env.textMuted, fontSize = 11.sp, lineHeight = 15.sp)
                                    }
                                }
                            }
                        }

                        // 4. Switches
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            SettingToggleRow(
                                title = "屏幕常亮 (Keep Screen On)",
                                subtitle = "保持平板桌面常驻不自动息屏",
                                checked = state.keepScreenOn,
                                onCheckedChange = { onToggleKeepAwake() },
                            )
                            SettingToggleRow(
                                title = "夜间柔和降暗蒙版",
                                subtitle = "夜间桌搭时降低整体亮度对比，更护眼",
                                checked = state.nightDim,
                                onCheckedChange = onToggleNightDim,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    val env = LocalGlassEnv.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White.copy(alpha = 0.05f))
            .border(1.dp, Color.White.copy(alpha = 0.12f), RoundedCornerShape(16.dp))
            .padding(horizontal = 14.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(title, color = env.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
            Text(subtitle, color = env.textMuted, fontSize = 11.5.sp)
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = env.theme.accent,
            ),
        )
    }
}

@Composable
fun PairingGlassDialog(
    open: Boolean,
    state: LuoDeskUiState,
    onClose: () -> Unit,
    onPair: (serverUrl: String, code: String, deviceName: String, onResult: (Result<Unit>) -> Unit) -> Unit,
    onEnableDemo: () -> Unit,
    onDisconnect: () -> Unit,
) {
    val env = LocalGlassEnv.current
    var serverUrl by remember(open, state.serverBaseUrl) { mutableStateOf(state.serverBaseUrl) }
    var code by remember(open) { mutableStateOf("") }
    var deviceName by remember(open) { mutableStateOf("OPD2413 平板原生端") }
    var busy by remember { mutableStateOf(false) }
    var errorText by remember { mutableStateOf<String?>(null) }

    AnimatedVisibility(visible = open, enter = fadeIn(), exit = fadeOut()) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0x52040B16))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = onClose,
                ),
            contentAlignment = Alignment.Center,
        ) {
            LiquidGlassCard(
                modifier = Modifier
                    .widthIn(max = 560.dp)
                    .fillMaxWidth(0.86f)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    ),
                cornerRadius = 28.dp,
                tint = env.surfaceTintPopover,
                blurRadius = 32.dp,
            ) {
                Column(
                    modifier = Modifier.padding(22.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text("连接 LuoDesk Windows 桌面端", color = env.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                            Text("支持 USB ADB 直连（127.0.0.1:17890）或局域网 IP", color = env.textMuted, fontSize = 12.sp)
                        }
                        LiquidGlassIconButton(onClick = onClose, size = 34.dp) {
                            Icon(Icons.Rounded.Close, "关闭", tint = env.textPrimary)
                        }
                    }

                    GlassInputField(label = "桌面端地址", value = serverUrl, onValueChange = { serverUrl = it }, placeholder = "http://127.0.0.1:17890")
                    GlassInputField(label = "6 位配对码 / 配对令牌", value = code, onValueChange = { code = it }, placeholder = "输入桌面端显示的 6 位数字配对码")
                    GlassInputField(label = "设备名称", value = deviceName, onValueChange = { deviceName = it }, placeholder = "LuoDesk Tablet")

                    if (errorText != null) {
                        Text(errorText!!, color = Color(0xFFFCA5A5), fontSize = 12.5.sp)
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        LiquidGlassButton(
                            onClick = {
                                if (code.isBlank()) {
                                    errorText = "请输入 6 位配对码"
                                    return@LiquidGlassButton
                                }
                                busy = true
                                errorText = null
                                onPair(serverUrl, code, deviceName) { res ->
                                    busy = false
                                    res.onFailure { errorText = it.message ?: "配对失败" }
                                }
                            },
                            enabled = !busy,
                            accent = true,
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(if (busy) "正在配对…" else "立即配对连接", color = Color.White, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                        }

                        LiquidGlassButton(onClick = onEnableDemo) {
                            Text("离线 DEMO 体验", color = env.textPrimary, fontSize = 13.sp)
                        }
                    }

                    if (!state.deviceToken.isNullOrBlank()) {
                        LiquidGlassButton(onClick = onDisconnect, modifier = Modifier.fillMaxWidth()) {
                            Icon(Icons.Rounded.LinkOff, null, tint = Color(0xFFFCA5A5), modifier = Modifier.size(16.dp))
                            Text("断开并取消当前设备配对", color = Color(0xFFFCA5A5), fontSize = 13.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun GlassInputField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
) {
    val env = LocalGlassEnv.current
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(label, color = env.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(Color.White.copy(alpha = 0.09f))
                .border(1.dp, Color.White.copy(alpha = 0.20f), RoundedCornerShape(14.dp))
                .padding(horizontal = 14.dp, vertical = 11.dp),
        ) {
            if (value.isEmpty()) {
                Text(placeholder, color = env.textMuted, fontSize = 13.5.sp)
            }
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                textStyle = TextStyle(color = env.textPrimary, fontSize = 13.5.sp),
                cursorBrush = SolidColor(env.theme.accent),
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
fun ApprovalAndToastOverlay(
    pendingApproval: ApprovalRequestItem?,
    completionNotices: List<CompletionNotice>,
    toastMessage: String?,
    onResolveApproval: (ApprovalRequestItem, String) -> Unit,
    onDismissNotice: (String) -> Unit,
    onClearToast: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val env = LocalGlassEnv.current
    LaunchedEffect(toastMessage) {
        if (toastMessage != null) {
            delay(3200)
            onClearToast()
        }
    }

    Column(
        modifier = modifier
            .padding(top = 64.dp, end = 22.dp),
        horizontalAlignment = Alignment.End,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        AnimatedVisibility(visible = toastMessage != null, enter = fadeIn() + scaleIn(), exit = fadeOut() + scaleOut()) {
            toastMessage?.let { msg ->
                LiquidGlassCapsule(
                    tint = Color(0xB80E223A),
                    borderColor = env.theme.accent.copy(alpha = 0.55f),
                ) {
                    Text(
                        text = msg,
                        color = Color.White,
                        fontSize = 13.sp,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp),
                    )
                }
            }
        }

        AnimatedVisibility(visible = pendingApproval != null, enter = fadeIn() + scaleIn(), exit = fadeOut() + scaleOut()) {
            pendingApproval?.let { appr ->
                LiquidGlassCard(
                    modifier = Modifier.width(400.dp),
                    cornerRadius = 22.dp,
                    tint = Color(0xAA2B1B08),
                    borderColor = Color(0x99F59E0B),
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(Icons.Rounded.Shield, null, tint = Color(0xFFFBBF24), modifier = Modifier.size(18.dp))
                            Text("高危操作审批 · ${appr.agentId}", color = Color(0xFFFDE68A), fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }
                        Text(appr.title, color = Color.White, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                        if (appr.description.isNotBlank()) {
                            Text(appr.description, color = Color(0xCCE5F0FF), fontSize = 12.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
                        }
                        if (!appr.command.isNullOrBlank()) {
                            Text(
                                text = appr.command,
                                color = Color(0xFF93C5FD),
                                fontFamily = FontFamily.Monospace,
                                fontSize = 11.5.sp,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0x66000000))
                                    .padding(8.dp),
                                maxLines = 3,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            LiquidGlassButton(
                                onClick = { onResolveApproval(appr, "deny") },
                                tint = Color(0x44EF4444),
                                modifier = Modifier.weight(1f),
                            ) {
                                Text("拒绝", color = Color(0xFFFECACA), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            }
                            LiquidGlassButton(
                                onClick = { onResolveApproval(appr, "approve") },
                                tint = Color(0x5510B981),
                                modifier = Modifier.weight(1f),
                            ) {
                                Text("批准执行", color = Color(0xFFD1FAE5), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            }
        }

        completionNotices.take(2).forEach { notice ->
            LiquidGlassCard(
                modifier = Modifier.width(360.dp),
                cornerRadius = 18.dp,
                tint = Color(0x990A2E25),
                borderColor = Color(0x8834D399),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("${notice.agentId} 任务完成", color = Color(0xFF6EE7B7), fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        Text(notice.summary, color = Color.White, fontSize = 12.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                    LiquidGlassIconButton(onClick = { onDismissNotice(notice.id) }, size = 28.dp) {
                        Icon(Icons.Rounded.Close, "关闭通知", tint = Color.White, modifier = Modifier.size(14.dp))
                    }
                }
            }
        }
    }
}
