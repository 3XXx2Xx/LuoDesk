# LuoDesk 蓝牙直连指南（Windows 11 + Android 平板 · Bluetooth PAN）

LuoDesk 原生支持通过 **蓝牙个人局域网（Bluetooth PAN / 蓝牙网络共享）** 与 13.2 英寸 Android 平板直连，无需 Wi-Fi 路由器，完整承载双向 WebSocket、实时 Agent 流式输出、审批弹窗与网易云音乐逐字歌词及封面传输。

## 为什么采用 Bluetooth PAN 而非纯 BLE GATT？

- BLE GATT 单次特征包 MTU 仅 ~20–512 字节且吞吐极低，无法无卡顿传输高分辨率专辑封面、实时 Diff 与多会话流式 Markdown；且 Android 浏览器不支持经典蓝牙 RFCOMM Socket。
- **Bluetooth PAN** 是 Windows 11 与 Android 原生内置的标准 IP-over-Bluetooth 通道：一旦建立连接，LuoDesk 后端自动探测 `Bluetooth Network Connection` 网卡并生成专属直连地址，平板打开浏览器即可稳定长期常驻。

## 配对与连接步骤（仅需 30 秒）

1. **蓝牙配对**：在 Windows 11「设置 → 蓝牙和其他设备」中与 Android 平板完成蓝牙配对。
2. **开启蓝牙网络共享**：
   - 在 Android 平板进入「设置 → 热点与网络共享 → 开启 **蓝牙网络共享**」。
3. **Windows 接入蓝牙个人局域网**：
   - 在 Windows 11 系统托盘右键蓝牙图标 → 选择 **加入个人区域网（Join a Personal Area Network）**（或控制面板 `设备和打印机`）。
   - 右键已配对的 Android 平板 → **连接方式 → 接入点（Access Point）**。
4. **打开 LuoDesk**：
   - 打开 LuoDesk 桌面管理端（或查询 `GET /api/v1/transports`），即可看到已自动识别的 **「蓝牙网络 (PAN)」** 直连地址与配对二维码。
   - 用平板扫码或在浏览器打开对应地址并输入 6 位一次性配对码即可完成授权！
