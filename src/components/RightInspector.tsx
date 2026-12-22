import React from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowUp,
  Bold,
  Contrast,
  Copy,
  Crop,
  Lock,
  Maximize,
  MoveHorizontal,
  Printer,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  CropInsets,
  GroupAlignMode,
  SheetConfig,
  SheetItem,
  SnapTarget,
  TextAlign,
  UsedZone,
} from '../types';
import { getActiveNaturalMm, getItemAABB, hasCrop, normalizeCrop, round1 } from '../lib/units';
import { StepperInput, ToggleSwitch } from './Controls';

interface RightInspectorProps {
  sheet: SheetConfig;
  items: SheetItem[];
  usedZones: UsedZone[];
  selectedItem: SheetItem | null;
  selectedIds: string[];
  selectedZone: UsedZone | null;
  onUpdateItem: (id: string, patch: Partial<SheetItem>, recordHistory?: boolean) => void;
  onResizeItemWidth: (id: string, widthMm: number) => void;
  onResizeItemHeight: (id: string, heightMm: number) => void;
  onToggleAutoTrim: (id: string, enabled: boolean) => void;
  onChangeTrimParams: (id: string, threshold: number, paddingMm: number) => void;
  onToggleBwMode: (id: string, enabled: boolean, threshold?: number) => void;
  onResetOriginalSize: (id: string) => void;
  onFitToSheet: (id: string) => void;
  onFillWidth: (id: string) => void;
  onSnapItem: (id: string, target: SnapTarget) => void;
  onRotateItem: (id: string, deltaDeg: number) => void;
  onDuplicateItem: (id: string) => void;
  onReorderItem: (id: string, dir: 'up' | 'down') => void;
  onDeleteItem: (id: string) => void;
  onGroupAlign: (mode: GroupAlignMode) => void;
  onGroupDistribute: (axis: 'horizontal' | 'vertical') => void;
  onGroupRotate: (deltaDeg: number) => void;
  onGroupDuplicate: () => void;
  onGroupDelete: () => void;
  onGroupToggleLock: (locked: boolean) => void;
  onUpdateZone: (id: string, patch: Partial<UsedZone>) => void;
  onDeleteZone: (id: string) => void;
}

const TEXT_COLORS = ['#111111', '#404040', '#737373', '#991b1b', '#1d4ed8', '#166534'];

