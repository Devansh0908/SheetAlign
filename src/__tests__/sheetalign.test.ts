import { describe, expect, it } from 'vitest';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import {
  applyThresholdToRgba,
  formatLength,
  getCropClipPath,
  getPresetDimensions,
  getRotatedAABB,
  getSelectedItemIds,
  hasCrop,
  MM_TO_PT,
  mmToUnit,
  rectsOverlap,
  unitToMm,
} from '../lib/units';
import {
  alignItemsGroup,
  applyGridPreset,
  autoPackItems,
  createUsedZonePreset,
  distributeItemsGroup,
  fillItemWidth,
  findBestInitialPlacement,
  fitItemToSheet,
  packItemsAcrossSheets,
  snapItemToTarget,
} from '../lib/layout';
import { BUILT_IN_PRESETS } from '../lib/presets';
import { exportSheetsToPdf } from '../lib/exportPdf';
import {
  estimateTextBoxSizeMm,
  isTextOverflowing,
  isWinAnsiSafe,
  parseHtmlToPlainText,
  sanitizeWinAnsi,
  toggleListPrefix,
  wrapTextLines,
} from '../lib/text';
import { createCalibrationSheetItems } from '../lib/calibration';
import { buildMailMergePages, parseCsvRows } from '../lib/mailMerge';
import { exportPdfSourcesBase64, getPdfSourceBytes, importPdfSourcesBase64, registerPdfSourceBytes } from '../lib/pdfCache';
import { GuideSettings, SheetConfig, SheetItem } from '../types';

const A4: SheetConfig = {
  preset: 'a4',
  orientation: 'portrait',
  widthMm: 210,
  heightMm: 297,
  marginMm: 5,
  gapMm: 4,
  gridStepMm: 10,
};

const GUIDES: GuideSettings = {
  showGrid: true,
  showRulers: true,
  showMargin: true,
  showCutLines: true,
  showCropMarks: true,
  snapEnabled: true,
  autoTrimOnUpload: true,
};

function makeItem(overrides: Partial<SheetItem>): SheetItem {
  return {
    id: 'item_1',
    kind: 'text',
    name: 'Label',
    xMm: 10,
    yMm: 10,
    widthMm: 60,
    heightMm: 40,
    rotation: 0,
    lockAspect: true,
    opacity: 1,
    text: 'Test',
    fontSizePt: 12,
    ...overrides,
  };
}

describe('Units & Geometry', () => {
  it('supports all paper presets and orientations', () => {
    expect(getPresetDimensions('a4', 'portrait', 0, 0)).toEqual({ widthMm: 210, heightMm: 297 });
    expect(getPresetDimensions('a4', 'landscape', 0, 0)).toEqual({ widthMm: 297, heightMm: 210 });
    expect(getPresetDimensions('a5', 'portrait', 0, 0)).toEqual({ widthMm: 148, heightMm: 210 });
    expect(getPresetDimensions('letter', 'portrait', 0, 0)).toEqual({ widthMm: 215.9, heightMm: 279.4 });
    expect(getPresetDimensions('legal', 'portrait', 0, 0)).toEqual({ widthMm: 215.9, heightMm: 355.6 });
    expect(getPresetDimensions('label4x6', 'portrait', 0, 0)).toEqual({ widthMm: 101.6, heightMm: 152.4 });
  });

  it('computes 90-degree rotated bounding boxes accurately', () => {
    const r = getRotatedAABB({ xMm: 10, yMm: 20, widthMm: 100, heightMm: 50 }, 90);
    expect(Math.round(r.widthMm)).toBe(50);
    expect(Math.round(r.heightMm)).toBe(100);
    expect(Math.round(r.xMm)).toBe(35);
    expect(Math.round(r.yMm)).toBe(-5);
  });

  it('computes manual crop clip-path percentages', () => {
    const clean = makeItem({ widthMm: 100, heightMm: 80 });
    expect(hasCrop(clean.crop)).toBe(false);
    expect(getCropClipPath(clean)).toBeUndefined();

    const cropped = makeItem({
      widthMm: 100,
      heightMm: 80,
      crop: { topMm: 8, rightMm: 10, bottomMm: 8, leftMm: 10 },
    });
    expect(hasCrop(cropped.crop)).toBe(true);
    expect(getCropClipPath(cropped)).toBe('inset(10% 10% 10% 10%)');
  });

  it('converts gray anti-aliased pixels to pure B&W with threshold (#3)', () => {
    const rgba = new Uint8ClampedArray([
      40, 40, 40, 255,   // dark -> 0
      160, 160, 160, 255, // mid-gray (<185) -> 0
      210, 210, 210, 255, // light (>185) -> 255
      0, 0, 0, 0,        // transparent -> white opaque
    ]);
    applyThresholdToRgba(rgba, 185);
    expect(Array.from(rgba)).toEqual([
      0, 0, 0, 255,
      0, 0, 0, 255,
      255, 255, 255, 255,
      255, 255, 255, 255,
    ]);
  });

  it('extracts multi-select IDs cleanly (#2)', () => {
    expect(getSelectedItemIds(null)).toEqual([]);
    expect(getSelectedItemIds({ type: 'item', id: 'a' })).toEqual(['a']);
    expect(getSelectedItemIds({ type: 'item', id: 'b', ids: ['a', 'b', 'c'] })).toEqual(['a', 'b', 'c']);
    expect(getSelectedItemIds({ type: 'zone', id: 'z1' })).toEqual([]);
  });
});

