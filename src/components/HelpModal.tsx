import React from 'react';
import { Keyboard, Printer, X } from 'lucide-react';
import { BrandLogo } from './Icons';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="app-chrome fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 anim-backdrop"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] sa-panel border rounded-lg shadow-2xl overflow-hidden anim-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="w-6 h-6" />
            <div>
              <h2 className="text-sm font-semibold">SheetAlign Quick Guide</h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Exact-millimeter layout for any printer
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="sa-btn-icon p-1.5" title="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[72vh] overflow-y-auto text-[12px]">
          {/* 3-Step Workflow */}
          <section className="space-y-2">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              3-Step Workflow
            </h3>
            <ol className="space-y-2 text-[var(--text-secondary)]">
              <li className="flex gap-2.5">
                <span className="w-5 h-5 rounded-full sa-subtle border text-[10px] font-semibold text-[var(--text-primary)] flex items-center justify-center shrink-0">1</span>
                <span>Drop PDFs or images (or press <kbd className="font-mono text-[10px] px-1 rounded sa-subtle border">Ctrl+V</kbd> to paste). Excess blank borders are automatically trimmed.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="w-5 h-5 rounded-full sa-subtle border text-[10px] font-semibold text-[var(--text-primary)] flex items-center justify-center shrink-0">2</span>
                <span>Drag items anywhere, mark already-used paper areas to reuse half-used sheets, or use <strong>2-Up / 4-Up / 6-Up / Auto-Pack</strong>.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="w-5 h-5 rounded-full sa-subtle border text-[10px] font-semibold text-[var(--text-primary)] flex items-center justify-center shrink-0">3</span>
                <span>Click <strong>Print</strong> or <strong>Export PDF</strong> to lock exact millimeter alignment across single or multiple sheets.</span>
              </li>
            </ol>
          </section>

          {/* Universal Print Settings */}
          <section className="space-y-2">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" />
              Universal Print Dialog Settings
            </h3>
            <div className="sa-subtle border rounded-md p-3 grid grid-cols-2 gap-y-1.5 gap-x-4 text-[11.5px]">
              <span className="text-[var(--text-muted)]">Scale / Sizing</span>
              <span className="font-medium text-[var(--text-primary)]">Actual size / 100%</span>
              <span className="text-[var(--text-muted)]">Margins</span>
              <span className="font-medium text-[var(--text-primary)]">None (0 mm)</span>
              <span className="text-[var(--text-muted)]">Paper Size</span>
              <span className="font-medium text-[var(--text-primary)]">Match sheet preset</span>
              <span className="text-[var(--text-muted)]">Headers &amp; Footers</span>
              <span className="font-medium text-[var(--text-primary)]">Off</span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Works with any laser, inkjet, or thermal printer on Windows, macOS, or Linux.
            </p>
          </section>

          {/* Keyboard Shortcuts */}
          <section className="space-y-2">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5" />
              Keyboard Shortcuts
            </h3>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-[11.5px] text-[var(--text-secondary)]">
              {[
                ['Arrow keys', 'Nudge 1 mm'],
                ['Shift + Arrows', 'Nudge 5 mm'],
                ['Ctrl + Scroll', 'Zoom in / out'],
                ['Ctrl + 0', 'Fit sheet to view'],
                ['Ctrl + V', 'Paste image'],
                ['Ctrl + D', 'Duplicate selected'],
                ['R', 'Rotate 90°'],
                ['Del / Backspace', 'Delete selected'],
                ['Ctrl + Z / Y', 'Undo / Redo'],
                ['Esc', 'Cancel draw mode'],
              ].map(([key, action]) => (
                <div key={key} className="flex items-center justify-between gap-2">
                  <kbd className="font-mono text-[9.5px] px-1.5 py-0.5 rounded sa-subtle border text-[var(--text-primary)] shrink-0">
                    {key}
                  </kbd>
                  <span className="text-[var(--text-muted)] truncate">{action}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="px-5 py-3 border-t border-[var(--border)] flex justify-end">
          <button type="button" onClick={onClose} className="sa-btn-primary h-7.5 px-4">
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
