# LuoDesk Liquid Glass 设计系统规范（DESIGN_SYSTEM.md）

> 视觉负责人：Neon（前端架构与创意设计） | 审定：Antigravity 主 Agent
> 目标设备：13.2 英寸 Android 横屏平板（2880×1800 / 1440×900 逻辑像素，16:10 横屏，高刷触控）；兼容 1280×800 与 1920×1080 横屏。
> 前端工程路径：`apps/tablet-web/` | 开源许可证：`AGPL-3.0-only`

---

## 1. 核心美学原则

- **原创 Liquid Glass 液态玻璃**：追求光学通透、曲面折射、边缘微弱色散、环境光反射、多层次空间深度与弹性流体反馈。
- **反后台管理系统原则**：严禁 B 端表格后台、廉价紫色渐变、刺眼霓虹边框、平均分配视觉权重的四宫格堆砌。
- **不等权信息层级**：
  - 仪表盘采用 `1.28fr : 1fr` 黄金比例：左侧大焦点区呈现 **正在播放音乐 + 实时同步歌词 + 专辑光晕**，右侧聚焦 **Codex & Antigravity 双核实时状态卡与待审批计数**。
  - 顶部状态栏仅以轻盈胶囊承载时钟、当前连接通道（`USB 有线直连` / `USB 网络共享` / `蓝牙 PAN` / `Wi-Fi 局域网`）与克制的硬件指标（CPU / RAM / 后端 RSS）。
- **审批绝对清晰原则**：审批弹窗（`ApprovalRequested`）采用高对比度液态玻璃浮层（`.lg-high-contrast`），清晰展示 Agent、会话、命令代码块、文件路径、Unified Diff 与风险等级，**绝不通过重度模糊或花哨动效弱化安全信息**；高危操作（`high` / `critical`）强制勾选安全确认项后方可批准。
- **数据诚实边界**：默认对接真实桌面端 `/api/v1/*` 与 `/ws/v1`；未连入时明确引导有线 USB / 蓝牙配对，离线预览需显式开启并常驻 `DEMO 预览` 徽标，连入真实后端瞬间自动关闭 DEMO。

---

## 2. 液态玻璃四层光学渲染架构

全部封装于 `apps/tablet-web/src/design-system/`：

1. **Layer 1 · Ambient Fluid Light (`LiquidGlassCanvas.tsx`)**
   - 基于 WebGL2 GLSL 片段着色器实现 3 组有机环境光池、双层 Smooth Noise 扭曲与柔和焦散波纹（caustic ripple），切换主题或切歌提取专辑主色时逐帧平滑插值过渡。
   - WebGL2 不可用时无缝回退 Canvas2D 流体光晕；`eco` 省电档切换为零帧率静态平滑渐变。
2. **Layer 2 · Optical Refraction (`GlassFilters.tsx`)**
   - 全局挂载 SVG `<defs>` 光学折射滤镜 `#lg-refract-edge`（`<feTurbulence baseFrequency="0.012 0.018" numOctaves="2" />` + `<feGaussianBlur stdDeviation="2.2" />` + `<feDisplacementMap scale="8" />` + `<feSpecularLighting>`）与 `#lg-refract-capsule`（`scale="11"`）。
   - 仅作用于 `ultra` 档位下 `.lg-refraction-rim` 边缘厚玻璃层（不作用于正文或审批安全信息，确保文字锐利清晰）。
3. **Layer 3 · Specular & Chromatic Rim (`GlassSurface.tsx`)**
   - 通过 `::before` 掩码环叠加 `138deg` 顶部高光与微弱边缘色散（`--lg-chromatic-a` → `--lg-chromatic-b`）。
   - `interactive` 玻璃卡片通过 `PointerEvent` 实时更新 `--lg-px` / `--lg-py`，渲染径向镜面扫光（`radial-gradient(360px circle ...)`）并配合接触阴影。
4. **Layer 4 · Adaptive Frosted Surface (`GlassSurface.tsx` + `tokens.ts`)**
   - 按 `elevation`（`base` / `elevated` / `floating` / `modal`）逐级递增模糊半径、不透明度与接触阴影深度。

