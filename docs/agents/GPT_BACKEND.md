# GPT-6.1-Sol-High 后端开发任务书（GPT_BACKEND.md）

> 角色：首席 Rust 后端工程师 | 专属分支：`feature/backend-core` | 允许修改路径：`Cargo.toml`, `Cargo.lock`, `crates/**`, `tests/**`
>
> 严禁修改 `apps/tablet-web/**` 与 `docs/DESIGN_SYSTEM.md`（由 Neon 负责）。所有接口严格遵循 `docs/API_CONTRACT.md`（v1.0.0）。

## 1. 工作区结构与工程目标

在仓库根目录建立 Rust Cargo Workspace（目标工具链 `stable-x86_64-pc-windows-gnu`，Windows 11 x86_64）：

```text
Cargo.toml
crates/
├── luodesk-protocol/     # 100% 对齐 docs/API_CONTRACT.md 的所有 REST/WS/Event/Transport/Capabilities 结构体（camelCase）
├── luodesk-core/         # EventBus (tokio::broadcast + 512 条环形序列缓存), StateSnapshot 管理器, 审批幂等状态机
├── luodesk-security/     # 6 位一次性配对码 + 二维码载荷生成、设备 Token 签发/哈希存储/撤销、防重放 nonce 校验、审批审计
├── luodesk-storage/      # SQLite (sqlx, bundled sqlite) 迁移与持久化：devices, approval_audit, lyrics_cache, kv_state
├── luodesk-agent/        # AgentAdapter async trait + AgentRegistry + 统一错误与能力校验
├── luodesk-codex/        # 真实 Codex App Server (codex app-server JSON-RPC over stdio) 双向客户端、线程发现/恢复/审批/中止
├── luodesk-antigravity/  # 真实 Antigravity 适配器（ConversationService HTTP + transcript.jsonl 监听 + agy CLI 桥接 + 强制防递归守卫）
├── luodesk-music/        # Windows SMTC (windows crate) 监听网易云 + playingList song_id 匹配 + 真实 LRC/YRC/双语解析与缓存
├── luodesk-system/       # sysinfo 硬件监控 + Windows 传输通道探测器（USB ADB reverse / USB RNDIS / Bluetooth PAN / LAN Wi-Fi）
└── luodesk-server/       # Axum HTTP + WebSocket (/ws/v1) 服务端 + 静态 PWA 目录托管 + CLI 启动入口
```

## 2. 强制技术规范（逐条落实，严禁假实现）

1. **有线 USB 与蓝牙优先传输支持（`luodesk-system` + `luodesk-server`）**：
   - `GET /api/v1/transports`：真实探测本机 `adb` 可用性与已连接序列号、`adb reverse --list` 状态、通过 PowerShell/OS 网卡枚举识别 USB RNDIS/NCM 虚拟网卡与 `Bluetooth` PAN 网络适配器，以及可选 LAN Wi-Fi IP，按 `usb_adb` → `usb_rndis` → `bluetooth_pan` → `lan_wifi` 优先级返回 `TransportStatus`。
   - `POST /api/v1/transports/usb/bind`：真实调用 `adb reverse tcp:<port> tcp:<port>` 并返回结果（若本机未安装 `adb` 或无 USB 设备，返回清晰的诊断信息而非 panic）。
   - 支持 `--bind 127.0.0.1`（严格仅 USB ADB 模式）与默认 `--bind 0.0.0.0`（支持 USB RNDIS + 蓝牙 PAN + LAN）。
2. **安全与幂等审批（`luodesk-security` + `luodesk-core`）**：
   - 配对码 180 秒过期且单次使用即失效；设备 Token 仅在数据库中保存 SHA-256 哈希，不落盘明文，不泄露任何本机 API Key。
   - 审批解析 `POST /api/v1/approvals/:id/resolve` 强制验证 `(agentId, sessionId, requestId)` 三元组绑定与 `idempotencyKey`；重复提交不同 key 返回 `409 APPROVAL_ALREADY_RESOLVED`，跨会话返回 `409 APPROVAL_SESSION_MISMATCH`。
   - **严禁自动批准任何危险操作**；所有审批动作落库 `approval_audit`。