export const RightInspector: React.FC<RightInspectorProps> = ({
  sheet,
  items,
  usedZones,
  selectedItem,
  selectedIds,
  selectedZone,
  onUpdateItem,
  onResizeItemWidth,
  onResizeItemHeight,
  onToggleAutoTrim,
  onChangeTrimParams,
  onToggleBwMode,
  onResetOriginalSize,
  onFitToSheet,
  onFillWidth,
  onSnapItem,
  onRotateItem,
  onDuplicateItem,
  onReorderItem,
  onDeleteItem,
  onGroupAlign,
  onGroupDistribute,
  onGroupRotate,
  onGroupDuplicate,
  onGroupDelete,
  onGroupToggleLock,
  onUpdateZone,
  onDeleteZone,
}) => {
  const sheetArea = sheet.widthMm * sheet.heightMm;
  const usedItemsArea = items.reduce((sum, it) => {
    const aabb = getItemAABB(it);
    return sum + aabb.widthMm * aabb.heightMm;
  }, 0);
  const blockedArea = usedZones.reduce((sum, z) => sum + z.widthMm * z.heightMm, 0);
  const usagePct = Math.min(100, Math.round((usedItemsArea / Math.max(1, sheetArea)) * 100));
  const blockedPct = Math.min(100, Math.round((blockedArea / Math.max(1, sheetArea)) * 100));

  if (selectedZone) {
    return (
      <aside className="app-chrome w-[256px] shrink-0 sa-panel border-l overflow-y-auto p-3.5 space-y-4 select-none">
        <div className="flex items-center justify-between">
          <h2 className="text-[10.5px] font-semibold uppercase tracking-wider" style={{ color: 'var(--danger)' }}>
            Used-Area Blocker
          </h2>
          <button
            type="button"
            onClick={() => onDeleteZone(selectedZone.id)}
            className="sa-btn-icon p-1"
            title="Remove zone"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <label className="block">
          <span className="text-[10px] text-[var(--text-muted)]">Label</span>
          <input
            type="text"
            value={selectedZone.label}
            onChange={(e) => onUpdateZone(selectedZone.id, { label: e.target.value })}
            className="sa-input mt-0.5 w-full h-7 px-2"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <StepperInput
            label="X (mm)"
            value={selectedZone.xMm}
            step={0.5}
            onChange={(v) => onUpdateZone(selectedZone.id, { xMm: round1(v) })}
          />
          <StepperInput
            label="Y (mm)"
            value={selectedZone.yMm}
            step={0.5}
            onChange={(v) => onUpdateZone(selectedZone.id, { yMm: round1(v) })}
          />
          <StepperInput
            label="W (mm)"
            value={selectedZone.widthMm}
            min={5}
            step={0.5}
            onChange={(v) => onUpdateZone(selectedZone.id, { widthMm: round1(Math.max(5, v)) })}
          />
          <StepperInput
            label="H (mm)"
            value={selectedZone.heightMm}
            min={5}
            step={0.5}
            onChange={(v) => onUpdateZone(selectedZone.id, { heightMm: round1(Math.max(5, v)) })}
          />
        </div>

        <p
          className="text-[11px] leading-relaxed rounded-md p-2.5 border text-[var(--text-secondary)]"
          style={{ backgroundColor: 'var(--danger-bg)', borderColor: 'var(--danger-border)' }}
        >
          Already-printed space on a reused sheet. Skipped during print and PDF export, and avoided by Auto-Pack.
        </p>
      </aside>
    );
  }

  if (selectedIds.length > 1) {
    return (
      <aside className="app-chrome w-[256px] shrink-0 sa-panel border-l overflow-y-auto p-3.5 space-y-4 select-none anim-row-in">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[9.5px] uppercase tracking-wider font-semibold text-[var(--text-muted)]">
              Multi-Select
            </div>
            <h2 className="text-xs font-semibold tabular-nums">{selectedIds.length} items selected</h2>
          </div>
          <div className="flex items-center gap-0.5">
            <button type="button" onClick={onGroupDuplicate} className="sa-btn-icon p-1.5" title="Duplicate all">
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={onGroupDelete} className="sa-btn-icon p-1.5" title="Delete all">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Align Group
          </h3>
          <div className="grid grid-cols-6 gap-1">
            {(
              [
                ['left', AlignStartVertical, 'Align Left'],
                ['center-h', AlignCenterVertical, 'Center Horizontally'],
                ['right', AlignEndVertical, 'Align Right'],
                ['top', AlignStartHorizontal, 'Align Top'],
                ['center-v', AlignCenterHorizontal, 'Center Vertically'],
                ['bottom', AlignEndHorizontal, 'Align Bottom'],
              ] as Array<[GroupAlignMode, React.FC<{ className?: string }>, string]>
            ).map(([mode, Icon, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onGroupAlign(mode)}
                className="sa-btn h-7 px-0"
                title={label}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
        </div>

        {selectedIds.length >= 3 && (
          <div className="space-y-1.5">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Distribute Evenly
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" onClick={() => onGroupDistribute('horizontal')} className="sa-btn h-7 text-[11px]">
                <AlignHorizontalDistributeCenter className="w-3.5 h-3.5" /> Horizontal
              </button>
              <button type="button" onClick={() => onGroupDistribute('vertical')} className="sa-btn h-7 text-[11px]">
                <AlignVerticalDistributeCenter className="w-3.5 h-3.5" /> Vertical
              </button>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Batch Actions
          </h3>
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => onGroupRotate(-90)} className="sa-btn h-7 text-[11px]">
              <RotateCcw className="w-3 h-3" /> -90°
            </button>
            <button type="button" onClick={() => onGroupRotate(90)} className="sa-btn h-7 text-[11px]">
              <RotateCw className="w-3 h-3" /> +90°
            </button>
            <button type="button" onClick={() => onGroupToggleLock(true)} className="sa-btn h-7 text-[11px]">
              <Lock className="w-3 h-3" /> Lock All
            </button>
            <button type="button" onClick={() => onGroupToggleLock(false)} className="sa-btn h-7 text-[11px]">
              <Unlock className="w-3 h-3" /> Unlock All
            </button>
          </div>
        </div>

        <p className="text-[10.5px] text-[var(--text-muted)] leading-relaxed pt-2 border-t border-[var(--border)]">
          Drag any selected item on the sheet to move the whole group together. Use <kbd className="font-mono text-[9.5px] px-1 rounded sa-subtle border">Shift+Click</kbd> to add/remove items.
        </p>
      </aside>
    );
  }

  if (!selectedItem) {
    return (
      <aside className="app-chrome w-[256px] shrink-0 sa-panel border-l overflow-y-auto p-3.5 space-y-5 select-none">
        <div>
          <h2 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
            Sheet Summary
          </h2>
          <div className="rounded-md sa-subtle border p-3 space-y-2">
            <div className="flex justify-between text-[11.5px]">
              <span className="text-[var(--text-muted)]">Paper</span>
              <span className="font-medium tabular-nums">
                {sheet.widthMm} × {sheet.heightMm} mm
              </span>
            </div>
            <div className="flex justify-between text-[11.5px]">
              <span className="text-[var(--text-muted)]">Content area</span>
              <span className="font-medium tabular-nums">{usagePct}%</span>
            </div>
            {blockedPct > 0 && (
              <div className="flex justify-between text-[11.5px]">
                <span className="text-[var(--text-muted)]">Blocked (used)</span>
                <span className="font-medium tabular-nums" style={{ color: 'var(--danger)' }}>
                  {blockedPct}%
                </span>
              </div>
            )}
            <div className="h-1.5 w-full rounded-full bg-[var(--border)] overflow-hidden flex">
              <div
                className="h-full transition-all duration-300"
                style={{ width: `${usagePct}%`, backgroundColor: 'var(--text-primary)' }}
              />
              <div
                className="h-full transition-all duration-300"
                style={{ width: `${Math.min(100 - usagePct, blockedPct)}%`, backgroundColor: 'var(--danger)' }}
              />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <Printer className="w-3.5 h-3.5" />
            Universal Print Settings
          </h2>
          <div className="rounded-md sa-subtle border p-3 text-[11px] text-[var(--text-secondary)] space-y-1.5 leading-snug">
            <p className="text-[var(--text-primary)] font-medium">For any laser, inkjet, or thermal printer:</p>
            <ul className="space-y-1 pt-0.5">
              <li className="flex justify-between"><span>Scale</span><span className="font-medium text-[var(--text-primary)]">100% / Actual size</span></li>
              <li className="flex justify-between"><span>Paper size</span><span className="font-medium text-[var(--text-primary)] uppercase">{sheet.preset === 'label4x6' ? '4×6"' : sheet.preset}</span></li>
              <li className="flex justify-between"><span>Margins</span><span className="font-medium text-[var(--text-primary)]">None</span></li>
              <li className="flex justify-between"><span>Headers &amp; footers</span><span className="font-medium text-[var(--text-primary)]">Off</span></li>
            </ul>
            <p className="text-[10.5px] text-[var(--text-muted)] pt-1.5 border-t border-[var(--border)]">
              Export PDF locks exact millimeter placement so no browser or driver re-centers it.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <h2 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Shortcuts
          </h2>
          <div className="text-[11px] text-[var(--text-secondary)] space-y-1.5">
            {[
              ['Nudge 1 / 5 mm', 'Arrows / Shift'],
              ['Paste image', 'Ctrl + V'],
              ['Rotate 90°', 'R'],
              ['Duplicate', 'Ctrl + D'],
              ['Undo / Redo', 'Ctrl + Z / Y'],
              ['Fit viewport', 'Ctrl + 0'],
              ['Delete selected', 'Del'],
            ].map(([label, key]) => (
              <div key={label} className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">{label}</span>
                <kbd className="font-mono text-[9.5px] px-1.5 py-0.5 rounded sa-subtle border text-[var(--text-primary)]">
                  {key}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      </aside>
    );
  }

  const natural = getActiveNaturalMm(selectedItem);
  const scalePct = natural
    ? Math.round((selectedItem.widthMm / Math.max(natural.widthMm, 0.1)) * 100)
    : 100;
  const crop = normalizeCrop(selectedItem.crop);
  const opacityPct = Math.round((selectedItem.opacity ?? 1) * 100);

  const updateCropField = (field: keyof CropInsets, val: number) => {
    const next: CropInsets = { ...crop, [field]: round1(Math.max(0, val)) };
    onUpdateItem(selectedItem.id, { crop: next });
  };

  return (
    <aside className="app-chrome w-[256px] shrink-0 sa-panel border-l overflow-y-auto divide-y divide-[var(--border)] select-none">
      {/* Header */}
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[9.5px] uppercase tracking-wider font-semibold text-[var(--text-muted)]">
              {selectedItem.kind === 'pdf' ? 'PDF Page' : selectedItem.kind === 'text' ? 'Text Note' : 'Image'}
            </div>
            <div className="text-xs font-semibold truncate" title={selectedItem.name}>
              {selectedItem.name}
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onUpdateItem(selectedItem.id, { locked: !selectedItem.locked })}
              className={`sa-btn-icon p-1.5 ${selectedItem.locked ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]' : ''}`}
              title={selectedItem.locked ? 'Unlock position' : 'Lock position'}
            >
              {selectedItem.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onDuplicateItem(selectedItem.id)}
              className="sa-btn-icon p-1.5"
              title="Duplicate (Ctrl+D)"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteItem(selectedItem.id)}
              className="sa-btn-icon p-1.5"
              title="Delete (Del)"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 3x3 Alignment Matrix */}
        <div className="grid grid-cols-5 gap-1">
          {(
            [
              ['tl', 'TL'],
              ['tr', 'TR'],
              ['bl', 'BL'],
              ['br', 'BR'],
              ['center', 'C'],
            ] as Array<[SnapTarget, string]>
          ).map(([target, label]) => (
            <button
              key={target}
              type="button"
              disabled={selectedItem.locked}
              onClick={() => onSnapItem(selectedItem.id, target)}
              className="sa-btn h-6.5 text-[10.5px] px-0"
              title={`Align to ${target.toUpperCase()}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            disabled={selectedItem.locked}
            onClick={() => onFitToSheet(selectedItem.id)}
            className="sa-btn h-6.5 text-[10.5px]"
          >
            <Maximize className="w-3 h-3" /> Fit Sheet
          </button>
          <button
            type="button"
            disabled={selectedItem.locked}
            onClick={() => onFillWidth(selectedItem.id)}
            className="sa-btn h-6.5 text-[10.5px]"
          >
            <MoveHorizontal className="w-3 h-3" /> Fill Width
          </button>
        </div>
      </div>

      {/* Position, Size & Appearance */}
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Transform
          </h3>
          <button
            type="button"
            onClick={() =>
              onUpdateItem(selectedItem.id, { lockAspect: !selectedItem.lockAspect }, false)
            }
            className={`sa-btn h-5.5 px-1.5 text-[9.5px] ${
              selectedItem.lockAspect ? 'bg-[var(--bg-subtle)]' : 'opacity-60'
            }`}
            title="Lock aspect ratio while resizing"
          >
            {selectedItem.lockAspect ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
            Ratio
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <StepperInput
            label="X (mm)"
            value={selectedItem.xMm}
            step={0.5}
            onChange={(v) => onUpdateItem(selectedItem.id, { xMm: round1(v) })}
          />
          <StepperInput
            label="Y (mm)"
            value={selectedItem.yMm}
            step={0.5}
            onChange={(v) => onUpdateItem(selectedItem.id, { yMm: round1(v) })}
          />
          <StepperInput
            label="W (mm)"
            value={selectedItem.widthMm}
            min={4}
            step={0.5}
            onChange={(v) => onResizeItemWidth(selectedItem.id, v)}
          />
          <StepperInput
            label="H (mm)"
            value={selectedItem.heightMm}
            min={4}
            step={0.5}
            onChange={(v) => onResizeItemHeight(selectedItem.id, v)}
          />
        </div>

        {natural && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
              <span>Scale</span>
              <span className="flex items-center gap-2 tabular-nums">
                {scalePct}%
                <button
                  type="button"
                  onClick={() => onResetOriginalSize(selectedItem.id)}
                  className="text-[var(--text-primary)] hover:underline font-medium cursor-pointer"
                >
                  100%
                </button>
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={200}
              value={Math.max(15, Math.min(200, scalePct))}
              onChange={(e) => {
                const pct = Number(e.target.value) / 100;
                onResizeItemWidth(selectedItem.id, round1(natural.widthMm * pct));
              }}
              className="w-full h-1.5 cursor-pointer"
            />
          </div>
        )}

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
            <span>Opacity</span>
            <span className="tabular-nums text-[var(--text-primary)]">{opacityPct}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            value={opacityPct}
            onChange={(e) =>
              onUpdateItem(selectedItem.id, { opacity: Number(e.target.value) / 100 }, false)
            }
            className="w-full h-1.5 cursor-pointer"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
            <span>Rotation</span>
            <span className="tabular-nums font-medium text-[var(--text-primary)]">{selectedItem.rotation}°</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() => onRotateItem(selectedItem.id, -90)}
              className="sa-btn h-6.5 text-[10.5px]"
            >
              <RotateCcw className="w-3 h-3" /> -90°
            </button>
            <button
              type="button"
              onClick={() => onUpdateItem(selectedItem.id, { rotation: 0 })}
              className="sa-btn h-6.5 text-[10.5px]"
            >
              0°
            </button>
            <button
              type="button"
              onClick={() => onRotateItem(selectedItem.id, 90)}
              className="sa-btn h-6.5 text-[10.5px]"
            >
              <RotateCw className="w-3 h-3" /> +90°
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => onReorderItem(selectedItem.id, 'up')}
            className="sa-btn h-6.5 text-[10.5px]"
          >
            <ArrowUp className="w-3 h-3" /> Forward
          </button>
          <button
            type="button"
            onClick={() => onReorderItem(selectedItem.id, 'down')}
            className="sa-btn h-6.5 text-[10.5px]"
          >
            <ArrowDown className="w-3 h-3" /> Backward
          </button>
        </div>
      </div>

      {/* Auto-Trim & Manual Crop (media only) */}
      {(selectedItem.kind === 'image' || selectedItem.kind === 'pdf') && selectedItem.media && (
        <div className="p-3.5 space-y-2.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <Crop className="w-3.5 h-3.5" />
            Border Trim &amp; Crop
          </h3>
          <ToggleSwitch
            label="Auto-trim white borders"
            checked={Boolean(selectedItem.autoTrim)}
            onChange={(v) => onToggleAutoTrim(selectedItem.id, v)}
          />

          {selectedItem.media.hasTrimmedDiff ? (
            <p className="text-[10.5px] sa-subtle border rounded px-2 py-1.5 tabular-nums text-[var(--text-secondary)]">
              {selectedItem.autoTrim ? 'Auto-trimmed: ' : 'Trimmable to: '}
              <span className="font-medium text-[var(--text-primary)]">
                {selectedItem.media.trimmedWidthMm}×{selectedItem.media.trimmedHeightMm} mm
              </span>
            </p>
          ) : (
            <p className="text-[10.5px] text-[var(--text-muted)]">
              No excess white border detected.
            </p>
          )}

          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-[var(--text-muted)]">
              <span>Trim sensitivity</span>
              <span className="tabular-nums">{selectedItem.media.trimThreshold}</span>
            </div>
            <input
              type="range"
              min={200}
              max={253}
              value={selectedItem.media.trimThreshold}
              onChange={(e) =>
                onChangeTrimParams(
                  selectedItem.id,
                  Number(e.target.value),
                  selectedItem.media!.trimPaddingMm ?? 1.2
                )
              }
              className="w-full h-1.5 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-[var(--text-muted)]">
              <span>Border padding (mm)</span>
              <span className="tabular-nums">{(selectedItem.media.trimPaddingMm ?? 1.2).toFixed(1)} mm</span>
            </div>
            <input
              type="range"
              min={0}
              max={8}
              step={0.5}
              value={selectedItem.media.trimPaddingMm ?? 1.2}
              onChange={(e) =>
                onChangeTrimParams(
                  selectedItem.id,
                  selectedItem.media!.trimThreshold,
                  Number(e.target.value)
                )
              }
              className="w-full h-1.5 cursor-pointer"
            />
          </div>

          {/* Crisp B&W Barcode Mode */}
          <div className="pt-2 border-t border-[var(--border)] space-y-2">
            <h4 className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <Contrast className="w-3 h-3" />
              Crisp B&amp;W Label Mode
            </h4>
            <ToggleSwitch
              label="High-contrast pure B&W"
              description="Sharpens gray barcodes for laser & thermal printers"
              checked={Boolean(selectedItem.bwMode)}
              onChange={(v) =>
                onToggleBwMode(selectedItem.id, v, selectedItem.bwThreshold ?? 185)
              }
            />
            {selectedItem.bwMode && (
              <div className="space-y-1 anim-row-in">
                <div className="flex justify-between text-[10px] text-[var(--text-muted)]">
                  <span>B&amp;W threshold</span>
                  <span className="tabular-nums">{selectedItem.bwThreshold ?? 185}</span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={235}
                  value={selectedItem.bwThreshold ?? 185}
                  onChange={(e) =>
                    onToggleBwMode(selectedItem.id, true, Number(e.target.value))
                  }
                  className="w-full h-1.5 cursor-pointer"
                />
              </div>
            )}
          </div>

          <div className="pt-1 border-t border-[var(--border)] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider font-medium">
                Manual Crop (mm)
              </span>
              {hasCrop(selectedItem.crop) && (
                <button
                  type="button"
                  onClick={() => onUpdateItem(selectedItem.id, { crop: undefined })}
                  className="text-[10px] text-[var(--text-primary)] hover:underline cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <StepperInput label="Top" value={crop.topMm} min={0} step={0.5} onChange={(v) => updateCropField('topMm', v)} />
              <StepperInput label="Bottom" value={crop.bottomMm} min={0} step={0.5} onChange={(v) => updateCropField('bottomMm', v)} />
              <StepperInput label="Left" value={crop.leftMm} min={0} step={0.5} onChange={(v) => updateCropField('leftMm', v)} />
              <StepperInput label="Right" value={crop.rightMm} min={0} step={0.5} onChange={(v) => updateCropField('rightMm', v)} />
            </div>
          </div>
        </div>
      )}

      {/* Text Styling */}
      {selectedItem.kind === 'text' && (
        <div className="p-3.5 space-y-2.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Typography
          </h3>
          <textarea
            rows={3}
            value={selectedItem.text ?? ''}
            onChange={(e) => onUpdateItem(selectedItem.id, { text: e.target.value })}
            className="sa-input w-full p-2 resize-y"
            placeholder="Enter note text…"
          />

          <div className="flex items-center gap-2">
            <StepperInput
              label="Size (pt)"
              value={selectedItem.fontSizePt ?? 12}
              min={6}
              max={96}
              step={1}
              onChange={(v) =>
                onUpdateItem(selectedItem.id, { fontSizePt: Math.max(6, Math.min(96, Math.round(v))) })
              }
            />
            <div className="pt-4 flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateItem(selectedItem.id, {
                    fontWeight: selectedItem.fontWeight === 'bold' ? 'normal' : 'bold',
                  })
                }
                className={`h-7 w-7 rounded border flex items-center justify-center cursor-pointer transition ${
                  selectedItem.fontWeight === 'bold'
                    ? 'bg-[var(--btn-primary-bg)] border-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                    : 'sa-btn'
                }`}
                title="Bold"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              {(['left', 'center', 'right'] as TextAlign[]).map((align) => {
                const Icon =
                  align === 'left' ? AlignLeft : align === 'center' ? AlignCenter : AlignRight;
                return (
                  <button
                    key={align}
                    type="button"
                    onClick={() => onUpdateItem(selectedItem.id, { textAlign: align })}
                    className={`h-7 w-7 rounded border flex items-center justify-center cursor-pointer transition ${
                      (selectedItem.textAlign ?? 'left') === align
                        ? 'bg-[var(--bg-active)] border-[var(--border-strong)] text-[var(--text-primary)]'
                        : 'sa-btn'
                    }`}
                    title={`Align ${align}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {TEXT_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onUpdateItem(selectedItem.id, { color: hex })}
                className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                  (selectedItem.color ?? '#111111') === hex
                    ? 'border-[var(--text-primary)] scale-110'
                    : 'border-[var(--border)]'
                }`}
                style={{ backgroundColor: hex }}
                title={hex}
              />
            ))}
          </div>
        </div>
      )}

      {/* Whiteout / Cover Box styling */}
      {selectedItem.kind === 'rect' && (
        <div className="p-3.5 space-y-2.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Cover Box Style
          </h3>
          <div className="flex items-center gap-1.5">
            {['#ffffff', '#f5f5f5', '#111111', '#991b1b', '#e5e7eb'].map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onUpdateItem(selectedItem.id, { fillColor: hex })}
                className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                  (selectedItem.fillColor ?? '#ffffff') === hex
                    ? 'border-[var(--text-primary)] scale-110'
                    : 'border-[var(--border)]'
                }`}
                style={{ backgroundColor: hex }}
                title={`Fill ${hex}`}
              />
            ))}
          </div>
          <StepperInput
            label="Border width (mm)"
            value={selectedItem.strokeWidthMm ?? 0}
            min={0}
            max={4}
            step={0.2}
            onChange={(v) => onUpdateItem(selectedItem.id, { strokeWidthMm: v })}
          />
        </div>
      )}

      {/* Stamp styling */}
      {selectedItem.kind === 'stamp' && (
        <div className="p-3.5 space-y-2.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Stamp Text &amp; Color
          </h3>
          <input
            type="text"
            value={selectedItem.text ?? selectedItem.stampKind ?? 'STAMP'}
            onChange={(e) => onUpdateItem(selectedItem.id, { text: e.target.value.toUpperCase() }, false)}
            className="sa-input w-full h-7.5 px-2 text-xs font-bold tracking-wider"
          />
          <div className="flex items-center gap-1.5">
            {TEXT_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onUpdateItem(selectedItem.id, { color: hex })}
                className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                  (selectedItem.color ?? '#111111') === hex
                    ? 'border-[var(--text-primary)] scale-110'
                    : 'border-[var(--border)]'
                }`}
                style={{ backgroundColor: hex }}
                title={hex}
              />
            ))}
          </div>
        </div>
      )}

      {/* Drawing stroke styling */}
      {selectedItem.kind === 'draw' && (
        <div className="p-3.5 space-y-2.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Stroke Style
          </h3>
          <StepperInput
            label="Thickness (mm)"
            value={selectedItem.strokeWidthMm ?? 0.7}
            min={0.2}
            max={12}
            step={0.2}
            onChange={(v) => onUpdateItem(selectedItem.id, { strokeWidthMm: v })}
          />
          <div className="flex items-center gap-1.5">
            {['#111111', '#991b1b', '#1d4ed8', '#166534', '#fde047', '#737373'].map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onUpdateItem(selectedItem.id, { color: hex })}
                className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                  (selectedItem.color ?? '#111111') === hex
                    ? 'border-[var(--text-primary)] scale-110'
                    : 'border-[var(--border)]'
                }`}
                style={{ backgroundColor: hex }}
                title={hex}
              />
            ))}
          </div>
        </div>
      )}
    </aside>
  );
};
