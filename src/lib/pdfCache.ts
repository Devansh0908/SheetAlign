/**
 * In-memory cache of original PDF bytes for lossless vector-native pdf-lib embedPdf export.
 * Kept separate from pdfjs-dist so exportPdf stays lightweight and Node-testable.
 */
const pdfBytesCache = new Map<string, Uint8Array>();

export function registerPdfSourceBytes(key: string, bytes: Uint8Array): void {
  pdfBytesCache.set(key, bytes.slice());
}

export function getPdfSourceBytes(pdfKey?: string): Uint8Array | undefined {
  if (!pdfKey) return undefined;
  return pdfBytesCache.get(pdfKey);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Exports referenced PDF source bytes as base64 map for saving inside .json projects.
 * Skips embedding when total bytes exceed `maxTotalBytes` to keep files manageable.
 */
export function exportPdfSourcesBase64(
  keys: string[],
  maxTotalBytes = 20 * 1024 * 1024
): Record<string, string> | undefined {
  const unique = Array.from(new Set(keys)).filter((k) => pdfBytesCache.has(k));
  if (unique.length === 0) return undefined;

  let total = 0;
  for (const k of unique) {
    total += pdfBytesCache.get(k)!.byteLength;
  }
  if (total > maxTotalBytes) return undefined;

  const out: Record<string, string> = {};
  for (const k of unique) {
    out[k] = uint8ToBase64(pdfBytesCache.get(k)!);
  }
  return out;
}

/** Restores embedded base64 PDF sources from a loaded .json project back into memory cache. */
export function importPdfSourcesBase64(embedded?: Record<string, string>): void {
  if (!embedded) return;
  for (const [k, b64] of Object.entries(embedded)) {
    try {
      if (typeof b64 === 'string' && b64.length > 0) {
        pdfBytesCache.set(k, base64ToUint8(b64));
      }
    } catch {
      // Skip malformed entry
    }
  }
}