3. **真实 Codex App Server 适配器（`luodesk-codex`）**：
   - 探测本机 `codex.exe`（`PATH` 或 `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin\codex.exe`），启动/管理 `codex app-server` 子进程，通过 newline-delimited JSON-RPC 发送 `initialize`、`thread/list`、`thread/start`、`thread/resume`、`turn/start`、`turn/interrupt`。
   - 监听真实服务端请求：`item/commandExecution/requestApproval`、`item/fileChange/requestApproval`、`item/permissions/requestApproval`、`item/tool/requestUserInput` 并映射为 `ApprovalRequested` 事件；收到平板审批后向 JSON-RPC 回发真实响应。
   - 监听流式通知：`item/agentMessage/delta`、`item/reasoning/textDelta`、`item/commandExecution/outputDelta`、`turn/diff/updated`、`turn/completed`、`error`。
   - 若启动失败或未登录，如实上报 `connectionState: "unavailable"` 与真实 `lastError`，绝不用普通 LLM API 冒充。
4. **真实 Antigravity 适配器与防递归守卫（`luodesk-antigravity`）**：
   - 扫描 `%USERPROFILE%\.gemini\antigravity\brain\*\` 下的会话目录与 `.system_generated\logs\transcript.jsonl` 增量变化；若存在 `ANTIGRAVITY_LS_ADDRESS` & `ANTIGRAVITY_CSRF_TOKEN` 环境变量，则额外调用 `ConversationService/ListConversations` 获取实时运行状态。
   - **防递归守卫**：默认将当前环境变量 `ANTIGRAVITY_CONVERSATION_ID` 以及 `LUODESK_PROTECTED_CONVERSATIONS` 中的会话标记为 `protectedSelf: true, readOnly: true`，对其发起写消息/中止/审批一律拒绝并返回 `403 PROTECTED_SESSION`。
   - 对非受保护会话，可通过 `agy --output-format stream-json --conversation <id> --print` 发送消息并流式解析输出；`AgentCapabilities` 如实声明不支持原生跨进程拦截审批（`approvals: false` 或显式标注桥接条件）。
5. **真实网易云音乐 SMTC + 歌词引擎（`luodesk-music`）**：
   - 在 Windows 上使用 `windows` crate 调用 `GlobalSystemMediaTransportControlsSessionManager` 实时监听当前媒体会话（优先匹配 `cloudmusic` / `NetEase`），读取标题、歌手、专辑、封面 Thumbnail 二进制流、播放状态与 Timeline 进度（`position_ms`、`duration_ms`、`server_timestamp_ms`）。
   - 解析 `%LOCALAPPDATA%\NetEase\CloudMusic\webdata\file\playingList` JSON 精确匹配 `song_id`；回退请求网易云公开歌词接口获取 LRC + YRC（逐字）+ 翻译歌词，并写入 SQLite 缓存。
   - 实现完备的 **LRC 与网易云 YRC (`[start,dur](wordStart,wordDur,0)字`) 解析器**，输出对齐 `API_CONTRACT.md` 的 `MusicLyrics { lines: Vec<LyricLine> }`。
   - 禁止高频轮询客户端：仅在切歌、播放/暂停、Seek 或进度漂移超过 400ms 时发布 `MusicChanged` / `MusicProgressUpdated` / `MusicPaused`。

## 3. 交付与验收命令

完成全部实现后，必须在仓库内真实通过以下命令：

```powershell
cargo fmt --all -- --check
cargo check --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

并提交包含以下内容的单元测试与集成测试：
- 协议 JSON camelCase 往返序列化测试
- EventBus 序列号与断线增量/快照恢复测试
- 配对码过期、单次消费、设备撤销、未授权拦截（401 / WS 4001）与防重放测试
- 审批幂等与跨会话冲突（409）测试
- Antigravity 防递归守卫（403 PROTECTED_SESSION）测试
- LRC / YRC 逐字 + 双语歌词解析测试
- Axum REST + WebSocket 端到端集成测试
