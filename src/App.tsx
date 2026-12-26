import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppSettings,
  EditorTool,
  GroupAlignMode,
  GuideSettings,
  HistorySnapshot,
  JobHistoryEntry,
  LayoutProjectFile,
  Orientation,
  PaperPresetId,
  SavedAsset,
  SavedSnippet,
  Selection,
  SheetConfig,
  SheetItem,
  SheetPage,
  SheetPresetTemplate,
  SnapTarget,
  StampKind,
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
import {
  BUILT_IN_PRESETS,
  loadAppSettings,
  loadCustomPresets,
  loadSavedAssets,
  loadSavedSnippets,
  persistSavedAssets,
  persistSavedSnippets,
  saveAppSettings,
  saveCustomPresets,
} from './lib/presets';
import { generateBarcodeMediaAsset, generateQrMediaAsset, STAMP_OPTIONS } from './lib/generators';
import { estimateTextBoxSizeMm, parseHtmlToPlainText } from './lib/text';
import { loadAutosave, saveAutosave } from './lib/autosave';
import { createCalibrationSheetItems } from './lib/calibration';
import { exportPdfSourcesBase64, importPdfSourcesBase64 } from './lib/pdfCache';
import { exportSheetsToPdf, triggerJsonDownload, triggerPdfDownload } from './lib/exportPdf';
import { exportPageToImage, triggerBlobDownload } from './lib/exportImage';
import { TopBar } from './components/TopBar';
import { ToolRail } from './components/ToolRail';
import { LeftSidebar } from './components/LeftSidebar';
import { RightInspector } from './components/RightInspector';
import { CanvasStage } from './components/CanvasStage';
import { PrintSheet } from './components/PrintSheet';
import { SheetTabsBar } from './components/SheetTabsBar';
import { HelpModal } from './components/HelpModal';
import { PdfImportModal, PdfPlacementMode, PendingPdfImport } from './components/PdfImportModal';
import { PrintModal } from './components/PrintModal';
import { CodeGeneratorModal } from './components/CodeGeneratorModal';
import { MailMergeModal } from './components/MailMergeModal';
import { CommandItem, CommandPalette } from './components/CommandPalette';
import { ContextMenu, ContextMenuState } from './components/ContextMenu';
import { SettingsModal } from './components/SettingsModal';
import { JobHistoryDrawer } from './components/JobHistoryDrawer';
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
  return { id: uid('page'), name: `Sheet ${index}`, items: [], usedZones: [] };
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
  const initialSettings = useMemo(() => loadAppSettings(), []);
  const initialPage = useMemo(() => createEmptyPage(1), []);

  const [theme, setTheme] = useState<ThemeMode>(initial.theme);
  const [sheet, setSheet] = useState<SheetConfig>(initial.sheet);
  const [guides, setGuides] = useState<GuideSettings>(initial.guides);
  const [settings, setSettings] = useState<AppSettings>(initialSettings);
  const [pages, setPages] = useState<SheetPage[]>([initialPage]);
  const [activePageId, setActivePageId] = useState<string>(initialPage.id);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [previewMode, setPreviewMode] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [codeModalOpen, setCodeModalOpen] = useState(false);
  const [mailMergeOpen, setMailMergeOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printers, setPrinters] = useState<string[]>([]);
  const [defaultPrinter, setDefaultPrinter] = useState('');
  const [hasVirtualPrinter, setHasVirtualPrinter] = useState(false);
  const [virtualPrinterStatus, setVirtualPrinterStatus] = useState<VirtualPrinterStatus | null>(null);
  const [customPresets, setCustomPresets] = useState<SheetPresetTemplate[]>(() => loadCustomPresets());
  const [savedAssets, setSavedAssets] = useState<SavedAsset[]>(() => loadSavedAssets());
  const [savedSnippets, setSavedSnippets] = useState<SavedSnippet[]>(() => loadSavedSnippets());
  const [jobHistory, setJobHistory] = useState<JobHistoryEntry[]>([]);
  const [pendingPdf, setPendingPdf] = useState<PendingPdfImport | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [showOnboarding, setShowOnboarding] = useState(!initialSettings.onboardingDone);
  const [autoEditItemId, setAutoEditItemId] = useState<string | null>(null);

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
  const totalItems = pages.reduce((sum, p) => sum + p.items.length, 0);
  const mediaTotal = pages.reduce(
    (sum, p) => sum + p.items.filter((i) => i.kind === 'pdf' || i.kind === 'image').length,
    0
  );
  const sheetsSaved = Math.max(0, mediaTotal - pages.length);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme, sheet, guides }));
    } catch { /* ignore */ }
  }, [theme, sheet, guides]);

  useEffect(() => {
    saveAppSettings(settings);
  }, [settings]);

  // Auto-save recovery via IndexedDB (supports large PDF/image layouts without 3.5 MB cap)
  useEffect(() => {
    if (!settings.autoSave) return;
    const t = window.setTimeout(() => {
      void saveAutosave({ sheet, guides, pages, savedAt: new Date().toISOString() });
    }, 1200);
    return () => window.clearTimeout(t);
  }, [guides, pages, settings.autoSave, sheet]);

  // Restore last auto-saved layout if available (once on launch)
  useEffect(() => {
    if (!initialSettings.autoSave) return;
    let cancelled = false;
    void loadAutosave().then((parsed) => {
      if (cancelled || !parsed) return;
      if (Array.isArray(parsed.pages) && parsed.pages.length > 0 && parsed.pages.some((p) => p.items.length > 0 || p.usedZones.length > 0)) {
        if (parsed.sheet) setSheet({ ...DEFAULT_SHEET, ...parsed.sheet });
        if (parsed.guides) setGuides({ ...DEFAULT_GUIDES, ...parsed.guides });
        setPages(parsed.pages);
        setActivePageId(parsed.pages[0].id);
        setHistory([{ pages: parsed.pages, activePageId: parsed.pages[0].id }]);
        setHistoryIdx(0);
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3200);
  }, []);

  const pushJobHistory = useCallback((name: string, kind: 'pdf' | 'image', pageCount?: number) => {
    setJobHistory((prev) => [
      { id: uid('job'), name, kind, pages: pageCount, addedAt: new Date().toLocaleTimeString() },
      ...prev.slice(0, 19),
    ]);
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

  const scheduleHistoryCommit = useCallback(
    (delayMs = 380) => {
      if (historyTimerRef.current !== null) window.clearTimeout(historyTimerRef.current);
      historyTimerRef.current = window.setTimeout(() => {
        historyTimerRef.current = null;
        pushHistory(pagesRef.current, activePageIdRef.current);
      }, delayMs);
    },
    [pushHistory]
  );

  const updateActivePage = useCallback(
    (updater: (page: SheetPage) => SheetPage, recordHistory = false) => {
      const nextPages = pagesRef.current.map((p) => (p.id === activePageIdRef.current ? updater(p) : p));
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
    const rulerPad = guides.showRulers && !previewMode ? 28 : 0;
    const availW = Math.max(200, el.clientWidth - 96 - rulerPad);
    const availH = Math.max(200, el.clientHeight - 108 - rulerPad);
    const rawW = sheet.widthMm * BASE_PX_PER_MM * settings.screenDpiScale;
    const rawH = sheet.heightMm * BASE_PX_PER_MM * settings.screenDpiScale;
    setZoom(Math.max(0.3, Math.round(Math.min(availW / rawW, availH / rawH, 1.35) * 100) / 100));
  }, [guides.showRulers, previewMode, settings.screenDpiScale, sheet.heightMm, sheet.widthMm]);

  useEffect(() => {
    fitZoom();
  }, [fitZoom, leftOpen, rightOpen]);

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
        const curPage = pagesRef.current.find((p) => p.id === activePageIdRef.current) ?? pagesRef.current[0];
        const workingItems = [...curPage.items];
        const created: SheetItem[] = [];
        let trimmedCount = 0;

        for (const file of files) {
          const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
          const isImg = file.type.startsWith('image/');
          if (!isPdf && !isImg) {
            toast(`Skipped unsupported file: ${file.name}`, 'error');
            continue;
          }

          if (isPdf) {
            const pdfPages = await loadPdfFile(file, 246);
            pushJobHistory(file.name, 'pdf', pdfPages.length);
            if (pdfPages.length > 1 && files.length === 1) {
              setPendingPdf({
                fileName: file.name,
                pages: pdfPages.map((p) => ({ pageNumber: p.pageNumber, name: p.name, media: p.media })),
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
              const item: SheetItem = {
                id: uid('item'), kind: 'pdf', name: p.name, sourcePdf: p.sourcePdf, pageNumber: p.pageNumber,
                xMm: pos.xMm, yMm: pos.yMm, widthMm: w, heightMm: h, rotation: 0, lockAspect: true, opacity: 1, autoTrim: useTrim, media: p.media,
              };
              workingItems.push(item);
              created.push(item);
            }
          } else {
            const loaded = await loadImageFile(file, 246);
            pushJobHistory(file.name, 'image');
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
            const item: SheetItem = {
              id: uid('item'), kind: 'image', name: loaded.name,
              xMm: pos.xMm, yMm: pos.yMm, widthMm: w, heightMm: h, rotation: 0, lockAspect: true, opacity: 1, autoTrim: useTrim, media: loaded.media,
            };
            workingItems.push(item);
            created.push(item);
          }
        }

        // Batch auto-pack when 3+ files dropped at once!
        if (files.length >= 3 && created.length >= 3) {
          const packed = packItemsAcrossSheets(workingItems, curPage.usedZones, sheet);
          const updatedCur: SheetPage = { ...curPage, items: packed[0].items, usedZones: packed[0].usedZones };
          const extras: SheetPage[] = packed.slice(1).map((sp, i) => ({
            id: uid('page'), name: `Sheet ${pagesRef.current.length + i + 1}`, items: sp.items, usedZones: sp.usedZones,
          }));
          const nextPages = pagesRef.current.map((p) => (p.id === curPage.id ? updatedCur : p)).concat(extras);
          setPages(nextPages);
          setActivePageId(updatedCur.id);
          pushHistory(nextPages, updatedCur.id);
          toast(`Batch-packed ${created.length} items across ${packed.length} sheet(s)`);
        } else if (created.length > 0) {
          updateActivePage((p) => ({ ...p, items: workingItems }), true);
          setSelection({ type: 'item', id: created[created.length - 1].id, ids: [created[created.length - 1].id] });
          toast(`Added ${created.length} item${created.length > 1 ? 's' : ''}${trimmedCount > 0 ? ` · ${trimmedCount} auto-trimmed` : ''}`);
        }
      } catch (err) {
        console.error(err);
        toast('Could not read file. Verify it is a valid PDF or image.', 'error');
      } finally {
        setIsImporting(false);
      }
    },
    [guides.autoTrimOnUpload, pushHistory, pushJobHistory, sheet, toast, updateActivePage]
  );

  const handleAddEditorItem = useCallback(
    (item: SheetItem) => {
      updateActivePage((p) => ({ ...p, items: [...p.items, item] }), true);
      setSelection({ type: 'item', id: item.id, ids: [item.id] });
    },
    [updateActivePage]
  );

  const handleAddText = useCallback(() => {
    const id = uid('text');
    const pos = findBestInitialPlacement(80, 18, activePage.items, activePage.usedZones, sheet);
    handleAddEditorItem({
      id,
      kind: 'text',
      name: 'Text Note',
      xMm: pos.xMm,
      yMm: pos.yMm,
      widthMm: 80,
      heightMm: 18,
      rotation: 0,
      lockAspect: false,
      opacity: 1,
      text: '',
      fontFamily: 'sans',
      fontSizePt: 11,
      fontWeight: 'normal',
      fontStyle: 'normal',
      textDecoration: 'none',
      lineHeight: 1.35,
      paddingMm: 1.5,
      color: '#111111',
      textAlign: 'left',
    });
    setActiveTool('select');
    setPreviewMode(false);
    setAutoEditItemId(id);
  }, [activePage.items, activePage.usedZones, handleAddEditorItem, sheet]);

  const handleAutoFitTextHeight = useCallback(
    (id: string) => {
      updateActivePage((p) => {
        const target = p.items.find((it) => it.id === id && it.kind === 'text');
        if (!target) return p;
        const fitted = estimateTextBoxSizeMm(
          target.text ?? '',
          target.fontSizePt ?? 12,
          target.lineHeight ?? 1.25,
          target.paddingMm ?? 0,
          target.widthMm,
          {
            family: target.fontFamily,
            bold: target.fontWeight === 'bold',
            fixedWidthMm: target.widthMm,
            minHeightMm: 8,
          }
        );
        return {
          ...p,
          items: p.items.map((it) => (it.id === id ? { ...it, heightMm: fitted.heightMm } : it)),
        };
      }, true);
    },
    [updateActivePage]
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const files: File[] = [];
      for (const ci of Array.from(e.clipboardData?.items ?? [])) {
        if (ci.kind === 'file' && ci.type.startsWith('image/')) {
          const f = ci.getAsFile();
          if (f) files.push(new File([f], `Pasted Image ${new Date().toLocaleTimeString()}`, { type: f.type }));
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void handleUploadFiles(files);
        return;
      }

      const html = e.clipboardData?.getData('text/html') ?? '';
      const plainRaw = e.clipboardData?.getData('text/plain') ?? '';
      let pasteText = plainRaw.replace(/\r\n/g, '\n');
      let pasteWeight: 'normal' | 'bold' = 'normal';
      let pasteStyle: 'normal' | 'italic' = 'normal';
      let pasteFamily: 'sans' | 'serif' | 'mono' = 'sans';
      if (html && /<(li|ul|ol|tr|td|th|table|h[1-6]|strong|b|em|i|code|pre|br|p)\b/i.test(html)) {
        const parsed = parseHtmlToPlainText(html);
        if (parsed.text.trim().length > 0) {
          pasteText = parsed.text;
          pasteWeight = parsed.fontWeight ?? 'normal';
          pasteStyle = parsed.fontStyle ?? 'normal';
          pasteFamily = parsed.fontFamily ?? 'sans';
        }
      }

      const trimmed = pasteText.trim();
      if (trimmed.length > 0) {
        e.preventDefault();
        const maxW = Math.max(40, sheet.widthMm - sheet.marginMm * 2);
        const sized = estimateTextBoxSizeMm(pasteText, 11, 1.35, 1.5, Math.min(165, maxW), {
          family: pasteFamily,
          bold: pasteWeight === 'bold',
          minWidthMm: 45,
          minHeightMm: 12,
        });
        const maxH = Math.max(20, sheet.heightMm - sheet.marginMm * 2);
        const wMm = Math.min(maxW, sized.widthMm);
        const hMm = Math.min(maxH, sized.heightMm);
        const pos = findBestInitialPlacement(wMm, hMm, activePage.items, activePage.usedZones, sheet);
        const label = trimmed.replace(/\s+/g, ' ').slice(0, 22);
        handleAddEditorItem({
          id: uid('text'),
          kind: 'text',
          name: label.length < trimmed.length ? `${label}…` : label,
          xMm: pos.xMm,
          yMm: pos.yMm,
          widthMm: wMm,
          heightMm: hMm,
          rotation: 0,
          lockAspect: false,
          opacity: 1,
          text: pasteText,
          fontFamily: pasteFamily,
          fontSizePt: 11,
          fontWeight: pasteWeight,
          fontStyle: pasteStyle,
          textDecoration: 'none',
          lineHeight: 1.35,
          paddingMm: 1.5,
          color: '#111111',
          textAlign: 'left',
        });
        setActiveTool('select');
        setPreviewMode(false);
        toast(html ? 'Pasted formatted text onto sheet' : 'Pasted text onto sheet — double-click to edit');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [activePage.items, activePage.usedZones, handleAddEditorItem, handleUploadFiles, sheet, toast]);

  const handleAddStamp = useCallback(
    (kind: StampKind) => {
      const opt = STAMP_OPTIONS.find((s) => s.kind === kind) ?? STAMP_OPTIONS[0];
      const w = kind === 'CONFIDENTIAL' ? 52 : 34;
      const h = 13;
      const pos = findBestInitialPlacement(w, h, activePage.items, activePage.usedZones, sheet);
      handleAddEditorItem({
        id: uid('stamp'), kind: 'stamp', name: `${opt.label} Stamp`, stampKind: kind,
        xMm: pos.xMm, yMm: pos.yMm, widthMm: w, heightMm: h, rotation: -8, lockAspect: true, opacity: 0.9,
        text: opt.label, color: opt.color,
      });
    },
    [activePage.items, activePage.usedZones, handleAddEditorItem, sheet]
  );

  const handleInsertCode = useCallback(
    async (opts: { type: 'qr' | 'CODE128' | 'EAN13'; value: string; sizeMm: number }) => {
      try {
        const media =
          opts.type === 'qr'
            ? await generateQrMediaAsset(opts.value, opts.sizeMm)
            : await generateBarcodeMediaAsset(opts.value, opts.type, opts.sizeMm);
        const pos = findBestInitialPlacement(media.naturalWidthMm, media.naturalHeightMm, activePage.items, activePage.usedZones, sheet);
        handleAddEditorItem({
          id: uid('code'),
          kind: opts.type === 'qr' ? 'qr' : 'barcode',
          name: opts.type === 'qr' ? 'QR Code' : `${opts.type} Barcode`,
          codeData: opts.value,
          codeFormat: opts.type,
          xMm: pos.xMm, yMm: pos.yMm, widthMm: media.naturalWidthMm, heightMm: media.naturalHeightMm,
          rotation: 0, lockAspect: true, opacity: 1, media,
        });
        toast(`Inserted ${opts.type === 'qr' ? 'QR code' : opts.type + ' barcode'}`);
      } catch (err) {
        toast(`Invalid ${opts.type} value: ${err instanceof Error ? err.message : 'check input'}`, 'error');
      }
    },
    [activePage.items, activePage.usedZones, handleAddEditorItem, sheet, toast]
  );

  const handleUploadSavedAsset = useCallback(async (file: File) => {
    try {
      const loaded = await loadImageFile(file, 246);
      const asset: SavedAsset = {
        id: uid('asset'),
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 24),
        dataUrl: loaded.media.trimmedDataUrl,
        widthMm: Math.min(48, loaded.media.trimmedWidthMm),
        heightMm: Math.min(48, Math.round((Math.min(48, loaded.media.trimmedWidthMm) * loaded.media.trimmedHeightMm) / Math.max(1, loaded.media.trimmedWidthMm))),
      };
      const next = [...savedAssets, asset];
      setSavedAssets(next);
      persistSavedAssets(next);
      toast(`Saved reusable asset: ${asset.name}`);
    } catch {
      toast('Could not save asset image.', 'error');
    }
  }, [savedAssets, toast]);

  const handlePlaceSavedAsset = useCallback(async (asset: SavedAsset) => {
    const pos = findBestInitialPlacement(asset.widthMm, asset.heightMm, activePage.items, activePage.usedZones, sheet);
    handleAddEditorItem({
      id: uid('item'), kind: 'image', name: asset.name,
      xMm: pos.xMm, yMm: pos.yMm, widthMm: asset.widthMm, heightMm: asset.heightMm,
      rotation: 0, lockAspect: true, opacity: 1, autoTrim: false,
      media: {
        rawDataUrl: asset.dataUrl, rawWidthPx: 400, rawHeightPx: 400,
        naturalWidthMm: asset.widthMm, naturalHeightMm: asset.heightMm,
        trimmedDataUrl: asset.dataUrl, trimmedWidthPx: 400, trimmedHeightPx: 400,
        trimmedWidthMm: asset.widthMm, trimmedHeightMm: asset.heightMm,
        trimBoxNorm: { x: 0, y: 0, w: 1, h: 1 }, hasTrimmedDiff: false, trimThreshold: 246, trimPaddingMm: 0,
      },
    });
  }, [activePage.items, activePage.usedZones, handleAddEditorItem, sheet]);

  const handleDeleteSavedAsset = useCallback((id: string) => {
    const next = savedAssets.filter((a) => a.id !== id);
    setSavedAssets(next);
    persistSavedAssets(next);
  }, [savedAssets]);

  const handleUpdateItem = useCallback(
    (id: string, patch: Partial<SheetItem>, recordHistory = true) => {
      updateActivePage((p) => ({ ...p, items: p.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }), recordHistory);
      if (!recordHistory) scheduleHistoryCommit();
    },
    [scheduleHistoryCommit, updateActivePage]
  );

  const handleResizeItemWidth = useCallback((id: string, widthMm: number) => {
    updateActivePage((p) => ({
      ...p,
      items: p.items.map((it) => {
        if (it.id !== id) return it;
        const cw = round1(Math.max(4, widthMm));
        if (!it.lockAspect) return { ...it, widthMm: cw };
        const ratio = it.heightMm / Math.max(0.1, it.widthMm);
        return { ...it, widthMm: cw, heightMm: round1(Math.max(4, cw * ratio)) };
      }),
    }), true);
  }, [updateActivePage]);

  const handleResizeItemHeight = useCallback((id: string, heightMm: number) => {
    updateActivePage((p) => ({
      ...p,
      items: p.items.map((it) => {
        if (it.id !== id) return it;
        const ch = round1(Math.max(4, heightMm));
        if (!it.lockAspect) return { ...it, heightMm: ch };
        const ratio = it.widthMm / Math.max(0.1, it.heightMm);
        return { ...it, widthMm: round1(Math.max(4, ch * ratio)), heightMm: ch };
      }),
    }), true);
  }, [updateActivePage]);

  const handleToggleAutoTrim = useCallback((id: string, enabled: boolean) => {
    updateActivePage((p) => ({
      ...p,
      items: p.items.map((it) => {
        if (it.id !== id || !it.media) return it;
        const prevNatW = it.autoTrim ? it.media.trimmedWidthMm : it.media.naturalWidthMm;
        const sf = it.widthMm / Math.max(0.1, prevNatW);
        const nw = enabled ? it.media.trimmedWidthMm : it.media.naturalWidthMm;
        const nh = enabled ? it.media.trimmedHeightMm : it.media.naturalHeightMm;
        return { ...it, autoTrim: enabled, widthMm: round1(Math.max(4, nw * sf)), heightMm: round1(Math.max(4, nh * sf)) };
      }),
    }), true);
  }, [updateActivePage]);

  const handleChangeTrimParams = useCallback(async (id: string, threshold: number, paddingMm: number) => {
    const target = activePage.items.find((it) => it.id === id);
    if (!target || !target.media) return;
    const updatedMedia = await retrimMediaAsset(target.media, threshold, paddingMm);
    updateActivePage((p) => ({
      ...p,
      items: p.items.map((it) => {
        if (it.id !== id) return it;
        if (!it.autoTrim) return { ...it, media: updatedMedia };
        const sf = it.widthMm / Math.max(0.1, target.media!.trimmedWidthMm);
        return { ...it, media: updatedMedia, widthMm: round1(Math.max(4, updatedMedia.trimmedWidthMm * sf)), heightMm: round1(Math.max(4, updatedMedia.trimmedHeightMm * sf)) };
      }),
    }));
    scheduleHistoryCommit(450);
  }, [activePage.items, scheduleHistoryCommit, updateActivePage]);

  const handleToggleBwMode = useCallback(async (id: string, enabled: boolean, threshold = DEFAULT_BW_THRESHOLD) => {
    const target = activePage.items.find((it) => it.id === id);
    if (!target || !target.media) return;
    if (!enabled) { handleUpdateItem(id, { bwMode: false }, true); return; }
    const src = target.autoTrim && target.media.trimmedDataUrl ? target.media.trimmedDataUrl : target.media.rawDataUrl;
    const bwDataUrl = await renderBwThresholdDataUrl(src, threshold);
    updateActivePage((p) => ({
      ...p,
      items: p.items.map((it) => it.id === id && it.media ? { ...it, bwMode: true, bwThreshold: threshold, media: { ...it.media, bwDataUrl, bwThreshold: threshold } } : it),
    }));
    scheduleHistoryCommit(400);
  }, [activePage.items, handleUpdateItem, scheduleHistoryCommit, updateActivePage]);

  const handleResetOriginalSize = useCallback((id: string) => {
    updateActivePage((p) => ({
      ...p,
      items: p.items.map((it) => {
        if (it.id !== id) return it;
        const nat = getActiveNaturalMm(it);
        return nat ? { ...it, widthMm: nat.widthMm, heightMm: nat.heightMm } : it;
      }),
    }), true);
  }, [updateActivePage]);

  const handleFitToSheet = useCallback((id: string) => {
    updateActivePage((p) => ({ ...p, items: p.items.map((it) => (it.id === id ? fitItemToSheet(it, sheet) : it)) }), true);
  }, [sheet, updateActivePage]);

  const handleFillWidth = useCallback((id: string) => {
    updateActivePage((p) => ({ ...p, items: p.items.map((it) => (it.id === id ? fillItemWidth(it, sheet) : it)) }), true);
  }, [sheet, updateActivePage]);

  const handleSnapItem = useCallback((id: string, target: SnapTarget) => {
    updateActivePage((p) => ({ ...p, items: p.items.map((it) => (it.id === id ? snapItemToTarget(it, target, sheet) : it)) }), true);
  }, [sheet, updateActivePage]);

  const handleRotateItem = useCallback((id: string, deltaDeg: number) => {
    updateActivePage((p) => ({ ...p, items: p.items.map((it) => (it.id === id ? { ...it, rotation: (((it.rotation + deltaDeg) % 360) + 360) % 360 } : it)) }), true);
  }, [updateActivePage]);

  const handleToggleLockItem = useCallback((id: string) => {
    updateActivePage((p) => ({ ...p, items: p.items.map((it) => (it.id === id ? { ...it, locked: !it.locked } : it)) }), true);
  }, [updateActivePage]);

  const handleDuplicateItem = useCallback((id: string) => {
    const source = activePage.items.find((it) => it.id === id);
    if (!source) return;
    const pos = findBestInitialPlacement(source.widthMm, source.heightMm, activePage.items, activePage.usedZones, sheet);
    const clone: SheetItem = { ...source, id: uid('item'), name: `${source.name} copy`, locked: false, xMm: pos.xMm, yMm: pos.yMm };
    updateActivePage((p) => ({ ...p, items: [...p.items, clone] }), true);
    setSelection({ type: 'item', id: clone.id, ids: [clone.id] });
  }, [activePage.items, activePage.usedZones, sheet, updateActivePage]);

  const handleReorderItem = useCallback((id: string, dir: 'up' | 'down' | 'front' | 'back') => {
    updateActivePage((p) => {
      const idx = p.items.findIndex((it) => it.id === id);
      if (idx === -1) return p;
      const next = [...p.items];
      if (dir === 'front') { const [m] = next.splice(idx, 1); next.push(m); }
      else if (dir === 'back') { const [m] = next.splice(idx, 1); next.unshift(m); }
      else {
        const swap = dir === 'up' ? idx + 1 : idx - 1;
        if (swap < 0 || swap >= next.length) return p;
        [next[idx], next[swap]] = [next[swap], next[idx]];
      }
      return { ...p, items: next };
    }, true);
  }, [updateActivePage]);

  const handleDeleteItem = useCallback((id: string) => {
    updateActivePage((p) => ({ ...p, items: p.items.filter((it) => it.id !== id) }), true);
    setSelection((sel) => (sel?.type === 'item' && (sel.id === id || sel.ids?.includes(id)) ? null : sel));
  }, [updateActivePage]);

  const handleClearAllItems = useCallback(() => {
    updateActivePage((p) => ({ ...p, items: [] }), true);
    setSelection(null);
  }, [updateActivePage]);

  const handleAddZone = useCallback((zone: UsedZone) => {
    updateActivePage((p) => ({ ...p, usedZones: [...p.usedZones, zone] }), true);
    setSelection({ type: 'zone', id: zone.id });
  }, [updateActivePage]);

  const handleAddUsedPreset = useCallback((preset: UsedZonePreset) => {
    const zone = createUsedZonePreset(preset, sheet);
    handleAddZone(zone);
    toast(`Marked ${zone.label} as skipped`);
  }, [handleAddZone, sheet, toast]);

  const handleUpdateZone = useCallback((id: string, patch: Partial<UsedZone>) => {
    updateActivePage((p) => ({ ...p, usedZones: p.usedZones.map((z) => (z.id === id ? { ...z, ...patch } : z)) }));
  }, [updateActivePage]);

  const handleDeleteZone = useCallback((id: string) => {
    updateActivePage((p) => ({ ...p, usedZones: p.usedZones.filter((z) => z.id !== id) }), true);
    setSelection((sel) => (sel?.type === 'zone' && sel.id === id ? null : sel));
  }, [updateActivePage]);

  const handleClearZones = useCallback(() => {
    updateActivePage((p) => ({ ...p, usedZones: [] }), true);
    setSelection((sel) => (sel?.type === 'zone' ? null : sel));
  }, [updateActivePage]);

  const handleAddPage = useCallback(() => {
    const np = createEmptyPage(pagesRef.current.length + 1);
    const nextPages = [...pagesRef.current, np];
    setPages(nextPages); setActivePageId(np.id); setSelection(null); pushHistory(nextPages, np.id);
  }, [pushHistory]);

  const handleDuplicatePage = useCallback((id: string) => {
    const src = pagesRef.current.find((p) => p.id === id);
    if (!src) return;
    const clone: SheetPage = { id: uid('page'), name: `${src.name} copy`, items: src.items.map((it) => ({ ...it, id: uid('item') })), usedZones: src.usedZones.map((z) => ({ ...z, id: uid('zone') })) };
    const nextPages = [...pagesRef.current, clone];
    setPages(nextPages); setActivePageId(clone.id); setSelection(null); pushHistory(nextPages, clone.id);
  }, [pushHistory]);

  const handleDeletePage = useCallback((id: string) => {
    if (pagesRef.current.length <= 1) return;
    const nextPages = pagesRef.current.filter((p) => p.id !== id);
    const nextActiveId = activePageIdRef.current === id ? nextPages[0].id : activePageIdRef.current;
    setPages(nextPages); setActivePageId(nextActiveId); setSelection(null); pushHistory(nextPages, nextActiveId);
  }, [pushHistory]);

  const handleRenameItem = useCallback((id: string, name: string) => handleUpdateItem(id, { name }, true), [handleUpdateItem]);

  const handleMoveItemOrder = useCallback((dragId: string, targetId: string) => {
    updateActivePage((p) => {
      const f = p.items.findIndex((it) => it.id === dragId);
      const t = p.items.findIndex((it) => it.id === targetId);
      if (f === -1 || t === -1 || f === t) return p;
      const next = [...p.items];
      const [m] = next.splice(f, 1);
      next.splice(t, 0, m);
      return { ...p, items: next };
    }, true);
  }, [updateActivePage]);

  const handleRenamePage = useCallback((id: string, name: string) => {
    const nextPages = pagesRef.current.map((p) => (p.id === id ? { ...p, name } : p));
    setPages(nextPages);
    pushHistory(nextPages, activePageIdRef.current);
  }, [pushHistory]);

  const allPresets = useMemo(() => [...BUILT_IN_PRESETS, ...customPresets], [customPresets]);

  const handleApplyPreset = useCallback((preset: SheetPresetTemplate) => {
    setSheet({ ...preset.sheet });
    if (preset.guides) setGuides((prev) => ({ ...prev, ...preset.guides }));
    const newZones: UsedZone[] = preset.usedZones.map((z) => ({ ...z, id: uid('zone') }));
    if (preset.gridCount && activePage.items.length > 0) {
      const res = applyGridPreset(preset.gridCount, activePage.items, null, preset.sheet);
      updateActivePage((p) => ({ ...p, items: res.items, usedZones: newZones }), true);
    } else {
      updateActivePage((p) => ({ ...p, usedZones: newZones }), true);
    }
    toast(`Applied preset: ${preset.name}`);
  }, [activePage.items, toast, updateActivePage]);

  const handleSavePreset = useCallback((name: string) => {
    const next = [...customPresets, { id: uid('preset'), name, sheet: { ...sheet }, guides: { ...guides }, usedZones: usedZones.map(({ label, xMm, yMm, widthMm, heightMm }) => ({ label, xMm, yMm, widthMm, heightMm })) }];
    setCustomPresets(next);
    saveCustomPresets(next);
    toast(`Saved preset: ${name}`);
  }, [customPresets, guides, sheet, toast, usedZones]);

  const handleDeletePreset = useCallback((id: string) => {
    const next = customPresets.filter((p) => p.id !== id);
    setCustomPresets(next);
    saveCustomPresets(next);
    toast('Deleted preset');
  }, [customPresets, toast]);

  const selectedIds = useMemo(() => getSelectedItemIds(selection), [selection]);

  const handleGroupAlign = useCallback((mode: GroupAlignMode) => updateActivePage((p) => ({ ...p, items: alignItemsGroup(p.items, selectedIds, mode) }), true), [selectedIds, updateActivePage]);
  const handleGroupDistribute = useCallback((axis: 'horizontal' | 'vertical') => updateActivePage((p) => ({ ...p, items: distributeItemsGroup(p.items, selectedIds, axis) }), true), [selectedIds, updateActivePage]);
  const handleGroupRotate = useCallback((deltaDeg: number) => {
    const idSet = new Set(selectedIds);
    updateActivePage((p) => ({ ...p, items: p.items.map((it) => (idSet.has(it.id) && !it.locked ? { ...it, rotation: (((it.rotation + deltaDeg) % 360) + 360) % 360 } : it)) }), true);
  }, [selectedIds, updateActivePage]);
  const handleGroupToggleLock = useCallback((locked: boolean) => {
    const idSet = new Set(selectedIds);
    updateActivePage((p) => ({ ...p, items: p.items.map((it) => (idSet.has(it.id) ? { ...it, locked } : it)) }), true);
  }, [selectedIds, updateActivePage]);
  const handleGroupDuplicate = useCallback(() => {
    const idSet = new Set(selectedIds);
    const clones = activePage.items.filter((it) => idSet.has(it.id)).map((it) => ({ ...it, id: uid('item'), name: `${it.name} copy`, locked: false, xMm: round1(it.xMm + 6), yMm: round1(it.yMm + 6) }));
    if (clones.length === 0) return;
    updateActivePage((p) => ({ ...p, items: [...p.items, ...clones] }), true);
    setSelection({ type: 'item', id: clones[0].id, ids: clones.map((c) => c.id) });
  }, [activePage.items, selectedIds, updateActivePage]);
  const handleGroupDelete = useCallback(() => {
    const idSet = new Set(selectedIds);
    updateActivePage((p) => ({ ...p, items: p.items.filter((it) => !idSet.has(it.id)) }), true);
    setSelection(null);
  }, [selectedIds, updateActivePage]);

  const handleConfirmPdfImport = useCallback((opts: { mode: PdfPlacementMode; selectedPageIndices: number[]; autoTrim: boolean; addPageNumbers: boolean }) => {
    if (!pendingPdf) return;
    const baseName = pendingPdf.fileName.replace(/\.pdf$/i, '');
    const curPage = pagesRef.current.find((p) => p.id === activePageIdRef.current) ?? pagesRef.current[0];
    const maxW = Math.max(10, sheet.widthMm - sheet.marginMm * 2);
    const maxH = Math.max(10, sheet.heightMm - sheet.marginMm * 2);
    const labelReserveH = opts.addPageNumbers ? 6 : 0;

    const makePageItem = (idx: number): SheetItem => {
      const p = pendingPdf.pages[idx];
      const useTrim = opts.autoTrim && p.media.hasTrimmedDiff;
      let w = useTrim ? p.media.trimmedWidthMm : p.media.naturalWidthMm;
      let h = useTrim ? p.media.trimmedHeightMm : p.media.naturalHeightMm;
      const fit = Math.min(1, maxW / Math.max(w, 0.1), Math.max(10, maxH - labelReserveH) / Math.max(h, 0.1));
      w = round1(w * fit); h = round1(h * fit);
      return { id: uid('item'), kind: 'pdf', name: p.name, sourcePdf: baseName, pageNumber: p.pageNumber, xMm: sheet.marginMm, yMm: sheet.marginMm, widthMm: w, heightMm: h, rotation: 0, lockAspect: true, opacity: 1, autoTrim: useTrim, media: p.media };
    };

    const attachPageNumbers = (list: SheetItem[]): SheetItem[] => {
      if (!opts.addPageNumbers) return list;
      const out: SheetItem[] = [];
      for (const it of list) {
        out.push(it);
        if (it.kind === 'pdf' && it.pageNumber !== undefined) {
          out.push({ id: uid('text'), kind: 'text', name: `p.${it.pageNumber} tag`, xMm: round1(it.xMm), yMm: round1(Math.min(sheet.heightMm - 5, it.yMm + it.heightMm + 1)), widthMm: 22, heightMm: 5, rotation: 0, lockAspect: false, opacity: 0.78, text: `p.${it.pageNumber}`, fontSizePt: 8, fontWeight: 'normal', color: '#404040', textAlign: 'left' });
        }
      }
      return out;
    };

    const built = opts.selectedPageIndices.map(makePageItem);
    setPendingPdf(null);

    if (opts.mode === 'layers') {
      const placed = built.map((it, idx) => ({ ...it, xMm: round1(sheet.marginMm + (idx % 6) * 5), yMm: round1(sheet.marginMm + (idx % 6) * 5) }));
      updateActivePage((p) => ({ ...p, items: [...p.items, ...attachPageNumbers(placed)] }), true);
      toast(`Added ${built.length} pages as layers`);
      return;
    }
    if (opts.mode === 'separate-sheets') {
      const newPages: SheetPage[] = built.map((it) => ({ id: uid('page'), name: `p.${it.pageNumber ?? 1}`, items: attachPageNumbers([snapItemToTarget(it, 'tl', sheet)]), usedZones: [] }));
      const basePages = pagesRef.current.length === 1 && curPage.items.length === 0 && curPage.usedZones.length === 0 ? newPages : [...pagesRef.current, ...newPages];
      setPages(basePages); setActivePageId(newPages[0].id); setSelection(null); pushHistory(basePages, newPages[0].id);
      toast(`Placed ${built.length} pages on separate sheets`);
      return;
    }
    const packed = packItemsAcrossSheets([...curPage.items, ...built], curPage.usedZones, sheet);
    const updatedCur: SheetPage = { ...curPage, items: attachPageNumbers(packed[0].items), usedZones: packed[0].usedZones };
    const extras: SheetPage[] = packed.slice(1).map((sp, i) => ({ id: uid('page'), name: `Sheet ${pagesRef.current.length + i + 1}`, items: attachPageNumbers(sp.items), usedZones: sp.usedZones }));
    const nextPages = pagesRef.current.map((p) => (p.id === curPage.id ? updatedCur : p)).concat(extras);
    setPages(nextPages); setActivePageId(updatedCur.id); setSelection(null); pushHistory(nextPages, updatedCur.id);
    toast(`Auto-aligned ${built.length} pages across ${packed.length} sheet${packed.length > 1 ? 's' : ''}`);
  }, [pendingPdf, pushHistory, sheet, toast, updateActivePage]);

  const handleSplitItemsToSheets = useCallback(() => {
    const mediaItems = activePage.items.filter((it) => it.kind === 'pdf' || it.kind === 'image');
    if (mediaItems.length < 2) return;
    const newPages: SheetPage[] = mediaItems.map((it, idx) => ({ id: uid('page'), name: it.pageNumber !== undefined ? `p.${it.pageNumber}` : `Sheet ${idx + 1}`, items: [snapItemToTarget({ ...it }, 'tl', sheet)], usedZones: [] }));
    const nextPages = [...pagesRef.current.filter((p) => p.id !== activePage.id), ...newPages];
    setPages(nextPages); setActivePageId(newPages[0].id); setSelection(null); pushHistory(nextPages, newPages[0].id);
    toast(`Split ${mediaItems.length} layers onto separate sheets`);
  }, [activePage, pushHistory, sheet, toast]);

  const handleAutoAlignAcrossSheets = useCallback(() => {
    if (activePage.items.length < 2) return;
    const packed = packItemsAcrossSheets(activePage.items, activePage.usedZones, sheet);
    const updatedCur: SheetPage = { ...activePage, items: packed[0].items, usedZones: packed[0].usedZones };
    const extras: SheetPage[] = packed.slice(1).map((sp, i) => ({ id: uid('page'), name: `Sheet ${pagesRef.current.length + i + 1}`, items: sp.items, usedZones: sp.usedZones }));
    const nextPages = pagesRef.current.map((p) => (p.id === activePage.id ? updatedCur : p)).concat(extras);
    setPages(nextPages); setActivePageId(updatedCur.id); setSelection(null); pushHistory(nextPages, updatedCur.id);
    toast(`Aligned across ${packed.length} sheet(s) by size & page order`);
  }, [activePage, pushHistory, sheet, toast]);

  const handleApplyGrid = useCallback((count: 2 | 4 | 6) => {
    const selId = selection?.type === 'item' ? selection.id : null;
    const res = applyGridPreset(count, activePage.items, selId, sheet);
    updateActivePage((p) => ({ ...p, items: res.items }), true);
    toast(res.note);
  }, [activePage.items, selection, sheet, toast, updateActivePage]);

  const handleAutoPack = useCallback(() => {
    const res = autoPackItems(activePage.items, activePage.usedZones, sheet);
    updateActivePage((p) => ({ ...p, items: res.items }), true);
    toast(res.unplacedCount > 0 ? `Packed ${res.packedCount}. ${res.unplacedCount} didn't fit.` : `Auto-packed ${res.packedCount} item(s)`, res.unplacedCount > 0 ? 'error' : 'neutral');
  }, [activePage.items, activePage.usedZones, sheet, toast, updateActivePage]);

  const handleExportPdf = useCallback(async () => {
    if (totalItems === 0) return;
    setIsExporting(true);
    try {
      const bytes = await exportSheetsToPdf(sheet, pagesRef.current, guides, { settings });
      triggerPdfDownload(bytes, `sheetalign-${sheet.preset}-${new Date().toISOString().slice(0, 10)}.pdf`);
      toast('Vector PDF exported — print at 100% / Actual size');
    } catch (err) {
      console.error(err);
      toast('Failed to generate PDF.', 'error');
    } finally {
      setIsExporting(false);
    }
  }, [guides, settings, sheet, toast, totalItems]);

  const handleExportImage = useCallback(async (format: 'png' | 'jpeg', dpi: number) => {
    try {
      const idx = Math.max(0, pagesRef.current.findIndex((p) => p.id === activePageIdRef.current));
      const blob = await exportPageToImage(sheet, activePage, idx, pagesRef.current.length, guides, settings, format, dpi);
      triggerBlobDownload(blob, `sheetalign-${sheet.preset}-${dpi}dpi.${format === 'jpeg' ? 'jpg' : 'png'}`);
      toast(`Exported ${format.toUpperCase()} at ${dpi} DPI`);
    } catch {
      toast('Image export failed.', 'error');
    }
  }, [activePage, guides, settings, sheet, toast]);

  const handleSaveProject = useCallback(() => {
    const pdfKeys = pagesRef.current.flatMap((p) => p.items.map((it) => it.media?.pdfKey).filter((k): k is string => Boolean(k)));
    const embeddedPdfs = exportPdfSourcesBase64(pdfKeys);
    const payload: LayoutProjectFile = {
      format: 'sheetalign-layout',
      version: 4,
      savedAt: new Date().toISOString(),
      sheet,
      guides,
      pages: pagesRef.current,
      embeddedPdfs,
    };
    triggerJsonDownload(payload, `sheetalign-layout-${new Date().toISOString().slice(0, 10)}.json`);
    toast(embeddedPdfs ? 'Layout saved (vector PDFs embedded)' : 'Layout template saved');
  }, [guides, sheet, toast]);

  const handleLoadProject = useCallback(async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as Partial<LayoutProjectFile>;
      if (data.format !== 'sheetalign-layout' || !Array.isArray(data.pages) || data.pages.length === 0) { toast('Invalid layout file.', 'error'); return; }
      importPdfSourcesBase64(data.embeddedPdfs);
      if (data.sheet) setSheet({ ...DEFAULT_SHEET, ...data.sheet });
      if (data.guides) setGuides({ ...DEFAULT_GUIDES, ...data.guides });
      setPages(data.pages); setActivePageId(data.pages[0].id); setSelection(null); pushHistory(data.pages, data.pages[0].id);
      toast(`Loaded ${data.pages.length} sheet(s)${data.embeddedPdfs ? ' with vector PDFs' : ''}`);
    } catch {
      toast('Could not open layout file.', 'error');
    }
  }, [pushHistory, toast]);

  const handleSaveSnippet = useCallback((item: SheetItem) => {
    const text = (item.text ?? '').trim();
    if (!text) return;
    const name = text.replace(/\s+/g, ' ').slice(0, 26);
    const sn: SavedSnippet = {
      id: uid('snip'),
      name: name.length < text.length ? `${name}…` : name,
      text: item.text ?? text,
      fontFamily: item.fontFamily,
      fontSizePt: item.fontSizePt,
      fontWeight: item.fontWeight,
      paddingMm: item.paddingMm,
      fillColor: item.fillColor,
    };
    setSavedSnippets((prev) => {
      const next = [sn, ...prev].slice(0, 20);
      persistSavedSnippets(next);
      return next;
    });
    toast(`Saved snippet "${sn.name}"`);
  }, [toast]);

  const handlePlaceSnippet = useCallback((sn: SavedSnippet) => {
    const maxW = Math.max(40, sheet.widthMm - sheet.marginMm * 2);
    const sized = estimateTextBoxSizeMm(sn.text, sn.fontSizePt ?? 11, 1.35, sn.paddingMm ?? 1.5, Math.min(140, maxW), {
      family: sn.fontFamily,
      bold: sn.fontWeight === 'bold',
      minWidthMm: 45,
      minHeightMm: 12,
    });
    const pos = findBestInitialPlacement(sized.widthMm, sized.heightMm, activePage.items, activePage.usedZones, sheet);
    handleAddEditorItem({
      id: uid('text'),
      kind: 'text',
      name: sn.name,
      xMm: pos.xMm,
      yMm: pos.yMm,
      widthMm: sized.widthMm,
      heightMm: sized.heightMm,
      rotation: 0,
      lockAspect: false,
      opacity: 1,
      text: sn.text,
      fontFamily: sn.fontFamily ?? 'sans',
      fontSizePt: sn.fontSizePt ?? 11,
      fontWeight: sn.fontWeight ?? 'normal',
      lineHeight: 1.35,
      paddingMm: sn.paddingMm ?? 1.5,
      fillColor: sn.fillColor,
      color: '#111111',
      textAlign: 'left',
    });
  }, [activePage.items, activePage.usedZones, handleAddEditorItem, sheet]);

  const handleDeleteSnippet = useCallback((id: string) => {
    setSavedSnippets((prev) => {
      const next = prev.filter((s) => s.id !== id);
      persistSavedSnippets(next);
      return next;
    });
  }, []);

  const handleGenerateCalibrationSheet = useCallback(() => {
    const calPage: SheetPage = {
      id: uid('page'),
      name: 'Calibration',
      items: createCalibrationSheetItems(sheet),
      usedZones: [],
    };
    const nextPages = [...pagesRef.current, calPage];
    setPages(nextPages);
    setActivePageId(calPage.id);
    setSelection(null);
    pushHistory(nextPages, calPage.id);
    toast('Calibration sheet added — print at 100% and measure with a ruler');
  }, [pushHistory, sheet, toast]);

  const handleGenerateMailMerge = useCallback((newPages: SheetPage[]) => {
    if (newPages.length === 0) return;
    const nextPages = [...pagesRef.current, ...newPages];
    setPages(nextPages);
    setActivePageId(newPages[0].id);
    setSelection(null);
    pushHistory(nextPages, newPages[0].id);
    toast(`Generated ${newPages.length} label sheet${newPages.length === 1 ? '' : 's'}`);
  }, [pushHistory, toast]);

  const handleNativePrint = useCallback((opts: { printerName: string; copies: number; scalePct: number; grayscale: boolean; pageRanges: string }) => {
    setIsPrinting(true);
    if (!sendNativeMessage({ type: 'nativePrint', ...opts, widthMm: sheet.widthMm, heightMm: sheet.heightMm, orientation: sheet.orientation })) {
      setIsPrinting(false);
      window.print();
    }
  }, [sheet.heightMm, sheet.orientation, sheet.widthMm]);

  useEffect(() => {
    if (!isNativeDesktop()) return;
    const unsub = subscribeNativeMessages({
      onPrinters: (payload) => {
        setPrinters(payload.printers);
        setDefaultPrinter(payload.defaultPrinter);
        setHasVirtualPrinter(payload.hasVirtualPrinter);
        if (payload.virtualPrinterStatus) setVirtualPrinterStatus(payload.virtualPrinterStatus);
      },
      onPrintResult: (res) => {
        setIsPrinting(false);
        if (res.ok) { setPrintOpen(false); toast(res.message); } else toast(res.message, 'error');
      },
      onTestJobResult: (res) => toast(res.message, res.ok ? 'neutral' : 'error'),
      onOpenFile: (file) => { toast(`Received: ${file.name}`); void handleUploadFiles([file]); },
    });
    if (!readySentRef.current) { readySentRef.current = true; sendNativeMessage({ type: 'ready' }); }
    return unsub;
  }, [handleUploadFiles, toast]);

  // Global keyboard shortcuts (including Ctrl+K, Space preview, tool hotkeys)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
        return;
      }

      if (e.key === 'Escape') {
        setActiveTool('select'); setPreviewMode(false); setHelpOpen(false); setPrintOpen(false);
        setCodeModalOpen(false); setCommandOpen(false); setSettingsOpen(false); setHistoryOpen(false);
        setPendingPdf(null); setContextMenu(null);
        return;
      }

      if (typing) return;

      if (e.key === ' ') { e.preventDefault(); setPreviewMode((v) => !v); return; }
      if (e.key === '?') { setHelpOpen((v) => !v); return; }
      if (e.key.toLowerCase() === 'v') { setActiveTool('select'); return; }
      if (e.key.toLowerCase() === 'w') { setActiveTool('whiteout'); return; }
      if (e.key.toLowerCase() === 'p') { setActiveTool('pen'); return; }
      if (e.key.toLowerCase() === 'h') { setActiveTool('highlighter'); return; }
      if (e.key.toLowerCase() === 'l') { setActiveTool('line'); return; }
      if (e.key.toLowerCase() === 'a' && !e.ctrlKey) { setActiveTool('arrow'); return; }
      if (e.key.toLowerCase() === 'o') { setActiveTool('ellipse'); return; }
      if (e.key.toLowerCase() === 'u') { setActiveTool('used-zone'); return; }
      if (e.key.toLowerCase() === 't') { handleAddText(); return; }
      if (e.key.toLowerCase() === 'q') { setCodeModalOpen(true); return; }

      if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); fitZoom(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) handleRedo(); else handleUndo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); handleRedo(); return; }

      if (!selection) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selection.type === 'item') { e.preventDefault(); handleDuplicateItem(selection.id); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (selection.type === 'item') {
          if (selectedIds.length > 1) handleGroupDelete();
          else handleDeleteItem(selection.id);
        } else handleDeleteZone(selection.id);
        return;
      }
      if (e.key.toLowerCase() === 'r' && selection.type === 'item') { e.preventDefault(); handleRotateItem(selection.id, 90); return; }

      const step = e.shiftKey ? 5 : 1;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        if (selection.type === 'item') {
          const ids = new Set(selectedIds);
          updateActivePage((p) => ({ ...p, items: p.items.map((it) => (ids.has(it.id) && !it.locked ? { ...it, xMm: round1(it.xMm + dx), yMm: round1(it.yMm + dy) } : it)) }));
        } else {
          updateActivePage((p) => ({ ...p, usedZones: p.usedZones.map((z) => (z.id === selection.id ? { ...z, xMm: round1(z.xMm + dx), yMm: round1(z.yMm + dy) } : z)) }));
        }
        scheduleHistoryCommit(380);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fitZoom, handleAddText, handleDeleteItem, handleDeleteZone, handleDuplicateItem, handleGroupDelete, handleRedo, handleRotateItem, handleUndo, scheduleHistoryCommit, selectedIds, selection, updateActivePage]);

  // Command palette actions (Ctrl+K)
  const commands: CommandItem[] = useMemo(() => [
    { id: 'grid2', label: 'Apply 2-Up Grid', group: 'Layout', run: () => handleApplyGrid(2) },
    { id: 'grid4', label: 'Apply 4-Up Grid', group: 'Layout', run: () => handleApplyGrid(4) },
    { id: 'grid6', label: 'Apply 6-Up Grid (Orientation-Safe)', group: 'Layout', run: () => handleApplyGrid(6) },
    { id: 'autopack', label: 'Auto-Pack Active Sheet', group: 'Layout', run: handleAutoPack },
    { id: 'used-top', label: 'Block Top Half (Reused Paper)', group: 'Paper', run: () => handleAddUsedPreset('top-half') },
    { id: 'used-bot', label: 'Block Bottom Half (Reused Paper)', group: 'Paper', run: () => handleAddUsedPreset('bottom-half') },
    { id: 'whiteout', label: 'Whiteout / Cover Box Tool', group: 'PDF Editor', shortcut: 'W', run: () => setActiveTool('whiteout') },
    { id: 'pen', label: 'Freehand Pen Tool', group: 'PDF Editor', shortcut: 'P', run: () => setActiveTool('pen') },
    { id: 'highlight', label: 'Highlighter Tool', group: 'PDF Editor', shortcut: 'H', run: () => setActiveTool('highlighter') },
    { id: 'qr', label: 'Insert QR Code / Barcode', group: 'PDF Editor', shortcut: 'Q', run: () => setCodeModalOpen(true) },
    { id: 'mail-merge', label: 'Bulk Labels from CSV / Excel (Mail Merge)', group: 'PDF Editor', run: () => setMailMergeOpen(true) },
    { id: 'calibration', label: 'Generate 100 mm Calibration Test Sheet', group: 'Paper', run: handleGenerateCalibrationSheet },
    { id: 'text', label: 'Add Text Note', group: 'PDF Editor', shortcut: 'T', run: handleAddText },
    { id: 'stamp-paid', label: 'Stamp: PAID', group: 'Stamps', run: () => handleAddStamp('PAID') },
    { id: 'stamp-fragile', label: 'Stamp: FRAGILE', group: 'Stamps', run: () => handleAddStamp('FRAGILE') },
    { id: 'stamp-cod', label: 'Stamp: COD', group: 'Stamps', run: () => handleAddStamp('COD') },
    { id: 'preview', label: 'Toggle Print Preview', group: 'View', shortcut: 'Space', run: () => setPreviewMode((v) => !v) },
    { id: 'theme', label: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`, group: 'View', run: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')) },
    { id: 'export-pdf', label: 'Export Vector PDF', group: 'Output', run: handleExportPdf },
    { id: 'export-png', label: 'Export Active Sheet as 300 DPI PNG', group: 'Output', run: () => handleExportImage('png', 300) },
    { id: 'print', label: 'Open Print Modal', group: 'Output', run: () => { if (totalItems > 0) setPrintOpen(true); } },
    { id: 'settings', label: 'Open Studio Settings (Calibration, Units, Watermark)', group: 'System', run: () => setSettingsOpen(true) },
    { id: 'history', label: 'Open Recent Jobs History', group: 'System', run: () => setHistoryOpen(true) },
    { id: 'help', label: 'Open Quick Guide & Shortcuts', group: 'System', shortcut: '?', run: () => setHelpOpen(true) },
  ], [handleAddStamp, handleAddText, handleAddUsedPreset, handleApplyGrid, handleAutoPack, handleExportImage, handleExportPdf, handleGenerateCalibrationSheet, theme, totalItems]);

  const selectedItem = selection?.type === 'item' && selectedIds.length === 1 ? items.find((it) => it.id === selectedIds[0]) ?? null : null;
  const selectedZone = selection?.type === 'zone' ? usedZones.find((z) => z.id === selection.id) ?? null : null;
  const contextItem = contextMenu ? items.find((it) => it.id === contextMenu.itemId) ?? null : null;
  const activePageIdx = Math.max(0, pages.findIndex((p) => p.id === activePageId));
  const pxPerMm = BASE_PX_PER_MM * zoom * settings.screenDpiScale;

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
        previewMode={previewMode}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onTogglePreview={() => setPreviewMode((v) => !v)}
        onToggleLeft={() => setLeftOpen((v) => !v)}
        onToggleRight={() => setRightOpen((v) => !v)}
        onUploadFiles={handleUploadFiles}
        onLoadProject={handleLoadProject}
        onSaveProject={handleSaveProject}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onZoomChange={setZoom}
        onFitZoom={fitZoom}
        onExportPdf={handleExportPdf}
        onPrint={() => { if (totalItems > 0) setPrintOpen(true); }}
        onOpenCommands={() => setCommandOpen(true)}
        onOpenHistory={() => setHistoryOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <ToolRail
          activeTool={activeTool}
          savedAssets={savedAssets}
          savedSnippets={savedSnippets}
          onSelectTool={(t) => { setActiveTool(t); setPreviewMode(false); }}
          onAddText={handleAddText}
          onAddStamp={handleAddStamp}
          onOpenCodeModal={() => setCodeModalOpen(true)}
          onOpenMailMerge={() => setMailMergeOpen(true)}
          onPlaceSavedAsset={handlePlaceSavedAsset}
          onUploadSavedAsset={handleUploadSavedAsset}
          onDeleteSavedAsset={handleDeleteSavedAsset}
          onPlaceSnippet={handlePlaceSnippet}
          onDeleteSnippet={handleDeleteSnippet}
        />

        {leftOpen && (
          <LeftSidebar
            sheet={sheet}
            guides={guides}
            items={items}
            usedZones={usedZones}
            selection={selection}
            isDrawingZone={activeTool === 'used-zone'}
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
            onToggleDrawZone={() => setActiveTool((t) => (t === 'used-zone' ? 'select' : 'used-zone'))}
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
        )}

        <CanvasStage
          pageKey={activePage.id}
          pageIndex={activePageIdx}
          pageCount={pages.length}
          sheet={sheet}
          guides={guides}
          settings={settings}
          items={items}
          usedZones={usedZones}
          selection={selection}
          zoom={zoom}
          activeTool={activeTool}
          previewMode={previewMode}
          onSelect={setSelection}
          onItemsLiveChange={(nextItems) => updateActivePage((p) => ({ ...p, items: nextItems }))}
          onZonesLiveChange={(nextZones) => updateActivePage((p) => ({ ...p, usedZones: nextZones }))}
          onCommitHistory={commitCurrentToHistory}
          onAddZone={handleAddZone}
          onAddEditorItem={handleAddEditorItem}
          onExitTool={() => setActiveTool('select')}
          onUpdateItemText={(id, text) => handleUpdateItem(id, { text }, false)}
          onUpdateItemPatch={handleUpdateItem}
          onAutoFitTextHeight={handleAutoFitTextHeight}
          autoEditItemId={autoEditItemId}
          onAutoEditConsumed={() => setAutoEditItemId(null)}
          onToggleTrim={handleToggleAutoTrim}
          onToggleBw={(id, en) => handleToggleBwMode(id, en)}
          onRotateItem={handleRotateItem}
          onToggleLock={handleToggleLockItem}
          onDuplicateItem={handleDuplicateItem}
          onDeleteItem={handleDeleteItem}
          onContextMenuItem={(itemId, x, y) => setContextMenu({ itemId, x, y })}
          onUploadFiles={handleUploadFiles}
          onZoomChange={setZoom}
          stageRef={stageRef}
          pxPerMm={pxPerMm}
        />

        {rightOpen && (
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
            onAutoFitTextHeight={handleAutoFitTextHeight}
            onSaveSnippet={handleSaveSnippet}
          />
        )}
      </div>

      <SheetTabsBar
        pages={pages}
        activePageId={activePageId}
        onSelectPage={(id) => { setActivePageId(id); setSelection(null); }}
        onRenamePage={handleRenamePage}
        onAddPage={handleAddPage}
        onDuplicatePage={handleDuplicatePage}
        onDeletePage={handleDeletePage}
      />

      {/* First-run compact onboarding banner */}
      {showOnboarding && (
        <div className="app-chrome fixed bottom-12 left-1/2 -translate-x-1/2 z-40 max-w-sm sa-panel border rounded-lg shadow-2xl p-3.5 text-[11px] space-y-2 anim-modal">
          <div className="font-semibold text-[12px]">Welcome to SheetAlign</div>
          <p className="text-[var(--text-muted)] leading-relaxed">
            1. Drop PDFs or images onto the sheet.<br />
            2. Use the left tool rail to whiteout, draw, stamp, or add QR codes.<br />
            3. Press <kbd className="font-mono text-[9.5px] px-1 rounded sa-subtle border">Ctrl+K</kbd> for quick commands or <kbd className="font-mono text-[9.5px] px-1 rounded sa-subtle border">Space</kbd> for Print Preview.
          </p>
          <button
            type="button"
            onClick={() => {
              setShowOnboarding(false);
              setSettings((s) => ({ ...s, onboardingDone: true }));
            }}
            className="sa-btn-primary h-7 px-3 text-[10.5px]"
          >
            Got it
          </button>
        </div>
      )}

      <ContextMenu
        menu={contextMenu}
        item={contextItem}
        onClose={() => setContextMenu(null)}
        onDuplicate={handleDuplicateItem}
        onToggleTrim={handleToggleAutoTrim}
        onToggleBw={(id, en) => handleToggleBwMode(id, en)}
        onRotate={handleRotateItem}
        onToggleLock={handleToggleLockItem}
        onBringFront={(id) => handleReorderItem(id, 'front')}
        onSendBack={(id) => handleReorderItem(id, 'back')}
        onSnapTL={(id) => handleSnapItem(id, 'tl')}
        onDelete={handleDeleteItem}
      />

      <CommandPalette open={commandOpen} commands={commands} onClose={() => setCommandOpen(false)} />
      <CodeGeneratorModal open={codeModalOpen} onClose={() => setCodeModalOpen(false)} onInsert={handleInsertCode} />
      <MailMergeModal open={mailMergeOpen} sheet={sheet} nextSheetNumber={pages.length + 1} onGenerate={handleGenerateMailMerge} onClose={() => setMailMergeOpen(false)} />
      <SettingsModal open={settingsOpen} settings={settings} sheetsSaved={sheetsSaved} onChange={(patch) => setSettings((s) => ({ ...s, ...patch }))} onGenerateCalibrationSheet={handleGenerateCalibrationSheet} onClose={() => setSettingsOpen(false)} />
      <JobHistoryDrawer open={historyOpen} jobs={jobHistory} onClose={() => setHistoryOpen(false)} onClear={() => setJobHistory([])} />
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
        activePageIndex={activePageIdx}
        printers={printers}
        defaultPrinter={defaultPrinter}
        hasVirtualPrinter={hasVirtualPrinter}
        virtualPrinterStatus={virtualPrinterStatus}
        isPrinting={isPrinting}
        onRefreshPrinters={() => sendNativeMessage({ type: 'getPrinters' })}
        onSendTestJob={() => sendNativeMessage({ type: 'sendTestJob' })}
        onExportImage={handleExportImage}
        onNativePrint={handleNativePrint}
        onSystemPrint={() => (isNativeDesktop() ? sendNativeMessage({ type: 'systemPrint' }) : window.print())}
        onClose={() => setPrintOpen(false)}
      />

      <PrintSheet sheet={sheet} pages={pages} guides={guides} settings={settings} />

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
