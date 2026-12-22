import React, { useState } from 'react';
import { QrCode, X } from 'lucide-react';
import { CustomSelect, StepperInput } from './Controls';

interface CodeGeneratorModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (opts: {
    type: 'qr' | 'CODE128' | 'EAN13';
    value: string;
    sizeMm: number;
  }) => void;
}

export const CodeGeneratorModal: React.FC<CodeGeneratorModalProps> = ({
  open,
  onClose,
  onInsert,
}) => {
  const [type, setType] = useState<'qr' | 'CODE128' | 'EAN13'>('qr');
  const [value, setValue] = useState('https://example.com/order/1001');
  const [sizeMm, setSizeMm] = useState(32);

  if (!open) return null;

  return (
    <div
      className="app-chrome fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 anim-backdrop"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[420px] sa-panel border rounded-lg shadow-2xl overflow-hidden anim-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md sa-subtle border flex items-center justify-center">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-[13px] font-semibold">Generate QR / Barcode</h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                High-resolution monochrome code ready to scan
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="sa-btn-icon p-1.5">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          <CustomSelect
            label="Code Format"
            value={type}
            options={[
              { value: 'qr', label: 'QR Code (URL / Text / Order ID / UPI)' },
              { value: 'CODE128', label: 'Code 128 Barcode (SKU / AWB / Tracking)' },
              { value: 'EAN13', label: 'EAN-13 Barcode (12–13 digits)' },
            ]}
            onChange={(v) => {
              setType(v);
              if (v === 'qr') {
                setSizeMm(32);
                if (/^\d+$/.test(value)) setValue('https://example.com/order/1001');
              } else if (v === 'CODE128') {
                setSizeMm(64);
                if (value.startsWith('http')) setValue('AWB-190419977532');
              } else {
                setSizeMm(48);
                setValue('8901234567890');
              }
            }}
          />

          <label className="block">
            <span className="text-[10px] text-[var(--text-muted)] block mb-1">
              {type === 'qr' ? 'QR Content' : 'Barcode Value'}
            </span>
            <input
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={type === 'qr' ? 'Order ID, URL, or UPI string' : 'Tracking number or SKU'}
              className="sa-input w-full h-8 px-2.5 text-xs"
            />
          </label>

          <StepperInput
            label={type === 'qr' ? 'Square Size (mm)' : 'Width (mm)'}
            value={sizeMm}
            min={15}
            max={160}
            step={2}
            onChange={setSizeMm}
          />
        </div>

        <div className="px-5 py-3 border-t border-[var(--border)] flex justify-end gap-2">
          <button type="button" onClick={onClose} className="sa-btn h-8 px-3">
            Cancel
          </button>
          <button
            type="button"
            disabled={!value.trim()}
            onClick={() => {
              onInsert({ type, value: value.trim(), sizeMm });
              onClose();
            }}
            className="sa-btn-primary h-8 px-4"
          >
            Insert Code
          </button>
        </div>
      </div>
    </div>
  );
};
