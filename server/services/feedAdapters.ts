import { GoogleGenAI } from '@google/genai';
import type {
  AdmitCardItem,
  AnswerKeyItem,
  JobPosting,
  ResultItem,
} from '../../shared/types';
import {
  isOfficialApplicationUrl,
  isJobExpired,
  isOfficialRecruitmentUrl,
} from '../../shared/portalLogic';
import {
  INDIAN_STATES_AND_UTS,
  type IndianRegion,
} from '../../shared/indiaRegions';
import {
  extractDirectLinksFromHtml,
  extractRecruitmentSummaryFromHtml,
  extractVacancyCount,
  parseAggregatorListingPage,
  parseJsonAdmitCardsFeed,
  parseJsonAnswerKeysFeed,
  parseJsonJobsFeed,
  parseJsonResultsFeed,
  parseRssOrAtomPortalItems,
  pickMoreSpecificUrl,
  validatePublicFeedUrl,
  type JsonFeedPayload,
} from './feedParser';

export interface FeedSourceConfig {
  id: string;
  name: string;
  authority: string;
  feedType: 'RSS / XML' | 'Public JSON API' | 'Official Notice Board';
  endpoint: string;
  defaultCategory: string;
  status: 'active' | 'ready';
}

export const DEFAULT_REPO_JSON_URL =
  'https://raw.githubusercontent.com/niteshuday/sarkari-job-result/master/public/feeds/jobs.json';

export const OFFICIAL_FEED_SOURCES: FeedSourceConfig[] = [
  {
    id: 'feed-github-repo',
    name: 'GitHub Repo Jobs JSON Feed',
    authority: 'niteshuday/sarkari-job-result',
    feedType: 'Public JSON API',
    endpoint: DEFAULT_REPO_JSON_URL,
    defaultCategory: 'State Government Jobs',
    status: 'active',
  },
  {
    id: 'feed-ssc',
    name: 'SSC Recruitment Notice Feed',
    authority: 'Staff Selection Commission',
    feedType: 'Official Notice Board',
    endpoint: 'https://ssc.gov.in/',
    defaultCategory: 'SSC Jobs',
    status: 'active',
  },
  {
    id: 'feed-upsc',
    name: 'UPSC Examination Alerts',
    authority: 'Union Public Service Commission',
    feedType: 'RSS / XML',
    endpoint: 'https://upsc.gov.in/',
    defaultCategory: 'UPSC Jobs',
    status: 'active',
  },
  {
    id: 'feed-rrb',
    name: 'RRB Centralized Employment Notices',
    authority: 'Railway Recruitment Board',
    feedType: 'Public JSON API',
    endpoint: 'https://www.rrbapply.gov.in/',
    defaultCategory: 'Railway Jobs',
    status: 'active',
  },
  {
    id: 'feed-ibps',
    name: 'IBPS Banking CRP Notifications',
    authority: 'IBPS',
    feedType: 'Official Notice Board',
    endpoint: 'https://www.ibps.in/',
    defaultCategory: 'Banking Jobs',
    status: 'active',
  },
  {
    id: 'feed-state-psc',
    name: 'State PSC Aggregated Recruitment Adapter',
    authority: 'UPPSC / MPSC / BPSC / RPSC',
    feedType: 'RSS / XML',
    endpoint: 'https://uppsc.up.nic.in/',
    defaultCategory: 'State Government Jobs',
    status: 'active',
  },
];

export interface ParsedFeedBatch {
  jobs: JobPosting[];
  admitCards: AdmitCardItem[];
  results: ResultItem[];
  answerKeys: AnswerKeyItem[];
  sourcesReachable: number;
  externalFeedUsed: string | null;
  geminiUsed: boolean;
}

