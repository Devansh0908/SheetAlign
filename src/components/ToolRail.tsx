import React, { useRef, useState } from 'react';
import {
  Ban,
  Circle,
  Eraser,
  Highlighter,
  Minus,
  MousePointer2,
  MoveUpRight,
  PenTool,
  QrCode,
  Stamp,
  Table2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { EditorTool, SavedAsset, SavedSnippet, StampKind } from '../types';
import { STAMP_OPTIONS } from '../lib/generators';

interface ToolRailProps {
  activeTool: EditorTool;
  savedAssets: SavedAsset[];
  savedSnippets: SavedSnippet[];
  onSelectTool: (tool: EditorTool) => void;
  onAddText: () => void;
  onAddStamp: (kind: StampKind) => void;
  onOpenCodeModal: () => void;
  onOpenMailMerge: () => void;
  onPlaceSavedAsset: (asset: SavedAsset) => void;
  onUploadSavedAsset: (file: File) => void;
  onDeleteSavedAsset: (id: string) => void;
  onPlaceSnippet: (snippet: SavedSnippet) => void;
  onDeleteSnippet: (id: string) => void;
}

export const ToolRail: React.FC<ToolRailProps> = ({
  activeTool,
  savedAssets,
  savedSnippets,
  onSelectTool,
  onAddText,
  onAddStamp,
  onOpenCodeModal,
  onOpenMailMerge,
  onPlaceSavedAsset,
  onUploadSavedAsset,
  onDeleteSavedAsset,
  onPlaceSnippet,
  onDeleteSnippet,
}) => {
  const [stampOpen, setStampOpen] = useState(false);
  const assetInputRef = useRef<HTMLInputElement>(null);

  const toolItems: Array<{
    id: EditorTool;
    label: string;
    shortcut: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'select', label: 'Select & Move', shortcut: 'V', Icon: MousePointer2 },
    { id: 'whiteout', label: 'Whiteout / Cover Box', shortcut: 'W', Icon: Eraser },
    { id: 'pen', label: 'Freehand Pen', shortcut: 'P', Icon: PenTool },
    { id: 'highlighter', label: 'Highlighter', shortcut: 'H', Icon: Highlighter },
    { id: 'line', label: 'Line', shortcut: 'L', Icon: Minus },
    { id: 'arrow', label: 'Arrow', shortcut: 'A', Icon: MoveUpRight },
    { id: 'ellipse', label: 'Circle / Ellipse', shortcut: 'O', Icon: Circle },
    { id: 'used-zone', label: 'Mark Used Paper Area', shortcut: 'U', Icon: Ban },
  ];

  return (
    <nav className="app-chrome relative w-11 shrink-0 sa-panel border-r flex flex-col items-center py-2 gap-1 select-none z-20">
      {toolItems.map(({ id, label, shortcut, Icon }) => {
        const active = activeTool === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => {
              onSelectTool(id);
              setStampOpen(false);
            }}
            title={`${label} (${shortcut})`}
            className={`w-8 h-8 rounded-md flex items-center justify-center transition cursor-pointer ${
              active
                ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Icon className="w-4 h-4" />
          </button>
        );
      })}

      <div className="w-6 h-px bg-[var(--border)] my-1" />

      <button
        type="button"
        onClick={() => {
          onAddText();
          setStampOpen(false);
        }}
        title="Add Text Overlay (T)"
        className="w-8 h-8 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
      >
        <Type className="w-4 h-4" />
      </button>

      <div className="relative">
        <button
          type="button"
          onClick={() => setStampOpen((v) => !v)}
          title="Stamps & Signatures (S)"
          className={`w-8 h-8 rounded-md flex items-center justify-center transition cursor-pointer ${
            stampOpen
              ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Stamp className="w-4 h-4" />
        </button>

        {stampOpen && (
          <div className="absolute left-11 top-0 w-56 sa-panel border rounded-lg shadow-2xl p-3 space-y-3 z-50 anim-modal">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Stamps
              </span>
              <button
                type="button"
                onClick={() => setStampOpen(false)}
                className="sa-btn-icon p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {STAMP_OPTIONS.map((st) => (
                <button
                  key={st.kind}
                  type="button"
                  onClick={() => {
                    onAddStamp(st.kind);
                    setStampOpen(false);
                  }}
                  className="h-7 rounded border-2 text-[10px] font-bold tracking-wider bg-white hover:bg-neutral-50 transition cursor-pointer"
                  style={{ borderColor: st.border, color: st.color }}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="pt-2 border-t border-[var(--border)] space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Saved Logo / Sign
                </span>
                <input
                  ref={assetInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      onUploadSavedAsset(f);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => assetInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Upload className="w-2.5 h-2.5" /> Add
                </button>
              </div>
              {savedAssets.length === 0 ? (
                <p className="text-[10px] text-[var(--text-muted)]">
                  Upload a PNG signature or store logo once to drop anytime.
                </p>
              ) : (
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {savedAssets.map((asset) => (
                    <div
                      key={asset.id}
                      onClick={() => {
                        onPlaceSavedAsset(asset);
                        setStampOpen(false);
                      }}
                      className="flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer text-[11px]"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <img
                          src={asset.dataUrl}
                          alt={asset.name}
                          className="w-6 h-5 object-contain bg-white rounded-xs border border-[var(--border)] shrink-0"
                        />
                        <span className="truncate">{asset.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSavedAsset(asset.id);
                        }}
                        className="sa-btn-icon p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-[var(--border)] space-y-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
                Saved Text Snippets
              </span>
              {savedSnippets.length === 0 ? (
                <p className="text-[10px] text-[var(--text-muted)]">
                  Select a text box and click &ldquo;Save&rdquo; in Inspector to reuse addresses or notes.
                </p>
              ) : (
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {savedSnippets.map((sn) => (
                    <div
                      key={sn.id}
                      onClick={() => {
                        onPlaceSnippet(sn);
                        setStampOpen(false);
                      }}
                      className="flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer text-[11px]"
                    >
                      <span className="truncate">{sn.name}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSnippet(sn.id);
                        }}
                        className="sa-btn-icon p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          onOpenCodeModal();
          setStampOpen(false);
        }}
        title="Insert QR Code or Barcode (Q)"
        className="w-8 h-8 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
      >
        <QrCode className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={() => {
          onOpenMailMerge();
          setStampOpen(false);
        }}
        title="Bulk Labels from CSV / Excel (Mail Merge)"
        className="w-8 h-8 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
      >
        <Table2 className="w-4 h-4" />
      </button>
    </nav>
  );
};
