import {
  Bookmark,
  BookmarkCheck,
  Clock,
  ExternalLink,
  FileText,
} from 'lucide-react';
import {
  calculateExpiryCountdown,
  isJobNew,
  validateOfficialApplicationUrl,
  validateOfficialRecruitmentUrl,
} from '../../shared/portalLogic';
import type { JobPosting } from '../../shared/types';

interface JobCardProps {
  job: JobPosting;
  isBookmarked: boolean;
  onToggleBookmark: (jobId: string) => void;
  onOpenDetail: (job: JobPosting) => void;
}

export function JobCard({
  job,
  isBookmarked,
  onToggleBookmark,
  onOpenDetail,
}: JobCardProps) {
  const showNewBadge = isJobNew(job.createdAt);
  const countdown = calculateExpiryCountdown(job.lastDateToApply);
  const applyOnlineUrl = validateOfficialApplicationUrl(job.applyOnlineLink);
  const notificationUrl = validateOfficialRecruitmentUrl(job.officialNotificationPdf);

  const countdownStyle =
    countdown.status === 'expired'
      ? 'text-rose-700 dark:text-rose-400'
      : countdown.status === 'closing_soon'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-emerald-700 dark:text-emerald-400';

  return (
    <article className="glass-surface rounded-2xl p-5 sm:p-6 transition-colors">
      {/* Header Row: Title + NEW tag + Bookmark */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-blue-900 dark:text-amber-400">
              {job.category}
            </span>
            <span aria-hidden="true">·</span>
            <span>{job.departmentName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{job.advtNumber}</span>
          </div>

          <h3 className="mt-1.5 font-display text-lg font-semibold text-slate-900 dark:text-white leading-snug">
            <button
              type="button"
              onClick={() => onOpenDetail(job)}
              className="text-left hover:text-blue-900 dark:hover:text-amber-400 transition-colors cursor-pointer"
            >
              {job.title}
            </button>
            {showNewBadge && (
              <span className="ml-2 inline-block align-middle rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-slate-950">
                NEW
              </span>
            )}
          </h3>
        </div>

        <button
          type="button"
          onClick={() => onToggleBookmark(job.id)}
          aria-label={
            isBookmarked ? `Remove bookmark for ${job.title}` : `Bookmark ${job.title}`
          }
          aria-pressed={isBookmarked}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 transition-colors shrink-0 cursor-pointer"
        >
          {isBookmarked ? (
            <BookmarkCheck className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          ) : (
            <Bookmark className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Key Structured Facts */}
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-slate-200/70 dark:border-slate-800 pt-4 text-xs sm:grid-cols-4">
        <div>
          <span className="block text-slate-500 dark:text-slate-400">
            Total Vacancies
          </span>
          <span className="mt-0.5 block font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white">
            {job.totalVacancies > 0
              ? job.totalVacancies.toLocaleString('en-IN')
              : 'Not specified'}
          </span>
        </div>

        <div>
          <span className="block text-slate-500 dark:text-slate-400">
            Last Date to Apply
          </span>
          <span className="mt-0.5 block font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white">
            {job.lastDateToApply}
          </span>
        </div>

        <div>
          <span className="block text-slate-500 dark:text-slate-400">
            Age Limit
          </span>
          <span className="mt-0.5 block font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white">
            {job.ageLimit.minAge}–{job.ageLimit.maxAge} Years
          </span>
        </div>

        <div>
          <span className="block text-slate-500 dark:text-slate-400">
            Location
          </span>
          <span className="mt-0.5 block truncate text-sm font-medium text-slate-800 dark:text-slate-200">
            {job.jobLocation}
          </span>
        </div>
      </div>

      {/* Salary, Relaxation & Qualification Summary */}
      <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">
        <p>
          <span className="font-medium text-slate-800 dark:text-slate-100">
            Pay Scale:
          </span>{' '}
          {job.salaryDetails}{' '}
          <span aria-hidden="true" className="px-1.5 text-slate-400">
            ·
          </span>
          <span className="font-medium text-slate-800 dark:text-slate-100">
            Exam:
          </span>{' '}
          {job.examDate}
        </p>
        <p>
          <span className="font-medium text-slate-800 dark:text-slate-100">
            Age Relaxation:
          </span>{' '}
          SC/ST: {job.ageLimit.relaxationScSt} · OBC: {job.ageLimit.relaxationObc} · PWD:{' '}
          {job.ageLimit.relaxationPwd}
        </p>
      </div>

      {/* Footer Actions & Countdown */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 dark:border-slate-800 pt-3.5">
        <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${countdownStyle}`}>
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="font-mono-tabular">{countdown.label}</span>
          <span aria-hidden="true" className="text-slate-400 font-normal px-1">
            ·
          </span>
          <span className="font-normal text-slate-500 dark:text-slate-400">
            {job.qualifications.join(' / ')}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
          {applyOnlineUrl !== '#' && (
            <a
              href={applyOnlineUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-950 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              <span>Apply Now</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
          {notificationUrl !== '#' && (
            <a
              href={notificationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Official Notice / PDF</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => onOpenDetail(job)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-950 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>View Details</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
