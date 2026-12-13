import fs from 'fs';
import path from 'path';
import type {
  AdmitCardItem,
  AdmissionItem,
  AnswerKeyItem,
  CategoryItem,
  JobPosting,
  NotificationSubscriber,
  ResultItem,
  SyllabusItem,
  SyncLogEntry,
} from '../shared/types';
import {
  validateOfficialApplicationUrl,
  isJobExpired,
  validateOfficialRecruitmentUrl,
} from '../shared/portalLogic';

export interface PortalDatabase {
  adminCredentialHash: string | null;
  customFeedUrl: string | null;
  archivedExpiredCount?: number;
  jobs: JobPosting[];
  expiredJobs: JobPosting[];
  admitCards: AdmitCardItem[];
  results: ResultItem[];
  answerKeys: AnswerKeyItem[];
  syllabus: SyllabusItem[];
  admissions: AdmissionItem[];
  categories: CategoryItem[];
  subscribers: NotificationSubscriber[];
  syncLogs: SyncLogEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'portal-db.json');
const PUBLIC_SNAPSHOT_FILE = path.resolve(process.cwd(), 'public', 'feeds', 'jobs.json');
const LEGACY_SEEDED_JOB_IDS = new Set([
  'job-ssc-cgl-2026',
  'job-rrb-ntpc-2026',
  'job-upsc-cse-2026',
  'job-ibps-so-2026',
  'job-up-police-si-2026',
  'job-indian-navy-ssr-2026',
  'job-isro-icrb-2026',
  'job-rrb-alp-technician-2026',
  'job-maha-metro-diploma-2026',
  'job-india-post-gds-2026',
  'job-expired-sbi-po-nov',
]);

function isLegacySeedJob(job: JobPosting): boolean {
  return job.id.startsWith('feed-job-') || LEGACY_SEEDED_JOB_IDS.has(job.id);
}

function sanitizeJobLinks(job: JobPosting): JobPosting {
  return {
    ...job,
    applyOnlineLink: validateOfficialApplicationUrl(job.applyOnlineLink),
    officialNotificationPdf: validateOfficialRecruitmentUrl(job.officialNotificationPdf),
  };
}

