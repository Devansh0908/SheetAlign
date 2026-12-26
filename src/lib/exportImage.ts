import { AppSettings, GuideSettings, SheetConfig, SheetPage } from '../types';
import { getActiveDataUrl, getCropClipPath, PT_TO_MM } from './units';
import { getCssFontFamily, wrapTextLines } from './text';

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (rad <= 0.1) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawCanvasTextLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  xLeft: number,
  y: number,
  innerW: number,
  align: 'left' | 'center' | 'right' | 'justify',
  isLastInParagraph: boolean,
  fs: number,
  underline: boolean,
  letterSpacingPx: number
): void {
  const supportsLS = 'letterSpacing' in ctx;
  if (supportsLS) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
      letterSpacingPx ? `${letterSpacingPx}px` : '0px';
  }
  const tw = ctx.measureText(line).width;

  if (align === 'justify' && !isLastInParagraph && line.includes(' ') && tw < innerW) {
    const words = line.split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      const wordsW = words.reduce((sum, wd) => sum + ctx.measureText(wd).width, 0);
      const extraGap = (innerW - wordsW) / (words.length - 1);
      ctx.textAlign = 'left';
      let curX = xLeft;
      for (const wd of words) {
        ctx.fillText(wd, curX, y);
        curX += ctx.measureText(wd).width + extraGap;
      }
      if (underline) ctx.fillRect(xLeft, y + fs * 1.03, innerW, Math.max(1, fs * 0.065));
      return;
    }
  }

  ctx.textAlign = align === 'center' ? 'center' : align === 'right' ? 'right' : 'left';
  const tx = align === 'center' ? xLeft + innerW / 2 : align === 'right' ? xLeft + innerW : xLeft;
  ctx.fillText(line, tx, y);
  if (underline && line.length > 0) {
    const ux = align === 'center' ? tx - tw / 2 : align === 'right' ? tx - tw : tx;
    ctx.fillRect(ux, y + fs * 1.03, tw, Math.max(1, fs * 0.065));
  }
}

/**
 * Renders a SheetPage to a crisp high-DPI PNG or JPG data URL (150 / 300 / 600 DPI).
 */
