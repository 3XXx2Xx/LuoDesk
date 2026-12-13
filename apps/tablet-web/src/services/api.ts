import type {
  AgentSummary,
  ApiErrorResponse,
  ApprovalRequestItem,
  CreateSessionRequest,
  ErrorCode,
  HealthResponse,
  MusicControlPayload,
  MusicPlaylistResponse,
  MusicState,
  PairedDevice,
  PairingCompleteRequest,
  PairingCompleteResponse,
  ResolveApprovalPayload,
  SendMessageRequest,
  SessionDetailResponse,
  SessionSummary,
  StateSnapshot,
  SystemMetrics,
  TransportStatus,
} from "../protocol/types";

export class LuoDeskApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | "NETWORK_ERROR";
  readonly details?: Record<string, unknown>;
  readonly requestId?: string;

  constructor(
    status: number,
    code: ErrorCode | "NETWORK_ERROR",
    message: string,
    details?: Record<string, unknown>,
    requestId?: string,
  ) {
    super(message);
    this.name = "LuoDeskApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export function generateRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeBaseUrl(raw?: string): string {
  if (!raw || !raw.trim()) {
    return "";
  }
  return raw.trim().replace(/\/+$/, "");
}

export class LuoDeskApiClient {
  private baseUrl: string;
  private token: string | null;

  constructor(baseUrl = "", token: string | null = null) {
    this.baseUrl = normalizeBaseUrl(baseUrl);
    this.token = token;
  }

  setConfig(baseUrl: string, token: string | null): void {
    this.baseUrl = normalizeBaseUrl(baseUrl);
    this.token = token;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  resolveAssetUrl(pathOrUrl?: string): string | undefined {
    if (!pathOrUrl) return undefined;
    if (/^(https?:|data:|blob:)/i.test(pathOrUrl)) {
      return pathOrUrl;
    }
    const normalizedPath = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
    return `${this.baseUrl}${normalizedPath}`;
  }

  private async request<T>(
    method: "GET" | "POST" | "DELETE",
    path: string,
    options?: {
      body?: unknown;
      requireAuth?: boolean;
      antiReplay?: boolean;
      signal?: AbortSignal;
    },
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    if (options?.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    if (this.token && options?.requireAuth !== false) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    if (options?.antiReplay || method !== "GET") {
      headers["X-Request-Id"] = generateRequestId();
      headers["X-Timestamp-Ms"] = String(Date.now());
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: options?.signal,
      });
    } catch (err) {
      throw new LuoDeskApiError(
        0,
        "NETWORK_ERROR",
        err instanceof Error ? err.message : "无法连接到 LuoDesk 桌面服务",
      );
    }

    if (!response.ok) {
      let parsed: ApiErrorResponse | null = null;
      try {
        parsed = (await response.json()) as ApiErrorResponse;
      } catch {
        parsed = null;
      }
      if (parsed?.error) {
        throw new LuoDeskApiError(
          response.status,
          parsed.error.code,
          parsed.error.message,
          parsed.error.details,
          parsed.error.requestId,
        );
      }
      throw new LuoDeskApiError(
        response.status,
        response.status === 401 ? "UNAUTHORIZED" : "INTERNAL_ERROR",
        `HTTP ${response.status} ${response.statusText}`,
      );
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  getHealth(signal?: AbortSignal): Promise<HealthResponse> {
    return this.request<HealthResponse>("GET", "/api/v1/health", {
      requireAuth: false,
      signal,
    });
  }

  getTransports(signal?: AbortSignal): Promise<TransportStatus> {
    return this.request<TransportStatus>("GET", "/api/v1/transports", {
      requireAuth: false,
      signal,
    });
  }

  bindUsbAdb(): Promise<TransportStatus> {
    return this.request<TransportStatus>("POST", "/api/v1/transports/usb/bind", {
      antiReplay: true,
    });
  }

  completePairing(payload: PairingCompleteRequest): Promise<PairingCompleteResponse> {
    return this.request<PairingCompleteResponse>("POST", "/api/v1/pairing/complete", {
      body: payload,
      requireAuth: false,
      antiReplay: true,
    });
  }

  getDevices(): Promise<PairedDevice[]> {
    return this.request<PairedDevice[]>("GET", "/api/v1/devices");
  }

  revokeDevice(deviceId: string): Promise<void> {
    return this.request<void>("DELETE", `/api/v1/devices/${encodeURIComponent(deviceId)}`, {
      antiReplay: true,
    });
  }

  getSnapshot(): Promise<StateSnapshot> {
    return this.request<StateSnapshot>("GET", "/api/v1/snapshot");
  }

  getAgents(): Promise<AgentSummary[]> {
    return this.request<AgentSummary[]>("GET", "/api/v1/agents");
  }

  getSessions(agentId?: string): Promise<SessionSummary[]> {
    const query = agentId ? `?agentId=${encodeURIComponent(agentId)}` : "";
    return this.request<SessionSummary[]>("GET", `/api/v1/sessions${query}`);
  }

  createSession(payload: CreateSessionRequest): Promise<SessionSummary> {
    return this.request<SessionSummary>("POST", "/api/v1/sessions", {
      body: payload,
      antiReplay: true,
    });
  }

  getSessionDetail(sessionId: string): Promise<SessionDetailResponse> {
    return this.request<SessionDetailResponse>(
      "GET",
      `/api/v1/sessions/${encodeURIComponent(sessionId)}`,
    );
  }

  sendMessage(sessionId: string, payload: SendMessageRequest): Promise<void> {
    return this.request<void>(
      "POST",
      `/api/v1/sessions/${encodeURIComponent(sessionId)}/messages`,
      {
        body: payload,
        antiReplay: true,
      },
    );
  }

  abortSession(sessionId: string, agentId: string): Promise<void> {
    return this.request<void>(
      "POST",
      `/api/v1/sessions/${encodeURIComponent(sessionId)}/abort`,
      {
        body: { agentId },
        antiReplay: true,
      },
    );
  }

  getApprovals(status?: "pending"): Promise<ApprovalRequestItem[]> {
    const query = status ? `?status=${status}` : "";
    return this.request<ApprovalRequestItem[]>("GET", `/api/v1/approvals${query}`);
  }

  resolveApproval(approvalId: string, payload: ResolveApprovalPayload): Promise<ApprovalRequestItem> {
    return this.request<ApprovalRequestItem>(
      "POST",
      `/api/v1/approvals/${encodeURIComponent(approvalId)}/resolve`,
      {
        body: payload,
        antiReplay: true,
      },
    );
  }

  getMusicState(): Promise<MusicState> {
    return this.request<MusicState>("GET", "/api/v1/music/state");
  }

  getMusicPlaylist(): Promise<MusicPlaylistResponse> {
    return this.request<MusicPlaylistResponse>("GET", "/api/v1/music/playlist");
  }

  controlMusic(payload: MusicControlPayload): Promise<void> {
    return this.request<void>("POST", "/api/v1/music/control", {
      body: payload,
      antiReplay: true,
    });
  }

  getSystemMetrics(): Promise<SystemMetrics> {
    return this.request<SystemMetrics>("GET", "/api/v1/system/metrics");
  }
}
