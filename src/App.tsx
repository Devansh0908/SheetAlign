import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GroupAlignMode,
  GuideSettings,
  HistorySnapshot,
  LayoutProjectFile,
  Orientation,
  PaperPresetId,
  Selection,
  SheetConfig,
  SheetItem,
  SheetPage,
  SheetPresetTemplate,
  SnapTarget,
  ThemeMode,
  ToastMessage,
  UsedZone,
  UsedZonePreset,
  VirtualPrinterStatus,
} from './types';
import { getActiveNaturalMm, getPresetDimensions, getSelectedItemIds, round1, uid } from './lib/units';
import {
  DEFAULT_BW_THRESHOLD,
  loadImageFile,
  loadPdfFile,
  renderBwThresholdDataUrl,
  retrimMediaAsset,
} from './lib/media';
import {
  alignItemsGroup,
  applyGridPreset,
  autoPackItems,
  createUsedZonePreset,
  distributeItemsGroup,
  fillItemWidth,
  findBestInitialPlacement,
  fitItemToSheet,
  packItemsAcrossSheets,
  snapItemToTarget,
} from './lib/layout';
import { BUILT_IN_PRESETS, loadCustomPresets, saveCustomPresets } from './lib/presets';
import { exportSheetsToPdf, triggerJsonDownload, triggerPdfDownload } from './lib/exportPdf';
import { TopBar } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { RightInspector } from './components/RightInspector';
import { CanvasStage } from './components/CanvasStage';
import { PrintSheet } from './components/PrintSheet';
import { SheetTabsBar } from './components/SheetTabsBar';
import { HelpModal } from './components/HelpModal';
import { PdfImportModal, PdfPlacementMode, PendingPdfImport } from './components/PdfImportModal';
import { PrintModal } from './components/PrintModal';
import { isNativeDesktop, sendNativeMessage, subscribeNativeMessages } from './lib/nativeBridge';

const STORAGE_KEY = 'sheetalign_prefs_v2';
const BASE_PX_PER_MM = 2.65;

const DEFAULT_SHEET: SheetConfig = {
  preset: 'a4',
  orientation: 'portrait',
  widthMm: 210,
  heightMm: 297,
  marginMm: 5,
  gapMm: 4,
  gridStepMm: 10,
};

const DEFAULT_GUIDES: GuideSettings = {
  showGrid: true,
  showRulers: true,
  showMargin: true,
  showCutLines: true,
  showCropMarks: false,
  snapEnabled: true,
  autoTrimOnUpload: true,
};

function createEmptyPage(index: number): SheetPage {
  return {
    id: uid('page'),
    name: `Sheet ${index}`,
    items: [],
    usedZones: [],
  };
}

function loadSavedPrefs(): { theme: ThemeMode; sheet: SheetConfig; guides: GuideSettings } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { theme: 'dark', sheet: DEFAULT_SHEET, guides: DEFAULT_GUIDES };
    const parsed = JSON.parse(raw);
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      sheet: { ...DEFAULT_SHEET, ...(parsed.sheet ?? {}) },
      guides: { ...DEFAULT_GUIDES, ...(parsed.guides ?? {}) },
    };
  } catch {
    return { theme: 'dark', sheet: DEFAULT_SHEET, guides: DEFAULT_GUIDES };
  }
}

