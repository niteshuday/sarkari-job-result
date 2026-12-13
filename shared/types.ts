export type QualificationFilter =
  | 'All'
  | '10th Pass Jobs'
  | '12th Pass Jobs'
  | 'Graduates'
  | 'Engineers'
  | 'Diploma Holders'
  | 'Railway Jobs'
  | 'Banking Jobs'
  | 'Police Jobs'
  | 'Defence Jobs'
  | 'SSC Jobs'
  | 'UPSC Jobs'
  | 'State Government Jobs';

export interface AgeLimitDetails {
  minAge: number;
  maxAge: number;
  relaxationScSt: string;
  relaxationObc: string;
  relaxationPwd: string;
}

export interface JobPosting {
  id: string;
  slug: string;
  title: string;
  departmentName: string;
  advtNumber: string;
  applicationStartDate: string; // YYYY-MM-DD
  lastDateToApply: string; // YYYY-MM-DD
  examDate: string;
  salaryDetails: string;
  totalVacancies: number;
  jobLocation: string;
  state: string;
  officialNotificationPdf: string;
  applyOnlineLink: string;
  category: string;
  qualifications: string[]; // e.g. ['Graduates', '12th Pass Jobs', 'SSC Jobs']
  ageLimit: AgeLimitDetails;
  shortDescription: string;
  sourcePortal: string;
  isTrending: boolean;
  createdAt: string; // ISO timestamp
}

export interface AdmitCardItem {
  id: string;
  slug: string;
  examName: string;
  organization: string;
  category: string;
  releaseDate: string;
  examDate: string;
  downloadUrl: string;
  officialSiteUrl: string;
  status: 'available' | 'upcoming';
  createdAt: string;
}

export interface ResultItem {
  id: string;
  slug: string;
  examName: string;
  organization: string;
  category: string;
  resultDate: string;
  resultType: string;
  downloadUrl: string;
  cutoffNotes: string;
  createdAt: string;
}

export interface AnswerKeyItem {
  id: string;
  slug: string;
  examName: string;
  organization: string;
  examDate: string;
  releaseDate: string;
  objectionLastDate: string;
  downloadUrl: string;
  createdAt: string;
}

export interface SyllabusItem {
  id: string;
  slug: string;
  examName: string;
  organization: string;
  examPattern: string;
  subjectsSummary: string;
  pdfUrl: string;
  updatedYear: number;
}

export interface AdmissionItem {
  id: string;
  slug: string;
  programName: string;
  conductingBody: string;
  admissionLevel: string;
  lastDate: string;
  eligibility: string;
  applyUrl: string;
  brochurePdfUrl: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  isFeatured: boolean;
}

export interface NotificationSubscriber {
  id: string;
  email: string;
  preferredCategory: string;
  preferredQualification: string;
  channel: 'email' | 'web_push' | 'both';
  subscribedAt: string;
}

export interface SyncLogEntry {
  id: string;
  runType: 'scheduled_cron' | 'manual_admin';
  sourcesChecked: number;
  jobsAdded: number;
  admitCardsAdded: number;
  resultsAdded: number;
  answerKeysAdded?: number;
  expiredCleaned: number;
  status: 'success' | 'partial' | 'failed';
  summary: string;
  executedAt: string;
}

export interface CronStatus {
  enabled: boolean;
  intervalHours: number;
  lastRunAt: string | null;
  nextRunAt: string;
  feedSources: Array<{
    id: string;
    name: string;
    authority: string;
    feedType: string;
    endpoint: string;
    status: 'active' | 'ready';
  }>;
}

export interface PortalPayload {
  jobs: JobPosting[];
  expiredJobsCount: number;
  admitCards: AdmitCardItem[];
  results: ResultItem[];
  answerKeys: AnswerKeyItem[];
  syllabus: SyllabusItem[];
  admissions: AdmissionItem[];
  categories: CategoryItem[];
  syncLogs: SyncLogEntry[];
  cronStatus: CronStatus;
  subscriberCount: number;
  customFeedUrl?: string | null;
  adminCredentialHash?: string | null;
}

export interface JobFilterInput {
  query: string;
  department: string;
  state: string;
  qualification: string;
  quickFilter: QualificationFilter;
  sortBy: 'latest' | 'closing_soon' | 'vacancies';
}
