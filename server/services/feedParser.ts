import net from 'net';
import {
  isOfficialApplicationUrl,
  isOfficialRecruitmentUrl,
  slugifyJobTitle,
  validateSafeHttpUrl,
} from '../../shared/portalLogic';
import type {
  AdmitCardItem,
  AnswerKeyItem,
  JobPosting,
  ResultItem,
} from '../../shared/types';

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
  /\b(recruitment|vacancy|vacancies|notification|apply online|apprentice|bharti|constable|sub[- ]inspector|officer|clerk|cgl|chsl|mts|ntpc|alp|group d|gd|upsc|ssc|rrb|ibps|sbi|rbi|drdo|isro|afcat|agniveer|psc|posts?|hiring|exam|admit|hall ticket|answer key|response sheet|result|merit list|scorecard)\b/i;

const NON_JOB_NOISE_RE =
  /\b(stock|share price|sensex|nifty|cricket|ipl|movie|horoscope|weather|accident|murder|arrested|bail)\b/i;

export function isRecruitmentFeedItem(title: string, description = ''): boolean {
  const combined = `${title} ${description}`;
  if (NON_JOB_NOISE_RE.test(combined)) return false;
  return RECRUITMENT_KEYWORDS_RE.test(combined);
}

export function extractVacancyCount(text: string): number {
  const match = text.match(/\b(\d{1,3}(?:,\d{3})+|\d{1,6})\s+(?:posts?|vacancies|openings?|seats?)\b/i);
  if (!match?.[1]) return 0;
  const num = Number.parseInt(match[1].replace(/,/g, ''), 10);
  return Number.isFinite(num) && num >= 1 && num <= 500_000 ? num : 0;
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
  followSourceLinksForEnrichment?: boolean;
}

export interface ExtractedDirectLinks {
  applyOnlineLink: string;
  officialNotificationPdf: string;
  downloadUrl: string;
  lastDateToApply: string | null;
}

const SOCIAL_OR_NOISE_HOST_RE =
  /(whatsapp\.com|wa\.me|t\.me|telegram\.|facebook\.com|twitter\.com|x\.com|instagram\.com|youtube\.com|linkedin\.com|pinterest\.com|play\.google\.com)/i;

function isOfficialPortalUrl(rawUrl: string): boolean {
  return isOfficialRecruitmentUrl(rawUrl);
}

function isHomepageOnlyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.pathname === '/' || parsed.pathname === '';
  } catch {
    return true;
  }
}

export function pickMoreSpecificUrl(currentUrl: string, candidateUrl: string): string {
  const safeCurrent = validateSafeHttpUrl(currentUrl);
  const safeCandidate = validateSafeHttpUrl(candidateUrl);
  const officialCurrent = isOfficialPortalUrl(safeCurrent) ? safeCurrent : '#';
  const officialCandidate = isOfficialPortalUrl(safeCandidate) ? safeCandidate : '#';
  if (officialCandidate === '#') return officialCurrent;
  if (officialCurrent === '#') return officialCandidate;

  const currentIsPdf = /\.pdf(\?|$)/i.test(officialCurrent);
  const candidateIsPdf = /\.pdf(\?|$)/i.test(officialCandidate);
  if (candidateIsPdf && !currentIsPdf) return officialCandidate;
  if (isHomepageOnlyUrl(officialCurrent) && !isHomepageOnlyUrl(officialCandidate)) {
    return officialCandidate;
  }
  return officialCurrent;
}

function resolveSafeLink(rawHref: string, baseUrl: string): string {
  try {
    const resolved = new URL(rawHref.replace(/&amp;/g, '&'), baseUrl);
    return validateSafeHttpUrl(resolved.toString());
  } catch {
    return '#';
  }
}

