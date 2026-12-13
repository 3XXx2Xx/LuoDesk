package io.luodesk.tablet.ui.views

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.CloseFullscreen
import androidx.compose.material.icons.rounded.OpenInFull
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Translate
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import io.luodesk.tablet.protocol.MusicControlPayload
import io.luodesk.tablet.state.LuoDeskUiState
import io.luodesk.tablet.state.formatDurationMs
import io.luodesk.tablet.ui.components.MusicSourceBadge
import io.luodesk.tablet.ui.components.NeteaseTransportBar
import io.luodesk.tablet.ui.components.WordLyricsStage
import io.luodesk.tablet.ui.glass.GlassStatusPill
import io.luodesk.tablet.ui.glass.LiquidGlassButton
import io.luodesk.tablet.ui.glass.LiquidGlassCard
import io.luodesk.tablet.ui.glass.LiquidGlassIconButton
import io.luodesk.tablet.ui.glass.LocalGlassEnv

@Composable
fun MusicStageScreen(
    state: LuoDeskUiState,
    interpolatedPosMs: Long,
    resolveCoverUrl: (String?) -> String?,
    onControlMusic: (MusicControlPayload) -> Unit,
    onOpenPlaylist: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val env = LocalGlassEnv.current
    val music = state.snapshot.music
    val coverUrl = resolveCoverUrl(music.coverUrl)

    var fontScale by remember { mutableFloatStateOf(1.0f) }
    var showTranslation by remember { mutableStateOf(true) }
    var expanded by remember { mutableStateOf(false) }
    var dragRatio by remember(music.trackKey) { mutableStateOf<Float?>(null) }

    val displayPosMs = dragRatio?.let { (it * music.durationMs).toLong() } ?: interpolatedPosMs
    val sliderValue = if (music.durationMs > 0L) {
        (displayPosMs.toFloat() / music.durationMs.toFloat()).coerceIn(0f, 1f)
    } else 0f

    Row(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        // Left Panel: Large Album Art + Metadata + Progress + NetEase Controls
        if (!expanded) {
            LiquidGlassCard(
                modifier = Modifier
                    .width(370.dp)
                    .fillMaxHeight(),
                cornerRadius = 28.dp,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(22.dp),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .aspectRatio(1f)
                            .clip(RoundedCornerShape(24.dp))
                            .background(Color.White.copy(alpha = 0.08f))
                            .border(1.dp, Color.White.copy(alpha = 0.25f), RoundedCornerShape(24.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (!coverUrl.isNullOrBlank()) {
                            AsyncImage(
                                model = coverUrl,
                                contentDescription = music.title,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        } else {
                            Icon(Icons.Rounded.Album, null, tint = env.textMuted, modifier = Modifier.size(72.dp))
                        }
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            GlassStatusPill(
                                tint = env.theme.accent.copy(alpha = 0.22f),
                                borderColor = env.theme.accent.copy(alpha = 0.45f),
                            ) {
                                Text(
                                    text = if (music.lyrics?.hasWordTimings == true) "AMLL 物理逐字同步" else "AMLL 歌词舞台",
                                    color = env.textPrimary,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                            MusicSourceBadge(music = music, compact = true)
                        }
                        Text(
                            text = music.title.ifBlank { "等待音乐播放" },
                            color = env.textPrimary,
                            fontSize = 24.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = buildString {
                                append(music.artist.ifBlank { "未连接音频源" })
                                if (music.album.isNotBlank()) {
                                    append(" · ")
                                    append(music.album)
                                }
                            },
                            color = env.textSecondary,
                            fontSize = 13.5.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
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
                            modifier = Modifier.fillMaxWidth().height(26.dp),
                            colors = SliderDefaults.colors(
                                thumbColor = Color.White,
                                activeTrackColor = env.theme.accent,
                                inactiveTrackColor = Color.White.copy(alpha = 0.20f),
                            ),
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(formatDurationMs(displayPosMs), color = env.textMuted, fontSize = 12.sp)
                            Text(formatDurationMs(music.durationMs), color = env.textMuted, fontSize = 12.sp)
                        }
                    }

                    NeteaseTransportBar(
                        music = music,
                        onControl = onControlMusic,
                        onOpenPlaylist = onOpenPlaylist,
                    )
                }
            }
        }

        // Right Panel: Full-Height 120fps Word-by-Word Bilingual Lyrics Stage
        LiquidGlassCard(
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight(),
            cornerRadius = 28.dp,
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        LiquidGlassIconButton(
                            onClick = { fontScale = (fontScale - 0.1f).coerceAtLeast(0.75f) },
                            size = 34.dp,
                        ) {
                            Icon(Icons.Rounded.Remove, "缩小字号", tint = env.textPrimary, modifier = Modifier.size(16.dp))
                        }
                        Text("${(fontScale * 100).toInt()}%", color = env.textSecondary, fontSize = 12.5.sp)
                        LiquidGlassIconButton(
                            onClick = { fontScale = (fontScale + 0.1f).coerceAtMost(1.45f) },
                            size = 34.dp,
                        ) {
                            Icon(Icons.Rounded.Add, "放大字号", tint = env.textPrimary, modifier = Modifier.size(16.dp))
                        }
                        LiquidGlassButton(
                            onClick = { showTranslation = !showTranslation },
                            accent = showTranslation,
                            horizontalPadding = 12.dp,
                            verticalPadding = 6.dp,
                        ) {
                            Icon(Icons.Rounded.Translate, null, tint = Color.White, modifier = Modifier.size(15.dp))
                            Text("双语", color = Color.White, fontSize = 12.5.sp)
                        }
                    }

                    LiquidGlassButton(
                        onClick = { expanded = !expanded },
                        horizontalPadding = 12.dp,
                        verticalPadding = 6.dp,
                    ) {
                        Icon(
                            imageVector = if (expanded) Icons.Rounded.CloseFullscreen else Icons.Rounded.OpenInFull,
                            contentDescription = null,
                            tint = env.textPrimary,
                            modifier = Modifier.size(15.dp),
                        )
                        Text(if (expanded) "双栏" else "沉浸", color = env.textPrimary, fontSize = 12.5.sp)
                    }
                }

                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(horizontal = 26.dp)
                ) {
                    WordLyricsStage(
                        lines = music.lyrics?.lines.orEmpty(),
                        positionMs = displayPosMs,
                        isPlaying = music.isPlaying,
                        showTranslation = showTranslation,
                        baseFontSize = (42f * fontScale).sp,
                        translationFontSize = (24f * fontScale).sp,
                        onSeek = { ms -> onControlMusic(MusicControlPayload(action = "seek", positionMs = ms)) },
                        emptyText = "暂无同步歌词\n开始播放音乐后将自动同步网易云逐字双语歌词",
                    )
                }
            }
        }
    }
}
