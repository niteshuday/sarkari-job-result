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
import { isJobExpired } from '../shared/portalLogic';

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
    jobs: [
      {
        id: 'job-ssc-cgl-2026',
        slug: 'ssc-combined-graduate-level-cgl-2026-advt-2026-cgl',
        title: 'SSC Combined Graduate Level (CGL) Examination 2026',
        departmentName: 'Staff Selection Commission (SSC)',
        advtNumber: 'F.No. HQ-PPI03/2026-CGL',
        applicationStartDate: '2026-12-02',
        lastDateToApply: '2027-01-08',
        examDate: 'Tier-I: March 2027',
        salaryDetails: 'Pay Level 4 to Level 8 (Rs. 25,500 - 1,51,100)',
        totalVacancies: 17727,
        jobLocation: 'All India Ministries & Departments',
        state: 'All India',
        officialNotificationPdf: 'https://ssc.gov.in/',
        applyOnlineLink: 'https://ssc.gov.in/',
        category: 'SSC Jobs',
        qualifications: ['Graduates', 'SSC Jobs'],
        ageLimit: {
          minAge: 18,
          maxAge: 32,
          relaxationScSt: '5 Years',
          relaxationObc: '3 Years',
          relaxationPwd: '10 Years (As per Government Rules)',
        },
        shortDescription:
          'Recruitment for Group B and Group C posts including Assistant Section Officer, Income Tax Inspector, Sub-Inspector CBI, and Junior Statistical Officer.',
        sourcePortal: 'SSC Official Portal',
        isTrending: true,
        createdAt: '2026-12-05T07:30:00.000Z',
      },
      {
        id: 'job-rrb-ntpc-2026',
        slug: 'rrb-ntpc-graduate-undergraduate-recruitment-cen-05-2026',
        title: 'RRB NTPC Graduate & Undergraduate Recruitment 2026',
        departmentName: 'Railway Recruitment Board (RRB)',
        advtNumber: 'CEN 05/2026',
        applicationStartDate: '2026-12-01',
        lastDateToApply: '2027-01-12',
        examDate: 'CBT-1: February 2027',
        salaryDetails: 'Pay Level 2 to Level 6 (Rs. 19,900 - 35,400)',
        totalVacancies: 11558,
        jobLocation: '21 RRB Zones Across India',
        state: 'All India',
        officialNotificationPdf: 'https://indianrailways.gov.in/',
        applyOnlineLink: 'https://www.rrbapply.gov.in/',
        category: 'Railway Jobs',
        qualifications: ['12th Pass Jobs', 'Graduates', 'Railway Jobs'],
        ageLimit: {
          minAge: 18,
          maxAge: 33,
          relaxationScSt: '5 Years',
          relaxationObc: '3 Years',
          relaxationPwd: '10 Years (As per Government Rules)',
        },
        shortDescription:
          'Non-Technical Popular Categories recruitment for Station Master, Goods Train Manager, Chief Commercial cum Ticket Supervisor, and Junior Clerk.',
        sourcePortal: 'RRB Official Feed',
        isTrending: true,
        createdAt: '2026-12-04T09:00:00.000Z',
      },
      {
        id: 'job-upsc-cse-2026',
        slug: 'upsc-civil-services-preliminary-examination-2026',
        title: 'UPSC Engineering Services & Combined Geo-Scientist 2026',
        departmentName: 'Union Public Service Commission (UPSC)',
        advtNumber: 'Exam Notice No. 02/2026-ENGG',
        applicationStartDate: '2026-11-26',
        lastDateToApply: '2026-12-18',
        examDate: '14 February 2027',
        salaryDetails: 'Pay Level 10 (Rs. 56,100 - 1,77,500)',
        totalVacancies: 457,
        jobLocation: 'New Delhi & Central Engineering Cadres',
        state: 'Delhi',
        officialNotificationPdf: 'https://upsc.gov.in/',
        applyOnlineLink: 'https://upsconline.nic.in/',
        category: 'UPSC Jobs',
        qualifications: ['Engineers', 'Graduates', 'UPSC Jobs'],
        ageLimit: {
          minAge: 21,
          maxAge: 30,
          relaxationScSt: '5 Years',
          relaxationObc: '3 Years',
          relaxationPwd: '10 Years (As per Government Rules)',
        },
        shortDescription:
          'Recruitment to Indian Railway Management Service, Central Engineering Service, Military Engineer Services, and Central Power Engineering Service.',
        sourcePortal: 'UPSC Official Portal',
        isTrending: true,
        createdAt: '2026-12-03T10:15:00.000Z',
      },
      {
        id: 'job-ibps-so-2026',
        slug: 'ibps-specialist-officer-crp-spl-xvi-2026',
        title: 'IBPS Specialist Officer (CRP SPL-XVI) & Clerk Recruitment',
        departmentName: 'Institute of Banking Personnel Selection (IBPS)',
        advtNumber: 'IBPS/CRP-SPL/2026-27',
        applicationStartDate: '2026-11-22',
        lastDateToApply: '2026-12-10',
        examDate: 'Prelims: 28 December 2026',
        salaryDetails: 'JMGS-I Scale (Rs. 48,480 - 85,920)',
        totalVacancies: 6128,
        jobLocation: 'Public Sector Banks Nationwide',
        state: 'All India',
        officialNotificationPdf: 'https://www.ibps.in/',
        applyOnlineLink: 'https://www.ibps.in/',
        category: 'Banking Jobs',
        qualifications: ['Graduates', 'Engineers', 'Banking Jobs'],
        ageLimit: {
          minAge: 20,
          maxAge: 30,
          relaxationScSt: '5 Years',
          relaxationObc: '3 Years',
          relaxationPwd: '10 Years (As per Government Rules)',
        },
        shortDescription:
          'Specialist Officers (IT Officer, Agricultural Field Officer, Law Officer, HR/Personnel Officer) across 11 participating Public Sector Banks.',
        sourcePortal: 'IBPS Portal',
        isTrending: true,
        createdAt: '2026-12-02T11:00:00.000Z',
      },
      {
        id: 'job-up-police-si-2026',
        slug: 'upprpb-police-sub-inspector-constable-2026',
        title: 'UP Police Sub-Inspector & PAC Platoon Commander 2026',
        departmentName: 'Uttar Pradesh Police Recruitment & Promotion Board',
        advtNumber: 'PRPB-1-2026/SI',
        applicationStartDate: '2026-11-28',
        lastDateToApply: '2026-12-28',
        examDate: 'February 2027',
        salaryDetails: 'Pay Band Rs. 35,400 - 1,12,400 (Level 6)',
        totalVacancies: 4543,
        jobLocation: 'Uttar Pradesh',
        state: 'Uttar Pradesh',
        officialNotificationPdf: 'https://uppbpb.gov.in/',
        applyOnlineLink: 'https://uppbpb.gov.in/',
        category: 'Police Jobs',
        qualifications: ['Graduates', 'Police Jobs', 'State Government Jobs'],
        ageLimit: {
          minAge: 21,
          maxAge: 28,
          relaxationScSt: '5 Years (UP Domicile)',
          relaxationObc: '5 Years (UP Domicile)',
          relaxationPwd: 'As per State Govt Rules',
        },
        shortDescription:
          'Direct recruitment for Sub-Inspector (Civil Police), Platoon Commander PAC, and Fire Service Second Officer in Uttar Pradesh.',
        sourcePortal: 'UPPRPB State Portal',
        isTrending: true,
        createdAt: '2026-12-01T08:00:00.000Z',
      },
      {
        id: 'job-indian-navy-ssr-2026',
        slug: 'indian-navy-agniveer-ssr-mr-01-2027-batch',
        title: 'Indian Navy Agniveer SSR & MR (01/2027 Batch)',
        departmentName: 'Indian Navy (Ministry of Defence)',
        advtNumber: 'NAVY/AGNIVEER/01-2027',
        applicationStartDate: '2026-12-03',
        lastDateToApply: '2026-12-24',
        examDate: 'January 2027 (INET CBT)',
        salaryDetails: 'Rs. 30,000 - 40,000 + Seva Nidhi Package',
        totalVacancies: 3200,
        jobLocation: 'Naval Commands Across India',
        state: 'All India',
        officialNotificationPdf: 'https://www.joinindiannavy.gov.in/',
        applyOnlineLink: 'https://agniveernavy.cdac.in/',
        category: 'Defence Jobs',
        qualifications: ['10th Pass Jobs', '12th Pass Jobs', 'Defence Jobs'],
        ageLimit: {
          minAge: 17,
          maxAge: 21,
          relaxationScSt: 'As per Defence Recruitment Rules',
          relaxationObc: 'As per Defence Recruitment Rules',
          relaxationPwd: 'Not Applicable for Combatant Trades',
        },
        shortDescription:
          'Unmarried male and female candidates invited for Senior Secondary Recruit (10+2) and Matric Recruit (10th Pass) Naval entries.',
        sourcePortal: 'Join Indian Navy',
        isTrending: false,
        createdAt: '2026-12-04T14:20:00.000Z',
      },
      {
        id: 'job-isro-icrb-2026',
        slug: 'isro-scientist-engineer-sc-diploma-technical-assistant-2026',
        title: 'ISRO Scientist/Engineer SC & Technical Assistant Recruitment',
        departmentName: 'Indian Space Research Organisation (ISRO)',
        advtNumber: 'ISRO:ICRB:03(EMC):2026',
        applicationStartDate: '2026-11-25',
        lastDateToApply: '2026-12-22',
        examDate: 'January 2027',
        salaryDetails: 'Pay Level 7 to Level 10 (Rs. 44,900 - 1,77,500)',
        totalVacancies: 384,
        jobLocation: 'Bengaluru, Thiruvananthapuram & Sriharikota',
        state: 'Karnataka',
        officialNotificationPdf: 'https://www.isro.gov.in/Careers.html',
        applyOnlineLink: 'https://www.isro.gov.in/Careers.html',
        category: 'Engineers',
        qualifications: ['Engineers', 'Diploma Holders'],
        ageLimit: {
          minAge: 18,
          maxAge: 30,
          relaxationScSt: '5 Years',
          relaxationObc: '3 Years',
          relaxationPwd: '10 Years (As per Government Rules)',
        },
        shortDescription:
          'B.E./B.Tech graduates in Electronics, Mechanical, Computer Science and Diploma holders in Engineering for ISRO Centres.',
        sourcePortal: 'ISRO ICRB',
        isTrending: false,
        createdAt: '2026-11-25T10:00:00.000Z',
      },
      {
        id: 'job-rrb-alp-technician-2026',
        slug: 'rrb-technician-grade-i-iii-iti-diploma-2026',
        title: 'RRB Technician Grade-I Signal & Grade-III Recruitment 2026',
        departmentName: 'Railway Recruitment Board (RRB)',
        advtNumber: 'CEN 06/2026',
        applicationStartDate: '2026-11-18',
        lastDateToApply: '2026-12-19',
        examDate: 'February 2027',
        salaryDetails: 'Level 2 & Level 5 (Rs. 19,900 - 29,200 + Allowances)',
        totalVacancies: 14298,
        jobLocation: 'All Railway Zones',
        state: 'All India',
        officialNotificationPdf: 'https://indianrailways.gov.in/',
        applyOnlineLink: 'https://www.rrbapply.gov.in/',
        category: 'Railway Jobs',
        qualifications: ['10th Pass Jobs', 'Diploma Holders', 'Engineers', 'Railway Jobs'],
        ageLimit: {
          minAge: 18,
          maxAge: 36,
          relaxationScSt: '5 Years',
          relaxationObc: '3 Years',
          relaxationPwd: '10 Years (As per Government Rules)',
        },
        shortDescription:
          'Recruitment for Technician Grade-I Signal (Diploma/Engineering) and Technician Grade-III (10th + ITI) across Indian Railways.',
        sourcePortal: 'RRB Official Feed',
        isTrending: true,
        createdAt: '2026-11-21T08:30:00.000Z',
      },
      {
        id: 'job-maha-metro-diploma-2026',
        slug: 'maharashtra-psc-state-engineering-junior-engineer-2026',
        title: 'MPSC Maharashtra Junior Engineer & State Services 2026',
        departmentName: 'Maharashtra Public Service Commission (MPSC)',
        advtNumber: 'MPSC/ADVT-18/2026',
        applicationStartDate: '2026-11-29',
        lastDateToApply: '2026-12-30',
        examDate: 'March 2027',
        salaryDetails: 'Pay Matrix S-14 (Rs. 38,600 - 1,22,800)',
        totalVacancies: 1245,
        jobLocation: 'Mumbai, Pune, Nagpur & Across Maharashtra',
        state: 'Maharashtra',
        officialNotificationPdf: 'https://mpsc.gov.in/',
        applyOnlineLink: 'https://mpsconline.gov.in/',
        category: 'State Government Jobs',
        qualifications: ['Engineers', 'Diploma Holders', 'Graduates', 'State Government Jobs'],
        ageLimit: {
          minAge: 19,
          maxAge: 38,
          relaxationScSt: '5 Years (Backward Classes)',
          relaxationObc: '3 Years (Reserved Categories)',
          relaxationPwd: 'Up to 45 Years (As per State Rules)',
        },
        shortDescription:
          'Civil, Electrical, and Mechanical Junior Engineers along with State Administrative Gazetted Officer vacancies under Govt of Maharashtra.',
        sourcePortal: 'MPSC Official Portal',
        isTrending: false,
        createdAt: '2026-12-01T12:00:00.000Z',
      },
      {
        id: 'job-india-post-gds-2026',
        slug: 'india-post-gramin-dak-sevak-gds-10th-pass-2026',
        title: 'India Post Gramin Dak Sevak (GDS) Circle Recruitment 2026',
        departmentName: 'Department of Posts (Ministry of Communications)',
        advtNumber: 'DOP/GDS/CYCLE-VIII/2026',
        applicationStartDate: '2026-12-04',
        lastDateToApply: '2027-01-05',
        examDate: 'Merit-Based (10th Marks)',
        salaryDetails: 'TRCA Rs. 12,000 - 29,380',
        totalVacancies: 24500,
        jobLocation: '23 Postal Circles Across India',
        state: 'All India',
        officialNotificationPdf: 'https://indiapostgdsonline.gov.in/',
        applyOnlineLink: 'https://indiapostgdsonline.gov.in/',
        category: 'State Government Jobs',
        qualifications: ['10th Pass Jobs', 'State Government Jobs'],
        ageLimit: {
          minAge: 18,
          maxAge: 40,
          relaxationScSt: '5 Years',
          relaxationObc: '3 Years',
          relaxationPwd: '10 Years (As per Government Rules)',
        },
        shortDescription:
          'Branch Postmaster (BPM) and Assistant Branch Postmaster (ABPM) openings for 10th pass candidates with local language proficiency.',
        sourcePortal: 'India Post Portal',
        isTrending: true,
        createdAt: '2026-12-05T05:00:00.000Z',
      },
    ],
    expiredJobs: [
      {
        id: 'job-expired-sbi-po-nov',
        slug: 'sbi-probationary-officer-november-2026',
        title: 'SBI Probationary Officer (PO) Recruitment 2026-27',
        departmentName: 'State Bank of India (SBI)',
        advtNumber: 'CRPD/PO/2026-27/12',
        applicationStartDate: '2026-10-15',
        lastDateToApply: '2026-11-28',
        examDate: 'December 2026',
        salaryDetails: 'Basic Pay Rs. 48,480 + Allowances',
        totalVacancies: 600,
        jobLocation: 'All India',
        state: 'All India',
        officialNotificationPdf: 'https://sbi.co.in/careers',
        applyOnlineLink: 'https://sbi.co.in/careers',
        category: 'Banking Jobs',
        qualifications: ['Graduates', 'Banking Jobs'],
        ageLimit: {
          minAge: 21,
          maxAge: 30,
          relaxationScSt: '5 Years',
          relaxationObc: '3 Years',
          relaxationPwd: '10 Years',
        },
        shortDescription: 'Expired recruitment cycle archived automatically.',
        sourcePortal: 'SBI Careers',
        isTrending: false,
        createdAt: '2026-10-15T08:00:00.000Z',
      },
    ],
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
    syncLogs: [
      {
        id: 'sync-init-1',
        runType: 'scheduled_cron',
        sourcesChecked: 6,
        jobsAdded: 2,
        admitCardsAdded: 1,
        resultsAdded: 1,
        expiredCleaned: 1,
        status: 'success',
        summary:
          'Verified 6 recruitment feeds (SSC, UPSC, RRB, IBPS, State PSCs, India Post); archived 1 expired SBI PO posting.',
        executedAt: '2026-12-05T06:00:00.000Z',
      },
    ],
  };
}

let cachedDb: PortalDatabase | null = null;

function hydrateSeedFromPublicSnapshot(seed: PortalDatabase): PortalDatabase {
  try {
    if (!fs.existsSync(PUBLIC_SNAPSHOT_FILE)) return seed;
    const raw = fs.readFileSync(PUBLIC_SNAPSHOT_FILE, 'utf-8');
    const snap = JSON.parse(raw) as Record<string, unknown>;
    if (!snap || typeof snap !== 'object') return seed;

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
        typeof snap.expiredJobsCount === 'number' && Number.isFinite(snap.expiredJobsCount)
          ? Math.max(0, snap.expiredJobsCount)
          : seed.archivedExpiredCount ?? 0,
      jobs: Array.isArray(snap.jobs) ? (snap.jobs as JobPosting[]) : seed.jobs,
      expiredJobs: [],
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
