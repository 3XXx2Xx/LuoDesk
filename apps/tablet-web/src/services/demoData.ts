import {
  PROTOCOL_VERSION,
  type ApprovalRequestItem,
  type SessionDetailResponse,
  type StateSnapshot,
  type TransportStatus,
} from "../protocol/types";

/**
 * Pure procedural SVG data-URL album cover for explicit offline DEMO mode only.
 * Zero copyrighted artwork; uses original LuoDesk Liquid Glass geometry.
 */
const DEMO_ALBUM_SVG = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#0b2840"/>
        <stop offset="50%" stop-color="#19668e"/>
        <stop offset="100%" stop-color="#0a1f31"/>
      </linearGradient>
      <radialGradient id="c1" cx="35%" cy="32%" r="55%">
        <stop offset="0%" stop-color="#7ce4ff" stop-opacity="0.95"/>
        <stop offset="100%" stop-color="#7ce4ff" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="c2" cx="72%" cy="68%" r="50%">
        <stop offset="0%" stop-color="#5eead4" stop-opacity="0.72"/>
        <stop offset="100%" stop-color="#5eead4" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="600" height="600" fill="url(#g)"/>
    <circle cx="215" cy="195" r="240" fill="url(#c1)"/>
    <circle cx="430" cy="410" r="220" fill="url(#c2)"/>
    <circle cx="300" cy="300" r="146" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.45)" stroke-width="3"/>
    <circle cx="300" cy="300" r="44" fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.65)" stroke-width="2"/>
  </svg>`,
);

export const DEMO_COVER_DATA_URL = `data:image/svg+xml;charset=utf-8,${DEMO_ALBUM_SVG}`;

export function createDemoSnapshot(nowMs = Date.now()): StateSnapshot {
  const trackStart = nowMs - 14_500;
  return {
    protocolVersion: PROTOCOL_VERSION,
    seq: 42,
    serverTimeMs: nowMs,
    hostName: "DEMO-WORKSTATION",
    agents: [
      {
        id: "codex",
        kind: "codex",
        displayName: "Codex",
        version: "app-server v1",
        connectionState: "connected",
        workState: "waiting_approval",
        activeSessionCount: 2,
        pendingApprovalCount: 1,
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
          notes: "离线演示模式 · 展示完整协议能力矩阵",
        },
        updatedAtMs: nowMs,
      },
      {
        id: "antigravity",
        kind: "antigravity",
        displayName: "Antigravity",
        version: "desktop-bridge",
        connectionState: "connected",
        workState: "working",
        activeSessionCount: 1,
        pendingApprovalCount: 0,
        capabilities: {
          listSessions: true,
          createSession: false,
          sendMessage: false,
          abortTurn: false,
          streamMessages: true,
          toolEvents: true,
          fileDiffs: true,
          approvals: false,
          userInputChoices: false,
          attachExistingSessions: true,
          notes: "防递归只读保护示例会话",
        },
        updatedAtMs: nowMs,
      },
    ],
    sessions: [
      {
        id: "demo-codex-1",
        agentId: "codex",
        title: "Rust 后端事件总线与审批幂等锁验证",
        projectPath: "D:\\luodesk",
        projectName: "luodesk",
        workState: "waiting_approval",
        readOnly: false,
        protectedSelf: false,
        pendingApprovalCount: 1,
        lastMessagePreview: "请求执行 cargo test -p luodesk-core 验证审批幂等事务",
        createdAtMs: nowMs - 1_200_000,
        updatedAtMs: nowMs - 3_000,
      },
      {
        id: "demo-ag-self",
        agentId: "antigravity",
        title: "当前协作开发主控会话（受防递归保护）",
        projectPath: "D:\\luodesk",
        projectName: "luodesk",
        workState: "working",
        readOnly: true,
        protectedSelf: true,
        pendingApprovalCount: 0,
        lastMessagePreview: "只读观测中：为避免自指递归循环，已锁定双向输入与控制",
        createdAtMs: nowMs - 3_600_000,
        updatedAtMs: nowMs - 1_500,
      },
    ],
    pendingApprovals: [
      {
        id: "demo-appr-1",
        requestId: "req-demo-001",
        agentId: "codex",
        sessionId: "demo-codex-1",
        kind: "command_execution",
        title: "运行单元测试验证审批幂等事务",
        description: "Codex 请求在工作区根目录执行测试命令，验证重复提交与三元组校验逻辑。",
        command: "cargo test -p luodesk-core approval_idempotency -- --nocapture",
        filePaths: ["crates/luodesk-core/src/approval.rs", "crates/luodesk-server/src/routes.rs"],
        diffPreview: [
          "@@ -112,6 +112,11 @@ pub async fn resolve_approval(",
          "     if existing.agent_id != payload.agent_id || existing.session_id != payload.session_id {",
          "         return Err(ApiError::approval_session_mismatch());",
          "     }",
          "+    if existing.status != ApprovalStatus::Pending {",
          "+        if existing.last_idempotency_key.as_deref() == Some(&payload.idempotency_key) {",
          "+            return Ok(existing);",
          "+        }",
          "+        return Err(ApiError::approval_already_resolved());",
          "+    }",
        ].join("\n"),
        riskLevel: "medium",
        status: "pending",
        createdAtMs: nowMs - 8_000,
      },
    ],
    music: {
      connected: true,
      sourceApp: "DEMO Preview",
      trackKey: "demo-crystal-horizon",
      title: "Crystal Horizon (Demo Preview)",
      artist: "LuoDesk Acoustic Lab",
      album: "Liquid Glass Sessions",
      coverUrl: DEMO_COVER_DATA_URL,
      playbackState: "playing",
      durationMs: 186_000,
      positionMs: 14_500,
      playbackRate: 1.0,
      serverTimestampMs: trackStart + 14_500,
      lyrics: {
        trackKey: "demo-crystal-horizon",
        source: "netease_yrc",
        hasWordTimings: true,
        hasTranslation: true,
        lines: [
          {
            startMs: 2_000,
            endMs: 9_000,
            text: "光穿过液态玻璃的边缘",
            translatedText: "Light refracts across the edge of liquid glass",
            words: [
              { startMs: 2_000, endMs: 2_900, text: "光" },
              { startMs: 2_900, endMs: 4_100, text: "穿过" },
              { startMs: 4_100, endMs: 5_800, text: "液态玻璃" },
              { startMs: 5_800, endMs: 6_700, text: "的" },
              { startMs: 6_700, endMs: 9_000, text: "边缘" },
            ],
          },
          {
            startMs: 10_000,
            endMs: 19_000,
            text: "在桌面静静流动的青色波纹",
            translatedText: "Cyan ripples drifting calmly across the desk",
            words: [
              { startMs: 10_000, endMs: 11_200, text: "在桌面" },
              { startMs: 11_200, endMs: 13_000, text: "静静" },
              { startMs: 13_000, endMs: 15_200, text: "流动的" },
              { startMs: 15_200, endMs: 17_100, text: "青色" },
              { startMs: 17_100, endMs: 19_000, text: "波纹" },
            ],
          },
          {
            startMs: 20_000,
            endMs: 29_500,
            text: "每一行代码都伴随节奏呼吸",
            translatedText: "Every line of code breathes with the tempo",
            words: [
              { startMs: 20_000, endMs: 22_000, text: "每一行" },
              { startMs: 22_000, endMs: 24_200, text: "代码都" },
              { startMs: 24_200, endMs: 26_800, text: "伴随节奏" },
              { startMs: 26_800, endMs: 29_500, text: "呼吸" },
            ],
          },
          {
            startMs: 31_000,
            endMs: 42_000,
            text: "此刻无需切换窗口，专注仍在眼前",
            translatedText: "No window switching needed, focus remains right here",
            words: [
              { startMs: 31_000, endMs: 33_500, text: "此刻无需" },
              { startMs: 33_500, endMs: 36_400, text: "切换窗口，" },
              { startMs: 36_400, endMs: 39_100, text: "专注仍在" },
              { startMs: 39_100, endMs: 42_000, text: "眼前" },
            ],
          },
          {
            startMs: 44_000,
            endMs: 56_000,
            text: "有线微光相连，毫秒级同频共振",
            translatedText: "Linked by wired light, resonating at millisecond precision",
            words: [
              { startMs: 44_000, endMs: 47_000, text: "有线微光" },
              { startMs: 47_000, endMs: 49_800, text: "相连，" },
              { startMs: 49_800, endMs: 53_000, text: "毫秒级" },
              { startMs: 53_000, endMs: 56_000, text: "同频共振" },
            ],
          },
        ],
      },
    },
    system: {
      hostname: "DEMO-WORKSTATION",
      osVersion: "Windows 11 Pro 24H2 (Demo)",
      uptimeSeconds: 18_420,
      cpuUsagePercent: 24.6,
      cpuName: "AMD Ryzen 9 / Intel Core Ultra (Demo)",
      memoryUsedMb: 14_280,
      memoryTotalMb: 32_768,
      gpuName: "Discrete GPU (Demo)",
      gpuUsagePercent: 18.2,
      gpuTempCelsius: 47,
      netRxBytesPerSec: 182_400,
      netTxBytesPerSec: 46_200,
      serverRssMb: 34.8,
      sampledAtMs: nowMs,
    },
  };
}

export function createDemoSessionDetails(nowMs = Date.now()): Record<string, SessionDetailResponse> {
  const snapshot = createDemoSnapshot(nowMs);
  const codexSession = snapshot.sessions[0]!;
  const agSession = snapshot.sessions[1]!;

  return {
    "demo-codex-1": {
      session: codexSession,
      messages: [
        {
          id: "demo-m1",
          sessionId: "demo-codex-1",
          agentId: "codex",
          role: "user",
          content: "请检查审批解析事务，并补充重复提交同一 `idempotencyKey` 的幂等回归测试。",
          isStreaming: false,
          createdAtMs: nowMs - 120_000,
          updatedAtMs: nowMs - 120_000,
        },
        {
          id: "demo-m2",
          sessionId: "demo-codex-1",
          agentId: "codex",
          role: "assistant",
          reasoning: "检查 crates/luodesk-core/src/approval.rs 中的原子更新路径，确认三元组绑定后再校验幂等键。",
          content: [
            "已完成 `resolve_approval` 的原子事务审查与修补：",
            "",
            "1. 先校验 `(agentId, sessionId, requestId)` 三元组一致性，不匹配时返回 `409 APPROVAL_SESSION_MISMATCH`。",
            "2. 对重复提交的相同 `idempotencyKey` 返回 `200 OK` 原记录，避免平板弱网重试导致误报错。",
            "",
            "```rust",
            "if existing.status != ApprovalStatus::Pending {",
            "    if existing.last_idempotency_key.as_deref() == Some(&payload.idempotency_key) {",
            "        return Ok(existing);",
            "    }",
            "    return Err(ApiError::approval_already_resolved());",
            "}",
            "```",
            "",
            "接下来需要你批准运行 `cargo test` 以实测通过。",
          ].join("\n"),
          isStreaming: false,
          createdAtMs: nowMs - 40_000,
          updatedAtMs: nowMs - 10_000,
        },
      ],
      tools: [
        {
          id: "demo-t1",
          sessionId: "demo-codex-1",
          agentId: "codex",
          toolName: "apply_patch",
          summary: "更新审批幂等键判断与审计日志落库",
          filePath: "crates/luodesk-core/src/approval.rs",
          outputPreview: "Patched 1 file (+8 / -2)",
          status: "succeeded",
          startedAtMs: nowMs - 55_000,
          finishedAtMs: nowMs - 48_000,
        },
      ],
      diffs: [
        {
          id: "demo-d1",
          sessionId: "demo-codex-1",
          agentId: "codex",
          filePath: "crates/luodesk-core/src/approval.rs",
          changeType: "modify",
          addedLines: 6,
          removedLines: 1,
          unifiedDiff: [
            "--- a/crates/luodesk-core/src/approval.rs",
            "+++ b/crates/luodesk-core/src/approval.rs",
            "@@ -110,5 +110,10 @@ pub async fn resolve_approval(",
            "     if existing.agent_id != payload.agent_id {",
            "         return Err(ApiError::approval_session_mismatch());",
            "     }",
            "-    if existing.status != ApprovalStatus::Pending { return Err(ApiError::approval_already_resolved()); }",
            "+    if existing.status != ApprovalStatus::Pending {",
            "+        if existing.last_idempotency_key.as_deref() == Some(&payload.idempotency_key) {",
            "+            return Ok(existing);",
            "+        }",
            "+        return Err(ApiError::approval_already_resolved());",
            "+    }",
          ].join("\n"),
          updatedAtMs: nowMs - 48_000,
        },
      ],
      approvals: snapshot.pendingApprovals,
    },
    "demo-ag-self": {
      session: agSession,
      messages: [
        {
          id: "demo-ag-1",
          sessionId: "demo-ag-self",
          agentId: "antigravity",
          role: "system",
          content: "此会话标记为 `protectedSelf: true`（防递归只读模式），平板端仅展示实时只读遥测与输出，不会向自身发送任何控制指令。",
          isStreaming: false,
          createdAtMs: nowMs - 300_000,
          updatedAtMs: nowMs - 300_000,
        },
      ],
      tools: [],
      diffs: [],
      approvals: [],
    },
  };
}

