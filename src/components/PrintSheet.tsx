import React from 'react';
import { GuideSettings, SheetConfig, SheetPage } from '../types';
import { getActiveDataUrl, getCropClipPath } from '../lib/units';

interface PrintSheetProps {
  sheet: SheetConfig;
  pages: SheetPage[];
  guides: GuideSettings;
}

/**
 * Exact 1:1 physical-mm multi-page DOM layer rendered ONLY during window.print().
 * Used-area blockers, safe margins, rulers, and grid lines are intentionally excluded.
 */
export const PrintSheet: React.FC<PrintSheetProps> = ({ sheet, pages, guides }) => {
  return (
    <div className="print-only-root">
      {pages.map((page) => (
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
          {page.items.map((item) => {
            const clipPath = getCropClipPath(item);
            return (
              <div
                key={item.id}
                style={{
                  position: 'absolute',
                  left: `${item.xMm}mm`,
                  top: `${item.yMm}mm`,
                  width: `${item.widthMm}mm`,
                  height: `${item.heightMm}mm`,
                  transform: `rotate(${item.rotation}deg)`,
                  transformOrigin: 'center center',
                  opacity: item.opacity ?? 1,
                  boxSizing: 'border-box',
                }}
              >
                {guides.showCutLines && (item.kind === 'image' || item.kind === 'pdf') && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: '-0.5mm',
                      border: '0.2mm dashed #525252',
                      pointerEvents: 'none',
                    }}
                  />
                )}

                {guides.showCropMarks && (item.kind === 'image' || item.kind === 'pdf') && (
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

                {(item.kind === 'image' || item.kind === 'pdf') && (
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
                {item.kind === 'text' && (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      fontFamily: 'Helvetica, Arial, sans-serif',
                      fontSize: `${item.fontSizePt ?? 12}pt`,
                      fontWeight: item.fontWeight === 'bold' ? 700 : 400,
                      color: item.color ?? '#111111',
                      textAlign: item.textAlign ?? 'left',
                      lineHeight: 1.25,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {item.text}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};
