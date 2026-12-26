import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bold,
  Contrast,
  Copy,
  Crop,
  Italic,
  Lock,
  Minus,
  Plus,
  RotateCw,
  Trash2,
  Underline,
  Upload,
} from 'lucide-react';
import {
  AppSettings,
  EditorTool,
  GuideSettings,
  NormPoint,
  Selection,
  SheetConfig,
  SheetItem,
  SnapLine,
  UsedZone,
} from '../types';
import {
  clamp,
  getActiveDataUrl,
  getCropClipPath,
  getItemAABB,
  getSelectedItemIds,
  isItemSelected,
  PT_TO_MM,
  rectsOverlap,
  round1,
  uid,
} from '../lib/units';
import { computeMagneticSnap } from '../lib/layout';
import { estimateTextBoxSizeMm, getCssFontFamily, isTextOverflowing } from '../lib/text';
import { DrawItemSvg } from './PrintSheet';

type HandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface DragState {
  mode:
    | 'move-item'
    | 'resize-item'
    | 'rotate-item'
    | 'move-zone'
    | 'resize-zone'
    | 'draw-zone'
    | 'draw-whiteout'
    | 'draw-shape'
    | 'marquee';
  id?: string;
  handle?: HandleDir;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  origRot: number;
  groupOrigins?: Map<string, { xMm: number; yMm: number }>;
  rawPoints?: Array<{ x: number; y: number }>;
  centerClientX?: number;
  centerClientY?: number;
  moved: boolean;
}

interface CanvasStageProps {
  pageKey: string;
  pageIndex: number;
  pageCount: number;
  sheet: SheetConfig;
  guides: GuideSettings;
  settings: AppSettings;
  items: SheetItem[];
  usedZones: UsedZone[];
  selection: Selection | null;
  zoom: number;
  activeTool: EditorTool;
  previewMode: boolean;
  onSelect: (sel: Selection | null) => void;
  onItemsLiveChange: (items: SheetItem[]) => void;
  onZonesLiveChange: (zones: UsedZone[]) => void;
  onCommitHistory: () => void;
  onAddZone: (zone: UsedZone) => void;
  onAddEditorItem: (item: SheetItem) => void;
  onExitTool: () => void;
  onUpdateItemText: (id: string, text: string) => void;
  onUpdateItemPatch?: (id: string, patch: Partial<SheetItem>, recordHistory?: boolean) => void;
  onAutoFitTextHeight?: (id: string) => void;
  autoEditItemId?: string | null;
  onAutoEditConsumed?: () => void;
  onToggleTrim: (id: string, enabled: boolean) => void;
  onToggleBw: (id: string, enabled: boolean) => void;
  onRotateItem: (id: string, delta: number) => void;
  onToggleLock: (id: string) => void;
  onDuplicateItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onContextMenuItem: (itemId: string, x: number, y: number) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onZoomChange: (zoom: number) => void;
  stageRef: React.RefObject<HTMLDivElement | null>;
  pxPerMm: number;
}

const RULER_SIZE = 22;

const HANDLES: Array<{ dir: HandleDir; style: React.CSSProperties; cursor: string }> = [
  { dir: 'nw', style: { top: -5, left: -5 }, cursor: 'nwse-resize' },
  { dir: 'n', style: { top: -5, left: '50%', transform: 'translateX(-50%)' }, cursor: 'ns-resize' },
  { dir: 'ne', style: { top: -5, right: -5 }, cursor: 'nesw-resize' },
  { dir: 'e', style: { top: '50%', right: -5, transform: 'translateY(-50%)' }, cursor: 'ew-resize' },
  { dir: 'se', style: { bottom: -5, right: -5 }, cursor: 'nwse-resize' },
  { dir: 's', style: { bottom: -5, left: '50%', transform: 'translateX(-50%)' }, cursor: 'ns-resize' },
  { dir: 'sw', style: { bottom: -5, left: -5 }, cursor: 'nesw-resize' },
  { dir: 'w', style: { top: '50%', left: -5, transform: 'translateY(-50%)' }, cursor: 'ew-resize' },
];

