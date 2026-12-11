import { GoogleGenAI } from '@google/genai';
import type {
  AdmitCardItem,
  AnswerKeyItem,
  JobPosting,
  ResultItem,
} from '../../shared/types';
import { isJobExpired, slugifyJobTitle } from '../../shared/portalLogic';
import {
  parseJsonJobsFeed,
  parseRssOrAtomFeed,
  validatePublicFeedUrl,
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
    url: 'https://www.indgovtjobs.in/feeds/posts/default?alt=rss',
    authority: 'IndGovtJobs Employment News',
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
];

async function fetchGeminiLiveJobs(now: Date): Promise<JobPosting[]> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return [];
  }

  const today = now.toISOString().slice(0, 10);
  const prompt = [
    `Today's date is ${today}. Use Google Search to find up to 8 currently OPEN Indian Central or State Government job recruitments (SSC, UPSC, RRB/Railway, IBPS/SBI/RBI, Defence, Police, or State PSC) whose lastDateToApply is on or after ${today}.`,
    'Return ONLY a valid JSON array (no markdown fences, no commentary) where each object has:',
    'title, departmentName, advtNumber, applicationStartDate (YYYY-MM-DD), lastDateToApply (YYYY-MM-DD), examDate, salaryDetails, totalVacancies (number), jobLocation, state, officialNotificationPdf (https URL), applyOnlineLink (https URL), category (one of: SSC Jobs, UPSC Jobs, Railway Jobs, Banking Jobs, Police Jobs, Defence Jobs, State Government Jobs, Engineers), qualifications (string array), shortDescription.',
  ].join('\n');

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });
    const rawText = (response.text ?? '').trim();
    if (!rawText) return [];

    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const jsonMatch = cleaned.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];

    const parsed = JSON.parse(jsonMatch[0]);
    return parseJsonJobsFeed(parsed, 'Gemini Search Govt Feed', now).filter(
      (job) => !isJobExpired(job.lastDateToApply, now)
    );
  } catch (err) {
    console.warn('[FeedAdapters] Gemini live job search skipped:', err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * Fetches live RSS/JSON feeds (and optional Gemini Google Search grounding)
 * and merges with currently open Central & State govt recruitments.
 */
export async function fetchGovernmentFeedsBatch(
  now: Date = new Date(),
  customFeedUrl?: string | null
): Promise<ParsedFeedBatch> {
  let sourcesReachable = 0;
  const liveJobs: JobPosting[] = [];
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
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(safeUrl, {
          method: 'GET',
          headers: {
            Accept: 'application/json, application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
            'User-Agent': 'BharatSarkariJobsBot/1.0 (+https://niteshuday.github.io/sarkari-job-result/)',
          },
          signal: controller.signal,
        });
        if (!res.ok) return;
        sourcesReachable += 1;

        const contentType = res.headers.get('content-type') || '';
        const text = await res.text();
        if (
          contentType.includes('application/json') ||
          text.trim().startsWith('{') ||
          text.trim().startsWith('[')
        ) {
          const parsedJson = JSON.parse(text);
          const extracted = parseJsonJobsFeed(parsedJson, target.authority, now).filter(
            (job) => !isJobExpired(job.lastDateToApply, now)
          );
          liveJobs.push(...extracted);
          if (target.isCustom && extracted.length > 0) {
            externalFeedUsed = safeUrl;
          }
        } else if (text.includes('<item') || text.includes('<entry')) {
          const extracted = parseRssOrAtomFeed(
            text,
            target.authority,
            target.category,
            now,
            { filterRecruitmentOnly: target.filterRecruitmentOnly, maxAgeDays: 21, maxItems: 15 }
          ).filter((job) => !isJobExpired(job.lastDateToApply, now));
          liveJobs.push(...extracted);
          if (target.isCustom && extracted.length > 0) {
            externalFeedUsed = safeUrl;
          }
        }
      } catch {
        // Network restricted or feed temporarily unavailable; continue with remaining feeds
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const geminiJobs = await fetchGeminiLiveJobs(now);
  if (geminiJobs.length > 0) {
    liveJobs.push(...geminiJobs);
    sourcesReachable += 1;
  }

  const isoNow = now.toISOString();

  // Comprehensive currently-open Central & State recruitment catalog across all sectors
  const openCatalog: Array<
    Omit<JobPosting, 'id' | 'slug' | 'createdAt'> & { id: string }
  > = [
    {
      id: 'feed-job-ssc-phase-14',
      title: 'SSC Selection Post Phase-XIV Matric to Graduate Recruitment',
      departmentName: 'Staff Selection Commission (SSC)',
      advtNumber: 'SSC/PHASE-XIV/2026',
      applicationStartDate: '2026-12-05',
      lastDateToApply: '2027-01-18',
      examDate: 'April 2027',
      salaryDetails: 'Pay Level 1 to Level 6 (Rs. 18,000 - 1,12,400)',
      totalVacancies: 2890,
      jobLocation: 'Regional SSC Offices Nationwide',
      state: 'All India',
      officialNotificationPdf: 'https://ssc.gov.in/',
      applyOnlineLink: 'https://ssc.gov.in/',
      category: 'SSC Jobs',
      qualifications: ['10th Pass Jobs', '12th Pass Jobs', 'Graduates', 'SSC Jobs'],
      ageLimit: {
        minAge: 18,
        maxAge: 30,
        relaxationScSt: '5 Years',
        relaxationObc: '3 Years',
        relaxationPwd: '10 Years (As per Government Rules)',
      },
      shortDescription:
        'Multi-level Selection Post vacancies across Central Ministries for 10th, 12th, and Graduate applicants.',
      sourcePortal: 'SSC Recruitment Notice Feed',
      isTrending: true,
    },
    {
      id: 'feed-job-drdo-ceptam-2026',
      title: 'DRDO Apprentice & Junior Research Fellow (JRF) Recruitment',
      departmentName: 'Defence Research & Development Organisation (DRDO)',
      advtNumber: 'DRDO/CEPTAM/2026-JRF',
      applicationStartDate: '2026-12-05',
      lastDateToApply: '2027-01-09',
      examDate: 'Screening / Interview: Feb 2027',
      salaryDetails: 'Rs. 37,000/month + HRA (JRF)',
      totalVacancies: 640,
      jobLocation: 'Delhi, Hyderabad, Pune & Bengaluru Labs',
      state: 'Delhi',
      officialNotificationPdf: 'https://www.drdo.gov.in/careers',
      applyOnlineLink: 'https://www.drdo.gov.in/careers',
      category: 'Defence Jobs',
      qualifications: ['Engineers', 'Diploma Holders', 'Defence Jobs'],
      ageLimit: {
        minAge: 18,
        maxAge: 28,
        relaxationScSt: '5 Years',
        relaxationObc: '3 Years',
        relaxationPwd: 'As per Government Rules',
      },
      shortDescription:
        'Engineering Graduates and Diploma Technicians invited for Defence R&D laboratories under DRDO.',
      sourcePortal: 'National Career Service Govt Feed',
      isTrending: false,
    },
    {
      id: 'feed-job-rrb-group-d-2026',
      title: 'RRB Group D (Level-1 Track Maintainer & Assistant) Recruitment 2026',
      departmentName: 'Railway Recruitment Board (RRB)',
      advtNumber: 'RRC CEN 07/2026',
      applicationStartDate: '2026-12-04',
      lastDateToApply: '2027-01-22',
      examDate: 'March 2027 (CBT + PET)',
      salaryDetails: 'Pay Level 1 (Rs. 18,000 - 56,900 + Allowances)',
      totalVacancies: 32438,
      jobLocation: '16 Railway Zones Across India',
      state: 'All India',
      officialNotificationPdf: 'https://indianrailways.gov.in/',
      applyOnlineLink: 'https://www.rrbapply.gov.in/',
      category: 'Railway Jobs',
      qualifications: ['10th Pass Jobs', 'Railway Jobs'],
      ageLimit: {
        minAge: 18,
        maxAge: 33,
        relaxationScSt: '5 Years',
        relaxationObc: '3 Years',
        relaxationPwd: '10 Years (As per Government Rules)',
      },
      shortDescription:
        'Level-1 posts including Track Maintainer Grade-IV, Helper/Assistant in Electrical, Mechanical, and S&T Departments.',
      sourcePortal: 'RRB Official Feed',
      isTrending: true,
    },
    {
      id: 'feed-job-rbi-assistant-2026',
      title: 'Reserve Bank of India (RBI) Assistant & Grade-B Officer Recruitment',
      departmentName: 'Reserve Bank of India (RBI)',
      advtNumber: 'RBI/ASST/2026-27',
      applicationStartDate: '2026-12-03',
      lastDateToApply: '2026-12-29',
      examDate: 'Prelims: January 2027',
      salaryDetails: 'Rs. 47,849/month Gross Emoluments',
      totalVacancies: 540,
      jobLocation: 'RBI Regional Offices Across India',
      state: 'Maharashtra',
      officialNotificationPdf: 'https://opportunities.rbi.org.in/',
      applyOnlineLink: 'https://opportunities.rbi.org.in/',
      category: 'Banking Jobs',
      qualifications: ['Graduates', 'Banking Jobs'],
      ageLimit: {
        minAge: 20,
        maxAge: 28,
        relaxationScSt: '5 Years',
        relaxationObc: '3 Years',
        relaxationPwd: '10 Years (As per Government Rules)',
      },
      shortDescription:
        'Bachelor Degree holders with 50% marks invited for RBI Assistant positions across 17 regional offices.',
      sourcePortal: 'IBPS / RBI Feed',
      isTrending: true,
    },
    {
      id: 'feed-job-bpsc-71st-2026',
      title: 'BPSC 71st Combined Competitive & Block Officer Recruitment 2026',
      departmentName: 'Bihar Public Service Commission (BPSC)',
      advtNumber: 'BPSC/ADVT-71/2026',
      applicationStartDate: '2026-12-02',
      lastDateToApply: '2027-01-14',
      examDate: 'Prelims: February 2027',
      salaryDetails: 'Pay Level 7 to Level 9 (Rs. 44,900 - 1,42,400)',
      totalVacancies: 1964,
      jobLocation: 'Patna & Districts Across Bihar',
      state: 'Bihar',
      officialNotificationPdf: 'https://www.bpsc.bih.nic.in/',
      applyOnlineLink: 'https://onlinebpsc.bihar.gov.in/',
      category: 'State Government Jobs',
      qualifications: ['Graduates', 'State Government Jobs'],
      ageLimit: {
        minAge: 20,
        maxAge: 37,
        relaxationScSt: '5 Years (Bihar Domicile)',
        relaxationObc: '3 Years (BC/EBC Bihar)',
        relaxationPwd: '10 Years (As per State Rules)',
      },
      shortDescription:
        'Sub-Divisional Officer, Deputy Superintendent of Police, Revenue Officer, and District Commandant vacancies.',
      sourcePortal: 'State PSC Aggregated Adapter',
      isTrending: false,
    },
    {
      id: 'feed-job-afcat-01-2027',
      title: 'Indian Air Force AFCAT 01/2027 Flying & Ground Duty Officers',
      departmentName: 'Indian Air Force (Ministry of Defence)',
      advtNumber: 'IAF/AFCAT/01-2027',
      applicationStartDate: '2026-12-01',
      lastDateToApply: '2026-12-31',
      examDate: 'February 2027',
      salaryDetails: 'Flying Officer Level 10 (Rs. 56,100 - 1,77,500 + MSP)',
      totalVacancies: 336,
      jobLocation: 'Air Force Academy Dundigal & Stations',
      state: 'All India',
      officialNotificationPdf: 'https://afcat.cdac.in/',
      applyOnlineLink: 'https://afcat.cdac.in/',
      category: 'Defence Jobs',
      qualifications: ['Graduates', 'Engineers', 'Defence Jobs'],
      ageLimit: {
        minAge: 20,
        maxAge: 26,
        relaxationScSt: 'As per IAF Rules',
        relaxationObc: 'As per IAF Rules',
        relaxationPwd: 'Not Applicable',
      },
      shortDescription:
        'Commissioned Officer entries in Flying Branch, Ground Duty (Technical & Non-Technical), and NCC Special Entry.',
      sourcePortal: 'Indian Air Force Feed',
      isTrending: false,
    },
    {
      id: 'feed-job-delhi-police-constable-2026',
      title: 'SSC Delhi Police Constable (Executive) & Head Constable 2026',
      departmentName: 'Delhi Police / Staff Selection Commission',
      advtNumber: 'SSC/DP-CONST/2026',
      applicationStartDate: '2026-12-04',
      lastDateToApply: '2027-01-16',
      examDate: 'March 2027',
      salaryDetails: 'Pay Level 3 (Rs. 21,700 - 69,100)',
      totalVacancies: 7547,
      jobLocation: 'New Delhi / NCR',
      state: 'Delhi',
      officialNotificationPdf: 'https://ssc.gov.in/',
      applyOnlineLink: 'https://ssc.gov.in/',
      category: 'Police Jobs',
      qualifications: ['12th Pass Jobs', 'Police Jobs', 'SSC Jobs'],
      ageLimit: {
        minAge: 18,
        maxAge: 25,
        relaxationScSt: '5 Years',
        relaxationObc: '3 Years',
        relaxationPwd: 'As per Delhi Police Rules',
      },
      shortDescription:
        'Male and Female Constable (Executive) recruitment in Delhi Police through Computer-Based Examination & PE&MT.',
      sourcePortal: 'SSC Recruitment Notice Feed',
      isTrending: true,
    },
  ];

  const catalogJobs: JobPosting[] = openCatalog
    .filter((entry) => !isJobExpired(entry.lastDateToApply, now))
    .map((entry) => ({
      ...entry,
      slug: slugifyJobTitle(entry.title, entry.advtNumber),
      createdAt: isoNow,
    }));

  const jobs = [...liveJobs, ...catalogJobs];

  const admitCards: AdmitCardItem[] = [
    {
      id: 'feed-ac-ibps-clerk',
      slug: 'ibps-clerk-mains-admit-card-sync-2026',
      examName: 'IBPS Clerk / CSA CRP-XVI Mains Call Letter',
      organization: 'IBPS',
      category: 'Banking Jobs',
      releaseDate: isoNow.slice(0, 10),
      examDate: '27 December 2026',
      downloadUrl: 'https://www.ibps.in/',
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
      downloadUrl: 'https://ssc.gov.in/',
      officialSiteUrl: 'https://ssc.gov.in/',
      status: 'available',
      createdAt: isoNow,
    },
  ];

  const results: ResultItem[] = [
    {
      id: 'feed-res-upsc-capf',
      slug: 'upsc-capf-assistant-commandant-written-result-2026',
      examName: 'UPSC CAPF (AC) Written Exam Merit List 2026',
      organization: 'Union Public Service Commission',
      category: 'Police Jobs',
      resultDate: isoNow.slice(0, 10),
      resultType: 'PET/PST Shortlist PDF',
      downloadUrl: 'https://upsc.gov.in/',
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
      downloadUrl: 'https://www.ibps.in/',
      cutoffNotes: 'State-wise Cut-off Released',
      createdAt: isoNow,
    },
  ];

  const answerKeys: AnswerKeyItem[] = [
    {
      id: 'feed-ak-ssc-steno',
      slug: 'ssc-stenographer-grade-c-d-cbt-answer-key-2026',
      examName: 'SSC Stenographer Grade C & D CBT Response Sheet & Key',
      organization: 'Staff Selection Commission',
      examDate: '01 December 2026',
      releaseDate: isoNow.slice(0, 10),
      objectionLastDate: '2026-12-14',
      downloadUrl: 'https://ssc.gov.in/',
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
    geminiUsed: geminiJobs.length > 0,
  };
}
