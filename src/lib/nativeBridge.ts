import { VirtualPrinterStatus } from '../types';

export interface NativePrintersPayload {
  printers: string[];
  defaultPrinter: string;
  hasVirtualPrinter: boolean;
  virtualPrinterStatus?: VirtualPrinterStatus;
  error?: string;
}

export interface NativePrintResult {
  ok: boolean;
  status: string;
  message: string;
}

interface WebView2Bridge {
  postMessage: (msg: unknown) => void;
  addEventListener: (event: 'message', listener: (ev: { data: unknown }) => void) => void;
  removeEventListener: (event: 'message', listener: (ev: { data: unknown }) => void) => void;
}

function getWebView(): WebView2Bridge | null {
  const win = window as unknown as { chrome?: { webview?: WebView2Bridge } };
  return win.chrome?.webview ?? null;
}

export function isNativeDesktop(): boolean {
  return getWebView() !== null;
}

export function sendNativeMessage(msg: Record<string, unknown>): boolean {
  const wv = getWebView();
  if (!wv) return false;
  wv.postMessage(msg);
  return true;
}

export function subscribeNativeMessages(handlers: {
  onPrinters?: (payload: NativePrintersPayload) => void;
  onPrintResult?: (payload: NativePrintResult) => void;
  onTestJobResult?: (payload: { ok: boolean; message: string }) => void;
  onOpenFile?: (file: File) => void;
}): () => void {
  const wv = getWebView();
  if (!wv) return () => {};

  const listener = (ev: { data: unknown }) => {
    const raw = ev.data;
    const data = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Record<string, unknown>;
    if (!data || typeof data.type !== 'string') return;

    if (data.type === 'printers' && handlers.onPrinters) {
      handlers.onPrinters({
        printers: Array.isArray(data.printers) ? (data.printers as string[]) : [],
        defaultPrinter: String(data.defaultPrinter ?? ''),
        hasVirtualPrinter: Boolean(data.hasVirtualPrinter),
        virtualPrinterStatus: data.virtualPrinterStatus as VirtualPrinterStatus | undefined,
        error: data.error ? String(data.error) : undefined,
      });
    } else if (data.type === 'printResult' && handlers.onPrintResult) {
      handlers.onPrintResult({
        ok: Boolean(data.ok),
        status: String(data.status ?? ''),
        message: String(data.message ?? ''),
      });
    } else if (data.type === 'testJobResult' && handlers.onTestJobResult) {
      handlers.onTestJobResult({
        ok: Boolean(data.ok),
        message: String(data.message ?? ''),
      });
    } else if (data.type === 'openFile' && handlers.onOpenFile) {
      try {
        const name = String(data.name ?? 'document.pdf');
        const mime = String(data.mime ?? 'application/pdf');
        const b64 = String(data.base64 ?? '');
        const binary = atob(b64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        handlers.onOpenFile(new File([bytes], name, { type: mime }));
      } catch (err) {
        console.error('Failed to decode incoming native file:', err);
      }
    }
  };

  wv.addEventListener('message', listener);
  return () => wv.removeEventListener('message', listener);
}