function createInitialSeed(): PortalDatabase {
  return {
    adminCredentialHash: null,
    customFeedUrl:
      'https://raw.githubusercontent.com/niteshuday/sarkari-job-result/master/public/feeds/jobs.json',
    categories: [
      {
        id: 'cat-ssc',
        name: 'SSC Jobs',
        slug: 'ssc-jobs',
        description: 'Staff Selection Commission CGL, CHSL, MTS, GD & JE recruitments',
        isFeatured: true,
      },
      {
        id: 'cat-upsc',
        name: 'UPSC Jobs',
        slug: 'upsc-jobs',
        description: 'Union Public Service Commission Civil Services, NDA, CDS & IES',
        isFeatured: true,
      },
      {
        id: 'cat-railway',
        name: 'Railway Jobs',
        slug: 'railway-jobs',
        description: 'RRB NTPC, Group D, ALP, Technician & RPF vacancies',
        isFeatured: true,
      },
      {
        id: 'cat-banking',
        name: 'Banking Jobs',
        slug: 'banking-jobs',
        description: 'IBPS PO/Clerk, SBI, RBI Grade B & NABARD notifications',
        isFeatured: true,
      },
      {
        id: 'cat-police',
        name: 'Police Jobs',
        slug: 'police-jobs',
        description: 'CAPF, Delhi Police, State Police Constable & Sub-Inspector posts',
        isFeatured: true,
      },
      {
        id: 'cat-defence',
        name: 'Defence Jobs',
        slug: 'defence-jobs',
        description: 'Indian Army, Navy, Air Force Agniveer & AFCAT openings',
        isFeatured: true,
      },
      {
        id: 'cat-state',
        name: 'State Government Jobs',
        slug: 'state-government-jobs',
        description: 'State PSC, Teaching, Secretariat & District Court recruitments',
        isFeatured: true,
      },
      {
        id: 'cat-eng',
        name: 'Engineers',
        slug: 'engineering-psu',
        description: 'ISRO, DRDO, GATE PSU, NTPC & BHEL Technical Executive roles',
        isFeatured: true,
      },
    ],
    jobs: [],
    expiredJobs: [],
    admitCards: [
      {
        id: 'ac-1',
        slug: 'ssc-chsl-tier-ii-admit-card-2026',
        examName: 'SSC CHSL (10+2) Tier-II Examination Admit Card 2026',
        organization: 'Staff Selection Commission',
        category: 'SSC Jobs',
        releaseDate: '2026-12-04',
        examDate: '14 December 2026',
        downloadUrl: 'https://ssc.gov.in/',
        officialSiteUrl: 'https://ssc.gov.in/',
        status: 'available',
        createdAt: '2026-12-04T09:00:00.000Z',
      },
      {
        id: 'ac-2',
        slug: 'ibps-po-interview-call-letter-2026',
        examName: 'IBPS PO/MT CRP-XV Phase-III Interview Call Letter',
        organization: 'IBPS',
        category: 'Banking Jobs',
        releaseDate: '2026-12-03',
        examDate: '18-24 December 2026',
        downloadUrl: 'https://www.ibps.in/',
        officialSiteUrl: 'https://www.ibps.in/',
        status: 'available',
        createdAt: '2026-12-03T10:00:00.000Z',
      },
      {
        id: 'ac-3',
        slug: 'rrb-je-cbt-2-city-intimation-admit-card-2026',
        examName: 'RRB Junior Engineer (JE) CBT-2 E-Call Letter & Exam City',
        organization: 'Railway Recruitment Board',
        category: 'Railway Jobs',
        releaseDate: '2026-12-02',
        examDate: '21 December 2026',
        downloadUrl: 'https://www.rrbapply.gov.in/',
        officialSiteUrl: 'https://indianrailways.gov.in/',
        status: 'available',
        createdAt: '2026-12-02T11:30:00.000Z',
      },
      {
        id: 'ac-4',
        slug: 'upsc-cds-i-admit-card-upcoming-2027',
        examName: 'UPSC Combined Defence Services (CDS-I) Admit Card',
        organization: 'UPSC',
        category: 'Defence Jobs',
        releaseDate: '2026-12-20',
        examDate: 'January 2027',
        downloadUrl: 'https://upsconline.nic.in/',
        officialSiteUrl: 'https://upsc.gov.in/',
        status: 'upcoming',
        createdAt: '2026-12-01T12:00:00.000Z',
      },
    ],
    results: [
      {
        id: 'res-1',
        slug: 'ssc-mts-havaldar-final-result-2026',
        examName: 'SSC MTS & Havaldar (CBIC & CBN) Final Merit List 2026',
        organization: 'Staff Selection Commission',
        category: 'SSC Jobs',
        resultDate: '2026-12-05',
        resultType: 'Final Merit List & Cut-off',
        downloadUrl: 'https://ssc.gov.in/',
        cutoffNotes: 'UR: 138.5 | OBC: 134.2 | SC: 126.0',
        createdAt: '2026-12-05T07:00:00.000Z',
      },
      {
        id: 'res-2',
        slug: 'sbi-clerk-junior-associate-mains-result-2026',
        examName: 'SBI Junior Associate (Customer Support & Sales) Mains Result',
        organization: 'State Bank of India',
        category: 'Banking Jobs',
        resultDate: '2026-12-03',
        resultType: 'Mains Scorecard & Roll Numbers',
        downloadUrl: 'https://sbi.co.in/careers',
        cutoffNotes: 'State-wise Cut-off PDF Released',
        createdAt: '2026-12-03T15:00:00.000Z',
      },
      {
        id: 'res-3',
        slug: 'upsc-nda-na-ii-written-result-2026',
        examName: 'UPSC NDA & NA (II) Written Examination Result 2026',
        organization: 'Union Public Service Commission',
        category: 'Defence Jobs',
        resultDate: '2026-11-29',
        resultType: 'Qualified Roll Numbers for SSB',
        downloadUrl: 'https://upsc.gov.in/',
        cutoffNotes: 'SSB Interview Registration Open',
        createdAt: '2026-11-29T16:00:00.000Z',
      },
      {
        id: 'res-4',
        slug: 'rrb-alp-cbt-1-scorecard-result-2026',
        examName: 'RRB Assistant Loco Pilot (ALP) CBT-1 Normalized Result',
        organization: 'Railway Recruitment Board',
        category: 'Railway Jobs',
        resultDate: '2026-11-27',
        resultType: 'CBT-1 Shortlist for CBT-2',
        downloadUrl: 'https://www.rrbapply.gov.in/',
        cutoffNotes: 'Zone-wise Normalized Cut-off Available',
        createdAt: '2026-11-27T12:00:00.000Z',
      },
    ],
    answerKeys: [
      {
        id: 'ak-1',
        slug: 'ssc-je-paper-ii-provisional-answer-key-2026',
        examName: 'SSC Junior Engineer (Civil/Mech/Elec) Paper-II Answer Key',
        organization: 'Staff Selection Commission',
        examDate: '28 November 2026',
        releaseDate: '2026-12-04',
        objectionLastDate: '2026-12-11',
        downloadUrl: 'https://ssc.gov.in/',
        createdAt: '2026-12-04T11:00:00.000Z',
      },
      {
        id: 'ak-2',
        slug: 'ctet-december-2026-official-answer-key',
        examName: 'CBSE CTET Paper I & Paper II Official Answer Key',
        organization: 'CBSE',
        examDate: '24 November 2026',
        releaseDate: '2026-12-02',
        objectionLastDate: '2026-12-09',
        downloadUrl: 'https://ctet.nic.in/',
        createdAt: '2026-12-02T10:00:00.000Z',
      },
      {
        id: 'ak-3',
        slug: 'rpf-sub-inspector-cbt-answer-key-2026',
        examName: 'RPF Sub-Inspector (Exe) CBT Response Sheet & Key',
        organization: 'Railway Protection Force / RRB',
        examDate: '19 November 2026',
        releaseDate: '2026-11-30',
        objectionLastDate: '2026-12-07',
        downloadUrl: 'https://www.rrbapply.gov.in/',
        createdAt: '2026-11-30T14:00:00.000Z',
      },
    ],
    syllabus: [
      {
        id: 'syl-1',
        slug: 'upsc-cse-prelims-mains-syllabus-pdf',
        examName: 'UPSC Civil Services (IAS/IPS) Prelims & Mains Syllabus',
        organization: 'Union Public Service Commission',
        examPattern: 'Prelims (GS + CSAT) + Mains (9 Papers) + Interview',
        subjectsSummary: 'Indian Polity, Economy, History, Geography, Science & Tech, Ethics, Essay & Optional Subject.',
        pdfUrl: 'https://upsc.gov.in/examinations/revised-syllabus-scheme',
        updatedYear: 2026,
      },
      {
        id: 'syl-2',
        slug: 'ssc-cgl-tier-1-2-revised-syllabus-pdf',
        examName: 'SSC CGL Tier-I & Tier-II Revised Syllabus & Pattern',
        organization: 'Staff Selection Commission',
        examPattern: 'Tier-I (100 Q / 200 Marks) + Tier-II (Mathematical, Reasoning, English, GA, Computer)',
        subjectsSummary: 'Quantitative Aptitude, General Intelligence, English Comprehension, General Awareness, Computer Knowledge.',
        pdfUrl: 'https://ssc.gov.in/',
        updatedYear: 2026,
      },
      {
        id: 'syl-3',
        slug: 'rrb-ntpc-cbt-1-2-syllabus-pdf',
        examName: 'RRB NTPC CBT-1 & CBT-2 Complete Syllabus',
        organization: 'Railway Recruitment Board',
        examPattern: 'CBT-1 (100 Q, 90 Min) + CBT-2 (120 Q, 90 Min) + Skill Test',
        subjectsSummary: 'Mathematics, General Intelligence & Reasoning, General Awareness (Current Affairs, Indian Railways, Science).',
        pdfUrl: 'https://indianrailways.gov.in/',
        updatedYear: 2026,
      },
      {
        id: 'syl-4',
        slug: 'ibps-po-clerk-banking-syllabus-pdf',
        examName: 'IBPS PO & Clerk Prelims + Mains Banking Syllabus',
        organization: 'IBPS',
        examPattern: 'Prelims (100 Marks) + Mains (Objective + Descriptive Letter/Essay)',
        subjectsSummary: 'Data Analysis & Interpretation, Reasoning & Computer Aptitude, Banking & Financial Awareness, English.',
        pdfUrl: 'https://www.ibps.in/',
        updatedYear: 2026,
      },
    ],
    admissions: [
      {
        id: 'adm-1',
        slug: 'cuet-ug-2027-central-university-admission',
        programName: 'CUET (UG) 2027 Central & State University Admissions',
        conductingBody: 'National Testing Agency (NTA)',
        admissionLevel: 'Undergraduate (BA / B.Sc / B.Com / B.Tech)',
        lastDate: '2027-01-25',
        eligibility: '12th Pass or Appearing from Recognized Board',
        applyUrl: 'https://exams.nta.ac.in/CUET-UG/',
        brochurePdfUrl: 'https://exams.nta.ac.in/CUET-UG/',
      },
      {
        id: 'adm-2',
        slug: 'jee-main-2027-session-1-engineering-admission',
        programName: 'JEE (Main) 2027 Session-1 B.E. / B.Tech & B.Arch Admission',
        conductingBody: 'National Testing Agency (NTA)',
        admissionLevel: 'NITs / IIITs / GFTIs Engineering Entrance',
        lastDate: '2026-12-26',
        eligibility: '12th Pass / Appearing with Physics, Chemistry & Mathematics',
        applyUrl: 'https://jeemain.nta.nic.in/',
        brochurePdfUrl: 'https://jeemain.nta.nic.in/',
      },
      {
        id: 'adm-3',
        slug: 'up-polytechnic-jeecup-2027-diploma-admission',
        programName: 'JEECUP 2027 Government Polytechnic Diploma Admission',
        conductingBody: 'Joint Entrance Examination Council, UP',
        admissionLevel: '3-Year Engineering & Pharmacy Diploma',
        lastDate: '2027-02-15',
        eligibility: '10th / 12th Pass (Group-wise)',
        applyUrl: 'https://jeecup.admissions.nic.in/',
        brochurePdfUrl: 'https://jeecup.admissions.nic.in/',
      },
      {
        id: 'adm-4',
        slug: 'ignou-january-2027-odl-online-admission',
        programName: 'IGNOU January 2027 Session UG, PG & Diploma Admissions',
        conductingBody: 'Indira Gandhi National Open University',
        admissionLevel: 'Distance & Online University Degrees',
        lastDate: '2027-01-31',
        eligibility: '12th Pass (UG) / Bachelor Degree (PG)',
        applyUrl: 'https://ignouadmission.samarth.edu.in/',
        brochurePdfUrl: 'https://ignou.ac.in/',
      },
    ],
    subscribers: [],
    syncLogs: [],
  };
}

