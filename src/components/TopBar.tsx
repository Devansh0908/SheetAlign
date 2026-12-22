import React, { useRef } from 'react';
import {
  Download,
  FilePlus2,
  FolderOpen,
  HelpCircle,
  Loader2,
  Maximize2,
  Moon,
  Printer,
  Redo2,
  Save,
  Sun,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ThemeMode } from '../types';
import { BrandLogo } from './Icons';

interface TopBarProps {
  theme: ThemeMode;
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  isExporting: boolean;
  isImporting: boolean;
  totalItems: number;
  pageCount: number;
  onToggleTheme: () => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onLoadProject: (file: File) => void;
  onSaveProject: () => void;
  onAddText: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomChange: (zoom: number) => void;
  onFitZoom: () => void;
  onExportPdf: () => void;
  onPrint: () => void;
  onOpenHelp: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  theme,
  canUndo,
  canRedo,
  zoom,
  isExporting,
  isImporting,
  totalItems,
  pageCount,
  onToggleTheme,
  onUploadFiles,
  onLoadProject,
  onSaveProject,
  onAddText,
  onUndo,
  onRedo,
  onZoomChange,
  onFitZoom,
  onExportPdf,
  onPrint,
  onOpenHelp,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);

  return (
    <header className="app-chrome relative h-12 shrink-0 sa-panel border-b px-3 flex items-center justify-between gap-2 z-30 select-none">
      {/* Subtle indeterminate activity bar during PDF import/export */}
      {(isImporting || isExporting) && (
        <div className="absolute bottom-0 left-0 right-0 h-[2px] overflow-hidden bg-[var(--bg-subtle)]">
          <div className="h-full w-1/3 bg-[var(--text-primary)] anim-bar-loading" />
        </div>
      )}

      {/* Left: Logo + Add actions + History */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-2 pr-2.5 border-r border-[var(--border)]">
          <BrandLogo className="w-7 h-7 shrink-0" />
          <div className="leading-tight hidden sm:block">
            <div className="text-[12.5px] font-semibold tracking-tight text-[var(--text-primary)]">
              SheetAlign
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">Print Layout Studio</div>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="application/pdf,image/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onUploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <input
          ref={projectInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onLoadProject(file);
              e.target.value = '';
            }
          }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isImporting}
          className="sa-btn-primary h-7.5 px-2.5"
          title="Import PDFs or images (you can also drag & drop or paste screenshots)"
        >
          {isImporting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <FilePlus2 className="w-3.5 h-3.5" />
          )}
          <span>{isImporting ? 'Importing' : 'Add File'}</span>
        </button>

        <button
          type="button"
          onClick={onAddText}
          className="sa-btn h-7.5 px-2.5"
          title="Add text note to the sheet"
        >
          <Type className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Text</span>
        </button>

        <div className="h-4.5 w-px bg-[var(--border)] mx-0.5 hidden sm:block" />

        <div className="hidden sm:flex items-center gap-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="sa-btn-icon h-7.5 w-7.5"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="sa-btn-icon h-7.5 w-7.5"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="h-4.5 w-px bg-[var(--border)] mx-0.5 hidden lg:block" />

        <div className="hidden lg:flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => projectInputRef.current?.click()}
            title="Open saved layout (.json)"
            className="sa-btn-icon h-7.5 w-7.5"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onSaveProject}
            disabled={totalItems === 0 && pageCount === 1}
            title="Save layout template (.json)"
            className="sa-btn-icon h-7.5 w-7.5"
          >
            <Save className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right: Zoom + Theme + Help + Export + Print */}
      <div className="flex items-center gap-1.5">
        <div className="hidden xl:flex items-center gap-0.5 sa-segment">
          <button
            type="button"
            onClick={() => onZoomChange(Math.max(0.25, Math.round((zoom - 0.15) * 100) / 100))}
            className="sa-btn-icon h-6.5 w-6.5"
            title="Zoom out (Ctrl + Scroll)"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onFitZoom}
            className="h-6.5 px-2 rounded text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] tabular-nums min-w-[44px] cursor-pointer transition"
            title="Fit sheet in viewport (Ctrl+0)"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => onZoomChange(Math.min(3, Math.round((zoom + 0.15) * 100) / 100))}
            className="sa-btn-icon h-6.5 w-6.5"
            title="Zoom in (Ctrl + Scroll)"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onFitZoom}
            className="sa-btn-icon h-6.5 w-6.5"
            title="Fit to screen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="sa-btn-icon h-7.5 w-7.5 border border-[var(--border)]"
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onOpenHelp}
          className="sa-btn-icon h-7.5 w-7.5 border border-[var(--border)]"
          title="Help, universal print settings & shortcuts (?)"
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>

        <div className="h-4.5 w-px bg-[var(--border)] mx-0.5 hidden sm:block" />

        <button
          type="button"
          onClick={onExportPdf}
          disabled={isExporting || totalItems === 0}
          className="sa-btn h-7.5 px-2.5"
          title={`Export ${pageCount > 1 ? `all ${pageCount} sheets` : 'sheet'} as exact-size PDF`}
        >
          {isExporting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">
            {pageCount > 1 ? `PDF (${pageCount})` : 'Export PDF'}
          </span>
        </button>

        <button
          type="button"
          onClick={onPrint}
          disabled={totalItems === 0}
          className="sa-btn-primary h-7.5 px-3"
          title="Print directly at 100% scale with zero margins"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Print</span>
        </button>
      </div>
    </header>
  );
};
