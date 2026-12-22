import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { MediaAsset, NormalizedBox } from '../types';
import { applyThresholdToRgba, DEFAULT_IMAGE_DPI, PT_TO_MM, round1, uid } from './units';
import { registerPdfSourceBytes } from './pdfCache';

GlobalWorkerOptions.workerSrc = workerUrl;

const MAX_PDF_RENDER_PX = 2400;
const DEFAULT_PDF_RENDER_SCALE = 3.0;
export const DEFAULT_TRIM_PADDING_MM = 1.2;
export const DEFAULT_BW_THRESHOLD = 185;

interface TrimResult {
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  trimBoxNorm: NormalizedBox;
  hasDiff: boolean;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image data'));
    img.src = src;
  });
}

export function trimCanvasWhitespace(
  sourceCanvas: HTMLCanvasElement,
  threshold = 246,
  padPx = 10
): TrimResult {
  const { width, height } = sourceCanvas;
  const fullBox: NormalizedBox = { x: 0, y: 0, w: 1, h: 1 };
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || width === 0 || height === 0) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/png'),
      widthPx: width,
      heightPx: height,
      trimBoxNorm: fullBox,
      hasDiff: false,
    };
  }

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const a = data[idx + 3];
      if (a <= 16) continue;
      if (data[idx] < threshold || data[idx + 1] < threshold || data[idx + 2] < threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/png'),
      widthPx: width,
      heightPx: height,
      trimBoxNorm: fullBox,
      hasDiff: false,
    };
  }

  const sx = Math.max(0, minX - padPx);
  const sy = Math.max(0, minY - padPx);
  const ex = Math.min(width - 1, maxX + padPx);
  const ey = Math.min(height - 1, maxY + padPx);

  const cropW = ex - sx + 1;
  const cropH = ey - sy + 1;
  const hasDiff = width - cropW > width * 0.02 || height - cropH > height * 0.02;

  if (!hasDiff) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/png'),
      widthPx: width,
      heightPx: height,
      trimBoxNorm: fullBox,
      hasDiff: false,
    };
  }

  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = cropH;
  const outCtx = out.getContext('2d');
  if (!outCtx) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/png'),
      widthPx: width,
      heightPx: height,
      trimBoxNorm: fullBox,
      hasDiff: false,
    };
  }
  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, cropW, cropH);
  outCtx.drawImage(sourceCanvas, sx, sy, cropW, cropH, 0, 0, cropW, cropH);

  return {
    dataUrl: out.toDataURL('image/png'),
    widthPx: cropW,
    heightPx: cropH,
    trimBoxNorm: {
      x: sx / width,
      y: sy / height,
      w: cropW / width,
      h: cropH / height,
    },
    hasDiff: true,
  };
}

/**
 * Generates a pure black-and-white high-contrast PNG for sharp laser/thermal barcode printing.
 */