export function App() {
  const initial = useMemo(() => loadSavedPrefs(), []);
  const initialPage = useMemo(() => createEmptyPage(1), []);

  const [theme, setTheme] = useState<ThemeMode>(initial.theme);
  const [sheet, setSheet] = useState<SheetConfig>(initial.sheet);
  const [guides, setGuides] = useState<GuideSettings>(initial.guides);
  const [pages, setPages] = useState<SheetPage[]>([initialPage]);
  const [activePageId, setActivePageId] = useState<string>(initialPage.id);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [isDrawingZone, setIsDrawingZone] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printers, setPrinters] = useState<string[]>([]);
  const [defaultPrinter, setDefaultPrinter] = useState('');
  const [hasVirtualPrinter, setHasVirtualPrinter] = useState(false);
  const [virtualPrinterStatus, setVirtualPrinterStatus] = useState<VirtualPrinterStatus | null>(null);
  const [customPresets, setCustomPresets] = useState<SheetPresetTemplate[]>(() => loadCustomPresets());
  const [pendingPdf, setPendingPdf] = useState<PendingPdfImport | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [history, setHistory] = useState<HistorySnapshot[]>([
    { pages: [initialPage], activePageId: initialPage.id },
  ]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const activePageIdRef = useRef(activePageId);
  activePageIdRef.current = activePageId;
  const historyIdxRef = useRef(historyIdx);
  historyIdxRef.current = historyIdx;
  const readySentRef = useRef(false);
  const historyTimerRef = useRef<number | null>(null);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? pages[0],
    [pages, activePageId]
  );
  const items = activePage.items;
  const usedZones = activePage.usedZones;

  // Apply theme attribute to root html element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Persist user preferences
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme, sheet, guides }));
    } catch {
      // Ignore storage quota errors
    }
  }, [theme, sheet, guides]);

  // Inject dynamic exact @page rule for universal printing
  useEffect(() => {
    const styleId = 'sheetalign-page-rule';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = `@page { size: ${sheet.widthMm}mm ${sheet.heightMm}mm; margin: 0; }`;
  }, [sheet.widthMm, sheet.heightMm]);

  const toast = useCallback((text: string, tone: ToastMessage['tone'] = 'neutral') => {
    const id = uid('toast');
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const pushHistory = useCallback((nextPages: SheetPage[], nextActiveId: string) => {
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIdxRef.current + 1);
      const next = [...sliced, { pages: nextPages, activePageId: nextActiveId }];
      return next.length > 40 ? next.slice(next.length - 40) : next;
    });
    setHistoryIdx((idx) => Math.min(idx + 1, 39));
  }, []);

  const commitCurrentToHistory = useCallback(() => {
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
      historyTimerRef.current = null;
    }
    pushHistory(pagesRef.current, activePageIdRef.current);
  }, [pushHistory]);

  /** Debounced undo/redo commit for arrow-key nudging, text typing & sliders (#4) */
  const scheduleHistoryCommit = useCallback(
    (delayMs = 380) => {
      if (historyTimerRef.current !== null) {
        window.clearTimeout(historyTimerRef.current);
      }
      historyTimerRef.current = window.setTimeout(() => {
        historyTimerRef.current = null;
        pushHistory(pagesRef.current, activePageIdRef.current);
      }, delayMs);
    },
    [pushHistory]
  );

  useEffect(() => {
    return () => {
      if (historyTimerRef.current !== null) window.clearTimeout(historyTimerRef.current);
    };
  }, []);

  const updateActivePage = useCallback(
    (updater: (page: SheetPage) => SheetPage, recordHistory = false) => {
      const nextPages = pagesRef.current.map((p) =>
        p.id === activePageIdRef.current ? updater(p) : p
      );
      setPages(nextPages);
      if (recordHistory) pushHistory(nextPages, activePageIdRef.current);
    },
    [pushHistory]
  );

  const handleUndo = useCallback(() => {
    if (historyIdx <= 0) return;
    const snap = history[historyIdx - 1];
    if (!snap) return;
    setPages(snap.pages);
    setActivePageId(snap.activePageId);
    setHistoryIdx(historyIdx - 1);
  }, [history, historyIdx]);

  const handleRedo = useCallback(() => {
    if (historyIdx >= history.length - 1) return;
    const snap = history[historyIdx + 1];
    if (!snap) return;
    setPages(snap.pages);
    setActivePageId(snap.activePageId);
    setHistoryIdx(historyIdx + 1);
  }, [history, historyIdx]);

  const fitZoom = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    const rulerPad = guides.showRulers ? 28 : 0;
    const availW = Math.max(200, el.clientWidth - 96 - rulerPad);
    const availH = Math.max(200, el.clientHeight - 108 - rulerPad);
    const rawW = sheet.widthMm * BASE_PX_PER_MM;
    const rawH = sheet.heightMm * BASE_PX_PER_MM;
    const nextZoom = Math.min(availW / rawW, availH / rawH, 1.35);
    setZoom(Math.max(0.3, Math.round(nextZoom * 100) / 100));
  }, [guides.showRulers, sheet.heightMm, sheet.widthMm]);

  useEffect(() => {
    fitZoom();
  }, [fitZoom]);

  const handlePresetChange = (preset: PaperPresetId) => {
    setSheet((prev) => {
      const dims = getPresetDimensions(preset, prev.orientation, prev.widthMm, prev.heightMm);
      return { ...prev, preset, ...dims };
    });
  };

  const handleOrientationChange = (orientation: Orientation) => {
    setSheet((prev) => {
      const dims = getPresetDimensions(prev.preset, orientation, prev.widthMm, prev.heightMm);
      return { ...prev, orientation, ...dims };
    });
  };

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;
      setIsImporting(true);

      try {
        const curPage =
          pagesRef.current.find((p) => p.id === activePageIdRef.current) ?? pagesRef.current[0];
        const workingItems = [...curPage.items];
        const created: SheetItem[] = [];
        let trimmedCount = 0;

        for (const file of files) {
          const isPdf =
            file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
          const isImg = file.type.startsWith('image/');
          if (!isPdf && !isImg) {
            toast(`Skipped unsupported file: ${file.name}`, 'error');
            continue;
          }

          if (isPdf) {
            const pdfPages = await loadPdfFile(file, 246);
            if (pdfPages.length > 1) {
              // Ask user how to place multi-page PDF: separate sheets, layers, or auto-align across sheets
              setPendingPdf({
                fileName: file.name,
                pages: pdfPages.map((p) => ({
                  pageNumber: p.pageNumber,
                  name: p.name,
                  media: p.media,
                })),
              });
              continue;
            }
            for (const p of pdfPages) {
              const useTrim = guides.autoTrimOnUpload && p.media.hasTrimmedDiff;
              if (useTrim) trimmedCount++;
              let w = useTrim ? p.media.trimmedWidthMm : p.media.naturalWidthMm;
              let h = useTrim ? p.media.trimmedHeightMm : p.media.naturalHeightMm;

              const maxW = Math.max(10, sheet.widthMm - sheet.marginMm * 2);
              const maxH = Math.max(10, sheet.heightMm - sheet.marginMm * 2);
              const fit = Math.min(1, maxW / Math.max(w, 0.1), maxH / Math.max(h, 0.1));
              w = round1(w * fit);
              h = round1(h * fit);

              const pos = findBestInitialPlacement(w, h, workingItems, curPage.usedZones, sheet);
              const newItem: SheetItem = {
                id: uid('item'),
                kind: 'pdf',
                name: p.name,
                sourcePdf: p.sourcePdf,
                pageNumber: p.pageNumber,
                xMm: pos.xMm,
                yMm: pos.yMm,
                widthMm: w,
                heightMm: h,
                rotation: 0,
                lockAspect: true,
                opacity: 1,
                autoTrim: useTrim,
                media: p.media,
              };
              workingItems.push(newItem);
              created.push(newItem);
            }
          } else {
            const loaded = await loadImageFile(file, 246);
            const useTrim = guides.autoTrimOnUpload && loaded.media.hasTrimmedDiff;
            if (useTrim) trimmedCount++;
            let w = useTrim ? loaded.media.trimmedWidthMm : loaded.media.naturalWidthMm;
            let h = useTrim ? loaded.media.trimmedHeightMm : loaded.media.naturalHeightMm;

            const maxW = Math.max(10, sheet.widthMm - sheet.marginMm * 2);
            const maxH = Math.max(10, sheet.heightMm - sheet.marginMm * 2);
            const fit = Math.min(1, maxW / Math.max(w, 0.1), maxH / Math.max(h, 0.1));
            w = round1(w * fit);
            h = round1(h * fit);

            const pos = findBestInitialPlacement(w, h, workingItems, curPage.usedZones, sheet);
            const newItem: SheetItem = {
              id: uid('item'),
              kind: 'image',
              name: loaded.name,
              xMm: pos.xMm,
              yMm: pos.yMm,
              widthMm: w,
              heightMm: h,
              rotation: 0,
              lockAspect: true,
              opacity: 1,
              autoTrim: useTrim,
              media: loaded.media,
            };
            workingItems.push(newItem);
            created.push(newItem);
          }
        }

        if (created.length > 0) {
          updateActivePage((p) => ({ ...p, items: workingItems }), true);
          setSelection({ type: 'item', id: created[created.length - 1].id });
          const trimNote = trimmedCount > 0 ? ` · ${trimmedCount} auto-trimmed` : '';
          toast(`Added ${created.length} item${created.length > 1 ? 's' : ''}${trimNote}`);
        }
      } catch (err) {
        console.error(err);
        toast('Could not read file. Verify it is a valid PDF or image.', 'error');
      } finally {
        setIsImporting(false);
      }
    },
    [guides.autoTrimOnUpload, sheet, toast, updateActivePage]
  );

  // Clipboard paste (Ctrl+V) for screenshots / copied images
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      const files: File[] = [];
      for (const ci of Array.from(clipItems)) {
        if (ci.kind === 'file' && ci.type.startsWith('image/')) {
          const f = ci.getAsFile();
          if (f) {
            files.push(new File([f], `Pasted Image ${new Date().toLocaleTimeString()}`, { type: f.type }));
          }
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void handleUploadFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleUploadFiles]);

  const handleAddText = useCallback(() => {
    const w = 65;
    const h = 16;
    const pos = findBestInitialPlacement(w, h, activePage.items, activePage.usedZones, sheet);
    const note: SheetItem = {
      id: uid('text'),
      kind: 'text',
      name: 'Text Note',
      xMm: pos.xMm,
      yMm: pos.yMm,
      widthMm: w,
      heightMm: h,
      rotation: 0,
      lockAspect: false,
      opacity: 1,
      text: 'Fragile — Handle with care',
      fontSizePt: 12,
      fontWeight: 'bold',
      color: '#111111',
      textAlign: 'left',
    };
    updateActivePage((p) => ({ ...p, items: [...p.items, note] }), true);
    setSelection({ type: 'item', id: note.id });
  }, [activePage.items, activePage.usedZones, sheet, updateActivePage]);

  const handleUpdateItem = useCallback(
    (id: string, patch: Partial<SheetItem>, recordHistory = true) => {
      updateActivePage(
        (p) => ({ ...p, items: p.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }),
        recordHistory
      );
      if (!recordHistory) scheduleHistoryCommit();
    },
    [scheduleHistoryCommit, updateActivePage]
  );

  const handleResizeItemWidth = useCallback(
    (id: string, widthMm: number) => {
      updateActivePage(
        (p) => ({
          ...p,
          items: p.items.map((it) => {
            if (it.id !== id) return it;
            const cw = round1(Math.max(4, widthMm));
            if (!it.lockAspect) return { ...it, widthMm: cw };
            const ratio = it.heightMm / Math.max(0.1, it.widthMm);
            return { ...it, widthMm: cw, heightMm: round1(Math.max(4, cw * ratio)) };
          }),
        }),
        true
      );
    },
    [updateActivePage]
  );

  const handleResizeItemHeight = useCallback(
    (id: string, heightMm: number) => {
      updateActivePage(
        (p) => ({
          ...p,
          items: p.items.map((it) => {
            if (it.id !== id) return it;
            const ch = round1(Math.max(4, heightMm));
            if (!it.lockAspect) return { ...it, heightMm: ch };
            const ratio = it.widthMm / Math.max(0.1, it.heightMm);
            return { ...it, widthMm: round1(Math.max(4, ch * ratio)), heightMm: ch };
          }),
        }),
        true
      );
    },
    [updateActivePage]
  );

  const handleToggleAutoTrim = useCallback(
    (id: string, enabled: boolean) => {
      updateActivePage(
        (p) => ({
          ...p,
          items: p.items.map((it) => {
            if (it.id !== id || !it.media) return it;
            const prevNatW = it.autoTrim ? it.media.trimmedWidthMm : it.media.naturalWidthMm;
            const scaleFactor = it.widthMm / Math.max(0.1, prevNatW);
            const nextNatW = enabled ? it.media.trimmedWidthMm : it.media.naturalWidthMm;
            const nextNatH = enabled ? it.media.trimmedHeightMm : it.media.naturalHeightMm;
            return {
              ...it,
              autoTrim: enabled,
              widthMm: round1(Math.max(4, nextNatW * scaleFactor)),
              heightMm: round1(Math.max(4, nextNatH * scaleFactor)),
            };
          }),
        }),
        true
      );
    },
    [updateActivePage]
  );

  const handleChangeTrimParams = useCallback(
    async (id: string, threshold: number, paddingMm: number) => {
      const target = activePage.items.find((it) => it.id === id);
      if (!target || !target.media) return;
      const updatedMedia = await retrimMediaAsset(target.media, threshold, paddingMm);
      updateActivePage((p) => ({
        ...p,
        items: p.items.map((it) => {
          if (it.id !== id) return it;
          if (!it.autoTrim) return { ...it, media: updatedMedia };
          const scaleFactor = it.widthMm / Math.max(0.1, target.media!.trimmedWidthMm);
          return {
            ...it,
            media: updatedMedia,
            widthMm: round1(Math.max(4, updatedMedia.trimmedWidthMm * scaleFactor)),
            heightMm: round1(Math.max(4, updatedMedia.trimmedHeightMm * scaleFactor)),
          };
        }),
      }));
      scheduleHistoryCommit(450);
    },
    [activePage.items, scheduleHistoryCommit, updateActivePage]
  );

  const handleToggleBwMode = useCallback(
    async (id: string, enabled: boolean, threshold = DEFAULT_BW_THRESHOLD) => {
      const target = activePage.items.find((it) => it.id === id);
      if (!target || !target.media) return;
      if (!enabled) {
        handleUpdateItem(id, { bwMode: false }, true);
        return;
      }
      const src =
        target.autoTrim && target.media.trimmedDataUrl
          ? target.media.trimmedDataUrl
          : target.media.rawDataUrl;
      const bwDataUrl = await renderBwThresholdDataUrl(src, threshold);
      updateActivePage((p) => ({
        ...p,
        items: p.items.map((it) =>
          it.id === id && it.media
            ? {
                ...it,
                bwMode: true,
                bwThreshold: threshold,
                media: { ...it.media, bwDataUrl, bwThreshold: threshold },
              }
            : it
        ),
      }));
      scheduleHistoryCommit(400);
    },
    [activePage.items, handleUpdateItem, scheduleHistoryCommit, updateActivePage]
  );

  const handleResetOriginalSize = useCallback(
    (id: string) => {
      updateActivePage(
        (p) => ({
          ...p,
          items: p.items.map((it) => {
            if (it.id !== id) return it;
            const nat = getActiveNaturalMm(it);
            if (!nat) return it;
            return { ...it, widthMm: nat.widthMm, heightMm: nat.heightMm };
          }),
        }),
        true
      );
    },
    [updateActivePage]
  );

  const handleFitToSheet = useCallback(
    (id: string) => {
      updateActivePage(
        (p) => ({ ...p, items: p.items.map((it) => (it.id === id ? fitItemToSheet(it, sheet) : it)) }),
        true
      );
    },
    [sheet, updateActivePage]
  );

  const handleFillWidth = useCallback(
    (id: string) => {
      updateActivePage(
        (p) => ({ ...p, items: p.items.map((it) => (it.id === id ? fillItemWidth(it, sheet) : it)) }),
        true
      );
    },
    [sheet, updateActivePage]
  );

  const handleSnapItem = useCallback(
    (id: string, target: SnapTarget) => {
      updateActivePage(
        (p) => ({
          ...p,
          items: p.items.map((it) => (it.id === id ? snapItemToTarget(it, target, sheet) : it)),
        }),
        true
      );
    },
    [sheet, updateActivePage]
  );

  const handleRotateItem = useCallback(
    (id: string, deltaDeg: number) => {
      updateActivePage(
        (p) => ({
          ...p,
          items: p.items.map((it) =>
            it.id === id
              ? { ...it, rotation: (((it.rotation + deltaDeg) % 360) + 360) % 360 }
              : it
          ),
        }),
        true
      );
    },
    [updateActivePage]
  );

  const handleToggleLockItem = useCallback(
    (id: string) => {
      updateActivePage(
        (p) => ({
          ...p,
          items: p.items.map((it) => (it.id === id ? { ...it, locked: !it.locked } : it)),
        }),
        true
      );
    },
    [updateActivePage]
  );

  const handleDuplicateItem = useCallback(
    (id: string) => {
      const source = activePage.items.find((it) => it.id === id);
      if (!source) return;
      const pos = findBestInitialPlacement(
        source.widthMm,
        source.heightMm,
        activePage.items,
        activePage.usedZones,
        sheet
      );
      const clone: SheetItem = {
        ...source,
        id: uid('item'),
        name: `${source.name} copy`,
        locked: false,
        xMm: pos.xMm,
        yMm: pos.yMm,
      };
      updateActivePage((p) => ({ ...p, items: [...p.items, clone] }), true);
      setSelection({ type: 'item', id: clone.id });
    },
    [activePage.items, activePage.usedZones, sheet, updateActivePage]
  );

  const handleReorderItem = useCallback(
    (id: string, dir: 'up' | 'down') => {
      updateActivePage((p) => {
        const idx = p.items.findIndex((it) => it.id === id);
        if (idx === -1) return p;
        const swap = dir === 'up' ? idx + 1 : idx - 1;
        if (swap < 0 || swap >= p.items.length) return p;
        const next = [...p.items];
        [next[idx], next[swap]] = [next[swap], next[idx]];
        return { ...p, items: next };
      }, true);
    },
    [updateActivePage]
  );

  const handleDeleteItem = useCallback(
    (id: string) => {
      updateActivePage((p) => ({ ...p, items: p.items.filter((it) => it.id !== id) }), true);
      setSelection((sel) => (sel?.type === 'item' && sel.id === id ? null : sel));
    },
    [updateActivePage]
  );

  const handleClearAllItems = useCallback(() => {
    updateActivePage((p) => ({ ...p, items: [] }), true);
    setSelection((sel) => (sel?.type === 'item' ? null : sel));
  }, [updateActivePage]);

  const handleAddZone = useCallback(
    (zone: UsedZone) => {
      updateActivePage((p) => ({ ...p, usedZones: [...p.usedZones, zone] }), true);
      setSelection({ type: 'zone', id: zone.id });
    },
    [updateActivePage]
  );

  const handleAddUsedPreset = useCallback(
    (preset: UsedZonePreset) => {
      const zone = createUsedZonePreset(preset, sheet);
      handleAddZone(zone);
      toast(`Marked ${zone.label} as skipped`);
    },
    [handleAddZone, sheet, toast]
  );

  const handleUpdateZone = useCallback(
    (id: string, patch: Partial<UsedZone>) => {
      updateActivePage((p) => ({
        ...p,
        usedZones: p.usedZones.map((z) => (z.id === id ? { ...z, ...patch } : z)),
      }));
    },
    [updateActivePage]
  );

  const handleDeleteZone = useCallback(
    (id: string) => {
      updateActivePage((p) => ({ ...p, usedZones: p.usedZones.filter((z) => z.id !== id) }), true);
      setSelection((sel) => (sel?.type === 'zone' && sel.id === id ? null : sel));
    },
    [updateActivePage]
  );

  const handleClearZones = useCallback(() => {
    updateActivePage((p) => ({ ...p, usedZones: [] }), true);
    setSelection((sel) => (sel?.type === 'zone' ? null : sel));
  }, [updateActivePage]);

  // Multi-sheet management
  const handleAddPage = useCallback(() => {
    const newPage = createEmptyPage(pagesRef.current.length + 1);
    const nextPages = [...pagesRef.current, newPage];
    setPages(nextPages);
    setActivePageId(newPage.id);
    setSelection(null);
    pushHistory(nextPages, newPage.id);
  }, [pushHistory]);

  const handleDuplicatePage = useCallback(
    (id: string) => {
      const src = pagesRef.current.find((p) => p.id === id);
      if (!src) return;
      const clone: SheetPage = {
        id: uid('page'),
        name: `${src.name} copy`,
        items: src.items.map((it) => ({ ...it, id: uid('item') })),
        usedZones: src.usedZones.map((z) => ({ ...z, id: uid('zone') })),
      };
      const nextPages = [...pagesRef.current, clone];
      setPages(nextPages);
      setActivePageId(clone.id);
      setSelection(null);
      pushHistory(nextPages, clone.id);
    },
    [pushHistory]
  );

  const handleDeletePage = useCallback(
    (id: string) => {
      if (pagesRef.current.length <= 1) return;
      const nextPages = pagesRef.current.filter((p) => p.id !== id);
      const nextActiveId = activePageIdRef.current === id ? nextPages[0].id : activePageIdRef.current;
      setPages(nextPages);
      setActivePageId(nextActiveId);
      setSelection(null);
      pushHistory(nextPages, nextActiveId);
    },
    [pushHistory]
  );

  const handleConfirmPdfImport = useCallback(
    (opts: {
      mode: PdfPlacementMode;
      selectedPageIndices: number[];
      autoTrim: boolean;
      addPageNumbers: boolean;
    }) => {
      if (!pendingPdf) return;
      const baseName = pendingPdf.fileName.replace(/\.pdf$/i, '');
      const curPage =
        pagesRef.current.find((p) => p.id === activePageIdRef.current) ?? pagesRef.current[0];

      const maxW = Math.max(10, sheet.widthMm - sheet.marginMm * 2);
      const maxH = Math.max(10, sheet.heightMm - sheet.marginMm * 2);
      const labelReserveH = opts.addPageNumbers ? 6 : 0;

      const makePageItem = (idx: number): SheetItem => {
        const p = pendingPdf.pages[idx];
        const useTrim = opts.autoTrim && p.media.hasTrimmedDiff;
        let w = useTrim ? p.media.trimmedWidthMm : p.media.naturalWidthMm;
        let h = useTrim ? p.media.trimmedHeightMm : p.media.naturalHeightMm;
        const fit = Math.min(
          1,
          maxW / Math.max(w, 0.1),
          Math.max(10, maxH - labelReserveH) / Math.max(h, 0.1)
        );
        w = round1(w * fit);
        h = round1(h * fit);
        return {
          id: uid('item'),
          kind: 'pdf',
          name: p.name,
          sourcePdf: baseName,
          pageNumber: p.pageNumber,
          xMm: sheet.marginMm,
          yMm: sheet.marginMm,
          widthMm: w,
          heightMm: h,
          rotation: 0,
          lockAspect: true,
          opacity: 1,
          autoTrim: useTrim,
          media: p.media,
        };
      };

      const attachPageNumbers = (sheetItems: SheetItem[]): SheetItem[] => {
        if (!opts.addPageNumbers) return sheetItems;
        const withTags: SheetItem[] = [];
        for (const it of sheetItems) {
          withTags.push(it);
          if (it.kind === 'pdf' && it.pageNumber !== undefined) {
            withTags.push({
              id: uid('text'),
              kind: 'text',
              name: `p.${it.pageNumber} tag`,
              xMm: round1(it.xMm),
              yMm: round1(Math.min(sheet.heightMm - 5, it.yMm + it.heightMm + 1)),
              widthMm: Math.max(16, Math.min(it.widthMm, 26)),
              heightMm: 5,
              rotation: 0,
              lockAspect: false,
              opacity: 0.78,
              text: `p.${it.pageNumber}`,
              fontSizePt: 8,
              fontWeight: 'normal',
              color: '#404040',
              textAlign: 'left',
            });
          }
        }
        return withTags;
      };

      const builtItems = opts.selectedPageIndices.map(makePageItem);
      setPendingPdf(null);

      if (opts.mode === 'layers') {
        const working = [...curPage.items];
        const placed: SheetItem[] = [];
        builtItems.forEach((it, idx) => {
          const offset = (idx % 6) * 5;
          const x = round1(Math.min(sheet.widthMm - it.widthMm - sheet.marginMm, sheet.marginMm + offset));
          const y = round1(Math.min(sheet.heightMm - it.heightMm - sheet.marginMm, sheet.marginMm + offset));
          placed.push({ ...it, xMm: Math.max(sheet.marginMm, x), yMm: Math.max(sheet.marginMm, y) });
        });
        const nextItems = [...working, ...attachPageNumbers(placed)];
        updateActivePage((p) => ({ ...p, items: nextItems }), true);
        if (placed.length > 0) setSelection({ type: 'item', id: placed[placed.length - 1].id });
        toast(`Added ${builtItems.length} pages as layers`);
        return;
      }

      if (opts.mode === 'separate-sheets') {
        const newPages: SheetPage[] = builtItems.map((it) => {
          const centered = snapItemToTarget(it, 'tl', sheet);
          return {
            id: uid('page'),
            name: `p.${it.pageNumber ?? 1}`,
            items: attachPageNumbers([centered]),
            usedZones: [],
          };
        });
        const basePages =
          pagesRef.current.length === 1 && curPage.items.length === 0 && curPage.usedZones.length === 0
            ? newPages
            : [...pagesRef.current, ...newPages];
        setPages(basePages);
        setActivePageId(newPages[0].id);
        setSelection(newPages[0].items[0] ? { type: 'item', id: newPages[0].items[0].id } : null);
        pushHistory(basePages, newPages[0].id);
        toast(`Placed ${builtItems.length} pages on separate sheets`);
        return;
      }

      // auto-pack-sheets
      const packed = packItemsAcrossSheets(
        [...curPage.items, ...builtItems],
        curPage.usedZones,
        sheet
      );
      const updatedCurrent: SheetPage = {
        ...curPage,
        items: attachPageNumbers(packed[0].items),
        usedZones: packed[0].usedZones,
      };
      const overflowPages: SheetPage[] = packed.slice(1).map((sp, i) => ({
        id: uid('page'),
        name: `Sheet ${pagesRef.current.length + i + 1}`,
        items: attachPageNumbers(sp.items),
        usedZones: sp.usedZones,
      }));
      const nextPages = pagesRef.current
        .map((p) => (p.id === curPage.id ? updatedCurrent : p))
        .concat(overflowPages);
      setPages(nextPages);
      setActivePageId(updatedCurrent.id);
      setSelection(null);
      pushHistory(nextPages, updatedCurrent.id);
      toast(
        `Auto-aligned ${builtItems.length} pages across ${packed.length} sheet${packed.length > 1 ? 's' : ''}`
      );
    },
    [pendingPdf, pushHistory, sheet, toast, updateActivePage]
  );

  const handleSplitItemsToSheets = useCallback(() => {
    const curPage =
      pagesRef.current.find((p) => p.id === activePageIdRef.current) ?? pagesRef.current[0];
    const mediaItems = curPage.items.filter((it) => it.kind === 'pdf' || it.kind === 'image');
    if (mediaItems.length < 2) return;

    const newPages: SheetPage[] = mediaItems.map((it, idx) => ({
      id: uid('page'),
      name: it.pageNumber !== undefined ? `p.${it.pageNumber}` : `Sheet ${idx + 1}`,
      items: [snapItemToTarget({ ...it }, 'tl', sheet)],
      usedZones: [],
    }));
    const otherPages = pagesRef.current.filter((p) => p.id !== curPage.id);
    const nextPages = [...otherPages, ...newPages];
    setPages(nextPages);
    setActivePageId(newPages[0].id);
    setSelection(newPages[0].items[0] ? { type: 'item', id: newPages[0].items[0].id } : null);
    pushHistory(nextPages, newPages[0].id);
    toast(`Split ${mediaItems.length} layers onto separate sheets`);
  }, [pushHistory, sheet, toast]);

  const handleAutoAlignAcrossSheets = useCallback(() => {
    const curPage =
      pagesRef.current.find((p) => p.id === activePageIdRef.current) ?? pagesRef.current[0];
    if (curPage.items.length < 2) return;

    const packed = packItemsAcrossSheets(curPage.items, curPage.usedZones, sheet);
    const updatedCurrent: SheetPage = {
      ...curPage,
      items: packed[0].items,
      usedZones: packed[0].usedZones,
    };
    const overflowPages: SheetPage[] = packed.slice(1).map((sp, i) => ({
      id: uid('page'),
      name: `Sheet ${pagesRef.current.length + i + 1}`,
      items: sp.items,
      usedZones: sp.usedZones,
    }));
    const nextPages = pagesRef.current
      .map((p) => (p.id === curPage.id ? updatedCurrent : p))
      .concat(overflowPages);
    setPages(nextPages);
    setActivePageId(updatedCurrent.id);
    setSelection(null);
    pushHistory(nextPages, updatedCurrent.id);
    toast(`Aligned across ${packed.length} sheet${packed.length > 1 ? 's' : ''} by size & page order`);
  }, [pushHistory, sheet, toast]);

  const handleApplyGrid = useCallback(
    (count: 2 | 4 | 6) => {
      const selId = selection?.type === 'item' ? selection.id : null;
      const res = applyGridPreset(count, activePage.items, selId, sheet);
      updateActivePage((p) => ({ ...p, items: res.items }), true);
      toast(res.note);
    },
    [activePage.items, selection, sheet, toast, updateActivePage]
  );

  const handleAutoPack = useCallback(() => {
    const res = autoPackItems(activePage.items, activePage.usedZones, sheet);
    updateActivePage((p) => ({ ...p, items: res.items }), true);
    if (res.unplacedCount > 0) {
      toast(`Packed ${res.packedCount}. ${res.unplacedCount} did not fit around blocked zones.`, 'error');
    } else {
      toast(`Auto-packed ${res.packedCount} item${res.packedCount === 1 ? '' : 's'} into free space`);
    }
  }, [activePage.items, activePage.usedZones, sheet, toast, updateActivePage]);

  const handleExportPdf = useCallback(async () => {
    const total = pagesRef.current.reduce((s, p) => s + p.items.length, 0);
    if (total === 0) return;
    setIsExporting(true);
    try {
      const bytes = await exportSheetsToPdf(sheet, pagesRef.current, guides);
      const stamp = new Date().toISOString().slice(0, 10);
      triggerPdfDownload(bytes, `sheetalign-${sheet.preset}-${stamp}.pdf`);
      toast('PDF exported — print at 100% / Actual size');
    } catch (err) {
      console.error(err);
      toast('Failed to generate PDF.', 'error');
    } finally {
      setIsExporting(false);
    }
  }, [guides, sheet, toast]);

  const handleSaveProject = useCallback(() => {
    const payload: LayoutProjectFile = {
      format: 'sheetalign-layout',
      version: 2,
      savedAt: new Date().toISOString(),
      sheet,
      guides,
      pages: pagesRef.current,
    };
    const stamp = new Date().toISOString().slice(0, 10);
    triggerJsonDownload(payload, `sheetalign-layout-${stamp}.json`);
    toast('Layout template saved');
  }, [guides, sheet, toast]);

  const handleLoadProject = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const data = JSON.parse(text) as Partial<LayoutProjectFile>;
        if (data.format !== 'sheetalign-layout' || !Array.isArray(data.pages) || data.pages.length === 0) {
          toast('Invalid layout template file.', 'error');
          return;
        }
        if (data.sheet) setSheet({ ...DEFAULT_SHEET, ...data.sheet });
        if (data.guides) setGuides({ ...DEFAULT_GUIDES, ...data.guides });
        setPages(data.pages);
        setActivePageId(data.pages[0].id);
        setSelection(null);
        pushHistory(data.pages, data.pages[0].id);
        toast(`Loaded ${data.pages.length} sheet(s)`);
      } catch {
        toast('Could not open layout file.', 'error');
      }
    },
    [pushHistory, toast]
  );

  const handlePrint = useCallback(() => {
    const total = pagesRef.current.reduce((s, p) => s + p.items.length, 0);
    if (total === 0) return;
    setPrintOpen(true);
  }, []);

  const handleRenameItem = useCallback(
    (id: string, name: string) => {
      handleUpdateItem(id, { name }, true);
    },
    [handleUpdateItem]
  );

  const handleMoveItemOrder = useCallback(
    (dragId: string, targetId: string) => {
      updateActivePage((p) => {
        const fromIdx = p.items.findIndex((it) => it.id === dragId);
        const toIdx = p.items.findIndex((it) => it.id === targetId);
        if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return p;
        const next = [...p.items];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return { ...p, items: next };
      }, true);
    },
    [updateActivePage]
  );

  const handleRenamePage = useCallback(
    (id: string, name: string) => {
      const nextPages = pagesRef.current.map((p) => (p.id === id ? { ...p, name } : p));
      setPages(nextPages);
      pushHistory(nextPages, activePageIdRef.current);
    },
    [pushHistory]
  );

  // Saved sheet presets (#5)
  const allPresets = useMemo(() => [...BUILT_IN_PRESETS, ...customPresets], [customPresets]);

  const handleApplyPreset = useCallback(
    (preset: SheetPresetTemplate) => {
      setSheet({ ...preset.sheet });
      if (preset.guides) setGuides((prev) => ({ ...prev, ...preset.guides }));
      const newZones: UsedZone[] = preset.usedZones.map((z) => ({ ...z, id: uid('zone') }));
      updateActivePage((p) => ({ ...p, usedZones: newZones }), true);
      toast(`Applied preset: ${preset.name}`);
    },
    [toast, updateActivePage]
  );

  const handleSavePreset = useCallback(
    (name: string) => {
      const entry: SheetPresetTemplate = {
        id: uid('preset'),
        name,
        sheet: { ...sheet },
        guides: { ...guides },
        usedZones: usedZones.map(({ label, xMm, yMm, widthMm, heightMm }) => ({
          label,
          xMm,
          yMm,
          widthMm,
          heightMm,
        })),
      };
      const next = [...customPresets, entry];
      setCustomPresets(next);
      saveCustomPresets(next);
      toast(`Saved preset: ${name}`);
    },
    [customPresets, guides, sheet, toast, usedZones]
  );

  const handleDeletePreset = useCallback(
    (id: string) => {
      const next = customPresets.filter((p) => p.id !== id);
      setCustomPresets(next);
      saveCustomPresets(next);
      toast('Deleted preset');
    },
    [customPresets, toast]
  );

  // Multi-select group actions (#2)
  const selectedIds = useMemo(() => getSelectedItemIds(selection), [selection]);

  const handleGroupAlign = useCallback(
    (mode: GroupAlignMode) => {
      updateActivePage((p) => ({ ...p, items: alignItemsGroup(p.items, selectedIds, mode) }), true);
    },
    [selectedIds, updateActivePage]
  );

  const handleGroupDistribute = useCallback(
    (axis: 'horizontal' | 'vertical') => {
      updateActivePage((p) => ({ ...p, items: distributeItemsGroup(p.items, selectedIds, axis) }), true);
    },
    [selectedIds, updateActivePage]
  );

  const handleGroupRotate = useCallback(
    (deltaDeg: number) => {
      const idSet = new Set(selectedIds);
      updateActivePage(
        (p) => ({
          ...p,
          items: p.items.map((it) =>
            idSet.has(it.id) && !it.locked
              ? { ...it, rotation: (((it.rotation + deltaDeg) % 360) + 360) % 360 }
              : it
          ),
        }),
        true
      );
    },
    [selectedIds, updateActivePage]
  );

  const handleGroupToggleLock = useCallback(
    (locked: boolean) => {
      const idSet = new Set(selectedIds);
      updateActivePage(
        (p) => ({
          ...p,
          items: p.items.map((it) => (idSet.has(it.id) ? { ...it, locked } : it)),
        }),
        true
      );
    },
    [selectedIds, updateActivePage]
  );

  const handleGroupDuplicate = useCallback(() => {
    const idSet = new Set(selectedIds);
    const clones: SheetItem[] = [];
    for (const it of activePage.items) {
      if (idSet.has(it.id)) {
        clones.push({
          ...it,
          id: uid('item'),
          name: `${it.name} copy`,
          locked: false,
          xMm: round1(it.xMm + 6),
          yMm: round1(it.yMm + 6),
        });
      }
    }
    if (clones.length === 0) return;
    updateActivePage((p) => ({ ...p, items: [...p.items, ...clones] }), true);
    const ids = clones.map((c) => c.id);
    setSelection({ type: 'item', id: ids[0], ids });
  }, [activePage.items, selectedIds, updateActivePage]);

  const handleGroupDelete = useCallback(() => {
    const idSet = new Set(selectedIds);
    updateActivePage((p) => ({ ...p, items: p.items.filter((it) => !idSet.has(it.id)) }), true);
    setSelection(null);
  }, [selectedIds, updateActivePage]);

  const handleRefreshPrinters = useCallback(() => {
    sendNativeMessage({ type: 'getPrinters' });
  }, []);

  const handleSendTestJob = useCallback(() => {
    sendNativeMessage({ type: 'sendTestJob' });
  }, []);

  const handleNativePrint = useCallback(
    (opts: {
      printerName: string;
      copies: number;
      scalePct: number;
      grayscale: boolean;
      pageRanges: string;
    }) => {
      setIsPrinting(true);
      const sent = sendNativeMessage({
        type: 'nativePrint',
        printerName: opts.printerName,
        copies: opts.copies,
        scalePct: opts.scalePct,
        grayscale: opts.grayscale,
        pageRanges: opts.pageRanges,
        widthMm: sheet.widthMm,
        heightMm: sheet.heightMm,
        orientation: sheet.orientation,
      });
      if (!sent) {
        setIsPrinting(false);
        window.print();
      }
    },
    [sheet.heightMm, sheet.orientation, sheet.widthMm]
  );

  const handleSystemPrint = useCallback(() => {
    if (isNativeDesktop()) {
      sendNativeMessage({ type: 'systemPrint' });
    } else {
      window.print();
    }
  }, []);

  // Connect native WebView2 bridge (printers list, print result, Open With / Virtual Printer files)
  useEffect(() => {
    if (!isNativeDesktop()) return;
    const unsub = subscribeNativeMessages({
      onPrinters: (payload) => {
        setPrinters(payload.printers);
        setDefaultPrinter(payload.defaultPrinter);
        setHasVirtualPrinter(payload.hasVirtualPrinter);
        if (payload.virtualPrinterStatus) {
          setVirtualPrinterStatus(payload.virtualPrinterStatus);
        }
      },
      onPrintResult: (res) => {
        setIsPrinting(false);
        if (res.ok) {
          setPrintOpen(false);
          toast(res.message);
        } else {
          toast(res.message, 'error');
        }
      },
      onTestJobResult: (res) => {
        toast(res.message, res.ok ? 'neutral' : 'error');
      },
      onOpenFile: (file) => {
        toast(`Received: ${file.name}`);
        void handleUploadFiles([file]);
      },
    });
    if (!readySentRef.current) {
      readySentRef.current = true;
      sendNativeMessage({ type: 'ready' });
    }
    return unsub;
  }, [handleUploadFiles, toast]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'Escape') {
        setIsDrawingZone(false);
        setHelpOpen(false);
        setPrintOpen(false);
        setPendingPdf(null);
        return;
      }

      if (!typing && e.key === '?') {
        setHelpOpen((v) => !v);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        fitZoom();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (typing) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        if (typing) return;
        e.preventDefault();
        handleRedo();
        return;
      }

      if (typing || !selection) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (selection.type === 'item') {
          e.preventDefault();
          handleDuplicateItem(selection.id);
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (selection.type === 'item') handleDeleteItem(selection.id);
        else handleDeleteZone(selection.id);
        return;
      }

      if (e.key.toLowerCase() === 'r' && selection.type === 'item') {
        e.preventDefault();
        handleRotateItem(selection.id, 90);
        return;
      }

      const step = e.shiftKey ? 5 : 1;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        if (selection.type === 'item') {
          const ids = new Set(getSelectedItemIds(selection));
          updateActivePage((p) => ({
            ...p,
            items: p.items.map((it) =>
              ids.has(it.id) && !it.locked
                ? { ...it, xMm: round1(it.xMm + dx), yMm: round1(it.yMm + dy) }
                : it
            ),
          }));
          scheduleHistoryCommit(380);
        } else {
          updateActivePage((p) => ({
            ...p,
            usedZones: p.usedZones.map((z) =>
              z.id === selection.id
                ? { ...z, xMm: round1(z.xMm + dx), yMm: round1(z.yMm + dy) }
                : z
            ),
          }));
          scheduleHistoryCommit(380);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    fitZoom,
    handleDeleteItem,
    handleDeleteZone,
    handleDuplicateItem,
    handleRedo,
    handleRotateItem,
    handleUndo,
    selection,
    updateActivePage,
  ]);

  const selectedItem =
    selection?.type === 'item' && selectedIds.length === 1
      ? items.find((it) => it.id === selectedIds[0]) ?? null
      : null;
  const selectedZone =
    selection?.type === 'zone' ? usedZones.find((z) => z.id === selection.id) ?? null : null;
  const totalItems = pages.reduce((sum, p) => sum + p.items.length, 0);
  const pxPerMm = BASE_PX_PER_MM * zoom;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[var(--bg-desk)] text-[var(--text-primary)]">
      <TopBar
        theme={theme}
        canUndo={historyIdx > 0}
        canRedo={historyIdx < history.length - 1}
        zoom={zoom}
        isExporting={isExporting}
        isImporting={isImporting}
        totalItems={totalItems}
        pageCount={pages.length}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onUploadFiles={handleUploadFiles}
        onLoadProject={handleLoadProject}
        onSaveProject={handleSaveProject}
        onAddText={handleAddText}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onZoomChange={setZoom}
        onFitZoom={fitZoom}
        onExportPdf={handleExportPdf}
        onPrint={handlePrint}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <LeftSidebar
          sheet={sheet}
          guides={guides}
          items={items}
          usedZones={usedZones}
          selection={selection}
          isDrawingZone={isDrawingZone}
          presets={allPresets}
          onApplyPreset={handleApplyPreset}
          onSavePreset={handleSavePreset}
          onDeletePreset={handleDeletePreset}
          onSheetChange={(patch) => setSheet((prev) => ({ ...prev, ...patch }))}
          onPresetChange={handlePresetChange}
          onOrientationChange={handleOrientationChange}
          onGuidesChange={(patch) => setGuides((prev) => ({ ...prev, ...patch }))}
          onApplyGrid={handleApplyGrid}
          onAutoPack={handleAutoPack}
          onSplitItemsToSheets={handleSplitItemsToSheets}
          onAutoAlignAcrossSheets={handleAutoAlignAcrossSheets}
          onToggleDrawZone={() => setIsDrawingZone((v) => !v)}
          onAddUsedPreset={handleAddUsedPreset}
          onClearZones={handleClearZones}
          onSelect={setSelection}
          onRenameItem={handleRenameItem}
          onMoveItemOrder={handleMoveItemOrder}
          onDuplicateItem={handleDuplicateItem}
          onToggleLockItem={handleToggleLockItem}
          onDeleteItem={handleDeleteItem}
          onDeleteZone={handleDeleteZone}
          onClearAllItems={handleClearAllItems}
        />

        <CanvasStage
          pageKey={activePage.id}
          sheet={sheet}
          guides={guides}
          items={items}
          usedZones={usedZones}
          selection={selection}
          zoom={zoom}
          isDrawingZone={isDrawingZone}
          onSelect={setSelection}
          onItemsLiveChange={(nextItems) => updateActivePage((p) => ({ ...p, items: nextItems }))}
          onZonesLiveChange={(nextZones) => updateActivePage((p) => ({ ...p, usedZones: nextZones }))}
          onCommitHistory={commitCurrentToHistory}
          onAddZone={handleAddZone}
          onExitDrawZone={() => setIsDrawingZone(false)}
          onUpdateItemText={(id, text) => handleUpdateItem(id, { text }, false)}
          onUploadFiles={handleUploadFiles}
          onZoomChange={setZoom}
          stageRef={stageRef}
          pxPerMm={pxPerMm}
        />

        <RightInspector
          sheet={sheet}
          items={items}
          usedZones={usedZones}
          selectedItem={selectedItem}
          selectedIds={selectedIds}
          selectedZone={selectedZone}
          onUpdateItem={handleUpdateItem}
          onResizeItemWidth={handleResizeItemWidth}
          onResizeItemHeight={handleResizeItemHeight}
          onToggleAutoTrim={handleToggleAutoTrim}
          onChangeTrimParams={handleChangeTrimParams}
          onToggleBwMode={handleToggleBwMode}
          onResetOriginalSize={handleResetOriginalSize}
          onFitToSheet={handleFitToSheet}
          onFillWidth={handleFillWidth}
          onSnapItem={handleSnapItem}
          onRotateItem={handleRotateItem}
          onDuplicateItem={handleDuplicateItem}
          onReorderItem={handleReorderItem}
          onDeleteItem={handleDeleteItem}
          onGroupAlign={handleGroupAlign}
          onGroupDistribute={handleGroupDistribute}
          onGroupRotate={handleGroupRotate}
          onGroupDuplicate={handleGroupDuplicate}
          onGroupDelete={handleGroupDelete}
          onGroupToggleLock={handleGroupToggleLock}
          onUpdateZone={handleUpdateZone}
          onDeleteZone={handleDeleteZone}
        />
      </div>

      <SheetTabsBar
        pages={pages}
        activePageId={activePageId}
        onSelectPage={(id) => {
          setActivePageId(id);
          setSelection(null);
        }}
        onRenamePage={handleRenamePage}
        onAddPage={handleAddPage}
        onDuplicatePage={handleDuplicatePage}
        onDeletePage={handleDeletePage}
      />

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      <PdfImportModal
        pending={pendingPdf}
        defaultAutoTrim={guides.autoTrimOnUpload}
        onCancel={() => setPendingPdf(null)}
        onConfirm={handleConfirmPdfImport}
      />

      <PrintModal
        open={printOpen}
        sheet={sheet}
        pageCount={pages.length}
        activePageIndex={Math.max(0, pages.findIndex((p) => p.id === activePageId))}
        printers={printers}
        defaultPrinter={defaultPrinter}
        hasVirtualPrinter={hasVirtualPrinter}
        virtualPrinterStatus={virtualPrinterStatus}
        isPrinting={isPrinting}
        onRefreshPrinters={handleRefreshPrinters}
        onSendTestJob={handleSendTestJob}
        onNativePrint={handleNativePrint}
        onSystemPrint={handleSystemPrint}
        onClose={() => setPrintOpen(false)}
      />

      {/* Exact 1:1 multi-page physical print container */}
      <PrintSheet sheet={sheet} pages={pages} guides={guides} />

      {/* Clean monochrome toast notifications */}
      <div className="app-chrome fixed bottom-12 right-4 z-50 flex flex-col gap-1.5 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="px-3.5 py-2 rounded-md text-[11.5px] font-medium shadow-xl border max-w-[320px] anim-toast"
            style={{
              backgroundColor: t.tone === 'error' ? 'var(--danger)' : '#141414',
              color: '#f5f5f5',
              borderColor: t.tone === 'error' ? '#7f1d1d' : 'rgba(255,255,255,0.14)',
            }}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
