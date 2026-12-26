import { FontFamily, SheetConfig, SheetItem, SheetPage } from '../types';
import { round1, uid } from './units';

/**
 * Parses CSV or TSV (Excel copy-paste) text into rows of cells.
 * Handles quoted fields with embedded commas and newlines.
 */
export function parseCsvRows(raw: string): string[][] {
  const input = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!input) return [];

  // Auto-detect tab delimiter when user pastes directly from Excel/Google Sheets
  const firstLine = input.split('\n')[0] ?? '';
  const delimiter = firstLine.includes('\t') ? '\t' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

export function renderTemplateRow(template: string, headers: string[], row: string[]): string {
  return template.replace(/\{([^}]+)\}/g, (_, key: string) => {
    const target = key.trim().toLowerCase();
    const idx = headers.findIndex((h) => h.trim().toLowerCase() === target);
    return idx >= 0 ? row[idx] ?? '' : `{${key}}`;
  });
}

export interface MailMergeOptions {
  headers: string[];
  rows: string[][];
  template: string;
  sheet: SheetConfig;
  gridCount: 2 | 4 | 6;
  fontSizePt?: number;
  fontFamily?: FontFamily;
  borderWidthMm?: number;
  paddingMm?: number;
  startSheetNumber?: number;
}

/**
 * Generates multi-sheet label pages from CSV/Excel rows placed neatly in 2/4/6-Up grids.
 */
export function buildMailMergePages(opts: MailMergeOptions): SheetPage[] {
  const {
    headers,
    rows,
    template,
    sheet,
    gridCount,
    fontSizePt = 11,
    fontFamily = 'sans',
    borderWidthMm = 0.3,
    paddingMm = 4,
    startSheetNumber = 1,
  } = opts;

  if (rows.length === 0) return [];

  const isLandscape = sheet.widthMm > sheet.heightMm;
  let cols = 1;
  let rCount = 2;
  if (gridCount === 2) {
    cols = isLandscape ? 2 : 1;
    rCount = isLandscape ? 1 : 2;
  } else if (gridCount === 4) {
    cols = 2;
    rCount = 2;
  } else {
    cols = isLandscape ? 3 : 2;
    rCount = isLandscape ? 2 : 3;
  }

  const usableW = Math.max(20, sheet.widthMm - sheet.marginMm * 2);
  const usableH = Math.max(20, sheet.heightMm - sheet.marginMm * 2);
  const gap = Math.max(0, sheet.gapMm);
  const cellW = round1((usableW - gap * (cols - 1)) / cols);
  const cellH = round1((usableH - gap * (rCount - 1)) / rCount);

  const pages: SheetPage[] = [];
  for (let i = 0; i < rows.length; i += gridCount) {
    const chunk = rows.slice(i, i + gridCount);
    const items: SheetItem[] = chunk.map((row, idx) => {
      const col = idx % cols;
      const r = Math.floor(idx / cols);
      const text = renderTemplateRow(template, headers, row);
      const firstVal = row[0] || `Row ${i + idx + 1}`;
      return {
        id: uid('merge'),
        kind: 'text',
        name: firstVal.slice(0, 24),
        xMm: round1(sheet.marginMm + col * (cellW + gap)),
        yMm: round1(sheet.marginMm + r * (cellH + gap)),
        widthMm: cellW,
        heightMm: cellH,
        rotation: 0,
        lockAspect: false,
        opacity: 1,
        text,
        fontFamily,
        fontSizePt,
        fontWeight: 'normal',
        lineHeight: 1.35,
        paddingMm,
        fillColor: '#ffffff',
        strokeColor: '#111111',
        strokeWidthMm: borderWidthMm,
        color: '#111111',
        textAlign: 'left',
      };
    });
    pages.push({
      id: uid('page'),
      name: `Sheet ${startSheetNumber + pages.length}`,
      items,
      usedZones: [],
    });
  }
  return pages;
}