---

## 3. 核心设计 Token 表（CSS Custom Properties）

| Token | 作用域 | 默认值 (`sky-cyan` / `ultra`) | 说明 |
| :--- | :--- | :--- | :--- |
| `--lg-bg-deep` / `--lg-bg-mid` | Ambient Canvas | `#071523` / `#0d263d` | 环境流体背景深浅基底 |
| `--lg-orb-primary` / `secondary` / `tertiary` | Ambient Canvas | `#38bdf8` / `#7dd3fc` / `#22d3ee` | 3 组流体光学光池主色 |
| `--lg-accent` / `--lg-accent-soft` / `--lg-accent-text` | 交互强调 | `#38bdf8` / `rgba(56,189,248,0.22)` / `#bae6fd` | 聚焦态、胶囊高亮与进度条 |
| `--lg-fill-base` | `elevation="base"` | `rgba(18, 42, 66, 0.42)` | 底层玻璃容器填充 |
| `--lg-fill-elevated` | `elevation="elevated"` | `rgba(24, 54, 82, 0.50)` | 主卡片（仪表盘/工作台）填充 |
| `--lg-fill-floating` | `elevation="floating"` | `rgba(14, 34, 54, 0.68)` | 底部悬浮 Dock 与顶部通知胶囊 |
| `--lg-fill-modal` | `elevation="modal"` | `rgba(10, 24, 40, 0.86)` | 配对/设置模态窗（审批层额外叠加 `.lg-high-contrast` 达 `0.96+` 不透明度） |
| `--lg-rim-top` | 顶部高光线 | `rgba(240, 249, 255, 0.56)` | 1px 顶部内高光 |
| `--lg-chromatic-a` / `--lg-chromatic-b` | 边缘色散 | `rgba(125,211,252,0.42)` / `rgba(255,255,255,0.34)` | 微弱光学色散边缘高光 |
| `--lg-blur-base` / `elevated` / `floating` / `modal` | 模糊层级 | `18px` / `26px` / `32px` / `36px` | 随质量档位动态覆盖 |
| `--lg-saturate` | 材质饱和度 | `175%` | 玻璃背景色彩透出饱和度 |

---

## 4. 三档性能降级规格（`QUALITY_SPECS`）

| 质量档位 | WebGL2 流光 | 目标帧率 | SVG 曲面折射 | 镜面指针追踪 | 模糊半径 (`base/elev/float/modal`) | 饱和度 | 适用场景 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ultra` | 开启 (`0.55x` 渲染缩放) | 60 fps | 开启 (`#lg-refract-edge`) | 开启 | `18 / 26 / 32 / 36 px` | `175%` | 13.2" 高刷旗舰平板默认档 |
| `balanced` | 开启 (`0.35x` 渲染缩放) | 30 fps | **关闭** | 开启 | `14 / 20 / 24 / 28 px` | `150%` | 均衡续航与流畅度 |
| `eco` | **关闭（静态渐变）** | 0 fps | **关闭** | **关闭** | `0 / 4 / 8 / 12 px` | `115%` | 长时间氛围桌搭、低功耗省电 |

---

## 5. 六大预设主题（Themes）

| 主题 ID | 名称 | 色系模式 | 核心色板与气质 |
| :--- | :--- | :--- | :--- |
| `sky-cyan` | Sky Cyan · 天青玻璃 | Dark | `#071523` / `#38bdf8` / `#bae6fd`，晴空清透感 |
| `luo-cyan` | Luo Cyan · 天依青 | Dark | `#081c2c` / `#66ccff` / `#d8f3ff`，围绕 `#66CCFF` 延展的纯原创抽象冰透青光谱（无版权角色图） |
| `frost-white` | Frost White · 冰霜玻璃 | Light | `#dfeaf4` / `#f4f8fc` / `#0284c7`，高明度浅色微磨砂水晶，深墨蓝高对比文字 |
| `obsidian` | Obsidian · 曜石黑玻璃 | Dark | `#05070b` / `#475569` / `#cbd5e1`，极简冷银高光夜间桌搭 |
| `aurora` | Aurora · 极光玻璃 | Dark | `#041418` / `#2dd4bf` / `#7dd3fc`，柔克青绿-冰蓝大气散射，严禁廉价紫霓虹 |
| `album-adaptive` | Album Adaptive · 封面自适应 | Dynamic | 通过 `albumColor.ts` 离屏 `32×32` Canvas 量化色桶算法（饱和度加权）实时提取专辑封面主色与强调色，动态驱动全局玻璃着色 |

