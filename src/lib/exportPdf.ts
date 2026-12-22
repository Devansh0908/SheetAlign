import { degrees, PDFDocument, PDFEmbeddedPage, rgb, StandardFonts } from 'pdf-lib';
import { GuideSettings, SheetConfig, SheetItem, SheetPage } from '../types';
import { getActiveDataUrl, hasCrop, MM_TO_PT, normalizeCrop } from './units';
import { getPdfSourceBytes } from './pdfCache';

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const parts = dataUrl.split(',');
  const binary = atob(parts[1] || '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function rotateVec(dx: number, dy: number, thetaRad: number): { x: number; y: number } {
  const c = Math.cos(thetaRad);
  const s = Math.sin(thetaRad);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

async function renderCroppedDataUrl(item: SheetItem): Promise<{
  dataUrl: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}> {
  const baseUrl = getActiveDataUrl(item);
  if (!hasCrop(item.crop)) {
    return {
      dataUrl: baseUrl,
      xMm: item.xMm,
      yMm: item.yMm,
      widthMm: item.widthMm,
      heightMm: item.heightMm,
    };
  }

  const c = normalizeCrop(item.crop);
  const visW = Math.max(1, item.widthMm - c.leftMm - c.rightMm);
  const visH = Math.max(1, item.heightMm - c.topMm - c.bottomMm);

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode image for crop'));
    el.src = baseUrl;
  });

  const sx = (c.leftMm / Math.max(0.1, item.widthMm)) * img.naturalWidth;
  const sy = (c.topMm / Math.max(0.1, item.heightMm)) * img.naturalHeight;
  const sw = Math.max(1, (visW / Math.max(0.1, item.widthMm)) * img.naturalWidth);
  const sh = Math.max(1, (visH / Math.max(0.1, item.heightMm)) * img.naturalHeight);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sw);
  canvas.height = Math.round(sh);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  }

  const theta = (item.rotation * Math.PI) / 180;
  const rotOffset = rotateVec((c.leftMm - c.rightMm) / 2, (c.topMm - c.bottomMm) / 2, theta);
  const newCx = item.xMm + item.widthMm / 2 + rotOffset.x;
  const newCy = item.yMm + item.heightMm / 2 + rotOffset.y;

  return {
    dataUrl: canvas.toDataURL('image/png'),
    xMm: newCx - visW / 2,
    yMm: newCy - visH / 2,
    widthMm: visW,
    heightMm: visH,
  };
}

/**
 * Computes exact visible placement (accounting for manual crop insets) inside rotated coords.
 */
function computeVisibleBox(item: SheetItem): {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  cropFrac: { left: number; right: number; top: number; bottom: number };
} {
  if (!hasCrop(item.crop)) {
    return {
      xMm: item.xMm,
      yMm: item.yMm,
      widthMm: item.widthMm,
      heightMm: item.heightMm,
      cropFrac: { left: 0, right: 0, top: 0, bottom: 0 },
    };
  }
  const c = normalizeCrop(item.crop);
  const visW = Math.max(1, item.widthMm - c.leftMm - c.rightMm);
  const visH = Math.max(1, item.heightMm - c.topMm - c.bottomMm);
  const theta = (item.rotation * Math.PI) / 180;
  const rotOffset = rotateVec((c.leftMm - c.rightMm) / 2, (c.topMm - c.bottomMm) / 2, theta);
  const newCx = item.xMm + item.widthMm / 2 + rotOffset.x;
  const newCy = item.yMm + item.heightMm / 2 + rotOffset.y;
  return {
    xMm: newCx - visW / 2,
    yMm: newCy - visH / 2,
    widthMm: visW,
    heightMm: visH,
    cropFrac: {
      left: c.leftMm / Math.max(0.1, item.widthMm),
      right: c.rightMm / Math.max(0.1, item.widthMm),
      top: c.topMm / Math.max(0.1, item.heightMm),
      bottom: c.bottomMm / Math.max(0.1, item.heightMm),
    },
  };
}

export interface ExportOptions {
  /** Optional map of pdfKey -> raw PDF bytes (used by automated tests or external callers) */
  pdfBytesMap?: Map<string, Uint8Array>;
}

/**
 * Exports one or more SheetPages into a single exact-physical-size PDF.
 * Vector PDF items are embedded natively via pdf-lib embedPage() for infinite sharpness
 * (unless Crisp B&W pixel threshold mode is enabled, in which case the B&W PNG is used).
 */
