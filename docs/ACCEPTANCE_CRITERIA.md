# LuoDesk 验收标准（ACCEPTANCE_CRITERIA.md）

> 验收裁决人：Antigravity 主 Agent（严禁盲信子 Agent 自述，必须亲自编译、运行、截图、端到端验证）

## 1. 工程与构建验收

- [ ] **Git 隔离合规**：存在 `main`、`feature/backend-core`、`feature/frontend-neon`、`integration` 分支，前后端提交记录清晰且无无协调冲突。
- [ ] **Rust 后端全量质量门禁**：
  - `cargo fmt --all -- --check` 通过
  - `cargo check --workspace` 零错误
  - `cargo clippy --workspace --all-targets -- -D warnings` 零告警
  - `cargo test --workspace` 100% 通过（覆盖协议序列化、事件总线快照/增量恢复、审批幂等与防跨会话、防重放、LRC/YRC 解析、防递归守卫、REST/WS 集成测试）
- [ ] **前端全量质量门禁**：
  - TypeScript `tsc --noEmit` 零错误
  - Vitest 单元/组件测试 100% 通过
  - `npm run build` 生产构建成功并输出可被 Rust 静态托管的 PWA 产物（含 `manifest.webmanifest`、图标、Service Worker）
- [ ] **Tauri 2 Windows 桌面管理端**：
  - `apps/desktop` 成功构建 Windows 可运行程序（托盘、启停服务、有线 USB/蓝牙配对二维码、设备管理、Agent 与网易云状态、日志诊断）。

## 2. 真实能力验收（严禁空壳按钮与假数据）

- [ ] **有线 USB 与蓝牙连接通道**：
  - `/api/v1/transports` 实时返回 USB ADB、USB RNDIS、Bluetooth PAN、LAN Wi-Fi 真实检测结果。
  - 提供一键 `adb reverse` 绑定接口与独立部署脚本 `scripts/connect-usb.ps1`、`scripts/connect-bluetooth.md`。
- [ ] **Codex 真实集成**：
  - 通过官方 `codex app-server` JSON-RPC 建立真实连接，列出本机真实线程/会话、支持发起会话、双向消息流、审批请求响应与中止。
- [ ] **Antigravity 真实集成与防递归守卫**：
  - 可真实读取本机 Antigravity 会话/转录状态与 `ConversationService`（可用时），且对受保护开发会话强制只读，绝不触发递归控制循环。
- [ ] **网易云音乐真实同步 + AMLL 歌词**：
  - 通过 Windows SMTC 实时捕获正在运行的网易云音乐客户端曲目、封面、播放状态、毫秒进度；结合 `playingList` 与歌词接口获取真实 LRC/YRC/双语歌词并本地缓存；前端通过 `@applemusic-like-lyrics/react` 流畅渲染，客户端 `rAF` 60fps 插值。
- [ ] **安全与幂等审批**：
  - 未授权请求被 `401` / WS `4001` 拒绝；一次性配对码超时或使用后失效；设备撤销后立即失效；重复提交同一审批返回幂等或 `409`；跨会话审批返回 `409`；危险操作严禁自动批准；XSS Markdown 载荷经 `rehype-sanitize` 消毒。
- [ ] **Liquid Glass 视觉与 13.2" 平板横屏验证**：
  - 真实运行后端 + 前端，在 **2880×1800 / 1440×900 (16:10 横屏)** 视口下通过内置浏览器检查与高分辨率截图验收：仪表盘、Agent 工作台、AMLL 沉浸歌词、氛围模式、审批液态玻璃浮层、低性能降级模式、6 套主题（含 Luo Cyan 与 Album Adaptive），并确认无 Demo 假数据常驻泄漏。
- [ ] **诚实边界报告**：对本机无真实 Android 实体平板真机 USB 插入测试的项，如实区分「已在本机 Windows 实测验证」与「需连接实体 Android 平板复验」。
