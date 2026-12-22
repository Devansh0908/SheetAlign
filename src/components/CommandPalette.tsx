import React, { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';

export interface CommandItem {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  commands: CommandItem[];
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, commands, onClose }) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)
    );
  }, [commands, query]);

  if (!open) return null;

  return (
    <div
      className="app-chrome fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-start justify-center pt-[14vh] p-4 anim-backdrop"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] sa-panel border rounded-lg shadow-2xl overflow-hidden anim-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-3.5 h-11 border-b border-[var(--border)]">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                filtered[activeIdx].run();
                onClose();
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
            placeholder="Type a command… (e.g. 4-up, qr, whiteout, preview, light)"
            className="w-full bg-transparent text-xs outline-none text-[var(--text-primary)]"
          />
          <button type="button" onClick={onClose} className="sa-btn-icon p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="text-xs text-[var(--text-muted)] text-center py-6">
              No matching commands
            </div>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  cmd.run();
                  onClose();
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-left text-xs transition cursor-pointer ${
                  idx === activeIdx
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{cmd.label}</div>
                  <div
                    className={`text-[10px] ${
                      idx === activeIdx ? 'opacity-70' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {cmd.group}
                  </div>
                </div>
                {cmd.shortcut && (
                  <kbd
                    className={`font-mono text-[9.5px] px-1.5 py-0.5 rounded border shrink-0 ${
                      idx === activeIdx
                        ? 'border-current/30 opacity-80'
                        : 'sa-subtle text-[var(--text-muted)]'
                    }`}
                  >
                    {cmd.shortcut}
                  </kbd>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
