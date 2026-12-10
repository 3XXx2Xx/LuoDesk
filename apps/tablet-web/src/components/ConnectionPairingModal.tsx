import React, { useEffect, useState } from "react";
import { Bluetooth, Cable, CheckCircle2, KeyRound, RefreshCw, ShieldCheck, Unplug, Wifi } from "lucide-react";
import { GlassButton, GlassModal, GlassPill, GlassSurface } from "../design-system";
import { useApp } from "../state/AppContext";
import { LuoDeskApiError } from "../services/api";
import type { ConnectionTransport } from "../protocol/types";

function transportIcon(t: ConnectionTransport) {
  switch (t) {
    case "usb_adb":
    case "usb_rndis":
      return <Cable size={16} />;
    case "bluetooth_pan":
      return <Bluetooth size={16} />;
    case "lan_wifi":
      return <Wifi size={16} />;
  }
}

export const ConnectionPairingModal: React.FC = () => {
  const {
    pairingModalOpen,
    setPairingModalOpen,
    serverBaseUrl,
    setServerBaseUrl,
    transports,
    refreshTransports,
    bindUsbAdb,
    completePairing,
    disconnectAndUnpair,
    isPaired,
    deviceId,
    connectionStatus,
    demoMode,
    enableDemoMode,
    disableDemoMode,
  } = useApp();

  const [urlInput, setUrlInput] = useState(serverBaseUrl);
  const [codeInput, setCodeInput] = useState("");
  const [deviceName, setDeviceName] = useState("LuoDesk 13.2\" 平板");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (pairingModalOpen) {
      setUrlInput(serverBaseUrl);
      setErrorMsg(null);
      setStatusMsg(null);
      void refreshTransports();
    }
  }, [pairingModalOpen, serverBaseUrl, refreshTransports]);

  const handleSaveEndpoint = () => {
    setServerBaseUrl(urlInput);
    setStatusMsg(urlInput.trim() ? `已切换服务端地址为 ${urlInput.trim()}` : "已切换为同源默认地址");
    setErrorMsg(null);
    void refreshTransports();
  };

  const handlePair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) {
      setErrorMsg("请输入 Windows 桌面端显示的 6 位一次性配对码或配对票据");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      setServerBaseUrl(urlInput);
      await completePairing(codeInput, deviceName);
      setCodeInput("");
      setStatusMsg("配对成功，正在同步实时状态…");
    } catch (err) {
      setErrorMsg(
        err instanceof LuoDeskApiError
          ? `${err.code}: ${err.message}`
          : "配对失败，请确认桌面服务正在运行且配对码未过期",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassModal
      open={pairingModalOpen}
      onClose={() => setPairingModalOpen(false)}
      title="有线 USB / 蓝牙连接与设备配对"
      subtitle="优先推荐使用线缆 USB ADB 直连（http://127.0.0.1:17890），天然安全上下文且零局域网暴露。"
      maxWidth={820}
    >
      <div className="pairing-grid">
        {/* Left: Wired USB / Bluetooth PAN / LAN channel list */}
        <div className="pairing-column">
          <div className="pairing-section-head">
            <h3>可用连接通道（/api/v1/transports）</h3>
            <GlassButton size="sm" variant="ghost" onClick={() => void refreshTransports()}>
              <RefreshCw size={13} />
              <span>刷新检测</span>
            </GlassButton>
          </div>

          <div className="transport-list">
            {(transports?.endpoints ?? [
              {
                transport: "usb_adb" as const,
                label: "有线 USB (ADB Reverse 直连)",
                url: "http://127.0.0.1:17890",
                available: true,
                recommended: true,
                secureContext: true,
                detail: "电脑端执行 adb reverse tcp:17890 tcp:17890 后，平板直接访问 127.0.0.1:17890",
              },
              {
                transport: "bluetooth_pan" as const,
                label: "蓝牙个人局域网 (Bluetooth PAN)",
                url: "http://192.168.44.1:17890",
                available: false,
                recommended: false,
                secureContext: false,
                detail: "开启 Windows 蓝牙网络共享并与平板配对连接后自动识别",
              },
            ]).map((ep) => (
              <GlassSurface key={`${ep.transport}-${ep.url}`} elevation="base" rounded="lg" className="transport-card">
                <div className="transport-card-top">
                  <div className="transport-card-title">
                    {transportIcon(ep.transport)}
                    <strong>{ep.label}</strong>
                  </div>
                  <div className="transport-card-badges">
                    {ep.recommended && <GlassPill tone="accent">推荐</GlassPill>}
                    {ep.secureContext && <GlassPill tone="success">PWA & 常亮</GlassPill>}
                  </div>
                </div>
                <div className="transport-card-url">
                  <code>{ep.url}</code>
                  <GlassButton
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setUrlInput(ep.url);
                      setServerBaseUrl(ep.url);
                      setStatusMsg(`已选择通道地址：${ep.url}`);
                    }}
                  >
                    使用此地址
                  </GlassButton>
                </div>
                {ep.detail && <p className="transport-card-detail">{ep.detail}</p>}
              </GlassSurface>
            ))}
          </div>

          {transports?.adbAvailable && (
            <div className="adb-bind-row">
              <span>
                ADB 状态：{transports.adbReverseActive ? "已建立 Reverse 隧道" : "待建立隧道"}
                {transports.adbDevices.length > 0 ? ` (${transports.adbDevices.join(", ")})` : ""}
              </span>
              <GlassButton size="sm" variant="primary" onClick={() => void bindUsbAdb()}>
                一键刷新 USB 隧道
              </GlassButton>
            </div>
          )}

          <div className="endpoint-input-group">
            <label htmlFor="server-url-input">手动服务端地址（留空表示当前同源）</label>
            <div className="endpoint-input-row">
              <input
                id="server-url-input"
                type="url"
                className="lg-input"
                placeholder="http://127.0.0.1:17890（留空使用同源）"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
              />
              <GlassButton size="sm" variant="default" onClick={handleSaveEndpoint}>
                应用地址
              </GlassButton>
            </div>
          </div>
        </div>

        {/* Right: 6-digit pairing code + DEMO preview switch */}
        <div className="pairing-column">
          <div className="pairing-section-head">
            <h3>设备配对授权</h3>
            {isPaired ? (
              <GlassPill tone="success">
                <CheckCircle2 size={13} />
                <span>已授权</span>
              </GlassPill>
            ) : (
              <GlassPill tone="neutral">未配对</GlassPill>
            )}
          </div>

          <form className="pairing-form" onSubmit={(e) => void handlePair(e)}>
            <label className="pairing-field">
              <span>6 位一次性配对码（或扫码票据）</span>
              <div className="pairing-code-input-wrap">
                <KeyRound size={16} />
                <input
                  type="text"
                  inputMode="numeric"
                  className="lg-input lg-input-code"
                  placeholder="输入 6 位数字配对码"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                />
              </div>
            </label>

            <label className="pairing-field">
              <span>平板设备名称</span>
              <input
                type="text"
                className="lg-input"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
              />
            </label>

            {errorMsg && <div className="pairing-alert is-error">{errorMsg}</div>}
            {statusMsg && <div className="pairing-alert is-ok">{statusMsg}</div>}

            <div className="pairing-form-actions">
              <GlassButton type="submit" variant="primary" size="lg" disabled={busy}>
                <ShieldCheck size={16} />
                <span>{busy ? "正在完成配对…" : "提交配对并连接"}</span>
              </GlassButton>

              {isPaired && (
                <GlassButton
                  type="button"
                  variant="danger"
                  size="md"
                  onClick={disconnectAndUnpair}
                >
                  <Unplug size={15} />
                  <span>清除本机授权 ({deviceId?.slice(0, 8)})</span>
                </GlassButton>
              )}
            </div>
          </form>

          <div className="demo-sandbox-box">
            <div className="demo-sandbox-head">
              <strong>离线预览 DEMO 模式</strong>
              <GlassPill tone={demoMode ? "demo" : "neutral"}>
                {demoMode ? "当前已开启 DEMO" : "已关闭"}
              </GlassPill>
            </div>
            <p>
              仅用于在未启动桌面端时预览 Liquid Glass 视觉、AMLL 歌词舞台与审批浮层队列。连入真实后端后将自动关闭 DEMO。
            </p>
            <div className="demo-sandbox-actions">
              {demoMode ? (
                <GlassButton variant="warning" size="sm" onClick={disableDemoMode}>
                  关闭 DEMO 预览
                </GlassButton>
              ) : (
                <GlassButton
                  variant="default"
                  size="sm"
                  disabled={connectionStatus === "connected"}
                  onClick={() => {
                    enableDemoMode();
                    setPairingModalOpen(false);
                  }}
                >
                  {connectionStatus === "connected" ? "已连入真实后端（DEMO 不可用）" : "开启离线 DEMO 预览"}
                </GlassButton>
              )}
            </div>
          </div>
        </div>
      </div>
    </GlassModal>
  );
};
