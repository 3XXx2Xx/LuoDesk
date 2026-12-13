package io.luodesk.tablet.ui.glass

import android.graphics.RuntimeShader
import android.net.Uri
import android.view.ViewGroup
import androidx.annotation.OptIn
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import com.kyant.backdrop.Backdrop
import com.kyant.backdrop.backdrops.LayerBackdrop
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberLayerBackdrop
import com.kyant.backdrop.drawBackdrop
import com.kyant.backdrop.effects.blur
import com.kyant.backdrop.effects.lens
import com.kyant.backdrop.effects.vibrancy
import com.kyant.shapes.Capsule

enum class ThemeId(
    val id: String,
    val displayName: String,
    val subtitle: String,
    val bgDeep: Color,
    val bgMid: Color,
    val orbPrimary: Color,
    val orbSecondary: Color,
    val orbTertiary: Color,
    val accent: Color,
    val isLight: Boolean = false,
) {
    LUO_CYAN(
        id = "luo-cyan",
        displayName = "天青流光",
        subtitle = "#66CCFF 原创天青光谱",
        bgDeep = Color(0xFF061626),
        bgMid = Color(0xFF0E2C47),
        orbPrimary = Color(0xFF66CCFF),
        orbSecondary = Color(0xFF45E3C8),
        orbTertiary = Color(0xFF7B9DFF),
        accent = Color(0xFF66CCFF),
    ),
    OCEAN_GLASS(
        id = "ocean-glass",
        displayName = "深海琉璃",
        subtitle = "沉静蔚蓝与冰川折射",
        bgDeep = Color(0xFF051322),
        bgMid = Color(0xFF0D2842),
        orbPrimary = Color(0xFF38BDF8),
        orbSecondary = Color(0xFF2563EB),
        orbTertiary = Color(0xFF2DD4BF),
        accent = Color(0xFF56CCF2),
    ),
    MIDNIGHT_INDIGO(
        id = "midnight-indigo",
        displayName = "午夜星岚",
        subtitle = "紫靛星云高对比护眼",
        bgDeep = Color(0xFF0B0D21),
        bgMid = Color(0xFF1A1E44),
        orbPrimary = Color(0xFF818CF8),
        orbSecondary = Color(0xFFC084FC),
        orbTertiary = Color(0xFF38BDF8),
        accent = Color(0xFFA5B4FC),
    ),
    AURORA_MINT(
        id = "aurora-mint",
        displayName = "极光青翠",
        subtitle = "翡翠微光与清透水感",
        bgDeep = Color(0xFF041C1A),
        bgMid = Color(0xFF0C3531),
        orbPrimary = Color(0xFF34D399),
        orbSecondary = Color(0xFF22D3EE),
        orbTertiary = Color(0xFFA7F3D0),
        accent = Color(0xFF4ADE80),
    ),
    SUNSET_AMBER(
        id = "sunset-amber",
        displayName = "暮色琥珀",
        subtitle = "暖金落日与柔光微醺",
        bgDeep = Color(0xFF1F110B),
        bgMid = Color(0xFF3B2014),
        orbPrimary = Color(0xFFFB923C),
        orbSecondary = Color(0xFFF472B6),
        orbTertiary = Color(0xFFFACC15),
        accent = Color(0xFFFBBF24),
    ),
    FROST_WHITE(
        id = "frost-white",
        displayName = "霜白冰晶",
        subtitle = "明净白昼毛玻璃质感",
        bgDeep = Color(0xFFBFD7EA),
        bgMid = Color(0xFFDDECF7),
        orbPrimary = Color(0xFF60A5FA),
        orbSecondary = Color(0xFF38BDF8),
        orbTertiary = Color(0xFF818CF8),
        accent = Color(0xFF0284C7),
        isLight = true,
    );

    companion object {
        fun fromId(raw: String?): ThemeId = entries.firstOrNull { it.id == raw } ?: LUO_CYAN
    }
}

