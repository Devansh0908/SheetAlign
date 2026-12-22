import React, { useRef } from 'react';
import {
  Clock,
  Command,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  FolderOpen,
  HelpCircle,
  Loader2,
  Maximize2,
  Moon,
  PanelLeft,
  PanelRight,
  Printer,
  Redo2,
  Save,
  Settings2,
  Sun,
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
  previewMode: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  onToggleTheme: () => void;
  onTogglePreview: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onLoadProject: (file: File) => void;
  onSaveProject: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomChange: (zoom: number) => void;
  onFitZoom: () => void;
  onExportPdf: () => void;
  onPrint: () => void;
  onOpenCommands: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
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
  previewMode,
  leftOpen,
  rightOpen,
  onToggleTheme,
  onTogglePreview,
  onToggleLeft,
  onToggleRight,
  onUploadFiles,
  onLoadProject,
  onSaveProject,
  onUndo,
  onRedo,
  onZoomChange,
  onFitZoom,
  onExportPdf,
  onPrint,
  onOpenCommands,
  onOpenHistory,
  onOpenSettings,
  onOpenHelp,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);

  return (
    <header className="app-chrome relative h-12 shrink-0 sa-panel border-b px-2.5 flex items-center justify-between gap-2 z-30 select-none">
      {(isImporting || isExporting) && (
        <div className="absolute bottom-0 left-0 right-0 h-[2px] overflow-hidden bg-[var(--bg-subtle)]">
          <div className="h-full w-1/3 bg-[var(--text-primary)] anim-bar-loading" />
        </div>
      )}

      {/* Left cluster */}
      <div className="flex items-center gap-1.5 min-w-0">
        <div className="flex items-center gap-2 pr-2 border-r border-[var(--border)]">
          <BrandLogo className="w-7 h-7 shrink-0" />
          <div className="leading-tight hidden md:block">
            <div className="text-[12.5px] font-semibold tracking-tight text-[var(--text-primary)]">
              SheetAlign
            </div>
            <div className="text-[9.5px] text-[var(--text-muted)]">Print Layout Studio</div>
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
          title="Import PDFs or images (batch drop supported)"
        >
          {isImporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FilePlus2 className="w-3.5 h-3.5" />}
          <span>{isImporting ? 'Importing' : 'Add File'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenCommands}
          className="sa-btn h-7.5 px-2 text-[var(--text-secondary)] hidden sm:inline-flex"
          title="Command Palette (Ctrl+K)"
        >
          <Command className="w-3.5 h-3.5" />
          <span className="text-[10.5px] hidden lg:inline">Ctrl+K</span>
        </button>

        <div className="h-4.5 w-px bg-[var(--border)] mx-0.5 hidden sm:block" />

        <button type="button" onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)" className="sa-btn-icon h-7.5 w-7.5 hidden sm:inline-flex">
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Y)" className="sa-btn-icon h-7.5 w-7.5 hidden sm:inline-flex">
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <div className="h-4.5 w-px bg-[var(--border)] mx-0.5 hidden lg:block" />

        <button type="button" onClick={() => projectInputRef.current?.click()} title="Open layout template (.json)" className="sa-btn-icon h-7.5 w-7.5 hidden lg:inline-flex">
          <FolderOpen className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={onSaveProject} disabled={totalItems === 0 && pageCount === 1} title="Save layout template (.json)" className="sa-btn-icon h-7.5 w-7.5 hidden lg:inline-flex">
          <Save className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={onOpenHistory} title="Recent job history" className="sa-btn-icon h-7.5 w-7.5 hidden xl:inline-flex">
          <Clock className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Right cluster */}
      <div className="flex items-center gap-1.5">
        {/* Panel collapse + Print Preview */}
        <div className="hidden md:flex items-center gap-0.5 sa-segment">
          <button
            type="button"
            onClick={onToggleLeft}
            title="Toggle left panel"
            className={`sa-btn-icon h-6.5 w-6.5 ${leftOpen ? 'text-[var(--text-primary)]' : 'opacity-45'}`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleRight}
            title="Toggle right panel"
            className={`sa-btn-icon h-6.5 w-6.5 ${rightOpen ? 'text-[var(--text-primary)]' : 'opacity-45'}`}
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePreview}
            title="True-to-scale Print Preview (Space)"
            className={`sa-btn-icon h-6.5 w-6.5 ${
              previewMode ? 'bg-[var(--btn-primary-bg)] !text-[var(--btn-primary-fg)]' : ''
            }`}
          >
            {previewMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Zoom */}
        <div className="hidden xl:flex items-center gap-0.5 sa-segment">
          <button type="button" onClick={() => onZoomChange(Math.max(0.25, Math.round((zoom - 0.15) * 100) / 100))} className="sa-btn-icon h-6.5 w-6.5" title="Zoom out">
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={onFitZoom} className="h-6.5 px-1.5 rounded text-[10.5px] font-medium hover:bg-[var(--bg-hover)] tabular-nums min-w-[42px] cursor-pointer transition" title="Fit (Ctrl+0)">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" onClick={() => onZoomChange(Math.min(3, Math.round((zoom + 0.15) * 100) / 100))} className="sa-btn-icon h-6.5 w-6.5" title="Zoom in">
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={onFitZoom} className="sa-btn-icon h-6.5 w-6.5" title="Fit to screen">
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <button type="button" onClick={onOpenSettings} className="sa-btn-icon h-7.5 w-7.5 border border-[var(--border)]" title="Studio Settings (Calibration, Units, Watermark, Ink Saver)">
          <Settings2 className="w-3.5 h-3.5" />
        </button>

        <button type="button" onClick={onToggleTheme} className="sa-btn-icon h-7.5 w-7.5 border border-[var(--border)]" title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button type="button" onClick={onOpenHelp} className="sa-btn-icon h-7.5 w-7.5 border border-[var(--border)]" title="Quick Guide & Shortcuts (?)">
          <HelpCircle className="w-3.5 h-3.5" />
        </button>

        <div className="h-4.5 w-px bg-[var(--border)] mx-0.5 hidden sm:block" />

        <button type="button" onClick={onExportPdf} disabled={isExporting || totalItems === 0} className="sa-btn h-7.5 px-2.5" title="Export exact-size vector PDF">
          {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">{pageCount > 1 ? `PDF (${pageCount})` : 'Export PDF'}</span>
        </button>

        <button type="button" onClick={onPrint} disabled={totalItems === 0} className="sa-btn-primary h-7.5 px-3" title="Print sheets">
          <Printer className="w-3.5 h-3.5" />
          <span>Print</span>
        </button>
      </div>
    </header>
  );
};
