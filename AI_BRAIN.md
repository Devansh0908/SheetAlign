# AI_BRAIN.md — SheetAlign (Printer Aligner)

## 1. Project Identity
- Name: **SheetAlign** — Print Layout Studio (`printer-aligner`)
- Goal: Universal exact-millimeter print layout app for any laser, inkjet, or thermal printer. Lets users drag, resize, rotate, auto-trim, crop, and multi-sheet pack PDFs/images/text onto A4/A5/Letter/Legal/4×6"/Custom sheets with zero wasted paper.

## 2. Current Tech Stack
- React 19 + TypeScript + Vite 6 (`base: './'`) + Tailwind CSS v4
- `pdfjs-dist` v5 (offline bundled worker via `?url` import)
- `pdf-lib` (multi-page exact-mm PDF export with opacity, manual crop & vector crop marks/cut lines)
- `lucide-react` + custom monochrome geometric SVGs (`src/components/Icons.tsx`)
- Packaging: `build/SheetAlignLauncher.cs` compiled with Windows `.NET Framework 4.x csc.exe` into standalone single-file `share/SheetAlign.exe` (0.78 MB) with embedded `dist.zip` and multi-size `build/logo.ico`

## 3. Project Structure Summary
- `public/logo.svg`, `public/logo.png`, `build/logo.ico`, `build/logo.png` — custom monochrome geometric logo assets
- `build/SheetAlignLauncher.cs` — native Windows launcher serving embedded `dist.zip` on `127.0.0.1:<port>` inside standalone Edge/Chrome `--app` window (supports `--check` smoke flag)
- `build/build-share.ps1` — rebuilds `share/` folder (`SheetAlign.exe`, `SheetAlign-Web/`, logos, `README.txt`) via `npm run build:share`
- `share/` — ready-to-share distribution folder
- `src/types.ts` — multi-sheet, theme, crop, opacity, lock, project JSON types
- `src/index.css` — Light/Dark monochrome CSS design tokens (no tints/gradients/funky colors) + crisp micro-animations + `@media print` multi-page rules
- `src/lib/units.ts`, `src/lib/media.ts`, `src/lib/layout.ts`, `src/lib/exportPdf.ts`
- `src/components/Icons.tsx`, `TopBar.tsx`, `LeftSidebar.tsx`, `RightInspector.tsx`, `CanvasStage.tsx`, `SheetTabsBar.tsx`, `HelpModal.tsx`, `PrintSheet.tsx`

## 4. Architecture Decisions
- Neutral monochrome CAD-inspired Light & Dark themes (`data-theme="dark" | "light"`); physical printable sheet always stays pure white `#ffffff`.
- Zero sparkle/star/emoji icons; custom geometric SVGs for logo, Auto-Pack, 2/4/6-Up grids, and Crop Marks.
- Universal printer guidance — zero hardcoded printer model references.
- `vite.config.ts` ignores `**/share/**` and `**/build/**` in dev watcher to prevent `EBUSY` during `.exe` compilation.

## 5. Existing Features (v2 Completed)
- Multi-sheet tabs (`+ New Sheet`, duplicate, delete, multi-page PDF export & print)
- Paper presets: `A4`, `A5`, `Letter`, `Legal`, `4×6"`, `Custom` + Portrait/Landscape + Margin/Gap/Grid Step (`5/10/20 mm`)
- Millimeter rulers along top/left edges (toggleable)
- Drag, 8-handle resize (aspect lock + Shift), rotate handle/90°/`R`, Lock/Unlock position, Opacity slider, Manual Crop (`T/R/B/L mm`), Fit Sheet, Fill Width
- White-border auto-trim with toggle & sensitivity slider
- Used-area blockers (draw tool + Top/Bottom/Left/Right Half presets + overlap warning)
- Quick layouts: `2-Up`, `4-Up`, `6-Up`, `Auto-Pack` (exact gap, avoids used zones)
- Finishing marks: dashed cut lines + corner registration crop marks
- Clipboard paste (`Ctrl+V`), Save/Load layout templates (`.json`), Undo/Redo, `Ctrl+Scroll` zoom, `Ctrl+0` fit
- Help & Universal Print Settings modal (`?`)
- Subtle entrance, hover, loading bar, toast, and modal micro-animations

## 6. Known Issues
- Live visual inspection of the rendered UI was blocked when Chrome remote debugging wasn't enabled; Edge headless screenshot attempt is checked separately.

## 7. Recent Changes
- v3.0 print integration suite (#1, #2, #3):
  - **#1 Native locked printing**: Added JS↔C# WebMessage bridge (`src/lib/nativeBridge.ts` + `build/SheetAlignLauncher.cs`) and monochrome `src/components/PrintModal.tsx`. Uses `CoreWebView2.PrintAsync(settings)` with locked `ScaleFactor=1.0`, `0 mm` margins, headers/footers off, exact paper `PageWidth/Height`, orientation, copies, page range, grayscale, and live Windows printer enumeration (auto-excludes the `SheetAlign` virtual printer to prevent loops).
  - **#2 Right-click "Open with SheetAlign" + Single-instance IPC**: `SheetAlignLauncher.cs` accepts CLI file paths and forwards them over a named pipe (`SheetAlign_IPC_<user>`) into the already-open window; `SheetAlignSetup.cs` registers `HKCU\Software\Classes` Open With entries for `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp` (zero admin) and cleans them on uninstall.
  - **#3 Virtual Printer ("Print to SheetAlign")**: Added `build/Install-SheetAlign-Printer.ps1` and `Uninstall-SheetAlign-Printer.ps1` using Windows' built-in signed `Microsoft Print To PDF` driver routed to `%LOCALAPPDATA%\SheetAlign\Spool\incoming.pdf`, plus `--watch-spool` daemon and in-app spool polling that claims completed jobs and opens them straight in SheetAlign. Optional checkbox in `SheetAlign-Setup.exe` prompts standard Windows UAC once.
  - Rebuilt `share/SheetAlign.exe` (1.80 MB) and `share/SheetAlign-Setup.exe` (1.90 MB) and copied both PowerShell printer scripts to `share/`.

## 8. Last Session Summary
Implemented all three requested print workflows in SheetAlign v3.0: (1) direct locked native printing via `CoreWebView2.PrintAsync` + monochrome `PrintModal`, (2) right-click "Open with SheetAlign" with single-instance named-pipe IPC, and (3) "SheetAlign" virtual printer (`Microsoft Print To PDF` local file port + spool watcher daemon). Verified via `tsc -b && vite build`, `EXE_CHECK=0`, `SETUP_CHECK=0`, PowerShell parse checks (`PS_ERRS=0,0`), and live native launch test.
