import { SheetConfig, SheetItem } from '../types';
import { round1, uid } from './units';

/**
 * Generates an exact-100mm printer calibration test sheet with horizontal & vertical
 * ruler bars, corner registration crosshairs, and measurement instructions.
 */
export function createCalibrationSheetItems(sheet: SheetConfig): SheetItem[] {
  const items: SheetItem[] = [];
  const cx = round1(sheet.widthMm / 2);
  const cy = round1(sheet.heightMm / 2);
  const hLen = Math.min(100, Math.max(40, sheet.widthMm - 30));
  const vLen = Math.min(100, Math.max(40, sheet.heightMm - 40));

  // Center horizontal calibration line
  items.push({
    id: uid('cal'),
    kind: 'draw',
    name: 'Calibration Bar X',
    drawKind: 'line',
    xMm: round1(cx - hLen / 2),
    yMm: round1(cy - 1),
    widthMm: hLen,
    heightMm: 2,
    rotation: 0,
    lockAspect: false,
    color: '#111111',
    strokeWidthMm: 0.45,
    points: [
      { x: 0, y: 0.5 },
      { x: 1, y: 0.5 },
    ],
  });

  // End ticks for horizontal bar
  for (const tx of [cx - hLen / 2, cx - hLen / 4, cx, cx + hLen / 4, cx + hLen / 2]) {
    items.push({
      id: uid('cal'),
      kind: 'draw',
      name: 'Tick X',
      drawKind: 'line',
      xMm: round1(tx - 0.5),
      yMm: round1(cy - 5),
      widthMm: 1,
      heightMm: 10,
      rotation: 0,
      lockAspect: false,
      color: '#111111',
      strokeWidthMm: tx === cx ? 0.5 : 0.35,
      points: [
        { x: 0.5, y: 0 },
        { x: 0.5, y: 1 },
      ],
    });
  }

  // Center vertical calibration line
  items.push({
    id: uid('cal'),
    kind: 'draw',
    name: 'Calibration Bar Y',
    drawKind: 'line',
    xMm: round1(cx - 1),
    yMm: round1(cy - vLen / 2),
    widthMm: 2,
    heightMm: vLen,
    rotation: 0,
    lockAspect: false,
    color: '#111111',
    strokeWidthMm: 0.45,
    points: [
      { x: 0.5, y: 0 },
      { x: 0.5, y: 1 },
    ],
  });

  // End ticks for vertical bar
  for (const ty of [cy - vLen / 2, cy - vLen / 4, cy + vLen / 4, cy + vLen / 2]) {
    items.push({
      id: uid('cal'),
      kind: 'draw',
      name: 'Tick Y',
      drawKind: 'line',
      xMm: round1(cx - 5),
      yMm: round1(ty - 0.5),
      widthMm: 10,
      heightMm: 1,
      rotation: 0,
      lockAspect: false,
      color: '#111111',
      strokeWidthMm: 0.35,
      points: [
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ],
    });
  }

  // 100 x 100 mm reference square outline (or smaller on tiny paper)
  const sq = Math.min(100, sheet.widthMm - 24, sheet.heightMm - 44);
  if (sq >= 30) {
    items.push({
      id: uid('cal'),
      kind: 'rect',
      name: `${Math.round(sq)} mm Reference Box`,
      xMm: round1(cx - sq / 2),
      yMm: round1(cy - sq / 2),
      widthMm: sq,
      heightMm: sq,
      rotation: 0,
      lockAspect: true,
      fillColor: 'transparent',
      strokeColor: '#737373',
      strokeWidthMm: 0.25,
    });
  }

  // Corner 10 mm reference marks
  const m = 10;
  const corners = [
    { x: m, y: m },
    { x: sheet.widthMm - m, y: m },
    { x: m, y: sheet.heightMm - m },
    { x: sheet.widthMm - m, y: sheet.heightMm - m },
  ];
  for (const c of corners) {
    items.push({
      id: uid('cal'),
      kind: 'draw',
      name: 'Corner Crosshair H',
      drawKind: 'line',
      xMm: round1(c.x - 4),
      yMm: round1(c.y - 0.5),
      widthMm: 8,
      heightMm: 1,
      rotation: 0,
      lockAspect: false,
      color: '#111111',
      strokeWidthMm: 0.3,
      points: [
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ],
    });
    items.push({
      id: uid('cal'),
      kind: 'draw',
      name: 'Corner Crosshair V',
      drawKind: 'line',
      xMm: round1(c.x - 0.5),
      yMm: round1(c.y - 4),
      widthMm: 1,
      heightMm: 8,
      rotation: 0,
      lockAspect: false,
      color: '#111111',
      strokeWidthMm: 0.3,
      points: [
        { x: 0.5, y: 0 },
        { x: 0.5, y: 1 },
      ],
    });
  }

  // Instructions block at top
  items.push({
    id: uid('cal'),
    kind: 'text',
    name: 'Calibration Header',
    xMm: 16,
    yMm: 16,
    widthMm: Math.max(60, sheet.widthMm - 32),
    heightMm: 30,
    rotation: 0,
    lockAspect: false,
    fontFamily: 'mono',
    fontSizePt: 9,
    fontWeight: 'bold',
    lineHeight: 1.4,
    paddingMm: 2,
    fillColor: '#ffffff',
    strokeColor: '#111111',
    strokeWidthMm: 0.25,
    color: '#111111',
    textAlign: 'center',
    text: `SHEETALIGN CALIBRATION SHEET (${sheet.widthMm} x ${sheet.heightMm} mm)\n1. Print at 100% / Actual size (zero margins).\n2. Measure horizontal bar = ${hLen} mm, vertical bar = ${vLen} mm.\n3. Corner crosshairs sit exactly 10.0 mm from every paper edge.\n4. Enter any feed difference as Offset X / Y in Settings.`,
  });

  // Label for horizontal bar
  items.push({
    id: uid('cal'),
    kind: 'text',
    name: 'Bar X Label',
    xMm: round1(cx - 28),
    yMm: round1(cy + 6),
    widthMm: 56,
    heightMm: 9,
    rotation: 0,
    lockAspect: false,
    fontFamily: 'mono',
    fontSizePt: 8,
    fontWeight: 'bold',
    color: '#111111',
    textAlign: 'center',
    text: `X = ${hLen}.0 mm  |  Y = ${vLen}.0 mm`,
  });

  return items;
}