export async function exportSheetsToPdf(
  sheet: SheetConfig,
  pages: SheetPage[],
  guides: GuideSettings,
  options?: ExportOptions
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const pageWidthPt = sheet.widthMm * MM_TO_PT;
  const pageHeightPt = sheet.heightMm * MM_TO_PT;

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const imageCache = new Map<string, Awaited<ReturnType<typeof pdfDoc.embedPng>>>();
  const srcDocCache = new Map<string, PDFDocument>();
  const embeddedPdfPageCache = new Map<string, PDFEmbeddedPage>();

  const lookupPdfBytes = (pdfKey?: string): Uint8Array | undefined => {
    if (!pdfKey) return undefined;
    return options?.pdfBytesMap?.get(pdfKey) ?? getPdfSourceBytes(pdfKey);
  };

  for (const sheetPage of pages) {
    const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);

    for (const item of sheetPage.items) {
      const opacity = Math.max(0.1, Math.min(1, item.opacity ?? 1));
      const thetaDeg = -item.rotation;
      const thetaRad = (thetaDeg * Math.PI) / 180;

      if (item.kind === 'pdf' && !item.bwMode && item.media?.pdfKey) {
        const srcBytes = lookupPdfBytes(item.media.pdfKey);
        const pageIdx = item.media.pdfPageIndex ?? 0;

        if (srcBytes) {
          let srcDoc = srcDocCache.get(item.media.pdfKey);
          if (!srcDoc) {
            srcDoc = await PDFDocument.load(srcBytes);
            srcDocCache.set(item.media.pdfKey, srcDoc);
          }

          if (pageIdx >= 0 && pageIdx < srcDoc.getPageCount()) {
            const srcPage = srcDoc.getPage(pageIdx);
            const { width: srcW, height: srcH } = srcPage.getSize();
            const vis = computeVisibleBox(item);

            // Base box inside source page (normalized 0..1 from top-left)
            const trim =
              item.autoTrim && item.media.hasTrimmedDiff && item.media.trimBoxNorm
                ? item.media.trimBoxNorm
                : { x: 0, y: 0, w: 1, h: 1 };

            const normLeft = trim.x + vis.cropFrac.left * trim.w;
            const normRight = trim.x + (1 - vis.cropFrac.right) * trim.w;
            const normTop = trim.y + vis.cropFrac.top * trim.h;
            const normBottom = trim.y + (1 - vis.cropFrac.bottom) * trim.h;

            // Convert top-left normalized box -> PDF bottom-left boundingBox (pt)
            const leftPt = Math.max(0, normLeft * srcW);
            const rightPt = Math.min(srcW, normRight * srcW);
            const topPt = Math.min(srcH, (1 - normTop) * srcH);
            const bottomPt = Math.max(0, (1 - normBottom) * srcH);

            const cacheKey = `${item.media.pdfKey}#${pageIdx}:${leftPt.toFixed(1)},${bottomPt.toFixed(1)},${rightPt.toFixed(1)},${topPt.toFixed(1)}`;
            let embeddedPage = embeddedPdfPageCache.get(cacheKey);
            if (!embeddedPage) {
              embeddedPage = await pdfDoc.embedPage(srcPage, {
                left: leftPt,
                bottom: bottomPt,
                right: Math.max(leftPt + 1, rightPt),
                top: Math.max(bottomPt + 1, topPt),
              });
              embeddedPdfPageCache.set(cacheKey, embeddedPage);
            }

            const wPt = vis.widthMm * MM_TO_PT;
            const hPt = vis.heightMm * MM_TO_PT;
            const cxPt = (vis.xMm + vis.widthMm / 2) * MM_TO_PT;
            const cyPt = pageHeightPt - (vis.yMm + vis.heightMm / 2) * MM_TO_PT;
            const blOffset = rotateVec(-wPt / 2, -hPt / 2, thetaRad);

            page.drawPage(embeddedPage, {
              x: cxPt + blOffset.x,
              y: cyPt + blOffset.y,
              width: wPt,
              height: hPt,
              rotate: degrees(thetaDeg),
              opacity,
            });

            drawFinishingMarks(page, cxPt, cyPt, wPt, hPt, thetaDeg, thetaRad, guides);
            continue;
          }
        }
      }

      if (item.kind === 'image' || item.kind === 'pdf') {
        const prepared = await renderCroppedDataUrl(item);
        if (!prepared.dataUrl) continue;

        const wPt = prepared.widthMm * MM_TO_PT;
        const hPt = prepared.heightMm * MM_TO_PT;
        const cxPt = (prepared.xMm + prepared.widthMm / 2) * MM_TO_PT;
        const cyPt = pageHeightPt - (prepared.yMm + prepared.heightMm / 2) * MM_TO_PT;
        const blOffset = rotateVec(-wPt / 2, -hPt / 2, thetaRad);

        let embedded = imageCache.get(prepared.dataUrl);
        if (!embedded) {
          embedded = await pdfDoc.embedPng(dataUrlToBytes(prepared.dataUrl));
          imageCache.set(prepared.dataUrl, embedded);
        }

        page.drawImage(embedded, {
          x: cxPt + blOffset.x,
          y: cyPt + blOffset.y,
          width: wPt,
          height: hPt,
          rotate: degrees(thetaDeg),
          opacity,
        });

        drawFinishingMarks(page, cxPt, cyPt, wPt, hPt, thetaDeg, thetaRad, guides);
      } else if (item.kind === 'text' && item.text) {
        const wPt = item.widthMm * MM_TO_PT;
        const hPt = item.heightMm * MM_TO_PT;
        const cxPt = (item.xMm + item.widthMm / 2) * MM_TO_PT;
        const cyPt = pageHeightPt - (item.yMm + item.heightMm / 2) * MM_TO_PT;

        const font = item.fontWeight === 'bold' ? fontBold : fontRegular;
        const sizePt = Math.max(6, item.fontSizePt ?? 12);
        const lineHeightPt = sizePt * 1.25;
        const c = hexToRgb(item.color ?? '#111111');
        const lines = item.text.split(/\r?\n/);

        lines.forEach((line, lineIdx) => {
          const textW = font.widthOfTextAtSize(line, sizePt);
          let localX = -wPt / 2 + 2;
          if (item.textAlign === 'center') localX = -textW / 2;
          else if (item.textAlign === 'right') localX = wPt / 2 - textW - 2;
          const localY = hPt / 2 - sizePt * 0.95 - lineIdx * lineHeightPt;
          const pos = rotateVec(localX, localY, thetaRad);

          page.drawText(line, {
            x: cxPt + pos.x,
            y: cyPt + pos.y,
            size: sizePt,
            font,
            color: rgb(c.r, c.g, c.b),
            rotate: degrees(thetaDeg),
            opacity,
          });
        });
      }
    }
  }

  return pdfDoc.save();
}