enum class VisualQuality(
    val id: String,
    val label: String,
    val description: String,
    val blurDp: Float,
    val enableLens: Boolean,
    val enableDispersion: Boolean,
    val enableFluidShader: Boolean,
) {
    ULTRA(
        id = "ultra",
        label = "极致液态",
        description = "全速 120Hz AGSL 光学折射、色散、实时毛玻璃与流体光场",
        blurDp = 24f,
        enableLens = true,
        enableDispersion = true,
        enableFluidShader = true,
    ),
    BALANCED(
        id = "balanced",
        label = "均衡流畅",
        description = "实时模糊与温和折射，关闭色散以降低长时间亮屏发热",
        blurDp = 16f,
        enableLens = true,
        enableDispersion = false,
        enableFluidShader = true,
    ),
    ECO(
        id = "eco",
        label = "省电静谧",
        description = "关闭实时光学折射与动态流光，最低 GPU 功耗常驻桌搭",
        blurDp = 0f,
        enableLens = false,
        enableDispersion = false,
        enableFluidShader = false,
    );

    companion object {
        fun fromId(raw: String?): VisualQuality = entries.firstOrNull { it.id == raw } ?: ULTRA
    }
}

enum class WallpaperMode(val id: String, val label: String) {
    CUSTOM("custom", "自定义全局壁纸"),
    DEFAULT("default", "静谧光谱渐变"),
    DYNAMIC("dynamic", "动态液态流光");

    companion object {
        fun fromId(raw: String?): WallpaperMode = entries.firstOrNull { it.id == raw } ?: DYNAMIC
    }
}

data class CustomWallpaperConfig(
    val uri: String,
    val isVideo: Boolean,
    val name: String,
)

data class GlassEnvironment(
    val backdrop: LayerBackdrop,
    val theme: ThemeId,
    val quality: VisualQuality,
    val nightDim: Boolean,
) {
    val textPrimary: Color
        get() = if (theme.isLight) Color(0xFF0C1E33) else Color(0xFFF4F9FF)
    val textSecondary: Color
        get() = if (theme.isLight) Color(0xCC163252) else Color(0xC8E4F1FF)
    val textMuted: Color
        get() = if (theme.isLight) Color(0x8824476B) else Color(0x90CFE4FA)
    val surfaceTint: Color
        get() = if (theme.isLight) Color(0x62FFFFFF) else Color(0x46142C4A)
    val surfaceTintElevated: Color
        get() = if (theme.isLight) Color(0x78FFFFFF) else Color(0x52183558)
    val surfaceTintPopover: Color
        get() = if (theme.isLight) Color(0x88FFFFFF) else Color(0x64163458)
    val rimLight: Color
        get() = if (theme.isLight) Color(0x99FFFFFF) else Color(0x48D8EEFF)
}

val LocalGlassEnv = compositionLocalOf<GlassEnvironment> {
    error("LocalGlassEnv not provided")
}

// Ported directly from LuoDesk WebGL2 fluid ambient light shader -> Android 13+/16 native AGSL
private const val FLUID_LIQUID_AGSL = """
uniform float2 u_resolution;
uniform float u_time;
uniform float3 u_bgDeep;
uniform float3 u_bgMid;
uniform float3 u_orbA;
uniform float3 u_orbB;
uniform float3 u_orbC;
uniform float u_isLight;

float hash(float2 p) {
    return fract(sin(dot(p, float2(127.1, 311.7))) * 43758.5453123);
}

float noise(float2 p) {
    float2 i = floor(p);
    float2 f = fract(p);
    float2 u = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(hash(i + float2(0.0, 0.0)), hash(i + float2(1.0, 0.0)), u.x),
        mix(hash(i + float2(0.0, 1.0)), hash(i + float2(1.0, 1.0)), u.x),
        u.y
    );
}

half4 main(float2 fragCoord) {
    float2 uv = fragCoord / max(u_resolution, float2(1.0, 1.0));
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    float2 p = float2((uv.x - 0.5) * aspect, uv.y - 0.5);

    float t = u_time * 0.18;
    float w1 = noise(p * 1.9 + float2(t * 0.7, -t * 0.5)) * 0.18;
    float w2 = noise(p * 3.1 + float2(-t * 0.45, t * 0.65) + w1) * 0.11;
    float2 q = p + float2(w1, w2);

    float2 c1 = float2(sin(t * 0.9) * 0.42 - 0.25, cos(t * 0.7) * 0.22 + 0.12);
    float2 c2 = float2(cos(t * 0.65) * 0.38 + 0.32, sin(t * 0.85) * 0.26 - 0.16);
    float2 c3 = float2(sin(t * 0.45 + 1.4) * 0.28, cos(t * 0.55 + 2.1) * 0.28);

    float g1 = exp(-dot(q - c1, q - c1) * 2.5);
    float g2 = exp(-dot(q - c2, q - c2) * 2.9);
    float g3 = exp(-dot(q - c3, q - c3) * 3.4);

    float3 base = mix(u_bgDeep, u_bgMid, smoothstep(0.0, 1.0, uv.y * 0.75 + uv.x * 0.25));
    float strength = mix(0.58, 0.34, u_isLight);

    float3 col = base;
    col = mix(col, u_orbA, clamp(g1 * strength, 0.0, 0.75));
    col = mix(col, u_orbB, clamp(g2 * strength * 0.85, 0.0, 0.70));
    col = mix(col, u_orbC, clamp(g3 * strength * 0.65, 0.0, 0.55));

    float caustic = sin((q.x * 5.2 + q.y * 3.8) + t * 2.2) * 0.5 + 0.5;
    float causticMask = smoothstep(0.35, 0.95, g1 + g2 * 0.7) * caustic * mix(0.06, 0.04, u_isLight);
    col += float3(causticMask);

    float vig = smoothstep(1.35, 0.22, length(p));
    col *= mix(0.84, 1.0, mix(vig, 1.0, u_isLight * 0.65));

    return half4(half3(col), 1.0);
}
"""

