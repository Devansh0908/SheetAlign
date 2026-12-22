import React, { useMemo, useState } from 'react';
import { FileText, X } from 'lucide-react';
import { MediaAsset } from '../types';
import { ToggleSwitch } from './Controls';
import { LayersModeIcon, PackSheetsIcon, SeparateSheetsIcon } from './Icons';

export type PdfPlacementMode = 'separate-sheets' | 'layers' | 'auto-pack-sheets';

export interface PendingPdfImport {
  fileName: string;
  pages: Array<{ pageNumber: number; name: string; media: MediaAsset }>;
}

interface PdfImportModalProps {
  pending: PendingPdfImport | null;
  defaultAutoTrim: boolean;
  onCancel: () => void;
  onConfirm: (opts: {
    mode: PdfPlacementMode;
    selectedPageIndices: number[];
    autoTrim: boolean;
    addPageNumbers: boolean;
  }) => void;
}

/**
 * Parses a page range string like "1-3, 5, 7-9" into 0-based indices.
 */
function parsePageRange(input: string, totalPages: number): number[] {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed === 'all') {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const set = new Set<number>();
  for (const part of trimmed.split(',')) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes('-')) {
      const [aStr, bStr] = token.split('-');
      const a = parseInt(aStr, 10);
      const b = parseInt(bStr, 10);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        const lo = Math.max(1, Math.min(a, b));
        const hi = Math.min(totalPages, Math.max(a, b));
        for (let p = lo; p <= hi; p++) set.add(p - 1);
      }
    } else {
      const p = parseInt(token, 10);
      if (Number.isFinite(p) && p >= 1 && p <= totalPages) set.add(p - 1);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export const PdfImportModal: React.FC<PdfImportModalProps> = ({
  pending,
  defaultAutoTrim,
  onCancel,
  onConfirm,
}) => {
  const [mode, setMode] = useState<PdfPlacementMode>('auto-pack-sheets');
  const [rangeText, setRangeText] = useState('');
  const [autoTrim, setAutoTrim] = useState(defaultAutoTrim);
  const [addPageNumbers, setAddPageNumbers] = useState(false);

  const selectedIndices = useMemo(() => {
    if (!pending) return [];
    return parsePageRange(rangeText, pending.pages.length);
  }, [pending, rangeText]);

  if (!pending) return null;

  const first = pending.pages[0]?.media;
  const trimCount = selectedIndices.filter((i) => pending.pages[i]?.media.hasTrimmedDiff).length;

  const modes: Array<{
    id: PdfPlacementMode;
    title: string;
    desc: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    {
      id: 'auto-pack-sheets',
      title: 'Auto-Align Across Sheets',
      desc: 'Packs trimmed pages by size & page order, creating extra sheets only when full.',
      Icon: PackSheetsIcon,
    },
    {
      id: 'separate-sheets',
      title: 'Separate Sheets (1 per page)',
      desc: 'Places each PDF page on its own sheet tab in exact page order.',
      Icon: SeparateSheetsIcon,
    },
    {
      id: 'layers',
      title: 'Stack as Layers (Current Sheet)',
      desc: 'Adds every selected page onto the active sheet as separate draggable layers.',
      Icon: LayersModeIcon,
    },
  ];

  return (
    <div
      className="app-chrome fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 anim-backdrop"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-[490px] sa-panel border rounded-lg shadow-2xl overflow-hidden anim-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md sa-subtle border flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[13px] font-semibold truncate">Import Multi-Page PDF</h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate tabular-nums">
                {pending.fileName} · {pending.pages.length} pages
                {first ? ` · ${first.naturalWidthMm}×${first.naturalHeightMm} mm` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={onCancel} className="sa-btn-icon p-1.5" title="Cancel">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Placement mode cards */}
          <div className="space-y-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Placement Mode
            </div>
            <div className="space-y-1.5">
              {modes.map(({ id, title, desc, Icon }) => {
                const active = mode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMode(id)}
                    className={`w-full flex items-start gap-3 p-3 rounded-md border text-left transition cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-subtle)] border-[var(--text-primary)] shadow-xs'
                        : 'border-[var(--border)] hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded flex items-center justify-center shrink-0 border transition ${
                        active
                          ? 'bg-[var(--btn-primary-bg)] border-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                          : 'sa-subtle text-[var(--text-secondary)]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[12px] font-semibold leading-tight">{title}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                        {desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Page range input */}
          <label className="block">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Pages to Import
              </span>
              <span className="text-[10.5px] text-[var(--text-muted)] tabular-nums">
                {selectedIndices.length} of {pending.pages.length} selected
              </span>
            </div>
            <input
              type="text"
              value={rangeText}
              onChange={(e) => setRangeText(e.target.value)}
              placeholder={`All pages (e.g. 1-3, ${Math.min(5, pending.pages.length)})`}
              className="sa-input w-full h-8 px-2.5 text-xs"
            />
          </label>

          {/* Switches */}
          <div className="pt-2 border-t border-[var(--border)] space-y-2">
            <ToggleSwitch
              label="Auto-trim blank white borders"
              description={trimCount > 0 ? `${trimCount} page(s) have removable white padding` : undefined}
              checked={autoTrim}
              onChange={setAutoTrim}
            />
            <ToggleSwitch
              label="Include small page numbers (p.1, p.2…)"
              description="Adds a discreet vector page tag right below each PDF page"
              checked={addPageNumbers}
              onChange={setAddPageNumbers}
            />
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
          <button type="button" onClick={onCancel} className="sa-btn h-8 px-3.5">
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedIndices.length === 0}
            onClick={() =>
              onConfirm({
                mode,
                selectedPageIndices: selectedIndices,
                autoTrim,
                addPageNumbers,
              })
            }
            className="sa-btn-primary h-8 px-4"
          >
            Import {selectedIndices.length} {selectedIndices.length === 1 ? 'Page' : 'Pages'}
          </button>
        </div>
      </div>
    </div>
  );
};
