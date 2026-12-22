import React, { useEffect, useState } from 'react';
import { Loader2, Lock, Printer, RefreshCw, X } from 'lucide-react';
import { SheetConfig, VirtualPrinterStatus } from '../types';
import { CustomSelect, StepperInput, ToggleSwitch } from './Controls';
import { isNativeDesktop } from '../lib/nativeBridge';

interface PrintModalProps {
  open: boolean;
  sheet: SheetConfig;
  pageCount: number;
  activePageIndex: number;
  printers: string[];
  defaultPrinter: string;
  hasVirtualPrinter: boolean;
  virtualPrinterStatus: VirtualPrinterStatus | null;
  isPrinting: boolean;
  onRefreshPrinters: () => void;
  onSendTestJob: () => void;
  onNativePrint: (opts: {
    printerName: string;
    copies: number;
    scalePct: number;
    grayscale: boolean;
    pageRanges: string;
  }) => void;
  onSystemPrint: () => void;
  onClose: () => void;
}

export const PrintModal: React.FC<PrintModalProps> = ({
  open,
  sheet,
  pageCount,
  activePageIndex,
  printers,
  defaultPrinter,
  hasVirtualPrinter,
  virtualPrinterStatus,
  isPrinting,
  onRefreshPrinters,
  onSendTestJob,
  onNativePrint,
  onSystemPrint,
  onClose,
}) => {
  const native = isNativeDesktop();
  const [selectedPrinter, setSelectedPrinter] = useState(defaultPrinter);
  const [copies, setCopies] = useState(1);
  const [scalePct, setScalePct] = useState(100);
  const [grayscale, setGrayscale] = useState(false);
  const [scope, setScope] = useState<'all' | 'current' | 'custom'>('all');
  const [customRange, setCustomRange] = useState('');

  useEffect(() => {
    if (open && native) {
      onRefreshPrinters();
    }
  }, [open, native, onRefreshPrinters]);

  useEffect(() => {
    if (!selectedPrinter && defaultPrinter) {
      setSelectedPrinter(defaultPrinter);
    } else if (printers.length > 0 && !printers.includes(selectedPrinter)) {
      setSelectedPrinter(defaultPrinter && printers.includes(defaultPrinter) ? defaultPrinter : printers[0]);
    }
  }, [defaultPrinter, printers, selectedPrinter]);

  if (!open) return null;

  const resolvedRange =
    scope === 'current'
      ? String(activePageIndex + 1)
      : scope === 'custom'
      ? customRange.trim()
      : '';

  const printerOptions =
    printers.length > 0
      ? printers.map((p) => ({ value: p, label: p }))
      : [{ value: '', label: 'Default System Printer' }];

  return (
    <div
      className="app-chrome fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 anim-backdrop"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] sa-panel border rounded-lg shadow-2xl overflow-hidden anim-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md sa-subtle border flex items-center justify-center shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-[13px] font-semibold">Print Sheet{pageCount > 1 ? 's' : ''}</h2>
              <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {sheet.widthMm} × {sheet.heightMm} mm · {sheet.orientation} · {pageCount}{' '}
                {pageCount === 1 ? 'sheet' : 'sheets'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="sa-btn-icon p-1.5" title="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Locked alignment banner */}
          <div className="sa-subtle border rounded-md px-3 py-2 flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
            <Lock className="w-3.5 h-3.5 shrink-0 text-[var(--text-primary)]" />
            <span>
              <strong className="text-[var(--text-primary)]">Locked alignment:</strong> 0 mm margins · Headers &amp; footers off · Exact {sheet.preset === 'label4x6' ? '4×6"' : sheet.preset.toUpperCase()} size
            </span>
          </div>

          {native ? (
            <>
              {/* Printer dropdown */}
              <div className="flex items-end gap-1.5">
                <CustomSelect
                  label="Destination Printer"
                  value={selectedPrinter}
                  options={printerOptions}
                  onChange={setSelectedPrinter}
                />
                <button
                  type="button"
                  onClick={onRefreshPrinters}
                  className="sa-btn h-7 w-7 px-0 shrink-0"
                  title="Refresh printers"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Copies & Scale */}
              <div className="grid grid-cols-2 gap-2.5">
                <StepperInput
                  label="Copies"
                  value={copies}
                  min={1}
                  max={999}
                  step={1}
                  onChange={(v) => setCopies(Math.max(1, Math.round(v)))}
                />
                <StepperInput
                  label="Scale (%)"
                  value={scalePct}
                  min={25}
                  max={200}
                  step={5}
                  onChange={setScalePct}
                />
              </div>

              {/* Sheet scope */}
              {pageCount > 1 && (
                <div className="space-y-1.5">
                  <span className="text-[10px] text-[var(--text-muted)] block">Sheets to Print</span>
                  <div className="grid grid-cols-3 gap-1 sa-segment">
                    <button
                      type="button"
                      data-active={scope === 'all'}
                      onClick={() => setScope('all')}
                      className="sa-segment-btn h-6.5"
                    >
                      All ({pageCount})
                    </button>
                    <button
                      type="button"
                      data-active={scope === 'current'}
                      onClick={() => setScope('current')}
                      className="sa-segment-btn h-6.5"
                    >
                      Current (#{activePageIndex + 1})
                    </button>
                    <button
                      type="button"
                      data-active={scope === 'custom'}
                      onClick={() => setScope('custom')}
                      className="sa-segment-btn h-6.5"
                    >
                      Range
                    </button>
                  </div>
                  {scope === 'custom' && (
                    <input
                      type="text"
                      value={customRange}
                      onChange={(e) => setCustomRange(e.target.value)}
                      placeholder="e.g. 1-2, 4"
                      className="sa-input w-full h-7 px-2 text-xs anim-row-in"
                    />
                  )}
                </div>
              )}

              <ToggleSwitch
                label="Grayscale / Black & White"
                description="Saves color toner on shipping labels and documents"
                checked={grayscale}
                onChange={setGrayscale}
              />

              {/* Virtual printer status & self-test */}
              <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2 text-[10.5px]">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: hasVirtualPrinter
                          ? '#16a34a'
                          : 'var(--text-muted)',
                      }}
                    />
                    <span className="truncate">
                      Virtual Printer: {hasVirtualPrinter ? 'Installed' : 'Not installed'}
                    </span>
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] pl-3.5 tabular-nums">
                    Watcher: {virtualPrinterStatus?.watcherRunning ? 'Active' : 'In-app only'} ·{' '}
                    {virtualPrinterStatus?.spoolJobCount ?? 0} cached job(s)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSendTestJob();
                  }}
                  className="sa-btn h-6.5 px-2 text-[10px] shrink-0"
                  title="Send a synthetic PDF test label through the spool capture pipeline"
                >
                  Send Test Job
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-2 text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
              <p>
                Running in web browser mode. In the print dialog, set:
              </p>
              <div className="sa-subtle border rounded-md p-2.5 space-y-1 text-[11px]">
                <div className="flex justify-between"><span>Scale</span><strong className="text-[var(--text-primary)]">100% / Actual size</strong></div>
                <div className="flex justify-between"><span>Margins</span><strong className="text-[var(--text-primary)]">None</strong></div>
                <div className="flex justify-between"><span>Headers &amp; footers</span><strong className="text-[var(--text-primary)]">Off</strong></div>
              </div>
              <p className="text-[10.5px] text-[var(--text-muted)]">
                For 1-click locked printing without browser dialogs, install <strong>SheetAlign-Setup.exe</strong> on Windows.
              </p>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
          {native ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onSystemPrint();
              }}
              className="sa-btn h-8 px-3 text-[11px]"
              title="Open full Windows printer driver dialog"
            >
              System Dialog
            </button>
          ) : (
            <button type="button" onClick={onClose} className="sa-btn h-8 px-3">
              Cancel
            </button>
          )}

          <div className="flex items-center gap-2">
            {native && (
              <button type="button" onClick={onClose} className="sa-btn h-8 px-3">
                Cancel
              </button>
            )}
            <button
              type="button"
              disabled={isPrinting}
              onClick={() => {
                if (native) {
                  onNativePrint({
                    printerName: selectedPrinter,
                    copies,
                    scalePct,
                    grayscale,
                    pageRanges: resolvedRange,
                  });
                } else {
                  onClose();
                  onSystemPrint();
                }
              }}
              className="sa-btn-primary h-8 px-4"
            >
              {isPrinting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>{isPrinting ? 'Sending…' : native ? 'Print Now' : 'Open Print Dialog'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
