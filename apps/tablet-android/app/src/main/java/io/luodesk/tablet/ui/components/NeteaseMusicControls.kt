package io.luodesk.tablet.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.FormatListBulleted
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.material.icons.rounded.RepeatOne
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import io.luodesk.tablet.protocol.MusicControlPayload
import io.luodesk.tablet.protocol.MusicPlayMode
import io.luodesk.tablet.protocol.MusicPlaylistResponse
import io.luodesk.tablet.protocol.MusicState
import io.luodesk.tablet.state.formatDurationMs
import io.luodesk.tablet.ui.glass.GlassStatusPill
import io.luodesk.tablet.ui.glass.LiquidGlassCard
import io.luodesk.tablet.ui.glass.LiquidGlassIconButton
import io.luodesk.tablet.ui.glass.LocalGlassEnv
import kotlinx.coroutines.launch

/**
 * Crisp native Compose Canvas rendering of the iconic NetEase Cloud Music red swirl logo.
 */
@Composable
fun NeteaseCloudMusicLogo(
    size: Dp = 20.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val r = this.size.minDimension / 2f
        val center = Offset(this.size.width / 2f, this.size.height / 2f)
        drawCircle(
            brush = Brush.linearGradient(
                colors = listOf(Color(0xFFFF2A42), Color(0xFFC20C0C)),
                start = Offset(0f, 0f),
                end = Offset(this.size.width, this.size.height),
            ),
            radius = r,
            center = center,
        )
        drawCircle(
            color = Color.White.copy(alpha = 0.30f),
            radius = r - 0.8f,
            center = center,
            style = Stroke(width = 1.2f),
        )
        // Iconic treble-swirl glyph drawn cleanly with vector strokes
        val s = this.size.minDimension / 32f
        drawArc(
            color = Color.White,
            startAngle = -55f,
            sweepAngle = 295f,
            useCenter = false,
            topLeft = Offset(center.x - 7.8f * s, center.y - 5.2f * s),
            size = androidx.compose.ui.geometry.Size(15.6f * s, 15.6f * s),
            style = Stroke(width = 2.6f * s, cap = StrokeCap.Round),
        )
        drawLine(
            color = Color.White,
            start = Offset(center.x + 1.2f * s, center.y - 8.2f * s),
            end = Offset(center.x + 2.6f * s, center.y + 3.4f * s),
            strokeWidth = 2.4f * s,
            cap = StrokeCap.Round,
        )
        drawArc(
            color = Color.White,
            startAngle = -140f,
            sweepAngle = 155f,
            useCenter = false,
            topLeft = Offset(center.x + 0.5f * s, center.y - 9.4f * s),
            size = androidx.compose.ui.geometry.Size(6.2f * s, 5.2f * s),
            style = Stroke(width = 2.3f * s, cap = StrokeCap.Round),
        )
        drawCircle(
            color = Color.White,
            radius = 2.2f * s,
            center = Offset(center.x + 0.6f * s, center.y + 3.2f * s),
        )
    }
}

@Composable
fun MusicSourceBadge(
    music: MusicState,
    compact: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val env = LocalGlassEnv.current
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(if (compact) 6.dp else 8.dp),
    ) {
        if (music.isNetease) {
            NeteaseCloudMusicLogo(size = if (compact) 17.dp else 20.dp)
            Text(
                text = "网易云音乐",
                color = env.textPrimary,
                fontSize = if (compact) 13.sp else 14.sp,
                fontWeight = FontWeight.SemiBold,
            )
        } else {
            Icon(
                imageVector = Icons.Rounded.Album,
                contentDescription = null,
                tint = env.textSecondary,
                modifier = Modifier.size(if (compact) 15.dp else 17.dp),
            )
            Text(
                text = if (music.connected) music.sourceApp.orEmpty().ifBlank { "正在播放" } else "未检测到媒体播放",
                color = env.textSecondary,
                fontSize = if (compact) 13.sp else 14.sp,
            )
        }
    }
}