describe('Layout Engine', () => {
  it('snaps corners, fits sheet, and fills width', () => {
    const item = makeItem({ widthMm: 100, heightMm: 80 });
    expect(snapItemToTarget(item, 'tl', A4)).toMatchObject({ xMm: 5, yMm: 5 });
    expect(snapItemToTarget(item, 'br', A4)).toMatchObject({ xMm: 105, yMm: 212 });
    expect(fitItemToSheet(item, A4).widthMm).toBe(200);
    expect(fillItemWidth(item, A4)).toMatchObject({ xMm: 5, yMm: 5, widthMm: 200 });
  });

  it('builds 2-up, 4-up, and 6-up grids', () => {
    const item = makeItem({});
    expect(applyGridPreset(2, [item], item.id, A4).items).toHaveLength(2);
    expect(applyGridPreset(4, [item], item.id, A4).items).toHaveLength(4);
    expect(applyGridPreset(6, [item], item.id, A4).items).toHaveLength(6);
  });

  it('auto-packs avoiding used zone with exact 4mm gap', () => {
    const topHalf = createUsedZonePreset('top-half', A4);
    const items = [
      makeItem({ id: 'a', widthMm: 90, heightMm: 110 }),
      makeItem({ id: 'b', widthMm: 90, heightMm: 110 }),
    ];
    const placed = findBestInitialPlacement(80, 100, [], [topHalf], A4);
    expect(placed.yMm).toBeGreaterThanOrEqual(148.5);

    const packed = autoPackItems(items, [topHalf], A4);
    expect(packed.packedCount).toBe(2);
    expect(packed.unplacedCount).toBe(0);
    expect(packed.items[1].xMm - (packed.items[0].xMm + packed.items[0].widthMm)).toBe(4);
    expect(rectsOverlap(packed.items[0], topHalf)).toBe(false);
    expect(rectsOverlap(packed.items[1], topHalf)).toBe(false);
  });

  it('packs scrambled multi-page PDF items in page order across overflow sheets', () => {
    const topHalf = createUsedZonePreset('top-half', A4);
    const items = [5, 2, 1, 4, 3].map((p) =>
      makeItem({ id: `p${p}`, pageNumber: p, widthMm: 90, heightMm: 120 })
    );
    const packed = packItemsAcrossSheets(items, [topHalf], A4);
    expect(packed).toHaveLength(2);
    expect(packed[0].items.map((i) => i.pageNumber)).toEqual([1, 2]);
    expect(packed[1].items.map((i) => i.pageNumber)).toEqual([3, 4, 5]);
  });

  it('aligns and distributes multi-selected items accurately (#2)', () => {
    const items = [
      makeItem({ id: 'a', xMm: 10, yMm: 20, widthMm: 40, heightMm: 30 }),
      makeItem({ id: 'b', xMm: 30, yMm: 60, widthMm: 40, heightMm: 30 }),
      makeItem({ id: 'c', xMm: 130, yMm: 40, widthMm: 40, heightMm: 30 }),
    ];

    const leftAligned = alignItemsGroup(items, ['a', 'b', 'c'], 'left');
    expect(leftAligned.map((i) => i.xMm)).toEqual([10, 10, 10]);

    const rightAligned = alignItemsGroup(items, ['a', 'b', 'c'], 'right');
    expect(rightAligned.map((i) => i.xMm + i.widthMm)).toEqual([170, 170, 170]);

    const distributedH = distributeItemsGroup(items, ['a', 'b', 'c'], 'horizontal');
    // Total span: 10..170 (160mm), 3 items * 40mm = 120mm, free = 40mm -> gap = 20mm
    expect(distributedH.map((i) => i.xMm)).toEqual([10, 70, 130]);
  });

  it('ships valid built-in sheet presets and courier profiles (#5)', () => {
    expect(BUILT_IN_PRESETS.length).toBeGreaterThanOrEqual(6);
    expect(BUILT_IN_PRESETS.some((p) => p.usedZones.length > 0)).toBe(true);
    expect(BUILT_IN_PRESETS.some((p) => p.category === 'courier' && p.gridCount === 4)).toBe(true);
    expect(BUILT_IN_PRESETS.some((p) => p.category === 'courier' && p.gridCount === 6)).toBe(true);
  });

  it('preserves orientation & picks optimal 6-Up grid (3x2 portrait vs 2x3 landscape)', () => {
    const portraitLabel = makeItem({ widthMm: 100, heightMm: 150, rotation: 0 });
    const p6 = applyGridPreset(6, [portraitLabel], portraitLabel.id, A4);
    expect(p6.items).toHaveLength(6);
    // All 6 items keep original portrait orientation (rotation === 0, height > width)
    for (const it of p6.items) {
      expect(it.rotation).toBe(0);
      expect(it.heightMm).toBeGreaterThan(it.widthMm);
    }
    // Optimal 3x2 grid on A4 Portrait has 3 distinct X columns and 2 distinct Y rows
    expect(new Set(p6.items.map((i) => Math.round(i.xMm))).size).toBe(3);
    expect(new Set(p6.items.map((i) => Math.round(i.yMm))).size).toBe(2);

    // Landscape labels pick 2x3 wide grid while keeping landscape orientation (width > height)
    const landscapeLabel = makeItem({ widthMm: 150, heightMm: 100, rotation: 0 });
    const l6 = applyGridPreset(6, [landscapeLabel], landscapeLabel.id, A4);
    expect(new Set(l6.items.map((i) => Math.round(i.xMm))).size).toBe(2);
    expect(new Set(l6.items.map((i) => Math.round(i.yMm))).size).toBe(3);
    for (const it of l6.items) {
      expect(it.rotation).toBe(0);
      expect(it.widthMm).toBeGreaterThan(it.heightMm);
    }
  });

  it('converts and formats units cleanly (mm / cm / in)', () => {
    expect(mmToUnit(100, 'mm')).toBe(100);
    expect(mmToUnit(100, 'cm')).toBe(10);
    expect(mmToUnit(25.4, 'in')).toBe(1);
    expect(unitToMm(1, 'in')).toBe(25.4);
    expect(formatLength(50, 'cm')).toBe('5.0 cm');
  });
});

