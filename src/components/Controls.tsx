import React from 'react';
import { ChevronDown, Minus, Plus } from 'lucide-react';
import { round1 } from '../lib/units';

interface StepperInputProps {
  label?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  compact?: boolean;
  onChange: (value: number) => void;
}

/**
 * Sleek monochrome numeric input with custom hover-revealed - / + steppers.
 * Zero ugly native OS spinner arrows.
 */
export const StepperInput: React.FC<StepperInputProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  compact = false,
  onChange,
}) => {
  const applyDelta = (dir: -1 | 1) => {
    let next = round1(value + dir * step);
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    onChange(next);
  };

  return (
    <label className="block flex-1 min-w-0 group/stepper">
      {label && (
        <span className="text-[10px] text-[var(--text-muted)] block mb-0.5 truncate">
          {label}
        </span>
      )}
      <div className="relative flex items-center sa-input h-7 overflow-hidden">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.preventDefault();
            applyDelta(-1);
          }}
          className={`h-full shrink-0 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer ${
            compact ? 'w-4' : 'w-5'
          } opacity-40 group-hover/stepper:opacity-100`}
          aria-label="Decrease"
        >
          <Minus className="w-2.5 h-2.5" />
        </button>
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => {
            const parsed = parseFloat(e.target.value);
            if (Number.isFinite(parsed)) {
              let v = parsed;
              if (min !== undefined) v = Math.max(min, v);
              if (max !== undefined) v = Math.min(max, v);
              onChange(v);
            }
          }}
          className="w-full h-full bg-transparent text-center text-[11px] text-[var(--text-primary)] tabular-nums focus:outline-none min-w-0"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.preventDefault();
            applyDelta(1);
          }}
          className={`h-full shrink-0 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer ${
            compact ? 'w-4' : 'w-5'
          } opacity-40 group-hover/stepper:opacity-100`}
          aria-label="Increase"
        >
          <Plus className="w-2.5 h-2.5" />
        </button>
      </div>
    </label>
  );
};

interface ToggleSwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
}

/** Smooth monochrome sliding pill switch (replaces raw checkboxes). */
export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  label,
  checked,
  onChange,
  description,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-2 py-0.5 text-left group cursor-pointer"
  >
    <div className="min-w-0">
      <div className="text-[11.5px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition leading-tight">
        {label}
      </div>
      {description && (
        <div className="text-[10px] text-[var(--text-muted)] leading-snug mt-0.5">
          {description}
        </div>
      )}
    </div>
    <span className="sa-switch" data-checked={checked}>
      <span className="sa-switch-thumb" />
    </span>
  </button>
);

interface CustomSelectProps<T extends string | number> {
  label?: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}

/** Sleek custom dropdown with hairline SVG chevron (no ugly OS arrow). */
export function CustomSelect<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: CustomSelectProps<T>) {
  return (
    <label className="block flex-1 min-w-0">
      {label && (
        <span className="text-[10px] text-[var(--text-muted)] block mb-0.5 truncate">
          {label}
        </span>
      )}
      <div className="relative">
        <select
          value={value}
          onChange={(e) => {
            const raw = e.target.value;
            const match = options.find((o) => String(o.value) === raw);
            if (match) onChange(match.value);
          }}
          className="sa-input w-full h-7 pl-2 pr-6 text-[11px] tabular-nums cursor-pointer"
        >
          {options.map((opt) => (
            <option
              key={String(opt.value)}
              value={opt.value}
              className="bg-[var(--bg-panel)] text-[var(--text-primary)]"
            >
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
      </div>
    </label>
  );
}
