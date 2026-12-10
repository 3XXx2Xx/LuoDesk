# LuoDesk 任务看板（TASK_BOARD.md）

> 维护人：Antigravity 主 Agent | 并行模式：GPT-6.1-Sol-High（后端） × Neon（前端）

## Phase 0：环境与基建（Antigravity 主 Agent）
- [x] 检测多 Agent 调度能力（Neon 子 Agent + Codex `gpt-6.1-sol + high` 实测可用）
- [x] 导出本机 `codex app-server` 真实 JSON-RPC Schema 并验证 Antigravity / 网易云本机环境
- [x] 完成开源参考调研与许可证合规审计（用户拍板：`AGPL-3.0-only` + `@applemusic-like-lyrics/react`）
- [x] 完成连接架构升级（用户拍板：**有线 USB [ADB Reverse / RNDIS] 与蓝牙 [Bluetooth PAN] 优先**，保留局域网备用）
- [x] 完成 MinGit + Rustup (`stable-x86_64-pc-windows-gnu`) + WinLibs MinGW-UCRT 工具链验证
- [x] 初始化 Git 仓库与分支体系（`main`, `feature/backend-core`, `feature/frontend-neon`, `integration`）

## Phase 1：架构冻结与契约建立（Antigravity 主 Agent）
- [x] 编写 `LICENSE`、`docs/ARCHITECTURE.md`、`docs/API_CONTRACT.md`、`docs/DESIGN_SYSTEM.md`
- [x] 编写 `docs/THIRD_PARTY_NOTICES.md`、`docs/ACCEPTANCE_CRITERIA.md`、`docs/TASK_BOARD.md`、`docs/DEVELOPMENT_LOG.md`
- [x] 编写并行子 Agent 专属任务书 `docs/agents/GPT_BACKEND.md` 与 `docs/agents/NEON_FRONTEND.md`
- [x] 冻结协议 v1.0.0（含 Section 4.1 精确 REST DTO）并分发并行任务

## Phase 2：核心并行开发
### 后端轨道（GPT-6.1-Sol-High · `feature/backend-core`）
- [x] `BE-01`: Rust Cargo Workspace + `luodesk-protocol`（强类型协议与 wire 往返测试）
- [x] `BE-02`: `luodesk-core`（EventBus 512 环形增量缓冲、快照状态机、审批幂等表）+ `luodesk-storage`（SQLite/rusqlite bundled）
- [x] `BE-03`: `luodesk-security`（一次性配对码/二维码、设备签发/撤销、Bearer+防重放、审批审计、禁止自动批高危）
- [x] `BE-04`: `luodesk-agent` + `luodesk-codex`（真实 `codex app-server` JSON-RPC 双向流、会话发现、审批、中止）
- [x] `BE-05`: `luodesk-antigravity`（真实会话发现、transcript 实时监听、`ConversationService`/`agy` 桥接、强制防递归自保护）
- [x] `BE-06`: `luodesk-music`（Windows SMTC 监听网易云 + `playingList` 匹配 + 真实 LRC/YRC/双语歌词拉取与缓存）+ `luodesk-system`（硬件+传输通道 USB ADB/RNDIS/蓝牙 PAN 检测）
- [x] `BE-07`: `luodesk-server`（Axum REST + WS `/ws/v1` + 静态 PWA 托管 + 完整 27 项单测与集成测试）

### 前端轨道（Neon · `feature/frontend-neon`）
- [x] `FE-01`: `apps/tablet-web` Vite + React 19 + TS + PWA 工程脚手架与强类型 `protocol/types.ts` + WebSocket/REST 客户端（含断线重连、时钟校准、DEMO 显式开关）
- [x] `FE-02`: 原创 Liquid Glass 渲染系统（WebGL2 流体环境画布、SVG 折射/色散、动态高光、6 大主题含 Luo Cyan & Album Adaptive、3 档性能降级）
- [x] `FE-03`: 13.2" 16:10 横屏自适应框架、自动隐藏胶囊导航、全屏与 Wake Lock 屏幕常亮、配对/连接通道向导（有线 USB / 蓝牙 PAN / 二维码）
- [x] `FE-04`: 智能仪表盘（音乐主视觉、Agent 双核状态、待审批徽章、时钟、硬件与传输状态）
- [x] `FE-05`: Agent 工作台（多会话、流式 Markdown+XSS 防护、代码高亮、工具卡片、Unified Diff、双向对话与中止）
- [x] `FE-06`: 沉浸式音乐舞台（集成 `@applemusic-like-lyrics/react`、60fps 客户端插值、双语与逐字、封面自适应色、字体/字号调节）
- [x] `FE-07`: 氛围模式（本地静态/动态壁纸导入、防烧屏微位移、夜间/低功耗）+ 智能联动浮层队列（`ApprovalRequested` / `AgentCompleted`）
- [x] `FE-08`: 前端类型检查、Vitest 10 项测试与生产构建

## Phase 3：集成、桌面端与端到端实测（Antigravity 主 Agent · `integration`）
- [x] 审查并合并 `feature/backend-core` 与 `feature/frontend-neon`
- [x] 搭建并构建 `apps/desktop`（Tauri 2 Windows 桌面管理端：托盘、启停、有线 USB `adb reverse` 一键绑定、蓝牙 PAN 引导、配对二维码、设备管理、开机自启、日志诊断）
- [x] 启动真实后端 + 真实前端，执行 API/WS/安全/幂等审批/防递归/网易云 SMTC 实时歌词/Codex 真实联调
- [x] 使用内置浏览器在 1440×900 16:10 横屏视口实测全页面交互与视觉截图验收并修复实测 UI 细节

## Phase 4：发布与交付（Antigravity 主 Agent）
- [x] 编写有线 USB / 蓝牙配对脚本（`scripts/connect-usb.ps1`、`scripts/connect-bluetooth.md`、`scripts/start-luodesk.ps1`）与中文 `README.md`
- [x] 构建 Windows 便携发行产物（`dist-release/LuoDesk-win64-portable/`，含 `luodesk-desktop.exe` 与 `luodesk-server.exe`）
- [x] 输出真实测试报告、性能观测数据与诚实边界验收结论
