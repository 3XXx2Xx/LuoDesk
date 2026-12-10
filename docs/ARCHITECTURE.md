# LuoDesk 系统架构文档（ARCHITECTURE.md）

> 协议版本：`v1` | 项目协议：`AGPL-3.0-only` | 架构负责：Antigravity 主 Agent

## 1. 产品定位与核心边界

LuoDesk 是面向 **Windows 11 x86_64 主机 + 13.2 英寸 Android 横屏平板** 的高颜值、低资源占用 AI Agent 智能桌面中枢。

- **目标平台**：Windows 11 x86_64 主机 + 13.2 英寸 Android 横屏平板（PWA）。
- **连接方式优先级（已按用户需求更新为有线与蓝牙优先）**：
  1. **有线 USB — ADB Reverse（首选主力）**：通过 `adb reverse tcp:17890 tcp:17890` 将平板 `http://127.0.0.1:17890` 直连电脑服务端。<1ms 延迟、零 Wi-Fi 依赖、边用边充电，且 `127.0.0.1` 在 Android 浏览器中天然属于 Secure Context（免自签名证书原生解锁 PWA 安装与 Screen Wake Lock 屏幕常亮）。
  2. **有线 USB — USB 网络共享（RNDIS / NCM）**：无需开启 USB 调试；平板开启「USB 网络共享」后，后端自动探测 Windows USB 虚拟网卡 IP 并优先生成直连地址与二维码。
  3. **蓝牙 — Bluetooth PAN（蓝牙网络共享）**：Windows 11 与平板蓝牙配对并开启蓝牙网络共享后，后端自动识别 `Bluetooth` 网络适配器 IP，提供纯蓝牙无线直连（支持完整 HTTP/WS、流式对话、审批与封面图传输，避免 BLE GATT 带宽瓶颈）。
  4. **局域网 Wi-Fi（兼容备用）**：保留作为可选通道，用户可在桌面端自由开关仅允许有线/蓝牙或同时开启局域网监听。
- **双向真实交互**：支持 Codex、Antigravity 的实时会话监控、流式输出、文件 Diff 展示、幂等审批决策、任务完成联动与消息发送。
- **沉浸桌搭能力**：直接监听 Windows 网易云音乐客户端（SMTC + 本地元数据/歌词解析）并通过 AMLL（`@applemusic-like-lyrics/react`）呈现逐字歌词，叠加系统硬件监控与 Liquid Glass 氛围模式。

## 2. 总体系统拓扑

```text
+-----------------------------------------------------------------------+
|                       Windows 11 Host (x86_64)                        |
|                                                                       |
|  +---------------------------+      +------------------------------+  |
|  |  Tauri 2 Desktop Manager  | ---> |   luodesk-server (Axum/WS)   |  |
|  |  - 系统托盘 / 开机自启     |      |   - REST /api/v1/*           |  |
|  |  - 配对二维码 / 授权管理   |      |   - WS /ws/v1 (事件流+快照)   |  |
|  |  - 服务启停 / 日志诊断     |      |   - Static PWA 托管          |  |
|  +---------------------------+      +--------------+---------------+  |
|                                                    |                  |
|            +---------------------------------------+----------+       |
|            |                       |                          |       |
|   +--------v--------+     +--------v--------+        +--------v----+  |
|   | luodesk-agent   |     | luodesk-music   |        | luodesk-sys |  |
|   | (统一适配抽象)   |     | + netease       |        | (sysinfo)   |  |
|   +---+---------+---+     | - Win SMTC      |        +-------------+  |
|       |         |         | - playingList   |                         |
|  +----v---+ +---v------+  | - LRC/YRC 缓存  |   +------------------+  |
|  | codex  | |antigrav. |  +-----------------+   | luodesk-storage  |  |
|  |app-srv | |LS/agy/log|                        | (SQLite / SQLx)  |  |
|  +--------+ +----------+                        +------------------+  |
|                                                 +------------------+  |
|                                                 | luodesk-security |  |
|                                                 | Pair/Token/Audit |  |
|                                                 +------------------+  |
+------------------------------------+----------------------------------+
                                     | USB 有线 (ADB Reverse / RNDIS) | 蓝牙 PAN | 可选 LAN Wi-Fi
+------------------------------------v----------------------------------+
|                 13.2" Android Tablet (Landscape PWA)                  |
|  apps/tablet-web (React 19 + TypeScript + Vite + Motion + AMLL)       |
|  - Liquid Glass 渲染系统 (SVG 折射/色散 + 动态高光 + 性能分级降级)       |
|  - 智能仪表盘 / Agent 工作台 / AMLL 沉浸歌词 / 氛围模式 / 审批浮层联动   |
+-----------------------------------------------------------------------+
```

