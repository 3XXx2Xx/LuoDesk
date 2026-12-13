# LuoDesk — AI Agent 智能桌面中枢

[![License: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-blue.svg)](LICENSE)
[![Platform: Windows 11 + Android 13+](https://img.shields.io/badge/Platform-Windows%2011%20%7C%20Android%2013%2B-0ea5e9.svg)](#快速启动与平板配对)
[![Stack: Rust + Tauri 2 + React 19 + Jetpack Compose](https://img.shields.io/badge/Stack-Rust%20%7C%20Tauri%202%20%7C%20React%2019%20%7C%20Compose-38bdf8.svg)](#仓库目录结构)

> 高颜值 Liquid Glass 液态玻璃 · 低资源占用 Rust 后端 · Windows 11 桌面管理端 · **Android 原生平板 App & Web PWA 双客户端** · **有线 USB / 蓝牙 PAN 优先** · **AGPL-3.0-only**

LuoDesk 不是远程桌面镜像软件，而是基于真实数据接口与双向强类型事件流的独立智能控制中心：将 13.2 英寸等 Android 横屏平板变成 Windows 11 电脑的桌搭级 AI Agent 交互中枢与沉浸式网易云音乐逐字歌词台。

---

## 核心特性

1. **真实 Codex 双向交互与审批（`luodesk-codex`）**
   - 直连本机官方 `codex app-server` JSON-RPC 协议，支持会话发现、新建/恢复会话、流式 Markdown & Unified Diff 展示、命令/文件权限审批与任务中止（绝不用普通 LLM API 伪造）。
2. **真实 Antigravity 监控与防递归自保护（`luodesk-antigravity`）**
   - 实时读取本机 Antigravity 会话、`transcript.jsonl` 及运行状态；内置 **Self-Loop Guard 防递归守卫**，自动锁定受保护的开发会话为只读并拦截写操作（`403 PROTECTED_SESSION`）。
3. **网易云音乐 3.x 深度联动 + 逐字歌词舞台（`luodesk-music` + AMLL）**
   - 通过 Windows 11 原生 **SMTC** 监听官方网易云音乐客户端（`cloudmusic.exe`），捕获歌曲、歌手、封面、播放状态与媒体控制；
   - 结合 `orpheus://` 静默防闪屏控制与 `cloudmusic.elog` 双向同步，支持**真实进度条拖拽跳转、播放模式切换（列表循环/单曲循环/随机/心动）、本地 `playingList` 队列选曲、红心喜欢状态同步**（可选配置 `LUODESK_NETEASE_COOKIE` 环境变量）与封面防滞后校验；
   - 解析真实 **LRC / 逐字 YRC / 双语翻译歌词** 并写入本地 SQLite 缓存，Web 端集成 `@applemusic-like-lyrics/react`、Android 原生端提供 60/120fps 本地逐字歌词舞台。
4. **双端 Liquid Glass 液态玻璃客户端**
   - **Android 原生平板端（`apps/tablet-android`）**：基于 Jetpack Compose + Kotlin + Android 13+ 原生 **AGSL 流体光场着色器** + `io.github.kyant0:backdrop` 硬件级实时光学折射、色散与毛玻璃渲染，支持本地静态图片 / ExoPlayer 循环视频壁纸导入、系统相册持久化授权与防烧屏沉浸模式。
   - **平板 Web PWA 端（`apps/tablet-web`）**：React 19 + TypeScript + WebGL2 流体画布 + SVG 光学曲面折射 + `@applemusic-like-lyrics/react` 逐字歌词，支持 6 套主题（含 `Luo Cyan #66CCFF` 原创抽象光谱与封面自适应取色）、`Ultra / Balanced / Eco` 三档性能降级、Screen Wake Lock 屏幕常亮与智能审批浮层队列。
5. **有线 USB & 蓝牙优先连接**
   - **首选：有线 USB（ADB Reverse）**——通过 `adb reverse tcp:17890 tcp:17890`，平板直连 `http://127.0.0.1:17890`（<1ms 延迟、边连边充，免自签名证书即可开启 PWA Secure Context 与屏幕常亮）；
   - **备选 1：有线 USB 网络共享（RNDIS / NCM）**——无需开启 USB 调试；
   - **备选 2：蓝牙个人局域网（Bluetooth PAN）**——纯蓝牙无线直连；
   - **兼容备用：局域网 Wi-Fi**（桌面端默认仅绑定 `127.0.0.1` 回环，可按需切换局域网监听）。
6. **Windows 11 Tauri 2 桌面管理端（`apps/desktop`）**
   - 内嵌 Rust 服务端启停、系统托盘、`--silent` 静默开机自启、自动探测 WinGet ADB 与热插拔 USB 反向端口绑定、一次性 6 位配对码 & 二维码、已授权平板撤销、实时硬件热传感（CPU/GPU/内存）与诊断日志。

---

## 快速启动与平板配对

### 方式一：下载 Release 预编译产物（推荐）

前往本仓库 **[Releases](https://github.com/liangyuer/LuoDesk/releases)** 页面下载：
- Windows 端：`LuoDesk-v0.1.0-win64-portable.zip`（解压后双击运行 `luodesk-desktop.exe`）
- Android 平板端（可选，推荐 Android 13+ arm64-v8a 平板）：`LuoDesk-Tablet-v0.1.0-arm64-v8a.apk`

配对步骤：
1. 在 Windows 运行 `luodesk-desktop.exe`，自动启动内嵌服务（默认监听 `127.0.0.1:17890`）并常驻系统托盘；
2. 用 USB-C 线连接 Android 平板，点击桌面端 **「一键 USB ADB 绑定」**（或运行 `scripts/connect-usb.ps1`）；
3. 打开平板上的 **LuoDesk 原生 App**（或在 Chrome / Edge 访问 `http://127.0.0.1:17890` 安装 PWA），输入桌面端显示的 **6 位一次性配对码** 即可完成授权。

> 可选功能：若希望在平板端通过官方接口同步网易云红心喜欢状态，可在启动服务前为本机用户环境设置 `LUODESK_NETEASE_COOKIE`（仅在本机进程读取，不上传任何第三方服务器）。

### 方式二：蓝牙直连（Bluetooth PAN）

详细 30 秒配对步骤见 [scripts/connect-bluetooth.md](scripts/connect-bluetooth.md)。

### 方式三：命令行便携服务启动

```powershell
# 完整模式（支持 USB ADB + USB 网络共享 + 蓝牙 PAN + 局域网）
.\scripts\start-luodesk.ps1

# 严格仅限有线 USB ADB 模式（仅绑定 127.0.0.1，不暴露局域网）
.\scripts\start-luodesk.ps1 -UsbOnly
```

---

## 仓库目录结构

```text
LuoDesk/
├── Cargo.toml                  # Rust 后端 10-crate Cargo Workspace
├── crates/
│   ├── luodesk-protocol/       # 前后端冻结通信协议 v1.0.0 (camelCase)
│   ├── luodesk-storage/        # SQLite (rusqlite bundled) 持久化
│   ├── luodesk-security/       # 一次性配对码、SHA-256 Token、撤销、防重放
│   ├── luodesk-core/           # EventBus (512 环形缓冲)、快照与原子幂等审批状态机
│   ├── luodesk-agent/          # 统一 AgentAdapter trait 与注册中心
│   ├── luodesk-codex/          # 官方 codex app-server JSON-RPC 双向适配器
│   ├── luodesk-antigravity/    # Antigravity 适配器 + 防递归守卫
│   ├── luodesk-music/          # Windows SMTC + 网易云 orpheus/elog/playingList/YRC 歌词与封面引擎
│   ├── luodesk-system/         # sysinfo/PDH 硬件监控 + USB/蓝牙/LAN 通道探测
│   └── luodesk-server/         # Axum REST + WebSocket (/ws/v1) + 静态 PWA 托管
├── apps/
│   ├── desktop/                # Windows 11 Tauri 2 桌面管理端 (系统托盘 + 内嵌服务)
│   ├── tablet-web/             # 13.2" 平板 Liquid Glass PWA (React 19 + TS + Motion + AMLL)
│   └── tablet-android/         # Android 13+ 原生平板 App (Jetpack Compose + AGSL + Backdrop)
├── scripts/                    # USB ADB、蓝牙指南与便携启动脚本
├── docs/                       # 架构、冻结协议、设计系统、开发日志与第三方开源声明
├── LICENSE                     # GNU Affero General Public License v3.0 only (完整正文)
└── README.md
```

---

## 本地构建与全量验证

```powershell
# 1. Web 平板前端类型检查、单测与生产构建
cd apps/tablet-web
npm ci
npm run typecheck
npm run test
npm run build

# 2. Rust 后端全量质量门禁与发布构建
cd ../..
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cargo build --release -p luodesk-server

# 3. Tauri 2 Windows 桌面管理端发布构建
cargo build --release --manifest-path apps/desktop/src-tauri/Cargo.toml

# 4. Android 原生平板端 Release APK 构建（需已安装 Android SDK & JDK 17+）
cd apps/tablet-android
.\gradlew.bat assembleRelease
```

---

## 开源协议、核心开源依赖与参考项目致谢

### 开源协议（License）

本项目直接集成 `@applemusic-like-lyrics/react` 与 `@applemusic-like-lyrics/core`（AMLL），依据其 **`GNU Affero General Public License v3.0 only (AGPL-3.0-only)`** 许可条款，**LuoDesk 整体遵循 `AGPL-3.0-only` 开源协议**发布。完整许可证正文见 [LICENSE](LICENSE)，详细依赖与合规清单见 [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md)。

### 核心直接集成开源项目

| 项目 | 开源协议 | 用途说明 |
| :--- | :--- | :--- |
| [Steve-xmh/applemusic-like-lyrics](https://github.com/Steve-xmh/applemusic-like-lyrics) (`@applemusic-like-lyrics/react`, `core`) | **AGPL-3.0-only** | Web 平板端沉浸式逐字 / 双语歌词渲染与弹簧动效 |
| [Kyant0/AndroidLiquidGlass](https://github.com/Kyant0/AndroidLiquidGlass) (`io.github.kyant0:backdrop`) & [Kyant0/Capsule](https://github.com/Kyant0/Capsule) (`io.github.kyant0:shapes`) | **Apache-2.0** | Android 原生端 AGSL 液态玻璃折射、色散、实时毛玻璃与超椭圆胶囊形状 |
| [tauri-apps/tauri](https://github.com/tauri-apps/tauri) (v2) | **MIT OR Apache-2.0** | Windows 11 轻量桌面管理端、系统托盘与 WebView2 容器 |
| [tokio-rs/tokio](https://github.com/tokio-rs/tokio) & [tokio-rs/axum](https://github.com/tokio-rs/axum) | **MIT** | 高性能异步 Rust 运行时、REST 与 WebSocket 服务 |
| [microsoft/windows-rs](https://github.com/microsoft/windows-rs) | **MIT OR Apache-2.0** | Windows 11 原生 SMTC 媒体会话监听与窗口控制绑定 |
| [rusqlite/rusqlite](https://github.com/rusqlite/rusqlite) | **MIT** | 嵌入式 SQLite 状态、审批审计与歌词本地缓存 |
| [AndroidX / Jetpack Compose / Media3](https://developer.android.com/jetpack/compose), [OkHttp](https://github.com/square/okhttp), [Coil 3](https://github.com/coil-kt/coil) | **Apache-2.0** | Android 原生 UI、网络通信、封面加载与循环视频壁纸 |

### 架构与实现参考项目（Design & Protocol References）

以下优秀开源项目为 LuoDesk 的协议对接、媒体同步与多端 Agent 交互设计提供了重要参考，特此致谢：

- **[openai/codex](https://github.com/openai/codex)**（Apache-2.0）：官方 `codex app-server` JSON-RPC 协议规范与事件流参考。
- **[jx70/dsh-cloudmusic-player](https://github.com/jx70/dsh-cloudmusic-player)**（MIT）：网易云音乐 3.x `orpheus://` `--webcmd` 进度跳转与控制协议、静默窗口防闪屏策略，以及 `cloudmusic.elog` 逐字节置换解码思路参考。
- **[ZiweiZhou99/MyLyrics](https://github.com/ZiweiZhou99/MyLyrics)** & **[maker114/netease-lyric-api](https://github.com/maker114/netease-lyric-api)**：Windows SMTC 与网易云歌词同步匹配思路参考。
- **[slopus/happy](https://github.com/slopus/happy)**、[lezi-fun/codex-webui](https://github.com/lezi-fun/codex-webui)、[isgeles/codexremote](https://github.com/isgeles/codexremote)：多端 Agent 会话流与审批交互体验参考。
- **[AvenalJ/AntigravityMobile](https://github.com/AvenalJ/AntigravityMobile)**、[DrOpenSource/AG-Remote](https://github.com/DrOpenSource/AG-Remote)、[Belal33/antigravity-mobile-proxy](https://github.com/Belal33/antigravity-mobile-proxy)、[d3bj-works/agr](https://github.com/d3bj-works/agr)：Antigravity 远程监控边界与安全隔离设计参考。

> **视觉素材与合规声明**：LuoDesk 预设配色 **Luo Cyan（天青流光 `#66CCFF`）** 仅使用原创抽象色板与程序化着色器，本公开仓库及官方 Release 产物**不包含也不分发**任何受版权保护的角色立绘、音频或个人壁纸素材。用户可在平板端自行导入本地图片或视频壁纸，所有壁纸均仅保存在用户本地设备。
