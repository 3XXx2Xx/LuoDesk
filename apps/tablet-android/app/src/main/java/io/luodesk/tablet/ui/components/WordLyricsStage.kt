package io.luodesk.tablet.ui.components

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.BlurredEdgeTreatment
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.luodesk.tablet.protocol.LyricLine
import io.luodesk.tablet.protocol.LyricWord
import io.luodesk.tablet.ui.glass.LocalGlassEnv
import io.luodesk.tablet.ui.glass.VisualQuality
import kotlin.math.E
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

fun findActiveLyricIndex(lines: List<LyricLine>, positionMs: Long): Int {
    if (lines.isEmpty()) return -1
    var active = -1
    for (i in lines.indices) {
        if (lines[i].startMs <= positionMs + 85L) {
            active = i
        } else {
            break
        }
    }
    return active
}

/**
 * Exact analytic damped harmonic oscillator ported from @applemusic-like-lyrics/core (v0.7.2).
 * Uses explicit per-axis convergence tolerances so pixel Y, scale, and alpha all animate smoothly.
 */
private class AmllSpring(
    initial: Float = 0f,
    private var mass: Float = 0.9f,
    private var stiffness: Float = 90f,
    private var damping: Float = 15f,
    private val posEps: Float = 0.25f,
    private val velEps: Float = 0.5f,
    private var soft: Boolean = false,
) {
    var currentPosition: Float = initial
        private set
    var targetPosition: Float = initial
        private set

    private var currentTime: Double = 0.0
    private var fromPos: Double = initial.toDouble()
    private var fromVel: Double = 0.0
    private var isOverOrCritDamped: Boolean = true
    private var angularFreq: Double = 0.0
    private var leftover: Double = 0.0
    private var dfm: Double = 0.0
    private var dm: Double = 0.0
    private var solverActive: Boolean = false

    private var queuedPosition: Float? = null
    private var queuedDelaySec: Double = 0.0

    fun setParams(mass: Float = this.mass, stiffness: Float = this.stiffness, damping: Float = this.damping) {
        if (this.mass == mass && this.stiffness == stiffness && this.damping == damping) return
        val vel = if (solverActive) evalVelocity(currentTime) else 0.0
        this.mass = mass
        this.stiffness = stiffness
        this.damping = damping
        if (solverActive) {
            rebuildSolver(currentPosition.toDouble(), vel)
        }
    }

    fun snapTo(position: Float) {
        queuedPosition = null
        queuedDelaySec = 0.0
        targetPosition = position
        currentPosition = position
        fromPos = position.toDouble()
        fromVel = 0.0
        currentTime = 0.0
        solverActive = false
    }

    fun setTarget(target: Float, delaySec: Double = 0.0) {
        if (delaySec <= 1e-4 && abs(targetPosition - target) < posEps * 0.5f && queuedPosition == null) {
            return
        }
        if (delaySec > 1e-4) {
            queuedPosition = target
            queuedDelaySec = delaySec
            return
        }
        queuedPosition = null
        queuedDelaySec = 0.0
        val vel = if (solverActive) evalVelocity(currentTime) else 0.0
        targetPosition = target
        rebuildSolver(currentPosition.toDouble(), vel)
    }

    /**
     * Adjusts the target when line height measurement refines, WITHOUT cancelling an active cascade delay.
     */
    fun refineTarget(newTarget: Float) {
        if (queuedPosition != null) {
            queuedPosition = newTarget
            return
        }
        if (abs(targetPosition - newTarget) >= posEps) {
            val vel = if (solverActive) evalVelocity(currentTime) else 0.0
            targetPosition = newTarget
            rebuildSolver(currentPosition.toDouble(), vel)
        }
    }

    fun update(dtSec: Double) {
        if (!solverActive && queuedPosition == null) return
        if (queuedPosition != null) {
            queuedDelaySec -= dtSec
            if (queuedDelaySec <= 0.0) {
                val nextTarget = queuedPosition!!
                queuedPosition = null
                queuedDelaySec = 0.0
                val vel = if (solverActive) evalVelocity(currentTime) else 0.0
                targetPosition = nextTarget
                rebuildSolver(currentPosition.toDouble(), vel)
            }
        }
        if (solverActive) {
            currentTime += dtSec
            val pos = evalPosition(currentTime)
            val vel = evalVelocity(currentTime)
            currentPosition = pos.toFloat()
            if (abs(targetPosition - pos) < posEps && abs(vel) < velEps) {
                currentPosition = targetPosition
                solverActive = false
            }
        }
    }

    private fun rebuildSolver(from: Double, vel: Double) {
        fromPos = from
        fromVel = vel
        currentTime = 0.0
        val to = targetPosition.toDouble()
        val delta = to - from
        val m = mass.toDouble().coerceAtLeast(0.05)
        val k = stiffness.toDouble().coerceAtLeast(1.0)
        val c = damping.toDouble().coerceAtLeast(0.5)

        if (abs(delta) < posEps * 0.5 && abs(vel) < velEps * 0.5) {
            currentPosition = targetPosition
            solverActive = false
            return
        }

        val zeta = c / (2.0 * sqrt(k * m))
        if (soft || zeta >= 1.0) {
            isOverOrCritDamped = true
            angularFreq = -sqrt(k / m)
            leftover = -angularFreq * delta - vel
        } else {
            isOverOrCritDamped = false
            val disc = (4.0 * m * k - c * c).coerceAtLeast(1e-6)
            val dampingFreq = sqrt(disc)
            leftover = (c * delta - 2.0 * m * vel) / dampingFreq
            dfm = 0.5 * dampingFreq / m
            dm = -(0.5 * c) / m
        }
        solverActive = true
    }

    private fun evalPosition(t: Double): Double {
        val to = targetPosition.toDouble()
        val delta = to - fromPos
        return if (isOverOrCritDamped) {
            to - (delta + t * leftover) * E.pow(t * angularFreq)
        } else {
            to - (cos(t * dfm) * delta + sin(t * dfm) * leftover) * E.pow(t * dm)
        }
    }

    private fun evalVelocity(t: Double): Double {
        if (!solverActive) return 0.0
        val h = 0.001
        val t0 = (t - h).coerceAtLeast(0.0)
        val t1 = t + h
        return (evalPosition(t1) - evalPosition(t0)) / (t1 - t0).coerceAtLeast(h)
    }
}

