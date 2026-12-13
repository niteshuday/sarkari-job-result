import { Download, ExternalLink, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { validateOfficialRecruitmentUrl } from '../../shared/portalLogic';
import type {
  AdmissionItem,
  AdmitCardItem,
  AnswerKeyItem,
  ResultItem,
  SyllabusItem,
} from '../../shared/types';

interface AdmitCardsViewProps {
  items: AdmitCardItem[];
}

export function AdmitCardsSection({ items }: AdmitCardsViewProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.examName.toLowerCase().includes(q) ||
        i.organization.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
    );
  }, [items, query]);

  return (
    <section className="glass-surface rounded-2xl p-6 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Admit Cards &amp; Call Letters
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Search and download official examination hall tickets and city intimation slips.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <label htmlFor="admit-search" className="sr-only">
            Search admit cards by exam name
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="admit-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search admit card by exam name..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 pl-9 pr-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-800 dark:focus:border-amber-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <th className="py-3 pr-4">Exam Name</th>
              <th className="py-3 px-4">Organization</th>
              <th className="py-3 px-4">Exam Date</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 pl-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                  No admit cards matched your search.
                </td>
              </tr>
            ) : (
              filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3.5 pr-4 font-medium text-slate-900 dark:text-white">
                    {item.examName}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                    {item.organization}
                  </td>
                  <td className="py-3.5 px-4 font-mono-tabular text-xs text-slate-700 dark:text-slate-300">
                    {item.examDate}
                  </td>
                  <td className="py-3.5 px-4 text-xs font-semibold">
                    <span
                      className={
                        item.status === 'available'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }
                    >
                      {item.status === 'available' ? 'Released' : 'Upcoming'}
                    </span>
                  </td>
                  <td className="py-3.5 pl-4 text-right">
                    <a
                      href={validateOfficialRecruitmentUrl(item.downloadUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download</span>
                    </a>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ResultsSection({ items }: { items: ResultItem[] }) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.examName.toLowerCase().includes(q) ||
        i.organization.toLowerCase().includes(q) ||
        i.resultType.toLowerCase().includes(q)
    );
  }, [items, query]);

  return (
    <section className="glass-surface rounded-2xl p-6 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Latest Examination Results
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Merit lists, normalized scorecards, and category-wise cut-off PDFs.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <label htmlFor="result-search" className="sr-only">
            Search results
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="result-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search results by exam..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 pl-9 pr-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-800 dark:focus:border-amber-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <th className="py-3 pr-4">Exam Result</th>
              <th className="py-3 px-4">Conducting Body</th>
              <th className="py-3 px-4">Type &amp; Cut-off Notes</th>
              <th className="py-3 px-4">Declared On</th>
              <th className="py-3 pl-4 text-right">Download</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {filtered.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="py-3.5 pr-4 font-medium text-slate-900 dark:text-white">
                  {item.examName}
                </td>
                <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                  {item.organization}
                </td>
                <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-medium text-slate-800 dark:text-slate-100">
                    {item.resultType}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{item.cutoffNotes}</span>
                </td>
                <td className="py-3.5 px-4 font-mono-tabular text-xs text-slate-700 dark:text-slate-300">
                  {item.resultDate}
                </td>
                <td className="py-3.5 pl-4 text-right">
                  <a
                    href={validateOfficialRecruitmentUrl(item.downloadUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Result PDF</span>
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function AnswerKeysSection({ items }: { items: AnswerKeyItem[] }) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.examName.toLowerCase().includes(q) ||
        i.organization.toLowerCase().includes(q)
    );
  }, [items, query]);

  return (
    <section className="glass-surface rounded-2xl p-6 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Official Answer Keys
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Provisional and final response sheets with objection submission deadlines.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <label htmlFor="answerkey-search" className="sr-only">
            Search answer keys
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="answerkey-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search answer keys..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 pl-9 pr-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-800 dark:focus:border-amber-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <th className="py-3 pr-4">Exam Title</th>
              <th className="py-3 px-4">Organization</th>
              <th className="py-3 px-4">Exam Date</th>
              <th className="py-3 px-4">Objection Deadline</th>
              <th className="py-3 pl-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {filtered.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="py-3.5 pr-4 font-medium text-slate-900 dark:text-white">
                  {item.examName}
                </td>
                <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                  {item.organization}
                </td>
                <td className="py-3.5 px-4 font-mono-tabular text-xs text-slate-700 dark:text-slate-300">
                  {item.examDate}
                </td>
                <td className="py-3.5 px-4 font-mono-tabular text-xs text-amber-700 dark:text-amber-400 font-semibold">
                  {item.objectionLastDate}
                </td>
                <td className="py-3.5 pl-4 text-right">
                  <a
                    href={validateOfficialRecruitmentUrl(item.downloadUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Key</span>
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function SyllabusSection({ items }: { items: SyllabusItem[] }) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.examName.toLowerCase().includes(q) ||
        i.organization.toLowerCase().includes(q) ||
        i.subjectsSummary.toLowerCase().includes(q)
    );
  }, [items, query]);

  return (
    <section className="glass-surface rounded-2xl p-6 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Exam-Wise Syllabus &amp; Pattern
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Updated subject breakdowns, marking schemes, and downloadable syllabus PDFs.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <label htmlFor="syllabus-search" className="sr-only">
            Search syllabus
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="syllabus-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search syllabus by exam..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 pl-9 pr-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-800 dark:focus:border-amber-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {filtered.map((item) => (
          <article
            key={item.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{item.organization}</span>
                <span className="font-mono-tabular">Updated {item.updatedYear}</span>
              </div>
              <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                {item.examName}
              </h3>
              <p className="mt-2 text-xs font-medium text-blue-900 dark:text-amber-400">
                Pattern: {item.examPattern}
              </p>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {item.subjectsSummary}
              </p>
            </div>
            <div>
              <a
                href={validateOfficialRecruitmentUrl(item.pdfUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Syllabus PDF</span>
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function AdmissionsSection({ items }: { items: AdmissionItem[] }) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.programName.toLowerCase().includes(q) ||
        i.conductingBody.toLowerCase().includes(q) ||
        i.admissionLevel.toLowerCase().includes(q)
    );
  }, [items, query]);

  return (
    <section className="glass-surface rounded-2xl p-6 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            College &amp; Entrance Exam Admissions
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            National and state university entrance tests, polytechnic diplomas, and UG/PG forms.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <label htmlFor="admission-search" className="sr-only">
            Search admissions
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="admission-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search entrance exam or university..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 pl-9 pr-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-800 dark:focus:border-amber-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {filtered.map((item) => (
          <article
            key={item.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{item.conductingBody}</span>
                <span className="font-mono-tabular font-semibold text-rose-700 dark:text-rose-400">
                  Last Date: {item.lastDate}
                </span>
              </div>
              <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                {item.programName}
              </h3>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Level:
                </span>{' '}
                {item.admissionLevel}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Eligibility:
                </span>{' '}
                {item.eligibility}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={validateOfficialRecruitmentUrl(item.applyUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
              >
                <span>Apply Online</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href={validateOfficialRecruitmentUrl(item.brochurePdfUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span>Information Brochure</span>
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
