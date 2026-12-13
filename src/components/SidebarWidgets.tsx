import {
  BellRing,
  CalendarClock,
  ExternalLink,
  Flame,
  Landmark,
  Mail,
} from 'lucide-react';
import { useState, type FormEvent, type RefObject } from 'react';
import { calculateExpiryCountdown } from '../../shared/portalLogic';
import type { JobPosting } from '../../shared/types';

interface SidebarWidgetsProps {
  jobs: JobPosting[];
  onSelectJob: (job: JobPosting) => void;
  alertSectionRef: RefObject<HTMLDivElement | null>;
  subscriberCount: number;
  onSubscribed: (newCount: number, message: string) => void;
  onToast: (message: string) => void;
}

const IMPORTANT_OFFICIAL_LINKS = [
  { name: 'SSC Official Portal', subtitle: 'CGL, CHSL, MTS, GD', url: 'https://ssc.gov.in/' },
  { name: 'UPSC Portal', subtitle: 'IAS, IFS, NDA, CDS, IES', url: 'https://upsc.gov.in/' },
  { name: 'Railway Recruitment (RRB)', subtitle: 'NTPC, ALP, Group D', url: 'https://www.rrbapply.gov.in/' },
  { name: 'IBPS Banking Portal', subtitle: 'PO, Clerk, SO, RRB', url: 'https://www.ibps.in/' },
  { name: 'State PSC Directory', subtitle: 'UPPSC, MPSC, BPSC, RPSC', url: 'https://www.ncs.gov.in/' },
  { name: 'Defence Recruitment', subtitle: 'Army, Navy, Air Force', url: 'https://www.joinindiannavy.gov.in/' },
];