export const CanvasStage: React.FC<CanvasStageProps> = ({
  pageKey,
  pageIndex,
  pageCount,
  sheet,
  guides,
  settings,
  items,
  usedZones,
  selection,
  zoom,
  activeTool,
  previewMode,
  onSelect,
  onItemsLiveChange,
  onZonesLiveChange,
  onCommitHistory,
  onAddZone,
  onAddEditorItem,
  onExitTool,
  onUpdateItemText,
  onUpdateItemPatch,
  onAutoFitTextHeight,
  autoEditItemId,
  onAutoEditConsumed,
  onToggleTrim,
  onToggleBw,
  onRotateItem,
  onToggleLock,
  onDuplicateItem,
  onDeleteItem,
  onContextMenuItem,
  onUploadFiles,
  onZoomChange,
  stageRef,
  pxPerMm,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [snapLines, setSnapLines] = useState<SnapLine[]>([]);
  const [boxPreview, setBoxPreview] = useState<{ kind: 'zone' | 'whiteout' | 'marquee' | 'shape'; x: number; y: number; w: number; h: number } | null>(null);
  const [shapePointsPreview, setShapePointsPreview] = useState<Array<{ x: number; y: number }> | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [activeReadout, setActiveReadout] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  useEffect(() => {
    if (!autoEditItemId) return;
    if (itemsRef.current.some((it) => it.id === autoEditItemId && it.kind === 'text')) {
      setEditingTextId(autoEditItemId);
      onAutoEditConsumed?.();
    }
  }, [autoEditItemId, items, onAutoEditConsumed]);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const zonesRef = useRef(usedZones);
  zonesRef.current = usedZones;
  const sheetRefData = useRef(sheet);
  sheetRefData.current = sheet;
  const guidesRef = useRef(guides);
  guidesRef.current = guides;
  const pxPerMmRef = useRef(pxPerMm);
  pxPerMmRef.current = pxPerMm;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const toolRef = useRef(activeTool);
  toolRef.current = activeTool;

  const sheetWPx = sheet.widthMm * pxPerMm;
  const sheetHPx = sheet.heightMm * pxPerMm;
  const selectedIds = getSelectedItemIds(selection);
  const isMultiSelect = selectedIds.length > 1;
  const showRulersNow = guides.showRulers && !previewMode;
  const showGridNow = guides.showGrid && !previewMode;
  const showMarginNow = guides.showMargin && !previewMode && sheet.marginMm > 0;
  const isDrawingMode = activeTool !== 'select' && activeTool !== 'text' && !previewMode;

  const hTicks = useMemo(() => {
    const out: number[] = [];
    for (let mm = 0; mm <= sheet.widthMm; mm += 5) out.push(mm);
    return out;
  }, [sheet.widthMm]);

  const vTicks = useMemo(() => {
    const out: number[] = [];
    for (let mm = 0; mm <= sheet.heightMm; mm += 5) out.push(mm);
    return out;
  }, [sheet.heightMm]);

  const labelStep = pxPerMm >= 2.2 ? 20 : pxPerMm >= 1.3 ? 30 : 50;

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.12 : -0.12;
      const next = Math.max(0.25, Math.min(3, Math.round((zoomRef.current + delta) * 100) / 100));
      onZoomChange(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onZoomChange, stageRef]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const scale = pxPerMmRef.current;
      const dxMm = (e.clientX - drag.startClientX) / scale;
      const dyMm = (e.clientY - drag.startClientY) / scale;
      if (Math.abs(dxMm) > 0.2 || Math.abs(dyMm) > 0.2) drag.moved = true;

      const curSheet = sheetRefData.current;
      const curGuides = guidesRef.current;

      if (drag.mode === 'move-item' && drag.id) {
        const list = itemsRef.current;
        const primary = list.find((it) => it.id === drag.id);
        if (!primary || primary.locked) return;

        if (drag.groupOrigins && drag.groupOrigins.size > 1) {
          onItemsLiveChange(
            list.map((it) => {
              const orig = drag.groupOrigins!.get(it.id);
              if (!orig || it.locked) return it;
              return { ...it, xMm: round1(orig.xMm + dxMm), yMm: round1(orig.yMm + dyMm) };
            })
          );
          setSnapLines([]);
          setActiveReadout(`Moving ${drag.groupOrigins.size} items`);
          return;
        }

        let nx = round1(drag.origX + dxMm);
        let ny = round1(drag.origY + dyMm);

        if (curGuides.snapEnabled && !e.altKey) {
          const snapped = computeMagneticSnap(primary, nx, ny, list, zonesRef.current, curSheet, 2.4);
          nx = snapped.xMm;
          ny = snapped.yMm;
          setSnapLines(snapped.lines);
        } else {
          setSnapLines([]);
        }

        onItemsLiveChange(list.map((it) => (it.id === drag.id ? { ...it, xMm: nx, yMm: ny } : it)));
        setActiveReadout(`X ${nx} mm  ·  Y ${ny} mm`);
      } else if (drag.mode === 'resize-item' && drag.id && drag.handle) {
        const list = itemsRef.current;
        const item = list.find((it) => it.id === drag.id);
        if (!item || item.locked) return;

        const h = drag.handle;
        let nx = drag.origX;
        let ny = drag.origY;
        let nw = drag.origW;
        let nh = drag.origH;

        if (h.includes('e')) nw = Math.max(4, drag.origW + dxMm);
        if (h.includes('s')) nh = Math.max(4, drag.origH + dyMm);
        if (h.includes('w')) {
          const rawW = Math.max(4, drag.origW - dxMm);
          nx = drag.origX + (drag.origW - rawW);
          nw = rawW;
        }
        if (h.includes('n')) {
          const rawH = Math.max(4, drag.origH - dyMm);
          ny = drag.origY + (drag.origH - rawH);
          nh = rawH;
        }

        const keepRatio = e.shiftKey ? !item.lockAspect : item.lockAspect;
        if (keepRatio && h.length === 2) {
          const ratio = drag.origW / Math.max(0.1, drag.origH);
          if (Math.abs(nw - drag.origW) >= Math.abs((nh - drag.origH) * ratio)) {
            const targetH = Math.max(4, nw / ratio);
            if (h.includes('n')) ny = drag.origY + (drag.origH - targetH);
            nh = targetH;
          } else {
            const targetW = Math.max(4, nh * ratio);
            if (h.includes('w')) nx = drag.origX + (drag.origW - targetW);
            nw = targetW;
          }
        }

        onItemsLiveChange(
          list.map((it) =>
            it.id === drag.id ? { ...it, xMm: round1(nx), yMm: round1(ny), widthMm: round1(nw), heightMm: round1(nh) } : it
          )
        );
        setActiveReadout(`${round1(nw)} × ${round1(nh)} mm`);
      } else if (drag.mode === 'rotate-item' && drag.id) {
        const list = itemsRef.current;
        const item = list.find((it) => it.id === drag.id);
        if (!item || item.locked) return;
        const cx = drag.centerClientX ?? 0;
        const cy = drag.centerClientY ?? 0;
        let deg = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
        deg = ((deg % 360) + 360) % 360;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        else {
          for (const snap of [0, 90, 180, 270, 360]) {
            if (Math.abs(deg - snap) < 4) { deg = snap % 360; break; }
          }
        }
        onItemsLiveChange(list.map((it) => (it.id === drag.id ? { ...it, rotation: Math.round(deg) } : it)));
        setActiveReadout(`${Math.round(deg)}°`);
      } else if (drag.mode === 'move-zone' && drag.id) {
        const nx = round1(clamp(drag.origX + dxMm, 0, curSheet.widthMm - drag.origW));
        const ny = round1(clamp(drag.origY + dyMm, 0, curSheet.heightMm - drag.origH));
        onZonesLiveChange(zonesRef.current.map((z) => (z.id === drag.id ? { ...z, xMm: nx, yMm: ny } : z)));
        setActiveReadout(`Used zone: X ${nx}, Y ${ny} mm`);
      } else if (drag.mode === 'resize-zone' && drag.id && drag.handle) {
        const h = drag.handle;
        let nx = drag.origX;
        let ny = drag.origY;
        let nw = drag.origW;
        let nh = drag.origH;
        if (h.includes('e')) nw = Math.max(5, drag.origW + dxMm);
        if (h.includes('s')) nh = Math.max(5, drag.origH + dyMm);
        if (h.includes('w')) { const rw = Math.max(5, drag.origW - dxMm); nx = drag.origX + (drag.origW - rw); nw = rw; }
        if (h.includes('n')) { const rh = Math.max(5, drag.origH - dyMm); ny = drag.origY + (drag.origH - rh); nh = rh; }
        nx = round1(clamp(nx, 0, curSheet.widthMm - 5));
        ny = round1(clamp(ny, 0, curSheet.heightMm - 5));
        nw = round1(clamp(nw, 5, curSheet.widthMm - nx));
        nh = round1(clamp(nh, 5, curSheet.heightMm - ny));
        onZonesLiveChange(zonesRef.current.map((z) => (z.id === drag.id ? { ...z, xMm: nx, yMm: ny, widthMm: nw, heightMm: nh } : z)));
        setActiveReadout(`Used zone: ${nw} × ${nh} mm`);
      } else if (drag.mode === 'draw-shape' && sheetRef.current) {
        const rect = sheetRef.current.getBoundingClientRect();
        const px = clamp((e.clientX - rect.left) / scale, 0, curSheet.widthMm);
        const py = clamp((e.clientY - rect.top) / scale, 0, curSheet.heightMm);
        const t = toolRef.current;
        if (t === 'pen' || t === 'highlighter') {
          const pts = drag.rawPoints ?? [];
          const last = pts[pts.length - 1];
          if (!last || Math.hypot(px - last.x, py - last.y) >= 0.8) {
            pts.push({ x: px, y: py });
            drag.rawPoints = pts;
            setShapePointsPreview([...pts]);
          }
        } else {
          drag.rawPoints = [{ x: drag.origX, y: drag.origY }, { x: px, y: py }];
          setShapePointsPreview([{ x: drag.origX, y: drag.origY }, { x: px, y: py }]);
        }
      } else if (drag.mode === 'draw-zone' || drag.mode === 'draw-whiteout' || drag.mode === 'marquee') {
        const x = clamp(Math.min(drag.origX, drag.origX + dxMm), 0, curSheet.widthMm);
        const y = clamp(Math.min(drag.origY, drag.origY + dyMm), 0, curSheet.heightMm);
        const x2 = clamp(Math.max(drag.origX, drag.origX + dxMm), 0, curSheet.widthMm);
        const y2 = clamp(Math.max(drag.origY, drag.origY + dyMm), 0, curSheet.heightMm);
        const kind = drag.mode === 'draw-zone' ? 'zone' : drag.mode === 'draw-whiteout' ? 'whiteout' : 'marquee';
        setBoxPreview({ kind, x: round1(x), y: round1(y), w: round1(x2 - x), h: round1(y2 - y) });
      }
    };

    const onUp = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      setSnapLines([]);
      setActiveReadout(null);

      if (drag.mode === 'draw-shape') {
        const pts = drag.rawPoints ?? [];
        const tool = toolRef.current;
        setShapePointsPreview(null);
        if (pts.length >= 2) {
          const minX = Math.min(...pts.map((p) => p.x));
          const maxX = Math.max(...pts.map((p) => p.x));
          const minY = Math.min(...pts.map((p) => p.y));
          const maxY = Math.max(...pts.map((p) => p.y));
          const pad = tool === 'highlighter' ? 3 : 1.5;
          const xMm = round1(Math.max(0, minX - pad));
          const yMm = round1(Math.max(0, minY - pad));
          const wMm = round1(Math.max(4, maxX - minX + pad * 2));
          const hMm = round1(Math.max(4, maxY - minY + pad * 2));
          const normPts: NormPoint[] = pts.map((p) => ({
            x: (p.x - xMm) / Math.max(0.1, wMm),
            y: (p.y - yMm) / Math.max(0.1, hMm),
          }));
          const drawKind =
            tool === 'highlighter'
              ? 'highlighter'
              : tool === 'line'
              ? 'line'
              : tool === 'arrow'
              ? 'arrow'
              : tool === 'ellipse'
              ? 'ellipse'
              : 'pen';
          onAddEditorItem({
            id: uid('draw'),
            kind: 'draw',
            name: drawKind === 'highlighter' ? 'Highlight' : drawKind.charAt(0).toUpperCase() + drawKind.slice(1),
            xMm,
            yMm,
            widthMm: wMm,
            heightMm: hMm,
            rotation: 0,
            lockAspect: false,
            opacity: 1,
            drawKind,
            points: normPts,
            color: drawKind === 'highlighter' ? '#fde047' : '#111111',
            strokeWidthMm: drawKind === 'highlighter' ? 5 : 0.7,
          });
          if (drawKind !== 'pen' && drawKind !== 'highlighter') onExitTool();
        }
        return;
      }

      if (drag.mode === 'draw-zone') {
        setBoxPreview((prev) => {
          if (prev && prev.w >= 5 && prev.h >= 5) {
            onAddZone({ id: uid('zone'), label: 'Used Area', xMm: prev.x, yMm: prev.y, widthMm: prev.w, heightMm: prev.h });
            onExitTool();
          }
          return null;
        });
        return;
      }

      if (drag.mode === 'draw-whiteout') {
        setBoxPreview((prev) => {
          if (prev && prev.w >= 3 && prev.h >= 3) {
            onAddEditorItem({
              id: uid('rect'),
              kind: 'rect',
              name: 'Whiteout',
              xMm: prev.x,
              yMm: prev.y,
              widthMm: prev.w,
              heightMm: prev.h,
              rotation: 0,
              lockAspect: false,
              opacity: 1,
              fillColor: '#ffffff',
              strokeColor: '#111111',
              strokeWidthMm: 0,
            });
            onExitTool();
          }
          return null;
        });
        return;
      }

      if (drag.mode === 'marquee') {
        setBoxPreview((prev) => {
          if (prev && prev.w >= 2 && prev.h >= 2) {
            const boxRect = { xMm: prev.x, yMm: prev.y, widthMm: prev.w, heightMm: prev.h };
            const hitIds = itemsRef.current.filter((it) => rectsOverlap(getItemAABB(it), boxRect)).map((it) => it.id);
            if (hitIds.length > 0) onSelect({ type: 'item', id: hitIds[0], ids: hitIds });
            else onSelect(null);
          } else if (!drag.moved) {
            onSelect(null);
          }
          return null;
        });
        return;
      }

      if (drag.moved) onCommitHistory();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [onAddEditorItem, onAddZone, onCommitHistory, onExitTool, onItemsLiveChange, onSelect, onZonesLiveChange]);

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !sheetRef.current || previewMode) return;
    const rect = sheetRef.current.getBoundingClientRect();
    const startX = clamp((e.clientX - rect.left) / pxPerMm, 0, sheet.widthMm);
    const startY = clamp((e.clientY - rect.top) / pxPerMm, 0, sheet.heightMm);
    setEditingTextId(null);

    if (activeTool === 'used-zone') {
      dragRef.current = { mode: 'draw-zone', startClientX: e.clientX, startClientY: e.clientY, origX: startX, origY: startY, origW: 0, origH: 0, origRot: 0, moved: false };
      setBoxPreview({ kind: 'zone', x: round1(startX), y: round1(startY), w: 0, h: 0 });
      return;
    }
    if (activeTool === 'whiteout') {
      dragRef.current = { mode: 'draw-whiteout', startClientX: e.clientX, startClientY: e.clientY, origX: startX, origY: startY, origW: 0, origH: 0, origRot: 0, moved: false };
      setBoxPreview({ kind: 'whiteout', x: round1(startX), y: round1(startY), w: 0, h: 0 });
      return;
    }
    if (activeTool === 'pen' || activeTool === 'highlighter' || activeTool === 'line' || activeTool === 'arrow' || activeTool === 'ellipse') {
      dragRef.current = {
        mode: 'draw-shape',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: startX,
        origY: startY,
        origW: 0,
        origH: 0,
        origRot: 0,
        rawPoints: [{ x: startX, y: startY }],
        moved: false,
      };
      setShapePointsPreview([{ x: startX, y: startY }]);
      return;
    }

    dragRef.current = { mode: 'marquee', startClientX: e.clientX, startClientY: e.clientY, origX: startX, origY: startY, origW: 0, origH: 0, origRot: 0, moved: false };
    setBoxPreview({ kind: 'marquee', x: round1(startX), y: round1(startY), w: 0, h: 0 });
  };

  const startMoveItem = (e: React.PointerEvent, item: SheetItem) => {
    if (previewMode || isDrawingMode || editingTextId === item.id || e.button !== 0) return;
    e.stopPropagation();

    if (e.shiftKey) {
      const curIds = getSelectedItemIds(selectionRef.current);
      const nextIds = curIds.includes(item.id) ? curIds.filter((id) => id !== item.id) : [...curIds, item.id];
      onSelect(nextIds.length ? { type: 'item', id: nextIds[nextIds.length - 1], ids: nextIds } : null);
      return;
    }

    const curIds = getSelectedItemIds(selectionRef.current);
    const activeGroup = curIds.includes(item.id) && curIds.length > 1 ? curIds : [item.id];
    if (activeGroup.length === 1) onSelect({ type: 'item', id: item.id, ids: [item.id] });
    if (item.locked) return;

    const groupOrigins = new Map<string, { xMm: number; yMm: number }>();
    for (const id of activeGroup) {
      const found = itemsRef.current.find((it) => it.id === id);
      if (found && !found.locked) groupOrigins.set(id, { xMm: found.xMm, yMm: found.yMm });
    }

    dragRef.current = {
      mode: 'move-item',
      id: item.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: item.xMm,
      origY: item.yMm,
      origW: item.widthMm,
      origH: item.heightMm,
      origRot: item.rotation,
      groupOrigins: groupOrigins.size > 1 ? groupOrigins : undefined,
      moved: false,
    };
  };

  const startResizeItem = (e: React.PointerEvent, item: SheetItem, handle: HandleDir) => {
    e.stopPropagation();
    if (item.locked || previewMode) return;
    dragRef.current = { mode: 'resize-item', id: item.id, handle, startClientX: e.clientX, startClientY: e.clientY, origX: item.xMm, origY: item.yMm, origW: item.widthMm, origH: item.heightMm, origRot: item.rotation, moved: false };
  };

  const startRotateItem = (e: React.PointerEvent, item: SheetItem) => {
    e.stopPropagation();
    if (!sheetRef.current || item.locked || previewMode) return;
    const rect = sheetRef.current.getBoundingClientRect();
    dragRef.current = {
      mode: 'rotate-item',
      id: item.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: item.xMm,
      origY: item.yMm,
      origW: item.widthMm,
      origH: item.heightMm,
      origRot: item.rotation,
      centerClientX: rect.left + (item.xMm + item.widthMm / 2) * pxPerMm,
      centerClientY: rect.top + (item.yMm + item.heightMm / 2) * pxPerMm,
      moved: false,
    };
  };

  const gridStepPx = (sheet.gridStepMm || 10) * pxPerMm;
  const inkMult = settings.inkSaver ? 0.65 : 1;

  return (
    <main
      ref={stageRef}
      className="app-chrome flex-1 desk-bg overflow-auto relative flex items-start justify-center p-8 sm:p-10"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) { onSelect(null); setEditingTextId(null); }
      }}
      onDragOver={(e) => { e.preventDefault(); setIsDraggingFile(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setIsDraggingFile(false); }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) onUploadFiles(e.dataTransfer.files);
      }}
    >
      {activeReadout && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded bg-[#111111] text-[#f5f5f5] border border-white/15 text-[11px] font-medium tabular-nums shadow-lg pointer-events-none anim-toast">
          {activeReadout}
        </div>
      )}

      {previewMode && (
        <div className="fixed top-15 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded bg-[#111111] text-[#f5f5f5] border border-white/20 text-[11px] font-medium shadow-xl pointer-events-none anim-toast">
          Print Preview — Exact sheet output · Press Space or Eye icon to exit
        </div>
      )}

      {isDrawingMode && (
        <div
          className="fixed top-15 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded text-white text-[11px] font-medium shadow-lg pointer-events-none anim-toast"
          style={{ backgroundColor: activeTool === 'used-zone' ? 'var(--danger)' : '#111111' }}
        >
          {activeTool === 'used-zone'
            ? 'Drag on the sheet to block a used paper area · Esc to cancel'
            : activeTool === 'whiteout'
            ? 'Drag a whiteout box to cover unwanted content · Esc to cancel'
            : `Draw ${activeTool} directly on the sheet · Esc to finish`}
        </div>
      )}

      <div key={pageKey} className="relative my-auto shrink-0 anim-sheet">
        <div className="flex items-center justify-between mb-2 px-0.5 text-[10.5px] text-[var(--text-muted)] select-none">
          <span className="font-medium uppercase tracking-wider">
            {sheet.preset === 'label4x6' ? '4×6" Label' : sheet.preset} · {sheet.orientation}
          </span>
          <span className="tabular-nums">
            {sheet.widthMm} × {sheet.heightMm} mm · {Math.round(zoom * 100)}%
          </span>
        </div>

        <div
          className="relative"
          style={{
            paddingLeft: showRulersNow ? RULER_SIZE : 0,
            paddingTop: showRulersNow ? RULER_SIZE : 0,
          }}
        >
          {showRulersNow && (
            <div className="absolute z-10 border-t border-l border-r border-b border-[var(--border-strong)] flex items-center justify-center text-[8px] font-mono text-[var(--ruler-label)] select-none" style={{ left: 0, top: 0, width: RULER_SIZE, height: RULER_SIZE, backgroundColor: 'var(--ruler-bg)' }}>
              mm
            </div>
          )}

          {showRulersNow && (
            <div className="absolute z-10 overflow-hidden border-t border-b border-r border-[var(--border-strong)] select-none pointer-events-none" style={{ left: RULER_SIZE, top: 0, width: sheetWPx, height: RULER_SIZE, backgroundColor: 'var(--ruler-bg)' }}>
              {hTicks.map((mm) => (
                <div key={mm} style={{ left: mm * pxPerMm }} className="absolute bottom-0 flex flex-col items-start">
                  {mm % labelStep === 0 && mm < sheet.widthMm - 6 && (
                    <span className="text-[8.5px] font-mono leading-none pl-0.5 mb-0.5 tabular-nums" style={{ color: 'var(--ruler-label)' }}>{mm}</span>
                  )}
                  <div style={{ width: 1, height: mm % 10 === 0 ? 7 : 4, backgroundColor: 'var(--ruler-tick)' }} />
                </div>
              ))}
            </div>
          )}

          {showRulersNow && (
            <div className="absolute z-10 overflow-hidden border-l border-r border-b border-[var(--border-strong)] select-none pointer-events-none" style={{ left: 0, top: RULER_SIZE, width: RULER_SIZE, height: sheetHPx, backgroundColor: 'var(--ruler-bg)' }}>
              {vTicks.map((mm) => (
                <div key={mm} style={{ top: mm * pxPerMm }} className="absolute right-0 flex items-center">
                  {mm % labelStep === 0 && mm > 0 && mm < sheet.heightMm - 8 && (
                    <span className="text-[8px] font-mono leading-none pr-0.5 tabular-nums" style={{ color: 'var(--ruler-label)', writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>{mm}</span>
                  )}
                  <div style={{ height: 1, width: mm % 10 === 0 ? 6 : 3.5, backgroundColor: 'var(--ruler-tick)' }} />
                </div>
              ))}
            </div>
          )}

          <div
            ref={sheetRef}
            onPointerDown={handleSheetPointerDown}
            style={{
              width: sheetWPx,
              height: sheetHPx,
              cursor: isDrawingMode ? 'crosshair' : 'default',
              boxShadow: 'var(--sheet-shadow)',
              outline: '1px solid var(--sheet-ring)',
              backgroundImage: showGridNow
                ? `linear-gradient(to right, rgba(0, 0, 0, 0.065) 1px, transparent 1px),
                   linear-gradient(to bottom, rgba(0, 0, 0, 0.065) 1px, transparent 1px)`
                : undefined,
              backgroundSize: showGridNow ? `${gridStepPx}px ${gridStepPx}px` : undefined,
            }}
            className="relative bg-white select-none overflow-visible"
          >
            {/* Watermark preview */}
            {settings.watermarkText.trim() && (
              <div
                className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden"
                style={{ zIndex: 5 }}
              >
                <span
                  style={{
                    transform: 'rotate(-45deg)',
                    fontSize: `${44 * PT_TO_MM * pxPerMm}px`,
                    fontWeight: 700,
                    color: 'rgba(0,0,0,0.08)',
                    letterSpacing: '0.12em',
                  }}
                >
                  {settings.watermarkText.trim()}
                </span>
              </div>
            )}

            {showMarginNow && (
              <div
                className="absolute pointer-events-none border border-dashed"
                style={{
                  left: sheet.marginMm * pxPerMm,
                  top: sheet.marginMm * pxPerMm,
                  right: sheet.marginMm * pxPerMm,
                  bottom: sheet.marginMm * pxPerMm,
                  borderColor: 'rgba(82, 82, 82, 0.48)',
                }}
              >
                <span className="absolute top-1 right-1.5 px-1 bg-white/90 rounded-xs text-[9px] font-mono text-neutral-500 tabular-nums leading-none">
                  {sheet.marginMm} mm margin
                </span>
              </div>
            )}

            {!previewMode && items.length === 0 && usedZones.length === 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center pointer-events-none">
                <div className="w-11 h-11 rounded-md border border-neutral-300 bg-neutral-100 text-neutral-600 flex items-center justify-center mb-3">
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-[13px] font-semibold text-neutral-800">Drop PDFs or images onto this sheet</p>
                <p className="text-[11px] text-neutral-500 mt-1 max-w-[270px] leading-relaxed">
                  Paste text or screenshots with <span className="font-mono">Ctrl+V</span>, press <span className="font-mono">Ctrl+K</span> for commands, or use the tool rail to annotate &amp; whiteout.
                </p>
              </div>
            )}

            {/* Used zones (hidden in Print Preview!) */}
            {!previewMode &&
              usedZones.map((zone) => {
                const isSelected = selection?.type === 'zone' && selection.id === zone.id;
                return (
                  <div
                    key={zone.id}
                    onPointerDown={(e) => {
                      if (isDrawingMode || e.button !== 0) return;
                      e.stopPropagation();
                      onSelect({ type: 'zone', id: zone.id });
                      dragRef.current = { mode: 'move-zone', id: zone.id, startClientX: e.clientX, startClientY: e.clientY, origX: zone.xMm, origY: zone.yMm, origW: zone.widthMm, origH: zone.heightMm, origRot: 0, moved: false };
                    }}
                    style={{ left: zone.xMm * pxPerMm, top: zone.yMm * pxPerMm, width: zone.widthMm * pxPerMm, height: zone.heightMm * pxPerMm, borderColor: 'var(--danger-border)' }}
                    className={`absolute used-zone-hatch border border-dashed flex items-center justify-center cursor-move anim-item-in ${isSelected ? 'ring-2 ring-[#991b1b] z-20' : 'z-10'}`}
                  >
                    <div className="px-2 py-0.5 rounded-sm bg-white/92 border border-neutral-300 text-[9.5px] font-semibold text-[#991b1b] uppercase tracking-wider pointer-events-none text-center">
                      {zone.label} · Skipped
                    </div>
                    {isSelected &&
                      HANDLES.map((h) => (
                        <div
                          key={h.dir}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            dragRef.current = { mode: 'resize-zone', id: zone.id, handle: h.dir, startClientX: e.clientX, startClientY: e.clientY, origX: zone.xMm, origY: zone.yMm, origW: zone.widthMm, origH: zone.heightMm, origRot: 0, moved: false };
                          }}
                          style={{ ...h.style, cursor: h.cursor }}
                          className="absolute w-2.5 h-2.5 bg-white border-2 border-[#991b1b] z-30"
                        />
                      ))}
                  </div>
                );
              })}

            {/* Printable Items */}
            {items.map((item) => {
              const isSelected = !previewMode && isItemSelected(selection, item.id);
              const isEditing = editingTextId === item.id;
              const overlapsUsed = !previewMode && item.kind !== 'rect' && usedZones.some((z) => rectsOverlap(getItemAABB(item), z));
              const clipPath = getCropClipPath(item);
              const cropLenPx = 3.2 * pxPerMm;
              const cropOffPx = 1.2 * pxPerMm;
              const effOpacity = (item.opacity ?? 1) * (item.kind === 'rect' ? 1 : inkMult);

              return (
                <div
                  key={item.id}
                  onPointerDown={(e) => startMoveItem(e, item)}
                  onContextMenu={(e) => {
                    if (previewMode) return;
                    e.preventDefault();
                    e.stopPropagation();
                    onSelect({ type: 'item', id: item.id, ids: [item.id] });
                    onContextMenuItem(item.id, e.clientX, e.clientY);
                  }}
                  onDoubleClick={(e) => {
                    if (!previewMode && item.kind === 'text' && !item.locked) {
                      e.stopPropagation();
                      onSelect({ type: 'item', id: item.id, ids: [item.id] });
                      setEditingTextId(item.id);
                    }
                  }}
                  style={{
                    position: 'absolute',
                    left: (item.xMm + (previewMode ? settings.printerOffsetXMm : 0)) * pxPerMm,
                    top: (item.yMm + (previewMode ? settings.printerOffsetYMm : 0)) * pxPerMm,
                    width: item.widthMm * pxPerMm,
                    height: item.heightMm * pxPerMm,
                    transform: `rotate(${item.rotation}deg)`,
                    transformOrigin: 'center center',
                    opacity: effOpacity,
                    zIndex: isSelected ? 30 : item.kind === 'rect' ? 18 : item.kind === 'draw' || item.kind === 'stamp' ? 20 : 15,
                    cursor: previewMode ? 'default' : isDrawingMode ? 'crosshair' : item.locked ? 'default' : isEditing ? 'text' : 'move',
                  }}
                  className={`group anim-item-in ${
                    isSelected
                      ? 'ring-2 ring-neutral-900'
                      : overlapsUsed
                      ? 'ring-2 ring-[#991b1b]'
                      : !previewMode
                      ? 'hover:ring-1 hover:ring-neutral-500/80'
                      : ''
                  }`}
                >
                  {guides.showCutLines &&
                    (item.kind === 'image' || item.kind === 'pdf' || item.kind === 'qr' || item.kind === 'barcode') && (
                      <div className="absolute -inset-[1.5px] border border-dashed border-neutral-500 pointer-events-none" />
                    )}

                  {guides.showCropMarks &&
                    (item.kind === 'image' || item.kind === 'pdf' || item.kind === 'qr' || item.kind === 'barcode') && (
                      <>
                        <span className="absolute pointer-events-none border-t border-neutral-800" style={{ top: 0, left: -cropOffPx - cropLenPx, width: cropLenPx }} />
                        <span className="absolute pointer-events-none border-l border-neutral-800" style={{ left: 0, top: -cropOffPx - cropLenPx, height: cropLenPx }} />
                        <span className="absolute pointer-events-none border-t border-neutral-800" style={{ top: 0, right: -cropOffPx - cropLenPx, width: cropLenPx }} />
                        <span className="absolute pointer-events-none border-r border-neutral-800" style={{ right: 0, top: -cropOffPx - cropLenPx, height: cropLenPx }} />
                        <span className="absolute pointer-events-none border-b border-neutral-800" style={{ bottom: 0, left: -cropOffPx - cropLenPx, width: cropLenPx }} />
                        <span className="absolute pointer-events-none border-l border-neutral-800" style={{ left: 0, bottom: -cropOffPx - cropLenPx, height: cropLenPx }} />
                        <span className="absolute pointer-events-none border-b border-neutral-800" style={{ bottom: 0, right: -cropOffPx - cropLenPx, width: cropLenPx }} />
                        <span className="absolute pointer-events-none border-r border-neutral-800" style={{ right: 0, bottom: -cropOffPx - cropLenPx, height: cropLenPx }} />
                      </>
                    )}

                  {(item.kind === 'image' || item.kind === 'pdf' || item.kind === 'qr' || item.kind === 'barcode') && (
                    <img src={getActiveDataUrl(item)} alt={item.name} draggable={false} style={{ clipPath }} className="w-full h-full block object-fill pointer-events-none" />
                  )}

                  {item.kind === 'rect' && (
                    <div
                      className="w-full h-full pointer-events-none"
                      style={{
                        backgroundColor:
                          item.fillColor && item.fillColor !== 'transparent'
                            ? item.fillColor
                            : 'transparent',
                        border:
                          (item.strokeWidthMm ?? 0) > 0
                            ? `${item.strokeWidthMm! * pxPerMm}px solid ${item.strokeColor ?? '#111111'}`
                            : !previewMode
                            ? '1px dashed rgba(0,0,0,0.2)'
                            : 'none',
                        borderRadius: item.borderRadiusMm ? `${item.borderRadiusMm * pxPerMm}px` : undefined,
                      }}
                    />
                  )}

                  {item.kind === 'stamp' && (
                    <div
                      className="w-full h-full flex items-center justify-center font-bold tracking-wider pointer-events-none"
                      style={{
                        border: `${Math.max(1.5, 0.85 * pxPerMm)}px solid ${item.color ?? '#111111'}`,
                        color: item.color ?? '#111111',
                        fontSize: `${Math.max(8, Math.min(item.heightMm * 0.55 * pxPerMm, 22 * PT_TO_MM * pxPerMm))}px`,
                      }}
                    >
                      {item.text ?? item.stampKind ?? 'STAMP'}
                    </div>
                  )}

                  {item.kind === 'draw' && (
                    <div className="w-full h-full pointer-events-none">
                      <DrawItemSvg item={item} />
                    </div>
                  )}

                  {item.kind === 'text' &&
                    (isEditing ? (
                      <textarea
                        autoFocus
                        value={item.text ?? ''}
                        placeholder="Type or paste text…"
                        onChange={(e) => {
                          const nextText = e.target.value;
                          if (onUpdateItemPatch) {
                            const fitted = estimateTextBoxSizeMm(
                              nextText,
                              item.fontSizePt ?? 12,
                              item.lineHeight ?? 1.25,
                              item.paddingMm ?? 0,
                              item.widthMm,
                              {
                                family: item.fontFamily,
                                bold: item.fontWeight === 'bold',
                                fixedWidthMm: item.widthMm,
                                minHeightMm: item.heightMm,
                              }
                            );
                            if (fitted.heightMm > item.heightMm + 0.5) {
                              onUpdateItemPatch(item.id, { text: nextText, heightMm: fitted.heightMm }, false);
                            } else {
                              onUpdateItemText(item.id, nextText);
                            }
                          } else {
                            onUpdateItemText(item.id, nextText);
                          }
                        }}
                        onBlur={() => { setEditingTextId(null); onCommitHistory(); }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.stopPropagation();
                            e.currentTarget.blur();
                            return;
                          }
                          if ((e.ctrlKey || e.metaKey) && onUpdateItemPatch) {
                            const k = e.key.toLowerCase();
                            if (k === 'b') {
                              e.preventDefault();
                              onUpdateItemPatch(item.id, { fontWeight: item.fontWeight === 'bold' ? 'normal' : 'bold' }, false);
                            } else if (k === 'i') {
                              e.preventDefault();
                              onUpdateItemPatch(item.id, { fontStyle: item.fontStyle === 'italic' ? 'normal' : 'italic' }, false);
                            } else if (k === 'u') {
                              e.preventDefault();
                              onUpdateItemPatch(item.id, { textDecoration: item.textDecoration === 'underline' ? 'none' : 'underline' }, false);
                            }
                          }
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        style={{
                          fontFamily: getCssFontFamily(item.fontFamily),
                          fontSize: `${(item.fontSizePt ?? 12) * PT_TO_MM * pxPerMm}px`,
                          fontWeight: item.fontWeight === 'bold' ? 700 : 400,
                          fontStyle: item.fontStyle === 'italic' ? 'italic' : 'normal',
                          textDecoration: item.textDecoration === 'underline' ? 'underline' : 'none',
                          color: item.color ?? '#111111',
                          textAlign: item.textAlign ?? 'left',
                          lineHeight: item.lineHeight ?? 1.25,
                          letterSpacing: item.letterSpacingPt ? `${item.letterSpacingPt * PT_TO_MM * pxPerMm}px` : undefined,
                          padding: `${(item.paddingMm ?? 0) * pxPerMm}px`,
                          backgroundColor:
                            item.fillColor && item.fillColor !== 'transparent'
                              ? item.fillColor
                              : 'rgba(245,245,245,0.78)',
                          border:
                            (item.strokeWidthMm ?? 0) > 0
                              ? `${item.strokeWidthMm! * pxPerMm}px solid ${item.strokeColor ?? '#111111'}`
                              : 'none',
                          borderRadius: item.borderRadiusMm ? `${item.borderRadiusMm * pxPerMm}px` : undefined,
                          boxSizing: 'border-box',
                        }}
                        className="w-full h-full resize-none outline-none m-0 overflow-hidden"
                      />
                    ) : (
                      <>
                        <div
                          style={{
                            fontFamily: getCssFontFamily(item.fontFamily),
                            fontSize: `${(item.fontSizePt ?? 12) * PT_TO_MM * pxPerMm}px`,
                            fontWeight: item.fontWeight === 'bold' ? 700 : 400,
                            fontStyle: item.fontStyle === 'italic' ? 'italic' : 'normal',
                            textDecoration: item.textDecoration === 'underline' ? 'underline' : 'none',
                            color: item.color ?? '#111111',
                            textAlign: item.textAlign ?? 'left',
                            lineHeight: item.lineHeight ?? 1.25,
                            letterSpacing: item.letterSpacingPt ? `${item.letterSpacingPt * PT_TO_MM * pxPerMm}px` : undefined,
                            padding: `${(item.paddingMm ?? 0) * pxPerMm}px`,
                            backgroundColor:
                              item.fillColor && item.fillColor !== 'transparent'
                                ? item.fillColor
                                : 'transparent',
                            border:
                              (item.strokeWidthMm ?? 0) > 0
                                ? `${item.strokeWidthMm! * pxPerMm}px solid ${item.strokeColor ?? '#111111'}`
                                : 'none',
                            borderRadius: item.borderRadiusMm ? `${item.borderRadiusMm * pxPerMm}px` : undefined,
                            boxSizing: 'border-box',
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                          }}
                          className="w-full h-full pointer-events-none overflow-hidden"
                        >
                          {item.text ? (
                            item.text
                          ) : !previewMode ? (
                            <span className="text-neutral-400">Double-click to type…</span>
                          ) : null}
                        </div>
                        {!previewMode && isTextOverflowing(item) && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onAutoFitTextHeight?.(item.id);
                            }}
                            title="Text overflows box — click to Fit Height"
                            className="absolute -bottom-2.5 right-1 w-4 h-4 rounded-sm bg-[#991b1b] text-white flex items-center justify-center shadow-sm text-[11px] font-bold leading-none cursor-pointer z-30 hover:bg-[#7f1d1d]"
                          >
                            +
                          </button>
                        )}
                      </>
                    ))}

                  {overlapsUsed && (
                    <div className="absolute -top-5 left-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-[#991b1b] text-white text-[9px] font-semibold pointer-events-none whitespace-nowrap">
                      <AlertTriangle className="w-2.5 h-2.5" /> Overlaps used zone
                    </div>
                  )}

                  {/* Floating Mini Toolbar above single selected item */}
                  {isSelected && !isMultiSelect && !isEditing && (
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      style={{ top: -38 }}
                      className="absolute left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 px-1 py-0.5 rounded-md bg-[#141416] text-white border border-white/15 shadow-xl z-50 anim-toast whitespace-nowrap"
                    >
                      {(item.kind === 'image' || item.kind === 'pdf') && (
                        <>
                          <button type="button" onClick={() => onToggleTrim(item.id, !item.autoTrim)} className={`p-1 rounded hover:bg-white/15 cursor-pointer ${item.autoTrim ? 'text-white' : 'text-white/60'}`} title="Toggle Auto-Trim">
                            <Crop className="w-3 h-3" />
                          </button>
                          <button type="button" onClick={() => onToggleBw(item.id, !item.bwMode)} className={`p-1 rounded hover:bg-white/15 cursor-pointer ${item.bwMode ? 'text-white' : 'text-white/60'}`} title="Toggle Crisp B&W">
                            <Contrast className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      {item.kind === 'text' && onUpdateItemPatch && (
                        <>
                          <button
                            type="button"
                            onClick={() => onUpdateItemPatch(item.id, { fontWeight: item.fontWeight === 'bold' ? 'normal' : 'bold' }, true)}
                            className={`p-1 rounded hover:bg-white/15 cursor-pointer ${item.fontWeight === 'bold' ? 'bg-white/20 text-white' : 'text-white/75'}`}
                            title="Bold (Ctrl+B)"
                          >
                            <Bold className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateItemPatch(item.id, { fontStyle: item.fontStyle === 'italic' ? 'normal' : 'italic' }, true)}
                            className={`p-1 rounded hover:bg-white/15 cursor-pointer ${item.fontStyle === 'italic' ? 'bg-white/20 text-white' : 'text-white/75'}`}
                            title="Italic (Ctrl+I)"
                          >
                            <Italic className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateItemPatch(item.id, { textDecoration: item.textDecoration === 'underline' ? 'none' : 'underline' }, true)}
                            className={`p-1 rounded hover:bg-white/15 cursor-pointer ${item.textDecoration === 'underline' ? 'bg-white/20 text-white' : 'text-white/75'}`}
                            title="Underline (Ctrl+U)"
                          >
                            <Underline className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateItemPatch(item.id, { fontSizePt: Math.max(6, (item.fontSizePt ?? 12) - 1) }, true)}
                            className="p-1 rounded hover:bg-white/15 text-white/80 hover:text-white cursor-pointer"
                            title="Smaller text"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateItemPatch(item.id, { fontSizePt: Math.min(96, (item.fontSizePt ?? 12) + 1) }, true)}
                            className="p-1 rounded hover:bg-white/15 text-white/80 hover:text-white cursor-pointer"
                            title="Larger text"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <span className="w-px h-3.5 bg-white/15 mx-0.5" />
                        </>
                      )}
                      <button type="button" onClick={() => onRotateItem(item.id, 90)} className="p-1 rounded hover:bg-white/15 text-white/80 hover:text-white cursor-pointer" title="Rotate 90° (R)">
                        <RotateCw className="w-3 h-3" />
                      </button>
                      <button type="button" onClick={() => onToggleLock(item.id)} className={`p-1 rounded hover:bg-white/15 cursor-pointer ${item.locked ? 'text-white' : 'text-white/60'}`} title={item.locked ? 'Unlock' : 'Lock'}>
                        <Lock className="w-3 h-3" />
                      </button>
                      <button type="button" onClick={() => onDuplicateItem(item.id)} className="p-1 rounded hover:bg-white/15 text-white/80 hover:text-white cursor-pointer" title="Duplicate (Ctrl+D)">
                        <Copy className="w-3 h-3" />
                      </button>
                      <button type="button" onClick={() => onDeleteItem(item.id)} className="p-1 rounded hover:bg-red-600/80 text-white/80 hover:text-white cursor-pointer" title="Delete (Del)">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {isSelected && !isMultiSelect && !isEditing && !item.locked && (
                    <>
                      <button
                        type="button"
                        onPointerDown={(e) => startRotateItem(e, item)}
                        style={{ bottom: -24 }}
                        className="absolute left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white border-[1.5px] border-neutral-900 text-neutral-900 flex items-center justify-center shadow-sm hover:bg-neutral-100 cursor-grab active:cursor-grabbing z-40 transition"
                        title="Drag to rotate (Shift = 15° steps)"
                      >
                        <RotateCw className="w-2.5 h-2.5" />
                      </button>
                      {HANDLES.map((h) => (
                        <div
                          key={h.dir}
                          onPointerDown={(e) => startResizeItem(e, item, h.dir)}
                          style={{ ...h.style, cursor: h.cursor }}
                          className="absolute w-2.5 h-2.5 bg-white border-[1.5px] border-neutral-900 z-40 transition-transform hover:scale-125"
                        />
                      ))}
                    </>
                  )}
                </div>
              );
            })}

            {/* Box draw / whiteout / marquee preview */}
            {boxPreview && boxPreview.w > 0.5 && boxPreview.h > 0.5 && (
              <div
                style={{ left: boxPreview.x * pxPerMm, top: boxPreview.y * pxPerMm, width: boxPreview.w * pxPerMm, height: boxPreview.h * pxPerMm }}
                className={
                  boxPreview.kind === 'zone'
                    ? 'absolute used-zone-hatch border-2 border-dashed border-[#991b1b] pointer-events-none z-40'
                    : boxPreview.kind === 'whiteout'
                    ? 'absolute bg-white border-2 border-dashed border-neutral-900 pointer-events-none z-40'
                    : 'absolute border border-dashed border-neutral-900 bg-neutral-900/8 pointer-events-none z-50'
                }
              />
            )}

            {/* Live drawing stroke preview */}
            {shapePointsPreview && shapePointsPreview.length >= 2 && (
              <svg className="absolute inset-0 w-full h-full pointer-events-none z-50 overflow-visible">
                {activeTool === 'ellipse' ? (
                  <ellipse
                    cx={((shapePointsPreview[0].x + shapePointsPreview[1].x) / 2) * pxPerMm}
                    cy={((shapePointsPreview[0].y + shapePointsPreview[1].y) / 2) * pxPerMm}
                    rx={(Math.abs(shapePointsPreview[1].x - shapePointsPreview[0].x) / 2) * pxPerMm}
                    ry={(Math.abs(shapePointsPreview[1].y - shapePointsPreview[0].y) / 2) * pxPerMm}
                    fill="none"
                    stroke="#111111"
                    strokeWidth={1.8}
                  />
                ) : (
                  <path
                    d={shapePointsPreview.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x * pxPerMm} ${p.y * pxPerMm}`).join(' ')}
                    fill="none"
                    stroke={activeTool === 'highlighter' ? '#fde047' : '#111111'}
                    strokeOpacity={activeTool === 'highlighter' ? 0.4 : 1}
                    strokeWidth={activeTool === 'highlighter' ? 5 * pxPerMm : 1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </svg>
            )}

            {/* Sheet footer preview */}
            {settings.footerEnabled && (
              <div
                className="absolute left-0 right-0 text-center pointer-events-none font-sans"
                style={{ bottom: `${2.2 * pxPerMm}px`, fontSize: `${7.5 * PT_TO_MM * pxPerMm}px`, color: '#525252' }}
              >
                {settings.footerPrefix ? `${settings.footerPrefix} · ` : ''}Sheet {pageIndex + 1} of {pageCount} · {new Date().toLocaleDateString()}
              </div>
            )}

            {snapLines.map((line, idx) =>
              line.axis === 'x' ? (
                <div key={`sx-${idx}`} className="absolute top-0 bottom-0 w-px border-l border-dashed border-neutral-900 pointer-events-none z-50" style={{ left: line.posMm * pxPerMm }} />
              ) : (
                <div key={`sy-${idx}`} className="absolute left-0 right-0 h-px border-t border-dashed border-neutral-900 pointer-events-none z-50" style={{ top: line.posMm * pxPerMm }} />
              )
            )}
          </div>
        </div>
      </div>

      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center pointer-events-none anim-backdrop">
          <div className="sa-panel border-2 border-dashed border-[var(--text-primary)] rounded-lg shadow-2xl px-8 py-6 text-center anim-modal">
            <Upload className="w-7 h-7 mx-auto mb-2.5 text-[var(--text-primary)]" />
            <div className="text-sm font-semibold">Drop PDF or image files</div>
            <div className="text-xs text-[var(--text-muted)] mt-1">
              Batch dropping 3+ files automatically trims &amp; packs them neatly
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
