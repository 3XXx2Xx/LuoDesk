import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type {
  ConnectionTransport,
  CreateSessionRequest,
  MusicControlPayload,
  MusicPlaylistResponse,
  ResolveApprovalPayload,
  StateSnapshot,
  TransportStatus,
} from "../protocol/types";
import { LuoDeskApiClient, LuoDeskApiError, normalizeBaseUrl } from "../services/api";
import { LuoDeskWsClient, type WsConnectionStatus } from "../services/wsClient";
import {
  createDemoHighRiskApproval,
  createDemoSessionDetails,
  createDemoSnapshot,
  createDemoTransportStatus,
} from "../services/demoData";
import {
  applyDomainEvent,
  createEmptySnapshot,
  mergeSessionDetail,
  type CompletionNotice,
  type DomainStoreState,
  type SessionDetailCache,
} from "./eventReducer";
import { useTheme } from "../design-system";

export type AppView = "dashboard" | "workbench" | "music" | "ambient";

const STORAGE_TOKEN_KEY = "luodesk.deviceToken";
const STORAGE_DEVICE_ID_KEY = "luodesk.deviceId";
const STORAGE_BASE_URL_KEY = "luodesk.serverBaseUrl";

function loadStorage(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function saveStorage(key: string, value: string): void {
  try {
    if (value) {
      localStorage.setItem(key, value);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}

export function detectActiveTransport(baseUrl: string, transports: TransportStatus | null): ConnectionTransport {
  const effectiveUrl = baseUrl || (typeof window !== "undefined" ? window.location.origin : "");
  try {
    const parsed = new URL(effectiveUrl);
    if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") {
      return "usb_adb";
    }
    const matched = transports?.endpoints.find((ep) => ep.url.startsWith(parsed.origin));
    if (matched) {
      return matched.transport;
    }
    if (parsed.hostname.startsWith("192.168.42.") || parsed.hostname.startsWith("192.168.137.")) {
      return "usb_rndis";
    }
    if (parsed.hostname.startsWith("192.168.44.")) {
      return "bluetooth_pan";
    }
  } catch {
    // ignore URL parse error
  }
  return "lan_wifi";
}

interface AppContextValue {
  // Navigation & overlays
  activeView: AppView;
  setActiveView: (view: AppView) => void;
  selectedAgentId: string | null;
  selectedSessionId: string | null;
  openSessionInWorkbench: (agentId: string, sessionId?: string) => void;
  pairingModalOpen: boolean;
  setPairingModalOpen: (open: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  aboutOpen: boolean;
  setAboutOpen: (open: boolean) => void;
  autoHideDock: boolean;
  setAutoHideDock: (val: boolean) => void;

  // Connection & DEMO boundary
  serverBaseUrl: string;
  setServerBaseUrl: (url: string) => void;
  deviceId: string | null;
  isPaired: boolean;
  connectionStatus: WsConnectionStatus;
  connectionReason?: string;
  clockOffsetMs: number;
  rttMs: number;
  transports: TransportStatus | null;
  activeTransport: ConnectionTransport;
  refreshTransports: () => Promise<void>;
  bindUsbAdb: () => Promise<void>;
  completePairing: (codeOrToken: string, deviceName: string) => Promise<void>;
  disconnectAndUnpair: () => void;

  demoMode: boolean;
  enableDemoMode: () => void;
  disableDemoMode: () => void;
  triggerDemoApproval: () => void;
  triggerDemoCompletion: () => void;

  // Domain state
  snapshot: StateSnapshot;
  sessionDetails: Record<string, SessionDetailCache>;
  completionNotices: CompletionNotice[];
  dismissCompletionNotice: (id: string) => void;
  resolveCoverUrl: (coverUrl?: string) => string | undefined;

  // Actions
  loadSessionDetail: (sessionId: string) => Promise<void>;
  createSession: (payload: CreateSessionRequest) => Promise<void>;
  sendMessage: (sessionId: string, agentId: string, content: string) => Promise<void>;
  abortSession: (sessionId: string, agentId: string) => Promise<void>;
  resolveApproval: (approvalId: string, payload: ResolveApprovalPayload) => Promise<void>;
  controlMusic: (payload: MusicControlPayload) => Promise<void>;
  getMusicPlaylist: () => Promise<MusicPlaylistResponse>;

  // Tablet PWA utilities
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  toggleWakeLock: () => Promise<void>;
  isFullscreen: boolean;
  toggleFullscreen: () => Promise<void>;
  toastError: string | null;
  clearToastError: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { syncAlbumCover } = useTheme();

  const [activeView, setActiveView] = useState<AppView>("dashboard");
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [pairingModalOpen, setPairingModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [autoHideDock, setAutoHideDock] = useState(false);

  const [serverBaseUrl, setServerBaseUrlState] = useState<string>(() =>
    normalizeBaseUrl(loadStorage(STORAGE_BASE_URL_KEY)),
  );
  const [deviceToken, setDeviceToken] = useState<string | null>(() => loadStorage(STORAGE_TOKEN_KEY) || null);
  const [deviceId, setDeviceId] = useState<string | null>(() => loadStorage(STORAGE_DEVICE_ID_KEY) || null);

  const [demoMode, setDemoMode] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<WsConnectionStatus>("disconnected");
  const [connectionReason, setConnectionReason] = useState<string | undefined>(undefined);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [rttMs, setRttMs] = useState(0);
  const [transports, setTransports] = useState<TransportStatus | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);

  const [store, setStore] = useState<DomainStoreState>(() => ({
    snapshot: createEmptySnapshot(),
    sessionDetails: {},
    completionNotices: [],
  }));

  // Wake Lock & Fullscreen (Keep-Awake enabled by default for always-on tablet desk mode)
  const [keepAwakeWanted, setKeepAwakeWanted] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("luodesk.keepAwake");
      return saved === null ? true : saved === "1";
    } catch {
      return true;
    }
  });
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const wakeLockSupported = typeof navigator !== "undefined" && "wakeLock" in navigator;

  const apiClient = useMemo(
    () => new LuoDeskApiClient(serverBaseUrl, deviceToken),
    [serverBaseUrl, deviceToken],
  );

  const setServerBaseUrl = useCallback((url: string) => {
    const normalized = normalizeBaseUrl(url);
    setServerBaseUrlState(normalized);
    saveStorage(STORAGE_BASE_URL_KEY, normalized);
  }, []);

  const refreshTransports = useCallback(async () => {
    try {
      const status = await apiClient.getTransports();
      setTransports(status);
    } catch {
      if (demoMode) {
        setTransports(createDemoTransportStatus());
      }
    }
  }, [apiClient, demoMode]);

  useEffect(() => {
    void refreshTransports();
  }, [refreshTransports]);

  // Connect real WebSocket whenever a real deviceToken is present
  useEffect(() => {
    if (!deviceToken) {
      setConnectionStatus("disconnected");
      return;
    }

    const wsClient = new LuoDeskWsClient(
      {
        baseUrl: serverBaseUrl,
        token: deviceToken,
      },
      {
        onStatusChange: (status, reason) => {
          setConnectionStatus(status);
          setConnectionReason(reason);
          if (status === "connected") {
            // Connecting to real backend immediately disables DEMO mode.
            setDemoMode(false);
          }
        },
        onSnapshot: (snapshot) => {
          setDemoMode(false);
          setStore((prev) => ({
            ...prev,
            snapshot,
            lastConnectionNote: undefined,
          }));
        },
        onEvent: (envelope) => {
          setDemoMode(false);
          setStore((prev) =>
            applyDomainEvent(prev, envelope.event, envelope.seq, envelope.timestampMs),
          );
        },
        onClockOffset: (offset, rtt) => {
          setClockOffsetMs(offset);
          setRttMs(rtt);
        },
        onAuthError: (_code, message) => {
          setToastError(`设备授权失效：${message}`);
          setDeviceToken(null);
          saveStorage(STORAGE_TOKEN_KEY, "");
          setPairingModalOpen(true);
        },
      },
    );

    wsClient.connect();
    return () => {
      wsClient.disconnect();
    };
  }, [deviceToken, serverBaseUrl]);

  // Sync album cover for album-adaptive theme
  const resolveCoverUrl = useCallback(
    (coverUrl?: string) => apiClient.resolveAssetUrl(coverUrl),
    [apiClient],
  );

  useEffect(() => {
    const resolved = resolveCoverUrl(store.snapshot.music.coverUrl);
    syncAlbumCover(resolved);
  }, [store.snapshot.music.coverUrl, resolveCoverUrl, syncAlbumCover]);

  // Periodic music & cover consistency monitor (catches late cover/heart/mode updates if WS missed a beat)
  useEffect(() => {
    if (demoMode || !deviceToken || connectionStatus !== "connected") {
      return;
    }
    let cancelled = false;
    const syncMusicState = async () => {
      try {
        const latest = await apiClient.getMusicState();
        if (cancelled) return;
        setStore((prev) => {
          const cur = prev.snapshot.music;
          const changed =
            cur.connected !== latest.connected ||
            cur.trackKey !== latest.trackKey ||
            cur.songId !== latest.songId ||
            cur.coverUrl !== latest.coverUrl ||
            cur.liked !== latest.liked ||
            cur.playMode !== latest.playMode ||
            cur.playlistCount !== latest.playlistCount ||
            cur.title !== latest.title ||
            cur.artist !== latest.artist ||
            cur.album !== latest.album;
          if (!changed) return prev;
          return applyDomainEvent(
            prev,
            {
              type: "MusicChanged",
              music: {
                ...latest,
                lyrics: latest.lyrics ?? (cur.trackKey === latest.trackKey ? cur.lyrics : undefined),
              },
            },
            undefined,
            latest.serverTimestampMs || Date.now(),
          );
        });
      } catch {
        // Ignore transient poll errors; WS remains primary transport
      }
    };
    const timer = window.setInterval(() => {
      void syncMusicState();
    }, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [apiClient, connectionStatus, demoMode, deviceToken]);

  // Fullscreen event sync
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (!wakeLockSupported || wakeLockRef.current) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    try {
      const sentinel = await navigator.wakeLock.request("screen");
      sentinel.addEventListener("release", () => {
        wakeLockRef.current = null;
        setWakeLockActive(false);
      });
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
    } catch {
      // Some Android browsers require a user gesture or secure context; retry on next tap
    }
  }, [wakeLockSupported]);

  // Auto-acquire & re-acquire Wake Lock on visibility restore or first touch/click
  useEffect(() => {
    if (!keepAwakeWanted) {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
      setWakeLockActive(false);
      return;
    }
    void acquireWakeLock();
    const onResume = () => {
      if (document.visibilityState === "visible") {
        void acquireWakeLock();
      }
    };
    const onGesture = () => {
      if (!wakeLockRef.current) {
        void acquireWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onResume);
    window.addEventListener("pointerdown", onGesture, { passive: true });
    return () => {
      document.removeEventListener("visibilitychange", onResume);
      window.removeEventListener("pointerdown", onGesture);
    };
  }, [keepAwakeWanted, acquireWakeLock]);

  const toggleWakeLock = useCallback(async () => {
    if (keepAwakeWanted) {
      setKeepAwakeWanted(false);
      saveStorage("luodesk.keepAwake", "0");
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
      setWakeLockActive(false);
      return;
    }
    setKeepAwakeWanted(true);
    saveStorage("luodesk.keepAwake", "1");
    if (!wakeLockSupported) {
      setToastError("当前环境不支持原生 Wake Lock（使用有线 USB http://127.0.0.1:17890 可原生不息屏）");
      return;
    }
    try {
      const sentinel = await navigator.wakeLock.request("screen");
      sentinel.addEventListener("release", () => {
        wakeLockRef.current = null;
        setWakeLockActive(false);
      });
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
    } catch {
      setToastError("无法开启屏幕常亮：请在有线 USB (127.0.0.1) 或 HTTPS 安全上下文下使用");
    }
  }, [keepAwakeWanted, wakeLockSupported]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setToastError("当前浏览器拒绝了全屏请求，可通过添加到主屏幕以 PWA 全屏启动");
    }
  }, []);

  const enableDemoMode = useCallback(() => {
    if (connectionStatus === "connected") {
      setToastError("已连接真实后端，无法开启离线 DEMO 模式");
      return;
    }
    const now = Date.now();
    const demoSnap = createDemoSnapshot(now);
    const details = createDemoSessionDetails(now);
    const mappedDetails: Record<string, SessionDetailCache> = {};
    for (const [sid, detail] of Object.entries(details)) {
      mappedDetails[sid] = {
        messages: detail.messages,
        tools: detail.tools,
        diffs: detail.diffs,
      };
    }
    setDemoMode(true);
    setTransports(createDemoTransportStatus());
    setStore({
      snapshot: demoSnap,
      sessionDetails: mappedDetails,
      completionNotices: [],
    });
    setSelectedAgentId(demoSnap.agents[0]?.id ?? null);
    setSelectedSessionId(demoSnap.sessions[0]?.id ?? null);
  }, [connectionStatus]);

  const disableDemoMode = useCallback(() => {
    setDemoMode(false);
    setStore({
      snapshot: createEmptySnapshot(),
      sessionDetails: {},
      completionNotices: [],
    });
  }, []);

  const triggerDemoApproval = useCallback(() => {
    if (!demoMode) return;
    const item = createDemoHighRiskApproval(Date.now());
    setStore((prev) => applyDomainEvent(prev, { type: "ApprovalRequested", approval: item }));
  }, [demoMode]);

  const triggerDemoCompletion = useCallback(() => {
    if (!demoMode) return;
    setStore((prev) =>
      applyDomainEvent(prev, {
        type: "AgentCompleted",
        agentId: "codex",
        sessionId: "demo-codex-1",
        summary: "审批幂等事务回归测试全部通过（14 passed, 0 failed）",
        changedFiles: ["crates/luodesk-core/src/approval.rs", "crates/luodesk-server/src/routes.rs"],
        durationMs: 18_400,
      }),
    );
  }, [demoMode]);

  const completePairing = useCallback(
    async (codeOrToken: string, deviceName: string) => {
      const trimmed = codeOrToken.trim();
      const isShortCode = /^\d{6}$/.test(trimmed);
      const res = await apiClient.completePairing({
        pairingCode: isShortCode ? trimmed : undefined,
        pairingToken: isShortCode ? undefined : trimmed,
        deviceName: deviceName.trim() || "LuoDesk Tablet",
        platform: navigator.userAgent.includes("Android") ? "Android Tablet PWA" : "Tablet Web",
      });
      setDemoMode(false);
      setDeviceId(res.deviceId);
      setDeviceToken(res.deviceToken);
      saveStorage(STORAGE_DEVICE_ID_KEY, res.deviceId);
      saveStorage(STORAGE_TOKEN_KEY, res.deviceToken);
      setPairingModalOpen(false);
    },
    [apiClient],
  );

  const disconnectAndUnpair = useCallback(() => {
    setDeviceToken(null);
    setDeviceId(null);
    saveStorage(STORAGE_TOKEN_KEY, "");
    saveStorage(STORAGE_DEVICE_ID_KEY, "");
    setConnectionStatus("disconnected");
    setStore({
      snapshot: createEmptySnapshot(),
      sessionDetails: {},
      completionNotices: [],
    });
  }, []);

  const bindUsbAdb = useCallback(async () => {
    try {
      const updated = await apiClient.bindUsbAdb();
      setTransports(updated);
    } catch (err) {
      setToastError(err instanceof LuoDeskApiError ? err.message : "执行 adb reverse 绑定失败");
    }
  }, [apiClient]);

  const loadSessionDetail = useCallback(
    async (sessionId: string) => {
      if (demoMode) return;
      if (!deviceToken) return;
      try {
        const detail = await apiClient.getSessionDetail(sessionId);
        setStore((prev) => mergeSessionDetail(prev, detail));
      } catch (err) {
        setToastError(err instanceof LuoDeskApiError ? err.message : "加载会话详情失败");
      }
    },
    [apiClient, demoMode, deviceToken],
  );

  const openSessionInWorkbench = useCallback(
    (agentId: string, sessionId?: string) => {
      setSelectedAgentId(agentId);
      const targetSession =
        sessionId ??
        store.snapshot.sessions.find((s) => s.agentId === agentId)?.id ??
        null;
      setSelectedSessionId(targetSession);
      setActiveView("workbench");
      if (targetSession) {
        void loadSessionDetail(targetSession);
      }
    },
    [store.snapshot.sessions, loadSessionDetail],
  );

  const createSession = useCallback(
    async (payload: CreateSessionRequest) => {
      if (demoMode) {
        const now = Date.now();
        const id = `demo-session-${now}`;
        setStore((prev) =>
          applyDomainEvent(prev, {
            type: "AgentStarted",
            agentId: payload.agentId,
            sessionId: id,
            title: payload.title || "新建演示会话",
            projectPath: payload.projectPath || "D:\\luodesk",
          }),
        );
        setSelectedAgentId(payload.agentId);
        setSelectedSessionId(id);
        return;
      }
      const created = await apiClient.createSession(payload);
      setStore((prev) => ({
        ...prev,
        snapshot: {
          ...prev.snapshot,
          sessions: [created, ...prev.snapshot.sessions.filter((s) => s.id !== created.id)],
        },
      }));
      setSelectedAgentId(created.agentId);
      setSelectedSessionId(created.id);
      void loadSessionDetail(created.id);
    },
    [apiClient, demoMode, loadSessionDetail],
  );

  const sendMessage = useCallback(
    async (sessionId: string, agentId: string, content: string) => {
      const trimmed = content.trim();
      if (!trimmed) return;

      if (demoMode) {
        const now = Date.now();
        setStore((prev) =>
          applyDomainEvent(
            prev,
            {
              type: "AgentMessageDelta",
              agentId,
              sessionId,
              messageId: `demo-user-${now}`,
              role: "user",
              delta: trimmed,
              done: true,
            },
            undefined,
            now,
          ),
        );
        setTimeout(() => {
          setStore((prev) =>
            applyDomainEvent(prev, {
              type: "AgentMessageDelta",
              agentId,
              sessionId,
              messageId: `demo-reply-${now}`,
              role: "assistant",
              delta: `**[DEMO 沙箱回显]** 已收到指令：\`${trimmed.slice(0, 60)}\`。连入真实 LuoDesk 桌面服务后，此消息将通过 \`POST /api/v1/sessions/${sessionId}/messages\` 发送给真实 Agent。`,
              done: true,
            }),
          );
        }, 420);
        return;
      }

      await apiClient.sendMessage(sessionId, { agentId, content: trimmed });
      // Optimistically show user message while awaiting WS delta stream
      const now = Date.now();
      setStore((prev) =>
        applyDomainEvent(
          prev,
          {
            type: "AgentMessageDelta",
            agentId,
            sessionId,
            messageId: `local-user-${now}`,
            role: "user",
            delta: trimmed,
            done: true,
          },
          undefined,
          now,
        ),
      );
    },
    [apiClient, demoMode],
  );

  const abortSession = useCallback(
    async (sessionId: string, agentId: string) => {
      if (demoMode) {
        setStore((prev) =>
          applyDomainEvent(prev, {
            type: "AgentFailed",
            agentId,
            sessionId,
            errorCode: "ABORTED_BY_USER",
            message: "已中止当前 DEMO 任务",
          }),
        );
        return;
      }
      await apiClient.abortSession(sessionId, agentId);
    },
    [apiClient, demoMode],
  );

  const resolveApproval = useCallback(
    async (approvalId: string, payload: ResolveApprovalPayload) => {
      if (demoMode) {
        setStore((prev) =>
          applyDomainEvent(prev, {
            type: "ApprovalResolved",
            approvalId,
            requestId: payload.requestId,
            agentId: payload.agentId,
            sessionId: payload.sessionId,
            status: payload.decision === "approve" ? "approved" : "denied",
            resolvedByDeviceId: "demo-tablet",
            resolvedAtMs: Date.now(),
          }),
        );
        return;
      }
      const updated = await apiClient.resolveApproval(approvalId, payload);
      // Wait for WS ApprovalResolved or update immediately if REST confirmed terminal state
      if (updated.status !== "pending") {
        setStore((prev) =>
          applyDomainEvent(prev, {
            type: "ApprovalResolved",
            approvalId: updated.id,
            requestId: updated.requestId,
            agentId: updated.agentId,
            sessionId: updated.sessionId,
            status: updated.status,
            resolvedByDeviceId: updated.resolvedByDeviceId,
            resolvedAtMs: updated.resolvedAtMs ?? Date.now(),
          }),
        );
      }
    },
    [apiClient, demoMode],
  );

  const controlMusic = useCallback(
    async (payload: MusicControlPayload) => {
      if (demoMode) {
        const now = Date.now();
        setStore((prev) => {
          const m = prev.snapshot.music;
          if (payload.action === "toggle") {
            const playing = m.playbackState === "playing";
            return applyDomainEvent(
              prev,
              playing
                ? {
                    type: "MusicPaused",
                    trackKey: m.trackKey,
                    positionMs: m.positionMs + Math.max(0, now - m.serverTimestampMs) * m.playbackRate,
                    serverTimestampMs: now,
                  }
                : {
                    type: "MusicProgressUpdated",
                    trackKey: m.trackKey ?? "demo",
                    positionMs: m.positionMs,
                    durationMs: m.durationMs,
                    playbackRate: 1.0,
                    serverTimestampMs: now,
                  },
            );
          }
          if (payload.action === "seek" && payload.positionMs !== undefined) {
            return applyDomainEvent(prev, {
              type: "MusicProgressUpdated",
              trackKey: m.trackKey ?? "demo",
              positionMs: payload.positionMs,
              durationMs: m.durationMs,
              playbackRate: m.playbackState === "playing" ? 1.0 : 0.0,
              serverTimestampMs: now,
            });
          }
          if (payload.action === "next" || payload.action === "previous") {
            return applyDomainEvent(prev, {
              type: "MusicProgressUpdated",
              trackKey: m.trackKey ?? "demo",
              positionMs: 2_000,
              durationMs: m.durationMs,
              playbackRate: 1.0,
              serverTimestampMs: now,
            });
          }
          if (payload.action === "toggle_like") {
            const nextLiked = payload.liked !== undefined ? payload.liked : !m.liked;
            return applyDomainEvent(prev, {
              type: "MusicChanged",
              music: { ...m, liked: nextLiked, serverTimestampMs: now },
            });
          }
          if (payload.action === "set_play_mode" && payload.playMode) {
            return applyDomainEvent(prev, {
              type: "MusicChanged",
              music: { ...m, playMode: payload.playMode, serverTimestampMs: now },
            });
          }
          if (payload.action === "play_track" && payload.songId !== undefined) {
            return applyDomainEvent(prev, {
              type: "MusicChanged",
              music: {
                ...m,
                songId: payload.songId,
                positionMs: 0,
                playbackState: "playing",
                playbackRate: 1.0,
                serverTimestampMs: now,
              },
            });
          }
          return prev;
        });
        return;
      }
      try {
        await apiClient.controlMusic(payload);
      } catch (err) {
        setToastError(err instanceof LuoDeskApiError ? err.message : "音乐控制指令执行失败");
        throw err;
      }
    },
    [apiClient, demoMode],
  );

  const getMusicPlaylist = useCallback(async (): Promise<MusicPlaylistResponse> => {
    if (demoMode) {
      const cur = store.snapshot.music;
      return {
        sourceName: "DEMO 播放队列",
        currentSongId: cur.songId ?? 1001,
        total: 1,
        tracks: [
          {
            songId: cur.songId ?? 1001,
            title: cur.title || "Crystal Horizon (Demo Preview)",
            artist: cur.artist || "LuoDesk Acoustic Lab",
            album: cur.album || "Liquid Glass Sessions",
            durationMs: cur.durationMs || 186_000,
            coverUrl: cur.coverUrl,
            sourceName: "DEMO 播放队列",
            displayOrder: 0,
          },
        ],
      };
    }
    return apiClient.getMusicPlaylist();
  }, [apiClient, demoMode, store.snapshot.music]);

  const dismissCompletionNotice = useCallback((id: string) => {
    setStore((prev) => ({
      ...prev,
      completionNotices: prev.completionNotices.filter((n) => n.id !== id),
    }));
  }, []);

  const activeTransport = useMemo(
    () => detectActiveTransport(serverBaseUrl, transports),
    [serverBaseUrl, transports],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      activeView,
      setActiveView,
      selectedAgentId,
      selectedSessionId,
      openSessionInWorkbench,
      pairingModalOpen,
      setPairingModalOpen,
      settingsOpen,
      setSettingsOpen,
      aboutOpen,
      setAboutOpen,
      autoHideDock,
      setAutoHideDock,
      serverBaseUrl,
      setServerBaseUrl,
      deviceId,
      isPaired: Boolean(deviceToken),
      connectionStatus,
      connectionReason,
      clockOffsetMs,
      rttMs,
      transports,
      activeTransport,
      refreshTransports,
      bindUsbAdb,
      completePairing,
      disconnectAndUnpair,
      demoMode,
      enableDemoMode,
      disableDemoMode,
      triggerDemoApproval,
      triggerDemoCompletion,
      snapshot: store.snapshot,
      sessionDetails: store.sessionDetails,
      completionNotices: store.completionNotices,
      dismissCompletionNotice,
      resolveCoverUrl,
      loadSessionDetail,
      createSession,
      sendMessage,
      abortSession,
      resolveApproval,
      controlMusic,
      getMusicPlaylist,
      wakeLockSupported,
      wakeLockActive,
      toggleWakeLock,
      isFullscreen,
      toggleFullscreen,
      toastError,
      clearToastError: () => setToastError(null),
    }),
    [
      activeView,
      selectedAgentId,
      selectedSessionId,
      openSessionInWorkbench,
      pairingModalOpen,
      settingsOpen,
      aboutOpen,
      autoHideDock,
      serverBaseUrl,
      setServerBaseUrl,
      deviceId,
      deviceToken,
      connectionStatus,
      connectionReason,
      clockOffsetMs,
      rttMs,
      transports,
      activeTransport,
      refreshTransports,
      bindUsbAdb,
      completePairing,
      disconnectAndUnpair,
      demoMode,
      enableDemoMode,
      disableDemoMode,
      triggerDemoApproval,
      triggerDemoCompletion,
      store,
      dismissCompletionNotice,
      resolveCoverUrl,
      loadSessionDetail,
      createSession,
      sendMessage,
      abortSession,
      resolveApproval,
      controlMusic,
      getMusicPlaylist,
      wakeLockSupported,
      wakeLockActive,
      toggleWakeLock,
      isFullscreen,
      toggleFullscreen,
      toastError,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used within AppProvider");
  }
  return ctx;
}
