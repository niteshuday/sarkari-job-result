import { Megaphone } from 'lucide-react';
import type { AdmitCardItem, JobPosting, ResultItem } from '../../shared/types';
import type { PortalSection } from './Header';

interface LiveTickerProps {
  jobs: JobPosting[];
  admitCards: AdmitCardItem[];
  results: ResultItem[];
  onSelectJob: (job: JobPosting) => void;
  onNavigate: (section: PortalSection) => void;
}

export function LiveTicker({
  jobs,
  admitCards,
  results,
  onSelectJob,
  onNavigate,
}: LiveTickerProps) {
  const tickerItems: Array<{
    key: string;
    prefix: string;
    label: string;
    onClick: () => void;
  }> = [
    ...jobs.slice(0, 4).map((job) => ({
      key: `job-${job.id}`,
      prefix: 'Job',
      label:
        job.totalVacancies > 0
          ? `${job.title} (${job.totalVacancies.toLocaleString('en-IN')} Posts)`
          : job.title,
      onClick: () => onSelectJob(job),
    })),
    ...admitCards.slice(0, 2).map((ac) => ({
      key: `ac-${ac.id}`,
      prefix: 'Admit Card',
      label: ac.examName,
      onClick: () => onNavigate('admit-cards'),
    })),
    ...results.slice(0, 2).map((res) => ({
      key: `res-${res.id}`,
      prefix: 'Result',
      label: res.examName,
      onClick: () => onNavigate('results'),
    })),
  ];

  if (tickerItems.length === 0) return null;

  return (
    <section
      aria-label="Latest Updates Ticker"
      className="w-full mx-auto max-w-[1280px] px-4 sm:px-6 pt-3"
    >
      <div className="glass-surface flex w-full min-w-0 items-center overflow-hidden rounded-xl">
        <div className="flex items-center gap-2 bg-blue-950 px-3.5 py-2.5 text-xs font-semibold text-white dark:bg-amber-500 dark:text-slate-950 shrink-0">
          <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="whitespace-nowrap">Latest Updates</span>
        </div>

        <div className="ticker-viewport relative flex-1 overflow-hidden py-2">
          <div className="ticker-track items-center gap-6 px-4">
            {[...tickerItems, ...tickerItems].map((item, idx) => (
              <button
                key={`${item.key}-${idx}`}
                type="button"
                onClick={item.onClick}
                className="inline-flex items-center gap-2 text-xs text-slate-700 hover:text-blue-900 dark:text-slate-200 dark:hover:text-amber-400 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <span className="font-semibold text-blue-900 dark:text-amber-400">
                  [{item.prefix}]
                </span>
                <span>{item.label}</span>
                <span aria-hidden="true" className="text-slate-400 pl-3">
                  /
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
