package io.luodesk.tablet

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import io.luodesk.tablet.state.AppTab
import io.luodesk.tablet.state.LuoDeskViewModel
import io.luodesk.tablet.state.interpolatePositionMs
import io.luodesk.tablet.ui.components.ApprovalAndToastOverlay
import io.luodesk.tablet.ui.components.FloatingNavDock
import io.luodesk.tablet.ui.components.LiquidPlaylistPopover
import io.luodesk.tablet.ui.components.PairingGlassDialog
import io.luodesk.tablet.ui.components.SettingsGlassSheet
import io.luodesk.tablet.ui.components.TopStatusBar
import io.luodesk.tablet.ui.glass.LiquidGlassScaffoldRoot
import io.luodesk.tablet.ui.glass.VisualQuality
import io.luodesk.tablet.ui.views.AmbientScreen
import io.luodesk.tablet.ui.views.DashboardScreen
import io.luodesk.tablet.ui.views.MusicStageScreen
import io.luodesk.tablet.ui.views.WorkbenchScreen

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        WindowCompat.setDecorFitsSystemWindows(window, false)
        applyImmersiveSystemBars(true)

        setContent {
            val baseDensity = LocalDensity.current
            val boostedDensity = remember(baseDensity) {
                Density(
                    density = baseDensity.density,
                    fontScale = baseDensity.fontScale * 1.15f,
                )
            }
            CompositionLocalProvider(LocalDensity provides boostedDensity) {
                MaterialTheme(colorScheme = darkColorScheme()) {
                    val vm: LuoDeskViewModel = viewModel()
                    val state by vm.uiState.collectAsState()

                    LaunchedEffect(state.keepScreenOn) {
                        if (state.keepScreenOn) {
                            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        } else {
                            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        }
                    }

                    LaunchedEffect(state.immersiveFullscreen) {
                        applyImmersiveSystemBars(state.immersiveFullscreen)
                    }

                    LuoDeskNativeTabletApp(vm = vm)
                }
            }
        }
    }

    private fun applyImmersiveSystemBars(immersive: Boolean) {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        if (immersive) {
            controller.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
        }
    }
}

