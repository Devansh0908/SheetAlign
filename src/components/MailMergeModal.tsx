import React, { useMemo, useRef, useState } from 'react';
import { Table2, Upload, X } from 'lucide-react';
import { FontFamily, SheetConfig, SheetPage } from '../types';
import { buildMailMergePages, parseCsvRows, renderTemplateRow } from '../lib/mailMerge';
import { CustomSelect, StepperInput } from './Controls';

interface MailMergeModalProps {
  open: boolean;
  sheet: SheetConfig;
  nextSheetNumber: number;
  onGenerate: (pages: SheetPage[]) => void;
  onClose: () => void;
}

const SAMPLE_CSV = `Name,Address,City,PIN,Phone
Aarav Sharma,12 MG Road,Bengaluru,560001,98000-11223
Meera Nair,45 Park Street,Kolkata,700016,98000-44556
Rohan Verma,88 Civil Lines,Jaipur,302006,98000-77889
Priya Patel,21 SG Highway,Ahmedabad,380054,98000-99001`;

export const MailMergeModal: React.FC<MailMergeModalProps> = ({
  open,
  sheet,
  nextSheetNumber,
  onGenerate,
  onClose,
}) => {
  const [rawCsv, setRawCsv] = useState(SAMPLE_CSV);
  const [template, setTemplate] = useState('TO:\n{Name}\n{Address}\n{City} - {PIN}\nPh: {Phone}');
  const [gridCount, setGridCount] = useState<2 | 4 | 6>(4);
  const [fontSizePt, setFontSizePt] = useState(11);
  const [fontFamily, setFontFamily] = useState<FontFamily>('sans');
  const [borderWidthMm, setBorderWidthMm] = useState(0.3);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => {
    const all = parseCsvRows(rawCsv);
    if (all.length < 2) return { headers: all[0] ?? [], rows: [] as string[][] };
    return { headers: all[0], rows: all.slice(1) };
  }, [rawCsv]);

  const previewText = useMemo(() => {
    if (parsed.headers.length === 0 || parsed.rows.length === 0) return '';
    return renderTemplateRow(template, parsed.headers, parsed.rows[0]);
  }, [parsed, template]);

  if (!open) return null;

  const sheetCount = Math.ceil(parsed.rows.length / gridCount);

  return (
    <div
      className="app-chrome fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 anim-backdrop"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[600px] sa-panel border rounded-lg shadow-2xl overflow-hidden anim-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md sa-subtle border flex items-center justify-center">
              <Table2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-[13px] font-semibold">Bulk Labels (CSV / Excel Mail Merge)</h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Paste spreadsheet rows or upload CSV to generate multi-sheet labels
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="sa-btn-icon p-1.5" title="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto text-[11.5px]">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Spreadsheet Data (CSV or Excel paste)
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.tsv,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setRawCsv(await f.text());
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="sa-btn h-6 px-2 text-[10.5px] inline-flex items-center gap-1"
                >
                  <Upload className="w-3 h-3" /> Load CSV
                </button>
              </div>
            </div>
            <textarea
              rows={5}
              value={rawCsv}
              onChange={(e) => setRawCsv(e.target.value)}
              className="sa-input w-full p-2 font-mono text-[10.5px] leading-snug resize-y"
              placeholder="Name,Address,City,PIN"
            />
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
              <span>{parsed.rows.length} row(s) detected</span>
              {parsed.headers.length > 0 && <span>· Columns:</span>}
              {parsed.headers.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setTemplate((t) => `${t}{${h}}`)}
                  className="px-1.5 py-0.5 rounded sa-subtle border font-mono text-[9.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  title="Insert placeholder into template"
                >
                  {`{${h}}`}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
                Label Template
              </span>
              <textarea
                rows={5}
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                className="sa-input w-full p-2 text-[11px] leading-snug resize-none"
              />
            </div>
            <div className="space-y-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
                Preview (Row 1)
              </span>
              <div className="h-[108px] rounded border border-[var(--border)] bg-white text-[#111111] p-2.5 text-[11px] leading-snug whitespace-pre-wrap overflow-auto">
                {previewText || <span className="text-neutral-400">Add a header row and at least 1 data row.</span>}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[var(--border)]">
            <CustomSelect<2 | 4 | 6>
              label="Per sheet"
              value={gridCount}
              options={[
                { value: 2, label: '2-Up' },
                { value: 4, label: '4-Up' },
                { value: 6, label: '6-Up' },
              ]}
              onChange={(v) => setGridCount(v)}
            />
            <CustomSelect<FontFamily>
              label="Font"
              value={fontFamily}
              options={[
                { value: 'sans', label: 'Sans' },
                { value: 'serif', label: 'Serif' },
                { value: 'mono', label: 'Mono' },
              ]}
              onChange={(v) => setFontFamily(v)}
            />
            <StepperInput
              label="Size (pt)"
              value={fontSizePt}
              min={6}
              max={36}
              step={1}
              onChange={setFontSizePt}
            />
            <StepperInput
              label="Border (mm)"
              value={borderWidthMm}
              min={0}
              max={2}
              step={0.1}
              onChange={setBorderWidthMm}
            />
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[var(--border)] flex items-center justify-between">
          <span className="text-[11px] text-[var(--text-muted)]">
            {parsed.rows.length > 0
              ? `Creates ${sheetCount} new ${sheet.preset.toUpperCase()} sheet${sheetCount === 1 ? '' : 's'}`
              : 'No data rows to generate'}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="sa-btn h-8 px-3">
              Cancel
            </button>
            <button
              type="button"
              disabled={parsed.rows.length === 0}
              onClick={() => {
                const pages = buildMailMergePages({
                  headers: parsed.headers,
                  rows: parsed.rows,
                  template,
                  sheet,
                  gridCount,
                  fontSizePt,
                  fontFamily,
                  borderWidthMm,
                  startSheetNumber: nextSheetNumber,
                });
                if (pages.length > 0) {
                  onGenerate(pages);
                  onClose();
                }
              }}
              className="sa-btn-primary h-8 px-4 disabled:opacity-45"
            >
              Generate Sheets
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
