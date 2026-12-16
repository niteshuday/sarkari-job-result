import type { JobFilterInput, JobPosting } from './types';

export interface CountdownInfo {
  status: 'active' | 'closing_soon' | 'expired';
  daysLeft: number;
  hoursLeft: number;
  label: string;
}

/**
 * Generates an SEO-friendly URL slug from job title and advertisement number.
 */
export function slugifyJobTitle(title: string, advtNumber = ''): string {
  const raw = `${title} ${advtNumber}`.trim().toLowerCase();
  const cleaned = raw
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return cleaned || 'govt-job-notification';
}

/**
 * Computes whether a job posting should display the "NEW" badge (added within windowDays).
 */
export function isJobNew(
  createdAtIso: string,
  now: Date = new Date(),
  windowDays = 7
): boolean {
  const createdMs = Date.parse(createdAtIso);
  if (Number.isNaN(createdMs)) return false;
  const diffMs = now.getTime() - createdMs;
  if (diffMs < 0) return true;
  return diffMs <= windowDays * 24 * 60 * 60 * 1000;
}

/**
 * Checks whether a job's last date to apply (end of day 23:59:59 local/UTC) has passed.
 */
export function isJobExpired(lastDateStr: string, now: Date = new Date()): boolean {
  const parsed = Date.parse(`${lastDateStr}T23:59:59Z`);
  if (Number.isNaN(parsed)) return false;
  return parsed < now.getTime();
}

/**
 * Calculates human-readable expiry countdown for a job posting.
 */
export function calculateExpiryCountdown(
  lastDateStr: string,
  now: Date = new Date()
): CountdownInfo {
  const deadlineMs = Date.parse(`${lastDateStr}T23:59:59Z`);
  if (Number.isNaN(deadlineMs)) {
    return { status: 'active', daysLeft: 0, hoursLeft: 0, label: 'Open' };
  }
  const diffMs = deadlineMs - now.getTime();
  if (diffMs <= 0) {
    return { status: 'expired', daysLeft: 0, hoursLeft: 0, label: 'Expired' };
  }
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const daysLeft = Math.floor(totalHours / 24);
  const hoursLeft = totalHours % 24;

  if (daysLeft === 0) {
    return {
      status: 'closing_soon',
      daysLeft: 0,
      hoursLeft,
      label: hoursLeft <= 1 ? 'Closes in < 1h' : `Closes in ${hoursLeft}h`,
    };
  }
  if (daysLeft <= 5) {
    return {
      status: 'closing_soon',
      daysLeft,
      hoursLeft,
      label: `${daysLeft}d ${hoursLeft}h left`,
    };
  }
  return {
    status: 'active',
    daysLeft,
    hoursLeft,
    label: `${daysLeft} days left`,
  };
}

/**
 * Filters and sorts government jobs by search query, department, state, qualification, and preset filter chip.
 */
export function filterJobs(jobs: JobPosting[], filters: JobFilterInput): JobPosting[] {
  const q = filters.query.trim().toLowerCase();
  const dept = filters.department.trim().toLowerCase();
  const state = filters.state.trim().toLowerCase();
  const qual = filters.qualification.trim().toLowerCase();
  const quick = filters.quickFilter;

  const filtered = jobs.filter((job) => {
    if (q) {
      const haystack = [
        job.title,
        job.departmentName,
        job.advtNumber,
        job.jobLocation,
        job.state,
        job.category,
        ...job.qualifications,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    if (dept && dept !== 'all') {
      if (!job.departmentName.toLowerCase().includes(dept) && job.category.toLowerCase() !== dept) {
        return false;
      }
    }

    if (state && state !== 'all') {
      const jobState = job.state.toLowerCase();
      const jobLoc = job.jobLocation.toLowerCase();
      const matchesIndia =
        state === 'india' && (jobState.includes('india') || jobLoc.includes('india'));
      if (!matchesIndia && jobState !== state && !jobLoc.includes(state)) {
        return false;
      }
    }

    if (qual && qual !== 'all') {
      const matchesQual = job.qualifications.some((item) =>
        item.toLowerCase().includes(qual)
      );
      if (!matchesQual) return false;
    }

    if (quick && quick !== 'All') {
      const quickLower = quick.toLowerCase();
      const matchesCategory = job.category.toLowerCase() === quickLower;
      const matchesQual = job.qualifications.some(
        (item) => item.toLowerCase() === quickLower
      );
      if (!matchesCategory && !matchesQual) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (filters.sortBy === 'vacancies') {
      return b.totalVacancies - a.totalVacancies;
    }
    if (filters.sortBy === 'closing_soon') {
      return Date.parse(a.lastDateToApply) - Date.parse(b.lastDateToApply);
    }
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

/**
 * Validates that a URL uses http: or https: and blocks javascript:/data: injection.
 */
export function validateSafeHttpUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '#';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

export function isOfficialRecruitmentUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    const officialSuffixes = ['.gov.in', '.nic.in', '.gov', '.mil.in'];
    const officialDomains = [
      'cdac.in',
      'ibps.in',
      'sbi.co.in',
      'rbi.org.in',
      'nta.ac.in',
      'isro.gov',
      'drdo.gov',
    ];
    return (
      officialSuffixes.some((suffix) => host.endsWith(suffix)) ||
      officialDomains.some((domain) => host === domain || host.endsWith(`.${domain}`))
    );
  } catch {
    return false;
  }
}

export function isOfficialApplicationUrl(rawUrl: string): boolean {
  if (!isOfficialRecruitmentUrl(rawUrl)) return false;
  const url = new URL(rawUrl);
  return url.pathname !== '/' || Boolean(url.search);
}

export function validateOfficialRecruitmentUrl(rawUrl: string): string {
  if (!isOfficialRecruitmentUrl(rawUrl)) return '#';
  return validateSafeHttpUrl(rawUrl);
}

export function validateOfficialApplicationUrl(rawUrl: string): string {
  if (!isOfficialApplicationUrl(rawUrl)) return '#';
  return validateSafeHttpUrl(rawUrl);
}

/**
 * Generates an XML sitemap string for active jobs and core portal routes.
 */
export function generateSitemapXml(baseUrl: string, jobs: JobPosting[]): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const staticRoutes = [
    '',
    '/admit-cards',
    '/results',
    '/answer-keys',
    '/syllabus',
    '/admissions',
  ];

  const escapeXml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const urls = [
    ...staticRoutes.map(
      (route) =>
        `  <url>\n    <loc>${escapeXml(`${cleanBase}${route || '/'}`)}</loc>\n    <changefreq>daily</changefreq>\n    <priority>${route === '' ? '1.0' : '0.8'}</priority>\n  </url>`
    ),
    ...jobs.map(
      (job) =>
        `  <url>\n    <loc>${escapeXml(`${cleanBase}/jobs/${job.slug}`)}</loc>\n    <lastmod>${escapeXml(job.createdAt.slice(0, 10))}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`
    ),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
