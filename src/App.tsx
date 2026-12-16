import { Briefcase, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  filterJobs,
  validateOfficialApplicationUrl,
  isJobExpired,
  validateOfficialRecruitmentUrl,
} from '../shared/portalLogic';
import { INDIAN_STATES_AND_UTS } from '../shared/indiaRegions';
import type { JobFilterInput, JobPosting, PortalPayload } from '../shared/types';
import { AdminPanel } from './components/AdminPanel';
import { BookmarksDrawer } from './components/BookmarksDrawer';
import { Header, type PortalSection } from './components/Header';
import { HeroSearchAndKpis } from './components/HeroSearchAndKpis';
import { JobCard } from './components/JobCard';
import { JobDetailModal } from './components/JobDetailModal';
import { LiveTicker } from './components/LiveTicker';
import {
  AdmissionsSection,
  AdmitCardsSection,
  AnswerKeysSection,
  ResultsSection,
  SyllabusSection,
} from './components/SectionTables';
import { SidebarWidgets } from './components/SidebarWidgets';
import { Footer, ToastHost, type ToastMessage } from './components/ToastHost';
import { VacancyCharts } from './components/VacancyCharts';
import { WorkspaceUtilityBar } from './components/WorkspaceUtilityBar';

const BOOKMARKS_KEY = 'bharat_sarkari_bookmarks_v1';
const THEME_KEY = 'bharat_sarkari_theme_v1';
const GITHUB_FEED_URL =
  'https://raw.githubusercontent.com/niteshuday/sarkari-job-result/master/public/feeds/jobs.json';
const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

function stripBasePath(pathname: string): string {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (BASE_PATH && normalized.startsWith(BASE_PATH)) {
    return normalized.slice(BASE_PATH.length) || '/';
  }
  return normalized;
}

function withBasePath(routePath: string): string {
  const clean = routePath.startsWith('/') ? routePath : `/${routePath}`;
  if (!BASE_PATH) return clean;
  return clean === '/' ? `${BASE_PATH}/` : `${BASE_PATH}${clean}`;
}

function parseInitialRoute(): { section: PortalSection; jobSlug: string | null } {
  if (typeof window === 'undefined') return { section: 'jobs', jobSlug: null };
  const path = stripBasePath(window.location.pathname);
  if (path.startsWith('/jobs/')) {
    return { section: 'jobs', jobSlug: path.slice('/jobs/'.length) };
  }
  if (path === '/admit-cards') return { section: 'admit-cards', jobSlug: null };
  if (path === '/results') return { section: 'results', jobSlug: null };
  if (path === '/answer-keys') return { section: 'answer-keys', jobSlug: null };
  if (path === '/syllabus') return { section: 'syllabus', jobSlug: null };
  if (path === '/admissions') return { section: 'admissions', jobSlug: null };
  if (path === '/admin') return { section: 'admin', jobSlug: null };
  return { section: 'jobs', jobSlug: null };
}

function buildPayloadFromJsonSnapshot(raw: Record<string, unknown>): PortalPayload {
  const rawJobs = Array.isArray(raw.jobs) ? (raw.jobs as JobPosting[]) : [];
  const now = new Date();
  const activeJobs = rawJobs
    .filter((job) => !isJobExpired(job.lastDateToApply, now))
    .map((job) => ({
      ...job,
      applyOnlineLink: validateOfficialApplicationUrl(job.applyOnlineLink),
      officialNotificationPdf: validateOfficialRecruitmentUrl(
        job.officialNotificationPdf
      ),
    }));
  const expiredDiff = Math.max(0, rawJobs.length - activeJobs.length);
  const existingCron = (raw.cronStatus as PortalPayload['cronStatus'] | undefined) ?? {
    enabled: true,
    intervalHours: 1,
    lastRunAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : now.toISOString(),
    nextRunAt: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
    feedSources: [
      {
        id: 'feed-github-repo',
        name: 'GitHub Repo Jobs JSON Feed',
        authority: 'niteshuday/sarkari-job-result',
        feedType: 'Public JSON API',
        endpoint: GITHUB_FEED_URL,
        status: 'active',
      },
    ],
  };

  return {
    jobs: activeJobs,
    expiredJobsCount:
      (typeof raw.expiredJobsCount === 'number' ? raw.expiredJobsCount : 0) + expiredDiff,
    admitCards: Array.isArray(raw.admitCards) ? raw.admitCards : [],
    results: Array.isArray(raw.results) ? raw.results : [],
    answerKeys: Array.isArray(raw.answerKeys) ? raw.answerKeys : [],
    syllabus: Array.isArray(raw.syllabus) ? raw.syllabus : [],
    admissions: Array.isArray(raw.admissions) ? raw.admissions : [],
    categories: Array.isArray(raw.categories) ? raw.categories : [],
    syncLogs: Array.isArray(raw.syncLogs) ? raw.syncLogs : [],
    cronStatus: existingCron,
    subscriberCount: 0,
    customFeedUrl:
      typeof raw.customFeedUrl === 'string' ? raw.customFeedUrl : GITHUB_FEED_URL,
    adminCredentialHash:
      typeof raw.adminCredentialHash === 'string' && raw.adminCredentialHash.trim()
        ? raw.adminCredentialHash.trim()
        : null,
  };
}