private data class PosYPolicy(val stiffness: Float, val damping: Float)

/**
 * Exact AMLL dynamic spring policy from src/lyric-player/base/spring.ts.
 */
private fun amllPosYSpringPolicy(isSeeking: Boolean, intervalMs: Long?): PosYPolicy {
    if (isSeeking || intervalMs == null) {
        return PosYPolicy(stiffness = 90f, damping = 15f)
    }
    val clamped = intervalMs.coerceIn(100L, 800L)
    val rawRatio = 1.0 - (clamped - 100L) / 700.0
    val ratio = rawRatio.coerceIn(0.0, 1.0).pow(0.2)
    val stiffness = (170.0 + ratio * 50.0).toFloat()
    val damping = (sqrt(stiffness.toDouble()) * 2.2).toFloat()
    return PosYPolicy(stiffness = stiffness, damping = damping)
}

private class LinePhysicsSlot(initialY: Float, initialScale: Float, initialAlpha: Float) {
    val posY = AmllSpring(
        initial = initialY,
        mass = 0.9f,
        stiffness = 90f,
        damping = 15f,
        posEps = 0.25f,
        velEps = 0.5f,
    )
    val scale = AmllSpring(
        initial = initialScale,
        mass = 2.0f,
        stiffness = 100f,
        damping = 25f,
        posEps = 0.0005f,
        velEps = 0.002f,
    )
    val alpha = AmllSpring(
        initial = initialAlpha,
        mass = 1.0f,
        stiffness = 110f,
        damping = 22f,
        posEps = 0.002f,
        velEps = 0.005f,
    )

    val renderY = mutableFloatStateOf(initialY)
    val renderScale = mutableFloatStateOf(initialScale)
    val renderAlpha = mutableFloatStateOf(initialAlpha)
}

private data class WordSpanRange(
    val startChar: Int,
    val endChar: Int,
    val startMs: Long,
    val endMs: Long,
)

