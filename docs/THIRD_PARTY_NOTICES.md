# LuoDesk 第三方开源组件、参考项目与许可证声明（THIRD_PARTY_NOTICES.md）

> 项目主许可证：**`GNU Affero General Public License v3.0 only (AGPL-3.0-only)`**（完整正文见根目录 [LICENSE](../LICENSE)）

## 1. 许可证合规说明

LuoDesk Web 平板端（`apps/tablet-web`）直接集成 [`@applemusic-like-lyrics/react`](https://github.com/Steve-xmh/applemusic-like-lyrics) 与 `@applemusic-like-lyrics/core`（AMLL），其上游许可证为 **`GNU Affero General Public License v3.0 only (AGPL-3.0-only)`**。

为严格遵守 AGPL-3.0-only 的传染性与网络交互源码提供条款（Section 13）：
1. LuoDesk 项目整体按 **`AGPL-3.0-only`** 发布，仓库根目录附带完整的 GNU AGPL v3.0 许可证正文；
2. 任何通过网络向用户提供修改版 LuoDesk 服务的部署方，均须依照 AGPL-3.0-only 条款向交互用户提供对应的完整源代码；
3. 本文件完整列明直接依赖的第三方开源组件、各组件原始许可证及架构调研参考项目。

---

## 2. 直接依赖与主要开源组件

### 2.1 Web 平板端（`apps/tablet-web`）

| 组件 | 协议 | 来源 / 项目 | 用途 |
| :--- | :--- | :--- | :--- |
| `@applemusic-like-lyrics/react` / `@applemusic-like-lyrics/core` | **AGPL-3.0-only** | [Steve-xmh/applemusic-like-lyrics](https://github.com/Steve-xmh/applemusic-like-lyrics) | 沉浸式逐字 / 双语歌词渲染与弹簧物理动效 |
| `react` / `react-dom` | MIT | [facebook/react](https://github.com/facebook/react) | UI 渲染框架 |
| `vite` / `@vitejs/plugin-react` | MIT | [vitejs/vite](https://github.com/vitejs/vite) | 前端构建与开发服务 |
| `motion` | MIT | [motiondivision/motion](https://github.com/motiondivision/motion) | 流体物理弹簧动效 |
| `lucide-react` | ISC | [lucide-icons/lucide](https://github.com/lucide-icons/lucide) | 线性图标系统 |
| `react-markdown` / `remark-gfm` / `rehype-sanitize` | MIT | [remarkjs/react-markdown](https://github.com/remarkjs/react-markdown) | 安全 Markdown 渲染与 XSS 清洗 |
| `highlight.js` | BSD-3-Clause | [highlightjs/highlight.js](https://github.com/highlightjs/highlight.js) | 代码块与 Unified Diff 语法高亮 |
| `vitest` / `@testing-library/react` | MIT | [vitest-dev/vitest](https://github.com/vitest-dev/vitest) | 前端单元与组件测试 |

### 2.2 Android 原生平板端（`apps/tablet-android`）

| 组件 | 协议 | 来源 / 项目 | 用途 |
| :--- | :--- | :--- | :--- |
| `io.github.kyant0:backdrop` | **Apache-2.0** | [Kyant0/AndroidLiquidGlass](https://github.com/Kyant0/AndroidLiquidGlass) | Android 13+ 原生 AGSL 液态玻璃折射、色散、实时背景模糊 |
| `io.github.kyant0:shapes` | **Apache-2.0** | [Kyant0/Capsule](https://github.com/Kyant0/Capsule) | 连续曲率胶囊与液态圆角形状 |
| Jetpack Compose / Material 3 / AndroidX (`core-ktx`, `activity-compose`, `lifecycle`) | Apache-2.0 | [AndroidX](https://github.com/androidx/androidx) | 原生声明式平板界面框架与状态生命周期 |
| AndroidX Media3 ExoPlayer (`media3-exoplayer`, `media3-ui`) | Apache-2.0 | [androidx/media](https://github.com/androidx/media) | 硬件加速循环动态视频壁纸播放 |
| `com.squareup.okhttp3:okhttp` | Apache-2.0 | [square/okhttp](https://github.com/square/okhttp) | REST 与 WebSocket 持久连接客户端 |
| `io.coil-kt.coil3:coil-compose` / `coil-network-okhttp` | Apache-2.0 | [coil-kt/coil](https://github.com/coil-kt/coil) | 异步专辑封面与本地自定义图片壁纸加载 |
| `kotlinx-serialization-json` / `kotlinx-coroutines-android` | Apache-2.0 | [Kotlin/kotlinx.serialization](https://github.com/Kotlin/kotlinx.serialization) | Wire Protocol v1.0.0 强类型序列化与协程并发 |

### 2.3 Rust 后端与 Windows 桌面管理端（`crates/` & `apps/desktop`）

| 组件 | 协议 | 来源 / 项目 | 用途 |
| :--- | :--- | :--- | :--- |
| `tokio` | MIT | [tokio-rs/tokio](https://github.com/tokio-rs/tokio) | 异步运行时 |
| `axum` / `tower` / `tower-http` | MIT | [tokio-rs/axum](https://github.com/tokio-rs/axum) | HTTP REST / WebSocket 服务与中间件 |
| `tokio-tungstenite` | MIT OR Apache-2.0 | [snapview/tokio-tungstenite](https://github.com/snapview/tokio-tungstenite) | WebSocket 协议栈与集成测试客户端 |
| `serde` / `serde_json` | MIT OR Apache-2.0 | [serde-rs/serde](https://github.com/serde-rs/serde) | 强类型协议序列化 |
| `rusqlite`（bundled SQLite） | MIT（SQLite 为 Public Domain） | [rusqlite/rusqlite](https://github.com/rusqlite/rusqlite) | 本地持久化、设备授权表、审批审计与歌词缓存 |
| `reqwest` | MIT OR Apache-2.0 | [seanmonstar/reqwest](https://github.com/seanmonstar/reqwest) | HTTP 客户端（歌词、封面与本地服务通信） |
| `windows` (`windows-rs`) | MIT OR Apache-2.0 | [microsoft/windows-rs](https://github.com/microsoft/windows-rs) | Windows 11 原生 SMTC 媒体控制、PDH 传感与窗口控制 |
| `sysinfo` | MIT | [GuillaumeGomez/sysinfo](https://github.com/GuillaumeGomez/sysinfo) | 跨模块原生硬件资源监控 |
| `thiserror` / `async-trait` / `futures-util` / `clap` | MIT OR Apache-2.0 | Rust 开源社区 | 错误建模、异步 Trait、流处理与命令行解析 |
| `sha2` / `hex` / `rand` / `uuid` | MIT OR Apache-2.0 | RustCrypto / uuid-rs | 配对 Token SHA-256 哈希、随机盐值与防重放 ID |
| `tracing` | MIT | [tokio-rs/tracing](https://github.com/tokio-rs/tracing) | 结构化诊断日志 |
| `qrcode` | MIT OR Apache-2.0 | [kennytm/qrcode-rust](https://github.com/kennytm/qrcode-rust) | 桌面管理端配对二维码 SVG 生成 |
| `tauri` (v2) | MIT OR Apache-2.0 | [tauri-apps/tauri](https://github.com/tauri-apps/tauri) | Windows 11 轻量桌面管理端、系统托盘与开机自启 |

---

## 3. 架构调研与实现参考项目（Acknowledgements & References）

以下开源项目在协议对接、媒体控制或交互架构方面提供了重要参考（设计思路借鉴并按各项目许可证合规署名，未复制专有/闭源代码）：

| 参考项目 | 协议 | 参考方向 |
| :--- | :--- | :--- |
| [openai/codex](https://github.com/openai/codex) | Apache-2.0 | 官方 `codex app-server` JSON-RPC 协议规范、会话生命周期与审批消息格式参考 |
| [jx70/dsh-cloudmusic-player](https://github.com/jx70/dsh-cloudmusic-player) | MIT | 网易云音乐 3.x `orpheus://` `--webcmd` 进度跳转与播放控制协议、静默窗口防闪屏策略及 `cloudmusic.elog` 逐字节置换解码参考 |
| [ZiweiZhou99/MyLyrics](https://github.com/ZiweiZhou99/MyLyrics) | 开源参考 | Windows SMTC 媒体会话监听与歌词同步思路参考 |
| [maker114/netease-lyric-api](https://github.com/maker114/netease-lyric-api) | 开源参考 | 网易云歌词接口解析与逐字/双语对齐思路参考 |
| [slopus/happy](https://github.com/slopus/happy) / [lezi-fun/codex-webui](https://github.com/lezi-fun/codex-webui) / [isgeles/codexremote](https://github.com/isgeles/codexremote) | 开源参考 | 多端 Agent 会话流展示与交互审批体验参考 |
| [AvenalJ/AntigravityMobile](https://github.com/AvenalJ/AntigravityMobile) / [DrOpenSource/AG-Remote](https://github.com/DrOpenSource/AG-Remote) / [Belal33/antigravity-mobile-proxy](https://github.com/Belal33/antigravity-mobile-proxy) / [d3bj-works/agr](https://github.com/d3bj-works/agr) | 开源参考 | Antigravity 远程监控边界、只读保护与安全隔离设计参考 |

---

## 4. 视觉、配色与个人素材合规声明

- LuoDesk 预设配色 **Luo Cyan（天青流光）** 仅采用原创抽象色板（`#66CCFF` 延展冰透玻璃光谱）与程序化 WebGL2 / AGSL 着色器，**不包含也不分发**任何受版权保护的角色立绘、音频或商业素材。
- Web 端与 Android 原生端均支持用户通过本地文件选择器自行导入静态图片或视频壁纸；所有壁纸仅存储在用户本地设备中，不纳入本仓库也不随任何官方发行包分发。
