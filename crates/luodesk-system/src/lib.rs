//! Host metrics and real ADB / active Windows network transport probing.
use luodesk_core::StateStore;
use luodesk_protocol::*;
use std::{path::PathBuf, time::Instant};
use sysinfo::{Components, Networks, ProcessesToUpdate, System};
use tokio::process::Command;
fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}
#[derive(Clone, Default)]
struct GpuSample {
    name: Option<String>,
    usage_percent: Option<f32>,
    temp_celsius: Option<f32>,
}

fn find_nvidia_smi() -> Option<PathBuf> {
    let exe = if cfg!(windows) {
        "nvidia-smi.exe"
    } else {
        "nvidia-smi"
    };
    if let Some(found) = find_executable(exe) {
        return Some(found);
    }
    #[cfg(windows)]
    {
        for candidate in [
            r"C:\Windows\System32\nvidia-smi.exe",
            r"C:\Program Files\NVIDIA Corporation\NVSMI\nvidia-smi.exe",
        ] {
            let p = PathBuf::from(candidate);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

fn query_nvidia_gpu(nvidia_smi: &std::path::Path) -> Option<GpuSample> {
    let mut cmd = std::process::Command::new(nvidia_smi);
    cmd.args([
        "--query-gpu=name,utilization.gpu,temperature.gpu",
        "--format=csv,noheader,nounits",
    ]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let line = text.lines().find(|l| !l.trim().is_empty())?;
    let parts: Vec<&str> = line.split(',').map(str::trim).collect();
    if parts.len() < 3 {
        return None;
    }
    Some(GpuSample {
        name: (!parts[0].is_empty()).then(|| parts[0].to_owned()),
        usage_percent: parts[1].parse::<f32>().ok(),
        temp_celsius: parts[2].parse::<f32>().ok(),
    })
}

#[cfg(windows)]
fn query_windows_pdh_cpu_temp() -> Option<f32> {
    use std::os::windows::process::CommandExt;
    let mut cmd = std::process::Command::new("typeperf.exe");
    cmd.args([
        "-sc",
        "1",
        r"\Thermal Zone Information(*)\High Precision Temperature",
    ]);
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut lines = text.lines().map(str::trim).filter(|l| l.starts_with('"'));
    let _header = lines.next()?;
    let data = lines.next()?;
    let mut temps = Vec::new();
    for field in data.split(',').skip(1) {
        let cleaned = field.trim().trim_matches('"');
        if let Ok(raw) = cleaned.parse::<f32>() {
            let celsius = if (2000.0..=4500.0).contains(&raw) {
                raw / 10.0 - 273.15
            } else if (200.0..=450.0).contains(&raw) {
                raw - 273.15
            } else {
                continue;
            };
            if (10.0..=115.0).contains(&celsius) {
                temps.push(celsius);
            }
        }
    }
    temps.into_iter().next()
}

pub struct MetricsCollector {
    system: System,
    networks: Networks,
    components: Components,
    nvidia_smi: Option<PathBuf>,
    last_gpu_poll: Option<Instant>,
    cached_gpu: GpuSample,
    last_cpu_temp_poll: Option<Instant>,
    cached_cpu_temp: Option<f32>,
    last: Instant,
}
impl Default for MetricsCollector {
    fn default() -> Self {
        Self {
            system: System::new_all(),
            networks: Networks::new_with_refreshed_list(),
            components: Components::new_with_refreshed_list(),
            nvidia_smi: find_nvidia_smi(),
            last_gpu_poll: None,
            cached_gpu: GpuSample::default(),
            last_cpu_temp_poll: None,
            cached_cpu_temp: None,
            last: Instant::now(),
        }
    }
}
impl MetricsCollector {
    fn sample_cpu_temp(&mut self) -> Option<f32> {
        self.components.refresh(true);
        let mut fallback: Option<f32> = None;
        for c in &self.components {
            let Some(temp) = c.temperature() else {
                continue;
            };
            if !(10.0..=115.0).contains(&temp) {
                continue;
            }
            let label = c.label().to_lowercase();
            if label.contains("cpu") || label.contains("package") || label.contains("core") {
                return Some(temp);
            }
            if fallback.is_none() {
                fallback = Some(temp);
            }
        }
        if fallback.is_some() {
            return fallback;
        }
        #[cfg(windows)]
        {
            let due = self
                .last_cpu_temp_poll
                .is_none_or(|t| t.elapsed() >= std::time::Duration::from_secs(6));
            if due {
                self.last_cpu_temp_poll = Some(Instant::now());
                if let Some(t) = query_windows_pdh_cpu_temp() {
                    self.cached_cpu_temp = Some(t);
                }
            }
            self.cached_cpu_temp
        }
        #[cfg(not(windows))]
        {
            None
        }
    }

    fn refresh_gpu(&mut self) {
        let due = self
            .last_gpu_poll
            .is_none_or(|t| t.elapsed() >= std::time::Duration::from_secs(4));
        if !due {
            return;
        }
        self.last_gpu_poll = Some(Instant::now());
        if let Some(smi) = self.nvidia_smi.clone()
            && let Some(sample) = query_nvidia_gpu(&smi)
        {
            self.cached_gpu = sample;
        }
    }

    pub fn sample(&mut self) -> SystemMetrics {
        self.system.refresh_cpu_all();
        self.system.refresh_memory();
        self.system.refresh_processes(ProcessesToUpdate::All, true);
        self.networks.refresh(true);
        let cpu_temp_celsius = self.sample_cpu_temp();
        self.refresh_gpu();
        let elapsed = self.last.elapsed().as_secs_f64().max(0.001);
        self.last = Instant::now();
        let (rx, tx) = self.networks.iter().fold((0u64, 0u64), |(r, t), (_, n)| {
            (r + n.received(), t + n.transmitted())
        });
        SystemMetrics {
            hostname: System::host_name().unwrap_or_default(),
            os_version: System::long_os_version().unwrap_or_default(),
            uptime_seconds: System::uptime(),
            cpu_usage_percent: self.system.global_cpu_usage(),
            cpu_name: self
                .system
                .cpus()
                .first()
                .map(|c| c.brand().to_owned())
                .unwrap_or_default(),
            cpu_temp_celsius,
            memory_used_mb: self.system.used_memory() as f64 / 1048576.0,
            memory_total_mb: self.system.total_memory() as f64 / 1048576.0,
            gpu_name: self.cached_gpu.name.clone(),
            gpu_usage_percent: self.cached_gpu.usage_percent,
            gpu_temp_celsius: self.cached_gpu.temp_celsius,
            net_rx_bytes_per_sec: rx as f64 / elapsed,
            net_tx_bytes_per_sec: tx as f64 / elapsed,
            server_rss_mb: sysinfo::get_current_pid()
                .ok()
                .and_then(|p| self.system.process(p))
                .map(|p| p.memory() as f64 / 1048576.0)
                .unwrap_or_default(),
            sampled_at_ms: now(),
        }
    }
    pub async fn run(mut self, state: StateStore) {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(2));
        loop {
            interval.tick().await;
            state.set_metrics(self.sample());
        }
    }
}
pub fn find_executable(name: &str) -> Option<PathBuf> {
    std::env::var_os("PATH")
        .into_iter()
        .flat_map(|p| std::env::split_paths(&p).collect::<Vec<_>>())
        .map(|p| p.join(name))
        .find(|p| p.is_file())
}
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

async fn output(program: &std::path::Path, args: &[&str]) -> Option<String> {
    let mut command = Command::new(program);
    command.args(args).kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    let result = tokio::time::timeout(std::time::Duration::from_secs(8), command.output())
        .await
        .ok()?
        .ok()?;
    if !result.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&result.stdout).into_owned())
}
pub fn find_adb_executable() -> Option<PathBuf> {
    let exe_name = if cfg!(windows) { "adb.exe" } else { "adb" };
    if let Some(found) = find_executable(exe_name) {
        return Some(found);
    }
    #[cfg(windows)]
    {
        if let Some(local_app) = std::env::var_os("LOCALAPPDATA") {
            let base = PathBuf::from(local_app);
            let sdk = base.join("Android/Sdk/platform-tools/adb.exe");
            if sdk.is_file() {
                return Some(sdk);
            }
            let winget_pkgs = base.join("Microsoft/WinGet/Packages");
            if let Ok(entries) = std::fs::read_dir(winget_pkgs) {
                for entry in entries.flatten() {
                    if entry
                        .file_name()
                        .to_string_lossy()
                        .starts_with("Google.PlatformTools")
                    {
                        let candidate = entry.path().join("platform-tools/adb.exe");
                        if candidate.is_file() {
                            return Some(candidate);
                        }
                    }
                }
            }
        }
        let fallback = PathBuf::from(r"C:\platform-tools\adb.exe");
        if fallback.is_file() {
            return Some(fallback);
        }
    }
    None
}

#[derive(Clone)]
pub struct TransportProbe {
    pub bind_address: String,
    pub port: u16,
    pub adb_path: Option<PathBuf>,
}
impl TransportProbe {
    pub fn new(bind_address: String, port: u16) -> Self {
        Self {
            bind_address,
            port,
            adb_path: find_adb_executable(),
        }
    }
    fn resolve_adb(&self) -> Option<PathBuf> {
        self.adb_path.clone().or_else(find_adb_executable)
    }
    pub async fn probe(&self) -> TransportStatus {
        let mut status = TransportStatus {
            bind_address: self.bind_address.clone(),
            port: self.port,
            ..Default::default()
        };
        let adb_bin = self.resolve_adb();
        if let Some(adb) = &adb_bin {
            status.adb_available = output(adb, &["version"]).await.is_some();
            if let Some(text) = output(adb, &["devices"]).await {
                status.adb_devices = text
                    .lines()
                    .filter_map(|line| {
                        let mut p = line.split_whitespace();
                        let id = p.next()?;
                        if p.next() == Some("device") {
                            Some(id.to_owned())
                        } else {
                            None
                        }
                    })
                    .collect();
            }
            let target = format!("tcp:{}", self.port);
            for id in &status.adb_devices {
                if output(adb, &["-s", id, "reverse", "--list"])
                    .await
                    .is_some_and(|s| {
                        s.lines().any(|l| {
                            let p: Vec<_> = l.split_whitespace().collect();
                            p.len() >= 3 && p[p.len() - 2] == target && p[p.len() - 1] == target
                        })
                    })
                {
                    status.adb_reverse_active = true;
                }
            }
            status.endpoints.push(TransportEndpoint {
                transport: ConnectionTransport::UsbAdb,
                label: "有线 USB (ADB 直连)".into(),
                url: format!("http://127.0.0.1:{}", self.port),
                interface_name: None,
                available: status.adb_reverse_active,
                recommended: false,
                secure_context: true,
                detail: Some(format!("{} 台已授权 ADB 设备", status.adb_devices.len())),
            });
        } else {
            status.endpoints.push(TransportEndpoint {
                transport: ConnectionTransport::UsbAdb,
                label: "有线 USB (ADB 直连)".into(),
                url: format!("http://127.0.0.1:{}", self.port),
                interface_name: None,
                available: false,
                recommended: false,
                secure_context: true,
                detail: Some(
                    "未检测到 adb（安装 Google.PlatformTools 后可一键绑定，或改用 USB 网络共享 / 蓝牙 PAN）"
                        .into(),
                ),
            });
        }
        if self.bind_address != "127.0.0.1" && self.bind_address != "::1" {
            let networks = Networks::new_with_refreshed_list();
            for (name, data) in &networks {
                let transport = classify_interface(name);
                for ip_net in data.ip_networks() {
                    let std::net::IpAddr::V4(v4) = ip_net.addr else {
                        continue;
                    };
                    if v4.is_loopback() || v4.is_link_local() || v4.is_unspecified() {
                        continue;
                    }
                    status.usb_tether_detected |= transport == ConnectionTransport::UsbRndis;
                    status.bluetooth_pan_detected |= transport == ConnectionTransport::BluetoothPan;
                    status.endpoints.push(TransportEndpoint {
                        transport,
                        label: name.clone(),
                        url: format!("http://{v4}:{}", self.port),
                        interface_name: Some(name.clone()),
                        available: true,
                        recommended: false,
                        secure_context: false,
                        detail: None,
                    });
                }
            }
        }
        status.endpoints.sort_by_key(|e| match e.transport {
            ConnectionTransport::UsbAdb => 0,
            ConnectionTransport::UsbRndis => 1,
            ConnectionTransport::BluetoothPan => 2,
            ConnectionTransport::LanWifi => 3,
        });
        if let Some(e) = status.endpoints.iter_mut().find(|e| e.available) {
            e.recommended = true;
        }
        status
    }
    pub async fn bind_usb_adb_reverse(&self) -> ApiResult<TransportStatus> {
        let adb = self.resolve_adb().ok_or_else(|| {
            ApiError::new(ErrorCode::AgentUnavailable, "adb executable not found")
        })?;
        let status = self.probe().await;
        if status.adb_devices.is_empty() {
            return Err(ApiError::new(
                ErrorCode::AgentUnavailable,
                "no authorized ADB device",
            ));
        }
        let port = format!("tcp:{}", self.port);
        for id in status.adb_devices {
            if output(&adb, &["-s", &id, "reverse", &port, &port])
                .await
                .is_none()
            {
                return Err(ApiError::new(
                    ErrorCode::AgentUnavailable,
                    format!("adb reverse failed for {id}"),
                ));
            }
        }
        Ok(self.probe().await)
    }
    /// Silently ensures `adb reverse` is active whenever an authorized USB device is plugged in.
    /// Returns `Some(devices)` when a fresh binding was established.
    pub async fn auto_bind_if_needed(&self) -> Option<Vec<String>> {
        let status = self.probe().await;
        if status.adb_available
            && !status.adb_devices.is_empty()
            && !status.adb_reverse_active
            && let Ok(bound) = self.bind_usb_adb_reverse().await
            && bound.adb_reverse_active
        {
            return Some(bound.adb_devices);
        }
        None
    }
}
pub fn classify_interface(description: &str) -> ConnectionTransport {
    let d = description.to_lowercase();
    if d.contains("rndis") || d.contains("ncm") || d.contains("remote ndis") || d.contains("usb") {
        ConnectionTransport::UsbRndis
    } else if d.contains("bluetooth") || d.contains("personal area") || d.contains("蓝牙") {
        ConnectionTransport::BluetoothPan
    } else {
        ConnectionTransport::LanWifi
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn interface_classes() {
        assert_eq!(
            classify_interface("USB RNDIS"),
            ConnectionTransport::UsbRndis
        );
        assert_eq!(
            classify_interface("Bluetooth PAN"),
            ConnectionTransport::BluetoothPan
        );
        assert_eq!(classify_interface("Wi-Fi"), ConnectionTransport::LanWifi);
    }
    #[test]
    fn real_metrics() {
        let m = MetricsCollector::default().sample();
        assert!(m.memory_total_mb > 0.0);
        assert!(m.server_rss_mb > 0.0);
    }
}