## 3. Cargo Workspace 模块划分

按照“高内聚、不过度拆分”原则，Rust Workspace 组织如下：

```text
crates/
├── luodesk-protocol/     # 唯一前后端共享协议类型（REST/WS/Event/Capabilities）+ ts-rs TS 类型生成
├── luodesk-core/         # 统一事件总线（EventBus）、快照状态机、审批幂等表、配置模型
├── luodesk-security/     # 一次性配对码/二维码、设备签发与撤销、Bearer Token/HMAC 防重放、审批审计
├── luodesk-storage/      # SQLite (SQLx) 持久化：设备表、审批审计表、歌词缓存、会话快照、事件日志
├── luodesk-agent/        # AgentAdapter 统一抽象 trait、能力声明、多适配器注册中心
├── luodesk-codex/        # 官方 Codex App Server (JSON-RPC over stdio/daemon) 适配器 + 会话发现
├── luodesk-antigravity/  # Antigravity 本地适配器（ConversationService + transcript watcher + agy CLI 桥接 + 防递归守卫）
├── luodesk-music/        # 统一音乐模型、LRC/YRC/双语解析器、时间戳插值器、Windows SMTC + 网易云适配
├── luodesk-system/       # Windows CPU/内存/GPU/网络/运行时长监控（sysinfo + 低开销采样）
└── luodesk-server/       # Axum HTTP + WebSocket 服务端、静态 PWA 托管、鉴权中间件、可独立启动二进制
```

说明：将 `luodesk-music` 与网易云适配（SMTC + `playingList` + 歌词拉取/缓存）合并在 `luodesk-music` 内的子模块（`smtc.rs`, `netease.rs`, `lyrics.rs`），减少无意义的 crate 跨边界样板，同时保留清晰 trait 以便未来接入 Spotify / QQ 音乐。

## 4. 关键技术选型与审核结论

### 4.1 前端技术选型（审核结论：React 19 + TypeScript + Vite）

- **Leptos + WASM 评估**：对于 13.2 英寸平板长期常驻的 Liquid Glass 液态玻璃折射、流体弹性动效、Markdown/代码高亮/Diff 视图，以及用户确认直接集成的 `@applemusic-like-lyrics/react`（AMLL，React 原生生态），Leptos + WASM 存在严重的生态割裂（需大量 JS 互操作桥接 AMLL 与 Motion 物理弹簧动画）且 WASM 初始体积和调试成本更高。
- **最终决策**：前端采用 **React 19 + TypeScript + Vite 6 + Motion (`motion/react`) + `@applemusic-like-lyrics/react` + 自定义 SVG/WebGL Liquid Glass 渲染层**。Rust 全面负责后端服务、系统集成（SMTC/硬件/Codex/Antigravity）和 Tauri 2 Windows 桌面管理端。

### 4.2 Codex 集成策略

1. **首选协议**：直接对接本机 `codex app-server`（已实测本机 `codex-cli 0.174.0-alpha.17`，支持完整双向 JSON-RPC 协议）。
2. **真实能力**：
   - `initialize`、`thread/list`、`thread/start`、`thread/resume`、`thread/read`、`turn/start`、`turn/interrupt`、`turn/steer`
   - 实时流事件：`item/agentMessage/delta`、`item/reasoning/textDelta`、`item/commandExecution/outputDelta`、`turn/diff/updated`、`turn/started`、`turn/completed`
   - 真实审批请求：`item/commandExecution/requestApproval`、`item/fileChange/requestApproval`、`item/permissions/requestApproval`、`item/tool/requestUserInput`
