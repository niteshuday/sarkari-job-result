import { CheckCircle2, X } from 'lucide-react';
import type { PortalSection } from './Header';

export interface ToastMessage {
  id: string;
  text: string;
}

export function ToastHost({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="glass-surface flex items-center gap-2.5 rounded-xl px-4 py-3 text-xs font-medium text-slate-900 dark:text-slate-100 shadow-lg"
        >
          <CheckCircle2
            className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0"
            aria-hidden="true"
          />
          <span className="flex-1">{t.text}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Footer({
  onNavigate,
}: {
  onNavigate: (section: PortalSection) => void;
}) {
  return (
    <footer className="mt-14 border-t border-slate-200/80 dark:border-slate-800/80 bg-white/60 dark:bg-slate-950/60 backdrop-blur-md">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 py-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-display text-base font-bold text-slate-900 dark:text-white">
              Bharat Sarkari Jobs Portal
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md">
              Verify final eligibility, fees, and dates directly on the linked official recruitment authority PDF before applying.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => onNavigate('jobs')}
              className="hover:text-blue-900 dark:hover:text-amber-400 cursor-pointer"
            >
              Latest Jobs
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admit-cards')}
              className="hover:text-blue-900 dark:hover:text-amber-400 cursor-pointer"
            >
              Admit Cards
            </button>
            <button
              type="button"
              onClick={() => onNavigate('results')}
              className="hover:text-blue-900 dark:hover:text-amber-400 cursor-pointer"
            >
              Results
            </button>
            <button
              type="button"
              onClick={() => onNavigate('syllabus')}
              className="hover:text-blue-900 dark:hover:text-amber-400 cursor-pointer"
            >
              Syllabus
            </button>
            <a
              href={`${import.meta.env.BASE_URL}sitemap.xml`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-blue-900 dark:hover:text-amber-400"
            >
              XML Sitemap
            </a>
          </div>
        </div>

        <p className="mt-6 border-t border-slate-200/70 dark:border-slate-800/70 pt-4 text-[11px] text-slate-500 dark:text-slate-400">
          © 2026 Bharat Sarkari Jobs Portal. All recruitment notices link directly to respective government portals.
        </p>
      </div>
    </footer>
  );
}
