import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  applyDomainEvent,
  createEmptySnapshot,
  type DomainStoreState,
} from "../state/eventReducer";
import {
  buildWsUrl,
  computeBackoffDelayMs,
  LuoDeskWsClient,
} from "../services/wsClient";
import { PROTOCOL_VERSION } from "../protocol/types";

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: MockWebSocket[] = [];

  readonly url: string;
  readyState = MockWebSocket.CONNECTING;
  sent: string[] = [];
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close(code = 1000, reason = "") {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code, reason } as CloseEvent);
  }

  triggerOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event("open"));
  }

  triggerMessage(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }

  triggerClose(code: number, reason = "") {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code, reason } as CloseEvent);
  }
}

describe("DomainEvent reducer & protocol compliance", () => {
  it("merges streaming AgentMessageDelta, tools, approvals, completion, and music events", () => {
    let state: DomainStoreState = {
      snapshot: {
        ...createEmptySnapshot(1000),
        agents: [
          {
            id: "codex",
            kind: "codex",
            displayName: "Codex",
            connectionState: "connected",
            workState: "idle",
            activeSessionCount: 0,
            pendingApprovalCount: 0,
            capabilities: {
              listSessions: true,
              createSession: true,
              sendMessage: true,
              abortTurn: true,
              streamMessages: true,
              toolEvents: true,
              fileDiffs: true,
              approvals: true,
              userInputChoices: true,
              attachExistingSessions: true,
            },
            updatedAtMs: 1000,
          },
        ],
      },
      sessionDetails: {},
      completionNotices: [],
    };

    state = applyDomainEvent(
      state,
      {
        type: "AgentStarted",
        agentId: "codex",
        sessionId: "s-1",
        title: "Verify API",
        projectPath: "D:\\luodesk",
      },
      10,
      2000,
    );
    expect(state.snapshot.seq).toBe(10);
    expect(state.snapshot.sessions).toHaveLength(1);
    expect(state.snapshot.agents[0]?.workState).toBe("working");

    state = applyDomainEvent(
      state,
      {
        type: "AgentMessageDelta",
        agentId: "codex",
        sessionId: "s-1",
        messageId: "m-1",
        role: "assistant",
        delta: "Hello ",
        done: false,
      },
      11,
      2100,
    );
    state = applyDomainEvent(
      state,
      {
        type: "AgentMessageDelta",
        agentId: "codex",
        sessionId: "s-1",
        messageId: "m-1",
        role: "assistant",
        delta: "LuoDesk",
        done: true,
      },
      12,
      2200,
    );
    expect(state.sessionDetails["s-1"]?.messages[0]?.content).toBe("Hello LuoDesk");
    expect(state.sessionDetails["s-1"]?.messages[0]?.isStreaming).toBe(false);

    state = applyDomainEvent(
      state,
      {
        type: "ApprovalRequested",
        approval: {
          id: "appr-1",
          requestId: "req-1",
          agentId: "codex",
          sessionId: "s-1",
          kind: "command_execution",
          title: "Run cargo test",
          description: "Execute workspace unit tests",
          command: "cargo test",
          filePaths: ["crates/luodesk-core/src/lib.rs"],
          riskLevel: "medium",
          status: "pending",
          createdAtMs: 2300,
        },
      },
      13,
      2300,
    );
    expect(state.snapshot.pendingApprovals).toHaveLength(1);
    expect(state.snapshot.agents[0]?.pendingApprovalCount).toBe(1);

    state = applyDomainEvent(
      state,
      {
        type: "ApprovalResolved",
        approvalId: "appr-1",
        requestId: "req-1",
        agentId: "codex",
        sessionId: "s-1",
        status: "approved",
        resolvedAtMs: 2400,
      },
      14,
      2400,
    );
    expect(state.snapshot.pendingApprovals).toHaveLength(0);
    expect(state.snapshot.agents[0]?.pendingApprovalCount).toBe(0);

    state = applyDomainEvent(
      state,
      {
        type: "AgentCompleted",
        agentId: "codex",
        sessionId: "s-1",
        summary: "All tests passed",
        changedFiles: ["a.rs", "b.rs"],
      },
      15,
      2500,
    );
    expect(state.completionNotices).toHaveLength(1);
    expect(state.completionNotices[0]?.changedFiles).toEqual(["a.rs", "b.rs"]);

    state = applyDomainEvent(
      state,
      {
        type: "MusicProgressUpdated",
        trackKey: "trk-1",
        positionMs: 12000,
        durationMs: 200000,
        playbackRate: 1.0,
        serverTimestampMs: 2600,
      },
      16,
      2600,
    );
    expect(state.snapshot.music.playbackState).toBe("playing");
    expect(state.snapshot.music.positionMs).toBe(12000);

    state = applyDomainEvent(
      state,
      {
        type: "MusicPaused",
        trackKey: "trk-1",
        positionMs: 12500,
        serverTimestampMs: 2700,
      },
      17,
      2700,
    );
    expect(state.snapshot.music.playbackState).toBe("paused");
    expect(state.snapshot.music.playbackRate).toBe(0);
  });
});

