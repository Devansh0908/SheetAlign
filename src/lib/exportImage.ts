import { AppSettings, GuideSettings, SheetConfig, SheetPage } from '../types';
import { getActiveDataUrl, getCropClipPath, PT_TO_MM } from './units';

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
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
      ctx.fillStyle = item.fillColor ?? '#ffffff';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      if (item.strokeWidthMm && item.strokeWidthMm > 0) {
        ctx.strokeStyle = item.strokeColor ?? '#111111';
        ctx.lineWidth = item.strokeWidthMm * pxPerMm;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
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
    } else if (item.kind === 'text' && item.text) {
      const fs = (item.fontSizePt ?? 12) * PT_TO_MM * pxPerMm;
      ctx.fillStyle = item.color ?? '#111111';
      ctx.font = `${item.fontWeight === 'bold' ? 700 : 400} ${fs}px Helvetica, Arial, sans-serif`;
      ctx.textBaseline = 'top';
      ctx.textAlign = item.textAlign ?? 'left';
      const tx = item.textAlign === 'center' ? 0 : item.textAlign === 'right' ? w / 2 : -w / 2;
      item.text.split(/\r?\n/).forEach((line, i) => {
        ctx.fillText(line, tx, -h / 2 + i * fs * 1.25);
      });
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
