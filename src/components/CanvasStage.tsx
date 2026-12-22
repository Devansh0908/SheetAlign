import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Lock, RotateCw, Upload } from 'lucide-react';
import {
  GuideSettings,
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

type HandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface DragState {
  mode:
    | 'move-item'
    | 'resize-item'
    | 'rotate-item'
    | 'move-zone'
    | 'resize-zone'
    | 'draw-zone'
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
  centerClientX?: number;
  centerClientY?: number;
  moved: boolean;
}

interface CanvasStageProps {
  pageKey: string;
  sheet: SheetConfig;
  guides: GuideSettings;
  items: SheetItem[];
  usedZones: UsedZone[];
  selection: Selection | null;
  zoom: number;
  isDrawingZone: boolean;
  onSelect: (sel: Selection | null) => void;
  onItemsLiveChange: (items: SheetItem[]) => void;
  onZonesLiveChange: (zones: UsedZone[]) => void;
  onCommitHistory: () => void;
  onAddZone: (zone: UsedZone) => void;
  onExitDrawZone: () => void;
  onUpdateItemText: (id: string, text: string) => void;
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
  sheet,
  guides,
  items,
  usedZones,
  selection,
  zoom,
  isDrawingZone,
  onSelect,
  onItemsLiveChange,
  onZonesLiveChange,
  onCommitHistory,
  onAddZone,
  onExitDrawZone,
  onUpdateItemText,
  onUploadFiles,
  onZoomChange,
  stageRef,
  pxPerMm,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [snapLines, setSnapLines] = useState<SnapLine[]>([]);
  const [drawPreview, setDrawPreview] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [marqueePreview, setMarqueePreview] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [activeReadout, setActiveReadout] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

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

  const sheetWPx = sheet.widthMm * pxPerMm;
  const sheetHPx = sheet.heightMm * pxPerMm;
  const selectedIds = getSelectedItemIds(selection);
  const isMultiSelect = selectedIds.length > 1;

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

        // Multi-item group move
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

        nx = round1(nx);
        ny = round1(ny);
        nw = round1(nw);
        nh = round1(nh);

        onItemsLiveChange(
          list.map((it) => (it.id === drag.id ? { ...it, xMm: nx, yMm: ny, widthMm: nw, heightMm: nh } : it))
        );
        setActiveReadout(`${nw} × ${nh} mm`);
      } else if (drag.mode === 'rotate-item' && drag.id) {
        const list = itemsRef.current;
        const item = list.find((it) => it.id === drag.id);
        if (!item || item.locked) return;

        const cx = drag.centerClientX ?? 0;
        const cy = drag.centerClientY ?? 0;
        let deg = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
        deg = ((deg % 360) + 360) % 360;
        if (e.shiftKey) {
          deg = Math.round(deg / 15) * 15;
        } else {
          for (const snap of [0, 90, 180, 270, 360]) {
            if (Math.abs(deg - snap) < 4) {
              deg = snap % 360;
              break;
            }
          }
        }
        deg = Math.round(deg);
        onItemsLiveChange(list.map((it) => (it.id === drag.id ? { ...it, rotation: deg } : it)));
        setActiveReadout(`${deg}°`);
      } else if (drag.mode === 'move-zone' && drag.id) {
        const nx = round1(clamp(drag.origX + dxMm, 0, curSheet.widthMm - drag.origW));
        const ny = round1(clamp(drag.origY + dyMm, 0, curSheet.heightMm - drag.origH));
        onZonesLiveChange(
          zonesRef.current.map((z) => (z.id === drag.id ? { ...z, xMm: nx, yMm: ny } : z))
        );
        setActiveReadout(`Used zone: X ${nx}, Y ${ny} mm`);
      } else if (drag.mode === 'resize-zone' && drag.id && drag.handle) {
        const h = drag.handle;
        let nx = drag.origX;
        let ny = drag.origY;
        let nw = drag.origW;
        let nh = drag.origH;
        if (h.includes('e')) nw = Math.max(5, drag.origW + dxMm);
        if (h.includes('s')) nh = Math.max(5, drag.origH + dyMm);
        if (h.includes('w')) {
          const rw = Math.max(5, drag.origW - dxMm);
          nx = drag.origX + (drag.origW - rw);
          nw = rw;
        }
        if (h.includes('n')) {
          const rh = Math.max(5, drag.origH - dyMm);
          ny = drag.origY + (drag.origH - rh);
          nh = rh;
        }
        nx = round1(clamp(nx, 0, curSheet.widthMm - 5));
        ny = round1(clamp(ny, 0, curSheet.heightMm - 5));
        nw = round1(clamp(nw, 5, curSheet.widthMm - nx));
        nh = round1(clamp(nh, 5, curSheet.heightMm - ny));
        onZonesLiveChange(
          zonesRef.current.map((z) =>
            z.id === drag.id ? { ...z, xMm: nx, yMm: ny, widthMm: nw, heightMm: nh } : z
          )
        );
        setActiveReadout(`Used zone: ${nw} × ${nh} mm`);
      } else if (drag.mode === 'draw-zone' || drag.mode === 'marquee') {
        const x = clamp(Math.min(drag.origX, drag.origX + dxMm), 0, curSheet.widthMm);
        const y = clamp(Math.min(drag.origY, drag.origY + dyMm), 0, curSheet.heightMm);
        const x2 = clamp(Math.max(drag.origX, drag.origX + dxMm), 0, curSheet.widthMm);
        const y2 = clamp(Math.max(drag.origY, drag.origY + dyMm), 0, curSheet.heightMm);
        const box = { x: round1(x), y: round1(y), w: round1(x2 - x), h: round1(y2 - y) };
        if (drag.mode === 'draw-zone') setDrawPreview(box);
        else setMarqueePreview(box);
      }
    };

    const onUp = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      setSnapLines([]);
      setActiveReadout(null);

      if (drag.mode === 'draw-zone') {
        setDrawPreview((prev) => {
          if (prev && prev.w >= 5 && prev.h >= 5) {
            onAddZone({
              id: uid('zone'),
              label: 'Used Area',
              xMm: prev.x,
              yMm: prev.y,
              widthMm: prev.w,
              heightMm: prev.h,
            });
            onExitDrawZone();
          }
          return null;
        });
        return;
      }

      if (drag.mode === 'marquee') {
        setMarqueePreview((prev) => {
          if (prev && prev.w >= 2 && prev.h >= 2) {
            const boxRect = { xMm: prev.x, yMm: prev.y, widthMm: prev.w, heightMm: prev.h };
            const hitIds = itemsRef.current
              .filter((it) => rectsOverlap(getItemAABB(it), boxRect))
              .map((it) => it.id);
            if (hitIds.length > 0) {
              onSelect({ type: 'item', id: hitIds[0], ids: hitIds });
            } else {
              onSelect(null);
            }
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
  }, [onAddZone, onCommitHistory, onExitDrawZone, onItemsLiveChange, onSelect, onZonesLiveChange]);

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !sheetRef.current) return;
    const rect = sheetRef.current.getBoundingClientRect();
    const startX = clamp((e.clientX - rect.left) / pxPerMm, 0, sheet.widthMm);
    const startY = clamp((e.clientY - rect.top) / pxPerMm, 0, sheet.heightMm);

    setEditingTextId(null);

    if (isDrawingZone) {
      e.stopPropagation();
      dragRef.current = {
        mode: 'draw-zone',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: startX,
        origY: startY,
        origW: 0,
        origH: 0,
        origRot: 0,
        moved: false,
      };
      setDrawPreview({ x: round1(startX), y: round1(startY), w: 0, h: 0 });
      return;
    }

    // Marquee selection drag on empty sheet space
    dragRef.current = {
      mode: 'marquee',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: startX,
      origY: startY,
      origW: 0,
      origH: 0,
      origRot: 0,
      moved: false,
    };
    setMarqueePreview({ x: round1(startX), y: round1(startY), w: 0, h: 0 });
  };

  const startMoveItem = (e: React.PointerEvent, item: SheetItem) => {
    if (isDrawingZone || editingTextId === item.id || e.button !== 0) return;
    e.stopPropagation();

    // Shift+Click toggles multi-selection
    if (e.shiftKey) {
      const curIds = getSelectedItemIds(selectionRef.current);
      let nextIds: string[];
      if (curIds.includes(item.id)) {
        nextIds = curIds.filter((id) => id !== item.id);
      } else {
        nextIds = [...curIds, item.id];
      }
      if (nextIds.length === 0) onSelect(null);
      else onSelect({ type: 'item', id: nextIds[nextIds.length - 1], ids: nextIds });
      return;
    }

    const curIds = getSelectedItemIds(selectionRef.current);
    const activeGroup = curIds.includes(item.id) && curIds.length > 1 ? curIds : [item.id];
    if (activeGroup.length === 1) {
      onSelect({ type: 'item', id: item.id, ids: [item.id] });
    }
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
    if (item.locked) return;
    dragRef.current = {
      mode: 'resize-item',
      id: item.id,
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: item.xMm,
      origY: item.yMm,
      origW: item.widthMm,
      origH: item.heightMm,
      origRot: item.rotation,
      moved: false,
    };
  };

  const startRotateItem = (e: React.PointerEvent, item: SheetItem) => {
    e.stopPropagation();
    if (!sheetRef.current || item.locked) return;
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

  const startMoveZone = (e: React.PointerEvent, zone: UsedZone) => {
    if (isDrawingZone || e.button !== 0) return;
    e.stopPropagation();
    onSelect({ type: 'zone', id: zone.id });
    dragRef.current = {
      mode: 'move-zone',
      id: zone.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: zone.xMm,
      origY: zone.yMm,
      origW: zone.widthMm,
      origH: zone.heightMm,
      origRot: 0,
      moved: false,
    };
  };

  const startResizeZone = (e: React.PointerEvent, zone: UsedZone, handle: HandleDir) => {
    e.stopPropagation();
    dragRef.current = {
      mode: 'resize-zone',
      id: zone.id,
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: zone.xMm,
      origY: zone.yMm,
      origW: zone.widthMm,
      origH: zone.heightMm,
      origRot: 0,
      moved: false,
    };
  };

  const gridStepPx = (sheet.gridStepMm || 10) * pxPerMm;

  return (
    <main
      ref={stageRef}
      className="app-chrome flex-1 desk-bg overflow-auto relative flex items-start justify-center p-8 sm:p-10"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onSelect(null);
          setEditingTextId(null);
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          onUploadFiles(e.dataTransfer.files);
        }
      }}
    >
      {activeReadout && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded bg-[#111111] text-[#f5f5f5] border border-white/15 text-[11px] font-medium tabular-nums shadow-lg pointer-events-none anim-toast">
          {activeReadout}
        </div>
      )}

      {isDrawingZone && (
        <div
          className="fixed top-16 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded text-white text-xs font-medium shadow-lg pointer-events-none anim-toast"
          style={{ backgroundColor: 'var(--danger)' }}
        >
          Drag on the sheet to block an already-used area · Esc to cancel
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
            paddingLeft: guides.showRulers ? RULER_SIZE : 0,
            paddingTop: guides.showRulers ? RULER_SIZE : 0,
          }}
        >
          {guides.showRulers && (
            <div
              className="absolute z-10 border-t border-l border-r border-b border-[var(--border-strong)] flex items-center justify-center text-[8px] font-mono text-[var(--ruler-label)] select-none"
              style={{ left: 0, top: 0, width: RULER_SIZE, height: RULER_SIZE, backgroundColor: 'var(--ruler-bg)' }}
            >
              mm
            </div>
          )}

          {guides.showRulers && (
            <div
              className="absolute z-10 overflow-hidden border-t border-b border-r border-[var(--border-strong)] select-none pointer-events-none"
              style={{ left: RULER_SIZE, top: 0, width: sheetWPx, height: RULER_SIZE, backgroundColor: 'var(--ruler-bg)' }}
            >
              {hTicks.map((mm) => {
                const major = mm % 10 === 0;
                const labeled = mm % labelStep === 0 && mm < sheet.widthMm - 6;
                return (
                  <div key={mm} style={{ left: mm * pxPerMm }} className="absolute bottom-0 flex flex-col items-start">
                    {labeled && (
                      <span className="text-[8.5px] font-mono leading-none pl-0.5 mb-0.5 tabular-nums" style={{ color: 'var(--ruler-label)' }}>
                        {mm}
                      </span>
                    )}
                    <div style={{ width: 1, height: major ? 7 : 4, backgroundColor: 'var(--ruler-tick)' }} />
                  </div>
                );
              })}
            </div>
          )}

          {guides.showRulers && (
            <div
              className="absolute z-10 overflow-hidden border-l border-r border-b border-[var(--border-strong)] select-none pointer-events-none"
              style={{ left: 0, top: RULER_SIZE, width: RULER_SIZE, height: sheetHPx, backgroundColor: 'var(--ruler-bg)' }}
            >
              {vTicks.map((mm) => {
                const major = mm % 10 === 0;
                const labeled = mm % labelStep === 0 && mm > 0 && mm < sheet.heightMm - 8;
                return (
                  <div key={mm} style={{ top: mm * pxPerMm }} className="absolute right-0 flex items-center">
                    {labeled && (
                      <span
                        className="text-[8px] font-mono leading-none pr-0.5 tabular-nums"
                        style={{ color: 'var(--ruler-label)', writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                      >
                        {mm}
                      </span>
                    )}
                    <div style={{ height: 1, width: major ? 6 : 3.5, backgroundColor: 'var(--ruler-tick)' }} />
                  </div>
                );
              })}
            </div>
          )}

          <div
            ref={sheetRef}
            onPointerDown={handleSheetPointerDown}
            style={{
              width: sheetWPx,
              height: sheetHPx,
              cursor: isDrawingZone ? 'crosshair' : 'default',
              boxShadow: 'var(--sheet-shadow)',
              outline: '1px solid var(--sheet-ring)',
              backgroundImage: guides.showGrid
                ? `linear-gradient(to right, rgba(0, 0, 0, 0.065) 1px, transparent 1px),
                   linear-gradient(to bottom, rgba(0, 0, 0, 0.065) 1px, transparent 1px)`
                : undefined,
              backgroundSize: guides.showGrid ? `${gridStepPx}px ${gridStepPx}px` : undefined,
            }}
            className="relative bg-white select-none"
          >
            {guides.showMargin && sheet.marginMm > 0 && (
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

            {items.length === 0 && usedZones.length === 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center pointer-events-none">
                <div className="w-11 h-11 rounded-md border border-neutral-300 bg-neutral-100 text-neutral-600 flex items-center justify-center mb-3">
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-[13px] font-semibold text-neutral-800">
                  Drop PDFs or images onto this sheet
                </p>
                <p className="text-[11px] text-neutral-500 mt-1 max-w-[260px] leading-relaxed">
                  Paste screenshots with <span className="font-mono">Ctrl+V</span>, or drag on empty space to multi-select.
                </p>
              </div>
            )}

            {usedZones.map((zone) => {
              const isSelected = selection?.type === 'zone' && selection.id === zone.id;
              return (
                <div
                  key={zone.id}
                  onPointerDown={(e) => startMoveZone(e, zone)}
                  style={{
                    left: zone.xMm * pxPerMm,
                    top: zone.yMm * pxPerMm,
                    width: zone.widthMm * pxPerMm,
                    height: zone.heightMm * pxPerMm,
                    borderColor: 'var(--danger-border)',
                  }}
                  className={`absolute used-zone-hatch border border-dashed flex items-center justify-center cursor-move anim-item-in ${
                    isSelected ? 'ring-2 ring-[#991b1b] z-20' : 'z-10'
                  }`}
                >
                  <div className="px-2 py-0.5 rounded-sm bg-white/92 border border-neutral-300 text-[9.5px] font-semibold text-[#991b1b] uppercase tracking-wider pointer-events-none text-center">
                    {zone.label} · Skipped
                  </div>

                  {isSelected &&
                    HANDLES.map((h) => (
                      <div
                        key={h.dir}
                        onPointerDown={(e) => startResizeZone(e, zone, h.dir)}
                        style={{ ...h.style, cursor: h.cursor }}
                        className="absolute w-2.5 h-2.5 bg-white border-2 border-[#991b1b] z-30"
                      />
                    ))}
                </div>
              );
            })}

            {drawPreview && (
              <div
                className="absolute used-zone-hatch border-2 border-dashed border-[#991b1b] pointer-events-none z-30"
                style={{ left: drawPreview.x * pxPerMm, top: drawPreview.y * pxPerMm, width: drawPreview.w * pxPerMm, height: drawPreview.h * pxPerMm }}
              />
            )}

            {marqueePreview && marqueePreview.w > 1 && marqueePreview.h > 1 && (
              <div
                className="absolute border border-dashed border-neutral-900 bg-neutral-900/8 pointer-events-none z-50"
                style={{ left: marqueePreview.x * pxPerMm, top: marqueePreview.y * pxPerMm, width: marqueePreview.w * pxPerMm, height: marqueePreview.h * pxPerMm }}
              />
            )}

            {items.map((item) => {
              const isSelected = isItemSelected(selection, item.id);
              const isEditing = editingTextId === item.id;
              const itemAabb = getItemAABB(item);
              const overlapsUsed = usedZones.some((z) => rectsOverlap(itemAabb, z));
              const clipPath = getCropClipPath(item);
              const cropLenPx = 3.2 * pxPerMm;
              const cropOffPx = 1.2 * pxPerMm;

              return (
                <div
                  key={item.id}
                  onPointerDown={(e) => startMoveItem(e, item)}
                  onDoubleClick={(e) => {
                    if (item.kind === 'text' && !item.locked) {
                      e.stopPropagation();
                      onSelect({ type: 'item', id: item.id, ids: [item.id] });
                      setEditingTextId(item.id);
                    }
                  }}
                  style={{
                    position: 'absolute',
                    left: item.xMm * pxPerMm,
                    top: item.yMm * pxPerMm,
                    width: item.widthMm * pxPerMm,
                    height: item.heightMm * pxPerMm,
                    transform: `rotate(${item.rotation}deg)`,
                    transformOrigin: 'center center',
                    opacity: item.opacity ?? 1,
                    zIndex: isSelected ? 30 : 15,
                    cursor: isDrawingZone
                      ? 'crosshair'
                      : item.locked
                      ? 'default'
                      : isEditing
                      ? 'text'
                      : 'move',
                  }}
                  className={`group anim-item-in ${
                    isSelected
                      ? 'ring-2 ring-neutral-900'
                      : overlapsUsed
                      ? 'ring-2 ring-[#991b1b]'
                      : 'hover:ring-1 hover:ring-neutral-500/80'
                  }`}
                >
                  {guides.showCutLines && (item.kind === 'image' || item.kind === 'pdf') && (
                    <div className="absolute -inset-[1.5px] border border-dashed border-neutral-500 pointer-events-none" />
                  )}

                  {guides.showCropMarks && (item.kind === 'image' || item.kind === 'pdf') && (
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

                  {(item.kind === 'image' || item.kind === 'pdf') && (
                    <img
                      src={getActiveDataUrl(item)}
                      alt={item.name}
                      draggable={false}
                      style={{ clipPath }}
                      className="w-full h-full block object-fill pointer-events-none"
                    />
                  )}

                  {item.kind === 'text' &&
                    (isEditing ? (
                      <textarea
                        autoFocus
                        value={item.text ?? ''}
                        onChange={(e) => onUpdateItemText(item.id, e.target.value)}
                        onBlur={() => {
                          setEditingTextId(null);
                          onCommitHistory();
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        style={{
                          fontFamily: 'Helvetica, Arial, sans-serif',
                          fontSize: `${(item.fontSizePt ?? 12) * PT_TO_MM * pxPerMm}px`,
                          fontWeight: item.fontWeight === 'bold' ? 700 : 400,
                          color: item.color ?? '#111111',
                          textAlign: item.textAlign ?? 'left',
                          lineHeight: 1.25,
                        }}
                        className="w-full h-full resize-none bg-neutral-100/70 outline-none p-0 m-0 border-0 overflow-hidden"
                      />
                    ) : (
                      <div
                        style={{
                          fontFamily: 'Helvetica, Arial, sans-serif',
                          fontSize: `${(item.fontSizePt ?? 12) * PT_TO_MM * pxPerMm}px`,
                          fontWeight: item.fontWeight === 'bold' ? 700 : 400,
                          color: item.color ?? '#111111',
                          textAlign: item.textAlign ?? 'left',
                          lineHeight: 1.25,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                        className="w-full h-full pointer-events-none overflow-hidden"
                      >
                        {item.text || 'Double-click to edit'}
                      </div>
                    ))}

                  {isSelected && item.locked && (
                    <div className="absolute -top-5 right-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-neutral-900 text-white text-[9px] font-medium pointer-events-none">
                      <Lock className="w-2.5 h-2.5" /> Locked
                    </div>
                  )}

                  {overlapsUsed && (
                    <div className="absolute -top-5 left-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-[#991b1b] text-white text-[9px] font-semibold pointer-events-none whitespace-nowrap">
                      <AlertTriangle className="w-2.5 h-2.5" /> Overlaps used zone
                    </div>
                  )}

                  {isSelected && !isMultiSelect && !isEditing && !item.locked && (
                    <>
                      <div className="absolute left-1/2 -translate-x-1/2 w-px bg-neutral-900 pointer-events-none" style={{ top: -22, height: 22 }} />
                      <button
                        type="button"
                        onPointerDown={(e) => startRotateItem(e, item)}
                        style={{ top: -30 }}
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

            {snapLines.map((line, idx) =>
              line.axis === 'x' ? (
                <div
                  key={`sx-${idx}`}
                  className="absolute top-0 bottom-0 w-px border-l border-dashed border-neutral-900 pointer-events-none z-50"
                  style={{ left: line.posMm * pxPerMm }}
                />
              ) : (
                <div
                  key={`sy-${idx}`}
                  className="absolute left-0 right-0 h-px border-t border-dashed border-neutral-900 pointer-events-none z-50"
                  style={{ top: line.posMm * pxPerMm }}
                />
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
              Auto-trimmed and placed neatly on the active sheet
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
