import net from 'net';
import { slugifyJobTitle, validateSafeHttpUrl } from '../../shared/portalLogic';
import type { AdmitCardItem, JobPosting, ResultItem } from '../../shared/types';

function isPrivateOrLocalIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  const normalized = ip.toLowerCase();
  return (
    normalized === '::1' ||
    normalized.startsWith('fe80:') ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd')
  );
}

/**
 * Validates that an external feed URL uses HTTPS and does not target local/private/metadata networks (SSRF guard).
 */
export function validatePublicFeedUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return null;
    }
    if (net.isIP(host) && isPrivateOrLocalIp(host)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;|&#8211;/g, '-')
    .replace(/&mdash;|&#8212;/g, '—')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(regex);
  return match ? decodeXmlEntities(match[1]) : '';
}

function extractAtomLink(block: string): string {
  const hrefMatch = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i);
  if (hrefMatch?.[1]) return hrefMatch[1].trim();
  return extractTag(block, 'link');
}

const RECRUITMENT_KEYWORDS_RE =
  /\b(recruitment|vacancy|vacancies|notification|apply online|apprentice|bharti|constable|sub[- ]inspector|officer|clerk|cgl|chsl|mts|ntpc|alp|group d|gd|upsc|ssc|rrb|ibps|sbi|rbi|drdo|isro|afcat|agniveer|psc|posts?|hiring|exam|admit)\b/i;

const NON_JOB_NOISE_RE =
  /\b(stock|share price|sensex|nifty|cricket|ipl|movie|horoscope|weather|accident|murder|arrested|bail)\b/i;

export function isRecruitmentFeedItem(title: string, description = ''): boolean {
  const combined = `${title} ${description}`;
  if (NON_JOB_NOISE_RE.test(combined)) return false;
  return RECRUITMENT_KEYWORDS_RE.test(combined);
}

function extractVacancyCount(text: string): number {
  const match = text.match(/\b(\d{1,3}(?:,\d{3})+|\d{2,6})\s+(?:posts?|vacancies|openings?|seats?)\b/i);
  if (!match?.[1]) return 100;
  const num = Number.parseInt(match[1].replace(/,/g, ''), 10);
  return Number.isFinite(num) && num >= 1 && num <= 500_000 ? num : 100;
}

function inferCategoryAndQualifications(
  text: string,
  fallbackCategory: string
): { category: string; qualifications: string[] } {
  const lower = text.toLowerCase();
  let category = fallbackCategory;

  if (/\bssc\b|staff selection/.test(lower)) category = 'SSC Jobs';
  else if (/\bupsc\b|union public service/.test(lower)) category = 'UPSC Jobs';
  else if (/\brrb\b|\brrc\b|railway/.test(lower)) category = 'Railway Jobs';
  else if (/\bibps\b|\bsbi\b|\brbi\b|bank(ing)?\b|nabard/.test(lower)) category = 'Banking Jobs';
  else if (/police|constable|sub[- ]inspector|capf|bsf|crpf|cisf/.test(lower)) category = 'Police Jobs';
  else if (/army|navy|air force|afcat|agniveer|defence|drdo/.test(lower)) category = 'Defence Jobs';
  else if (/\bisro\b|engineer|b\.?tech|gate|psu/.test(lower)) category = 'Engineers';

  const quals = new Set<string>([category]);
  if (/10th|matric/.test(lower)) quals.add('10th Pass Jobs');
  if (/12th|10\+2|intermediate/.test(lower)) quals.add('12th Pass Jobs');
  if (/diploma|iti|polytechnic/.test(lower)) quals.add('Diploma Holders');
  if (/engineer|b\.?tech|b\.?e\b/.test(lower)) quals.add('Engineers');
  if (quals.size === 1 || /graduate|degree|bachelor/.test(lower)) {
    quals.add('Graduates');
  }

  return { category, qualifications: Array.from(quals) };
}

