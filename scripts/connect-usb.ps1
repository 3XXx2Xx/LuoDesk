<#
.SYNOPSIS
    LuoDesk 有线 USB 一键连接助手（ADB Reverse + USB 网络共享检测）
.DESCRIPTION
    通过 adb reverse tcp:<Port> tcp:<Port> 将 Android 平板的 http://127.0.0.1:<Port>
    直接映射到本机 Windows LuoDesk 服务，零 Wi-Fi 依赖、亚毫秒延迟，且 127.0.0.1 在 Android
    浏览器中天然属于 Secure Context，可直接安装 PWA 并启用 Screen Wake Lock 屏幕常亮。
#>
param(
    [int]$Port = 17890
)

$ErrorActionPreference = 'Continue'
Write-Host "=== LuoDesk USB 有线直连助手 (端口 $Port) ===" -ForegroundColor Cyan

# 1. 查找 adb.exe
$adb = $null
$adbCmd = Get-Command adb -ErrorAction SilentlyContinue
if ($adbCmd) {
    $adb = $adbCmd.Source
} else {
    $candidates = @(
        "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe",
        "$env:USERPROFILE\AppData\Local\Microsoft\WinGet\Packages\Google.PlatformTools*\platform-tools\adb.exe",
        "C:\platform-tools\adb.exe"
    )
    foreach ($pattern in $candidates) {
        $found = Get-Item $pattern -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { $adb = $found.FullName; break }
    }
}

if ($adb) {
    Write-Host "[OK] 已找到 ADB: $adb" -ForegroundColor Green
    $devicesRaw = & $adb devices
    Write-Host $devicesRaw
    $online = $devicesRaw | Where-Object { $_ -match "\tdevice$" }
    if ($online) {
        & $adb reverse "tcp:$Port" "tcp:$Port"
        if ($LASTEXITCODE -eq 0) {
            Write-Host ""
            Write-Host "[SUCCESS] USB ADB 反向端口转发已建立!" -ForegroundColor Green
            Write-Host "请在 13.2 英寸 Android 平板 Chrome / Edge 浏览器中直接打开：" -ForegroundColor Yellow
            Write-Host "    http://127.0.0.1:$Port" -ForegroundColor White
            Write-Host "提示：127.0.0.1 为安全上下文，可直接“添加到主屏幕(PWA)”并开启屏幕常亮。" -ForegroundColor Gray
        } else {
            Write-Host "[WARN] adb reverse 执行失败，请确认平板已点击“允许 USB 调试”。" -ForegroundColor Yellow
        }
    } else {
        Write-Host "[INFO] 未检测到已授权的 USB 调试平板。请确认：" -ForegroundColor Yellow
        Write-Host "  1) 使用支持数据传输的 USB-C 线连接电脑与平板；"
        Write-Host "  2) 在平板「开发者选项」中开启「USB 调试」并点击允许授权。"
    }
} else {
    Write-Host "[INFO] 本机尚未安装 Android Platform Tools (adb)。" -ForegroundColor Yellow
    Write-Host "  - 方式 A（推荐，支持 127.0.0.1 免证书 PWA）：执行 winget install Google.PlatformTools 后重跑本脚本。"
    Write-Host "  - 方式 B（免 ADB）：在平板开启「USB 网络共享」，下方自动检测 USB 虚拟网卡地址。"
}

# 2. 检测 USB 网络共享 (RNDIS/NCM) 与蓝牙 PAN 网卡
Write-Host ""
Write-Host "=== 当前有线 USB / 蓝牙网络共享接口检测 ===" -ForegroundColor Cyan
$adapters = Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' }
foreach ($ad in $adapters) {
    $desc = "$($ad.Name) $($ad.InterfaceDescription)"
    if ($desc -match 'USB|RNDIS|NCM|Android|Bluetooth|蓝牙|PAN') {
        $ips = Get-NetIPAddress -InterfaceIndex $ad.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object { $_.IPAddress -notlike '169.254.*' }
        foreach ($ip in $ips) {
            $kind = if ($desc -match 'Bluetooth|蓝牙|PAN') { '蓝牙 PAN' } else { '有线 USB 网络共享' }
            Write-Host "  [$kind] $($ad.Name) -> http://$($ip.IPAddress):$Port" -ForegroundColor Green
        }
    }
}