let cachedDb: PortalDatabase | null = null;

function hydrateSeedFromPublicSnapshot(seed: PortalDatabase): PortalDatabase {
  try {
    if (!fs.existsSync(PUBLIC_SNAPSHOT_FILE)) return seed;
    const raw = fs.readFileSync(PUBLIC_SNAPSHOT_FILE, 'utf-8');
    const snap = JSON.parse(raw) as Record<string, unknown>;
    if (!snap || typeof snap !== 'object') return seed;
    const snapshotJobs = Array.isArray(snap.jobs) ? (snap.jobs as JobPosting[]) : [];
    const containsOnlyLegacyJobs =
      snapshotJobs.length > 0 && snapshotJobs.every(isLegacySeedJob);

    return {
      ...seed,
      adminCredentialHash:
        typeof snap.adminCredentialHash === 'string' && snap.adminCredentialHash.trim()
          ? snap.adminCredentialHash.trim()
          : seed.adminCredentialHash,
      customFeedUrl:
        typeof snap.customFeedUrl === 'string'
          ? snap.customFeedUrl
          : snap.customFeedUrl === null
            ? null
            : seed.customFeedUrl,
      archivedExpiredCount:
        containsOnlyLegacyJobs
          ? 0
          : typeof snap.expiredJobsCount === 'number' && Number.isFinite(snap.expiredJobsCount)
          ? Math.max(0, snap.expiredJobsCount)
          : seed.archivedExpiredCount ?? 0,
      jobs: Array.isArray(snap.jobs)
        ? snapshotJobs.filter((job) => !isLegacySeedJob(job)).map(sanitizeJobLinks)
        : seed.jobs,
      expiredJobs: Array.isArray(snap.expiredJobs)
        ? (snap.expiredJobs as JobPosting[])
            .filter((job) => !isLegacySeedJob(job))
            .map(sanitizeJobLinks)
        : [],
      admitCards: Array.isArray(snap.admitCards)
        ? (snap.admitCards as AdmitCardItem[])
        : seed.admitCards,
      results: Array.isArray(snap.results)
        ? (snap.results as ResultItem[])
        : seed.results,
      answerKeys: Array.isArray(snap.answerKeys)
        ? (snap.answerKeys as AnswerKeyItem[])
        : seed.answerKeys,
      syllabus: Array.isArray(snap.syllabus)
        ? (snap.syllabus as SyllabusItem[])
        : seed.syllabus,
      admissions: Array.isArray(snap.admissions)
        ? (snap.admissions as AdmissionItem[])
        : seed.admissions,
      categories:
        Array.isArray(snap.categories) && snap.categories.length > 0
          ? (snap.categories as CategoryItem[])
          : seed.categories,
      syncLogs: Array.isArray(snap.syncLogs)
        ? (snap.syncLogs as SyncLogEntry[])
        : seed.syncLogs,
    };
  } catch {
    return seed;
  }
}