export async function exportPageToImage(
  sheet: SheetConfig,
  page: SheetPage,
  pageIndex: number,
  totalPages: number,
  guides: GuideSettings,
  settings: AppSettings,
  format: 'png' | 'jpeg' = 'png',
  dpi = 300
): Promise<Blob> {
  const pxPerMm = dpi / 25.4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(100, Math.round(sheet.widthMm * pxPerMm));
  canvas.height = Math.max(100, Math.round(sheet.heightMm * pxPerMm));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const offX = settings.printerOffsetXMm * pxPerMm;
  const offY = settings.printerOffsetYMm * pxPerMm;
  const inkMult = settings.inkSaver ? 0.65 : 1;

  // Watermark
  if (settings.watermarkText.trim()) {
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.font = `700 ${Math.round(48 * PT_TO_MM * pxPerMm)}px Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(settings.watermarkText.trim(), 0, 0);
    ctx.restore();
  }

  for (const item of page.items) {
    const x = item.xMm * pxPerMm + offX;
    const y = item.yMm * pxPerMm + offY;
    const w = item.widthMm * pxPerMm;
    const h = item.heightMm * pxPerMm;
    const cx = x + w / 2;
    const cy = y + h / 2;

    ctx.save();
    ctx.globalAlpha = Math.max(0.1, Math.min(1, (item.opacity ?? 1) * (item.kind === 'rect' ? 1 : inkMult)));
    ctx.translate(cx, cy);
    ctx.rotate((item.rotation * Math.PI) / 180);

    if (item.kind === 'image' || item.kind === 'pdf' || item.kind === 'qr' || item.kind === 'barcode') {
      const url = getActiveDataUrl(item);
      if (url) {
        const img = await loadImg(url);
        const clip = getCropClipPath(item);
        if (clip && item.crop) {
          const sx = (item.crop.leftMm / Math.max(0.1, item.widthMm)) * img.naturalWidth;
          const sy = (item.crop.topMm / Math.max(0.1, item.heightMm)) * img.naturalHeight;
          const sw = Math.max(1, img.naturalWidth - sx - (item.crop.rightMm / Math.max(0.1, item.widthMm)) * img.naturalWidth);
          const sh = Math.max(1, img.naturalHeight - sy - (item.crop.bottomMm / Math.max(0.1, item.heightMm)) * img.naturalHeight);
          const dx = -w / 2 + item.crop.leftMm * pxPerMm;
          const dy = -h / 2 + item.crop.topMm * pxPerMm;
          const dw = Math.max(1, w - (item.crop.leftMm + item.crop.rightMm) * pxPerMm);
          const dh = Math.max(1, h - (item.crop.topMm + item.crop.bottomMm) * pxPerMm);
          ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
        } else {
          ctx.drawImage(img, -w / 2, -h / 2, w, h);
        }
      }
      if (guides.showCutLines) {
        ctx.save();
        ctx.strokeStyle = '#525252';
        ctx.lineWidth = Math.max(1, 0.22 * pxPerMm);
        ctx.setLineDash([2 * pxPerMm, 1.5 * pxPerMm]);
        ctx.strokeRect(-w / 2 - 0.5 * pxPerMm, -h / 2 - 0.5 * pxPerMm, w + pxPerMm, h + pxPerMm);
        ctx.restore();
      }
    } else if (item.kind === 'rect') {
      const rPx = (item.borderRadiusMm ?? 0) * pxPerMm;
      traceRoundedRect(ctx, -w / 2, -h / 2, w, h, rPx);
      if (item.fillColor && item.fillColor !== 'transparent') {
        ctx.fillStyle = item.fillColor;
        ctx.fill();
      }
      if (item.strokeWidthMm && item.strokeWidthMm > 0) {
        ctx.strokeStyle = item.strokeColor ?? '#111111';
        ctx.lineWidth = item.strokeWidthMm * pxPerMm;
        ctx.stroke();
      }
    } else if (item.kind === 'stamp') {
      const col = item.color ?? '#111111';
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(2, 0.9 * pxPerMm);
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = col;
      const fs = Math.min(h * 0.52, (w / Math.max(3, (item.text ?? 'STAMP').length)) * 1.45);
      ctx.font = `700 ${Math.round(fs)}px Helvetica, Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.text ?? item.stampKind ?? 'STAMP', 0, 0);
    } else if (item.kind === 'draw' && item.points && item.points.length > 0) {
      ctx.strokeStyle = item.color ?? '#111111';
      ctx.lineWidth = Math.max(1, (item.strokeWidthMm ?? 0.6) * pxPerMm);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (item.drawKind === 'highlighter') ctx.globalAlpha *= 0.35;
      if (item.drawKind === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        item.points.forEach((pt, idx) => {
          const px = (pt.x - 0.5) * w;
          const py = (pt.y - 0.5) * h;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        if (item.drawKind === 'arrow' && item.points.length >= 2) {
          const p0 = item.points[item.points.length - 2];
          const p1 = item.points[item.points.length - 1];
          const x1 = (p1.x - 0.5) * w;
          const y1 = (p1.y - 0.5) * h;
          const ang = Math.atan2(y1 - (p0.y - 0.5) * h, x1 - (p0.x - 0.5) * w);
          const head = 3.5 * pxPerMm;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 - head * Math.cos(ang - 0.5), y1 - head * Math.sin(ang - 0.5));
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 - head * Math.cos(ang + 0.5), y1 - head * Math.sin(ang + 0.5));
          ctx.stroke();
        }
      }
    } else if (item.kind === 'text') {
      const pad = (item.paddingMm ?? 0) * pxPerMm;
      const rPx = (item.borderRadiusMm ?? 0) * pxPerMm;
      traceRoundedRect(ctx, -w / 2, -h / 2, w, h, rPx);
      if (item.fillColor && item.fillColor !== 'transparent') {
        ctx.fillStyle = item.fillColor;
        ctx.fill();
      }
      if ((item.strokeWidthMm ?? 0) > 0) {
        ctx.strokeStyle = item.strokeColor ?? '#111111';
        ctx.lineWidth = (item.strokeWidthMm ?? 0) * pxPerMm;
        ctx.stroke();
      }
      if (item.text) {
        const fs = (item.fontSizePt ?? 12) * PT_TO_MM * pxPerMm;
        const lh = fs * (item.lineHeight ?? 1.25);
        const lsPx = (item.letterSpacingPt ?? 0) * PT_TO_MM * pxPerMm;
        const col = item.color ?? '#111111';
        ctx.fillStyle = col;
        ctx.font = `${item.fontStyle === 'italic' ? 'italic ' : ''}${item.fontWeight === 'bold' ? 700 : 400} ${fs}px ${getCssFontFamily(item.fontFamily)}`;
        ctx.textBaseline = 'top';
        const innerW = Math.max(4, w - pad * 2);
        const align = item.textAlign ?? 'left';
        const rawParas = item.text.replace(/\r\n/g, '\n').split('\n');
        let lineIdx = 0;
        for (const para of rawParas) {
          const wrapped = wrapTextLines(para, innerW, (s) => ctx.measureText(s).width);
          wrapped.forEach((line, wIdx) => {
            const ly = -h / 2 + pad + lineIdx * lh;
            if (ly <= h / 2 + fs) {
              drawCanvasTextLine(
                ctx,
                line,
                -w / 2 + pad,
                ly,
                innerW,
                align,
                wIdx === wrapped.length - 1,
                fs,
                item.textDecoration === 'underline',
                lsPx
              );
            }
            lineIdx++;
          });
        }
      }
    }

    ctx.restore();
  }

  // Footer
  if (settings.footerEnabled) {
    const label = `${settings.footerPrefix ? `${settings.footerPrefix} · ` : ''}Sheet ${pageIndex + 1} of ${totalPages} · ${new Date().toLocaleDateString()}`;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.font = `400 ${Math.round(8 * PT_TO_MM * pxPerMm)}px Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, canvas.width / 2, canvas.height - 3.5 * pxPerMm);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image export failed'))),
      format === 'jpeg' ? 'image/jpeg' : 'image/png',
      format === 'jpeg' ? 0.94 : undefined
    );
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