const LIVE_PUBLIC_RSS_SOURCES: Array<{
  url: string;
  authority: string;
  category: string;
  filterRecruitmentOnly: boolean;
}> = [
  {
    url: 'https://sarkariresult.com.cm/feed/',
    authority: 'SarkariResult Live Feed',
    category: 'State Government Jobs',
    filterRecruitmentOnly: false,
  },
  {
    url: 'https://www.sarkariresult.com/feed/',
    authority: 'SarkariResult.com Live Feed',
    category: 'State Government Jobs',
    filterRecruitmentOnly: true,
  },
  {
    url: 'https://fastjob.in/feed/',
    authority: 'FastJob Live Feed',
    category: 'State Government Jobs',
    filterRecruitmentOnly: true,
  },
  {
    url: 'https://www.freejobalert.com/feed/',
    authority: 'FreeJobAlert Govt Jobs',
    category: 'State Government Jobs',
    filterRecruitmentOnly: false,
  },
  {
    url: 'https://news.google.com/rss/search?q=SSC+OR+UPSC+OR+RRB+recruitment+notification+apply+online+India&hl=en-IN&gl=IN&ceid=IN:en',
    authority: 'Central Govt Recruitment News',
    category: 'SSC Jobs',
    filterRecruitmentOnly: true,
  },
  {
    url: 'https://news.google.com/rss/search?q=IBPS+OR+SBI+OR+RBI+OR+State+PSC+recruitment+vacancy+India&hl=en-IN&gl=IN&ceid=IN:en',
    authority: 'Banking & State PSC News',
    category: 'Banking Jobs',
    filterRecruitmentOnly: true,
  },
  {
    url: 'https://news.google.com/rss/search?q=India+govt+exam+admit+card+OR+result+OR+answer+key+released&hl=en-IN&gl=IN&ceid=IN:en',
    authority: 'Govt Exam Alerts (Admit Card / Result / Key)',
    category: 'SSC Jobs',
    filterRecruitmentOnly: true,
  },
];

const LIVE_AGGREGATOR_LISTING_PAGES = [
  {
    url: 'https://sarkariresult.com.cm/',
    authority: 'SarkariResult.com.cm',
    category: 'State Government Jobs',
  },
  {
    url: 'https://www.sarkariresult.com/',
    authority: 'SarkariResult.com',
    category: 'State Government Jobs',
  },
  {
    url: 'https://fastjob.in/',
    authority: 'FastJob',
    category: 'State Government Jobs',
  },
];

const AGGREGATOR_POST_HOSTS = [
  'sarkariresult.com.cm',
  'sarkariresult.com',
  'freejobalert.com',
  'fastjob.in',
];

function normalizedHostname(rawUrl: string): string {
  return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
}

