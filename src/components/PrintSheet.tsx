import React from 'react';
import { AppSettings, GuideSettings, SheetConfig, SheetItem, SheetPage } from '../types';
import { getActiveDataUrl, getCropClipPath } from '../lib/units';
import { getCssFontFamily } from '../lib/text';

interface PrintSheetProps {
  sheet: SheetConfig;
  pages: SheetPage[];
  guides: GuideSettings;
  settings: AppSettings;
}

/**
 * Shared SVG renderer for freehand pen / highlighter / line / arrow / ellipse drawings.
 */
export const DrawItemSvg: React.FC<{ item: SheetItem }> = ({ item }) => {
  const pts = item.points ?? [];
  const color = item.color ?? '#111111';
  const strokeW = Math.max(0.5, item.strokeWidthMm ?? 0.6);
  const viewW = Math.max(1, item.widthMm);
  const viewH = Math.max(1, item.heightMm);

  if (item.drawKind === 'ellipse') {
    return (
      <svg viewBox={`0 0 ${viewW} ${viewH}`} className="w-full h-full block overflow-visible">
        <ellipse
          cx={viewW / 2}
          cy={viewH / 2}
          rx={Math.max(0.5, viewW / 2 - strokeW / 2)}
          ry={Math.max(0.5, viewH / 2 - strokeW / 2)}
          fill="none"
          stroke={color}
          strokeWidth={strokeW}
        />
      </svg>
    );
  }

  const d = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${(p.x * viewW).toFixed(2)} ${(p.y * viewH).toFixed(2)}`)
    .join(' ');

  let arrowHead = '';
  if (item.drawKind === 'arrow' && pts.length >= 2) {
    const p0 = pts[pts.length - 2];
    const p1 = pts[pts.length - 1];
    const x1 = p1.x * viewW;
    const y1 = p1.y * viewH;
    const ang = Math.atan2(y1 - p0.y * viewH, x1 - p0.x * viewW);
    const head = Math.max(3, strokeW * 4.5);
    arrowHead = `M ${(x1 - head * Math.cos(ang - 0.5)).toFixed(2)} ${(y1 - head * Math.sin(ang - 0.5)).toFixed(2)} L ${x1.toFixed(2)} ${y1.toFixed(2)} L ${(x1 - head * Math.cos(ang + 0.5)).toFixed(2)} ${(y1 - head * Math.sin(ang + 0.5)).toFixed(2)}`;
  }

  return (
    <svg viewBox={`0 0 ${viewW} ${viewH}`} className="w-full h-full block overflow-visible">
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={strokeW}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={item.drawKind === 'highlighter' ? 0.35 : 1}
      />
      {arrowHead && (
        <path
          d={arrowHead}
          fill="none"
          stroke={color}
          strokeWidth={strokeW}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
};

/**
 * Exact 1:1 physical-mm multi-page DOM layer rendered ONLY during window.print() / PrintAsync.
 * Used-area blockers, safe margins, rulers, and grid lines are intentionally excluded.
 */
export const PrintSheet: React.FC<PrintSheetProps> = ({ sheet, pages, guides, settings }) => {
  const inkMult = settings.inkSaver ? 0.65 : 1;

  return (
    <div className="print-only-root">
      {pages.map((page, pIdx) => (
        <div
          key={page.id}
          className="print-page"
          style={{
            width: `${sheet.widthMm}mm`,
            height: `${sheet.heightMm}mm`,
            position: 'relative',
            background: '#ffffff',
            overflow: 'hidden',
          }}
        >
          {/* Optional subtle sheet watermark */}
          {settings.watermarkText.trim() && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
                transform: 'rotate(-45deg)',
                fontSize: '44pt',
                fontWeight: 700,
                color: 'rgba(0, 0, 0, 0.08)',
                letterSpacing: '0.12em',
              }}
            >
              {settings.watermarkText.trim()}
            </div>
          )}

          {page.items.map((item) => {
            const clipPath = getCropClipPath(item);
            const effOpacity = (item.opacity ?? 1) * (item.kind === 'rect' ? 1 : inkMult);

            return (
              <div
                key={item.id}
                style={{
                  position: 'absolute',
                  left: `${item.xMm + settings.printerOffsetXMm}mm`,
                  top: `${item.yMm + settings.printerOffsetYMm}mm`,
                  width: `${item.widthMm}mm`,
                  height: `${item.heightMm}mm`,
                  transform: `rotate(${item.rotation}deg)`,
                  transformOrigin: 'center center',
                  opacity: effOpacity,
                  boxSizing: 'border-box',
                }}
              >
                {guides.showCutLines &&
                  (item.kind === 'image' || item.kind === 'pdf' || item.kind === 'qr' || item.kind === 'barcode') && (
                    <div
                      style={{
                        position: 'absolute',
                        inset: '-0.5mm',
                        border: '0.2mm dashed #525252',
                        pointerEvents: 'none',
                      }}
                    />
                  )}

                {guides.showCropMarks &&
                  (item.kind === 'image' || item.kind === 'pdf' || item.kind === 'qr' || item.kind === 'barcode') && (
                    <>
                      <span style={{ position: 'absolute', top: 0, left: '-4.4mm', width: '3.2mm', borderTop: '0.2mm solid #111' }} />
                      <span style={{ position: 'absolute', left: 0, top: '-4.4mm', height: '3.2mm', borderLeft: '0.2mm solid #111' }} />
                      <span style={{ position: 'absolute', top: 0, right: '-4.4mm', width: '3.2mm', borderTop: '0.2mm solid #111' }} />
                      <span style={{ position: 'absolute', right: 0, top: '-4.4mm', height: '3.2mm', borderRight: '0.2mm solid #111' }} />
                      <span style={{ position: 'absolute', bottom: 0, left: '-4.4mm', width: '3.2mm', borderBottom: '0.2mm solid #111' }} />
                      <span style={{ position: 'absolute', left: 0, bottom: '-4.4mm', height: '3.2mm', borderLeft: '0.2mm solid #111' }} />
                      <span style={{ position: 'absolute', bottom: 0, right: '-4.4mm', width: '3.2mm', borderBottom: '0.2mm solid #111' }} />
                      <span style={{ position: 'absolute', right: 0, bottom: '-4.4mm', height: '3.2mm', borderRight: '0.2mm solid #111' }} />
                    </>
                  )}

                {(item.kind === 'image' || item.kind === 'pdf' || item.kind === 'qr' || item.kind === 'barcode') && (
                  <img
                    src={getActiveDataUrl(item)}
                    alt=""
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'block',
                      objectFit: 'fill',
                      clipPath,
                    }}
                  />
                )}

                {item.kind === 'rect' && (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      background:
                        item.fillColor && item.fillColor !== 'transparent'
                          ? item.fillColor
                          : 'transparent',
                      border:
                        (item.strokeWidthMm ?? 0) > 0
                          ? `${item.strokeWidthMm}mm solid ${item.strokeColor ?? '#111111'}`
                          : 'none',
                      borderRadius: item.borderRadiusMm ? `${item.borderRadiusMm}mm` : undefined,
                      boxSizing: 'border-box',
                    }}
                  />
                )}

                {item.kind === 'stamp' && (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: `0.85mm solid ${item.color ?? '#111111'}`,
                      color: item.color ?? '#111111',
                      fontFamily: 'Helvetica, Arial, sans-serif',
                      fontWeight: 700,
                      fontSize: `${Math.max(8, Math.min(item.heightMm * 1.6, 22))}pt`,
                      letterSpacing: '0.08em',
                      boxSizing: 'border-box',
                    }}
                  >
                    {item.text ?? item.stampKind ?? 'STAMP'}
                  </div>
                )}

                {item.kind === 'draw' && <DrawItemSvg item={item} />}

                {item.kind === 'text' && (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      fontFamily: getCssFontFamily(item.fontFamily),
                      fontSize: `${item.fontSizePt ?? 12}pt`,
                      fontWeight: item.fontWeight === 'bold' ? 700 : 400,
                      fontStyle: item.fontStyle === 'italic' ? 'italic' : 'normal',
                      textDecoration: item.textDecoration === 'underline' ? 'underline' : 'none',
                      color: item.color ?? '#111111',
                      textAlign: item.textAlign ?? 'left',
                      lineHeight: item.lineHeight ?? 1.25,
                      letterSpacing: item.letterSpacingPt ? `${item.letterSpacingPt}pt` : undefined,
                      padding: `${item.paddingMm ?? 0}mm`,
                      backgroundColor: item.fillColor && item.fillColor !== 'transparent' ? item.fillColor : 'transparent',
                      border:
                        (item.strokeWidthMm ?? 0) > 0
                          ? `${item.strokeWidthMm}mm solid ${item.strokeColor ?? '#111111'}`
                          : 'none',
                      borderRadius: item.borderRadiusMm ? `${item.borderRadiusMm}mm` : undefined,
                      boxSizing: 'border-box',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      overflow: 'hidden',
                    }}
                  >
                    {item.text}
                  </div>
                )}
              </div>
            );
          })}

          {settings.footerEnabled && (
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: '2.4mm',
                textAlign: 'center',
                fontFamily: 'Helvetica, Arial, sans-serif',
                fontSize: '7.5pt',
                color: '#525252',
              }}
            >
              {settings.footerPrefix ? `${settings.footerPrefix} · ` : ''}Sheet {pIdx + 1} of {pages.length} · {new Date().toLocaleDateString()}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