@Composable
fun LiquidGlassScaffoldRoot(
    theme: ThemeId,
    quality: VisualQuality,
    nightDim: Boolean,
    wallpaperMode: WallpaperMode,
    customWallpaper: CustomWallpaperConfig?,
    content: @Composable BoxScope.() -> Unit,
) {
    val backdrop = rememberLayerBackdrop()
    val env = remember(backdrop, theme, quality, nightDim) {
        GlassEnvironment(backdrop, theme, quality, nightDim)
    }

    CompositionLocalProvider(LocalGlassEnv provides env) {
        Box(modifier = Modifier.fillMaxSize()) {
            // Layer 1: Global Wallpaper / Video Wallpaper / Native AGSL Fluid Light Field
            // Captured into `backdrop` so every Liquid Glass surface refracts it in real time!
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .layerBackdrop(backdrop)
            ) {
                GlobalBackdropMediaLayer(
                    theme = theme,
                    quality = quality,
                    wallpaperMode = wallpaperMode,
                    customWallpaper = customWallpaper,
                )
                if (nightDim) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color(0x6B02060C))
                    )
                }
            }

            // Layer 2+: Interactive Liquid Glass UI foreground
            content()
        }
    }
}

@Composable
private fun GlobalBackdropMediaLayer(
    theme: ThemeId,
    quality: VisualQuality,
    wallpaperMode: WallpaperMode,
    customWallpaper: CustomWallpaperConfig?,
) {
    val showCustom = wallpaperMode == WallpaperMode.CUSTOM && customWallpaper != null
    val showDynamicFluid = !showCustom && wallpaperMode == WallpaperMode.DYNAMIC && quality.enableFluidShader

    when {
        showCustom && customWallpaper != null -> {
            if (customWallpaper.isVideo) {
                LoopingVideoWallpaper(uriString = customWallpaper.uri)
            } else {
                AsyncImage(
                    model = Uri.parse(customWallpaper.uri),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            WallpaperReadabilityVeil()
        }
        showDynamicFluid -> {
            NativeAgslFluidField(theme = theme)
        }
        else -> {
            StaticThemeSpectrumBackdrop(theme = theme)
        }
    }
}

@Composable
private fun StaticThemeSpectrumBackdrop(theme: ThemeId) {
    Canvas(modifier = Modifier.fillMaxSize()) {
        drawRect(
            brush = Brush.linearGradient(
                colors = listOf(theme.bgDeep, theme.bgMid, theme.bgDeep),
                start = Offset.Zero,
                end = Offset(size.width, size.height),
            )
        )
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(theme.orbPrimary.copy(alpha = 0.38f), Color.Transparent),
                center = Offset(size.width * 0.24f, size.height * 0.28f),
                radius = size.maxDimension * 0.52f,
            ),
            radius = size.maxDimension * 0.52f,
            center = Offset(size.width * 0.24f, size.height * 0.28f),
        )
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(theme.orbSecondary.copy(alpha = 0.30f), Color.Transparent),
                center = Offset(size.width * 0.78f, size.height * 0.72f),
                radius = size.maxDimension * 0.48f,
            ),
            radius = size.maxDimension * 0.48f,
            center = Offset(size.width * 0.78f, size.height * 0.72f),
        )
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(theme.orbTertiary.copy(alpha = 0.22f), Color.Transparent),
                center = Offset(size.width * 0.56f, size.height * 0.36f),
                radius = size.maxDimension * 0.38f,
            ),
            radius = size.maxDimension * 0.38f,
            center = Offset(size.width * 0.56f, size.height * 0.36f),
        )
    }
}

