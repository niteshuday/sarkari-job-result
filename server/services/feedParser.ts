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
    .replace(/&#39;/g, "'")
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

/**
 * Parses RSS 2.0 or Atom XML feeds into structured JobPosting entries.
 */
export function parseRssOrAtomFeed(
  xmlText: string,
  authority: string,
  defaultCategory: string,
  now: Date = new Date()
): JobPosting[] {
  const items: JobPosting[] = [];
  const itemMatches = xmlText.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];

  for (const block of itemMatches.slice(0, 15)) {
    const title = extractTag(block, 'title');
    if (!title || title.length < 6) continue;

    const rawLink = extractAtomLink(block);
    const safeLink = validateSafeHttpUrl(rawLink);
    if (safeLink === '#') continue;

    const description =
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      `${authority} official recruitment / examination notice.`;

    const pubRaw =
      extractTag(block, 'pubDate') ||
      extractTag(block, 'updated') ||
      extractTag(block, 'published');
    const pubDate = pubRaw && !Number.isNaN(Date.parse(pubRaw))
      ? new Date(pubRaw)
      : now;

    // Default closing date 30 days from publication if feed item doesn't include explicit deadline
    const defaultLastDate = new Date(pubDate.getTime() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const slug = slugifyJobTitle(title, authority.split(' ')[0] || 'GOV');

    items.push({
      id: `rss-${slug.slice(0, 48)}`,
      slug,
      title: title.slice(0, 220),
      departmentName: authority,
      advtNumber: `FEED/${pubDate.getUTCFullYear()}/${slug.slice(0, 8).toUpperCase()}`,
      applicationStartDate: pubDate.toISOString().slice(0, 10),
      lastDateToApply: defaultLastDate,
      examDate: 'As per Official Notice',
      salaryDetails: 'As per Government Pay Matrix',
      totalVacancies: 100,
      jobLocation: 'All India',
      state: 'All India',
      officialNotificationPdf: safeLink,
      applyOnlineLink: safeLink,
      category: defaultCategory,
      qualifications: ['Graduates', defaultCategory],
      ageLimit: {
        minAge: 18,
        maxAge: 30,
        relaxationScSt: '5 Years',
        relaxationObc: '3 Years',
        relaxationPwd: '10 Years (As per Government Rules)',
      },
      shortDescription: description.slice(0, 450),
      sourcePortal: `${authority} Live RSS`,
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