---

## 6. AMLL 歌词舞台集成与 60fps 客户端插值规范

- **直接依赖**：`@applemusic-like-lyrics/react` (`^0.7.2`) 与 `@applemusic-like-lyrics/core` (`^0.7.2`)，并加载 `@applemusic-like-lyrics/core/style.css`，完整遵守 `AGPL-3.0-only`。
- **数据适配（`src/services/lyricAdapter.ts`）**：
  - `toAmllLyricLines(lyrics, { showTranslation, durationMs })` 将后端 `MusicLyrics.lines` 映射为 AMLL `LyricLine[]`：
    - 存在逐字 `words`（网易云 YRC/TTML）时保留每个 `LyricWord` 的 `{ startTime, endTime, word }`；
    - 仅存在行级 LRC 时自动生成整行单 `LyricWord`，并用下一行 `startMs` 或曲目 `durationMs` 计算 `endTime`；
    - `translatedText` 映射至 `translatedLyric`（受工具栏双语开关控制），`isBackground` 映射至 `isBG`。
- **60fps 客户端高精度时间插值（`src/hooks/useInterpolatedPosition.ts`）**：
  - 利用 WebSocket 15s `ping/pong` 心跳计算 RTT 补偿后的平滑时钟偏移 `clockOffsetMs`；
  - 在 `requestAnimationFrame` 循环中计算：
    `clamp(positionMs + (Date.now() + clockOffsetMs - serverTimestampMs) * playbackRate, 0, durationMs)`
  - 传入 `LyricPlayer` 的整数毫秒 `currentTime`；暂停/切歌/Seek 瞬间归零重同步，零高频 HTTP 轮询。
- **性能与容错**：
  - `enableSpring={quality !== "eco"}`、`enableBlur={quality === "ultra"}`、`enableScale={quality !== "eco"}`；
  - 外层包裹 `AmllErrorBoundary`，在无 WebGL 或异常环境下自动切换至可点击 Seek 的同步歌词回退视图。

---

## 7. 四大核心视图与智能事件联动队列

- **自动隐藏悬浮玻璃导航栏（`FloatingNavDock.tsx`）**：底部居中胶囊，支持仪表盘 / 工作台 / 音乐舞台 / 氛围模式切换及待审批计数角标；氛围模式或开启自动隐藏后空闲 3.8 秒平滑收起，轻触底边微光把手呼出。
- **Agent 工作台（`WorkbenchView.tsx`）**：展示真实 `AgentCapabilities` 徽章；对 `protectedSelf: true` 或 `readOnly: true` 会话明确显示防递归保护横幅并锁定输入；流式 Markdown 经 `SafeMarkdown.tsx`（`remark-gfm` + `rehype-sanitize` + `highlight.js`）严格防范 XSS。
- **氛围模式（`AmbientView.tsx`）**：通过 `wallpaperStore.ts`（IndexedDB）本地持久化用户自行导入的静态图片或视频壁纸；支持极简大时钟、防烧屏每 45s ±10px 缓移、夜间蒙版与低功耗一键切换。
- **智能事件浮层队列（`OverlayQueue.tsx`）**：
  - `ApprovalRequested`：任意视图下弹出高对比度审批队列，支持多条排队切换、携带每条操作独立的 `idempotencyKey` 提交幂等审批、收到 `ApprovalResolved` 自动关闭并恢复原视图。
  - `AgentCompleted`：顶部轻盈液态玻璃完成通知胶囊，展示任务摘要与改动文件数，点击一键直达工作台对应会话。