function drawFinishingMarks(
  page: ReturnType<PDFDocument['addPage']>,
  cxPt: number,
  cyPt: number,
  wPt: number,
  hPt: number,
  thetaDeg: number,
  thetaRad: number,
  guides: GuideSettings
): void {
  if (guides.showCutLines) {
    const pad = 0.5 * MM_TO_PT;
    const cw = wPt + pad * 2;
    const ch = hPt + pad * 2;
    const cOffset = rotateVec(-cw / 2, -ch / 2, thetaRad);
    page.drawRectangle({
      x: cxPt + cOffset.x,
      y: cyPt + cOffset.y,
      width: cw,
      height: ch,
      borderColor: rgb(0.4, 0.4, 0.4),
      borderWidth: 0.55,
      borderDashArray: [4, 3],
      rotate: degrees(thetaDeg),
    });
  }

  if (guides.showCropMarks) {
    const len = 3.2 * MM_TO_PT;
    const off = 1.2 * MM_TO_PT;
    const hw = wPt / 2;
    const hh = hPt / 2;
    const markColor = rgb(0.15, 0.15, 0.15);
    const thickness = 0.5;

    const corners: Array<[number, number, number, number]> = [
      [-hw, hh, -1, 1],
      [hw, hh, 1, 1],
      [-hw, -hh, -1, -1],
      [hw, -hh, 1, -1],
    ];

    for (const [cx, cy, sx, sy] of corners) {
      const h1 = rotateVec(cx + sx * off, cy, thetaRad);
      const h2 = rotateVec(cx + sx * (off + len), cy, thetaRad);
      page.drawLine({
        start: { x: cxPt + h1.x, y: cyPt + h1.y },
        end: { x: cxPt + h2.x, y: cyPt + h2.y },
        thickness,
        color: markColor,
      });
      const v1 = rotateVec(cx, cy + sy * off, thetaRad);
      const v2 = rotateVec(cx, cy + sy * (off + len), thetaRad);
      page.drawLine({
        start: { x: cxPt + v1.x, y: cyPt + v1.y },
        end: { x: cxPt + v2.x, y: cyPt + v2.y },
        thickness,
        color: markColor,
      });
    }
  }
}

export function triggerPdfDownload(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerJsonDownload(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
