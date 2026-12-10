import {
  PROTOCOL_VERSION,
  type ErrorCode,
  type EventEnvelope,
  type StateSnapshot,
  type WsClientFrame,
  type WsServerFrame,
} from "../protocol/types";
import { normalizeBaseUrl } from "./api";

export type WsConnectionStatus = "disconnected" | "connecting" | "connected" | "reconnecting";

export interface WsClientCallbacks {
  onStatusChange: (status: WsConnectionStatus, reason?: string) => void;
  onSnapshot: (snapshot: StateSnapshot) => void;
  onEvent: (envelope: EventEnvelope) => void;
  onClockOffset: (offsetMs: number, rttMs: number) => void;
  onAuthError: (code: ErrorCode, message: string) => void;
}

export interface WsClientOptions {
  baseUrl?: string;
  token: string;
  initialSeq?: number | null;
  pingIntervalMs?: number;
  maxBackoffMs?: number;
  WebSocketImpl?: typeof WebSocket;
}

export function buildWsUrl(baseUrl?: string): string {
  const normalized = normalizeBaseUrl(baseUrl);
  if (normalized) {
    const wsBase = normalized.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
    return `${wsBase}/ws/v1`;
  }
  if (typeof window !== "undefined") {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${window.location.host}/ws/v1`;
  }
  return "ws://127.0.0.1:17890/ws/v1";
}

export function computeBackoffDelayMs(attempt: number, maxMs = 15_000): number {
  const base = 1000 * Math.pow(2, Math.max(0, attempt));
  return Math.min(maxMs, base);
}

/**
 * Real WebSocket client for `/ws/v1`:
 * - First-frame `hello` authentication (avoids token leakage in URL logs)
 * - `lastSeq` incremental or snapshot recovery
 * - 15s `ping`/`pong` RTT-compensated clock offset calibration
 * - Exponential backoff reconnect (1s -> 2s -> 4s -> 8s -> 15s)
 */
export class LuoDeskWsClient {
  private readonly callbacks: WsClientCallbacks;
  private readonly pingIntervalMs: number;
  private readonly maxBackoffMs: number;
  private readonly WebSocketImpl: typeof WebSocket;

  private baseUrl: string;
  private token: string;
  private lastSeq: number | null;
  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private closedManually = false;
  private smoothedClockOffset: number | null = null;

  constructor(options: WsClientOptions, callbacks: WsClientCallbacks) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.token = options.token;
    this.lastSeq = options.initialSeq ?? null;
    this.pingIntervalMs = options.pingIntervalMs ?? 15_000;
    this.maxBackoffMs = options.maxBackoffMs ?? 15_000;
    this.WebSocketImpl = options.WebSocketImpl ?? WebSocket;
    this.callbacks = callbacks;
  }

  getLastSeq(): number | null {
    return this.lastSeq;
  }

  connect(): void {
    this.closedManually = false;
    this.clearTimers();
    this.openSocket(this.reconnectAttempt > 0 ? "reconnecting" : "connecting");
  }

  disconnect(): void {
    this.closedManually = true;
    this.clearTimers();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      try {
        this.ws.close(1000, "client_disconnect");
      } catch {
        // ignore close error
      }
      this.ws = null;
    }
    this.callbacks.onStatusChange("disconnected");
  }

  private openSocket(initialStatus: WsConnectionStatus): void {
    this.callbacks.onStatusChange(initialStatus);
    const url = buildWsUrl(this.baseUrl);
    let socket: WebSocket;
    try {
      socket = new this.WebSocketImpl(url);
    } catch (err) {
      this.scheduleReconnect(err instanceof Error ? err.message : "ws_init_failed");
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      const hello: WsClientFrame = {
        type: "hello",
        protocolVersion: PROTOCOL_VERSION,
        token: this.token,
        lastSeq: this.lastSeq,
      };
      this.sendFrame(hello);
      this.startHeartbeat();
    };

    socket.onmessage = (event) => {
      this.handleRawMessage(event.data);
    };

    socket.onerror = () => {
      // Close handler manages reconnect transitions cleanly
    };

    socket.onclose = (closeEvent) => {
      this.stopHeartbeat();
      this.ws = null;
      if (this.closedManually) {
        return;
      }
      if (closeEvent.code === 4001) {
        this.callbacks.onStatusChange("disconnected", "unauthorized");
        this.callbacks.onAuthError("UNAUTHORIZED", closeEvent.reason || "设备令牌无效或已撤销");
        return;
      }
      this.scheduleReconnect(closeEvent.reason || `close_${closeEvent.code}`);
    };
  }

  private handleRawMessage(raw: unknown): void {
    if (typeof raw !== "string") return;
    let frame: WsServerFrame;
    try {
      frame = JSON.parse(raw) as WsServerFrame;
    } catch {
      return;
    }

    switch (frame.type) {
      case "snapshot": {
        this.reconnectAttempt = 0;
        this.lastSeq = frame.snapshot.seq;
        this.callbacks.onStatusChange("connected");
        this.callbacks.onSnapshot(frame.snapshot);
        break;
      }
      case "event": {
        this.reconnectAttempt = 0;
        if (this.lastSeq === null || frame.envelope.seq > this.lastSeq) {
          this.lastSeq = frame.envelope.seq;
        }
        this.callbacks.onStatusChange("connected");
        this.callbacks.onEvent(frame.envelope);
        break;
      }
      case "pong": {
        const now = Date.now();
        const rtt = Math.max(0, now - frame.clientTimeMs);
        const estimatedOffset = frame.serverTimeMs - (frame.clientTimeMs + rtt / 2);
        this.smoothedClockOffset =
          this.smoothedClockOffset === null
            ? estimatedOffset
            : this.smoothedClockOffset * 0.7 + estimatedOffset * 0.3;
        this.callbacks.onClockOffset(Math.round(this.smoothedClockOffset), rtt);
        break;
      }
      case "error": {
        if (frame.code === "UNAUTHORIZED" || frame.code === "FORBIDDEN") {
          this.closedManually = true;
          this.callbacks.onAuthError(frame.code, frame.message);
        }
        break;
      }
    }
  }

  private sendFrame(frame: WsClientFrame): void {
    if (this.ws && this.ws.readyState === this.WebSocketImpl.OPEN) {
      this.ws.send(JSON.stringify(frame));
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    // Immediate calibration ping on connect
    this.sendFrame({ type: "ping", clientTimeMs: Date.now() });
    this.pingTimer = setInterval(() => {
      this.sendFrame({ type: "ping", clientTimeMs: Date.now() });
    }, this.pingIntervalMs);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(reason: string): void {
    if (this.closedManually) return;
    const delayMs = computeBackoffDelayMs(this.reconnectAttempt, this.maxBackoffMs);
    this.reconnectAttempt += 1;
    this.callbacks.onStatusChange("reconnecting", reason);
    this.reconnectTimer = setTimeout(() => {
      if (!this.closedManually) {
        this.openSocket("reconnecting");
      }
    }, delayMs);
  }

  private clearTimers(): void {
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