export function readDatabase(): PortalDatabase {
  if (cachedDb) return cachedDb;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      const seed = hydrateSeedFromPublicSnapshot(createInitialSeed());
      fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), 'utf-8');
      cachedDb = seed;
      return cachedDb;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    cachedDb = JSON.parse(raw) as PortalDatabase;
    const jobs = cachedDb.jobs
      .filter((job) => !isLegacySeedJob(job))
      .map(sanitizeJobLinks);
    const expiredJobs = cachedDb.expiredJobs
      .filter((job) => !isLegacySeedJob(job))
      .map(sanitizeJobLinks);
    const changed =
      jobs.length !== cachedDb.jobs.length ||
      expiredJobs.length !== cachedDb.expiredJobs.length ||
      jobs.some((job, index) =>
        job.applyOnlineLink !== cachedDb?.jobs[index]?.applyOnlineLink ||
        job.officialNotificationPdf !== cachedDb?.jobs[index]?.officialNotificationPdf
      ) ||
      expiredJobs.some((job, index) =>
        job.applyOnlineLink !== cachedDb?.expiredJobs[index]?.applyOnlineLink ||
        job.officialNotificationPdf !== cachedDb?.expiredJobs[index]?.officialNotificationPdf
      );
    if (changed) {
      cachedDb.jobs = jobs;
      cachedDb.expiredJobs = expiredJobs;
      writeDatabase(cachedDb);
    }
    return cachedDb;
  } catch {
    cachedDb = hydrateSeedFromPublicSnapshot(createInitialSeed());
    return cachedDb;
  }
}

export function writeDatabase(db: PortalDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
  cachedDb = db;
}

export function cleanupExpiredJobsInDb(now: Date = new Date()): number {
  const db = readDatabase();
  const active: JobPosting[] = [];
  let moved = 0;

  for (const job of db.jobs) {
    if (isJobExpired(job.lastDateToApply, now)) {
      db.expiredJobs.unshift(job);
      moved += 1;
    } else {
      active.push(job);
    }
  }

  if (moved > 0) {
    db.jobs = active;
    writeDatabase(db);
  }
  return moved;
}