@Composable
private fun WallpaperReadabilityVeil() {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    0f to Color(0x3D0A1626),
                    0.45f to Color(0x240A1626),
                    1f to Color(0x57081220),
                )
            )
    )
}

@OptIn(UnstableApi::class)
@Composable
private fun LoopingVideoWallpaper(uriString: String) {
    val context = LocalContext.current
    val player = remember(uriString) {
        ExoPlayer.Builder(context).build().apply {
            setMediaItem(MediaItem.fromUri(Uri.parse(uriString)))
            repeatMode = Player.REPEAT_MODE_ALL
            volume = 0f
            playWhenReady = true
            prepare()
        }
    }
    DisposableEffect(player) {
        onDispose { player.release() }
    }
    AndroidView(
        factory = { ctx ->
            PlayerView(ctx).apply {
                useController = false
                resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                )
                this.player = player
            }
        },
        update = { it.player = player },
        modifier = Modifier.fillMaxSize(),
    )
}

@Composable
private fun NativeAgslFluidField(theme: ThemeId) {
    val shader = remember { RuntimeShader(FLUID_LIQUID_AGSL) }
    var elapsedSec by remember { mutableFloatStateOf(0f) }

    LaunchedEffect(Unit) {
        val startNanos = withFrameNanos { it }
        while (true) {
            withFrameNanos { now ->
                elapsedSec = (now - startNanos) / 1_000_000_000f
            }
        }
    }

    Canvas(modifier = Modifier.fillMaxSize()) {
        shader.setFloatUniform("u_resolution", size.width, size.height)
        shader.setFloatUniform("u_time", elapsedSec)
        shader.setFloatUniform("u_bgDeep", theme.bgDeep.red, theme.bgDeep.green, theme.bgDeep.blue)
        shader.setFloatUniform("u_bgMid", theme.bgMid.red, theme.bgMid.green, theme.bgMid.blue)
        shader.setFloatUniform("u_orbA", theme.orbPrimary.red, theme.orbPrimary.green, theme.orbPrimary.blue)
        shader.setFloatUniform("u_orbB", theme.orbSecondary.red, theme.orbSecondary.green, theme.orbSecondary.blue)
        shader.setFloatUniform("u_orbC", theme.orbTertiary.red, theme.orbTertiary.green, theme.orbTertiary.blue)
        shader.setFloatUniform("u_isLight", if (theme.isLight) 1f else 0f)
        drawRect(brush = ShaderBrush(shader))
    }
}

/**
 * Primary Liquid Glass container powered by Kyant0 Backdrop 2.0.2 real GPU AGSL refraction & blur.
 */
@Composable
fun LiquidGlassCard(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 26.dp,
    tint: Color? = null,
    refractionHeight: Dp = 14.dp,
    refractionAmount: Dp = 28.dp,
    blurRadius: Dp? = null,
    borderColor: Color? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val env = LocalGlassEnv.current
    val shape: Shape = remember(cornerRadius) { RoundedCornerShape(cornerRadius) }
    val resolvedTint = tint ?: env.surfaceTintElevated
    val resolvedBorder = borderColor ?: env.rimLight
    val resolvedBlur = blurRadius ?: env.quality.blurDp.dp

    val glassModifier = if (env.quality == VisualQuality.ECO) {
        Modifier
            .clip(shape)
            .background(resolvedTint.copy(alpha = 0.78f))
            .border(1.dp, resolvedBorder, shape)
    } else {
        Modifier
            .drawBackdrop(
                backdrop = env.backdrop,
                shape = { shape },
                effects = {
                    vibrancy()
                    if (resolvedBlur > 0.dp) {
                        blur(resolvedBlur.toPx())
                    }
                    if (env.quality.enableLens) {
                        lens(
                            refractionHeight = refractionHeight.toPx(),
                            refractionAmount = refractionAmount.toPx(),
                            depthEffect = true,
                            chromaticAberration = env.quality.enableDispersion,
                        )
                    }
                },
                onDrawSurface = {
                    drawRect(resolvedTint)
                },
            )
            .border(1.dp, resolvedBorder, shape)
    }

    Box(
        modifier = modifier.then(glassModifier),
        content = content,
    )
}

