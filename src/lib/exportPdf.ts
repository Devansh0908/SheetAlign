import { degrees, PDFDocument, PDFEmbeddedPage, PDFFont, rgb, StandardFonts } from 'pdf-lib';
import { AppSettings, FontFamily, GuideSettings, SheetConfig, SheetItem, SheetPage } from '../types';
import { getActiveDataUrl, hasCrop, MM_TO_PT, normalizeCrop, PT_TO_MM } from './units';
import { getPdfSourceBytes } from './pdfCache';
import { getCssFontFamily, isWinAnsiSafe, sanitizeWinAnsi, wrapTextLines } from './text';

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

/**
 * Rasterizes a single Unicode text box (e.g. containing ₹, Devanagari, ✓) at 300 DPI PNG
 * so pdf-lib never crashes on non-WinAnsi glyphs while preserving exact layout & styling.
 */
function rasterizeUnicodeTextBox(item: SheetItem): string | null {
  if (typeof document === 'undefined') return null;
  const dpi = 300;
  const pxPerMm = dpi / 25.4;
  const wPx = Math.max(8, Math.round(item.widthMm * pxPerMm));
  const hPx = Math.max(8, Math.round(item.heightMm * pxPerMm));
  const canvas = document.createElement('canvas');
  canvas.width = wPx;
  canvas.height = hPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const rad = Math.max(0, Math.min((item.borderRadiusMm ?? 0) * pxPerMm, wPx / 2, hPx / 2));
  const drawBoxPath = () => {
    ctx.beginPath();
    if (rad <= 0.1) {
      ctx.rect(0, 0, wPx, hPx);
    } else {
      ctx.moveTo(rad, 0);
      ctx.lineTo(wPx - rad, 0);
      ctx.quadraticCurveTo(wPx, 0, wPx, rad);
      ctx.lineTo(wPx, hPx - rad);
      ctx.quadraticCurveTo(wPx, hPx, wPx - rad, hPx);
      ctx.lineTo(rad, hPx);
      ctx.quadraticCurveTo(0, hPx, 0, hPx - rad);
      ctx.lineTo(0, rad);
      ctx.quadraticCurveTo(0, 0, rad, 0);
      ctx.closePath();
    }
  };

  if (item.fillColor && item.fillColor !== 'transparent') {
    drawBoxPath();
    ctx.fillStyle = item.fillColor;
    ctx.fill();
  }
  if ((item.strokeWidthMm ?? 0) > 0) {
    drawBoxPath();
    ctx.strokeStyle = item.strokeColor ?? '#111111';
    ctx.lineWidth = (item.strokeWidthMm ?? 0) * pxPerMm;
    ctx.stroke();
  }

  if (item.text) {
    const pad = Math.max(0, (item.paddingMm ?? 0) * pxPerMm);
    const fs = Math.max(6, item.fontSizePt ?? 12) * PT_TO_MM * pxPerMm;
    const lh = fs * (item.lineHeight ?? 1.25);
    ctx.fillStyle = item.color ?? '#111111';
    ctx.font = `${item.fontStyle === 'italic' ? 'italic ' : ''}${item.fontWeight === 'bold' ? 700 : 400} ${fs}px ${getCssFontFamily(item.fontFamily)}, "Segoe UI Symbol", "Nirmala UI", sans-serif`;
    ctx.textBaseline = 'top';
    const innerW = Math.max(4, wPx - pad * 2);
    const align = item.textAlign ?? 'left';
    const lines = wrapTextLines(item.text, innerW, (s) => ctx.measureText(s).width);
    lines.forEach((line, i) => {
      const ly = pad + i * lh;
      if (ly > hPx + fs) return;
      const tw = ctx.measureText(line).width;
      ctx.textAlign = align === 'center' ? 'center' : align === 'right' ? 'right' : 'left';
      const tx = align === 'center' ? wPx / 2 : align === 'right' ? wPx - pad : pad;
      ctx.fillText(line, tx, ly);
      if (item.textDecoration === 'underline' && line.length > 0) {
        const ux = align === 'center' ? tx - tw / 2 : align === 'right' ? tx - tw : tx;
        ctx.fillRect(ux, ly + fs * 1.03, tw, Math.max(1, fs * 0.065));
      }
    });
  }

  return canvas.toDataURL('image/png');
}