@Composable
fun NeteaseTransportBar(
    music: MusicState,
    onControl: (MusicControlPayload) -> Unit,
    onOpenPlaylist: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val env = LocalGlassEnv.current
    val activeMode = music.playMode ?: MusicPlayMode.LIST_LOOP
    val modeIcon = when (activeMode) {
        MusicPlayMode.LIST_LOOP -> Icons.Rounded.Repeat
        MusicPlayMode.SINGLE_LOOP -> Icons.Rounded.RepeatOne
        MusicPlayMode.SHUFFLE -> Icons.Rounded.Shuffle
        MusicPlayMode.ORDER -> Icons.AutoMirrored.Rounded.FormatListBulleted
    }

    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Left side: Heart + Play Mode (when NetEase is detected)
        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            if (music.isNetease) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    val liked = music.liked == true
                    LiquidGlassIconButton(
                        onClick = {
                            onControl(
                                MusicControlPayload(
                                    action = "toggle_like",
                                    liked = !liked,
                                )
                            )
                        },
                        enabled = music.songId != null,
                        active = liked,
                        activeTint = Color(0xFFFF4D6D),
                    ) {
                        Icon(
                            imageVector = if (liked) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                            contentDescription = if (liked) "取消红心" else "红心喜欢",
                            tint = if (liked) Color(0xFFFF4D6D) else env.textSecondary,
                            modifier = Modifier.size(20.dp),
                        )
                    }

                    LiquidGlassIconButton(
                        onClick = {
                            onControl(
                                MusicControlPayload(
                                    action = "set_play_mode",
                                    playMode = activeMode.next(),
                                )
                            )
                        },
                    ) {
                        Icon(
                            imageVector = modeIcon,
                            contentDescription = activeMode.label(),
                            tint = env.textSecondary,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }
        }

        // Center: Prev / Play-Pause / Next
        Row(
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LiquidGlassIconButton(
                onClick = { onControl(MusicControlPayload(action = "previous")) },
                size = 44.dp,
            ) {
                Icon(
                    imageVector = Icons.Rounded.SkipPrevious,
                    contentDescription = "上一首",
                    tint = env.textPrimary,
                    modifier = Modifier.size(24.dp),
                )
            }

            LiquidGlassIconButton(
                onClick = { onControl(MusicControlPayload(action = "toggle")) },
                size = 56.dp,
                active = true,
                activeTint = env.theme.accent,
            ) {
                Icon(
                    imageVector = if (music.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                    contentDescription = if (music.isPlaying) "暂停" else "播放",
                    tint = Color.White,
                    modifier = Modifier.size(28.dp),
                )
            }

            LiquidGlassIconButton(
                onClick = { onControl(MusicControlPayload(action = "next")) },
                size = 44.dp,
            ) {
                Icon(
                    imageVector = Icons.Rounded.SkipNext,
                    contentDescription = "下一首",
                    tint = env.textPrimary,
                    modifier = Modifier.size(24.dp),
                )
            }
        }

        // Right side: Playlist button with track count pill (when NetEase is detected)
        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
            if (music.isNetease) {
                Box(contentAlignment = Alignment.TopEnd) {
                    LiquidGlassIconButton(onClick = onOpenPlaylist) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.QueueMusic,
                            contentDescription = "打开播放列表",
                            tint = env.textSecondary,
                            modifier = Modifier.size(22.dp),
                        )
                    }
                    val count = music.playlistCount
                    if (count != null && count > 0) {
                        Box(
                            modifier = Modifier
                                .offset(x = 4.dp, y = (-4).dp)
                                .clip(CircleShape)
                                .background(Color(0xD90C1C30))
                                .border(1.dp, Color.White.copy(alpha = 0.28f), CircleShape)
                                .padding(horizontal = 5.dp, vertical = 1.dp),
                        ) {
                            Text(
                                text = if (count > 999) "999+" else count.toString(),
                                color = Color.White,
                                fontSize = 9.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * Floating Pop-Out Native Liquid Glass Playlist Sheet (right-docked, translucent AGSL refraction & blur).
 */
@Composable
fun LiquidPlaylistPopover(
    open: Boolean,
    playlist: MusicPlaylistResponse?,
    loading: Boolean,
    error: String?,
    currentSongId: Long?,
    onClose: () -> Unit,
    onRefresh: () -> Unit,
    onSelectTrack: (Long) -> Unit,
) {
    val env = LocalGlassEnv.current
    var query by remember { mutableStateOf("") }
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()

    val filtered = remember(playlist, query) {
        val all = playlist?.tracks.orEmpty()
        val q = query.trim().lowercase()
        if (q.isEmpty()) all
        else all.filter {
            it.title.lowercase().contains(q) ||
                it.artist.lowercase().contains(q) ||
                it.album.lowercase().contains(q)
        }
    }

    LaunchedEffect(open, playlist) {
        if (open) {
            query = ""
            val idx = playlist?.tracks?.indexOfFirst { it.songId == currentSongId } ?: -1
            if (idx >= 0) {
                listState.scrollToItem((idx - 3).coerceAtLeast(0))
            }
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        // Light click-outside backdrop so wallpaper & lyrics remain visible through frosted glass
        AnimatedVisibility(
            visible = open,
            enter = fadeIn(tween(180)),
            exit = fadeOut(tween(150)),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0x2806101E))
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = onClose,
                    )
            )
        }

        // Right-docked floating Liquid Glass pop-out sheet
        AnimatedVisibility(
            visible = open,
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .padding(top = 64.dp, bottom = 84.dp, end = 22.dp),
            enter = fadeIn(tween(180)) +
                slideInHorizontally(spring(stiffness = 380f, dampingRatio = 0.80f)) { it / 5 } +
                scaleIn(
                    animationSpec = spring(stiffness = 380f, dampingRatio = 0.80f),
                    initialScale = 0.92f,
                    transformOrigin = TransformOrigin(1f, 0.85f),
                ),
            exit = fadeOut(tween(150)) +
                slideOutHorizontally(tween(160)) { it / 6 } +
                scaleOut(
                    animationSpec = tween(150),
                    targetScale = 0.94f,
                    transformOrigin = TransformOrigin(1f, 0.85f),
                ),
        ) {
            LiquidGlassCard(
                modifier = Modifier
                    .width(440.dp)
                    .fillMaxHeight()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    ),
                cornerRadius = 28.dp,
                tint = env.surfaceTintPopover,
                refractionHeight = 16.dp,
                refractionAmount = 34.dp,
                blurRadius = 32.dp,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 18.dp, vertical = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    // Header
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top,
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                NeteaseCloudMusicLogo(size = 20.dp)
                                Text(
                                    text = "当前播放列表",
                                    color = env.textPrimary,
                                    fontSize = 17.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                if (playlist != null) {
                                    GlassStatusPill(
                                        tint = env.theme.accent.copy(alpha = 0.22f),
                                        borderColor = env.theme.accent.copy(alpha = 0.45f),
                                    ) {
                                        Text(
                                            text = "${playlist.total} 首",
                                            color = env.textPrimary,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                    }
                                }
                            }
                            Text(
                                text = playlist?.sourceName ?: "同步本机网易云音乐当前队列",
                                color = env.textMuted,
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }

                        LiquidGlassIconButton(onClick = onClose, size = 36.dp) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "关闭播放列表",
                                tint = env.textPrimary,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }

                    // Pill Search & Actions Row
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .height(38.dp)
                                .clip(CircleShape)
                                .background(Color.White.copy(alpha = 0.10f))
                                .border(1.dp, Color.White.copy(alpha = 0.20f), CircleShape)
                                .padding(horizontal = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Search,
                                contentDescription = null,
                                tint = env.textMuted,
                                modifier = Modifier.size(16.dp),
                            )
                            Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                                if (query.isEmpty()) {
                                    Text(
                                        text = "搜索歌名、歌手或专辑…",
                                        color = env.textMuted,
                                        fontSize = 13.sp,
                                    )
                                }
                                BasicTextField(
                                    value = query,
                                    onValueChange = { query = it },
                                    singleLine = true,
                                    textStyle = TextStyle(color = env.textPrimary, fontSize = 13.sp),
                                    cursorBrush = SolidColor(env.theme.accent),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }

                        LiquidGlassIconButton(
                            onClick = {
                                val idx = filtered.indexOfFirst { it.songId == currentSongId }
                                if (idx >= 0) {
                                    scope.launch {
                                        listState.animateScrollToItem((idx - 3).coerceAtLeast(0))
                                    }
                                }
                            },
                            size = 38.dp,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.MyLocation,
                                contentDescription = "定位当前",
                                tint = env.textSecondary,
                                modifier = Modifier.size(17.dp),
                            )
                        }

                        LiquidGlassIconButton(
                            onClick = onRefresh,
                            size = 38.dp,
                            enabled = !loading,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = "刷新列表",
                                tint = env.textSecondary,
                                modifier = Modifier.size(17.dp),
                            )
                        }
                    }

                    // Track List
                    when {
                        error != null -> {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                Text(error, color = env.textMuted, fontSize = 14.sp)
                            }
                        }
                        loading && playlist == null -> {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                Text("正在读取网易云播放列表…", color = env.textMuted, fontSize = 14.sp)
                            }
                        }
                        filtered.isEmpty() -> {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                Text(
                                    if (query.isNotBlank()) "没有匹配的歌曲" else "播放列表为空",
                                    color = env.textMuted,
                                    fontSize = 14.sp,
                                )
                            }
                        }
                        else -> {
                            LazyColumn(
                                state = listState,
                                modifier = Modifier.weight(1f).fillMaxWidth(),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                itemsIndexed(
                                    items = filtered,
                                    key = { idx, t -> "${t.songId}-${t.displayOrder}-$idx" },
                                ) { _, track ->
                                    val isCurrent = currentSongId != null && track.songId == currentSongId
                                    val rowShape = RoundedCornerShape(16.dp)
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(rowShape)
                                            .background(
                                                if (isCurrent) env.theme.accent.copy(alpha = 0.22f)
                                                else Color.White.copy(alpha = 0.055f)
                                            )
                                            .border(
                                                1.dp,
                                                if (isCurrent) env.theme.accent.copy(alpha = 0.50f)
                                                else Color.White.copy(alpha = 0.07f),
                                                rowShape,
                                            )
                                            .clickable { onSelectTrack(track.songId) }
                                            .padding(horizontal = 10.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier.width(26.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            if (isCurrent) {
                                                AnimatedEqBars(color = env.theme.accent)
                                            } else {
                                                Text(
                                                    text = "${track.displayOrder + 1}",
                                                    color = env.textMuted,
                                                    fontSize = 12.sp,
                                                )
                                            }
                                        }

                                        if (!track.coverUrl.isNullOrBlank()) {
                                            AsyncImage(
                                                model = track.coverUrl.replace("http://", "https://"),
                                                contentDescription = null,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier
                                                    .size(40.dp)
                                                    .clip(RoundedCornerShape(10.dp))
                                                    .border(
                                                        1.dp,
                                                        Color.White.copy(alpha = 0.20f),
                                                        RoundedCornerShape(10.dp),
                                                    ),
                                            )
                                        } else {
                                            Box(
                                                modifier = Modifier
                                                    .size(40.dp)
                                                    .clip(RoundedCornerShape(10.dp))
                                                    .background(Color.White.copy(alpha = 0.08f)),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Album,
                                                    contentDescription = null,
                                                    tint = env.textMuted,
                                                    modifier = Modifier.size(18.dp),
                                                )
                                            }
                                        }

                                        Column(
                                            modifier = Modifier.weight(1f),
                                            verticalArrangement = Arrangement.spacedBy(2.dp),
                                        ) {
                                            Text(
                                                text = track.title,
                                                color = env.textPrimary,
                                                fontSize = 13.5.sp,
                                                fontWeight = if (isCurrent) FontWeight.Bold else FontWeight.Medium,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            Text(
                                                text = buildString {
                                                    append(track.artist.ifBlank { "未知歌手" })
                                                    if (track.album.isNotBlank()) {
                                                        append(" · ")
                                                        append(track.album)
                                                    }
                                                },
                                                color = env.textMuted,
                                                fontSize = 11.5.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }

                                        if (isCurrent) {
                                            GlassStatusPill(
                                                tint = env.theme.accent.copy(alpha = 0.25f),
                                                borderColor = env.theme.accent.copy(alpha = 0.50f),
                                            ) {
                                                Text(
                                                    text = "播放中",
                                                    color = Color.White,
                                                    fontSize = 10.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                )
                                            }
                                        }

                                        Text(
                                            text = if (track.durationMs > 0) formatDurationMs(track.durationMs) else "--:--",
                                            color = env.textMuted,
                                            fontSize = 11.5.sp,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AnimatedEqBars(color: Color) {
    val inf = rememberInfiniteTransition(label = "eq")
    val h1 by inf.animateFloat(
        initialValue = 0.35f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(420), RepeatMode.Reverse),
        label = "eq1",
    )
    val h2 by inf.animateFloat(
        initialValue = 0.95f,
        targetValue = 0.30f,
        animationSpec = infiniteRepeatable(tween(520), RepeatMode.Reverse),
        label = "eq2",
    )
    val h3 by inf.animateFloat(
        initialValue = 0.50f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(380), RepeatMode.Reverse),
        label = "eq3",
    )
    Row(
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.Bottom,
        modifier = Modifier.height(13.dp),
    ) {
        listOf(h1, h2, h3).forEach { frac ->
            Box(
                modifier = Modifier
                    .width(2.5.dp)
                    .height((13f * frac).dp)
                    .clip(CircleShape)
                    .background(color)
            )
        }
    }
}