export default function App() {
  const initialRoute = useMemo(() => parseInitialRoute(), []);

  const [portal, setPortal] = useState<PortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeSection, setActiveSection] = useState<PortalSection>(initialRoute.section);
  const [selectedJob, setSelectedJob] = useState<JobPosting | null>(null);
  const [pendingSlug, setPendingSlug] = useState<string | null>(initialRoute.jobSlug);

  // Admin Bearer token held strictly in React memory
  const [adminToken, setAdminToken] = useState<string | null>(null);

  // Dark / Light mode
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  // Visitor Bookmarks (no login required)
  const [bookmarkIds, setBookmarkIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(BOOKMARKS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [bookmarksOpen, setBookmarksOpen] = useState(false);

  const [filters, setFilters] = useState<JobFilterInput>({
    query: '',
    department: 'All',
    state: 'All',
    qualification: 'All',
    quickFilter: 'All',
    sortBy: 'latest',
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const alertSectionRef = useRef<HTMLDivElement | null>(null);

  const pushToast = useCallback((text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      window.localStorage.setItem(THEME_KEY, 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem(THEME_KEY, 'light');
    }
  }, [isDark]);

  // Persist bookmarks
  useEffect(() => {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarkIds));
  }, [bookmarkIds]);

  const loadStaticJsonFallback = useCallback(async (bustCache = false) => {
    const localStaticUrl = `${import.meta.env.BASE_URL}feeds/jobs.json${bustCache ? `?t=${Date.now()}` : ''}`;
    const remoteGitHubUrl = `${GITHUB_FEED_URL}${bustCache ? `?t=${Date.now()}` : ''}`;
    const candidates = [remoteGitHubUrl, localStaticUrl];

    for (const candidateUrl of candidates) {
      try {
        const res = await fetch(candidateUrl, { cache: 'no-store' });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok) continue;
        const text = await res.text();
        if (
          contentType.includes('application/json') ||
          text.trim().startsWith('{')
        ) {
          const parsed = JSON.parse(text) as Record<string, unknown>;
          return buildPayloadFromJsonSnapshot(parsed);
        }
      } catch {
        // Try next JSON source
      }
    }
    throw new Error('Unable to load recruitment notifications.');
  }, []);

  const fetchPortalData = useCallback(
    async (bustStaticCache = false) => {
      try {
        const res = await fetch('/api/portal');
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as PortalPayload;
          setPortal(data);
          setError('');
          return;
        }
        const fallbackData = await loadStaticJsonFallback(bustStaticCache);
        setPortal(fallbackData);
        setError('');
      } catch {
        try {
          const fallbackData = await loadStaticJsonFallback(bustStaticCache);
          setPortal(fallbackData);
          setError('');
        } catch {
          setError('Unable to load recruitment notifications. Please retry.');
        }
      } finally {
        setLoading(false);
      }
    },
    [loadStaticJsonFallback]
  );

  const applyStaticSnapshot = useCallback((raw: Record<string, unknown>) => {
    setPortal(buildPayloadFromJsonSnapshot(raw));
  }, []);

  useEffect(() => {
    fetchPortalData();
    // Automatically refresh open recruitment feeds every 5 minutes
    const intervalId = window.setInterval(() => {
      fetchPortalData();
    }, 5 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [fetchPortalData]);

  const handleRefreshSync = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/sync/refresh', { method: 'POST' });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        await fetchPortalData();
        pushToast(data.summary || 'Recruitment feeds refreshed.');
        return;
      }
      const refreshed = await loadStaticJsonFallback(true);
      setPortal(refreshed);
      pushToast(`Synced ${refreshed.jobs.length} open jobs from GitHub JSON feed.`);
    } catch {
      try {
        const refreshed = await loadStaticJsonFallback(true);
        setPortal(refreshed);
        pushToast(`Synced ${refreshed.jobs.length} open jobs from GitHub JSON feed.`);
      } catch {
        pushToast('Could not refresh feeds right now.');
      }
    } finally {
      setRefreshing(false);
    }
  }, [fetchPortalData, loadStaticJsonFallback, pushToast]);

  // Resolve initial /jobs/:slug URL if visited directly
  useEffect(() => {
    if (!portal || !pendingSlug) return;
    const match = portal.jobs.find((j) => j.slug === pendingSlug);
    if (match) {
      setSelectedJob(match);
    }
    setPendingSlug(null);
  }, [portal, pendingSlug]);

  // Sync browser history on popstate
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseInitialRoute();
      setActiveSection(parsed.section);
      if (parsed.jobSlug && portal) {
        setSelectedJob(portal.jobs.find((j) => j.slug === parsed.jobSlug) ?? null);
      } else {
        setSelectedJob(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [portal]);

  const navigateSection = useCallback((section: PortalSection) => {
    setActiveSection(section);
    setSelectedJob(null);
    const targetPath = withBasePath(section === 'jobs' ? '/' : `/${section}`);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  const openJobDetail = useCallback((job: JobPosting) => {
    setSelectedJob(job);
    const targetPath = withBasePath(`/jobs/${job.slug}`);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  const closeJobDetail = useCallback(() => {
    setSelectedJob(null);
    const targetPath = withBasePath(
      activeSection === 'jobs' ? '/' : `/${activeSection}`
    );
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, [activeSection]);

  const toggleBookmark = useCallback(
    (jobId: string) => {
      setBookmarkIds((prev) => {
        const exists = prev.includes(jobId);
        const next = exists ? prev.filter((id) => id !== jobId) : [jobId, ...prev];
        pushToast(exists ? 'Removed from Saved Jobs.' : 'Saved job to Bookmarks.');
        return next;
      });
    },
    [pushToast]
  );

  const departments = useMemo(() => {
    if (!portal) return [];
    return Array.from(new Set(portal.jobs.map((j) => j.departmentName))).sort();
  }, [portal]);

  const states = useMemo(() => {
    if (!portal) return [];
    const feedStates = portal.jobs
      .map((job) => job.state.trim())
      .filter((state) => state && !/^all india$/i.test(state));
    const otherStates = Array.from(
      new Set([...INDIAN_STATES_AND_UTS, ...feedStates])
    ).sort((a, b) => a.localeCompare(b));
    return ['India', ...otherStates];
  }, [portal]);

  const filteredJobs = useMemo(() => {
    if (!portal) return [];
    return filterJobs(portal.jobs, filters);
  }, [portal, filters]);

  const bookmarkedJobs = useMemo(() => {
    if (!portal) return [];
    return portal.jobs.filter((j) => bookmarkIds.includes(j.id));
  }, [portal, bookmarkIds]);

  const scrollToAlerts = () => {
    if (activeSection === 'admin') {
      navigateSection('jobs');
      setTimeout(() => {
        alertSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } else {
      alertSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="portal-canvas min-h-screen flex flex-col text-slate-900 dark:text-slate-100">
      <Header activeSection={activeSection} onNavigate={navigateSection} />

      <WorkspaceUtilityBar
        activeSection={activeSection}
        onNavigate={navigateSection}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        bookmarkCount={bookmarkedJobs.length}
        onOpenBookmarks={() => setBookmarksOpen(true)}
        onFocusAlerts={scrollToAlerts}
        onRefreshSync={handleRefreshSync}
        refreshing={refreshing}
      />

      {portal && (
        <LiveTicker
          jobs={portal.jobs}
          admitCards={portal.admitCards}
          results={portal.results}
          onSelectJob={openJobDetail}
          onNavigate={navigateSection}
        />
      )}

      <main className="flex-1">
        {loading ? (
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 py-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-blue-900 dark:text-amber-400" />
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Loading Bharat Sarkari Jobs Portal...
            </p>
          </div>
        ) : error || !portal ? (
          <div className="mx-auto max-w-xl px-4 py-16 text-center">
            <div className="glass-surface rounded-2xl p-8 space-y-4">
              <p className="text-sm font-medium text-rose-700 dark:text-rose-400">
                {error || 'Unexpected error loading data.'}
              </p>
              <button
                type="button"
                onClick={() => fetchPortalData(true)}
                className="rounded-xl bg-blue-950 px-4 py-2 text-xs font-semibold text-white dark:bg-amber-500 dark:text-slate-950 cursor-pointer"
              >
                Retry Loading
              </button>
            </div>
          </div>
        ) : activeSection === 'admin' ? (
          <div className="w-full mx-auto max-w-[1280px] px-4 sm:px-6 pt-5">
            <AdminPanel
              portal={portal}
              token={adminToken}
              isDark={isDark}
              onAuthToken={setAdminToken}
              onRefreshPortal={fetchPortalData}
              onApplyStaticSnapshot={applyStaticSnapshot}
              onToast={pushToast}
            />
          </div>
        ) : (
          <>
            {activeSection === 'jobs' && (
              <HeroSearchAndKpis
                filters={filters}
                onChangeFilters={setFilters}
                departments={departments}
                states={states}
                counts={{
                  jobs: portal.jobs.length,
                  admitCards: portal.admitCards.length,
                  results: portal.results.length,
                  answerKeys: portal.answerKeys.length,
                }}
                onNavigate={navigateSection}
                filteredCount={filteredJobs.length}
              />
            )}

            <div className="w-full mx-auto max-w-[1280px] px-4 sm:px-6 pt-5 grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
              {/* Primary Content Column */}
              <div className="lg:col-span-8 space-y-6">
                {activeSection === 'jobs' && (
                  <>
                    <section aria-label="Latest Government Jobs" className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <Briefcase
                            className="h-5 w-5 text-blue-900 dark:text-amber-400"
                            aria-hidden="true"
                          />
                          <span>Latest Government Jobs</span>
                        </h2>
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 font-mono-tabular">
                          Showing {filteredJobs.length} of {portal.jobs.length} notifications
                        </span>
                      </div>

                      {filteredJobs.length === 0 ? (
                        <div className="glass-surface rounded-2xl p-10 text-center space-y-3">
                          <p className="font-display text-base font-semibold text-slate-800 dark:text-slate-100">
                            No matching government jobs found
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Try clearing a filter or searching by department name like SSC, RRB, UPSC, or IBPS.
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              setFilters({
                                query: '',
                                department: 'All',
                                state: 'All',
                                qualification: 'All',
                                quickFilter: 'All',
                                sortBy: 'latest',
                              })
                            }
                            className="rounded-xl bg-blue-950 px-4 py-2 text-xs font-semibold text-white dark:bg-amber-500 dark:text-slate-950 cursor-pointer"
                          >
                            Show All Jobs
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-4" data-testid="jobs-list">
                          {filteredJobs.map((job) => (
                            <JobCard
                              key={job.id}
                              job={job}
                              isBookmarked={bookmarkIds.includes(job.id)}
                              onToggleBookmark={toggleBookmark}
                              onOpenDetail={openJobDetail}
                            />
                          ))}
                        </div>
                      )}
                    </section>

                    <VacancyCharts jobs={portal.jobs} isDark={isDark} />
                  </>
                )}

                {activeSection === 'admit-cards' && (
                  <AdmitCardsSection items={portal.admitCards} />
                )}
                {activeSection === 'results' && (
                  <ResultsSection items={portal.results} />
                )}
                {activeSection === 'answer-keys' && (
                  <AnswerKeysSection items={portal.answerKeys} />
                )}
                {activeSection === 'syllabus' && (
                  <SyllabusSection items={portal.syllabus} />
                )}
                {activeSection === 'admissions' && (
                  <AdmissionsSection items={portal.admissions} />
                )}
              </div>

              {/* Right Sidebar Column */}
              <div className="lg:col-span-4">
                <SidebarWidgets
                  jobs={portal.jobs}
                  onSelectJob={openJobDetail}
                  alertSectionRef={alertSectionRef}
                  subscriberCount={portal.subscriberCount}
                  onSubscribed={(newCount, message) => {
                    setPortal((prev) =>
                      prev ? { ...prev, subscriberCount: newCount } : prev
                    );
                    pushToast(message);
                  }}
                  onToast={pushToast}
                />
              </div>
            </div>
          </>
        )}
      </main>

      <Footer onNavigate={navigateSection} />

      <JobDetailModal
        job={selectedJob}
        isBookmarked={selectedJob ? bookmarkIds.includes(selectedJob.id) : false}
        onToggleBookmark={toggleBookmark}
        onClose={closeJobDetail}
        onToast={pushToast}
      />

      <BookmarksDrawer
        open={bookmarksOpen}
        bookmarkedJobs={bookmarkedJobs}
        onClose={() => setBookmarksOpen(false)}
        onOpenJob={openJobDetail}
        onRemoveBookmark={toggleBookmark}
        onClearAll={() => {
          setBookmarkIds([]);
          pushToast('Cleared all saved bookmarks.');
        }}
      />

      <ToastHost
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((item) => item.id !== id))
        }
      />
    </div>
  );
}