export async function renderBwThresholdDataUrl(
  sourceDataUrl: string,
  threshold = DEFAULT_BW_THRESHOLD
): Promise<string> {
  const img = await loadImage(sourceDataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return sourceDataUrl;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  applyThresholdToRgba(imgData.data, threshold);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Re-runs white-border auto-trim with custom threshold and padding (mm).
 */
export async function retrimMediaAsset(
  media: MediaAsset,
  threshold: number,
  paddingMm: number = media.trimPaddingMm ?? DEFAULT_TRIM_PADDING_MM
): Promise<MediaAsset> {
  const img = await loadImage(media.rawDataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = media.rawWidthPx;
  canvas.height = media.rawHeightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return media;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);

  const pxPerMm = media.rawWidthPx / Math.max(0.1, media.naturalWidthMm);
  const padPx = Math.max(0, Math.round(pxPerMm * Math.max(0, paddingMm)));
  const trimmed = trimCanvasWhitespace(canvas, threshold, padPx);

  const updated: MediaAsset = {
    ...media,
    trimmedDataUrl: trimmed.dataUrl,
    trimmedWidthPx: trimmed.widthPx,
    trimmedHeightPx: trimmed.heightPx,
    trimmedWidthMm: round1(trimmed.widthPx / pxPerMm),
    trimmedHeightMm: round1(trimmed.heightPx / pxPerMm),
    trimBoxNorm: trimmed.trimBoxNorm,
    hasTrimmedDiff: trimmed.hasDiff,
    trimThreshold: threshold,
    trimPaddingMm: round1(Math.max(0, paddingMm)),
    bwDataUrl: undefined,
  };

  if (media.bwDataUrl && media.bwThreshold !== undefined) {
    updated.bwDataUrl = await renderBwThresholdDataUrl(trimmed.dataUrl, media.bwThreshold);
  }
  return updated;
}

export async function loadImageFile(
  file: File,
  trimThreshold = 246,
  paddingMm = DEFAULT_TRIM_PADDING_MM
): Promise<{ name: string; media: MediaAsset }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });

  const img = await loadImage(dataUrl);
  const widthPx = img.naturalWidth || img.width;
  const heightPx = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, widthPx, heightPx);
    ctx.drawImage(img, 0, 0);
  }

  const mmPerPx = 25.4 / DEFAULT_IMAGE_DPI;
  const naturalWidthMm = round1(widthPx * mmPerPx);
  const naturalHeightMm = round1(heightPx * mmPerPx);
  const pxPerMm = widthPx / Math.max(naturalWidthMm, 0.1);
  const padPx = Math.max(0, Math.round(pxPerMm * Math.max(0, paddingMm)));

  const rawDataUrl = canvas.toDataURL('image/png');
  const trimmed = trimCanvasWhitespace(canvas, trimThreshold, padPx);

  return {
    name: file.name,
    media: {
      rawDataUrl,
      rawWidthPx: widthPx,
      rawHeightPx: heightPx,
      naturalWidthMm,
      naturalHeightMm,
      trimmedDataUrl: trimmed.dataUrl,
      trimmedWidthPx: trimmed.widthPx,
      trimmedHeightPx: trimmed.heightPx,
      trimmedWidthMm: round1(trimmed.widthPx / pxPerMm),
      trimmedHeightMm: round1(trimmed.heightPx / pxPerMm),
      trimBoxNorm: trimmed.trimBoxNorm,
      hasTrimmedDiff: trimmed.hasDiff,
      trimThreshold,
      trimPaddingMm: paddingMm,
    },
  };
}

export async function loadPdfFile(
  file: File,
  trimThreshold = 246,
  paddingMm = DEFAULT_TRIM_PADDING_MM
): Promise<Array<{ name: string; pageNumber: number; sourcePdf: string; media: MediaAsset }>> {
  const buffer = await file.arrayBuffer();
  const rawBytes = new Uint8Array(buffer);
  // Keep a safe copy for lossless vector-native pdf-lib embedPdf export
  const pdfKey = uid('pdfsrc');
  registerPdfSourceBytes(pdfKey, rawBytes);

  const loadingTask = getDocument({ data: rawBytes.slice() });
  const pdf = await loadingTask.promise;

  const results: Array<{ name: string; pageNumber: number; sourcePdf: string; media: MediaAsset }> = [];
  const baseName = file.name.replace(/\.pdf$/i, '');

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const vp1 = page.getViewport({ scale: 1 });
    const naturalWidthMm = round1(vp1.width * PT_TO_MM);
    const naturalHeightMm = round1(vp1.height * PT_TO_MM);

    const maxDimPt = Math.max(vp1.width, vp1.height);
    const cappedScale = Math.min(
      Math.max(DEFAULT_PDF_RENDER_SCALE, 3.2),
      MAX_PDF_RENDER_PX / Math.max(maxDimPt, 1)
    );
    const viewport = page.getViewport({ scale: Math.max(1.5, cappedScale) });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;

    const pxPerMm = canvas.width / Math.max(naturalWidthMm, 0.1);
    const padPx = Math.max(0, Math.round(pxPerMm * Math.max(0, paddingMm)));
    const rawDataUrl = canvas.toDataURL('image/png');
    const trimmed = trimCanvasWhitespace(canvas, trimThreshold, padPx);

    results.push({
      name: pdf.numPages > 1 ? `${baseName} (p.${pageNum})` : baseName,
      pageNumber: pageNum,
      sourcePdf: baseName,
      media: {
        rawDataUrl,
        rawWidthPx: canvas.width,
        rawHeightPx: canvas.height,
        naturalWidthMm,
        naturalHeightMm,
        trimmedDataUrl: trimmed.dataUrl,
        trimmedWidthPx: trimmed.widthPx,
        trimmedHeightPx: trimmed.heightPx,
        trimmedWidthMm: round1(trimmed.widthPx / pxPerMm),
        trimmedHeightMm: round1(trimmed.heightPx / pxPerMm),
        trimBoxNorm: trimmed.trimBoxNorm,
        hasTrimmedDiff: trimmed.hasDiff,
        trimThreshold,
        trimPaddingMm: paddingMm,
        pdfKey,
        pdfPageIndex: pageNum - 1,
      },
    });
  }

  await pdf.destroy();
  return results;
}