private fun buildWordSpans(text: String, words: List<LyricWord>): List<WordSpanRange> {
    if (text.isEmpty() || words.isEmpty()) return emptyList()
    val result = ArrayList<WordSpanRange>(words.size)
    var cursor = 0
    for (w in words) {
        if (w.text.isEmpty()) continue
        val found = text.indexOf(w.text, startIndex = cursor)
        val start = if (found >= 0) found else cursor.coerceAtMost(text.length)
        val end = (start + w.text.length).coerceAtMost(text.length)
        if (end > start) {
            result.add(WordSpanRange(start, end, w.startMs, w.endMs))
        }
        cursor = end
    }
    return result
}

/**
 * Native 120Hz AMLL-Physics Word-by-Word Bilingual Lyrics Stage.
 * - Direct Kotlin/Compose port of @applemusic-like-lyrics/core analytic Spring ODE + staggered wave cascade
 * - Zero-reflow single-Text layout with GPU TextLayoutResult soft-edge horizontal gradient sweep (`wordFadeWidth = 0.5`)
 * - Smooth per-axis springs for posY, scale, and alpha + Apple Music depth-of-field blur
 * - Touch drag-to-browse with live unblur and spring auto-return + tap-to-seek
 */
@Composable
fun WordLyricsStage(
    lines: List<LyricLine>,
    positionMs: Long,
    isPlaying: Boolean = true,
    showTranslation: Boolean = true,
    baseFontSize: TextUnit = 26.sp,
    translationFontSize: TextUnit = 16.sp,
    onSeek: (Long) -> Unit,
    modifier: Modifier = Modifier,
    emptyText: String = "暂无同步歌词",
) {
    val env = LocalGlassEnv.current
    val density = LocalDensity.current

    if (lines.isEmpty()) {
        Box(modifier = modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(
                text = emptyText,
                color = env.textMuted,
                fontSize = 15.sp,
                textAlign = TextAlign.Center,
            )
        }
        return
    }

    val latestPosMs by rememberUpdatedState(positionMs)
    val latestIsPlaying by rememberUpdatedState(isPlaying)

    val lineSpacingPx = with(density) { 30.dp.toPx() }
    val singleMainLinePx = with(density) { baseFontSize.toPx() * 1.32f }
    val singleTransLinePx = with(density) { translationFontSize.toPx() * 1.38f + 6.dp.toPx() }

    var viewportWidthPx by remember { mutableIntStateOf(0) }
    var viewportHeightPx by remember { mutableIntStateOf(0) }
    val measuredHeights = remember(lines, baseFontSize, showTranslation) { HashMap<Int, Float>() }
    val slots = remember(lines) { HashMap<Int, LinePhysicsSlot>() }

    // User touch browsing state (auto-returns after 2.6s idle)
    var userDragOffsetPx by remember(lines) { mutableFloatStateOf(0f) }
    var isUserBrowsing by remember(lines) { mutableStateOf(false) }
    var lastDragAtMs by remember(lines) { mutableLongStateOf(0L) }

    val activeIdx = findActiveLyricIndex(lines, positionMs)
    var lastActiveIdx by remember(lines) { mutableIntStateOf(Int.MIN_VALUE) }
    var heightRefineTick by remember(lines) { mutableIntStateOf(0) }

    fun estimatedHeight(index: Int): Float {
        val line = lines[index]
        val approxCharsPerLine = if (viewportWidthPx > 0 && singleMainLinePx > 1f) {
            ((viewportWidthPx - 48f) / (singleMainLinePx * 0.78f)).toInt().coerceIn(8, 36)
        } else 14
        val mainRows = ((line.text.length + approxCharsPerLine - 1) / approxCharsPerLine).coerceIn(1, 3)
        var h = mainRows * singleMainLinePx + with(density) { 6.dp.toPx() }
        if (showTranslation && !line.translatedText.isNullOrBlank()) {
            h += singleTransLinePx
        }
        return h
    }

    fun lineHeight(index: Int): Float = measuredHeights[index] ?: estimatedHeight(index)

    fun computeTargetY(index: Int, anchorIndex: Int, scrollOffset: Float): Float {
        val anchorY = (viewportHeightPx * 0.34f).coerceAtLeast(64f)
        val effAnchor = anchorIndex.coerceIn(0, lines.lastIndex)
        var y = anchorY + scrollOffset
        if (index > effAnchor) {
            for (k in effAnchor until index) {
                y += lineHeight(k) + lineSpacingPx
            }
        } else if (index < effAnchor) {
            for (k in effAnchor - 1 downTo index) {
                y -= lineHeight(k) + lineSpacingPx
            }
        }
        return y
    }

    fun targetScaleFor(index: Int, active: Int): Float {
        if (isUserBrowsing) return 0.98f
        val dist = if (active < 0) 2 else abs(index - active)
        return when {
            index == active -> 1.045f
            dist == 1 -> 0.955f
            dist == 2 -> 0.925f
            else -> 0.90f
        }
    }

    fun targetAlphaFor(index: Int, active: Int): Float {
        if (isUserBrowsing) return 0.88f
        val dist = if (active < 0) 2 else abs(index - active)
        return when {
            index == active -> 1.0f
            dist == 1 -> 0.44f
            dist == 2 -> 0.25f
            dist == 3 -> 0.16f
            else -> 0.10f
        }
    }

    val avgStridePx = (singleMainLinePx + lineSpacingPx).coerceAtLeast(48f)
    val browseShiftLines = (-userDragOffsetPx / avgStridePx).toInt()
    val centerIdx = ((if (activeIdx >= 0) activeIdx else 0) + browseShiftLines).coerceIn(0, lines.lastIndex)
    val windowStart = (centerIdx - 7).coerceAtLeast(0)
    val windowEnd = (centerIdx + 10).coerceAtMost(lines.lastIndex)

    // Primary AMLL transition effect: fires ONLY on activeIdx / drag / viewport changes (never wiped by height updates!)
    LaunchedEffect(lines, activeIdx, viewportHeightPx, isUserBrowsing, userDragOffsetPx) {
        if (viewportHeightPx <= 0) return@LaunchedEffect

        val isInitial = lastActiveIdx == Int.MIN_VALUE
        val signedDelta = if (isInitial) 0 else (activeIdx - lastActiveIdx)
        val indexDelta = abs(signedDelta)
        val isSeekJump = !isInitial && indexDelta > 2
        val intervalMs = if (activeIdx > 0) {
            (lines[activeIdx].startMs - lines[activeIdx - 1].startMs).coerceAtLeast(100L)
        } else null

        val policy = amllPosYSpringPolicy(isSeeking = isSeekJump || isUserBrowsing, intervalMs = intervalMs)
        val useCascade = !isInitial && !isSeekJump && !isUserBrowsing && indexDelta > 0
        val effAnchor = activeIdx.coerceAtLeast(0)

        // Bi-directional AMLL staggered wave cascade
        val indices: IntProgression = if (signedDelta >= 0) {
            windowStart..windowEnd
        } else {
            windowEnd downTo windowStart
        }

        var delaySec = 0.0
        var baseDelaySec = if (useCascade) 0.046 else 0.0

        for (i in indices) {
            val targetY = computeTargetY(i, effAnchor, userDragOffsetPx)
            val targetScale = targetScaleFor(i, activeIdx)
            val targetAlpha = targetAlphaFor(i, activeIdx)

            val slot = slots.getOrPut(i) {
                LinePhysicsSlot(
                    initialY = targetY,
                    initialScale = targetScale,
                    initialAlpha = targetAlpha,
                )
            }

            if (isInitial) {
                slot.posY.snapTo(targetY)
                slot.scale.snapTo(targetScale)
                slot.alpha.snapTo(targetAlpha)
                slot.renderY.floatValue = targetY
                slot.renderScale.floatValue = targetScale
                slot.renderAlpha.floatValue = targetAlpha
            } else if (isUserBrowsing) {
                slot.posY.setParams(mass = 0.7f, stiffness = 360f, damping = 34f)
                slot.posY.setTarget(targetY, 0.0)
                slot.scale.setTarget(targetScale, 0.0)
                slot.alpha.setTarget(targetAlpha, 0.0)
            } else {
                slot.posY.setParams(mass = 0.9f, stiffness = policy.stiffness, damping = policy.damping)
                val inStage = targetY + lineHeight(i) >= -100f && targetY <= viewportHeightPx + 140f
                val lineDelay = if (useCascade && inStage) delaySec else 0.0
                slot.posY.setTarget(targetY, lineDelay)
                slot.scale.setTarget(targetScale, 0.0)
                slot.alpha.setTarget(targetAlpha, 0.0)
                if (useCascade && inStage) {
                    delaySec += baseDelaySec
                    if ((signedDelta >= 0 && i >= effAnchor) || (signedDelta < 0 && i <= effAnchor)) {
                        baseDelaySec /= 1.05
                    }
                }
            }
        }
        lastActiveIdx = activeIdx
    }

    // Secondary refinement effect: updates target Y after real line height is measured WITHOUT wiping cascade delays!
    LaunchedEffect(heightRefineTick) {
        if (viewportHeightPx <= 0 || heightRefineTick == 0) return@LaunchedEffect
        val effAnchor = activeIdx.coerceAtLeast(0)
        for (i in windowStart..windowEnd) {
            val slot = slots[i] ?: continue
            val refinedY = computeTargetY(i, effAnchor, userDragOffsetPx)
            slot.posY.refineTarget(refinedY)
        }
    }

    // Single 120Hz frame-synced spring ODE integration loop
    LaunchedEffect(lines) {
        var prevNanos = 0L
        while (true) {
            withFrameNanos { frameNanos ->
                val dtSec = if (prevNanos == 0L) {
                    1.0 / 120.0
                } else {
                    ((frameNanos - prevNanos) / 1_000_000_000.0).coerceIn(0.001, 0.05)
                }
                prevNanos = frameNanos

                if (isUserBrowsing && lastDragAtMs > 0L) {
                    val now = System.currentTimeMillis()
                    if (now - lastDragAtMs > 2600L) {
                        isUserBrowsing = false
                        userDragOffsetPx = 0f
                    }
                }

                slots.values.forEach { slot ->
                    slot.posY.update(dtSec)
                    slot.scale.update(dtSec)
                    slot.alpha.update(dtSec)
                    slot.renderY.floatValue = slot.posY.currentPosition
                    slot.renderScale.floatValue = slot.scale.currentPosition
                    slot.renderAlpha.floatValue = slot.alpha.currentPosition
                }
            }
        }
    }

    val inIntroInterlude = activeIdx < 0 && lines.isNotEmpty() && lines.first().startMs > 3000L && latestPosMs < lines.first().startMs

    Box(
        modifier = modifier
            .fillMaxSize()
            .clipToBounds()
            .onSizeChanged { sz ->
                if (sz.width > 0 && sz.width != viewportWidthPx) {
                    viewportWidthPx = sz.width
                }
                if (sz.height > 0 && sz.height != viewportHeightPx) {
                    viewportHeightPx = sz.height
                }
            }
            .pointerInput(lines) {
                detectVerticalDragGestures(
                    onDragStart = {
                        isUserBrowsing = true
                        lastDragAtMs = System.currentTimeMillis()
                    },
                    onVerticalDrag = { change, dragAmount ->
                        change.consume()
                        isUserBrowsing = true
                        lastDragAtMs = System.currentTimeMillis()
                        val maxSpan = (lines.size * avgStridePx).coerceAtLeast(300f)
                        userDragOffsetPx = (userDragOffsetPx + dragAmount).coerceIn(-maxSpan, maxSpan)
                    },
                    onDragEnd = {
                        lastDragAtMs = System.currentTimeMillis()
                    },
                    onDragCancel = {
                        lastDragAtMs = System.currentTimeMillis()
                    },
                )
            }
            .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
            .drawWithContent {
                drawContent()
                drawRect(
                    brush = Brush.verticalGradient(
                        0.0f to Color.Transparent,
                        0.12f to Color.Black,
                        0.84f to Color.Black,
                        1.0f to Color.Transparent,
                    ),
                    blendMode = BlendMode.DstIn,
                )
            },
    ) {
        if (inIntroInterlude && viewportHeightPx > 0) {
            val anchorY = (viewportHeightPx * 0.25f).coerceAtLeast(36f)
            AmllInterludeDots(
                positionMs = latestPosMs,
                targetStartMs = lines.first().startMs,
                isPlaying = latestIsPlaying,
                modifier = Modifier
                    .padding(start = 10.dp)
                    .graphicsLayer { translationY = anchorY },
            )
        }

        for (index in windowStart..windowEnd) {
            key(index) {
                val line = lines[index]
                val isActive = index == activeIdx
                val distance = if (activeIdx < 0) 2 else abs(index - activeIdx)
                val slot = slots.getOrPut(index) {
                    val y = computeTargetY(index, activeIdx.coerceAtLeast(0), userDragOffsetPx)
                    LinePhysicsSlot(
                        initialY = y,
                        initialScale = targetScaleFor(index, activeIdx),
                        initialAlpha = targetAlphaFor(index, activeIdx),
                    )
                }

                val wordSpans = remember(line.text, line.words) {
                    if (!line.words.isNullOrEmpty()) buildWordSpans(line.text, line.words) else emptyList()
                }
                var textLayout by remember(line.text, baseFontSize) { mutableStateOf<TextLayoutResult?>(null) }

                val targetBlurDp = when {
                    env.quality != VisualQuality.ULTRA || isUserBrowsing -> 0.dp
                    isActive -> 0.dp
                    distance == 1 -> 2.0.dp
                    distance == 2 -> 3.4.dp
                    distance == 3 -> 4.6.dp
                    else -> 5.5.dp
                }
                val animBlurDp by animateDpAsState(
                    targetValue = targetBlurDp,
                    animationSpec = tween(durationMillis = 420),
                    label = "amllBlur",
                )

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 8.dp, end = 22.dp)
                        .onSizeChanged { sz ->
                            val prev = measuredHeights[index]
                            val next = sz.height.toFloat()
                            if (next > 0f && (prev == null || abs(prev - next) > 2f)) {
                                measuredHeights[index] = next
                                heightRefineTick++
                            }
                        }
                        .graphicsLayer {
                            translationY = slot.renderY.floatValue
                            scaleX = slot.renderScale.floatValue
                            scaleY = slot.renderScale.floatValue
                            alpha = slot.renderAlpha.floatValue.coerceIn(0f, 1f)
                            transformOrigin = TransformOrigin(0f, 0.5f)
                        }
                        .then(
                            if (animBlurDp > 0.15.dp) Modifier.blur(animBlurDp, BlurredEdgeTreatment.Unbounded)
                            else Modifier
                        )
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                        ) {
                            isUserBrowsing = false
                            userDragOffsetPx = 0f
                            onSeek(line.startMs)
                        }
                        .padding(vertical = 3.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    val hasSweep = isActive && wordSpans.isNotEmpty()
                    Text(
                        text = line.text,
                        color = if (isActive) Color.White else env.textPrimary,
                        fontSize = baseFontSize,
                        lineHeight = baseFontSize * 1.28f,
                        fontWeight = FontWeight.Bold,
                        style = if (isActive) {
                            TextStyle(
                                shadow = Shadow(
                                    color = Color.White.copy(alpha = 0.28f),
                                    blurRadius = 14f,
                                )
                            )
                        } else {
                            TextStyle.Default
                        },
                        onTextLayout = { textLayout = it },
                        modifier = if (hasSweep) {
                            Modifier
                                .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
                                .drawWithContent {
                                    drawContent()
                                    val layout = textLayout ?: return@drawWithContent
                                    drawWordSweepMask(
                                        layout = layout,
                                        spans = wordSpans,
                                        positionMs = latestPosMs,
                                        dimAlpha = 0.36f,
                                    )
                                }
                        } else {
                            Modifier
                        },
                    )

                    if (showTranslation && !line.translatedText.isNullOrBlank()) {
                        Text(
                            text = line.translatedText,
                            color = if (isActive) env.textSecondary.copy(alpha = 0.92f) else env.textMuted,
                            fontSize = translationFontSize,
                            lineHeight = translationFontSize * 1.32f,
                            fontWeight = if (isActive) FontWeight.Medium else FontWeight.Normal,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Draw-phase GPU soft-edge horizontal sweep (`wordFadeWidth = 0.5`) across multi-line wrapped text.
 * Runs at 120Hz with zero Compose recomposition or text reflow.
 */
private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawWordSweepMask(
    layout: TextLayoutResult,
    spans: List<WordSpanRange>,
    positionMs: Long,
    dimAlpha: Float,
) {
    if (spans.isEmpty() || layout.lineCount == 0) return
    val textLen = layout.layoutInput.text.length
    if (textLen == 0) return

    val firstStart = spans.first().startMs
    val lastEnd = spans.last().endMs

    // Before first syllable starts: dim entire line uniformly
    if (positionMs <= firstStart) {
        drawRect(
            color = Color.White.copy(alpha = dimAlpha),
            blendMode = BlendMode.SrcIn,
        )
        return
    }
    // After last syllable finishes: keep 100% bright
    if (positionMs >= lastEnd) {
        return
    }

    // Locate the active syllable and compute exact pixel X + visual line index
    var sweepLine = 0
    var sweepX = 0f
    var activeFound = false

    for (i in spans.indices) {
        val sp = spans[i]
        if (positionMs < sp.startMs) {
            // Between previous syllable and this syllable: sit cleanly at end of previous syllable
            val prev = if (i > 0) spans[i - 1] else sp
            val prevChar = (prev.endChar - 1).coerceIn(0, textLen - 1)
            sweepLine = layout.getLineForOffset(prevChar)
            sweepX = layout.getBoundingBox(prevChar).right
            activeFound = true
            break
        }
        if (positionMs <= sp.endMs) {
            val dur = (sp.endMs - sp.startMs).coerceAtLeast(1L)
            val frac = ((positionMs - sp.startMs).toFloat() / dur.toFloat()).coerceIn(0f, 1f)
            val charCount = (sp.endChar - sp.startChar).coerceAtLeast(1)
            val scaled = frac * charCount
            val localIdx = scaled.toInt().coerceIn(0, charCount - 1)
            val localFrac = (scaled - localIdx).coerceIn(0f, 1f)
            val charOffset = (sp.startChar + localIdx).coerceIn(0, textLen - 1)
            sweepLine = layout.getLineForOffset(charOffset)
            val box = layout.getBoundingBox(charOffset)
            sweepX = box.left + (box.right - box.left) * localFrac
            activeFound = true
            break
        }
    }

    if (!activeFound) return

    val dimColor = Color.White.copy(alpha = dimAlpha)
    for (lineIdx in 0 until layout.lineCount) {
        val top = layout.getLineTop(lineIdx)
        val bottom = layout.getLineBottom(lineIdx)
        val lineH = (bottom - top).coerceAtLeast(1f)
        if (lineIdx > sweepLine) {
            drawRect(
                color = dimColor,
                topLeft = Offset(0f, top),
                size = Size(size.width, lineH),
                blendMode = BlendMode.SrcIn,
            )
        } else if (lineIdx == sweepLine) {
            val fadeW = (lineH * 0.5f).coerceAtLeast(18f)
            val startX = sweepX - fadeW * 0.5f
            val endX = sweepX + fadeW * 0.5f
            drawRect(
                brush = Brush.horizontalGradient(
                    0f to Color.White,
                    1f to dimColor,
                    startX = startX,
                    endX = endX,
                ),
                topLeft = Offset(0f, top),
                size = Size(size.width, lineH),
                blendMode = BlendMode.SrcIn,
            )
        }
    }
}

@Composable
private fun AmllInterludeDots(
    positionMs: Long,
    targetStartMs: Long,
    isPlaying: Boolean,
    modifier: Modifier = Modifier,
) {
    val remaining = (targetStartMs - positionMs).coerceAtLeast(0L)
    val total = targetStartMs.coerceAtLeast(1L)
    val progress = (1f - remaining.toFloat() / total.toFloat()).coerceIn(0f, 1f)
    val phase = if (isPlaying) (positionMs % 1800L) / 1800.0 * 2.0 * PI else 0.0

    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        for (dot in 0..2) {
            val dotFill = ((progress * 3f) - dot).coerceIn(0f, 1f)
            val breath = 0.85f + 0.15f * sin(phase - dot * 0.7).toFloat()
            val alpha = (0.28f + 0.62f * dotFill) * breath
            Box(
                modifier = Modifier
                    .size(11.dp)
                    .graphicsLayer {
                        val s = (0.86f + 0.20f * dotFill) * breath
                        scaleX = s
                        scaleY = s
                        this.alpha = alpha.coerceIn(0.18f, 0.95f)
                    }
                    .clip(CircleShape)
                    .background(Color.White),
            )
        }
    }
}