describe("LuoDeskWsClient reconnect, lastSeq recovery & clock calibration", () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("computes exponential backoff capped at 15s and builds ws URLs", () => {
    expect(computeBackoffDelayMs(0)).toBe(1000);
    expect(computeBackoffDelayMs(1)).toBe(2000);
    expect(computeBackoffDelayMs(2)).toBe(4000);
    expect(computeBackoffDelayMs(3)).toBe(8000);
    expect(computeBackoffDelayMs(4)).toBe(15000);
    expect(buildWsUrl("http://127.0.0.1:17890")).toBe("ws://127.0.0.1:17890/ws/v1");
    expect(buildWsUrl("https://desk.local:17890/")).toBe("wss://desk.local:17890/ws/v1");
  });

  it("authenticates via hello frame, calibrates pong clock offset, and resumes with lastSeq", () => {
    const onStatusChange = vi.fn();
    const onSnapshot = vi.fn();
    const onEvent = vi.fn();
    const onClockOffset = vi.fn();
    const onAuthError = vi.fn();

    const client = new LuoDeskWsClient(
      {
        baseUrl: "http://127.0.0.1:17890",
        token: "tok-secret-1",
        WebSocketImpl: MockWebSocket as unknown as typeof WebSocket,
      },
      { onStatusChange, onSnapshot, onEvent, onClockOffset, onAuthError },
    );

    client.connect();
    const ws1 = MockWebSocket.instances[0]!;
    ws1.triggerOpen();

    const firstFrame = JSON.parse(ws1.sent[0]!);
    expect(firstFrame).toEqual({
      type: "hello",
      protocolVersion: PROTOCOL_VERSION,
      token: "tok-secret-1",
      lastSeq: null,
    });

    // Server sends snapshot seq 25
    ws1.triggerMessage({
      type: "snapshot",
      snapshot: { ...createEmptySnapshot(5000), seq: 25 },
    });
    expect(onSnapshot).toHaveBeenCalledTimes(1);
    expect(client.getLastSeq()).toBe(25);

    // Server responds to ping with serverTimeMs 200ms ahead
    const now = Date.now();
    ws1.triggerMessage({
      type: "pong",
      clientTimeMs: now - 40,
      serverTimeMs: now + 180,
    });
    expect(onClockOffset).toHaveBeenCalledWith(200, 40);

    // Drop connection -> exponential backoff reconnect sends lastSeq: 25
    ws1.triggerClose(1006, "network_drop");
    expect(onStatusChange).toHaveBeenCalledWith("reconnecting", "network_drop");

    vi.advanceTimersByTime(1000);
    const ws2 = MockWebSocket.instances[1]!;
    expect(ws2).toBeDefined();
    ws2.triggerOpen();
    const reconnectHello = JSON.parse(ws2.sent[0]!);
    expect(reconnectHello.lastSeq).toBe(25);

    // 4001 close triggers auth error and does NOT schedule reconnect
    ws2.triggerClose(4001, "revoked");
    expect(onAuthError).toHaveBeenCalledWith("UNAUTHORIZED", "revoked");
    vi.advanceTimersByTime(20000);
    expect(MockWebSocket.instances).toHaveLength(2);
  });
});
