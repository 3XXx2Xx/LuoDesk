# LuoDesk — AI Agent 智能桌面中枢

> 高颜值 Liquid Glass 液态玻璃 · 低资源占用 Rust 后端 · 13.2 英寸 Android 平板智能副屏 · **有线 USB / 蓝牙 PAN 优先** · **AGPL-3.0-only**

LuoDesk 不是远程桌面镜像软件，而是基于真实数据接口与双向强类型事件流的独立智能控制中心：将 13.2 英寸 Android 横屏平板变成 Windows 11 电脑的桌搭级 AI Agent 交互中枢与沉浸式网易云音乐逐字歌词台。

---

## 核心特性

1. **真实 Codex 双向交互与审批（`luodesk-codex`）**：直连本机官方 `codex app-server` JSON-RPC 协议，支持会话发现、新建/恢复会话、流式 Markdown & Diff 展示、命令/文件权限审批与任务中止（绝不用普通 LLM API 伪造）。
2. **真实 Antigravity 监控与防递归自保护（`luodesk-antigravity`）**：实时读取本机 Antigravity 会话、`transcript.jsonl` 及 `ConversationService` 运行状态；内置 **Self-Loop Guard 防递归守卫**，自动锁定受保护的开发会话为只读并拦截写操作（`403 PROTECTED_SESSION`）。
3. **网易云音乐实时同步 + AMLL 逐字歌词舞台（`luodesk-music` + `@applemusic-like-lyrics/react`）**：
   - 通过 Windows 11 原生 **SMTC** 直接监听官方网易云音乐客户端（`cloudmusic.exe`），零侵入式捕获歌曲、歌手、封面、播放状态与媒体控制；
   - 结合本地 `playingList` 与网易云歌词接口解析真实 **LRC / 逐字 YRC / 双语翻译歌词** 并写入本地 SQLite 缓存；
   - 平板端使用 `requestAnimationFrame` 做 60fps 客户端插值，杜绝高频网络轮询。
4. **原创 Liquid Glass 液态玻璃设计系统（`apps/tablet-web`）**：
   - WebGL2 流体环境光画布 + SVG 光学曲面折射滤镜 + 动态镜面高光 + 接触阴影；
   - **6 套预设主题**：Sky Cyan、Frost White、Obsidian、Aurora、**Luo Cyan（`#66CCFF` 原创抽象光谱，不含版权角色素材）**、**Album Adaptive（实时提取封面主色）**；
   - **3 档性能降级**：`Ultra` / `Balanced` / `Eco`，支持 13.2" 16:10 横屏 PWA、全屏、Screen Wake Lock 屏幕常亮、氛围模式本地壁纸导入与防烧屏微偏移；
   - **智能事件联动浮层队列**：沉浸歌词或壁纸模式下收到 `ApprovalRequested` 立即弹出高对比度审批队列，幂等提交并待 `ApprovalResolved` 后无缝恢复原场景。
5. **有线 USB & 蓝牙优先连接**：
   - **首选：有线 USB（ADB Reverse）**——通过 `adb reverse tcp:17890 tcp:17890`，平板打开 `http://127.0.0.1:17890`（<1ms 延迟、边连边充，且 `127.0.0.1` 在 Android 浏览器中天然属于 Secure Context，免自签名证书即可安装 PWA 与开启屏幕常亮）；
   - **备选 1：有线 USB 网络共享（RNDIS / NCM）**——无需 USB 调试；
   - **备选 2：蓝牙个人局域网（Bluetooth PAN）**——纯蓝牙无线直连，完整承载 WS、流式对话与高清封面；
   - **兼容备用：局域网 Wi-Fi**（桌面端可一键开启「仅 USB 回环模式 `127.0.0.1`」关闭局域网监听）。
6. **Tauri 2 Windows 桌面管理端（`apps/desktop`）**：内置 Rust 服务端启停、系统托盘、Windows 开机自启动、一键 USB ADB 绑定、一次性 6 位配对码 & 二维码、已授权平板撤销、实时硬件与日志诊断。

---

## 快速启动与平板配对

### 方式一：直接运行 Tauri 2 Windows 桌面管理端（推荐）

双击运行便携发行目录 `dist-release/LuoDesk-win64-portable/luodesk-desktop.exe`（与同目录 `tablet-web/` 配套）：
- 自动在后台启动内嵌服务（默认监听 `17890`）并常驻系统托盘；
- 用 USB-C 线连接 Android 平板后，点击桌面端 **「一键 USB ADB 绑定」**（或运行 `scripts/connect-usb.ps1`）；
- 在平板 Chrome / Edge 打开 `http://127.0.0.1:17890`，输入桌面端显示的 **6 位一次性配对码** 即可完成授权并安装为全屏 PWA。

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
│   ├── luodesk-music/          # Windows SMTC + 网易云 playingList/YRC/LRC 歌词引擎
│   ├── luodesk-system/         # sysinfo 硬件监控 + USB/蓝牙/LAN 通道探测
│   └── luodesk-server/         # Axum REST + WebSocket (/ws/v1) + 静态 PWA 托管
├── apps/
│   ├── tablet-web/             # 13.2" 平板 Liquid Glass PWA (React 19 + TS + Motion + AMLL)
│   └── desktop/                # Windows 11 Tauri 2 桌面管理端 (系统托盘 + 内嵌服务)
├── scripts/                    # USB ADB、蓝牙指南与便携启动脚本
├── docs/                       # 架构、冻结协议、设计系统、任务板、验收标准与三方声明
└── LICENSE                     # AGPL-3.0-only
```

---

## 本地构建与全量验证

```powershell
# 1. 前端类型检查、单测与生产构建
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
```

---

## 开源协议与第三方声明

本项目因直接集成 `@applemusic-like-lyrics/react` 与 `@applemusic-like-lyrics/core`（AMLL），整体遵循 **`GNU Affero General Public License v3.0 only (AGPL-3.0-only)`** 协议开源。完整第三方版权与合规说明见 [LICENSE](LICENSE) 与 [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md)。
