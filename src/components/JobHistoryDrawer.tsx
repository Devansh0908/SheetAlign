import React from 'react';
import { Clock, FileImage, FileText, Trash2, X } from 'lucide-react';
import { JobHistoryEntry } from '../types';

interface JobHistoryDrawerProps {
  open: boolean;
  jobs: JobHistoryEntry[];
  onClose: () => void;
  onClear: () => void;
}

export const JobHistoryDrawer: React.FC<JobHistoryDrawerProps> = ({
  open,
  jobs,
  onClose,
  onClear,
}) => {
  if (!open) return null;

  return (
    <div
      className="app-chrome fixed inset-0 z-40 bg-black/35 flex justify-end anim-backdrop"
      onClick={onClose}
    >
      <aside
        className="w-72 h-full sa-panel border-l shadow-2xl flex flex-col anim-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[var(--text-muted)]" />
            <h2 className="text-xs font-semibold">Recent Jobs ({jobs.length})</h2>
          </div>
          <div className="flex items-center gap-1">
            {jobs.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="sa-btn-icon p-1"
                title="Clear history"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button type="button" onClick={onClose} className="sa-btn-icon p-1">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {jobs.length === 0 ? (
            <div className="text-center text-[11px] text-[var(--text-muted)] py-10 px-4">
              Imported PDFs, images, and captured virtual-printer jobs appear here for quick tracking.
            </div>
          ) : (
            jobs.map((job) => {
              const Icon = job.kind === 'pdf' ? FileText : FileImage;
              return (
                <div
                  key={job.id}
                  className="p-2.5 rounded-md sa-subtle border flex items-start gap-2 anim-row-in"
                >
                  <Icon className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--text-muted)]" />
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-medium truncate" title={job.name}>
                      {job.name}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] tabular-nums mt-0.5">
                      {job.pages && job.pages > 1 ? `${job.pages} pages · ` : ''}
                      {job.addedAt}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
