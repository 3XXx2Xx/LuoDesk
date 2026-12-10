# LuoDesk Liquid Glass 设计系统规范（DESIGN_SYSTEM.md）

> 视觉负责人：Neon（前端架构与创意设计） | 审定：Antigravity 主 Agent
> 目标设备：13.2 英寸 Android 横屏平板（2880×1800 / 1440×900 逻辑像素，16:10 横屏，高刷触控）

## 1. 核心美学原则

- **原创 Liquid Glass 液态玻璃**：追求光学通透、曲面折射、边缘微弱色散、环境光反射、多层次空间深度与弹性流体反馈。
- **反后台管理系统原则**：严禁 B 端表格后台、廉价紫色渐变、刺眼霓虹边框、平均分配视觉权重的四宫格堆砌。
- **信息层级**：音乐/歌词与 Agent 实时状态占绝对主视觉重心；时钟、连接通道（有线 USB / 蓝牙 PAN / Wi-Fi）与硬件监控以克制的轻盈玻璃胶囊退居次级视觉层。
- **审批绝对清晰原则**：审批弹窗（`ApprovalRequested`）采用高对比度液态玻璃浮层，清晰展示命令、文件路径、Diff 与风险等级，**绝不通过模糊或花哨动效弱化安全信息**。

## 2. 液态玻璃四层光学渲染架构（拒绝“仅 backdrop-filter 敷衍”）

1. **Ambient Canvas 层**：动态环境流体光斑 / 专辑封面提取色谱 / 用户自定义动态壁纸（WebGL Shader 或平滑硬件加速多层 Mesh，支持低功耗模式自动降级为静态平滑渐变）。
2. **Optical Refraction 层**：SVG `<feTurbulence>` + `<feDisplacementMap>` 边缘曲面折射滤镜 + 轻微 RGB 通道边缘色散（chromatic dispersion hairline），呈现真实玻璃厚边光学感。
3. **Specular & Rim Highlight 层**：随触控/指针或环境角度微动的镜面高光扫光（conic/radial specular sheen）+ 顶部内高光与底部自然接触阴影。
4. **Adaptive Frosted Surface 层**：分层 `backdrop-filter: blur(...) saturate(...)` 与动态材质着色（随当前主题或专辑主色自适应），支持 3 档视觉质量：
   - `ultra`（默认高端平板：SVG 折射 + WebGL 环境流光 + 弹簧动效）
   - `balanced`（关闭重度 displacement 滤镜，保留多层高光与弹簧）
   - `eco`（低性能/省电降级：零重度模糊与 WebGL，纯低开销半透明与轻量过渡）

## 3. 六大预设主题（Themes）

| 主题 ID | 名称 | 核心色板与气质 |
| :--- | :--- | :--- |
| `sky-cyan` | Sky Cyan · 天青玻璃 | 清透天青与冰雾白，晴空通透感 |
| `frost-white` | Frost White · 冰霜玻璃 | 浅色高明度微磨砂水晶，极简日光桌面 |
| `obsidian` | Obsidian · 曜石黑玻璃 | 深邃墨曜与微冷银高光，沉浸夜间桌搭 |
| `aurora` | Aurora · 极光玻璃 | 柔克青绿-冰蓝大气散射，严禁廉价紫霓虹 |
| `luo-cyan` | Luo Cyan · 天依青 | `#66CCFF` 延展冰透青蓝 + 珍珠白高光（纯原创抽象色谱，无版权角色素材） |
| `album-adaptive` | Album Adaptive · 封面自适应 | 从当前播放专辑封面实时提取主色与辅色，平滑插值驱动全局玻璃着色 |

## 4. 导航与四大核心视图

- **自动隐藏悬浮玻璃导航栏**（底部居中胶囊，空闲可自动收起，轻触边缘呼出）：
  1. **仪表盘（Dashboard）**：大权重音乐+实时歌词卡、Codex/Antigravity 实时状态双核卡、审批待办徽章、时钟与有线/蓝牙连接状态、克制硬件微标。
  2. **Agent 工作台（Workbench）**：左栏多 Agent/项目/会话切换 + 右栏实时流式 Markdown（`rehype-sanitize` 防 XSS）、代码高亮、可折叠工具调用卡、Unified Diff 查看器、审批横幅、底部双向消息输入与中止按钮。
  3. **沉浸式音乐（Music / AMLL）**：集成 `@applemusic-like-lyrics/react`（AGPL-3.0-only 合规）逐字/双语歌词舞台、专辑封面光晕、客户端 `rAF` 60fps 进度插值、歌词字体与字号调节、播放控制。
  4. **氛围模式（Ambient）**：全屏桌搭时钟（可隐藏日期）、用户本地导入静态/动态壁纸（IndexedDB/ObjectURL 本地存储）、悬浮音乐微件、Agent 呼吸态指示器、防烧屏微像素偏移、夜间/低功耗开关。

## 5. 智能事件浮层队列（Overlay Queue）

- `ApprovalRequested`：在任意场景（哪怕正在沉浸歌词或氛围壁纸）下保留背景，以液态玻璃浮层弹出审批队列，支持多条排队切换、倒计时/风险徽章、明确展示命令与路径、二次确认高危操作、等待服务端 `ApprovalResolved` 确认后丝滑关闭并还原原场景。
- `AgentCompleted`：顶部轻盈液态玻璃通知胶囊，展示任务摘要与改动文件数，点击一键直达对应 Agent 会话。
