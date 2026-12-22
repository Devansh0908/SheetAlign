import React, { useEffect } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Contrast,
  Copy,
  Crop,
  Lock,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { SheetItem } from '../types';

export interface ContextMenuState {
  x: number;
  y: number;
  itemId: string;
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  item: SheetItem | null;
  onClose: () => void;
  onDuplicate: (id: string) => void;
  onToggleTrim: (id: string, enabled: boolean) => void;
  onToggleBw: (id: string, enabled: boolean) => void;
  onRotate: (id: string, delta: number) => void;
  onToggleLock: (id: string) => void;
  onBringFront: (id: string) => void;
  onSendBack: (id: string) => void;
  onSnapTL: (id: string) => void;
  onDelete: (id: string) => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  menu,
  item,
  onClose,
  onDuplicate,
  onToggleTrim,
  onToggleBw,
  onRotate,
  onToggleLock,
  onBringFront,
  onSendBack,
  onSnapTL,
  onDelete,
}) => {
  useEffect(() => {
    if (!menu) return;
    const close = () => onClose();
    window.addEventListener('pointerdown', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('blur', close);
    };
  }, [menu, onClose]);

  if (!menu || !item) return null;

  const isMedia = item.kind === 'image' || item.kind === 'pdf';
  const left = Math.min(window.innerWidth - 196, Math.max(8, menu.x));
  const top = Math.min(window.innerHeight - 280, Math.max(8, menu.y));

  const row = (label: string, Icon: React.FC<{ className?: string }>, action: () => void, danger = false) => (
    <button
      key={label}
      type="button"
      onClick={() => {
        action();
        onClose();
      }}
      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left text-[11.5px] transition cursor-pointer ${
        danger
          ? 'text-[var(--danger)] hover:bg-[var(--danger-bg)]'
          : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
      }`}
    >
      <Icon className="w-3.5 h-3.5 opacity-75 shrink-0" />
      <span>{label}</span>
    </button>
  );

  return (
    <div
      style={{ left, top }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="app-chrome fixed z-50 w-46 sa-panel border rounded-lg shadow-2xl p-1 anim-modal select-none"
    >
      {row('Duplicate', Copy, () => onDuplicate(item.id))}
      {row('Rotate +90°', RotateCw, () => onRotate(item.id, 90))}
      {row('Snap Top-Left', ArrowUpToLine, () => onSnapTL(item.id))}
      {isMedia && row(item.autoTrim ? 'Disable Auto-Trim' : 'Auto-Trim Borders', Crop, () => onToggleTrim(item.id, !item.autoTrim))}
      {isMedia && row(item.bwMode ? 'Disable Crisp B&W' : 'Crisp B&W Mode', Contrast, () => onToggleBw(item.id, !item.bwMode))}
      <div className="my-1 h-px bg-[var(--border)]" />
      {row(item.locked ? 'Unlock Position' : 'Lock Position', Lock, () => onToggleLock(item.id))}
      {row('Bring to Front', ArrowUpToLine, () => onBringFront(item.id))}
      {row('Send to Back', ArrowDownToLine, () => onSendBack(item.id))}
      <div className="my-1 h-px bg-[var(--border)]" />
      {row('Delete', Trash2, () => onDelete(item.id), true)}
    </div>
  );
};
