<#
.SYNOPSIS
    LuoDesk 便携一键启动脚本（自动启动 Rust 后端服务并尝试建立 USB ADB 直连）
#>
param(
    [string]$Bind = "0.0.0.0",
    [int]$Port = 17890,
    [switch]$UsbOnly,
    [switch]$AutoUsbBind = $true
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if ($UsbOnly) { $Bind = "127.0.0.1" }

$serverExe = Join-Path $root "target\release\luodesk-server.exe"
if (-not (Test-Path $serverExe)) {
    $serverExe = Join-Path $root "target\debug\luodesk-server.exe"
}
if (-not (Test-Path $serverExe)) {
    throw "未找到 luodesk-server.exe，请先在仓库根目录执行 cargo build --release -p luodesk-server"
}

$staticDir = Join-Path $root "apps\tablet-web\dist"
if (-not (Test-Path $staticDir)) {
    Write-Warning "未找到前端构建产物 $staticDir，将仅提供 API/WS 服务。"
}

if ($AutoUsbBind) {
    & (Join-Path $PSScriptRoot "connect-usb.ps1") -Port $Port
}

Write-Host ""
Write-Host "正在启动 LuoDesk Server ($Bind`:$Port)..." -ForegroundColor Cyan
& $serverExe --bind $Bind --port $Port --static-dir $staticDir