describe('v4 PDF Editor Vector Export', () => {
  it('exports whiteout rects, stamps, drawings, watermark, footer & calibration offset cleanly', async () => {
    const items: SheetItem[] = [
      { id: 'r1', kind: 'rect', name: 'Whiteout', xMm: 10, yMm: 10, widthMm: 40, heightMm: 15, rotation: 0, lockAspect: false, fillColor: '#ffffff', strokeWidthMm: 0.4, strokeColor: '#111111' },
      { id: 's1', kind: 'stamp', name: 'PAID', stampKind: 'PAID', text: 'PAID', xMm: 60, yMm: 10, widthMm: 34, heightMm: 13, rotation: -8, lockAspect: true, color: '#111111' },
      { id: 'd1', kind: 'draw', name: 'Arrow', drawKind: 'arrow', xMm: 10, yMm: 40, widthMm: 50, heightMm: 20, rotation: 0, lockAspect: false, color: '#991b1b', strokeWidthMm: 0.8, points: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }] },
      { id: 'd2', kind: 'draw', name: 'Ellipse', drawKind: 'ellipse', xMm: 70, yMm: 40, widthMm: 30, heightMm: 20, rotation: 0, lockAspect: false, color: '#111111', strokeWidthMm: 0.7, points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
    ];
    const bytes = await exportSheetsToPdf(
      A4,
      [{ id: 'p1', name: 'Sheet 1', items, usedZones: [] }],
      GUIDES,
      {
        settings: {
          printerOffsetXMm: 1.5,
          printerOffsetYMm: -1,
          inkSaver: true,
          watermarkText: 'COPY',
          footerEnabled: true,
          footerPrefix: 'Batch #42',
        },
      }
    );
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(1);
    expect(bytes.length).toBeGreaterThan(800);
  });

  it('wraps text lines accurately and exports Word-like styled text boxes to vector PDF', async () => {
    const wrapped = wrapTextLines(
      'Line one wraps nicely here\nSecond\nSupercalifragilistic',
      12,
      (s) => s.length
    );
    expect(wrapped).toEqual(['Line one', 'wraps nicely', 'here', 'Second', 'Supercalifra', 'gilistic']);

    const shortBox = estimateTextBoxSizeMm('Hello', 11, 1.35, 1.5, 140);
    const longBox = estimateTextBoxSizeMm(
      'This is a long copied paragraph from Word that should wrap cleanly onto multiple lines.\n\nSecond paragraph here.',
      11,
      1.35,
      1.5,
      120
    );
    expect(longBox.heightMm).toBeGreaterThan(shortBox.heightMm);
    const fixed = estimateTextBoxSizeMm('Word one two three four five six seven eight', 12, 1.4, 2, 100, {
      fixedWidthMm: 42,
    });
    expect(fixed.widthMm).toBe(42);
    expect(fixed.heightMm).toBeGreaterThan(18);

    const textItems: SheetItem[] = [
      makeItem({
        id: 'tx_serif',
        text: 'Invoice Note: Handle with extreme care and keep upright during transit.',
        fontFamily: 'serif',
        fontSizePt: 11,
        fontWeight: 'bold',
        fontStyle: 'italic',
        textDecoration: 'underline',
        lineHeight: 1.4,
        paddingMm: 2,
        fillColor: '#ffffff',
        strokeColor: '#111111',
        strokeWidthMm: 0.4,
        widthMm: 80,
        heightMm: 35,
      }),
      makeItem({
        id: 'tx_mono',
        text: 'AWB: 19041997753270\nORDER: 402-8810859',
        fontFamily: 'mono',
        fontSizePt: 10,
        textAlign: 'right',
        xMm: 100,
        widthMm: 75,
        heightMm: 20,
      }),
    ];

    const bytes = await exportSheetsToPdf(
      A4,
      [{ id: 'p1', name: 'Sheet 1', items: textItems, usedZones: [] }],
      GUIDES
    );
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(1);
    expect(bytes.length).toBeGreaterThan(900);
  });

  it('guards non-WinAnsi Unicode text (₹ / symbols) so PDF export never throws', async () => {
    expect(isWinAnsiSafe('Invoice Total: $120 — Paid')).toBe(true);
    expect(isWinAnsiSafe('Total: ₹1,499 ✓')).toBe(false);
    expect(sanitizeWinAnsi('Total: ₹1,499 ✓ → Done')).toBe('Total: Rs.1,499 v -> Done');

    const bytes = await exportSheetsToPdf(
      A4,
      [
        {
          id: 'p1',
          name: 'Sheet 1',
          usedZones: [],
          items: [
            makeItem({
              id: 'uni',
              text: 'Order Total: ₹1,499.00 ✓\nJustified line wraps cleanly across the entire box width here.',
              textAlign: 'justify',
              borderRadiusMm: 2,
              strokeWidthMm: 0.3,
              fillColor: '#ffffff',
              widthMm: 90,
              heightMm: 30,
            }),
          ],
        },
      ],
      GUIDES
    );
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(1);
  });

  it('detects text overflow, toggles lists, parses Word/Excel HTML paste, calibration & mail merge', async () => {
    expect(isTextOverflowing(makeItem({ text: 'Short', widthMm: 60, heightMm: 20 }))).toBe(false);
    expect(
      isTextOverflowing(
        makeItem({
          text: 'Line 1\nLine 2\nLine 3\nLine 4\nLine 5\nLine 6\nLine 7\nLine 8',
          fontSizePt: 12,
          widthMm: 60,
          heightMm: 10,
        })
      )
    ).toBe(true);

    expect(toggleListPrefix('Alpha\nBeta', 'bullet')).toBe('• Alpha\n• Beta');
    expect(toggleListPrefix('• Alpha\n• Beta', 'bullet')).toBe('Alpha\nBeta');
    expect(toggleListPrefix('Alpha\nBeta', 'number')).toBe('1. Alpha\n2. Beta');

    const html = '<ul><li>Item A</li><li>Item B</li></ul><table><tr><td>Qty</td><td>Price</td></tr></table>';
    const parsedHtml = parseHtmlToPlainText(html);
    expect(parsedHtml.text).toContain('• Item A');
    expect(parsedHtml.text).toContain('• Item B');
    expect(parsedHtml.text).toContain('Qty\tPrice');

    const cal = createCalibrationSheetItems(A4);
    expect(cal.length).toBeGreaterThan(8);
    const calBytes = await exportSheetsToPdf(A4, [{ id: 'c1', name: 'Calibration', items: cal, usedZones: [] }], GUIDES);
    expect((await PDFDocument.load(calBytes)).getPageCount()).toBe(1);

    const rows = parseCsvRows('Name\tCity\nAarav\tBengaluru\nMeera\tKolkata\nRohan\tJaipur');
    expect(rows).toHaveLength(4);
    const mergePages = buildMailMergePages({
      headers: rows[0],
      rows: rows.slice(1),
      template: '{Name} - {City}',
      sheet: A4,
      gridCount: 2,
    });
    expect(mergePages).toHaveLength(2);
    expect(mergePages[0].items[0].text).toBe('Aarav - Bengaluru');

    // PDF source base64 round-trip for .json vector persistence
    registerPdfSourceBytes('rt_key', new Uint8Array([37, 80, 68, 70]));
    const exported = exportPdfSourcesBase64(['rt_key']);
    expect(exported?.rt_key).toBeTruthy();
    importPdfSourcesBase64({ rt_key2: exported!.rt_key });
    expect(Array.from(getPdfSourceBytes('rt_key2') ?? [])).toEqual([37, 80, 68, 70]);
  });
});