function drawRoundedPdfRect(
  page: ReturnType<PDFDocument['addPage']>,
  cxPt: number,
  cyPt: number,
  wPt: number,
  hPt: number,
  radiusPt: number,
  thetaRad: number,
  fillRgb?: { r: number; g: number; b: number },
  strokeRgb?: { r: number; g: number; b: number },
  borderWidthPt = 0,
  opacity = 1
): void {
  const r = Math.max(0, Math.min(radiusPt, wPt / 2, hPt / 2));
  if (r <= 0.25) {
    const bl = rotateVec(-wPt / 2, -hPt / 2, thetaRad);
    const thetaDeg = (thetaRad * 180) / Math.PI;
    page.drawRectangle({
      x: cxPt + bl.x,
      y: cyPt + bl.y,
      width: wPt,
      height: hPt,
      color: fillRgb ? rgb(fillRgb.r, fillRgb.g, fillRgb.b) : undefined,
      borderColor: strokeRgb ? rgb(strokeRgb.r, strokeRgb.g, strokeRgb.b) : undefined,
      borderWidth: strokeRgb ? borderWidthPt : 0,
      rotate: degrees(thetaDeg),
      opacity,
    });
    return;
  }

  const hw = wPt / 2;
  const hh = hPt / 2;
  const k = 0.5522847498 * r;
  const t = (lx: number, ly: number) => {
    const v = rotateVec(lx, ly, thetaRad);
    return `${(cxPt + v.x).toFixed(2)} ${(cyPt + v.y).toFixed(2)}`;
  };
  const d = [
    `M ${t(-hw + r, hh)}`,
    `L ${t(hw - r, hh)}`,
    `C ${t(hw - r + k, hh)} ${t(hw, hh - r + k)} ${t(hw, hh - r)}`,
    `L ${t(hw, -hh + r)}`,
    `C ${t(hw, -hh + r - k)} ${t(hw - r + k, -hh)} ${t(hw - r, -hh)}`,
    `L ${t(-hw + r, -hh)}`,
    `C ${t(-hw + r - k, -hh)} ${t(-hw, -hh + r - k)} ${t(-hw, -hh + r)}`,
    `L ${t(-hw, hh - r)}`,
    `C ${t(-hw, hh - r + k)} ${t(-hw + r - k, hh)} ${t(-hw + r, hh)}`,
    'Z',
  ].join(' ');
  page.drawSvgPath(d, {
    x: 0,
    y: 0,
    color: fillRgb ? rgb(fillRgb.r, fillRgb.g, fillRgb.b) : undefined,
    borderColor: strokeRgb ? rgb(strokeRgb.r, strokeRgb.g, strokeRgb.b) : undefined,
    borderWidth: strokeRgb ? borderWidthPt : 0,
    opacity,
    borderOpacity: opacity,
  });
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

function computeVisibleBox(item: SheetItem) {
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
  pdfBytesMap?: Map<string, Uint8Array>;
  settings?: Partial<AppSettings>;
}

/**
 * Exports SheetPages into an exact-physical-size vector PDF.
 * Supports vector-native embedPage, whiteout rects, drawings, stamps, QR/barcodes,
 * printer calibration offsets, ink saver, watermark, and sheet footers.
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
  const fontCache = new Map<string, PDFFont>([
    ['sans-normal-normal', fontRegular],
    ['sans-bold-normal', fontBold],
  ]);
  const getPdfFont = async (family: FontFamily = 'sans', bold = false, italic = false): Promise<PDFFont> => {
    const key = `${family}-${bold ? 'bold' : 'normal'}-${italic ? 'italic' : 'normal'}`;
    const existing = fontCache.get(key);
    if (existing) return existing;
    let std = StandardFonts.Helvetica;
    if (family === 'serif') {
      std = bold && italic ? StandardFonts.TimesRomanBoldItalic : bold ? StandardFonts.TimesRomanBold : italic ? StandardFonts.TimesRomanItalic : StandardFonts.TimesRoman;
    } else if (family === 'mono') {
      std = bold && italic ? StandardFonts.CourierBoldOblique : bold ? StandardFonts.CourierBold : italic ? StandardFonts.CourierOblique : StandardFonts.Courier;
    } else {
      std = bold && italic ? StandardFonts.HelveticaBoldOblique : bold ? StandardFonts.HelveticaBold : italic ? StandardFonts.HelveticaOblique : StandardFonts.Helvetica;
    }
    const embedded = await pdfDoc.embedFont(std);
    fontCache.set(key, embedded);
    return embedded;
  };
  const imageCache = new Map<string, Awaited<ReturnType<typeof pdfDoc.embedPng>>>();
  const srcDocCache = new Map<string, PDFDocument>();
  const embeddedPdfPageCache = new Map<string, PDFEmbeddedPage>();

  const offXMm = options?.settings?.printerOffsetXMm ?? 0;
  const offYMm = options?.settings?.printerOffsetYMm ?? 0;
  const inkSaver = Boolean(options?.settings?.inkSaver);
  const inkMult = inkSaver ? 0.65 : 1;
  const watermarkText = (options?.settings?.watermarkText ?? '').trim();
  const footerEnabled = Boolean(options?.settings?.footerEnabled);
  const footerPrefix = (options?.settings?.footerPrefix ?? '').trim();

  const lookupPdfBytes = (pdfKey?: string): Uint8Array | undefined => {
    if (!pdfKey) return undefined;
    return options?.pdfBytesMap?.get(pdfKey) ?? getPdfSourceBytes(pdfKey);
  };

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const sheetPage = pages[pIdx];
    const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);

    if (watermarkText) {
      const safeWm = isWinAnsiSafe(watermarkText) ? watermarkText : sanitizeWinAnsi(watermarkText);
      const wSize = 44;
      const tw = fontBold.widthOfTextAtSize(safeWm, wSize);
      const rad = Math.PI / 4;
      const bl = rotateVec(-tw / 2, -wSize / 3, rad);
      page.drawText(safeWm, {
        x: pageWidthPt / 2 + bl.x,
        y: pageHeightPt / 2 + bl.y,
        size: wSize,
        font: fontBold,
        color: rgb(0, 0, 0),
        opacity: 0.08,
        rotate: degrees(45),
      });
    }

    for (const rawItem of sheetPage.items) {
      const item: SheetItem = {
        ...rawItem,
        xMm: rawItem.xMm + offXMm,
        yMm: rawItem.yMm + offYMm,
      };
      const opacity = Math.max(0.1, Math.min(1, (item.opacity ?? 1) * (item.kind === 'rect' ? 1 : inkMult)));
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
            const trim =
              item.autoTrim && item.media.hasTrimmedDiff && item.media.trimBoxNorm
                ? item.media.trimBoxNorm
                : { x: 0, y: 0, w: 1, h: 1 };

            const normLeft = trim.x + vis.cropFrac.left * trim.w;
            const normRight = trim.x + (1 - vis.cropFrac.right) * trim.w;
            const normTop = trim.y + vis.cropFrac.top * trim.h;
            const normBottom = trim.y + (1 - vis.cropFrac.bottom) * trim.h;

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

      if (item.kind === 'image' || item.kind === 'pdf' || item.kind === 'qr' || item.kind === 'barcode') {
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
        continue;
      }

      const wPt = item.widthMm * MM_TO_PT;
      const hPt = item.heightMm * MM_TO_PT;
      const cxPt = (item.xMm + item.widthMm / 2) * MM_TO_PT;
      const cyPt = pageHeightPt - (item.yMm + item.heightMm / 2) * MM_TO_PT;
      const blOffset = rotateVec(-wPt / 2, -hPt / 2, thetaRad);

      if (item.kind === 'rect') {
        const hasFill = Boolean(item.fillColor && item.fillColor !== 'transparent');
        const hasStroke = (item.strokeWidthMm ?? 0) > 0;
        const fc = hasFill ? hexToRgb(item.fillColor!) : undefined;
        const sc = hasStroke ? hexToRgb(item.strokeColor ?? '#111111') : undefined;
        drawRoundedPdfRect(
          page,
          cxPt,
          cyPt,
          wPt,
          hPt,
          (item.borderRadiusMm ?? 0) * MM_TO_PT,
          thetaRad,
          fc,
          sc,
          hasStroke ? (item.strokeWidthMm ?? 0.4) * MM_TO_PT : 0,
          item.opacity ?? 1
        );
        continue;
      }

      if (item.kind === 'stamp') {
        const col = hexToRgb(item.color ?? '#111111');
        const rawLabel = item.text ?? item.stampKind ?? 'STAMP';
        const label = isWinAnsiSafe(rawLabel) ? rawLabel : sanitizeWinAnsi(rawLabel);
        page.drawRectangle({
          x: cxPt + blOffset.x,
          y: cyPt + blOffset.y,
          width: wPt,
          height: hPt,
          borderColor: rgb(col.r, col.g, col.b),
          borderWidth: 0.85 * MM_TO_PT,
          rotate: degrees(thetaDeg),
          opacity,
        });
        const maxSizeByH = hPt * 0.52;
        const maxSizeByW = (wPt * 0.86) / Math.max(1, fontBold.widthOfTextAtSize(label, 1));
        const sizePt = Math.max(6, Math.min(maxSizeByH, maxSizeByW));
        const textW = fontBold.widthOfTextAtSize(label, sizePt);
        const pos = rotateVec(-textW / 2, -sizePt * 0.34, thetaRad);
        page.drawText(label, {
          x: cxPt + pos.x,
          y: cyPt + pos.y,
          size: sizePt,
          font: fontBold,
          color: rgb(col.r, col.g, col.b),
          rotate: degrees(thetaDeg),
          opacity,
        });
        continue;
      }

      if (item.kind === 'draw' && item.points && item.points.length > 0) {
        const col = hexToRgb(item.color ?? '#111111');
        const strokePt = Math.max(0.5, (item.strokeWidthMm ?? 0.6) * MM_TO_PT);
        const drawOpacity = item.drawKind === 'highlighter' ? opacity * 0.35 : opacity;

        if (item.drawKind === 'ellipse') {
          page.drawEllipse({
            x: cxPt,
            y: cyPt,
            xScale: Math.max(1, wPt / 2),
            yScale: Math.max(1, hPt / 2),
            borderColor: rgb(col.r, col.g, col.b),
            borderWidth: strokePt,
            borderOpacity: drawOpacity,
          });
        } else {
          for (let i = 1; i < item.points.length; i++) {
            const p0 = item.points[i - 1];
            const p1 = item.points[i];
            const v0 = rotateVec((p0.x - 0.5) * wPt, (0.5 - p0.y) * hPt, thetaRad);
            const v1 = rotateVec((p1.x - 0.5) * wPt, (0.5 - p1.y) * hPt, thetaRad);
            page.drawLine({
              start: { x: cxPt + v0.x, y: cyPt + v0.y },
              end: { x: cxPt + v1.x, y: cyPt + v1.y },
              thickness: strokePt,
              color: rgb(col.r, col.g, col.b),
              opacity: drawOpacity,
            });
          }
          if (item.drawKind === 'arrow' && item.points.length >= 2) {
            const p0 = item.points[item.points.length - 2];
            const p1 = item.points[item.points.length - 1];
            const x0 = (p0.x - 0.5) * wPt;
            const y0 = (0.5 - p0.y) * hPt;
            const x1 = (p1.x - 0.5) * wPt;
            const y1 = (0.5 - p1.y) * hPt;
            const ang = Math.atan2(y1 - y0, x1 - x0);
            const head = 3.4 * MM_TO_PT;
            const tip = rotateVec(x1, y1, thetaRad);
            const wA = rotateVec(x1 - head * Math.cos(ang - 0.5), y1 - head * Math.sin(ang - 0.5), thetaRad);
            const wB = rotateVec(x1 - head * Math.cos(ang + 0.5), y1 - head * Math.sin(ang + 0.5), thetaRad);
            page.drawLine({ start: { x: cxPt + tip.x, y: cyPt + tip.y }, end: { x: cxPt + wA.x, y: cyPt + wA.y }, thickness: strokePt, color: rgb(col.r, col.g, col.b), opacity: drawOpacity });
            page.drawLine({ start: { x: cxPt + tip.x, y: cyPt + tip.y }, end: { x: cxPt + wB.x, y: cyPt + wB.y }, thickness: strokePt, color: rgb(col.r, col.g, col.b), opacity: drawOpacity });
          }
        }
        continue;
      }

      if (item.kind === 'text') {
        const needsUnicodeRaster = Boolean(item.text && !isWinAnsiSafe(item.text));
        if (needsUnicodeRaster) {
          const rasterUrl = rasterizeUnicodeTextBox(item);
          if (rasterUrl) {
            let embedded = imageCache.get(rasterUrl);
            if (!embedded) {
              embedded = await pdfDoc.embedPng(dataUrlToBytes(rasterUrl));
              imageCache.set(rasterUrl, embedded);
            }
            page.drawImage(embedded, {
              x: cxPt + blOffset.x,
              y: cyPt + blOffset.y,
              width: wPt,
              height: hPt,
              rotate: degrees(thetaDeg),
              opacity,
            });
            continue;
          }
        }

        const hasFill = Boolean(item.fillColor && item.fillColor !== 'transparent');
        const hasStroke = (item.strokeWidthMm ?? 0) > 0;
        if (hasFill || hasStroke) {
          const fc = hasFill ? hexToRgb(item.fillColor!) : undefined;
          const sc = hasStroke ? hexToRgb(item.strokeColor ?? '#111111') : undefined;
          drawRoundedPdfRect(
            page,
            cxPt,
            cyPt,
            wPt,
            hPt,
            (item.borderRadiusMm ?? 0) * MM_TO_PT,
            thetaRad,
            fc,
            sc,
            hasStroke ? (item.strokeWidthMm ?? 0.4) * MM_TO_PT : 0,
            opacity
          );
        }

        if (item.text) {
          const safeText = isWinAnsiSafe(item.text) ? item.text : sanitizeWinAnsi(item.text);
          const font = await getPdfFont(
            item.fontFamily ?? 'sans',
            item.fontWeight === 'bold',
            item.fontStyle === 'italic'
          );
          const sizePt = Math.max(6, item.fontSizePt ?? 12);
          const lineHeightPt = sizePt * (item.lineHeight ?? 1.25);
          const padPt = Math.max(0, (item.paddingMm ?? 0) * MM_TO_PT);
          const innerW = Math.max(4, wPt - padPt * 2);
          const c = hexToRgb(item.color ?? '#111111');
          const align = item.textAlign ?? 'left';

          const rawParas = safeText.replace(/\r\n/g, '\n').split('\n');
          let lineIdx = 0;
          for (const para of rawParas) {
            const wrapped = wrapTextLines(para, innerW, (s) => font.widthOfTextAtSize(s, sizePt));
            wrapped.forEach((line, wIdx) => {
              const localY = hPt / 2 - padPt - sizePt * 0.92 - lineIdx * lineHeightPt;
              lineIdx++;
              if (localY < -hPt / 2 - sizePt * 0.25) return;

              const textW = font.widthOfTextAtSize(line, sizePt);
              const isLastInPara = wIdx === wrapped.length - 1;

              if (align === 'justify' && !isLastInPara && line.includes(' ') && textW < innerW) {
                const words = line.split(/\s+/).filter(Boolean);
                if (words.length > 1) {
                  const wordsW = words.reduce((sum, wd) => sum + font.widthOfTextAtSize(wd, sizePt), 0);
                  const gap = (innerW - wordsW) / (words.length - 1);
                  let curX = -wPt / 2 + padPt;
                  for (const wd of words) {
                    const pos = rotateVec(curX, localY, thetaRad);
                    page.drawText(wd, {
                      x: cxPt + pos.x,
                      y: cyPt + pos.y,
                      size: sizePt,
                      font,
                      color: rgb(c.r, c.g, c.b),
                      rotate: degrees(thetaDeg),
                      opacity,
                    });
                    curX += font.widthOfTextAtSize(wd, sizePt) + gap;
                  }
                  if (item.textDecoration === 'underline') {
                    const uY = localY - sizePt * 0.14;
                    const uStart = rotateVec(-wPt / 2 + padPt, uY, thetaRad);
                    const uEnd = rotateVec(wPt / 2 - padPt, uY, thetaRad);
                    page.drawLine({
                      start: { x: cxPt + uStart.x, y: cyPt + uStart.y },
                      end: { x: cxPt + uEnd.x, y: cyPt + uEnd.y },
                      thickness: Math.max(0.45, sizePt * 0.06),
                      color: rgb(c.r, c.g, c.b),
                      opacity,
                    });
                  }
                  return;
                }
              }

              let localX = -wPt / 2 + padPt;
              if (align === 'center') localX = -textW / 2;
              else if (align === 'right') localX = wPt / 2 - textW - padPt;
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

              if (item.textDecoration === 'underline' && line.length > 0) {
                const uY = localY - sizePt * 0.14;
                const uStart = rotateVec(localX, uY, thetaRad);
                const uEnd = rotateVec(localX + textW, uY, thetaRad);
                page.drawLine({
                  start: { x: cxPt + uStart.x, y: cyPt + uStart.y },
                  end: { x: cxPt + uEnd.x, y: cyPt + uEnd.y },
                  thickness: Math.max(0.45, sizePt * 0.06),
                  color: rgb(c.r, c.g, c.b),
                  opacity,
                });
              }
            });
          }
        }
      }
    }

    if (footerEnabled) {
      const rawFooter = `${footerPrefix ? `${footerPrefix} · ` : ''}Sheet ${pIdx + 1} of ${pages.length} · ${new Date().toLocaleDateString()}`;
      const text = isWinAnsiSafe(rawFooter) ? rawFooter : sanitizeWinAnsi(rawFooter);
      const fs = 7.5;
      const tw = fontRegular.widthOfTextAtSize(text, fs);
      page.drawText(text, {
        x: (pageWidthPt - tw) / 2,
        y: 2.8 * MM_TO_PT,
        size: fs,
        font: fontRegular,
        color: rgb(0.35, 0.35, 0.35),
      });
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
      page.drawLine({ start: { x: cxPt + h1.x, y: cyPt + h1.y }, end: { x: cxPt + h2.x, y: cyPt + h2.y }, thickness, color: markColor });
      const v1 = rotateVec(cx, cy + sy * off, thetaRad);
      const v2 = rotateVec(cx, cy + sy * (off + len), thetaRad);
      page.drawLine({ start: { x: cxPt + v1.x, y: cyPt + v1.y }, end: { x: cxPt + v2.x, y: cyPt + v2.y }, thickness, color: markColor });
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
