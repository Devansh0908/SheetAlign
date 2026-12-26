import React from 'react';
import { Settings2, X } from 'lucide-react';
import { AppSettings, DisplayUnit } from '../types';
import { StepperInput, ToggleSwitch } from './Controls';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  sheetsSaved: number;
  onChange: (patch: Partial<AppSettings>) => void;
  onGenerateCalibrationSheet: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  sheetsSaved,
  onChange,
  onGenerateCalibrationSheet,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="app-chrome fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 anim-backdrop"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[480px] sa-panel border rounded-lg shadow-2xl overflow-hidden anim-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md sa-subtle border flex items-center justify-center">
              <Settings2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-[13px] font-semibold">Studio Settings</h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Calibration, units, watermark, footer &amp; toner saver
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="sa-btn-icon p-1.5">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto text-[11.5px]">
          {/* Units */}
          <section className="space-y-2">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Display Units
            </h3>
            <div className="grid grid-cols-3 gap-1 sa-segment">
              {(['mm', 'cm', 'in'] as DisplayUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  data-active={settings.unit === u}
                  onClick={() => onChange({ unit: u })}
                  className="sa-segment-btn h-7"
                >
                  {u === 'mm' ? 'Millimeters (mm)' : u === 'cm' ? 'Centimeters (cm)' : 'Inches (in)'}
                </button>
              ))}
            </div>
          </section>

          {/* Printer feed calibration */}
          <section className="space-y-2 pt-3 border-t border-[var(--border)]">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Printer Calibration Offset (mm)
            </h3>
            <p className="text-[10.5px] text-[var(--text-muted)]">
              Nudges every exported PDF &amp; printed sheet to compensate for slight hardware feed skew.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <StepperInput
                label="Offset X (mm)"
                value={settings.printerOffsetXMm}
                min={-15}
                max={15}
                step={0.5}
                onChange={(v) => onChange({ printerOffsetXMm: v })}
              />
              <StepperInput
                label="Offset Y (mm)"
                value={settings.printerOffsetYMm}
                min={-15}
                max={15}
                step={0.5}
                onChange={(v) => onChange({ printerOffsetYMm: v })}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                onGenerateCalibrationSheet();
                onClose();
              }}
              className="sa-btn w-full h-7.5 text-[11px] font-medium"
            >
              Generate 100 mm Calibration Test Sheet
            </button>
          </section>

          {/* Screen 1:1 DPI Calibration */}
          <section className="space-y-1.5 pt-3 border-t border-[var(--border)]">
            <div className="flex items-center justify-between">
              <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Screen 1:1 Scale Calibration
              </h3>
              <span className="text-[10.5px] tabular-nums text-[var(--text-primary)]">
                {Math.round(settings.screenDpiScale * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.4}
              step={0.05}
              value={settings.screenDpiScale}
              onChange={(e) => onChange({ screenDpiScale: Number(e.target.value) })}
              className="w-full"
            />
          </section>

          {/* Watermark & Footer */}
          <section className="space-y-2.5 pt-3 border-t border-[var(--border)]">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Watermark &amp; Sheet Footer
            </h3>
            <label className="block">
              <span className="text-[10px] text-[var(--text-muted)] block mb-0.5">
                Subtle diagonal watermark (optional)
              </span>
              <input
                type="text"
                value={settings.watermarkText}
                onChange={(e) => onChange({ watermarkText: e.target.value })}
                placeholder="e.g. DRAFT, COPY, CONFIDENTIAL"
                className="sa-input w-full h-7.5 px-2.5 text-xs"
              />
            </label>
            <ToggleSwitch
              label="Print sheet footer (Sheet X of Y · Date)"
              checked={settings.footerEnabled}
              onChange={(v) => onChange({ footerEnabled: v })}
            />
            {settings.footerEnabled && (
              <input
                type="text"
                value={settings.footerPrefix}
                onChange={(e) => onChange({ footerPrefix: e.target.value })}
                placeholder="Optional batch label prefix"
                className="sa-input w-full h-7.5 px-2.5 text-xs anim-row-in"
              />
            )}
          </section>

          {/* Toner saver & Auto-save */}
          <section className="space-y-2 pt-3 border-t border-[var(--border)]">
            <ToggleSwitch
              label="Ink / Toner Saver mode"
              description="Lightens dense printed fills slightly to save laser toner"
              checked={settings.inkSaver}
              onChange={(v) => onChange({ inkSaver: v })}
            />
            <ToggleSwitch
              label="Auto-save workspace locally"
              description="Restores your layout automatically on next launch"
              checked={settings.autoSave}
              onChange={(v) => onChange({ autoSave: v })}
            />
          </section>

          {/* Paper saved stat */}
          <section className="sa-subtle border rounded-md p-3 flex items-center justify-between">
            <span className="text-[11px] text-[var(--text-secondary)]">
              Estimated sheets saved (this session)
            </span>
            <span className="text-sm font-semibold tabular-nums text-[var(--text-primary)]">
              {sheetsSaved} {sheetsSaved === 1 ? 'sheet' : 'sheets'}
            </span>
          </section>
        </div>

        <div className="px-5 py-3 border-t border-[var(--border)] flex justify-end">
          <button type="button" onClick={onClose} className="sa-btn-primary h-8 px-4">
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
