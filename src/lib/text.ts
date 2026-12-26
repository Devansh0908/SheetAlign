import { FontFamily, SheetItem } from '../types';
import { PT_TO_MM, round1 } from './units';

export function getCssFontFamily(family?: FontFamily): string {
  switch (family) {
    case 'serif':
      return 'Georgia, "Times New Roman", Times, serif';
    case 'mono':
      return '"Courier New", Courier, monospace';
    case 'sans':
    default:
      return 'Helvetica, Arial, sans-serif';
  }
}

/**
 * Word-wraps text into lines that fit within `maxWidth` using `measureWidth`.
 * Preserves explicit newlines and splits overlong tokens without spaces.
 */
export function wrapTextLines(
  text: string,
  maxWidth: number,
  measureWidth: (s: string) => number
): string[] {
  const safeMax = Math.max(1, maxWidth);
  const paragraphs = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const out: string[] = [];

  for (const para of paragraphs) {
    if (para.length === 0) {
      out.push('');
      continue;
    }

    const words = para.split(/(\s+)/);
    let current = '';

    for (const token of words) {
      if (!token) continue;
      const candidate = current + token;
      if (measureWidth(candidate) <= safeMax) {
        current = candidate;
        continue;
      }

      if (/^\s+$/.test(token)) {
        // Wrap at whitespace boundary without leaving trailing spaces
        if (current) {
          out.push(current.trimEnd());
          current = '';
        }
        continue;
      }

      if (current.trim().length > 0) {
        out.push(current.trimEnd());
        current = '';
      }

      if (measureWidth(token) <= safeMax) {
        current = token;
      } else {
        // Break unbreakable long word across lines
        let chunk = '';
        for (const ch of token) {
          if (chunk.length > 0 && measureWidth(chunk + ch) > safeMax) {
            out.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }

    out.push(current.trimEnd());
  }

  return out;
}

function getAvgCharWidthFactor(family?: FontFamily, bold?: boolean): number {
  const base = family === 'mono' ? 0.6 : family === 'serif' ? 0.5 : 0.52;
  return bold ? base * 1.07 : base;
}

export interface EstimateTextSizeOptions {
  family?: FontFamily;
  bold?: boolean;
  fixedWidthMm?: number;
  minWidthMm?: number;
  minHeightMm?: number;
}

/**
 * Estimates a comfortable text box size in mm for pasted text or Fit Height.
 */
export function estimateTextBoxSizeMm(
  text: string,
  fontSizePt = 11,
  lineHeight = 1.35,
  paddingMm = 1.5,
  maxWidthMm = 180,
  opts: EstimateTextSizeOptions = {}
): { widthMm: number; heightMm: number } {
  const sizeMm = Math.max(6, fontSizePt) * PT_TO_MM;
  const charW = Math.max(0.6, sizeMm * getAvgCharWidthFactor(opts.family, opts.bold));
  const safeMaxW = Math.max(20, maxWidthMm);
  const minW = opts.minWidthMm ?? 30;
  const minH = opts.minHeightMm ?? 10;

  const cleanText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = cleanText.split('\n');
  const longestRawMm = rawLines.reduce((m, l) => Math.max(m, l.length * charW), 0);

  const widthMm =
    opts.fixedWidthMm !== undefined
      ? Math.max(12, opts.fixedWidthMm)
      : round1(Math.max(minW, Math.min(safeMaxW, longestRawMm + paddingMm * 2 + 4)));

  const innerW = Math.max(8, widthMm - paddingMm * 2 - 1);
  const wrapped = wrapTextLines(cleanText, innerW, (s) => s.length * charW);
  const lineCount = Math.max(1, wrapped.length);
  const lineH = sizeMm * Math.max(0.9, lineHeight);
  const heightMm = round1(Math.max(minH, lineCount * lineH + paddingMm * 2 + 2));

  return { widthMm, heightMm };
}

// WinAnsi (cp1252) characters above U+00FF supported by pdf-lib StandardFonts
const WINANSI_EXTRA = new Set([
  0x0152, 0x0153, 0x0160, 0x0161, 0x0178, 0x017d, 0x017e, 0x0192,
  0x02c6, 0x02dc, 0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c,
  0x201d, 0x201e, 0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2039,
  0x203a, 0x20ac, 0x2122,
]);

/** Returns true if every non-newline character can be encoded by pdf-lib WinAnsi StandardFonts. */
export function isWinAnsiSafe(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x0a || code === 0x0d || code === 0x09) continue;
    if (code >= 0x20 && code <= 0x7e) continue;
    if (code >= 0xa0 && code <= 0xff) continue;
    if (WINANSI_EXTRA.has(code)) continue;
    return false;
  }
  return true;
}

/** Replaces unsupported non-WinAnsi characters for safe fallback PDF text export (e.g. Node/no-canvas). */
export function sanitizeWinAnsi(text: string): string {
  const map: Record<string, string> = {
    '₹': 'Rs.',
    '✓': 'v',
    '✔': 'v',
    '✗': 'x',
    '✘': 'x',
    '→': '->',
    '←': '<-',
    '×': 'x',
    '–': '-',
    '—': '--',
    '•': '-',
  };
  let out = '';
  for (const ch of text) {
    if (map[ch]) {
      out += map[ch];
    } else if (isWinAnsiSafe(ch)) {
      out += ch;
    } else {
      out += '?';
    }
  }
  return out;
}

/** Returns true when a text item's wrapped content is taller than its box height. */
export function isTextOverflowing(item: SheetItem): boolean {
  if (item.kind !== 'text' || !item.text) return false;
  const needed = estimateTextBoxSizeMm(
    item.text,
    item.fontSizePt ?? 12,
    item.lineHeight ?? 1.25,
    item.paddingMm ?? 0,
    item.widthMm,
    {
      family: item.fontFamily,
      bold: item.fontWeight === 'bold',
      fixedWidthMm: item.widthMm,
      minHeightMm: 0,
    }
  );
  // 2 mm tolerance matches estimateTextBoxSizeMm safety cushion
  return needed.heightMm - 2.2 > item.heightMm;
}

/** Toggles bullet (`• `) or numbered (`1. `) prefixes on every non-empty line. */
export function toggleListPrefix(text: string, mode: 'bullet' | 'number'): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length === 0) return mode === 'bullet' ? '• ' : '1. ';

  const allBulleted = nonEmpty.every((l) => /^\s*•\s+/.test(l));
  const allNumbered = nonEmpty.every((l) => /^\s*\d+\.\s+/.test(l));

  let num = 1;
  return lines
    .map((line) => {
      if (line.trim().length === 0) return line;
      const stripped = line.replace(/^\s*(?:•|\d+\.)\s+/, '');
      if (mode === 'bullet') return allBulleted ? stripped : `• ${stripped}`;
      return allNumbered ? stripped : `${num++}. ${stripped}`;
    })
    .join('\n');
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Converts HTML copied from Word, Excel, Docs, or web pages into clean text
 * preserving line breaks, bullet/numbered lists, table tabs, and overall style hints.
 */