@Composable
fun LiquidGlassCapsule(
    modifier: Modifier = Modifier,
    tint: Color? = null,
    borderColor: Color? = null,
    refractionHeight: Dp = 10.dp,
    refractionAmount: Dp = 22.dp,
    content: @Composable BoxScope.() -> Unit,
) {
    val env = LocalGlassEnv.current
    val shape = Capsule()
    val resolvedTint = tint ?: env.surfaceTint
    val resolvedBorder = borderColor ?: env.rimLight

    val glassModifier = if (env.quality == VisualQuality.ECO) {
        Modifier
            .clip(CircleShape)
            .background(resolvedTint.copy(alpha = 0.80f))
            .border(1.dp, resolvedBorder, CircleShape)
    } else {
        Modifier
            .drawBackdrop(
                backdrop = env.backdrop,
                shape = { shape },
                effects = {
                    vibrancy()
                    blur((env.quality.blurDp * 0.7f).dp.toPx())
                    if (env.quality.enableLens) {
                        lens(
                            refractionHeight = refractionHeight.toPx(),
                            refractionAmount = refractionAmount.toPx(),
                            depthEffect = true,
                            chromaticAberration = env.quality.enableDispersion,
                        )
                    }
                },
                onDrawSurface = {
                    drawRect(resolvedTint)
                },
            )
            .border(1.dp, resolvedBorder, CircleShape)
    }

    Box(
        modifier = modifier.then(glassModifier),
        content = content,
    )
}

@Composable
fun LiquidGlassButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    accent: Boolean = false,
    tint: Color? = null,
    horizontalPadding: Dp = 16.dp,
    verticalPadding: Dp = 10.dp,
    content: @Composable RowScope.() -> Unit,
) {
    val env = LocalGlassEnv.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed && enabled) 0.94f else 1f,
        animationSpec = spring(stiffness = 520f, dampingRatio = 0.65f),
        label = "btnScale",
    )
    val fillTint = tint ?: when {
        accent -> env.theme.accent.copy(alpha = 0.28f)
        else -> Color.White.copy(alpha = 0.10f)
    }
    val rim = if (accent) env.theme.accent.copy(alpha = 0.62f) else env.rimLight

    Row(
        modifier = modifier
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
                alpha = if (enabled) 1f else 0.45f
            }
            .clip(CircleShape)
            .background(fillTint)
            .border(1.dp, rim, CircleShape)
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled,
                role = Role.Button,
                onClick = onClick,
            )
            .padding(horizontal = horizontalPadding, vertical = verticalPadding),
        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

@Composable
fun LiquidGlassIconButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = 42.dp,
    enabled: Boolean = true,
    active: Boolean = false,
    activeTint: Color? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val env = LocalGlassEnv.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed && enabled) 0.89f else 1f,
        animationSpec = spring(stiffness = 540f, dampingRatio = 0.62f),
        label = "iconBtnScale",
    )
    val tint = when {
        active && activeTint != null -> activeTint.copy(alpha = 0.22f)
        active -> env.theme.accent.copy(alpha = 0.24f)
        else -> Color.White.copy(alpha = 0.08f)
    }
    val border = when {
        active && activeTint != null -> activeTint.copy(alpha = 0.56f)
        active -> env.theme.accent.copy(alpha = 0.54f)
        else -> Color.White.copy(alpha = 0.16f)
    }

    Box(
        modifier = modifier
            .size(size)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
                alpha = if (enabled) 1f else 0.42f
            }
            .clip(CircleShape)
            .background(tint)
            .border(1.dp, border, CircleShape)
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled,
                role = Role.Button,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
        content = content,
    )
}

@Composable
fun GlassStatusPill(
    modifier: Modifier = Modifier,
    tint: Color = Color.White.copy(alpha = 0.10f),
    borderColor: Color = Color.White.copy(alpha = 0.20f),
    content: @Composable RowScope.() -> Unit,
) {
    Row(
        modifier = modifier
            .clip(CircleShape)
            .background(tint)
            .border(1.dp, borderColor, CircleShape)
            .padding(horizontal = 10.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}
