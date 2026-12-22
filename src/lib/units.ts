import { CropInsets, DisplayUnit, Orientation, PaperPresetId, Selection, SheetItem } from '../types';

export const MM_TO_PT = 72 / 25.4; // 2.834645669291339
export const PT_TO_MM = 25.4 / 72; // 0.35277777777777775
export const DEFAULT_IMAGE_DPI = 150;

export const PAPER_PRESETS: Record<
  Exclude<PaperPresetId, 'custom'>,
  { label: string; short: string; widthMm: number; heightMm: number }
> = {
  a4: { label: 'A4', short: 'A4', widthMm: 210, heightMm: 297 },
  a5: { label: 'A5', short: 'A5', widthMm: 148, heightMm: 210 },
  letter: { label: 'Letter', short: 'LTR', widthMm: 215.9, heightMm: 279.4 },
  legal: { label: 'Legal', short: 'LGL', widthMm: 215.9, heightMm: 355.6 },
  label4x6: { label: '4×6" Label', short: '4×6', widthMm: 101.6, heightMm: 152.4 },
};

export function getPresetDimensions(
  preset: PaperPresetId,
  orientation: Orientation,
  customW: number,
  customH: number
): { widthMm: number; heightMm: number } {
  if (preset === 'custom') {
    const w = clamp(Number.isFinite(customW) ? customW : 210, 40, 1000);
    const h = clamp(Number.isFinite(customH) ? customH : 297, 40, 1000);
    return orientation === 'portrait'
      ? { widthMm: Math.min(w, h), heightMm: Math.max(w, h) }
      : { widthMm: Math.max(w, h), heightMm: Math.min(w, h) };
  }
  const base = PAPER_PRESETS[preset];
  return orientation === 'portrait'
    ? { widthMm: base.widthMm, heightMm: base.heightMm }
    : { widthMm: base.heightMm, heightMm: base.widthMm };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36).slice(-4)}`;
}

export interface RectMm {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export function getRotatedAABB(rect: RectMm, rotationDeg: number): RectMm {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const aabbW = rect.widthMm * cos + rect.heightMm * sin;
  const aabbH = rect.widthMm * sin + rect.heightMm * cos;
  const cx = rect.xMm + rect.widthMm / 2;
  const cy = rect.yMm + rect.heightMm / 2;
  return {
    xMm: cx - aabbW / 2,
    yMm: cy - aabbH / 2,
    widthMm: aabbW,
    heightMm: aabbH,
  };
}

export function getItemAABB(item: SheetItem): RectMm {
  return getRotatedAABB(
    { xMm: item.xMm, yMm: item.yMm, widthMm: item.widthMm, heightMm: item.heightMm },
    item.rotation
  );
}

export function rectsOverlap(a: RectMm, b: RectMm, eps = 0.05): boolean {
  return (
    a.xMm < b.xMm + b.widthMm - eps &&
    a.xMm + a.widthMm > b.xMm + eps &&
    a.yMm < b.yMm + b.heightMm - eps &&
    a.yMm + a.heightMm > b.yMm + eps
  );
}

export function getActiveDataUrl(item: SheetItem): string {
  if (!item.media) return '';
  if (item.bwMode && item.media.bwDataUrl) {
    return item.media.bwDataUrl;
  }
  return item.autoTrim && item.media.trimmedDataUrl
    ? item.media.trimmedDataUrl
    : item.media.rawDataUrl;
}

export function getActiveNaturalMm(item: SheetItem): { widthMm: number; heightMm: number } | null {
  if (!item.media) return null;
  if (item.autoTrim) {
    return { widthMm: item.media.trimmedWidthMm, heightMm: item.media.trimmedHeightMm };
  }
  return { widthMm: item.media.naturalWidthMm, heightMm: item.media.naturalHeightMm };
}

export function normalizeCrop(crop?: CropInsets): CropInsets {
  return {
    topMm: Math.max(0, crop?.topMm ?? 0),
    rightMm: Math.max(0, crop?.rightMm ?? 0),
    bottomMm: Math.max(0, crop?.bottomMm ?? 0),
    leftMm: Math.max(0, crop?.leftMm ?? 0),
  };
}

export function hasCrop(crop?: CropInsets): boolean {
  if (!crop) return false;
  return crop.topMm > 0.01 || crop.rightMm > 0.01 || crop.bottomMm > 0.01 || crop.leftMm > 0.01;
}

export function getCropClipPath(item: SheetItem): string | undefined {
  if (!hasCrop(item.crop)) return undefined;
  const c = normalizeCrop(item.crop);
  const t = clamp((c.topMm / Math.max(1, item.heightMm)) * 100, 0, 48);
  const r = clamp((c.rightMm / Math.max(1, item.widthMm)) * 100, 0, 48);
  const b = clamp((c.bottomMm / Math.max(1, item.heightMm)) * 100, 0, 48);
  const l = clamp((c.leftMm / Math.max(1, item.widthMm)) * 100, 0, 48);
  return `inset(${t}% ${r}% ${b}% ${l}%)`;
}

export function getSelectedItemIds(selection: Selection | null): string[] {
  if (!selection || selection.type !== 'item') return [];
  if (selection.ids && selection.ids.length > 0) return selection.ids;
  return [selection.id];
}

export function isItemSelected(selection: Selection | null, id: string): boolean {
  return getSelectedItemIds(selection).includes(id);
}

/**
 * Pure grayscale threshold pixel transform for Crisp B&W label mode (also unit-tested in Node).
 */
export function applyThresholdToRgba(data: Uint8ClampedArray, threshold = 185): void {
  const t = clamp(threshold, 40, 250);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a <= 16) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = 255;
      continue;
    }
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const v = lum < t ? 0 : 255;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
}

export function mmToUnit(mm: number, unit: DisplayUnit): number {
  if (unit === 'cm') return round1(mm / 10);
  if (unit === 'in') return Math.round((mm / 25.4) * 100) / 100;
  return round1(mm);
}

export function unitToMm(val: number, unit: DisplayUnit): number {
  if (unit === 'cm') return round1(val * 10);
  if (unit === 'in') return round1(val * 25.4);
  return round1(val);
}

export function formatLength(mm: number, unit: DisplayUnit): string {
  if (unit === 'cm') return `${(mm / 10).toFixed(1)} cm`;
  if (unit === 'in') return `${(mm / 25.4).toFixed(2)} in`;
  return `${round1(mm)} mm`;
}
