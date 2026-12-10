# LuoDesk 第三方开源组件与许可证声明（THIRD_PARTY_NOTICES.md）

> 项目主许可证：**`AGPL-3.0-only`**（见根目录 `LICENSE`）

## 1. 许可证合规说明

LuoDesk 前端直接引入 `@applemusic-like-lyrics/react` 与 `@applemusic-like-lyrics/core`（AMLL），其上游许可证为 **`GNU Affero General Public License v3.0 only (AGPL-3.0-only)`**。
依据 AGPL-3.0-only 传染性与网络交互条款，LuoDesk 整体按 **`AGPL-3.0-only`** 发布，并在软件界面“关于 / 许可证”及本文件中明确披露完整源码获取与第三方版权声明。

## 2. 直接依赖与主要开源组件

### 2.1 前端（`apps/tablet-web`）

| 组件 | 协议 | 用途 |
| :--- | :--- | :--- |
| `@applemusic-like-lyrics/react` / `@applemusic-like-lyrics/core` | **AGPL-3.0-only** | 沉浸式逐字/双语歌词渲染与动效 |
| `react` / `react-dom` | MIT | UI 渲染框架 |
| `vite` / `@vitejs/plugin-react` | MIT | 构建与开发服务 |
| `motion` | MIT | 流体物理弹簧动效 |
| `lucide-react` | ISC | 线性图标系统 |
| `react-markdown` / `remark-gfm` / `rehype-sanitize` | MIT | 安全 Markdown 渲染与 XSS 清洗 |
| `shiki` 或 `highlight.js` | MIT / BSD-3-Clause | 代码块与 Diff 语法高亮 |
| `vitest` / `@testing-library/react` | MIT | 前端单元与组件测试 |

### 2.2 Rust 后端与桌面端（`crates/` & `apps/desktop`）

| 组件 | 协议 | 用途 |
| :--- | :--- | :--- |
| `tokio` | MIT | 异步运行时 |
| `axum` / `tower-http` | MIT | HTTP / WebSocket 服务与中间件 |
| `serde` / `serde_json` | MIT OR Apache-2.0 | 协议序列化 |
| `sqlx` (SQLite) | MIT OR Apache-2.0 | 本地持久化与迁移 |
| `reqwest` | MIT OR Apache-2.0 | HTTP 客户端（歌词与本地服务通信） |
| `windows` (`windows-rs`) | MIT OR Apache-2.0 | Windows SMTC 系统媒体控制接口 |
| `sysinfo` | MIT | 硬件监控 |
| `tracing` / `tracing-subscriber` | MIT | 结构化日志 |
| `qrcode` | MIT OR Apache-2.0 | 桌面管理端配对二维码生成 |
| `tauri` (v2) | MIT OR Apache-2.0 | Windows 桌面管理端、系统托盘、开机自启 |

## 3. 架构调研参考项目（仅设计参考，未直接复制专有代码）

- `openai/codex`（Apache-2.0）：官方 `codex app-server` JSON-RPC 协议规范参考。
- `slopus/happy`、`lezi-fun/codex-webui`、`isgeles/codexremote`：多端 Agent 会话流与审批交互模式调研参考。
- `AvenalJ/AntigravityMobile`、`DrOpenSource/AG-Remote`、`Belal33/antigravity-mobile-proxy`、`d3bj-works/agr`：Antigravity 远程监控边界与安全隔离参考。
- `ZiweiZhou99/MyLyrics`、`maker114/netease-lyric-api`：Windows SMTC 与网易云歌词同步思路参考。
- `jx70/dsh-cloudmusic-player`（MIT）：网易云音乐 3.x `orpheus://` `--webcmd` 进度跳转协议、静默窗口防闪屏机制与 `cloudmusic.elog` 逐字节置换解码参考。

## 4. 视觉与角色素材声明

- LuoDesk 预设配色 **Luo Cyan（天依青）** 仅采用原创抽象色板（`#66CCFF` 延展冰透玻璃光谱），**不包含也不分发**任何受版权保护的角色立绘、音频或商业素材。
- 氛围模式支持用户通过本地文件选择器自行导入静态图片或视频壁纸，所有壁纸仅存储在用户本地浏览器/设备中。
