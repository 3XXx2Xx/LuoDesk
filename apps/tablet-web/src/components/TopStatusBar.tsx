import React, { useEffect, useState } from "react";
import {
  Bluetooth,
  Cable,
  Cpu,
  Info,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Sun,
  Wifi,
  WifiOff,
} from "lucide-react";
import { GlassButton, GlassPill } from "../design-system";
import { useApp } from "../state/AppContext";
import type { ConnectionTransport } from "../protocol/types";

function transportMeta(transport: ConnectionTransport): { label: string; icon: React.ReactNode } {
  switch (transport) {
    case "usb_adb":
      return { label: "USB 有线直连", icon: <Cable size={13} /> };
    case "usb_rndis":
      return { label: "USB 网络共享", icon: <Cable size={13} /> };
    case "bluetooth_pan":
      return { label: "蓝牙 PAN", icon: <Bluetooth size={13} /> };
    case "lan_wifi":
      return { label: "Wi-Fi 局域网", icon: <Wifi size={13} /> };
  }
}

export const TopStatusBar: React.FC = () => {
  const {
    snapshot,
    activeTransport,
    connectionStatus,
    demoMode,
    disableDemoMode,
    setPairingModalOpen,
    setSettingsOpen,
    setAboutOpen,
    wakeLockActive,
    toggleWakeLock,
    isFullscreen,
    toggleFullscreen,
    clockOffsetMs,
  } = useApp();

  const [clockText, setClockText] = useState("");
  const [dateText, setDateText] = useState("");

  useEffect(() => {
    const update = () => {
      const now = new Date(Date.now() + clockOffsetMs);
      setClockText(
        now.toLocaleTimeString("zh-CN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }),
      );
      setDateText(
        now.toLocaleDateString("zh-CN", {
          month: "short",
          day: "numeric",
          weekday: "short",
        }),
      );
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [clockOffsetMs]);

  const tMeta = transportMeta(activeTransport);
  const sys = snapshot.system;
  const memPct = sys.memoryTotalMb > 0 ? Math.round((sys.memoryUsedMb / sys.memoryTotalMb) * 100) : 0;

  return (
    <header className="top-bar">
      <div className="top-bar-left">
        <div className="top-clock-group" aria-label="系统时钟">
          <span className="top-clock-time">{clockText}</span>
          <span className="top-clock-date">{dateText}</span>
        </div>

        <button
          type="button"
          className="top-transport-trigger"
          onClick={() => setPairingModalOpen(true)}
          title="查看有线 USB / 蓝牙通道与设备配对"
        >
          <GlassPill
            tone={
              connectionStatus === "connected"
                ? "success"
                : connectionStatus === "reconnecting"
                  ? "warning"
                  : demoMode
                    ? "accent"
                    : "neutral"
            }
          >
            {connectionStatus === "disconnected" && !demoMode ? <WifiOff size={13} /> : tMeta.icon}
            <span>
              {connectionStatus === "connected"
                ? tMeta.label
                : connectionStatus === "reconnecting"
                  ? "重连中…"
                  : demoMode
                    ? `${tMeta.label} · 预览`
                    : "未连接 · 点击配对"}
            </span>
          </GlassPill>
        </button>

        {demoMode && (
          <GlassPill tone="demo" className="demo-badge" title="当前为显式离线 DEMO 预览模式">
            <span>DEMO 预览</span>
            <button
              type="button"
              className="demo-badge-close"
              onClick={disableDemoMode}
              aria-label="退出 DEMO 预览"
            >
              退出
            </button>
          </GlassPill>
        )}
      </div>

      <div className="top-bar-right">
        {(connectionStatus === "connected" || demoMode) && sys.memoryTotalMb > 0 && (
          <div className="top-metrics-capsule" title={`后端 RSS ${sys.serverRssMb.toFixed(1)} MB`}>
            <Cpu size={13} />
            <span>CPU {Math.round(sys.cpuUsagePercent)}%</span>
            <span className="metric-sep">·</span>
            <span>RAM {memPct}%</span>
            <span className="metric-sep">·</span>
            <span>RSS {sys.serverRssMb.toFixed(0)}MB</span>
          </div>
        )}

        <GlassButton
          size="sm"
          variant={wakeLockActive ? "primary" : "ghost"}
          active={wakeLockActive}
          onClick={() => void toggleWakeLock()}
          title={wakeLockActive ? "不息屏已激活 (Screen Wake Lock)" : "点击开启屏幕常亮 (Wake Lock)"}
          aria-label="屏幕常亮开关"
          className="top-wakelock-btn"
        >
          <Sun size={14} />
          <span>{wakeLockActive ? "常亮中" : "常亮"}</span>
        </GlassButton>

        <GlassButton
          size="icon"
          variant="ghost"
          onClick={() => void toggleFullscreen()}
          title={isFullscreen ? "退出全屏" : "进入全屏"}
          aria-label="全屏开关"
        >
          {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </GlassButton>

        <GlassButton
          size="icon"
          variant="ghost"
          onClick={() => setSettingsOpen(true)}
          title="主题与液态玻璃渲染设置"
          aria-label="主题与性能设置"
        >
          <SlidersHorizontal size={16} />
        </GlassButton>

        <GlassButton
          size="icon"
          variant="ghost"
          onClick={() => setAboutOpen(true)}
          title="关于 LuoDesk 与 AGPL-3.0 开源许可"
          aria-label="关于与开源许可"
        >
          <Info size={16} />
        </GlassButton>
      </div>
    </header>
  );
};