function simpleHash8(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export interface RssParseOptions {
  filterRecruitmentOnly?: boolean;
  maxAgeDays?: number;
  maxItems?: number;
}

/**
 * Parses RSS 2.0 or Atom XML feeds into structured JobPosting entries.
 */
export function parseRssOrAtomFeed(
  xmlText: string,
  authority: string,
  defaultCategory: string,
  now: Date = new Date(),
  options: RssParseOptions = {}
): JobPosting[] {
  const items: JobPosting[] = [];
  const itemMatches = xmlText.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];
  const maxItems = options.maxItems ?? 15;
  const maxAgeMs = (options.maxAgeDays ?? 30) * 24 * 60 * 60 * 1000;

  for (const block of itemMatches.slice(0, maxItems)) {
    let title = extractTag(block, 'title');
    if (!title || title.length < 6) continue;

    const sourceTag = extractTag(block, 'source');
    if (sourceTag && title.endsWith(` - ${sourceTag}`)) {
      title = title.slice(0, -(` - ${sourceTag}`.length)).trim();
    }

    const rawLink = extractAtomLink(block);
    const safeLink = validateSafeHttpUrl(rawLink);
    if (safeLink === '#') continue;

    const description =
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      `${authority} official recruitment / examination notice.`;

    if (options.filterRecruitmentOnly && !isRecruitmentFeedItem(title, description)) {
      continue;
    }

    const pubRaw =
      extractTag(block, 'pubDate') ||
      extractTag(block, 'updated') ||
      extractTag(block, 'published');
    const pubDate = pubRaw && !Number.isNaN(Date.parse(pubRaw))
      ? new Date(pubRaw)
      : now;

    if (now.getTime() - pubDate.getTime() > maxAgeMs) {
      continue;
    }

    // Default closing date 30 days from publication if feed item doesn't include explicit deadline
    const defaultLastDate = new Date(pubDate.getTime() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const slug = slugifyJobTitle(title, authority.split(' ')[0] || 'GOV');
    const { category, qualifications } = inferCategoryAndQualifications(
      `${title} ${description}`,
      defaultCategory
    );
    const totalVacancies = extractVacancyCount(`${title} ${description}`);
    const deptLabel = sourceTag || authority;

    items.push({
      id: `rss-${slug.slice(0, 48)}`,
      slug,
      title: title.slice(0, 220),
      departmentName: deptLabel,
      advtNumber: `FEED/${pubDate.getUTCFullYear()}/${simpleHash8(slug)}`,
      applicationStartDate: pubDate.toISOString().slice(0, 10),
      lastDateToApply: defaultLastDate,
      examDate: 'As per Official Notice',
      salaryDetails: 'As per Government Pay Matrix',
      totalVacancies,
      jobLocation: 'All India',
      state: 'All India',
      officialNotificationPdf: safeLink,
      applyOnlineLink: safeLink,
      category,
      qualifications,
      ageLimit: {
        minAge: 18,
        maxAge: 30,
        relaxationScSt: '5 Years',
        relaxationObc: '3 Years',
        relaxationPwd: '10 Years (As per Government Rules)',
      },
      shortDescription: description.slice(0, 450),
      sourcePortal: `${deptLabel} Live RSS`,
      isTrending: false,
      createdAt: pubDate.toISOString(),
    });
  }

  return items;
}

export interface JsonFeedPayload {
  jobs?: Partial<JobPosting>[];
  admitCards?: Partial<AdmitCardItem>[];
  results?: Partial<ResultItem>[];
}

/**
 * Parses a JSON job feed (e.g. hosted on GitHub raw URL or public API) into validated JobPosting objects.
 */
export function parseJsonJobsFeed(
  payload: unknown,
  sourceName = 'GitHub / JSON Feed',
  now: Date = new Date()
): JobPosting[] {
  const rawList: Partial<JobPosting>[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as JsonFeedPayload).jobs)
      ? ((payload as JsonFeedPayload).jobs ?? [])
      : [];

  const parsed: JobPosting[] = [];
  for (const raw of rawList) {
    if (!raw || typeof raw.title !== 'string' || !raw.title.trim()) continue;
    const title = raw.title.trim().slice(0, 240);
    const departmentName =
      typeof raw.departmentName === 'string' && raw.departmentName.trim()
        ? raw.departmentName.trim()
        : 'Government Recruitment Board';
    const advtNumber =
      typeof raw.advtNumber === 'string' && raw.advtNumber.trim()
        ? raw.advtNumber.trim()
        : `JSON/${now.getUTCFullYear()}`;
    const lastDateToApply =
      typeof raw.lastDateToApply === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastDateToApply)
        ? raw.lastDateToApply
        : new Date(now.getTime() + 25 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const slug = raw.slug?.trim() || slugifyJobTitle(title, advtNumber);

    parsed.push({
      id: raw.id?.trim() || `json-${slug.slice(0, 40)}`,
      slug,
      title,
      departmentName,
      advtNumber,
      applicationStartDate:
        typeof raw.applicationStartDate === 'string' && raw.applicationStartDate
          ? raw.applicationStartDate
          : now.toISOString().slice(0, 10),
      lastDateToApply,
      examDate: raw.examDate?.trim() || 'To Be Notified',
      salaryDetails: raw.salaryDetails?.trim() || 'As per Government Pay Matrix',
      totalVacancies: Math.max(1, Number(raw.totalVacancies) || 1),
      jobLocation: raw.jobLocation?.trim() || 'All India',
      state: raw.state?.trim() || 'All India',
      officialNotificationPdf: validateSafeHttpUrl(
        raw.officialNotificationPdf || 'https://www.ncs.gov.in/'
      ),
      applyOnlineLink: validateSafeHttpUrl(
        raw.applyOnlineLink || 'https://www.ncs.gov.in/'
      ),
      category: raw.category?.trim() || 'State Government Jobs',
      qualifications:
        Array.isArray(raw.qualifications) && raw.qualifications.length > 0
          ? raw.qualifications.filter((q): q is string => typeof q === 'string')
          : ['Graduates'],
      ageLimit: {
        minAge: Number(raw.ageLimit?.minAge) || 18,
        maxAge: Number(raw.ageLimit?.maxAge) || 30,
        relaxationScSt: raw.ageLimit?.relaxationScSt || '5 Years',
        relaxationObc: raw.ageLimit?.relaxationObc || '3 Years',
        relaxationPwd:
          raw.ageLimit?.relaxationPwd || '10 Years (As per Government Rules)',
      },
      shortDescription:
        raw.shortDescription?.trim() || `${title} — ${departmentName}.`,
      sourcePortal: raw.sourcePortal?.trim() || sourceName,
      isTrending: Boolean(raw.isTrending),
      createdAt: raw.createdAt || now.toISOString(),
    });
  }
  return parsed;
}