function parseLastDateFromText(text: string): string | null {
  const dateLabel =
    String.raw`(?:(?:last\s+date|closing\s+date)(?:\s+(?:to\s+(?:apply|fill)(?:\s+online)?(?:\s+(?:application|form)){0,2}|for\s+(?:apply(?:\s+online)?|online\s+application|registration|fee\s+payment|submission)))?|(?:online\s+)?apply\s+last\s+date)`;
  const dmyMatch = text.match(
    new RegExp(
      `${dateLabel}\\s*(?:is\\s*)?[:\\-–]?\\s*(\\d{1,2})[/.\\-](\\d{1,2})[/.\\-](20\\d{2})`,
      'i'
    )
  );
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`;
    }
  }

  const monthMap: Record<string, string> = {
    jan: '01', january: '01', feb: '02', february: '02', mar: '03', march: '03',
    apr: '04', april: '04', may: '05', jun: '06', june: '06', jul: '07', july: '07',
    aug: '08', august: '08', sep: '09', sept: '09', september: '09',
    oct: '10', october: '10', nov: '11', november: '11', dec: '12', december: '12',
  };
  const namedMatch = text.match(
    new RegExp(
      `${dateLabel}\\s*(?:is\\s*)?[:\\-–]?\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+([A-Za-z]{3,9}),?\\s+(20\\d{2})`,
      'i'
    )
  );
  if (namedMatch) {
    const month = monthMap[namedMatch[2].toLowerCase()];
    if (month) {
      const day = namedMatch[1].padStart(2, '0');
      return `${namedMatch[3]}-${month}-${day}`;
    }
  }
  return null;
}

export function extractRecruitmentSummaryFromHtml(html: string): string {
  const paragraphs = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)];
  const summary: string[] = [];

  for (const paragraph of paragraphs) {
    const text = decodeXmlEntities(paragraph[1]);
    if (
      text.length < 60 ||
      !isRecruitmentFeedItem('', text) ||
      /^(the post|join our|follow us|download the .* app)/i.test(text)
    ) {
      continue;
    }

    summary.push(text);
    if (summary.join(' ').length >= 450) break;
  }

  return summary.join(' ').slice(0, 450);
}

function getAnchorContext(html: string, anchorIndex: number): string {
  const beforeAnchor = html.slice(0, anchorIndex);
  const rowStart = beforeAnchor.toLowerCase().lastIndexOf('<tr');
  const rowEnd = beforeAnchor.toLowerCase().lastIndexOf('</tr>');
  if (rowStart > rowEnd) {
    return decodeXmlEntities(beforeAnchor.slice(rowStart));
  }

  const recentBlocks = [
    ...beforeAnchor
      .slice(-700)
      .matchAll(/<(?:h[1-6]|p|td|th)\b[^>]*>([\s\S]*?)<\/(?:h[1-6]|p|td|th)>/gi),
  ].slice(-3);
  return recentBlocks.map((block) => decodeXmlEntities(block[1])).join(' ').toLowerCase();
}

/**
 * Extracts direct Apply Online, Official Notification PDF, and Download URLs from HTML snippets/pages.
 */
export function extractDirectLinksFromHtml(
  html: string,
  fallbackUrl: string
): ExtractedDirectLinks {
  const safeBaseUrl = validateSafeHttpUrl(fallbackUrl);
  const safeFallback = isOfficialPortalUrl(fallbackUrl)
    ? validateSafeHttpUrl(fallbackUrl)
    : '#';
  const safeApplyFallback = isOfficialApplicationUrl(fallbackUrl)
    ? validateSafeHttpUrl(fallbackUrl)
    : '#';
  let applyOnlineLink = '';
  let officialNotificationPdf = '';
  let downloadUrl = '';

  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRe.exec(html)) !== null) {
    const href = resolveSafeLink(match[1], safeBaseUrl);
    if (href === '#' || SOCIAL_OR_NOISE_HOST_RE.test(href)) continue;

    const label = decodeXmlEntities(match[2]).toLowerCase();
    const context = `${getAnchorContext(html, match.index)} ${label}`;
    const isOfficial = isOfficialPortalUrl(href);
    if (!isOfficial) continue;
    const isPdf = /\.pdf(\?|$)/i.test(href);
    const isNotification =
      isPdf ||
      /\b(notification|advertisement|advt|official\s+notice|department\s+detailed\s+advertisement|brochure|download\s+pdf)\b/i.test(
        context
      );
    const isApplication =
      /\b(apply(?:\s+online|\s+now)?|application\s+(?:form|link)|registration(?:\s+link)?|candidate\s+login|submit\s+form)\b/i.test(
        context
      );

    if (isNotification) {
      if (!officialNotificationPdf || isPdf || !isOfficialPortalUrl(officialNotificationPdf)) {
        officialNotificationPdf = href;
      }
    }

    if (
      isApplication &&
      !isNotification &&
      !isPdf &&
      isOfficialApplicationUrl(href)
    ) {
      if (!applyOnlineLink || !isOfficialApplicationUrl(applyOnlineLink)) {
        applyOnlineLink = href;
      }
    }

    if (
      /\b(admit\s+card|hall\s+ticket|call\s+letter|download\s+result|merit\s+list|scorecard|answer\s+key|response\s+sheet|download\s+key|check\s+result)\b/i.test(
        label
      ) ||
      isPdf
    ) {
      if (!downloadUrl || isPdf) {
        downloadUrl = href;
      }
    }
  }

  const plainText = decodeXmlEntities(html);
  const lastDateToApply = parseLastDateFromText(plainText);
  const defaultOfficialUrl = safeFallback !== '#' ? safeFallback : '';

  return {
    applyOnlineLink: applyOnlineLink || safeApplyFallback || '#',
    officialNotificationPdf:
      officialNotificationPdf || defaultOfficialUrl || '#',
    downloadUrl:
      downloadUrl ||
      officialNotificationPdf ||
      applyOnlineLink ||
      defaultOfficialUrl ||
      '#',
    lastDateToApply,
  };
}

function classifyRssItemKind(
  title: string
): 'answer-key' | 'admit-card' | 'result' | 'job' {
  const lower = title.toLowerCase();
  if (/\b(answer\s*key|response\s*sheet|provisional\s*key|final\s*key)\b/.test(lower)) {
    return 'answer-key';
  }
  if (/\b(admit\s*card|hall\s*ticket|call\s*letter|exam\s*city|city\s*intimation)\b/.test(lower)) {
    return 'admit-card';
  }
  if (/\b(result|merit\s*list|score\s*card|scorecard|cut\s*off|cutoff|final\s*list)\b/.test(lower)) {
    return 'result';
  }
  return 'job';
}

export interface ParsedRssPortalItems {
  jobs: JobPosting[];
  admitCards: AdmitCardItem[];
  results: ResultItem[];
  answerKeys: AnswerKeyItem[];
}

export function parseAggregatorListingPage(
  html: string,
  baseUrl: string,
  authority: string,
  defaultCategory: string,
  now: Date = new Date(),
  options: RssParseOptions = {}
): ParsedRssPortalItems {
  const safeBaseUrl = validatePublicFeedUrl(baseUrl);
  if (!safeBaseUrl) {
    return { jobs: [], admitCards: [], results: [], answerKeys: [] };
  }

  const baseHost = new URL(safeBaseUrl).hostname.toLowerCase().replace(/^www\./, '');
  const seenLinks = new Set<string>();
  const items: string[] = [];
  const maxItems = options.maxItems ?? 12;
  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;

  while (items.length < maxItems && (match = anchorRe.exec(html)) !== null) {
    const title = decodeXmlEntities(match[2]);
    if (title.length < 14 || !isRecruitmentFeedItem(title)) continue;

    let url: URL;
    try {
      url = new URL(match[1].replace(/&amp;/g, '&'), safeBaseUrl);
    } catch {
      continue;
    }

    if (
      url.protocol !== 'https:' ||
      url.hostname.toLowerCase().replace(/^www\./, '') !== baseHost ||
      url.pathname === '/'
    ) {
      continue;
    }

    const safeLink = validatePublicFeedUrl(url.toString());
    if (!safeLink || seenLinks.has(safeLink)) continue;
    seenLinks.add(safeLink);
    const cdataTitle = title.replace(/\]\]>/g, ']]]]><![CDATA[>');
    const xmlLink = safeLink.replace(/&/g, '&amp;');
    items.push(
      `<item><title><![CDATA[${cdataTitle}]]></title><link>${xmlLink}</link>` +
        `<description></description><pubDate>${now.toUTCString()}</pubDate></item>`
    );
  }

  if (items.length === 0) {
    return { jobs: [], admitCards: [], results: [], answerKeys: [] };
  }

  return parseRssOrAtomPortalItems(
    `<rss><channel>${items.join('')}</channel></rss>`,
    authority,
    defaultCategory,
    now,
    { ...options, followSourceLinksForEnrichment: true }
  );
}

/**
 * Parses RSS 2.0 or Atom XML feeds into Jobs, Admit Cards, Results, and Answer Keys,
 * extracting direct Apply / Notification PDF URLs from <content:encoded> or <description> when present.
 */
export function parseRssOrAtomPortalItems(
  xmlText: string,
  authority: string,
  defaultCategory: string,
  now: Date = new Date(),
  options: RssParseOptions = {}
): ParsedRssPortalItems {
  const jobs: JobPosting[] = [];
  const admitCards: AdmitCardItem[] = [];
  const results: ResultItem[] = [];
  const answerKeys: AnswerKeyItem[] = [];

  const itemMatches = xmlText.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];
  const maxItems = options.maxItems ?? 25;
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

    const rawContentMatch =
      block.match(/<content:encoded[^>]*>([\s\S]*?)<\/content:encoded>/i)?.[1] ??
      block.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] ??
      block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] ??
      block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i)?.[1] ??
      '';

    const rawHtmlDecoded = rawContentMatch
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&');

    const description =
      decodeXmlEntities(rawContentMatch) ||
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

    const directLinks = extractDirectLinksFromHtml(rawHtmlDecoded, safeLink);
    const slug = slugifyJobTitle(title, authority.split(' ')[0] || 'GOV');
    const { category, qualifications } = inferCategoryAndQualifications(
      `${title} ${description}`,
      defaultCategory
    );
    const deptLabel = sourceTag || authority;
    const pubIso = pubDate.toISOString();
    const pubDay = pubIso.slice(0, 10);
    const kind = classifyRssItemKind(title);
    const sourceFallback = options.followSourceLinksForEnrichment ? safeLink : '#';

    if (kind === 'admit-card') {
      if (directLinks.downloadUrl === '#' && sourceFallback === '#') continue;
      admitCards.push({
        id: `rss-ac-${simpleHash8(slug)}`,
        slug,
        examName: title.slice(0, 220),
        organization: deptLabel,
        category,
        releaseDate: pubDay,
        examDate: 'Check Official Notice',
        downloadUrl:
          directLinks.downloadUrl === '#' ? sourceFallback : directLinks.downloadUrl,
        officialSiteUrl:
          directLinks.applyOnlineLink === '#' ? sourceFallback : directLinks.applyOnlineLink,
        status: 'available',
        createdAt: pubIso,
      });
      continue;
    }

    if (kind === 'result') {
      if (directLinks.downloadUrl === '#' && sourceFallback === '#') continue;
      results.push({
        id: `rss-res-${simpleHash8(slug)}`,
        slug,
        examName: title.slice(0, 220),
        organization: deptLabel,
        category,
        resultDate: pubDay,
        resultType: 'Official Merit List / Result',
        downloadUrl:
          directLinks.downloadUrl === '#' ? sourceFallback : directLinks.downloadUrl,
        cutoffNotes: description.slice(0, 140),
        createdAt: pubIso,
      });
      continue;
    }

    if (kind === 'answer-key') {
      if (directLinks.downloadUrl === '#' && sourceFallback === '#') continue;
      answerKeys.push({
        id: `rss-ak-${simpleHash8(slug)}`,
        slug,
        examName: title.slice(0, 220),
        organization: deptLabel,
        examDate: 'Recently Held',
        releaseDate: pubDay,
        objectionLastDate: directLinks.lastDateToApply || 'Check Notice',
        downloadUrl:
          directLinks.downloadUrl === '#' ? sourceFallback : directLinks.downloadUrl,
        createdAt: pubIso,
      });
      continue;
    }

    if (
      !options.followSourceLinksForEnrichment &&
      (!directLinks.lastDateToApply ||
        (directLinks.applyOnlineLink === '#' &&
          directLinks.officialNotificationPdf === '#'))
    ) {
      continue;
    }

    const totalVacancies = extractVacancyCount(`${title} ${description}`);

    jobs.push({
      id: `rss-${slug.slice(0, 48)}`,
      slug,
      title: title.slice(0, 220),
      departmentName: deptLabel,
      advtNumber: `FEED/${pubDate.getUTCFullYear()}/${simpleHash8(slug)}`,
      applicationStartDate: pubDay,
      lastDateToApply: directLinks.lastDateToApply ?? '',
      examDate: 'As per Official Notice',
      salaryDetails: 'As per Government Pay Matrix',
      totalVacancies,
      jobLocation: 'All India',
      state: 'All India',
      officialNotificationPdf:
        directLinks.officialNotificationPdf === '#'
          ? sourceFallback
          : directLinks.officialNotificationPdf,
      applyOnlineLink:
        directLinks.applyOnlineLink === '#' ? sourceFallback : directLinks.applyOnlineLink,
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
      createdAt: pubIso,
    });
  }

  return { jobs, admitCards, results, answerKeys };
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
  return parseRssOrAtomPortalItems(
    xmlText,
    authority,
    defaultCategory,
    now,
    options
  ).jobs;
}

export interface JsonFeedPayload {
  jobs?: Partial<JobPosting>[];
  admitCards?: Partial<AdmitCardItem>[];
  results?: Partial<ResultItem>[];
  answerKeys?: Partial<AnswerKeyItem>[];
}

export function parseJsonAdmitCardsFeed(
  rawList: Partial<AdmitCardItem>[],
  now: Date = new Date()
): AdmitCardItem[] {
  const parsed: AdmitCardItem[] = [];
  const isoNow = now.toISOString();
  for (const raw of rawList) {
    if (!raw || typeof raw.examName !== 'string' || !raw.examName.trim()) continue;
    const examName = raw.examName.trim().slice(0, 220);
    const organization =
      typeof raw.organization === 'string' && raw.organization.trim()
        ? raw.organization.trim()
        : 'Government Exam Board';
    const slug = raw.slug?.trim() || slugifyJobTitle(examName, 'admit-card');
    const downloadUrl = validateSafeHttpUrl(raw.downloadUrl || raw.officialSiteUrl || '');
    if (!isOfficialPortalUrl(downloadUrl)) continue;
    if (downloadUrl === '#') continue;
    parsed.push({
      id: raw.id?.trim() || `ac-${simpleHash8(slug)}`,
      slug,
      examName,
      organization,
      category: raw.category?.trim() || 'SSC Jobs',
      releaseDate: raw.releaseDate?.trim() || isoNow.slice(0, 10),
      examDate: raw.examDate?.trim() || 'Upcoming',
      downloadUrl,
      officialSiteUrl: isOfficialPortalUrl(raw.officialSiteUrl || '')
        ? validateSafeHttpUrl(raw.officialSiteUrl || '')
        : downloadUrl,
      status: raw.status === 'upcoming' ? 'upcoming' : 'available',
      createdAt: raw.createdAt || isoNow,
    });
  }
  return parsed;
}

export function parseJsonResultsFeed(
  rawList: Partial<ResultItem>[],
  now: Date = new Date()
): ResultItem[] {
  const parsed: ResultItem[] = [];
  const isoNow = now.toISOString();
  for (const raw of rawList) {
    if (!raw || typeof raw.examName !== 'string' || !raw.examName.trim()) continue;
    const examName = raw.examName.trim().slice(0, 220);
    const organization =
      typeof raw.organization === 'string' && raw.organization.trim()
        ? raw.organization.trim()
        : 'Government Exam Board';
    const slug = raw.slug?.trim() || slugifyJobTitle(examName, 'result');
    const downloadUrl = validateSafeHttpUrl(raw.downloadUrl || '');
    if (!isOfficialPortalUrl(downloadUrl)) continue;
    parsed.push({
      id: raw.id?.trim() || `res-${simpleHash8(slug)}`,
      slug,
      examName,
      organization,
      category: raw.category?.trim() || 'SSC Jobs',
      resultDate: raw.resultDate?.trim() || isoNow.slice(0, 10),
      resultType: raw.resultType?.trim() || 'Merit List / Result',
      downloadUrl,
      cutoffNotes: raw.cutoffNotes?.trim() || 'Official Result Released',
      createdAt: raw.createdAt || isoNow,
    });
  }
  return parsed;
}

export function parseJsonAnswerKeysFeed(
  rawList: Partial<AnswerKeyItem>[],
  now: Date = new Date()
): AnswerKeyItem[] {
  const parsed: AnswerKeyItem[] = [];
  const isoNow = now.toISOString();
  for (const raw of rawList) {
    if (!raw || typeof raw.examName !== 'string' || !raw.examName.trim()) continue;
    const examName = raw.examName.trim().slice(0, 220);
    const organization =
      typeof raw.organization === 'string' && raw.organization.trim()
        ? raw.organization.trim()
        : 'Government Exam Board';
    const slug = raw.slug?.trim() || slugifyJobTitle(examName, 'answer-key');
    const downloadUrl = validateSafeHttpUrl(raw.downloadUrl || '');
    if (!isOfficialPortalUrl(downloadUrl)) continue;
    parsed.push({
      id: raw.id?.trim() || `ak-${simpleHash8(slug)}`,
      slug,
      examName,
      organization,
      examDate: raw.examDate?.trim() || 'Recently Held',
      releaseDate: raw.releaseDate?.trim() || isoNow.slice(0, 10),
      objectionLastDate: raw.objectionLastDate?.trim() || 'Check Notice',
      downloadUrl,
      createdAt: raw.createdAt || isoNow,
    });
  }
  return parsed;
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
    const lastDateToApply =
      typeof raw.lastDateToApply === 'string' ? raw.lastDateToApply.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lastDateToApply)) continue;
    const parsedDeadline = new Date(`${lastDateToApply}T00:00:00Z`);
    if (
      Number.isNaN(parsedDeadline.getTime()) ||
      parsedDeadline.toISOString().slice(0, 10) !== lastDateToApply
    ) {
      continue;
    }
    const departmentName =
      typeof raw.departmentName === 'string' && raw.departmentName.trim()
        ? raw.departmentName.trim()
        : 'Government Recruitment Board';
    const advtNumber =
      typeof raw.advtNumber === 'string' && raw.advtNumber.trim()
        ? raw.advtNumber.trim()
        : `JSON/${now.getUTCFullYear()}`;
    const slug = raw.slug?.trim() || slugifyJobTitle(title, advtNumber);
    const rawVacancyCount = Number(raw.totalVacancies);
    const totalVacancies =
      Number.isFinite(rawVacancyCount) && rawVacancyCount > 0
        ? Math.floor(rawVacancyCount)
        : 0;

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
      totalVacancies,
      jobLocation: raw.jobLocation?.trim() || 'All India',
      state: raw.state?.trim() || 'All India',
      officialNotificationPdf: isOfficialPortalUrl(raw.officialNotificationPdf || '')
        ? validateSafeHttpUrl(raw.officialNotificationPdf || '')
        : isOfficialPortalUrl(raw.applyOnlineLink || '')
          ? validateSafeHttpUrl(raw.applyOnlineLink || '')
          : '#',
      applyOnlineLink: isOfficialApplicationUrl(raw.applyOnlineLink || '')
        ? validateSafeHttpUrl(raw.applyOnlineLink || '')
          : '#',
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
  return parsed.filter(
    (job) =>
      isOfficialApplicationUrl(job.applyOnlineLink) ||
      isOfficialPortalUrl(job.officialNotificationPdf)
  );
}
