#Requires -RunAsAdministrator
param(
  [string]$SheetAlignExe = "$env:LOCALAPPDATA\Programs\SheetAlign\SheetAlign.exe",
  [string]$SpoolDir = "$env:LOCALAPPDATA\SheetAlign\Spool"
)

$ErrorActionPreference = "Stop"

# 1. Find built-in signed Microsoft Print to PDF driver
$driver = Get-PrinterDriver | Where-Object { $_.Name -like "Microsoft Print*PDF" } | Select-Object -First 1
if (-not $driver) {
  throw "Built-in 'Microsoft Print to PDF' driver not found. Enable it in Windows Features -> Print and Document Services."
}

# 2. Ensure spool directory exists and is writable by Print Spooler (SYSTEM) and current user
New-Item -ItemType Directory -Force -Path $SpoolDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $SpoolDir "Jobs") | Out-Null
$portPath = Join-Path $SpoolDir "incoming.pdf"

icacls $SpoolDir /grant "SYSTEM:(OI)(CI)F" /grant "Administrators:(OI)(CI)F" /grant "*S-1-5-32-545:(OI)(CI)M" | Out-Null

# 3. Create Local File Port (silently writes PDF without Save-As popup)
$existingPort = Get-PrinterPort -Name $portPath -ErrorAction SilentlyContinue
if (-not $existingPort) {
  Add-PrinterPort -Name $portPath
}

# 4. Create or update the "SheetAlign" virtual printer
$existingPrinter = Get-Printer -Name "SheetAlign" -ErrorAction SilentlyContinue
if ($existingPrinter) {
  Set-Printer -Name "SheetAlign" -DriverName $driver.Name -PortName $portPath
} else {
  Add-Printer -Name "SheetAlign" -DriverName $driver.Name -PortName $portPath -Comment "Captures print jobs and opens them in SheetAlign for alignment and paper saving."
}

# 5. Register background spool watcher so printing from ANY app opens SheetAlign automatically
if (Test-Path $SheetAlignExe) {
  $startupDir = [Environment]::GetFolderPath("Startup")
  $lnkPath = Join-Path $startupDir "SheetAlign Spool Watcher.lnk"
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($lnkPath)
  $shortcut.TargetPath = $SheetAlignExe
  $shortcut.Arguments = "--watch-spool"
  $shortcut.WorkingDirectory = Split-Path -Parent $SheetAlignExe
  $shortcut.Description = "Watches for jobs printed to the SheetAlign virtual printer"
  $shortcut.Save()

  # Launch watcher de-elevated via Explorer so it runs as the normal user (never locks future upgrades!)
  Start-Process -FilePath "explorer.exe" -ArgumentList "`"$lnkPath`""
}

Write-Host "VIRTUAL_PRINTER_INSTALLED: Printer 'SheetAlign' -> $portPath"
