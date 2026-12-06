import {
  Award,
  Briefcase,
  FileCheck,
  IdCard,
  RotateCcw,
  Search,
} from 'lucide-react';
import type { JobFilterInput, QualificationFilter } from '../../shared/types';
import type { PortalSection } from './Header';

interface HeroSearchAndKpisProps {
  filters: JobFilterInput;
  onChangeFilters: (next: JobFilterInput) => void;
  departments: string[];
  states: string[];
  counts: {
    jobs: number;
    admitCards: number;
    results: number;
    answerKeys: number;
  };
  onNavigate: (section: PortalSection) => void;
  filteredCount: number;
}

const PRESET_FILTERS: QualificationFilter[] = [
  'All',
  '10th Pass Jobs',
  '12th Pass Jobs',
  'Graduates',
  'Engineers',
  'Diploma Holders',
  'Railway Jobs',
  'Banking Jobs',
  'Police Jobs',
  'Defence Jobs',
  'SSC Jobs',
  'UPSC Jobs',
  'State Government Jobs',
];

const QUALIFICATION_OPTIONS = [
  'All',
  '10th Pass Jobs',
  '12th Pass Jobs',
  'Graduates',
  'Engineers',
  'Diploma Holders',
];

export function HeroSearchAndKpis({
  filters,
  onChangeFilters,
  departments,
  states,
  counts,
  onNavigate,
  filteredCount,
}: HeroSearchAndKpisProps) {
  const hasActiveFilter =
    filters.query !== '' ||
    filters.department !== 'All' ||
    filters.state !== 'All' ||
    filters.qualification !== 'All' ||
    filters.quickFilter !== 'All';

  const resetAll = () => {
    onChangeFilters({
      query: '',
      department: 'All',
      state: 'All',
      qualification: 'All',
      quickFilter: 'All',
      sortBy: 'latest',
    });
  };

  return (
    <section className="w-full mx-auto max-w-[1280px] px-4 sm:px-6 pt-5 pb-2 space-y-5">
      {/* Main Hero & Advanced Search Glass Card */}
      <div className="glass-surface rounded-2xl p-6 sm:p-8">
        <div className="max-w-3xl space-y-2.5">
          <p className="text-xs font-semibold tracking-wide text-blue-900 dark:text-amber-400">
            Central &amp; State Recruitment Gateway
          </p>
          <h1
            className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Find Verified Government Jobs, Admit Cards &amp; Exam Results
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
            Real-time recruitment notifications across SSC, UPSC, Railway, Banking,
            Defence, and State PSC portals with age-limit breakdowns and deadline countdowns.
          </p>
        </div>

        {/* Advanced Search Grid */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4 relative">
            <label htmlFor="job-search-input" className="sr-only">
              Search by job name or advertisement number
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="job-search-input"
              type="search"
              value={filters.query}
              onChange={(e) =>
                onChangeFilters({ ...filters, query: e.target.value })
              }
              placeholder="Search job title, department, or advt no..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-800 dark:focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="dept-filter" className="sr-only">
              Filter by department
            </label>
            <select
              id="dept-filter"
              value={filters.department}
              onChange={(e) =>
                onChangeFilters({ ...filters, department: e.target.value })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:border-blue-800 dark:focus:border-amber-400 focus:outline-none"
            >
              <option value="All">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="state-filter" className="sr-only">
              Filter by state
            </label>
            <select
              id="state-filter"
              value={filters.state}
              onChange={(e) =>
                onChangeFilters({ ...filters, state: e.target.value })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:border-blue-800 dark:focus:border-amber-400 focus:outline-none"
            >
              <option value="All">All States</option>
              {states.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="qual-filter" className="sr-only">
              Filter by qualification
            </label>
            <select
              id="qual-filter"
              value={filters.qualification}
              onChange={(e) =>
                onChangeFilters({ ...filters, qualification: e.target.value })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:border-blue-800 dark:focus:border-amber-400 focus:outline-none"
            >
              {QUALIFICATION_OPTIONS.map((q) => (
                <option key={q} value={q}>
                  {q === 'All' ? 'All Qualifications' : q}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="sort-filter" className="sr-only">
              Sort jobs
            </label>
            <select
              id="sort-filter"
              value={filters.sortBy}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  sortBy: e.target.value as JobFilterInput['sortBy'],
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:border-blue-800 dark:focus:border-amber-400 focus:outline-none"
            >
              <option value="latest">Sort: Latest Added</option>
              <option value="closing_soon">Sort: Closing Soon</option>
              <option value="vacancies">Sort: Most Vacancies</option>
            </select>
          </div>
        </div>

        {/* Interactive Segmented Category & Qualification Filter Buttons */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {PRESET_FILTERS.map((preset) => {
            const active = filters.quickFilter === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() =>
                  onChangeFilters({ ...filters, quickFilter: preset })
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-blue-950 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                    : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200/90 dark:bg-slate-800/90 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {preset}
              </button>
            );
          })}

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset ({filteredCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Dashboard KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('jobs')}
          className="glass-surface group rounded-2xl p-5 text-left transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Latest Jobs
            </span>
            <Briefcase
              className="h-4 w-4 text-blue-900 dark:text-amber-400"
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {counts.jobs}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Active notifications
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('admit-cards')}
          className="glass-surface group rounded-2xl p-5 text-left transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Admit Cards
            </span>
            <IdCard
              className="h-4 w-4 text-emerald-700 dark:text-emerald-400"
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {counts.admitCards}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ready to download
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('results')}
          className="glass-surface group rounded-2xl p-5 text-left transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Exam Results
            </span>
            <Award
              className="h-4 w-4 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {counts.results}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Merit lists &amp; scorecards
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('answer-keys')}
          className="glass-surface group rounded-2xl p-5 text-left transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Answer Keys
            </span>
            <FileCheck
              className="h-4 w-4 text-teal-700 dark:text-teal-400"
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {counts.answerKeys}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Official response keys
          </p>
        </button>
      </div>
    </section>
  );
}