export function SidebarWidgets({
  jobs,
  onSelectJob,
  alertSectionRef,
  subscriberCount,
  onSubscribed,
  onToast,
}: SidebarWidgetsProps) {
  const [email, setEmail] = useState('');
  const [preferredCategory, setPreferredCategory] = useState('All');
  const [preferredQualification, setPreferredQualification] = useState('All');
  const [submitting, setSubmitting] = useState(false);

  const trendingJobs = jobs.filter((j) => j.isTrending).slice(0, 5);
  const upcomingDeadlines = [...jobs]
    .sort((a, b) => Date.parse(a.lastDateToApply) - Date.parse(b.lastDateToApply))
    .slice(0, 5);

  const handleSubscribe = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          preferredCategory,
          preferredQualification,
          channel: 'email',
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        window.localStorage.setItem(
          'bharat_sarkari_alert_pref_v1',
          JSON.stringify({ email, preferredCategory, preferredQualification })
        );
        setEmail('');
        onSubscribed(
          subscriberCount + 1,
          'Alert preferences saved in this browser for daily job feed updates.'
        );
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Could not subscribe right now.');
      } else {
        setEmail('');
        onSubscribed(data.subscriberCount ?? subscriberCount + 1, data.message);
      }
    } catch {
      window.localStorage.setItem(
        'bharat_sarkari_alert_pref_v1',
        JSON.stringify({ email, preferredCategory, preferredQualification })
      );
      setEmail('');
      onSubscribed(
        subscriberCount + 1,
        'Alert preferences saved locally in this browser.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnablePush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onToast('Browser push notifications are not supported in this browser.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        onToast('Browser push job alerts enabled.');
      } else {
        onToast('Push notification permission was dismissed.');
      }
    } catch {
      onToast('Unable to request push notification permission.');
    }
  };

  return (
    <aside className="space-y-5">
      {/* Trending Jobs Widget */}
      <section className="glass-surface rounded-2xl p-5">
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <Flame className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Trending Recruitments
          </h2>
        </div>

        <ul className="mt-3 divide-y divide-slate-200/70 dark:divide-slate-800/70">
          {trendingJobs.map((job) => (
            <li key={job.id} className="py-2.5 first:pt-1 last:pb-0">
              <button
                type="button"
                onClick={() => onSelectJob(job)}
                className="w-full text-left group cursor-pointer"
              >
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-900 dark:group-hover:text-amber-400 transition-colors line-clamp-2">
                  {job.title}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                  {job.totalVacancies > 0
                    ? `${job.totalVacancies.toLocaleString('en-IN')} Vacancies`
                    : 'Vacancies not specified'}{' '}
                  · Last Date {job.lastDateToApply}
                </p>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* Important Dates Timeline */}
      <section className="glass-surface rounded-2xl p-5">
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <CalendarClock
            className="h-4 w-4 text-blue-900 dark:text-amber-400"
            aria-hidden="true"
          />
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Important Dates Timeline
          </h2>
        </div>

        <ul className="mt-3 space-y-3">
          {upcomingDeadlines.map((job) => {
            const countdown = calculateExpiryCountdown(job.lastDateToApply);
            return (
              <li key={job.id} className="flex items-start justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => onSelectJob(job)}
                  className="text-left font-medium text-slate-800 dark:text-slate-200 hover:text-blue-900 dark:hover:text-amber-400 line-clamp-1 cursor-pointer"
                >
                  {job.title}
                </button>
                <span
                  className={`font-mono-tabular whitespace-nowrap shrink-0 font-semibold ${
                    countdown.status === 'closing_soon'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {job.lastDateToApply}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Important Official Links */}
      <section className="glass-surface rounded-2xl p-5">
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <Landmark
            className="h-4 w-4 text-blue-900 dark:text-amber-400"
            aria-hidden="true"
          />
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Important Official Links
          </h2>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2">
          {IMPORTANT_OFFICIAL_LINKS.map((link) => (
            <a
              key={link.name}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/60 transition-colors"
            >
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  {link.name}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {link.subtitle}
                </p>
              </div>
              <ExternalLink
                className="h-3.5 w-3.5 text-slate-400 shrink-0"
                aria-hidden="true"
              />
            </a>
          ))}
        </div>
      </section>

      {/* Email Subscription & Browser Push Notifications */}
      <section
        ref={alertSectionRef}
        id="job-alerts-box"
        className="glass-surface rounded-2xl p-5"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <Mail className="h-4 w-4 text-blue-900 dark:text-amber-400" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Daily Job Alerts
          </h2>
        </div>

        <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Receive a daily digest of matching government jobs, admit cards, and declared results.
        </p>

        <form onSubmit={handleSubscribe} className="mt-3 space-y-2.5">
          <div>
            <label htmlFor="alert-email-input" className="sr-only">
              Email address for daily job alerts
            </label>
            <input
              id="alert-email-input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email address"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-800 dark:focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="alert-cat-select" className="sr-only">
                Preferred Sector
              </label>
              <select
                id="alert-cat-select"
                value={preferredCategory}
                onChange={(e) => setPreferredCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="All">All Sectors</option>
                <option value="SSC Jobs">SSC</option>
                <option value="UPSC Jobs">UPSC</option>
                <option value="Railway Jobs">Railway</option>
                <option value="Banking Jobs">Banking</option>
                <option value="Defence Jobs">Defence</option>
                <option value="Police Jobs">Police</option>
                <option value="State Government Jobs">State Govt</option>
              </select>
            </div>

            <div>
              <label htmlFor="alert-qual-select" className="sr-only">
                Preferred Qualification
              </label>
              <select
                id="alert-qual-select"
                value={preferredQualification}
                onChange={(e) => setPreferredQualification(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="All">Any Qualification</option>
                <option value="10th Pass Jobs">10th Pass</option>
                <option value="12th Pass Jobs">12th Pass</option>
                <option value="Graduates">Graduates</option>
                <option value="Engineers">Engineers</option>
                <option value="Diploma Holders">Diploma</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-blue-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 transition-colors cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Subscribing...' : 'Subscribe Free Alerts'}
          </button>
        </form>

        <button
          type="button"
          onClick={handleEnablePush}
          className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <BellRing className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <span>Enable Browser Push Alerts</span>
        </button>

        {subscriberCount > 0 && (
          <p className="mt-2 text-center text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {subscriberCount} active alert subscriber{subscriberCount === 1 ? '' : 's'}
          </p>
        )}
      </section>
    </aside>
  );
}
