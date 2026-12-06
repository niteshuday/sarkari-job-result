import { BookmarkX, ExternalLink, Trash2, X } from 'lucide-react';
import type { JobPosting } from '../../shared/types';

interface BookmarksDrawerProps {
  open: boolean;
  bookmarkedJobs: JobPosting[];
  onClose: () => void;
  onOpenJob: (job: JobPosting) => void;
  onRemoveBookmark: (jobId: string) => void;
  onClearAll: () => void;
}

export function BookmarksDrawer({
  open,
  bookmarkedJobs,
  onClose,
  onOpenJob,
  onRemoveBookmark,
  onClearAll,
}: BookmarksDrawerProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Saved Job Bookmarks"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-white/95 dark:bg-slate-900/95 border-l border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Saved Bookmarks ({bookmarkedJobs.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Saved locally in your browser — no login required.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved jobs drawer"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex-1 overflow-y-auto space-y-3">
          {bookmarkedJobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <BookmarkX className="h-10 w-10 text-slate-300 dark:text-slate-700" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                No saved jobs yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                Click the bookmark button on any government job notification to save it here for quick access.
              </p>
            </div>
          ) : (
            bookmarkedJobs.map((job) => (
              <div
                key={job.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenJob(job);
                    }}
                    className="text-left text-sm font-semibold text-slate-900 dark:text-white hover:text-blue-900 dark:hover:text-amber-400 cursor-pointer"
                  >
                    {job.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveBookmark(job.id)}
                    aria-label={`Remove bookmark for ${job.title}`}
                    className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  {job.departmentName} · Last Date {job.lastDateToApply}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenJob(job);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-900 dark:text-amber-400 cursor-pointer"
                >
                  <span>Open Notification</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            ))
          )}
        </div>

        {bookmarkedJobs.length > 0 && (
          <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClearAll}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Clear All Bookmarks
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
