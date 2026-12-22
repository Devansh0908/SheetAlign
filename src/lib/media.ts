import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { MediaAsset } from '../types';
import { DEFAULT_IMAGE_DPI, PT_TO_MM, round1 } from './units';

GlobalWorkerOptions.workerSrc = workerUrl;

const MAX_PDF_RENDER_PX = 2400; // Crisp >300 DPI for 4x6 labels without exhausting memory
const DEFAULT_PDF_RENDER_SCALE = 3.0; // ~216 DPI on A4, ~300+ DPI on small labels after cap logic

interface TrimResult {
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  hasDiff: boolean;
}

/**
 * Loads a data URL into an HTMLImageElement.
 */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image data'));
    img.src = src;
  });
}

/**
 * Scans a canvas for non-white pixels and crops surrounding blank whitespace,
 * keeping a small safety padding so black label borders are never clipped.
 */
export function trimCanvasWhitespace(
  sourceCanvas: HTMLCanvasElement,
  threshold = 246,
  padPx = 10
): TrimResult {
  const { width, height } = sourceCanvas;
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || width === 0 || height === 0) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/png'),
      widthPx: width,
      heightPx: height,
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
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      if (r < threshold || g < threshold || b < threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Blank page fallback
  if (maxX < minX || maxY < minY) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/png'),
      widthPx: width,
      heightPx: height,
      hasDiff: false,
    };
  }

  const sx = Math.max(0, minX - padPx);
  const sy = Math.max(0, minY - padPx);
  const ex = Math.min(width - 1, maxX + padPx);
  const ey = Math.min(height - 1, maxY + padPx);

  const cropW = ex - sx + 1;
  const cropH = ey - sy + 1;

  // Consider it meaningfully different only if at least 2% of width or height was removed
  const removedX = width - cropW;
  const removedY = height - cropH;
  const hasDiff = removedX > width * 0.02 || removedY > height * 0.02;

  if (!hasDiff) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/png'),
      widthPx: width,
      heightPx: height,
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
    hasDiff: true,
  };
}

/**
 * Re-runs white-border auto-trim on an existing MediaAsset with a new threshold.
 */
export async function retrimMediaAsset(
  media: MediaAsset,
  threshold: number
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

  const pxPerMm = media.rawWidthPx / media.naturalWidthMm;
  const padPx = Math.max(4, Math.round(pxPerMm * 1.2));
  const trimmed = trimCanvasWhitespace(canvas, threshold, padPx);

  return {
    ...media,
    trimmedDataUrl: trimmed.dataUrl,
    trimmedWidthPx: trimmed.widthPx,
    trimmedHeightPx: trimmed.heightPx,
    trimmedWidthMm: round1(trimmed.widthPx / pxPerMm),
    trimmedHeightMm: round1(trimmed.heightPx / pxPerMm),
    hasTrimmedDiff: trimmed.hasDiff,
    trimThreshold: threshold,
  };
}

/**
 * Loads an image file (PNG, JPG, WebP, etc.) into a MediaAsset with trimmed preview.
 */
export async function loadImageFile(
  file: File,
  trimThreshold = 246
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
  const padPx = Math.max(4, Math.round(pxPerMm * 1.2));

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
      hasTrimmedDiff: trimmed.hasDiff,
      trimThreshold,
    },
  };
}

/**
 * Renders every page of a PDF file to crisp high-DPI PNG MediaAssets with exact mm sizes.
 */
export async function loadPdfFile(
  file: File,
  trimThreshold = 246
): Promise<Array<{ name: string; pageNumber: number; sourcePdf: string; media: MediaAsset }>> {
  const buffer = await file.arrayBuffer();
  const loadingTask = getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const results: Array<{ name: string; pageNumber: number; sourcePdf: string; media: MediaAsset }> = [];
  const baseName = file.name.replace(/\.pdf$/i, '');

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const vp1 = page.getViewport({ scale: 1 });
    const naturalWidthMm = round1(vp1.width * PT_TO_MM);
    const naturalHeightMm = round1(vp1.height * PT_TO_MM);

    // Choose high crisp scale (for razor-sharp barcodes) while keeping canvas bounded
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
    const padPx = Math.max(5, Math.round(pxPerMm * 1.2)); // ~1.2mm buffer around outer border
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
        hasTrimmedDiff: trimmed.hasDiff,
        trimThreshold,
      },
    });
  }

  await pdf.destroy();
  return results;
}
