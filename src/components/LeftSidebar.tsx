import React, { useState } from 'react';
import {
  Ban,
  BookmarkPlus,
  Copy,
  FileImage,
  FileText,
  GripVertical,
  Layers,
  Lock,
  Trash2,
  Type,
} from 'lucide-react';
import {
  GuideSettings,
  Orientation,
  PaperPresetId,
  Selection,
  SheetConfig,
  SheetItem,
  SheetPresetTemplate,
  UsedZone,
  UsedZonePreset,
} from '../types';
import { isItemSelected } from '../lib/units';
import { CustomSelect, StepperInput, ToggleSwitch } from './Controls';
import {
  AutoPackIcon,
  Grid2Icon,
  Grid4Icon,
  Grid6Icon,
  PackSheetsIcon,
  SeparateSheetsIcon,
} from './Icons';

interface LeftSidebarProps {
  sheet: SheetConfig;
  guides: GuideSettings;
  items: SheetItem[];
  usedZones: UsedZone[];
  selection: Selection | null;
  isDrawingZone: boolean;
  presets: SheetPresetTemplate[];
  onApplyPreset: (preset: SheetPresetTemplate) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onSheetChange: (patch: Partial<SheetConfig>) => void;
  onPresetChange: (preset: PaperPresetId) => void;
  onOrientationChange: (orientation: Orientation) => void;
  onGuidesChange: (patch: Partial<GuideSettings>) => void;
  onApplyGrid: (count: 2 | 4 | 6) => void;
  onAutoPack: () => void;
  onSplitItemsToSheets: () => void;
  onAutoAlignAcrossSheets: () => void;
  onToggleDrawZone: () => void;
  onAddUsedPreset: (preset: UsedZonePreset) => void;
  onClearZones: () => void;
  onSelect: (sel: Selection | null) => void;
  onRenameItem: (id: string, name: string) => void;
  onMoveItemOrder: (dragId: string, targetId: string) => void;
  onDuplicateItem: (id: string) => void;
  onToggleLockItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onDeleteZone: (id: string) => void;
  onClearAllItems: () => void;
}

const PRESET_BUTTONS: Array<[PaperPresetId, string]> = [
  ['a4', 'A4'],
  ['a5', 'A5'],
  ['letter', 'Letter'],
  ['legal', 'Legal'],
  ['label4x6', '4×6"'],
  ['custom', 'Custom'],
];

