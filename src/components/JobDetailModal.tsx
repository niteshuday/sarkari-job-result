import {
  Bookmark,
  BookmarkCheck,
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  MapPin,
  Share2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  calculateExpiryCountdown,
  isJobNew,
  validateOfficialApplicationUrl,
  validateOfficialRecruitmentUrl,
} from '../../shared/portalLogic';
import type { JobPosting } from '../../shared/types';

interface JobDetailModalProps {
  job: JobPosting | null;
  isBookmarked: boolean;
  onToggleBookmark: (jobId: string) => void;
  onClose: () => void;
  onToast: (message: string) => void;
}

export function JobDetailModal({
  job,
  isBookmarked,
  onToggleBookmark,
  onClose,
  onToast,
}: JobDetailModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!job) return;
    const prevTitle = document.title;
    document.title = `${job.title} | Bharat Sarkari Jobs Portal`;

    // Inject JobPosting JSON-LD structured data for SEO
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'job-posting-jsonld';
    script.text = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'JobPosting',
      title: job.title,
      description: job.shortDescription,
      identifier: {
        '@type': 'PropertyValue',
        name: job.departmentName,
        value: job.advtNumber,
      },
      datePosted: job.applicationStartDate,
      validThrough: `${job.lastDateToApply}T23:59:59+05:30`,
      employmentType: 'FULL_TIME',
      hiringOrganization: {
        '@type': 'Organization',
        name: job.departmentName,
      },
      jobLocation: {
        '@type': 'Place',
        address: {
          '@type': 'PostalAddress',
          addressLocality: job.jobLocation,
          addressRegion: job.state,
          addressCountry: 'IN',
        },
      },
    });
    document.head.appendChild(script);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.title = prevTitle;
      window.removeEventListener('keydown', onKeyDown);
      const existing = document.getElementById('job-posting-jsonld');
      if (existing) existing.remove();
    };
  }, [job, onClose]);

  if (!job) return null;

  const countdown = calculateExpiryCountdown(job.lastDateToApply);
  const applyOnlineUrl = validateOfficialApplicationUrl(job.applyOnlineLink);
  const notificationUrl = validateOfficialRecruitmentUrl(job.officialNotificationPdf);
  const shareUrl = `${window.location.origin}/jobs/${job.slug}`;
  const vacancySummary =
    job.totalVacancies > 0
      ? `${job.totalVacancies.toLocaleString('en-IN')} Vacancies`
      : 'Vacancies not specified';
  const shareText = `${job.title} (${vacancySummary}) — Last Date: ${job.lastDateToApply}`;

  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(`${shareText} `);

  const whatsappUrl = `https://wa.me/?text=${encodedText}${encodedUrl}`;
  const telegramUrl = `https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(shareText)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodedUrl}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onToast('SEO job link copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast('Copy failed — please copy from address bar.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="job-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass-surface relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl p-6 sm:p-8 bg-white/95 dark:bg-slate-900/95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-blue-900 dark:text-amber-400">
                {job.category}
              </span>
              <span aria-hidden="true">·</span>
              <span>{job.departmentName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{job.advtNumber}</span>
              {isJobNew(job.createdAt) && (
                <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                  NEW
                </span>
              )}
            </div>
            <h2
              id="job-modal-title"
              className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white"
            >
              {job.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close job details"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary & Description */}
        <p className="mt-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          {job.shortDescription}
        </p>

        {/* Core Recruitment Facts */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Total Vacancies
            </span>
            <p className="mt-1 font-mono-tabular text-lg font-bold text-slate-900 dark:text-white">
              {job.totalVacancies > 0
                ? `${job.totalVacancies.toLocaleString('en-IN')} Posts`
                : 'Not specified'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Salary / Pay Scale
            </span>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
              {job.salaryDetails}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
            <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Job Location</span>
            </span>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
              {job.jobLocation} ({job.state})
            </p>
          </div>
        </div>

        {/* Important Dates Timeline */}
        <div className="mt-5 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Calendar className="h-4 w-4 text-blue-900 dark:text-amber-400" aria-hidden="true" />
              <span>Important Dates Timeline</span>
            </h3>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 font-mono-tabular">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {countdown.label}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400">
                Application Start Date
              </span>
              <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white">
                {job.applicationStartDate}
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">
                Last Date to Apply
              </span>
              <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-rose-700 dark:text-rose-400">
                {job.lastDateToApply}
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">
                Tentative Exam Date
              </span>
              <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                {job.examDate}
              </p>
            </div>
          </div>
        </div>

        {/* Age Limit & Relaxation Breakdown */}
        <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Age Limit &amp; Relaxation Details
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Minimum Age</span>
              <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white">
                {job.ageLimit.minAge} Years
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Maximum Age</span>
              <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white">
                {job.ageLimit.maxAge} Years
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">SC / ST</span>
              <p className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white">
                {job.ageLimit.relaxationScSt}
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">OBC</span>
              <p className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white">
                {job.ageLimit.relaxationObc}
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">PWD</span>
              <p className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white">
                {job.ageLimit.relaxationPwd}
              </p>
            </div>
          </div>
        </div>

        {/* Eligibility & Source */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
          <p>
            <span className="font-semibold text-slate-900 dark:text-white">
              Eligible Qualifications:
            </span>{' '}
            {job.qualifications.join(', ')}
          </p>
          <p>
            <span className="font-semibold text-slate-900 dark:text-white">
              Source:
            </span>{' '}
            {job.sourcePortal}
          </p>
        </div>

        {/* Primary Action Links */}
        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-200 dark:border-slate-800 pt-5">
          {applyOnlineUrl !== '#' && (
            <a
              href={applyOnlineUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-950 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 transition-colors"
            >
              <span>Apply Online</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          )}

          {notificationUrl !== '#' && (
            <a
              href={notificationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>Official Notice / PDF</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => onToggleBookmark(job.id)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {isBookmarked ? (
              <>
                <BookmarkCheck className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <Bookmark className="h-4 w-4" />
                <span>Bookmark</span>
              </>
            )}
          </button>
        </div>

        {/* Share on WhatsApp, Telegram, Facebook, Twitter/X */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/70 dark:border-slate-800/80 pt-4 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-400 mr-1">
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Share:</span>
          </span>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
          >
            WhatsApp
          </a>
          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors"
          >
            Telegram
          </a>
          <a
            href={facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium text-blue-800 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
          >
            Facebook
          </a>
          <a
            href={twitterUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Twitter / X
          </a>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Link'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
