import React, { useState } from 'react';
import { Copy, Plus, X } from 'lucide-react';
import { SheetPage } from '../types';

interface SheetTabsBarProps {
  pages: SheetPage[];
  activePageId: string;
  onSelectPage: (id: string) => void;
  onRenamePage: (id: string, name: string) => void;
  onAddPage: () => void;
  onDuplicatePage: (id: string) => void;
  onDeletePage: (id: string) => void;
}

export const SheetTabsBar: React.FC<SheetTabsBarProps> = ({
  pages,
  activePageId,
  onSelectPage,
  onRenamePage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const totalItems = pages.reduce((sum, p) => sum + p.items.length, 0);

  const commitRename = () => {
    if (editingId && draftName.trim()) {
      onRenamePage(editingId, draftName.trim());
    }
    setEditingId(null);
  };

  return (
    <footer className="app-chrome h-9 shrink-0 sa-panel border-t px-2.5 flex items-center justify-between gap-2 select-none z-20">
      <div className="flex items-center gap-1 overflow-x-auto min-w-0 py-1">
        {pages.map((page, idx) => {
          const active = page.id === activePageId;
          const isEditing = editingId === page.id;
          return (
            <div
              key={page.id}
              onClick={() => onSelectPage(page.id)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingId(page.id);
                setDraftName(page.name || `Sheet ${idx + 1}`);
              }}
              title="Double-click to rename sheet"
              className={`group inline-flex items-center gap-1.5 h-6.5 px-2.5 rounded border text-[11px] font-medium cursor-pointer transition shrink-0 ${
                active
                  ? 'bg-[var(--btn-primary-bg)] border-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  : 'bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isEditing ? (
                <input
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitRename}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                  className="bg-transparent outline-none border-b border-current w-20 text-[11px]"
                />
              ) : (
                <span>{page.name || `Sheet ${idx + 1}`}</span>
              )}
              <span
                className={`text-[9.5px] tabular-nums ${
                  active ? 'opacity-70' : 'text-[var(--text-muted)]'
                }`}
              >
                {page.items.length}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDuplicatePage(page.id);
                }}
                className="opacity-0 group-hover:opacity-80 hover:!opacity-100 transition cursor-pointer"
                title="Duplicate sheet"
              >
                <Copy className="w-2.5 h-2.5" />
              </button>
              {pages.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeletePage(page.id);
                  }}
                  className="opacity-0 group-hover:opacity-80 hover:!opacity-100 transition cursor-pointer"
                  title="Delete sheet"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={onAddPage}
          className="sa-btn h-6.5 px-2 text-[11px] shrink-0"
          title="Add a new blank sheet"
        >
          <Plus className="w-3 h-3" />
          New Sheet
        </button>
      </div>

      <div className="text-[10.5px] text-[var(--text-muted)] tabular-nums shrink-0 hidden sm:block">
        {pages.length} {pages.length === 1 ? 'sheet' : 'sheets'} · {totalItems}{' '}
        {totalItems === 1 ? 'item' : 'items'}
      </div>
    </footer>
  );
};