const GRID_OPTIONS = [
  { value: 5, label: '5 mm' },
  { value: 10, label: '10 mm' },
  { value: 20, label: '20 mm' },
];

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  sheet,
  guides,
  items,
  usedZones,
  selection,
  isDrawingZone,
  presets,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  onSheetChange,
  onPresetChange,
  onOrientationChange,
  onGuidesChange,
  onApplyGrid,
  onAutoPack,
  onSplitItemsToSheets,
  onAutoAlignAcrossSheets,
  onToggleDrawZone,
  onAddUsedPreset,
  onClearZones,
  onSelect,
  onRenameItem,
  onMoveItemOrder,
  onDuplicateItem,
  onToggleLockItem,
  onDeleteItem,
  onDeleteZone,
  onClearAllItems,
}) => {
  const [selectedPresetId, setSelectedPresetId] = useState(presets[0]?.id ?? '');
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [draftLayerName, setDraftLayerName] = useState('');
  const [dragLayerId, setDragLayerId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const multiPageMediaCount = items.filter((it) => it.kind === 'pdf' || it.kind === 'image').length;
  const activePresetObj = presets.find((p) => p.id === selectedPresetId);

  const commitLayerRename = () => {
    if (editingLayerId && draftLayerName.trim()) {
      onRenameItem(editingLayerId, draftLayerName.trim());
    }
    setEditingLayerId(null);
  };

  return (
    <aside className="app-chrome w-[262px] shrink-0 sa-panel border-r overflow-y-auto flex flex-col divide-y divide-[var(--border)] select-none">
      {/* 0. Saved Sheet Presets */}
      <section className="p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Saved Presets
          </h2>
          <button
            type="button"
            onClick={() => {
              const name = window.prompt('Save current sheet setup & blocked zones as:', `${sheet.preset.toUpperCase()} Custom`);
              if (name && name.trim()) onSavePreset(name.trim());
            }}
            className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
            title="Save current sheet size, margins & used-area blockers as a reusable preset"
          >
            <BookmarkPlus className="w-3 h-3" /> Save
          </button>
        </div>
        <div className="flex items-center gap-1">
          <CustomSelect
            value={selectedPresetId}
            options={presets.map((p) => ({ value: p.id, label: p.name }))}
            onChange={(id) => {
              setSelectedPresetId(id);
              const found = presets.find((p) => p.id === id);
              if (found) onApplyPreset(found);
            }}
          />
          {activePresetObj && !activePresetObj.builtIn && (
            <button
              type="button"
              onClick={() => {
                onDeletePreset(activePresetObj.id);
                setSelectedPresetId(presets[0]?.id ?? '');
              }}
              className="sa-btn-icon h-7 w-7 border border-[var(--border)] shrink-0"
              title="Delete custom preset"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </section>

      {/* 1. Sheet Setup */}
      <section className="p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Paper Sheet
          </h2>
          <span className="text-[10px] font-medium text-[var(--text-muted)] tabular-nums">
            {sheet.widthMm} × {sheet.heightMm} mm
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1 sa-segment">
          {PRESET_BUTTONS.map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              data-active={sheet.preset === preset}
              onClick={() => onPresetChange(preset)}
              className="sa-segment-btn h-6.5"
            >
              {label}
            </button>
          ))}
        </div>

        {sheet.preset === 'custom' && (
          <div className="grid grid-cols-2 gap-2 anim-row-in">
            <StepperInput
              label="Width (mm)"
              value={sheet.widthMm}
              min={40}
              max={1000}
              step={1}
              onChange={(v) => onSheetChange({ widthMm: v })}
            />
            <StepperInput
              label="Height (mm)"
              value={sheet.heightMm}
              min={40}
              max={1000}
              step={1}
              onChange={(v) => onSheetChange({ heightMm: v })}
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-1 sa-segment">
          {(['portrait', 'landscape'] as Orientation[]).map((orient) => (
            <button
              key={orient}
              type="button"
              data-active={sheet.orientation === orient}
              onClick={() => onOrientationChange(orient)}
              className="sa-segment-btn h-6.5 capitalize"
            >
              {orient}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <StepperInput
            compact
            label="Margin"
            value={sheet.marginMm}
            min={0}
            max={30}
            step={0.5}
            onChange={(v) => onSheetChange({ marginMm: v })}
          />
          <StepperInput
            compact
            label="Gap"
            value={sheet.gapMm}
            min={0}
            max={30}
            step={0.5}
            onChange={(v) => onSheetChange({ gapMm: v })}
          />
          <CustomSelect
            label="Grid"
            value={sheet.gridStepMm}
            options={GRID_OPTIONS}
            onChange={(v) => onSheetChange({ gridStepMm: v })}
          />
        </div>
      </section>

      {/* 2. Quick Layouts */}
      <section className="p-3.5 space-y-2">
        <h2 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Quick Layouts
        </h2>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => onApplyGrid(2)}
            disabled={items.length === 0}
            className="sa-btn h-7.5 px-1.5 text-[11px]"
            title="Tile 1 item into 2 copies, or arrange items in 2-up"
          >
            <Grid2Icon className="w-3.5 h-3.5 opacity-80" />
            2-Up
          </button>
          <button
            type="button"
            onClick={() => onApplyGrid(4)}
            disabled={items.length === 0}
            className="sa-btn h-7.5 px-1.5 text-[11px]"
            title="Tile 1 item into 4 copies, or arrange items in 4-up"
          >
            <Grid4Icon className="w-3.5 h-3.5 opacity-80" />
            4-Up
          </button>
          <button
            type="button"
            onClick={() => onApplyGrid(6)}
            disabled={items.length === 0}
            className="sa-btn h-7.5 px-1.5 text-[11px]"
            title="Tile 1 item into 6 copies, or arrange items in 6-up"
          >
            <Grid6Icon className="w-3.5 h-3.5 opacity-80" />
            6-Up
          </button>
        </div>
        <button
          type="button"
          onClick={onAutoPack}
          disabled={items.length === 0}
          className="sa-btn-primary w-full h-8 text-[11px]"
          title="Pack all items tightly into free space while avoiding Used areas"
        >
          <AutoPackIcon className="w-3.5 h-3.5" />
          Auto-Pack Sheet
        </button>
      </section>

      {/* 3. Used-Area Blocker */}
      <section className="p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Used Area Blocker
          </h2>
          {usedZones.length > 0 && (
            <button
              type="button"
              onClick={onClearZones}
              className="text-[10px] font-medium text-[var(--danger)] hover:underline cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
        <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
          Block already-printed areas on reused sheets. Never printed.
        </p>

        <button
          type="button"
          onClick={onToggleDrawZone}
          className={`w-full h-7.5 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1.5 border transition cursor-pointer ${
            isDrawingZone
              ? 'bg-[var(--danger)] border-[var(--danger)] text-white anim-pulse'
              : 'sa-btn'
          }`}
        >
          <Ban className="w-3.5 h-3.5" />
          {isDrawingZone ? 'Drag on Sheet (Esc)' : 'Draw Used Zone'}
        </button>

        <div className="grid grid-cols-2 gap-1">
          {(
            [
              ['top-half', 'Top Half'],
              ['bottom-half', 'Bottom Half'],
              ['left-half', 'Left Half'],
              ['right-half', 'Right Half'],
            ] as Array<[UsedZonePreset, string]>
          ).map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              onClick={() => onAddUsedPreset(preset)}
              className="sa-btn h-6.5 text-[10.5px] text-[var(--text-secondary)]"
            >
              + {label}
            </button>
          ))}
        </div>

        {usedZones.length > 0 && (
          <div className="space-y-1 pt-0.5">
            {usedZones.map((zone) => {
              const active = selection?.type === 'zone' && selection.id === zone.id;
              return (
                <div
                  key={zone.id}
                  onClick={() => onSelect({ type: 'zone', id: zone.id })}
                  className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded text-[11px] cursor-pointer transition border anim-row-in ${
                    active
                      ? 'bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--text-primary)]'
                      : 'border-transparent hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="truncate flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: 'var(--danger)' }} />
                    {zone.label}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteZone(zone.id);
                    }}
                    className="sa-btn-icon p-0.5"
                    title="Remove used zone"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Guides & Finishing Marks (sleek animated switches) */}
      <section className="p-3.5 space-y-1.5">
        <h2 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
          Guides &amp; Marks
        </h2>
        <ToggleSwitch
          label="Auto-trim white borders"
          checked={guides.autoTrimOnUpload}
          onChange={(v) => onGuidesChange({ autoTrimOnUpload: v })}
        />
        <ToggleSwitch
          label="Show mm rulers"
          checked={guides.showRulers}
          onChange={(v) => onGuidesChange({ showRulers: v })}
        />
        <ToggleSwitch
          label="Show safe margin"
          checked={guides.showMargin}
          onChange={(v) => onGuidesChange({ showMargin: v })}
        />
        <ToggleSwitch
          label="Show grid overlay"
          checked={guides.showGrid}
          onChange={(v) => onGuidesChange({ showGrid: v })}
        />
        <ToggleSwitch
          label="Magnetic snap guides"
          checked={guides.snapEnabled}
          onChange={(v) => onGuidesChange({ snapEnabled: v })}
        />
        <ToggleSwitch
          label="Print dashed cut lines"
          checked={guides.showCutLines}
          onChange={(v) => onGuidesChange({ showCutLines: v })}
        />
        <ToggleSwitch
          label="Print corner crop marks"
          checked={guides.showCropMarks}
          onChange={(v) => onGuidesChange({ showCropMarks: v })}
        />
      </section>

      {/* 5. Layers + Multi-Page Actions */}
      <section className="p-3.5 space-y-2 flex-1">
        <div className="flex items-center justify-between">
          <h2 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <Layers className="w-3 h-3" />
            Layers ({items.length})
          </h2>
          {items.length > 0 && (
            <button
              type="button"
              onClick={onClearAllItems}
              className="text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer transition"
            >
              Clear
            </button>
          )}
        </div>

        {/* Multi-page reorganization controls */}
        {multiPageMediaCount >= 2 && (
          <div className="grid grid-cols-2 gap-1 anim-row-in">
            <button
              type="button"
              onClick={onSplitItemsToSheets}
              className="sa-btn h-7 px-1.5 text-[10px]"
              title="Move each item/page onto its own separate sheet tab"
            >
              <SeparateSheetsIcon className="w-3.5 h-3.5 opacity-80" />
              Split Pages
            </button>
            <button
              type="button"
              onClick={onAutoAlignAcrossSheets}
              className="sa-btn h-7 px-1.5 text-[10px]"
              title="Auto-align items across sheets by size and page number"
            >
              <PackSheetsIcon className="w-3.5 h-3.5 opacity-80" />
              Align Pages
            </button>
          </div>
        )}

        {items.length === 0 ? (
          <div className="text-[11px] text-[var(--text-muted)] py-4 text-center border border-dashed border-[var(--border-strong)] rounded-md">
            Drop PDFs, images, or paste (Ctrl+V)
          </div>
        ) : (
          <div className="space-y-1">
            {[...items].reverse().map((item) => {
              const active = isItemSelected(selection, item.id);
              const isEditing = editingLayerId === item.id;
              const isDropTarget = dropTargetId === item.id && dragLayerId !== item.id;
              const Icon =
                item.kind === 'pdf' ? FileText : item.kind === 'text' ? Type : FileImage;
              return (
                <div
                  key={item.id}
                  draggable={!isEditing}
                  onDragStart={() => setDragLayerId(item.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropTargetId(item.id);
                  }}
                  onDragLeave={() => {
                    if (dropTargetId === item.id) setDropTargetId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragLayerId && dragLayerId !== item.id) {
                      onMoveItemOrder(dragLayerId, item.id);
                    }
                    setDragLayerId(null);
                    setDropTargetId(null);
                  }}
                  onDragEnd={() => {
                    setDragLayerId(null);
                    setDropTargetId(null);
                  }}
                  onClick={(e) => {
                    if (e.shiftKey) {
                      const cur = selection?.type === 'item' ? selection.ids ?? [selection.id] : [];
                      const next = cur.includes(item.id)
                        ? cur.filter((x) => x !== item.id)
                        : [...cur, item.id];
                      onSelect(next.length ? { type: 'item', id: next[next.length - 1], ids: next } : null);
                    } else {
                      onSelect({ type: 'item', id: item.id, ids: [item.id] });
                    }
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingLayerId(item.id);
                    setDraftLayerName(item.name);
                  }}
                  title="Drag to reorder · Double-click to rename · Shift+Click to multi-select"
                  className={`group flex items-center justify-between gap-1 px-1.5 py-1.5 rounded-md text-[11.5px] cursor-pointer transition border anim-row-in ${
                    isDropTarget
                      ? 'border-t-2 border-t-[var(--text-primary)] border-x-transparent border-b-transparent'
                      : active
                      ? 'bg-[var(--bg-subtle)] border-[var(--border-strong)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="flex items-center gap-1 min-w-0">
                    <GripVertical className="w-3 h-3 shrink-0 opacity-30 group-hover:opacity-70 cursor-grab" />
                    <Icon className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <div className="min-w-0 leading-tight">
                      {isEditing ? (
                        <input
                          autoFocus
                          value={draftLayerName}
                          onChange={(e) => setDraftLayerName(e.target.value)}
                          onBlur={commitLayerRename}
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitLayerRename();
                            if (e.key === 'Escape') setEditingLayerId(null);
                          }}
                          className="sa-input h-5 px-1 text-[11px] w-28"
                        />
                      ) : (
                        <div className="truncate font-medium flex items-center gap-1">
                          <span className="truncate">{item.name}</span>
                          {item.locked && <Lock className="w-2.5 h-2.5 shrink-0 opacity-60" />}
                        </div>
                      )}
                      <div className="text-[9.5px] text-[var(--text-muted)] tabular-nums">
                        {item.widthMm}×{item.heightMm} mm
                        {item.pageNumber !== undefined ? ` · p.${item.pageNumber}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLockItem(item.id);
                      }}
                      className="sa-btn-icon p-1"
                      title={item.locked ? 'Unlock item' : 'Lock item position'}
                    >
                      <Lock className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateItem(item.id);
                      }}
                      className="sa-btn-icon p-1"
                      title="Duplicate (Ctrl+D)"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteItem(item.id);
                      }}
                      className="sa-btn-icon p-1"
                      title="Delete (Del)"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </aside>
  );
};
