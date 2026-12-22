<p align="center">
  <img src="public/logo.svg" alt="SheetAlign logo" width="76" height="76" />
</p>

<h1 align="center">SheetAlign</h1>

<p align="center">
  <strong>Exact-millimeter print layout studio for Windows and web.</strong><br />
  Drag, auto-trim, crop, block reused paper areas, and pack multi-page PDFs &amp; images to stop wasting paper on any printer.
</p>

<p align="center">
  <img src="docs/screenshot-v4.png" alt="SheetAlign v4 dark monochrome workspace" width="900" />
</p>

---

## Why SheetAlign?

Printing a small shipping label or image from a browser typically forces it into the **dead center** of an A4 page, leaving huge unused margins and wasting the entire sheet. SheetAlign lets you position content at **exact millimeter coordinates** on single or multiple sheets, trim blank padding automatically, and reuse half-used paper cleanly.

Works universally with **any laser, inkjet, or thermal printer**.

---

## Key Features

- **Exact-millimeter canvas** — Drag, 8-handle resize (with aspect-ratio lock + `Shift` toggle), rotate, lock position, adjust opacity, duplicate, reorder layers, and snap with magnetic alignment guides and toggleable `mm` rulers.
- **Built-in PDF editor** — Compact vertical tool rail with Whiteout/Cover Box (`W`), Pen (`P`), Highlighter (`H`), Line (`L`), Arrow (`A`), Ellipse (`O`), Stamps (`PAID`, `FRAGILE`, `COD`, etc.), reusable saved signatures/logos, and offline **QR Code / Code128 / EAN-13 Barcode** generator (`Q`).
- **Power UX & Print Preview** — True-to-scale Print Preview (`Space`), Right-Click context menu, Command Palette (`Ctrl+K`), Floating Mini Toolbar, collapsible sidebars, Auto-Save recovery, and Orientation-Safe `6-Up` (`3×2` vs `2×3`).
- **Studio Settings & Courier Presets** — Units (`mm` / `cm` / `in`), Printer Calibration Offset (`X / Y mm`), 1:1 DPI scale calibration, Ink/Toner Saver, Watermark & Sheet Footers, Duplex Odd/Even helper, high-DPI **PNG/JPG export (`150/300/600 DPI`)**, Job History drawer, and built-in Shiprocket/Amazon/Flipkart/Meesho presets.
- **Vector-native PDF export** — Original PDF pages are embedded directly as vectors via `pdf-lib` (`embedPage`) with exact auto-trim & manual crop bounding boxes for infinite barcode/text sharpness and tiny file sizes.
- **Crisp B&W label mode** — 1-click threshold filter converts slightly gray/anti-aliased labels into pure `#000000` / `#FFFFFF` for razor-sharp laser & thermal barcode scanning.
- **Multi-select & group alignment** — `Shift+Click` or marquee-drag on empty sheet space to move, align (Left / Center / Right / Top / Middle / Bottom), distribute evenly (Horizontal / Vertical), rotate, lock, duplicate, or delete groups together.
- **Saved sheet presets & renameable layers** — Reusable presets (*A4 Clean*, *A4 Reused Top Half*, *4×6" Label*, plus your own saved setups), double-click to rename sheets/layers, drag-to-reorder layers, and debounced Undo/Redo (`Ctrl+Z` / `Ctrl+Y`).
- **Auto-trim padding control** — Customize the safety white buffer (`0–8 mm`) around auto-trimmed borders alongside sensitivity.
- **Used-area blocker (reuse half-used sheets)** — Draw hatched blocker zones directly on the sheet (or use 1-click `Top Half`, `Bottom Half`, `Left Half`, `Right Half` presets). Blocked zones never print, trigger overlap warnings, and are automatically avoided by **Auto-Pack**.
- **Multi-page PDF workflow** — Importing a multi-page PDF prompts a placement modal:
  - **Auto-Align Across Sheets** (packs trimmed pages by size & exact page order, creating overflow sheets only when full)
  - **Separate Sheets** (1 PDF page per sheet tab)
  - **Stack as Layers** (all pages on the active sheet as draggable layers)
  - Includes a page-range filter (`1-3, 5`) and optional small page-number tags (`p.1`, `p.2`…).
- **Quick layouts & finishing marks** — `2-Up`, `4-Up`, `6-Up` grids, `Auto-Pack`, `Fit Sheet`, `Fill Width`, optional **dashed cut lines**, and **corner registration crop marks** exported as crisp vectors.
- **Paper presets & multi-sheet support** — `A4`, `A5`, `Letter`, `Legal`, `4×6" Label`, and `Custom` (Portrait / Landscape), configurable safe margin, item gap, and grid step (`5 / 10 / 20 mm`).
- **Text notes, paste & templates** — Inline double-click text notes (vector PDF export), clipboard image paste (`Ctrl+V`), Undo/Redo, and Save/Load layout templates (`.json`).
- **Monochrome Dark & Light themes** — Neutral CAD-grade interface with zero gradients or visual clutter; physical sheets always preview in pure white.

---

## Windows Desktop Print Workflows (`v3.0`)

1. **Direct Locked Printing** — Built-in Print modal powered by `CoreWebView2.PrintAsync` enumerates installed Windows printers and locks **`100%` scale**, **`0 mm` margins**, **headers/footers off**, and exact physical paper dimensions (with copies, page range, grayscale, and system dialog fallback).
2. **Right-Click "Open with SheetAlign"** — Registered automatically by `SheetAlign-Setup.exe` for `.pdf`, `.png`, `.jpg`, `.jpeg`, and `.webp` files (plus drag-and-drop onto the shortcut). Uses a single-instance named pipe so files open in the already-running window.
3. **"SheetAlign" Virtual Printer** — Optional setup using Windows' built-in signed `Microsoft Print To PDF` driver routed to `%LOCALAPPDATA%\SheetAlign\Spool\incoming.pdf` with a lightweight background spool watcher (`--watch-spool`). Select Printer: **`SheetAlign`** in any Windows app to send jobs straight into SheetAlign before printing to paper.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, `lucide-react`
- **PDF & Imaging:** `pdfjs-dist` v5 (offline bundled worker), `pdf-lib` (exact-mm multi-page vector PDF export)
- **Windows Desktop Host:** Native C# WinForms + embedded `Microsoft.Web.WebView2` (`build/SheetAlignLauncher.cs`) and per-user Windows installer (`build/SheetAlignSetup.cs`)

---

## Development

```bash
# Install dependencies
npm install

# Run local dev server
npm run dev

# Type-check & build production web bundle
npm run build

# Preview production build
npm run preview
```

### Building the Windows Desktop Package (`share/`)

Place the three `net462` / `win-x64` SDK files from the official [`Microsoft.Web.WebView2`](https://www.nuget.org/packages/Microsoft.Web.WebView2) NuGet package inside `build/webview2/`:
- `Microsoft.Web.WebView2.Core.dll`
- `Microsoft.Web.WebView2.WinForms.dll`
- `WebView2Loader.dll`

Then run:

```bash
npm run build:share
```

This generates the ready-to-share `share/` folder containing:
- `SheetAlign-Setup.exe` — Windows installer (no admin required for app & Open With; optional UAC prompt for virtual printer)
- `SheetAlign.exe` — Portable single-file native desktop executable
- `Install-SheetAlign-Printer.ps1` / `Uninstall-SheetAlign-Printer.ps1` — Optional virtual printer scripts (Admin)
- `SheetAlign-Web/` — Static web / PWA build (macOS, Linux, or self-hosting)

---

## Universal Print Settings

When printing from the web build or an exported PDF on any printer:

| Setting | Value |
| --- | --- |
| Scale | **Actual size / 100%** |
| Margins | **None (0 mm)** |
| Paper size | Match the sheet preset selected in SheetAlign |
| Headers & footers | **Off** |

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Arrow keys` / `Shift + Arrows` | Nudge selected item `1 mm` / `5 mm` |
| `Ctrl + V` | Paste screenshot or copied image |
| `Ctrl + D` | Duplicate selected item |
| `R` | Rotate selected item `90°` |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo |
| `Ctrl + Scroll` | Zoom canvas in / out |
| `Ctrl + 0` | Fit sheet in viewport |
| `Del` / `Backspace` | Delete selected item or used zone |
| `?` | Open Quick Guide & Shortcuts modal |
| `Esc` | Cancel draw mode / close modal |

---

## Project Structure

```text
├── build/
│   ├── SheetAlignLauncher.cs       # Native WinForms + WebView2 host (PrintAsync, IPC, spool watcher)
│   ├── SheetAlignSetup.cs          # Per-user Windows installer & uninstaller
│   ├── Install-SheetAlign-Printer.ps1
│   ├── Uninstall-SheetAlign-Printer.ps1
│   ├── build-share.ps1             # Compiles EXEs & populates share/
│   ├── logo.ico / logo.png
├── public/
│   ├── logo.svg / logo.png / logo-192.png / logo-512.png
│   └── manifest.json               # PWA manifest
├── src/
│   ├── components/                 # CanvasStage, TopBar, LeftSidebar, RightInspector, PrintModal, PdfImportModal, Controls, Icons, SheetTabsBar, HelpModal, PrintSheet
│   ├── lib/                        # units.ts, media.ts, layout.ts, exportPdf.ts, nativeBridge.ts
│   ├── App.tsx
│   ├── index.css                   # Monochrome Light/Dark tokens & micro-animations
│   └── types.ts
└── vite.config.ts
```

> **Tip for GitHub Releases:** `share/` and `build/webview2/` are git-ignored to keep the repository lightweight. Upload `share/SheetAlign-Setup.exe` and `share/SheetAlign.exe` as assets on a GitHub Release so others can download them directly.