export function parseHtmlToPlainText(html: string): {
  text: string;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  fontFamily?: FontFamily;
} {
  // Strip scripts, styles, comments, and XML Office fragments
  let s = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|head|xml)[^>]*>[\s\S]*?<\/\1>/gi, '');

  const hasBoldTag = /<(strong|b|h[1-6])\b/i.test(s);
  const hasItalicTag = /<(em|i)\b/i.test(s);
  const hasMonoTag = /<(code|pre|kbd)\b/i.test(s);

  // Convert ordered lists to numbered items
  s = s.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner: string) => {
    let idx = 1;
    return (
      '\n' +
      inner.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (__, li: string) => `${idx++}. ${li.trim()}\n`)
    );
  });

  // Convert unordered lists to bullets
  s = s.replace(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi, (_, inner: string) => {
    return '\n' + inner.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (__, li: string) => `• ${li.trim()}\n`);
  });

  // Remaining standalone <li>
  s = s.replace(/<li\b[^>]*>/gi, '\n• ');

  // Table cells -> tab separated, rows -> newlines
  s = s
    .replace(/<\/(td|th)>/gi, '\t')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|blockquote)>/gi, '\n');

  // Remove remaining HTML tags
  s = s.replace(/<[^>]+>/g, '');
  s = decodeHtmlEntities(s);

  // Clean trailing tabs/spaces per line and collapse excessive blank lines
  const cleanedLines = s
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\t+$/g, '').replace(/[ \u00a0]+$/g, ''));

  const text = cleanedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();

  // Only infer bold/italic globally when the snippet is short and wrapped in it
  const plainLen = text.length;
  const isGlobalHeading = plainLen > 0 && plainLen <= 80 && /^[\s\S]*<(strong|b|h[1-6])\b/i.test(html) && !/<p\b/i.test(html);
  return {
    text,
    fontWeight: isGlobalHeading && hasBoldTag ? 'bold' : 'normal',
    fontStyle: plainLen <= 80 && hasItalicTag && !/<p\b/i.test(html) ? 'italic' : 'normal',
    fontFamily: hasMonoTag ? 'mono' : 'sans',
  };
}