export function createDemoTransportStatus(): TransportStatus {
  return {
    adbAvailable: true,
    adbDevices: ["DEMO-TABLET-USB"],
    adbReverseActive: true,
    usbTetherDetected: false,
    bluetoothPanDetected: true,
    bindAddress: "0.0.0.0",
    port: 17890,
    endpoints: [
      {
        transport: "usb_adb",
        label: "有线 USB (ADB Reverse 直连)",
        url: "http://127.0.0.1:17890",
        available: true,
        recommended: true,
        secureContext: true,
        detail: "最低延迟、天然 Secure Context，支持 PWA 全屏与 Wake Lock 常亮",
      },
      {
        transport: "bluetooth_pan",
        label: "蓝牙网络共享 (Bluetooth PAN)",
        url: "http://192.168.44.1:17890",
        interfaceName: "Bluetooth Network Connection",
        available: true,
        recommended: false,
        secureContext: false,
        detail: "无线免 Wi-Fi 路由器，适合桌面近距伴随",
      },
      {
        transport: "lan_wifi",
        label: "局域网 Wi-Fi",
        url: "http://192.168.1.24:17890",
        interfaceName: "WLAN",
        available: true,
        recommended: false,
        secureContext: false,
        detail: "需电脑与平板处于同一局域网并放行 17890 端口",
      },
    ],
  };
}

export function createDemoHighRiskApproval(nowMs = Date.now()): ApprovalRequestItem {
  return {
    id: `demo-appr-${nowMs}`,
    requestId: `req-${nowMs}`,
    agentId: "codex",
    sessionId: "demo-codex-1",
    kind: "permission_escalation",
    title: "高危演示：清理并重建工作区构建缓存",
    description: "此操作用于预览高危审批（critical/high）在任意视图下的高对比度保护浮层。",
    command: "cargo clean && rm -rf target/debug/incremental",
    filePaths: ["target/debug/incremental"],
    riskLevel: "high",
    status: "pending",
    createdAtMs: nowMs,
  };
}
