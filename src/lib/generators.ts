import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { MediaAsset, StampKind } from '../types';
import { round1 } from './units';

export const STAMP_OPTIONS: Array<{ kind: StampKind; label: string; border: string; color: string }> = [
  { kind: 'PAID', label: 'PAID', border: '#111111', color: '#111111' },
  { kind: 'FRAGILE', label: 'FRAGILE', border: '#991b1b', color: '#991b1b' },
  { kind: 'COD', label: 'COD', border: '#111111', color: '#111111' },
  { kind: 'URGENT', label: 'URGENT', border: '#991b1b', color: '#991b1b' },
  { kind: 'RETURN', label: 'RETURN', border: '#404040', color: '#404040' },
  { kind: 'CONFIDENTIAL', label: 'CONFIDENTIAL', border: '#111111', color: '#111111' },
  { kind: 'COPY', label: 'COPY', border: '#525252', color: '#525252' },
  { kind: 'DRAFT', label: 'DRAFT', border: '#737373', color: '#737373' },
];

export async function generateQrMediaAsset(
  text: string,
  sizeMm = 32
): Promise<MediaAsset> {
  const px = 640;
  const dataUrl = await QRCode.toDataURL(text.trim() || 'SheetAlign', {
    width: px,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });
  return {
    rawDataUrl: dataUrl,
    rawWidthPx: px,
    rawHeightPx: px,
    naturalWidthMm: round1(sizeMm),
    naturalHeightMm: round1(sizeMm),
    trimmedDataUrl: dataUrl,
    trimmedWidthPx: px,
    trimmedHeightPx: px,
    trimmedWidthMm: round1(sizeMm),
    trimmedHeightMm: round1(sizeMm),
    trimBoxNorm: { x: 0, y: 0, w: 1, h: 1 },
    hasTrimmedDiff: false,
    trimThreshold: 246,
    trimPaddingMm: 0,
  };
}

export async function generateBarcodeMediaAsset(
  value: string,
  format: 'CODE128' | 'EAN13' = 'CODE128',
  widthMm = 64
): Promise<MediaAsset> {
  const clean = value.trim() || '0000000000';
  const canvas = document.createElement('canvas');
  JsBarcode(canvas, clean, {
    format,
    displayValue: true,
    fontSize: 22,
    margin: 12,
    width: 3,
    height: 110,
    background: '#ffffff',
    lineColor: '#000000',
  });
  const wPx = canvas.width || 600;
  const hPx = canvas.height || 180;
  const hMm = round1((widthMm * hPx) / Math.max(1, wPx));
  const dataUrl = canvas.toDataURL('image/png');
  return {
    rawDataUrl: dataUrl,
    rawWidthPx: wPx,
    rawHeightPx: hPx,
    naturalWidthMm: round1(widthMm),
    naturalHeightMm: hMm,
    trimmedDataUrl: dataUrl,
    trimmedWidthPx: wPx,
    trimmedHeightPx: hPx,
    trimmedWidthMm: round1(widthMm),
    trimmedHeightMm: hMm,
    trimBoxNorm: { x: 0, y: 0, w: 1, h: 1 },
    hasTrimmedDiff: false,
    trimThreshold: 246,
    trimPaddingMm: 0,
  };
}