@Composable
fun LuoDeskNativeTabletApp(vm: LuoDeskViewModel) {
    val state by vm.uiState.collectAsState()

    // Native Android Document Picker supporting both images and videos with persistable URI permission
    val wallpaperPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            vm.setGlobalWallpaperUri(uri)
        }
    }
    val launchWallpaperPicker = {
        wallpaperPicker.launch(arrayOf("image/*", "video/*"))
    }

    // Frame-synced playback position interpolation (buttery smooth on 120Hz/144Hz tablet displays!)
    val music = state.snapshot.music
    var interpolatedPosMs by remember { mutableLongStateOf(music.positionMs) }
    LaunchedEffect(
        music.trackKey,
        music.positionMs,
        music.durationMs,
        music.playbackState,
        music.playbackRate,
        music.serverTimestampMs,
        state.clockOffsetMs,
    ) {
        interpolatedPosMs = interpolatePositionMs(music, System.currentTimeMillis(), state.clockOffsetMs)
        if (!music.isPlaying) return@LaunchedEffect
        while (true) {
            withFrameNanos {
                interpolatedPosMs = interpolatePositionMs(
                    music,
                    System.currentTimeMillis(),
                    state.clockOffsetMs,
                )
            }
        }
    }

    LiquidGlassScaffoldRoot(
        theme = state.theme,
        quality = state.quality,
        nightDim = state.nightDim,
        wallpaperMode = state.wallpaperMode,
        customWallpaper = state.customWallpaper,
    ) {
        // Main Chrome: Top Status Bar + Active View + Bottom Floating Nav Dock
        Column(modifier = Modifier.fillMaxSize()) {
            TopStatusBar(
                state = state,
                onOpenPairing = { vm.setPairingModalOpen(true) },
                onToggleKeepAwake = { vm.toggleKeepScreenOn() },
                onToggleFullscreen = { vm.toggleImmersiveFullscreen() },
                onOpenSettings = { vm.setSettingsOpen(true) },
            )

            Box(
                modifier = Modifier
                    .weight(1f)
                    .padding(bottom = 82.dp)
            ) {
                Crossfade(
                    targetState = state.activeTab,
                    animationSpec = tween(220),
                    label = "tabCrossfade",
                ) { tab ->
                    when (tab) {
                        AppTab.DASHBOARD -> DashboardScreen(
                            state = state,
                            interpolatedPosMs = interpolatedPosMs,
                            resolveCoverUrl = vm::resolveCoverUrl,
                            onOpenPairing = { vm.setPairingModalOpen(true) },
                            onEnableDemo = { vm.enableDemoMode() },
                            onEnterMusicStage = { vm.setActiveTab(AppTab.MUSIC) },
                            onControlMusic = vm::controlMusic,
                            onOpenPlaylist = { vm.setPlaylistOpen(true) },
                            onOpenWorkbench = vm::openSessionInWorkbench,
                        )
                        AppTab.WORKBENCH -> WorkbenchScreen(
                            state = state,
                            onSelectAgent = vm::selectAgent,
                            onSelectSession = vm::selectSession,
                            onCreateSession = vm::createSession,
                            onSendMessage = vm::sendMessage,
                            onAbortSession = vm::abortSession,
                        )
                        AppTab.MUSIC -> MusicStageScreen(
                            state = state,
                            interpolatedPosMs = interpolatedPosMs,
                            resolveCoverUrl = vm::resolveCoverUrl,
                            onControlMusic = vm::controlMusic,
                            onOpenPlaylist = { vm.setPlaylistOpen(true) },
                        )
                        AppTab.AMBIENT -> AmbientScreen(
                            state = state,
                            onPickGlobalWallpaper = launchWallpaperPicker,
                            onClearGlobalWallpaper = { vm.clearCustomWallpaper() },
                            onToggleNightDim = { vm.setNightDim(!state.nightDim) },
                            onToggleEco = {
                                vm.setQuality(
                                    if (state.quality == VisualQuality.ECO) VisualQuality.ULTRA
                                    else VisualQuality.ECO
                                )
                            },
                            onControlMusic = vm::controlMusic,
                            onEnterMusicStage = { vm.setActiveTab(AppTab.MUSIC) },
                        )
                    }
                }
            }
        }

        // Bottom Floating Liquid Glass Navigation Dock
        FloatingNavDock(
            activeTab = state.activeTab,
            pendingApprovalCount = state.pendingApprovals.size,
            onSelectTab = vm::setActiveTab,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 14.dp),
        )

        // Right-Docked Pop-Out Liquid Glass Playlist Sheet
        LiquidPlaylistPopover(
            open = state.playlistOpen,
            playlist = state.playlist,
            loading = state.playlistLoading,
            error = state.playlistError,
            currentSongId = music.songId ?: state.playlist?.currentSongId,
            onClose = { vm.setPlaylistOpen(false) },
            onRefresh = { vm.refreshPlaylist() },
            onSelectTrack = { songId ->
                vm.controlMusic(io.luodesk.tablet.protocol.MusicControlPayload(action = "play_track", songId = songId))
            },
        )

        // Global Settings & Wallpaper Sheet
        SettingsGlassSheet(
            open = state.settingsOpen,
            state = state,
            onClose = { vm.setSettingsOpen(false) },
            onPickWallpaper = launchWallpaperPicker,
            onClearWallpaper = { vm.clearCustomWallpaper() },
            onSelectWallpaperMode = vm::setWallpaperMode,
            onSelectTheme = vm::setTheme,
            onSelectQuality = vm::setQuality,
            onToggleKeepAwake = { vm.toggleKeepScreenOn() },
            onToggleNightDim = vm::setNightDim,
        )

        // Pairing Dialog
        PairingGlassDialog(
            open = state.pairingModalOpen,
            state = state,
            onClose = { vm.setPairingModalOpen(false) },
            onPair = vm::completePairing,
            onEnableDemo = { vm.enableDemoMode() },
            onDisconnect = { vm.disconnectAndUnpair() },
        )

        // Floating Approvals & Toast Overlay
        ApprovalAndToastOverlay(
            pendingApproval = state.pendingApprovals.firstOrNull(),
            completionNotices = state.completionNotices,
            toastMessage = state.toastMessage,
            onResolveApproval = { item, decision -> vm.resolveApproval(item, decision) },
            onDismissNotice = vm::dismissCompletionNotice,
            onClearToast = { vm.clearToast() },
            modifier = Modifier.align(Alignment.TopEnd),
        )
    }
}
