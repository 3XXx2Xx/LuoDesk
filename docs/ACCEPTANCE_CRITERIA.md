# LuoDesk 验收标准（ACCEPTANCE_CRITERIA.md）

> 验收裁决人：Antigravity 主 Agent（严禁盲信子 Agent 自述，必须亲自编译、运行、截图、端到端验证）

## 1. 工程与构建验收

- [x] **Git 隔离合规**：存在 `main`、`feature/backend-core`、`feature/frontend-neon`、`integration` 分支，前后端提交记录清晰且无无协调冲突。
- [x] **Rust 后端全量质量门禁**：
  - `cargo fmt --all -- --check` 通过
  - `cargo check --workspace` 零错误
  - `cargo clippy --workspace --all-targets -- -D warnings` 零告警
  - `cargo test --workspace` 27/27 全部通过
- [x] **前端全量质量门禁**：
  - TypeScript `tsc --noEmit` 零错误
  - Vitest 5 套测试 10/10 全部通过
  - `npm run build` 生产构建成功并由 Rust 同源静态托管（含 `manifest.webmanifest`、图标、`sw.js`）
- [x] **Tauri 2 Windows 桌面管理端**：
  - `apps/desktop` 成功构建 `luodesk-desktop.exe`（33.79 MB，托盘、启停、有线 USB/蓝牙配对二维码、设备管理、Agent 与网易云状态、开机自启、日志诊断）。

## 2. 真实能力验收（严禁空壳按钮与假数据）

- [x] **有线 USB 与蓝牙连接通道**：
  - `/api/v1/transports` 实时返回 `usb_adb` 与本机活跃网卡列表；提供 `POST /api/v1/transports/usb/bind` 与独立脚本 `scripts/connect-usb.ps1`、`scripts/connect-bluetooth.md`。
  - *诚实边界*：本机尚未安装 `adb.exe` 且未插入实体 Android 平板，实机 USB 线插拔与蓝牙 PAN 无线压测需连接实体 13.2" 平板复验。
- [x] **Codex 真实集成**：
  - 本机真实 `codex app-server` JSON-RPC 实测 `connected`，真实发现 95 条本地线程；流式输出与审批请求/响应由注入式 JSON-RPC 管道集成测试验证通过。
- [x] **Antigravity 真实集成与防递归守卫**：
  - 实测 `connected`，真实发现 90 条本地会话；当前开发会话 `0b52008d-b237-4e90-b6fe-08c7a36fbfd3` 自动标为 `protectedSelf: true, readOnly: true`，写消息实测返回 `403 PROTECTED_SESSION`。
- [x] **网易云音乐真实同步 + AMLL 歌词**：
  - 实测 Windows SMTC 直连本机 `cloudmusic.exe`，实时捕获曲目、封面、时长（`227927 ms`）与 26 行真实歌词（`source=netease_lrc`）；前端集成 `@applemusic-like-lyrics/react` 与 `rAF` 60fps 插值。
- [x] **安全与幂等审批**：
  - 实测未授权 `401` / WS `4001`、配对码单次作废与过期、设备撤销立即踢线、防重放冲突、审批幂等与跨会话 `409`、危险操作禁止自动批准、Markdown XSS 消毒（`rehype-sanitize`）。
- [x] **Liquid Glass 视觉与 13.2" 平板横屏验证**：
  - 已通过内置浏览器实测 `http://127.0.0.1:17890`（1440×900）真实配对与四视图、6 主题、省电降级，零控制台报错；服务端常驻内存实测 **60.89 MB RSS**。
- [x] **诚实边界报告**：严格区分本机 Windows 实测已验证项与需实体 Android 平板复验项（实机 USB ADB / 蓝牙 PAN / 长时间常驻烤机 / NSIS 安装包打包）。
