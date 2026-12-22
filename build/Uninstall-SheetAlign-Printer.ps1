#Requires -RunAsAdministrator
param(
  [string]$SpoolDir = "$env:LOCALAPPDATA\SheetAlign\Spool"
)

$ErrorActionPreference = "SilentlyContinue"
$portPath = Join-Path $SpoolDir "incoming.pdf"

# Stop background watcher processes cleanly
Get-CimInstance Win32_Process -Filter "Name='SheetAlign.exe'" |
  Where-Object { $_.CommandLine -like "*--watch-spool*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }

# Remove startup shortcut
$startupLnk = Join-Path ([Environment]::GetFolderPath("Startup")) "SheetAlign Spool Watcher.lnk"
if (Test-Path $startupLnk) { Remove-Item $startupLnk -Force }

# Remove virtual printer & port
if (Get-Printer -Name "SheetAlign" -ErrorAction SilentlyContinue) {
  Remove-Printer -Name "SheetAlign"
}
if (Get-PrinterPort -Name $portPath -ErrorAction SilentlyContinue) {
  Remove-PrinterPort -Name $portPath
}

Write-Host "VIRTUAL_PRINTER_REMOVED"