3. **已有会话边界说明**：支持通过 `thread/list` + `~/.codex/sqlite/codex.db` 只读索引发现现有历史会话并通过 `thread/resume` 接管交互；若已有独立 CLI 进程独占某 thread 写锁，则明确标记为只读观察并提供通过共享 `codex app-server` 启动新会话的能力，绝不用普通 LLM API 伪造。

### 4.3 Antigravity 集成策略与防递归守卫

1. **多源探测策略**（按稳定度分层）：
   - Layer 1：若检测到本机 `ANTIGRAVITY_LS_ADDRESS` + `ANTIGRAVITY_CSRF_TOKEN`（或通过安全配置注入），通过官方 `product.v1.ConversationService` Connect HTTP+JSON 接口列出/读取/创建会话。
   - Layer 2：低开销只读监听 `%USERPROFILE%\.gemini\antigravity\brain\<id>\.system_generated\logs\transcript.jsonl`，实时解析工具调用、消息进度、状态与产物。
   - Layer 3：针对用户显式发起的新消息，通过 `agy --output-format stream-json --conversation <id> --print` 桥接真实执行，并如实通过 `AgentCapabilities` 声明当前模式支持的精确能力（若未接入原生交互式审批钩子，绝不伪造“已批准”状态）。
2. **强制防递归自保护（Self-Loop Guard）**：
   - 适配器维护 `protected_conversation_ids` 黑名单（默认自动读取当前环境变量 `ANTIGRAVITY_CONVERSATION_ID` 及配置文件中的受保护 ID）。
   - 对受保护会话仅允许只读展示元数据与状态，**严禁**任何写操作、自动发送消息或自动控制循环。

### 4.4 网易云音乐实时同步策略

1. **播放状态与毫秒级时间线**：通过 Rust `windows` crate 调用 Windows 11 原生 SMTC (`GlobalSystemMediaTransportControlsSessionManager`)，按 `SourceAppUserModelId` 优先匹配网易云音乐（`cloudmusic`），监听 `MediaPropertiesChanged`、`PlaybackInfoChanged`、`TimelinePropertiesChanged` 事件。
2. **低频同步 + 客户端插值**：服务端仅在切歌、播放/暂停、Seek 或漂移 > 400ms 时推送 `MusicChanged` / `MusicProgressUpdated`（携带 `position_ms`、`server_timestamp_ms`、`playback_rate`），平板客户端以 `requestAnimationFrame` 做 60/120fps 平滑插值，严禁高频轮询。
3. **真实歌词（LRC / 逐字 YRC / 翻译）**：
   - 优先读取 `%LOCALAPPDATA%\NetEase\CloudMusic\webdata\file\playingList` 精确匹配 `song_id`；
   - 回退通过网易云公开接口搜索匹配并拉取 `/api/song/lyric?id=<id>&lv=-1&kv=-1&tv=-1&yv=-1`；
   - 歌词结果写入本地 SQLite 缓存，断网或重复播放零延迟命中；
   - 不采用侵入式进程内存读取作为默认路径（保留可选特性标志与兼容性检测接口）。

## 5. Git 分支与并行协作规范

```text
main                       # 受保护主干：主 Agent 架构/协议/文档与最终集成验收
├── feature/backend-core   # GPT-6.1-Sol-High 专属后端开发分支（crates/）
├── feature/frontend-neon  # Neon 专属前端开发分支（apps/tablet-web/）
└── integration            # 主 Agent 联调、Tauri 桌面端集成与端到端测试分支
```

- **文件所有权隔离**：
  - `crates/**` → GPT-6.1-Sol-High
  - `apps/tablet-web/**` & `docs/DESIGN_SYSTEM.md` 视觉实现细节 → Neon
  - `docs/**`, `apps/desktop/**`, `scripts/**`, 根目录 `Cargo.toml` 协调与合入 → Antigravity 主 Agent
- 协议变更必须先更新 `docs/API_CONTRACT.md`，由主 Agent 同步双方后再执行修改。
