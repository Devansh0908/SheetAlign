$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$DistDir = Join-Path $Root "dist"
$BuildDir = Join-Path $Root "build"
$Wv2Dir = Join-Path $BuildDir "webview2"
$ShareDir = Join-Path $Root "share"
$ZipPath = Join-Path $BuildDir "dist.zip"
$IconPath = Join-Path $BuildDir "logo.ico"
$LogoPngPath = Join-Path $BuildDir "logo.png"
$LauncherSrc = Join-Path $BuildDir "SheetAlignLauncher.cs"
$SetupSrc = Join-Path $BuildDir "SheetAlignSetup.cs"
$InstallPrinterPs = Join-Path $BuildDir "Install-SheetAlign-Printer.ps1"
$UninstallPrinterPs = Join-Path $BuildDir "Uninstall-SheetAlign-Printer.ps1"
$ExePath = Join-Path $ShareDir "SheetAlign.exe"
$SetupExePath = Join-Path $ShareDir "SheetAlign-Setup.exe"
$WebShareDir = Join-Path $ShareDir "SheetAlign-Web"

$Wv2Core = Join-Path $Wv2Dir "Microsoft.Web.WebView2.Core.dll"
$Wv2WinForms = Join-Path $Wv2Dir "Microsoft.Web.WebView2.WinForms.dll"
$Wv2Loader = Join-Path $Wv2Dir "WebView2Loader.dll"

if (-not (Test-Path $DistDir)) {
  throw "dist/ folder not found. Run 'npm run build' first."
}
foreach ($f in @($Wv2Core, $Wv2WinForms, $Wv2Loader, $InstallPrinterPs, $UninstallPrinterPs)) {
  if (-not (Test-Path $f)) {
    throw "Missing build file: $f"
  }
}

# Prepare clean share directory
if (Test-Path $ShareDir) {
  Remove-Item $ShareDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $ShareDir | Out-Null
New-Item -ItemType Directory -Force -Path $WebShareDir | Out-Null

# Pack dist/ into dist.zip (embedded inside SheetAlign.exe)
if (Test-Path $ZipPath) {
  Remove-Item $ZipPath -Force
}
Compress-Archive -Path (Join-Path $DistDir "*") -DestinationPath $ZipPath -CompressionLevel Optimal

# Locate Windows C# compiler (.NET Framework 4.x)
$Csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $Csc)) {
  $Csc = "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe"
}
if (-not (Test-Path $Csc)) {
  throw "Could not find csc.exe (.NET Framework 4.x compiler)."
}

# 1. Compile native WebView2 desktop SheetAlign.exe (x64) with PrintAsync + IPC + Spool Watcher
& $Csc `
  /nologo `
  /optimize+ `
  /platform:x64 `
  /target:winexe `
  "/win32icon:$IconPath" `
  "/out:$ExePath" `
  /r:System.IO.Compression.dll `
  /r:System.IO.Compression.FileSystem.dll `
  /r:System.Windows.Forms.dll `
  /r:System.Drawing.dll `
  /r:System.Web.Extensions.dll `
  "/r:$Wv2Core" `
  "/r:$Wv2WinForms" `
  "/resource:$ZipPath,dist.zip" `
  "/resource:$IconPath,logo.ico" `
  "/resource:$Wv2Core,Microsoft.Web.WebView2.Core.dll" `
  "/resource:$Wv2WinForms,Microsoft.Web.WebView2.WinForms.dll" `
  "/resource:$Wv2Loader,WebView2Loader.dll" `
  "$LauncherSrc"

if ($LASTEXITCODE -ne 0) {
  throw "SheetAlign.exe compile failed with exit code $LASTEXITCODE"
}

# 2. Compile SheetAlign-Setup.exe (Desktop + Start Menu + Open With + optional Virtual Printer)
& $Csc `
  /nologo `
  /optimize+ `
  /platform:x64 `
  /target:winexe `
  "/win32icon:$IconPath" `
  "/out:$SetupExePath" `
  /r:System.Windows.Forms.dll `
  /r:System.Drawing.dll `
  /r:Microsoft.CSharp.dll `
  "/resource:$ExePath,SheetAlign.exe" `
  "/resource:$IconPath,logo.ico" `
  "/resource:$LogoPngPath,logo.png" `
  "/resource:$InstallPrinterPs,Install-SheetAlign-Printer.ps1" `
  "/resource:$UninstallPrinterPs,Uninstall-SheetAlign-Printer.ps1" `
  "$SetupSrc"

if ($LASTEXITCODE -ne 0) {
  throw "SheetAlign-Setup.exe compile failed with exit code $LASTEXITCODE"
}

# Copy portable static web build + logo + virtual printer scripts into share/
Copy-Item (Join-Path $DistDir "*") $WebShareDir -Recurse -Force
Copy-Item $LogoPngPath (Join-Path $ShareDir "logo.png") -Force
Copy-Item $IconPath (Join-Path $ShareDir "logo.ico") -Force
Copy-Item (Join-Path $Root "public\logo.svg") (Join-Path $ShareDir "logo.svg") -Force
Copy-Item $InstallPrinterPs (Join-Path $ShareDir "Install-SheetAlign-Printer.ps1") -Force
Copy-Item $UninstallPrinterPs (Join-Path $ShareDir "Uninstall-SheetAlign-Printer.ps1") -Force

@"
SheetAlign - Print Layout Studio (v3.0)
=======================================

All 3 Print Workflows Included:
  1. Direct Locked Printing inside SheetAlign
     Click "Print" to choose any printer with locked 100% scale,
     0 mm margins, no headers/footers, copies, range, and grayscale.

  2. Right-Click "Open with SheetAlign"
     Installed automatically by SheetAlign-Setup.exe for PDF, PNG, JPG,
     and WebP files (also supports dragging files onto the desktop icon).
     Reuses the already-open SheetAlign window automatically.

  3. Virtual Printer ("Print to SheetAlign" from ANY Windows app)
     Check "Install 'SheetAlign' virtual printer" during setup (or run
     Install-SheetAlign-Printer.ps1 as Administrator anytime).
     Then in ANY app (Chrome, Edge, Word, Tally, Photos), press Ctrl+P
     and select Printer: "SheetAlign" to send the job straight into
     SheetAlign for trimming, packing, and paper saving before printing.
     To remove later: run Uninstall-SheetAlign-Printer.ps1 as Admin
     (or uninstall SheetAlign from Windows Installed Apps).

Files in this folder:
  - SheetAlign-Setup.exe            Recommended Windows installer
  - SheetAlign.exe                  Portable single-file native desktop app
  - Install-SheetAlign-Printer.ps1  Optional virtual printer setup (Admin)
  - Uninstall-SheetAlign-Printer.ps1 Remove virtual printer (Admin)
  - SheetAlign-Web/                 Static web / PWA build (macOS / Linux)
  - logo.ico / logo.png / logo.svg  Icon assets
"@ | Set-Content -Path (Join-Path $ShareDir "README.txt") -Encoding UTF8

# Clean temporary dist.zip from build/
if (Test-Path $ZipPath) {
  Remove-Item $ZipPath -Force
}

$exeMB = [math]::Round((Get-Item $ExePath).Length / 1MB, 2)
$setupMB = [math]::Round((Get-Item $SetupExePath).Length / 1MB, 2)
Write-Host "V3_SHARE_BUILD_OK  SheetAlign.exe=${exeMB}MB  SheetAlign-Setup.exe=${setupMB}MB"
Get-ChildItem $ShareDir | Select-Object Name, Length
