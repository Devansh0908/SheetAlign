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