describe('Vector-Native PDF Export (#1)', () => {
  it('embeds original PDF pages directly as vectors with exact crop box and multi-page output', async () => {
    // Create a synthetic 2-page source vector PDF
    const src = await PDFDocument.create();
    const font = await src.embedFont(StandardFonts.HelveticaBold);
    const p1 = src.addPage([288, 432]); // 4x6 in
    p1.drawText('VECTOR BARCODE LABEL p1', { x: 24, y: 220, size: 14, font, color: rgb(0, 0, 0) });
    const p2 = src.addPage([288, 432]);
    p2.drawText('VECTOR BARCODE LABEL p2', { x: 24, y: 220, size: 14, font, color: rgb(0, 0, 0) });
    const srcBytes = await src.save();

    const pdfKey = 'test_src_pdf';
    const pdfBytesMap = new Map<string, Uint8Array>([[pdfKey, srcBytes]]);

    const item1: SheetItem = {
      id: 'v1',
      kind: 'pdf',
      name: 'Label p1',
      xMm: 5,
      yMm: 5,
      widthMm: 95,
      heightMm: 140,
      rotation: 0,
      lockAspect: true,
      autoTrim: true,
      bwMode: false,
      media: {
        rawDataUrl: '',
        rawWidthPx: 100,
        rawHeightPx: 150,
        naturalWidthMm: 101.6,
        naturalHeightMm: 152.4,
        trimmedDataUrl: '',
        trimmedWidthPx: 90,
        trimmedHeightPx: 135,
        trimmedWidthMm: 91.4,
        trimmedHeightMm: 137.2,
        trimBoxNorm: { x: 0.05, y: 0.05, w: 0.9, h: 0.9 },
        hasTrimmedDiff: true,
        trimThreshold: 246,
        trimPaddingMm: 1.5,
        pdfKey,
        pdfPageIndex: 0,
      },
    };

    const item2: SheetItem = {
      ...item1,
      id: 'v2',
      name: 'Label p2',
      xMm: 106,
      media: { ...item1.media!, pdfPageIndex: 1 },
    };

    const outBytes = await exportSheetsToPdf(
      A4,
      [
        { id: 's1', name: 'Sheet 1', items: [item1, item2], usedZones: [] },
        { id: 's2', name: 'Sheet 2', items: [makeItem({ text: 'Vector note' })], usedZones: [] },
      ],
      GUIDES,
      { pdfBytesMap }
    );

    const parsed = await PDFDocument.load(outBytes);
    expect(parsed.getPageCount()).toBe(2);
    expect(Math.abs(parsed.getPage(0).getSize().width - 210 * MM_TO_PT)).toBeLessThan(0.1);
    expect(Math.abs(parsed.getPage(0).getSize().height - 297 * MM_TO_PT)).toBeLessThan(0.1);
    // Vector embed should keep PDF tiny (under 15 KB)
    expect(outBytes.length).toBeLessThan(15000);
  });
});