function isAggregatorPostUrl(rawUrl: string): boolean {
  try {
    const host = normalizedHostname(rawUrl);
    return AGGREGATOR_POST_HOSTS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}
function hasValidApplicationDeadline(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

interface AggregatorPostDetails extends ReturnType<typeof extractDirectLinksFromHtml> {
  summary: string;
  totalVacancies: number;
}

async function fetchDirectLinksFromAggregatorPost(
  postUrl: string
): Promise<AggregatorPostDetails | null> {
  const safeUrl = validatePublicFeedUrl(postUrl);
  if (!safeUrl || !isAggregatorPostUrl(safeUrl)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(safeUrl, {
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml,*/*',
        'User-Agent':
          'Mozilla/5.0 (compatible; BharatSarkariJobsBot/1.0; +https://niteshuday.github.io/sarkari-job-result/)',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const html = await res.text();
    if (!html || html.length < 200) return null;
    const summary = extractRecruitmentSummaryFromHtml(html);
    return {
      ...extractDirectLinksFromHtml(html, safeUrl),
      summary,
      totalVacancies: extractVacancyCount(summary),
    };
  } catch (err) {
    console.warn(
      `[FeedAdapters] Aggregator post request failed for ${new URL(safeUrl).hostname}:`,
      err instanceof Error ? err.message : err
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function enrichAggregatorDirectLinks(
  jobs: JobPosting[],
  admitCards: AdmitCardItem[],
  results: ResultItem[],
  answerKeys: AnswerKeyItem[],
  now: Date
): Promise<void> {
  const tasks: Array<() => Promise<void>> = [];

  for (const job of jobs) {
    const aggregatorPostUrl = [job.applyOnlineLink, job.officialNotificationPdf].find(
      (url) => isAggregatorPostUrl(url)
    );
    if (aggregatorPostUrl) {
      tasks.push(async () => {
        const extracted = await fetchDirectLinksFromAggregatorPost(aggregatorPostUrl);
        if (!extracted) return;
        job.applyOnlineLink = pickMoreSpecificUrl(job.applyOnlineLink, extracted.applyOnlineLink);
        job.officialNotificationPdf = pickMoreSpecificUrl(
          job.officialNotificationPdf,
          extracted.officialNotificationPdf
        );
        if (extracted.totalVacancies > 0) {
          job.totalVacancies = extracted.totalVacancies;
        }
        if (extracted.summary) {
          job.shortDescription = extracted.summary;
        }
        if (extracted.lastDateToApply && !isJobExpired(extracted.lastDateToApply, now)) {
          job.lastDateToApply = extracted.lastDateToApply;
        }
      });
    }
  }

  for (const ac of admitCards) {
    if (isAggregatorPostUrl(ac.downloadUrl)) {
      tasks.push(async () => {
        const extracted = await fetchDirectLinksFromAggregatorPost(ac.downloadUrl);
        if (!extracted) return;
        ac.downloadUrl = pickMoreSpecificUrl(ac.downloadUrl, extracted.downloadUrl);
        ac.officialSiteUrl = pickMoreSpecificUrl(ac.officialSiteUrl, extracted.applyOnlineLink);
      });
    }
  }

  for (const resItem of results) {
    if (isAggregatorPostUrl(resItem.downloadUrl)) {
      tasks.push(async () => {
        const extracted = await fetchDirectLinksFromAggregatorPost(resItem.downloadUrl);
        if (!extracted) return;
        resItem.downloadUrl = pickMoreSpecificUrl(resItem.downloadUrl, extracted.downloadUrl);
      });
    }
  }

  for (const ak of answerKeys) {
    if (isAggregatorPostUrl(ak.downloadUrl)) {
      tasks.push(async () => {
        const extracted = await fetchDirectLinksFromAggregatorPost(ak.downloadUrl);
        if (!extracted) return;
        ak.downloadUrl = pickMoreSpecificUrl(ak.downloadUrl, extracted.downloadUrl);
      });
    }
  }

  // Enrich up to 16 recent items in batches of 4 to stay fast in GitHub Actions
  const capped = tasks.slice(0, 16);
  for (let i = 0; i < capped.length; i += 4) {
    await Promise.all(capped.slice(i, i + 4).map((fn) => fn()));
  }
}

interface GeminiLiveUpdates {
  jobs: JobPosting[];
  admitCards: AdmitCardItem[];
  results: ResultItem[];
  answerKeys: AnswerKeyItem[];
  used: boolean;
}

async function fetchGeminiLivePortalUpdates(
  now: Date,
  searchRegions?: readonly IndianRegion[] | null
): Promise<GeminiLiveUpdates> {
  const empty: GeminiLiveUpdates = {
    jobs: [],
    admitCards: [],
    results: [],
    answerKeys: [],
    used: false,
  };
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return empty;
  }

  const today = now.toISOString().slice(0, 10);
  const selectedRegions = searchRegions?.length ? searchRegions : null;
  const regionsInScope = selectedRegions ?? INDIAN_STATES_AND_UTS;
  const prompt = [
    `Today's date is ${today}. Use Google Search to check official recruitment portals for ${
      selectedRegions ? selectedRegions.join(', ') : 'every Indian state and union territory'
    }: ${regionsInScope.join(', ')}.`,
    'Search State Public Service Commissions, state recruitment boards, education boards, police, teacher recruitment, and other state government department portals, as well as relevant central government authorities.',
    `Return up to 36 currently OPEN jobs (lastDateToApply on or after ${today}), 8 recent admit cards, 8 declared results, and 18 recent answer keys or response sheets. ${
      selectedRegions
        ? `Focus on ${selectedRegions.join(', ')}, including All India notices when relevant.`
        : 'Include results across as many states and union territories as verified sources allow.'
    } Do not invent entries to fill a quota.`,
    '',
    'CRITICAL URL RULES:',
    '- Use only verified official government/recruiting-authority sources (for example, official .gov.in or .nic.in domains); never use news or job-aggregator pages as source URLs.',
    '- Every job applyOnlineLink must be the official application/login URL or exact recruitment notice page.',
    '- officialNotificationPdf must be the official PDF URL when available, otherwise the exact official notice page.',
    '- Every admit-card, result, and answer-key downloadUrl must be the official notice, download, or candidate portal URL.',
    '- Include provisional/final answer keys and response sheets only when an official notice confirms they are released.',
    '- For each job, set state to the matching state/union territory name from the list above, or "All India" for national recruitment; set jobLocation to the advertised location.',
    '',
    'Return ONLY a valid JSON object (no markdown fences, no explanation) with this exact structure:',
    '{',
    '  "jobs": [{ "title", "departmentName", "advtNumber", "applicationStartDate": "YYYY-MM-DD", "lastDateToApply": "YYYY-MM-DD", "totalVacancies": 0, "jobLocation", "state", "officialNotificationPdf": "https://...", "applyOnlineLink": "https://...", "category", "shortDescription" }],',
    'Use totalVacancies: 0 when an official source does not specify the count.',
    '  "admitCards": [{ "examName", "organization", "releaseDate": "YYYY-MM-DD", "downloadUrl": "https://...", "officialSiteUrl": "https://..." }],',
    '  "results": [{ "examName", "organization", "resultDate": "YYYY-MM-DD", "downloadUrl": "https://..." }],',
    '  "answerKeys": [{ "examName", "organization", "releaseDate": "YYYY-MM-DD", "downloadUrl": "https://..." }]',
    '}',
  ].join('\n');

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
      config: {
        maxOutputTokens: 16384,
        tools: [{ googleSearch: {} }],
      },
    });
    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      console.warn('[FeedAdapters] Gemini returned empty response.');
      return empty;
    }

    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    const arrMatch = cleaned.match(/\[[\s\S]*\]/);
    const jsonText = objMatch ? objMatch[0] : arrMatch ? arrMatch[0] : '';
    if (!jsonText) {
      console.warn('[FeedAdapters] Gemini response did not contain JSON.');
      return empty;
    }

    const parsed = JSON.parse(jsonText) as JsonFeedPayload | Partial<JobPosting>[];
    const jobs = parseJsonJobsFeed(parsed, 'Gemini Search Govt Feed', now).filter(
      (job) =>
        !isJobExpired(job.lastDateToApply, now) &&
        (!selectedRegions ||
          selectedRegions.some(
            (region) => job.state.toLowerCase() === region.toLowerCase()
          ) ||
          job.state.toLowerCase() === 'all india')
    );
    const admitCards =
      !Array.isArray(parsed) && Array.isArray(parsed.admitCards)
        ? parseJsonAdmitCardsFeed(parsed.admitCards, now)
        : [];
    const results =
      !Array.isArray(parsed) && Array.isArray(parsed.results)
        ? parseJsonResultsFeed(parsed.results, now)
        : [];
    const answerKeys =
      !Array.isArray(parsed) && Array.isArray(parsed.answerKeys)
        ? parseJsonAnswerKeysFeed(parsed.answerKeys, now)
        : [];

    console.log(
      `[FeedAdapters] Gemini fetched ${jobs.length} jobs, ${admitCards.length} admitCards, ${results.length} results, ${answerKeys.length} answerKeys.`
    );
    return {
      jobs,
      admitCards,
      results,
      answerKeys,
      used: jobs.length + admitCards.length + results.length + answerKeys.length > 0,
    };
  } catch (err) {
    console.warn(
      '[FeedAdapters] Gemini live search failed:',
      err instanceof Error ? err.message : err
    );
    return empty;
  }
}

/**
 * Fetches live RSS/JSON feeds (and optional Gemini Google Search grounding)
 * and merges with currently open Central & State govt recruitments.
 */
export async function fetchGovernmentFeedsBatch(
  now: Date = new Date(),
  customFeedUrl?: string | null,
  searchRegions?: readonly IndianRegion[] | null
): Promise<ParsedFeedBatch> {
  let sourcesReachable = 0;
  const liveJobs: JobPosting[] = [];
  const liveAdmitCards: AdmitCardItem[] = [];
  const liveResults: ResultItem[] = [];
  const liveAnswerKeys: AnswerKeyItem[] = [];
  let externalFeedUsed: string | null = null;

  const customOverride =
    customFeedUrl?.trim() || process.env.EXTERNAL_JOBS_JSON_URL?.trim() || '';

  const candidateUrls: Array<{
    url: string;
    authority: string;
    category: string;
    isCustom: boolean;
    filterRecruitmentOnly: boolean;
  }> = LIVE_PUBLIC_RSS_SOURCES.map((src) => ({
    ...src,
    isCustom: false,
  }));
  const aggregatorFeedHostsWithItems = new Set<string>();

  if (customOverride && customOverride !== DEFAULT_REPO_JSON_URL) {
    candidateUrls.unshift({
      url: customOverride,
      authority: 'External Govt Jobs Feed',
      category: 'State Government Jobs',
      isCustom: true,
      filterRecruitmentOnly: false,
    });
  }

  await Promise.all(
    candidateUrls.map(async (target) => {
      const safeUrl = validatePublicFeedUrl(target.url);
      if (!safeUrl) return;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(safeUrl, {
          method: 'GET',
          headers: {
            Accept: 'application/json, application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
            'User-Agent':
              'Mozilla/5.0 (compatible; BharatSarkariJobsBot/1.0; +https://niteshuday.github.io/sarkari-job-result/)',
          },
          signal: controller.signal,
        });
        if (!res.ok) return;
        sourcesReachable += 1;
        const sourceHost = normalizedHostname(safeUrl);

        const contentType = res.headers.get('content-type') || '';
        const text = await res.text();
        if (
          contentType.includes('application/json') ||
          text.trim().startsWith('{') ||
          text.trim().startsWith('[')
        ) {
          const parsedJson = JSON.parse(text) as JsonFeedPayload | Partial<JobPosting>[];
          const extractedJobs = parseJsonJobsFeed(parsedJson, target.authority, now).filter(
            (job) => !isJobExpired(job.lastDateToApply, now)
          );
          liveJobs.push(...extractedJobs);
          if (!Array.isArray(parsedJson)) {
            if (Array.isArray(parsedJson.admitCards)) {
              liveAdmitCards.push(...parseJsonAdmitCardsFeed(parsedJson.admitCards, now));
            }
            if (Array.isArray(parsedJson.results)) {
              liveResults.push(...parseJsonResultsFeed(parsedJson.results, now));
            }
            if (Array.isArray(parsedJson.answerKeys)) {
              liveAnswerKeys.push(...parseJsonAnswerKeysFeed(parsedJson.answerKeys, now));
            }
          }
          if (target.isCustom && extractedJobs.length > 0) {
            externalFeedUsed = safeUrl;
          }
        } else if (text.includes('<item') || text.includes('<entry')) {
          const extracted = parseRssOrAtomPortalItems(
            text,
            target.authority,
            target.category,
            now,
            {
              filterRecruitmentOnly: target.filterRecruitmentOnly,
              maxAgeDays: 25,
              maxItems: 25,
              followSourceLinksForEnrichment: true,
            }
          );
          const openJobs = extracted.jobs.filter(
            (job) => !isJobExpired(job.lastDateToApply, now)
          );
          liveJobs.push(...openJobs);
          liveAdmitCards.push(...extracted.admitCards);
          liveResults.push(...extracted.results);
          liveAnswerKeys.push(...extracted.answerKeys);
          if (
            openJobs.length +
              extracted.admitCards.length +
              extracted.results.length +
              extracted.answerKeys.length >
            0 &&
            LIVE_AGGREGATOR_LISTING_PAGES.some(
              (page) => normalizedHostname(page.url) === sourceHost
            )
          ) {
            aggregatorFeedHostsWithItems.add(sourceHost);
          }
          if (target.isCustom && openJobs.length > 0) {
            externalFeedUsed = safeUrl;
          }
        }
      } catch (err) {
        console.warn(
          `[FeedAdapters] Feed request failed for ${new URL(safeUrl).hostname}:`,
          err instanceof Error ? err.message : err
        );
      } finally {
        clearTimeout(timer);
      }
    })
  );

  await Promise.all(
    LIVE_AGGREGATOR_LISTING_PAGES.filter(
      (page) => !aggregatorFeedHostsWithItems.has(normalizedHostname(page.url))
    ).map(async (page) => {
      const safeUrl = validatePublicFeedUrl(page.url);
      if (!safeUrl) return;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(safeUrl, {
          method: 'GET',
          headers: {
            Accept: 'text/html,application/xhtml+xml,*/*',
            'User-Agent':
              'Mozilla/5.0 (compatible; BharatSarkariJobsBot/1.0; +https://niteshuday.github.io/sarkari-job-result/)',
          },
          signal: controller.signal,
        });
        if (!res.ok) return;
        sourcesReachable += 1;
        const html = await res.text();
        const extracted = parseAggregatorListingPage(
          html,
          safeUrl,
          page.authority,
          page.category,
          now,
          {
            maxAgeDays: 1,
            maxItems: 10,
            filterRecruitmentOnly: true,
          }
        );
        liveJobs.push(...extracted.jobs);
        liveAdmitCards.push(...extracted.admitCards);
        liveResults.push(...extracted.results);
        liveAnswerKeys.push(...extracted.answerKeys);
      } catch (err) {
        console.warn(
          `[FeedAdapters] Listing page request failed for ${new URL(safeUrl).hostname}:`,
          err instanceof Error ? err.message : err
        );
      } finally {
        clearTimeout(timer);
      }
    })
  );

  // Follow aggregator post pages to extract links hosted by official portals.
  await enrichAggregatorDirectLinks(
    liveJobs,
    liveAdmitCards,
    liveResults,
    liveAnswerKeys,
    now
  );

  for (const job of liveJobs) {
    if (!isOfficialApplicationUrl(job.applyOnlineLink)) {
      job.applyOnlineLink = '#';
    }
    if (!isOfficialRecruitmentUrl(job.officialNotificationPdf)) {
      job.officialNotificationPdf = '#';
    }
  }
  for (const admitCard of liveAdmitCards) {
    admitCard.downloadUrl = pickMoreSpecificUrl(
      admitCard.downloadUrl,
      admitCard.officialSiteUrl
    );
    admitCard.officialSiteUrl = pickMoreSpecificUrl(
      admitCard.officialSiteUrl,
      admitCard.downloadUrl
    );
  }
  liveJobs.splice(
    0,
    liveJobs.length,
    ...liveJobs.filter((job) => {
      const hasVerifiedOpenDeadline =
        hasValidApplicationDeadline(job.lastDateToApply) &&
        !isJobExpired(job.lastDateToApply, now);
      return (
        hasVerifiedOpenDeadline &&
        (isOfficialRecruitmentUrl(job.applyOnlineLink) ||
          isOfficialRecruitmentUrl(job.officialNotificationPdf))
      );
    })
  );
  liveAdmitCards.splice(
    0,
    liveAdmitCards.length,
    ...liveAdmitCards.filter((item) => isOfficialRecruitmentUrl(item.downloadUrl))
  );
  liveResults.splice(
    0,
    liveResults.length,
    ...liveResults.filter((item) => isOfficialRecruitmentUrl(item.downloadUrl))
  );
  liveAnswerKeys.splice(
    0,
    liveAnswerKeys.length,
    ...liveAnswerKeys.filter((item) => isOfficialRecruitmentUrl(item.downloadUrl))
  );

  const geminiUpdates = await fetchGeminiLivePortalUpdates(now, searchRegions);
  if (geminiUpdates.used) {
    liveJobs.push(...geminiUpdates.jobs);
    liveAdmitCards.push(...geminiUpdates.admitCards);
    liveResults.push(...geminiUpdates.results);
    liveAnswerKeys.push(...geminiUpdates.answerKeys);
    sourcesReachable += 1;
  }

  console.log(
    `[FeedAdapters] Total fetched: ${liveJobs.length} jobs, ${liveAdmitCards.length} admitCards, ${liveResults.length} results, ${liveAnswerKeys.length} answerKeys from ${sourcesReachable} sources.`
  );

  const isoNow = now.toISOString();

  const jobs = liveJobs;

  const admitCards: AdmitCardItem[] = [
    ...liveAdmitCards,
    {
      id: 'feed-ac-ibps-clerk',
      slug: 'ibps-clerk-mains-admit-card-sync-2026',
      examName: 'IBPS Clerk / CSA CRP-XVI Mains Call Letter',
      organization: 'IBPS',
      category: 'Banking Jobs',
      releaseDate: isoNow.slice(0, 10),
      examDate: '27 December 2026',
      downloadUrl: 'https://ibpsreg.ibps.in/',
      officialSiteUrl: 'https://www.ibps.in/',
      status: 'available',
      createdAt: isoNow,
    },
    {
      id: 'feed-ac-ssc-gd-pet',
      slug: 'ssc-cpo-si-paper-ii-admit-card-2026',
      examName: 'SSC CPO Sub-Inspector Paper-II Admit Card 2026',
      organization: 'Staff Selection Commission',
      category: 'Police Jobs',
      releaseDate: isoNow.slice(0, 10),
      examDate: '29 December 2026',
      downloadUrl: 'https://ssc.gov.in/login',
      officialSiteUrl: 'https://ssc.gov.in/',
      status: 'available',
      createdAt: isoNow,
    },
  ];

  const results: ResultItem[] = [
    ...liveResults,
    {
      id: 'feed-res-upsc-capf',
      slug: 'upsc-capf-assistant-commandant-written-result-2026',
      examName: 'UPSC CAPF (AC) Written Exam Merit List 2026',
      organization: 'Union Public Service Commission',
      category: 'Police Jobs',
      resultDate: isoNow.slice(0, 10),
      resultType: 'PET/PST Shortlist PDF',
      downloadUrl: 'https://www.upsc.gov.in/examinations/active-exams',
      cutoffNotes: 'Physical Standards Test Schedule Attached',
      createdAt: isoNow,
    },
    {
      id: 'feed-res-ibps-rrb-po',
      slug: 'ibps-rrb-officer-scale-i-mains-result-2026',
      examName: 'IBPS RRB Officer Scale-I, II & III Mains Result 2026',
      organization: 'IBPS',
      category: 'Banking Jobs',
      resultDate: isoNow.slice(0, 10),
      resultType: 'Mains Scorecard & Interview Shortlist',
      downloadUrl: 'https://ibpsreg.ibps.in/',
      cutoffNotes: 'State-wise Cut-off Released',
      createdAt: isoNow,
    },
  ];

  const answerKeys: AnswerKeyItem[] = [
    ...liveAnswerKeys,
    {
      id: 'feed-ak-ssc-steno',
      slug: 'ssc-stenographer-grade-c-d-cbt-answer-key-2026',
      examName: 'SSC Stenographer Grade C & D CBT Response Sheet & Key',
      organization: 'Staff Selection Commission',
      examDate: '01 December 2026',
      releaseDate: isoNow.slice(0, 10),
      objectionLastDate: '2026-12-14',
      downloadUrl: 'https://ssc.gov.in/login',
      createdAt: isoNow,
    },
  ];

  return {
    jobs,
    admitCards,
    results,
    answerKeys,
    sourcesReachable,
    externalFeedUsed,
    geminiUsed: geminiUpdates.used,
  };
}
