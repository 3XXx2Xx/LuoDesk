# Neon 前端架构与 Liquid Glass 开发任务书（NEON_FRONTEND.md）

> 角色：首席创意设计师、UI/UX 负责人 & 前端工程师 | 专属分支：`feature/frontend-neon` | 允许修改路径：`apps/tablet-web/**`, `docs/DESIGN_SYSTEM.md`
>
> 严禁修改 `crates/**`（由 GPT-6.1-Sol-High 负责）。所有接口数据类型与事件流严格遵循 `docs/API_CONTRACT.md`（v1.0.0），开源许可证严格遵循 `AGPL-3.0-only`（含 `@applemusic-like-lyrics/react` 声明）。

## 1. 工程与技术栈要求

在 `apps/tablet-web/` 下创建高质量前端应用：
- **技术栈**：React 19 + TypeScript (strict) + Vite 6 + `motion` (`motion/react`) + `lucide-react` + `@applemusic-like-lyrics/react` & `@applemusic-like-lyrics/core` + `react-markdown` + `remark-gfm` + `rehype-sanitize` + `highlight.js` + `vitest` + `@testing-library/react` + `jsdom`。
- **PWA 与平板常驻**：
  - 完整 `public/manifest.webmanifest`（横屏锁定 `landscape`、`display: "fullscreen"`、SVG/PNG 图标）与轻量化 Service Worker（缓存静态壳，严禁错误缓存 `/api/v1/*` 与 `/ws/v1`）。
  - 集成 Screen Wake Lock API（`navigator.wakeLock`）屏幕常亮开关与全屏切换按钮（提示在有线 USB `http://127.0.0.1:17890` 下原生解锁 Secure Context）。
  - 优先完美适配 **13.2 英寸 16:10 横屏平板（2880×1800 / 1440×900 逻辑像素）**，同时兼容 1280×800 与 1920×1080 横屏。

## 2. 必须实现的原创 Liquid Glass 渲染系统

不能只写普通 `backdrop-filter: blur(12px)`！必须封装可复用设计系统组件库 `src/design-system/`：
- `LiquidGlassCanvas.tsx`：基于 WebGL2 / Canvas2D 降级的动态流体环境光画布（随当前主题色板或专辑封面主色平滑流动，支持 `ultra` / `balanced` / `eco` 三档质量与低功耗暂停）。
- `GlassFilters.tsx`：全局 SVG 光学折射滤镜（`<feTurbulence>` + `<feDisplacementMap>` + 微弱边缘色散高光），供玻璃容器边缘曲面折射复用。
- `GlassSurface.tsx`：核心液态玻璃材质原语，支持层级 `elevation`（`base` / `elevated` / `floating` / `modal`）、动态镜面高光（随触控/指针平滑追踪）、真实边缘折射与接触阴影、流体弹性交互。
- `GlassButton.tsx`、`GlassPill.tsx`、`GlassModal.tsx`、`GlassSwitch.tsx` 等基础原语。
- **6 套预设主题**：`sky-cyan`、`frost-white`、`obsidian`、`aurora`、`luo-cyan`（`#66CCFF` 延展冰透青光谱，无任何版权角色素材）、`album-adaptive`（实时 Canvas 提取专辑封面主色/辅色并平滑过渡）。

## 3. 五大核心功能与严格交互红线

1. **真实后端接入 + 显式可关闭的 DEMO 沙箱模式**：
   - 默认连接真实后端同源 `/`（或用户配置的有线 USB `http://127.0.0.1:17890` / 蓝牙 PAN URL），实现完整 REST + WebSocket `/ws/v1` 客户端（含首帧 `hello` 鉴权、`lastSeq` 断线重连恢复、15s `ping/pong` 时钟偏移校准、配对码/扫码引导页）。
   - 提供独立的「离线预览 DEMO 模式」开关：仅在未配对或用户主动切换时启用，并必须在顶栏醒目显示 `DEMO` 徽标；一旦连入真实后端立即自动关闭 DEMO，绝不混用假数据！
2. **智能仪表盘（Dashboard）**：
   - 不等权信息层级：左侧大焦点区为 **当前播放音乐 + 实时动态歌词预览 + 专辑光晕**，右侧焦点区为 **Codex 与 Antigravity 双核实时状态卡片 + 当前任务摘要 + 待审批计数**；顶部为极简液态玻璃状态条（时钟、当前连接方式徽标 `USB 有线 / 蓝牙 PAN / Wi-Fi`、硬件 CPU/RAM/后端 RSS 指标、视觉质量与主题快速切换）。
3. **Agent 工作台（Workbench）**：
   - 多 Agent 切换（展示真实 `capabilities` 徽章，对不支持或只读/防递归保护会话明确标注并禁用不可用输入，绝不做空壳按钮）。
   - 多会话列表、项目路径标签、新建会话弹窗。
   - 实时流式 Markdown 渲染（必须经 `rehype-sanitize` 防范 `<script>`/`onerror` XSS）、代码语法高亮、可折叠工具调用卡片、Unified Diff 增删着色视图。
   - 双向消息输入框与实时中止任务按钮。
4. **沉浸式音乐舞台（Music / AMLL）**：
   - 直接引入并封装 `@applemusic-like-lyrics/react` 的 `LyricPlayer`，将后端 `MusicState.lyrics.lines`（含逐字 `words` 与双语 `translatedText`）转换为 AMLL `LyricLine[]` 数据结构。
   - 实现 `requestAnimationFrame` 客户端高精度进度插值（基于 `positionMs + (Date.now() + clockOffsetMs - serverTimestampMs) * playbackRate`），切歌/暂停瞬间同步，零高频轮询。
   - 支持全屏沉浸、歌词字号与字体族调节、双语开关、封面自适应配色驱动、切歌/播放/暂停真实后端控制。
5. **氛围模式（Ambient）+ 智能事件联动浮层队列（Overlay Queue）**：
   - 氛围模式：支持用户本地导入静态图片或视频壁纸（不自带任何第三方版权图）、极简大时钟（可隐藏日期）、悬浮音乐微件、Agent 呼吸指示器、防烧屏微像素缓移、夜间/低功耗开关。
   - **审批浮层队列**：收到 `ApprovalRequested` 时无论当前在歌词还是壁纸场景，保留背景并以高对比度液态玻璃浮层弹出审批卡，清晰呈现 Agent、会话、命令/文件路径/Diff 与风险等级（`high`/`critical` 带醒目警示），支持多条排队切换、附带 `idempotencyKey` 提交真实审批，待后端 `ApprovalResolved` 确认后关闭并恢复原场景。
   - **任务完成通知**：收到 `AgentCompleted` 时弹出液态玻璃完成胶囊，展示摘要与改动文件，点击直达会话。

## 4. 交付与验收命令

完成全部实现后，在 `apps/tablet-web` 下真实通过：
```powershell
npm run typecheck
npm run test
npm run build
```
并补充/完善 `docs/DESIGN_SYSTEM.md` 中的最终 Token、视觉降级参数与 AMLL 集成细节。
