import {
  Edit3,
  ExternalLink,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { hashAdminPassword, verifyAdminPasswordHash } from '../../shared/adminCrypto';
import { slugifyJobTitle, validateSafeHttpUrl } from '../../shared/portalLogic';
import type {
  AdmissionItem,
  AdmitCardItem,
  AnswerKeyItem,
  CategoryItem,
  JobPosting,
  PortalPayload,
  ResultItem,
  SyllabusItem,
} from '../../shared/types';
import {
  commitRepoFeedFile,
  fetchRemoteJobsSnapshot,
  GITHUB_RAW_FEED_URL,
  GITHUB_REPO_NAME,
  GITHUB_REPO_OWNER,
  LOCAL_ADMIN_HASH_KEY,
  SESSION_GITHUB_PAT_KEY,
  triggerGitHubDailySync,
} from '../utils/githubAdminSync';
import { VacancyCharts } from './VacancyCharts';

interface AdminPanelProps {
  portal: PortalPayload;
  token: string | null;
  isDark: boolean;
  onAuthToken: (token: string | null) => void;
  onRefreshPortal: (bustStaticCache?: boolean) => Promise<void>;
  onApplyStaticSnapshot: (raw: Record<string, unknown>) => void;
  onToast: (message: string) => void;
}

type AdminTab =
  | 'analytics'
  | 'jobs'
  | 'admit-cards'
  | 'results'
  | 'answer-keys'
  | 'syllabus'
  | 'admissions'
  | 'categories';

const QUALIFICATION_TAGS = [
  '10th Pass Jobs',
  '12th Pass Jobs',
  'Graduates',
  'Engineers',
  'Diploma Holders',
  'Railway Jobs',
  'Banking Jobs',
  'Police Jobs',
  'Defence Jobs',
  'SSC Jobs',
  'UPSC Jobs',
  'State Government Jobs',
];

const EMPTY_JOB_FORM = {
  id: '',
  title: '',
  departmentName: '',
  advtNumber: '',
  category: 'SSC Jobs',
  applicationStartDate: '2026-12-05',
  lastDateToApply: '2027-01-20',
  examDate: 'March 2027',
  salaryDetails: 'Pay Level 6 (Rs. 35,400 - 1,12,400)',
  totalVacancies: '500',
  jobLocation: 'All India',
  state: 'All India',
  minAge: '18',
  maxAge: '30',
  relaxationScSt: '5 Years',
  relaxationObc: '3 Years',
  relaxationPwd: '10 Years (As per Government Rules)',
  officialNotificationPdf: 'https://ssc.gov.in/',
  applyOnlineLink: 'https://ssc.gov.in/login',
  shortDescription: '',
  qualifications: ['Graduates'] as string[],
  isTrending: true,
};

export function AdminPanel({
  portal,
  token,
  isDark,
  onAuthToken,
  onRefreshPortal,
  onApplyStaticSnapshot,
  onToast,
}: AdminPanelProps) {
  const [authStatus, setAuthStatus] = useState<{
    loading: boolean;
    needsBootstrap: boolean;
    envConfigured: boolean;
    staticHosting: boolean;
  }>({ loading: true, needsBootstrap: false, envConfigured: false, staticHosting: false });

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupGithubToken, setSetupGithubToken] = useState('');
  const [storedJsonHash, setStoredJsonHash] = useState<string | null>(
    portal.adminCredentialHash ?? null
  );
  const [hashInRepo, setHashInRepo] = useState<boolean>(
    Boolean(portal.adminCredentialHash)
  );
  const [githubToken, setGithubToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return window.sessionStorage.getItem(SESSION_GITHUB_PAT_KEY) || '';
  });
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const patInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [syncing, setSyncing] = useState(false);
  const [customFeedUrl, setCustomFeedUrl] = useState(portal.customFeedUrl ?? '');

  // Job Form State
  const [jobForm, setJobForm] = useState(EMPTY_JOB_FORM);
  const [savingJob, setSavingJob] = useState(false);

  // Simple Sub-Entity Forms
  const [admitForm, setAdmitForm] = useState({
    examName: '',
    organization: '',
    examDate: '',
    downloadUrl: 'https://ssc.gov.in/',
    status: 'available',
  });

  const [resultForm, setResultForm] = useState({
    examName: '',
    organization: '',
    resultType: 'Final Merit List',
    cutoffNotes: 'Cut-off PDF Attached',
    downloadUrl: 'https://ssc.gov.in/',
  });

  const [keyForm, setKeyForm] = useState({
    examName: '',
    organization: '',
    examDate: '',
    objectionLastDate: '',
    downloadUrl: 'https://ssc.gov.in/',
  });

  const [syllabusForm, setSyllabusForm] = useState({
    examName: '',
    organization: '',
    examPattern: '',
    subjectsSummary: '',
    pdfUrl: 'https://upsc.gov.in/',
    updatedYear: '2026',
  });

  const [admissionForm, setAdmissionForm] = useState({
    programName: '',
    conductingBody: '',
    admissionLevel: 'Undergraduate Entrance',
    lastDate: '2027-01-31',
    eligibility: '12th Pass',
    applyUrl: 'https://exams.nta.ac.in/',
  });

  const [categoryForm, setCategoryForm] = useState({
    name: '',
    description: '',
  });

  useEffect(() => {
    let mounted = true;
    fetch('/api/admin/status')
      .then(async (res) => {
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          throw new Error('static');
        }
        return res.json();
      })
      .then((data) => {
        if (!mounted) return;
        setAuthStatus({
          loading: false,
          needsBootstrap: Boolean(data.needsBootstrap),
          envConfigured: Boolean(data.envConfigured),
          staticHosting: false,
        });
      })
      .catch(async () => {
        const remoteSnap = await fetchRemoteJobsSnapshot(true);
        if (!mounted) return;
        const remoteHash =
          typeof remoteSnap?.adminCredentialHash === 'string' &&
          remoteSnap.adminCredentialHash.trim()
            ? remoteSnap.adminCredentialHash.trim()
            : null;
        const propHash = portal.adminCredentialHash?.trim() || null;
        const localHash =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(LOCAL_ADMIN_HASH_KEY)
            : null;
        const resolvedHash = remoteHash || propHash || localHash;

        setStoredJsonHash(resolvedHash);
        setHashInRepo(Boolean(remoteHash || propHash));
        setAuthStatus({
          loading: false,
          needsBootstrap: !resolvedHash,
          envConfigured: false,
          staticHosting: true,
        });
      });
    return () => {
      mounted = false;
    };
  }, [portal.adminCredentialHash]);

  const updateSessionGithubToken = (next: string) => {
    setGithubToken(next);
    if (typeof window !== 'undefined') {
      if (next.trim()) {
        window.sessionStorage.setItem(SESSION_GITHUB_PAT_KEY, next.trim());
      } else {
        window.sessionStorage.removeItem(SESSION_GITHUB_PAT_KEY);
      }
    }
  };

  const requireGithubPatForStaticWrite = (): string | null => {
    const clean = githubToken.trim();
    if (!clean) {
      onToast(
        'Enter your GitHub Personal Access Token above to save changes to jobs.json or trigger sync.'
      );
      patInputRef.current?.focus();
      return null;
    }
    return clean;
  };

  const authHeaders = (): Record<string, string> => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });

  const handleBootstrap = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (password.length < 8) {
      setAuthError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      if (authStatus.staticHosting) {
        const hash = await hashAdminPassword(password);
        const pat = setupGithubToken.trim();
        if (pat) {
          const updatedSnap = await commitRepoFeedFile(
            pat,
            (current) => ({
              ...current,
              adminCredentialHash: hash,
            }),
            'chore: set admin password hash in public/feeds/jobs.json'
          );
          updateSessionGithubToken(pat);
          if (typeof window !== 'undefined') {
            window.localStorage.removeItem(LOCAL_ADMIN_HASH_KEY);
          }
          setStoredJsonHash(hash);
          setHashInRepo(true);
          onApplyStaticSnapshot(updatedSnap);
          onToast('Admin password saved in public/feeds/jobs.json and signed in.');
        } else {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(LOCAL_ADMIN_HASH_KEY, hash);
          }
          setStoredJsonHash(hash);
          setHashInRepo(false);
          onToast(
            'Admin password created for this browser. Connect a GitHub token to save it to jobs.json.'
          );
        }
        setPassword('');
        setConfirmPassword('');
        setSetupGithubToken('');
        setAuthStatus((prev) => ({ ...prev, needsBootstrap: false }));
        onAuthToken('static-admin-session');
        return;
      }

      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Setup failed.');
      } else {
        setPassword('');
        setConfirmPassword('');
        setAuthStatus((prev) => ({ ...prev, needsBootstrap: false }));
        onAuthToken(data.token);
        onToast('Admin account configured and signed in.');
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Network error during setup.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      if (authStatus.staticHosting) {
        const targetHash = storedJsonHash || portal.adminCredentialHash || null;
        if (!targetHash) {
          setAuthStatus((prev) => ({ ...prev, needsBootstrap: true }));
          setAuthError('No admin password configured yet. Please create one first.');
          return;
        }
        const ok = await verifyAdminPasswordHash(password, targetHash);
        if (!ok) {
          setAuthError('Invalid admin password.');
          return;
        }
        setPassword('');
        onAuthToken('static-admin-session');
        onToast('Signed in to Admin Panel.');
        return;
      }

      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Invalid credentials.');
      } else {
        setPassword('');
        onAuthToken(data.token);
        onToast('Signed in to Admin Panel.');
      }
    } catch {
      setAuthError('Network error during sign-in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRunSync = async () => {
    setSyncing(true);
    try {
      if (authStatus.staticHosting) {
        const pat = requireGithubPatForStaticWrite();
        if (!pat) return;

        const cleanFeedUrl = customFeedUrl.trim();
        const currentFeedUrl = (portal.customFeedUrl ?? '').trim();
        if (cleanFeedUrl !== currentFeedUrl || (!hashInRepo && storedJsonHash)) {
          const updatedSnap = await commitRepoFeedFile(
            pat,
            (current) => ({
              ...current,
              ...(storedJsonHash && !current.adminCredentialHash
                ? { adminCredentialHash: storedJsonHash }
                : {}),
              customFeedUrl: cleanFeedUrl || null,
            }),
            'chore: update feed configuration from Admin Panel'
          );
          if (storedJsonHash) setHashInRepo(true);
          onApplyStaticSnapshot(updatedSnap);
        }

        onToast('Triggering Daily Sync workflow on GitHub Actions...');
        const result = await triggerGitHubDailySync(pat);
        if (result.completed) {
          await onRefreshPortal(true);
          onToast(
            result.conclusion === 'success'
              ? 'GitHub Actions job sync completed and feed refreshed!'
              : `GitHub Actions sync finished with status: ${result.conclusion || 'unknown'}.`
          );
        } else {
          onToast(
            'Daily Sync workflow started on GitHub Actions! Click Refresh Feed in ~30 seconds.'
          );
        }
        return;
      }

      const res = await fetch('/api/admin/sync', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ customFeedUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Sync failed.');
      } else {
        await onRefreshPortal();
        onToast(data.summary || 'Daily sync completed.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Sync request failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveJob = async (e: FormEvent) => {
    e.preventDefault();
    setSavingJob(true);
    try {
      if (authStatus.staticHosting) {
        const pat = requireGithubPatForStaticWrite();
        if (!pat) return;
        const isEdit = Boolean(jobForm.id);
        const updatedSnap = await commitRepoFeedFile(
          pat,
          (current) => {
            const existingJobs = Array.isArray(current.jobs)
              ? ([...current.jobs] as JobPosting[])
              : [];
            if (isEdit) {
              const idx = existingJobs.findIndex((j) => j.id === jobForm.id);
              if (idx === -1) throw new Error('Job not found in jobs.json.');
              const prev = existingJobs[idx];
              existingJobs[idx] = {
                ...prev,
                title: jobForm.title.trim() || prev.title,
                departmentName: jobForm.departmentName.trim() || prev.departmentName,
                advtNumber: jobForm.advtNumber.trim() || prev.advtNumber,
                category: jobForm.category || prev.category,
                applicationStartDate:
                  jobForm.applicationStartDate || prev.applicationStartDate,
                lastDateToApply: jobForm.lastDateToApply || prev.lastDateToApply,
                examDate: jobForm.examDate.trim() || prev.examDate,
                salaryDetails: jobForm.salaryDetails.trim() || prev.salaryDetails,
                totalVacancies: Math.max(1, Number(jobForm.totalVacancies) || 1),
                jobLocation: jobForm.jobLocation.trim() || prev.jobLocation,
                state: jobForm.state.trim() || prev.state,
                officialNotificationPdf: validateSafeHttpUrl(
                  jobForm.officialNotificationPdf
                ),
                applyOnlineLink: validateSafeHttpUrl(jobForm.applyOnlineLink),
                qualifications:
                  jobForm.qualifications.length > 0
                    ? jobForm.qualifications
                    : prev.qualifications,
                ageLimit: {
                  minAge: Number(jobForm.minAge) || prev.ageLimit.minAge,
                  maxAge: Number(jobForm.maxAge) || prev.ageLimit.maxAge,
                  relaxationScSt: jobForm.relaxationScSt || prev.ageLimit.relaxationScSt,
                  relaxationObc: jobForm.relaxationObc || prev.ageLimit.relaxationObc,
                  relaxationPwd: jobForm.relaxationPwd || prev.ageLimit.relaxationPwd,
                },
                shortDescription:
                  jobForm.shortDescription.trim() || prev.shortDescription,
                isTrending: Boolean(jobForm.isTrending),
              };
            } else {
              const title = jobForm.title.trim();
              const advtNumber = jobForm.advtNumber.trim();
              const newJob: JobPosting = {
                id: `job-${Date.now().toString(36)}`,
                slug: slugifyJobTitle(title, advtNumber),
                title,
                departmentName: jobForm.departmentName.trim(),
                advtNumber,
                applicationStartDate:
                  jobForm.applicationStartDate || new Date().toISOString().slice(0, 10),
                lastDateToApply: jobForm.lastDateToApply,
                examDate: jobForm.examDate.trim() || 'To Be Notified',
                salaryDetails: jobForm.salaryDetails.trim() || 'As per Govt Pay Matrix',
                totalVacancies: Math.max(1, Number(jobForm.totalVacancies) || 1),
                jobLocation: jobForm.jobLocation.trim() || 'All India',
                state: jobForm.state.trim() || 'All India',
                officialNotificationPdf: validateSafeHttpUrl(
                  jobForm.officialNotificationPdf || 'https://ncs.gov.in/'
                ),
                applyOnlineLink: validateSafeHttpUrl(
                  jobForm.applyOnlineLink || 'https://ncs.gov.in/'
                ),
                category: jobForm.category || 'State Government Jobs',
                qualifications:
                  jobForm.qualifications.length > 0
                    ? jobForm.qualifications
                    : ['Graduates'],
                ageLimit: {
                  minAge: Math.max(16, Number(jobForm.minAge) || 18),
                  maxAge: Math.max(18, Number(jobForm.maxAge) || 30),
                  relaxationScSt: jobForm.relaxationScSt || '5 Years',
                  relaxationObc: jobForm.relaxationObc || '3 Years',
                  relaxationPwd: jobForm.relaxationPwd || 'As per Government Rules',
                },
                shortDescription:
                  jobForm.shortDescription.trim() ||
                  `${jobForm.departmentName.trim()} recruitment notification (${advtNumber}).`,
                sourcePortal: 'Admin Published',
                isTrending: Boolean(jobForm.isTrending),
                createdAt: new Date().toISOString(),
              };
              existingJobs.unshift(newJob);
            }
            return {
              ...current,
              ...(storedJsonHash && !current.adminCredentialHash
                ? { adminCredentialHash: storedJsonHash }
                : {}),
              jobs: existingJobs,
            };
          },
          isEdit
            ? `chore: update job ${jobForm.title.trim()}`
            : `feat: publish job ${jobForm.title.trim()}`
        );
        if (storedJsonHash) setHashInRepo(true);
        setJobForm(EMPTY_JOB_FORM);
        onApplyStaticSnapshot(updatedSnap);
        onToast(
          isEdit
            ? 'Job notification updated in public/feeds/jobs.json.'
            : 'New government job published to public/feeds/jobs.json.'
        );
        return;
      }

      const isEdit = Boolean(jobForm.id);
      const url = isEdit ? `/api/admin/jobs/${jobForm.id}` : '/api/admin/jobs';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify({
          ...jobForm,
          totalVacancies: Number(jobForm.totalVacancies) || 1,
          minAge: Number(jobForm.minAge) || 18,
          maxAge: Number(jobForm.maxAge) || 30,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Could not save job.');
      } else {
        setJobForm(EMPTY_JOB_FORM);
        await onRefreshPortal();
        onToast(isEdit ? 'Job notification updated.' : 'New government job published.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Network error saving job.');
    } finally {
      setSavingJob(false);
    }
  };

  const startEditJob = (job: JobPosting) => {
    setJobForm({
      id: job.id,
      title: job.title,
      departmentName: job.departmentName,
      advtNumber: job.advtNumber,
      category: job.category,
      applicationStartDate: job.applicationStartDate,
      lastDateToApply: job.lastDateToApply,
      examDate: job.examDate,
      salaryDetails: job.salaryDetails,
      totalVacancies: String(job.totalVacancies),
      jobLocation: job.jobLocation,
      state: job.state,
      minAge: String(job.ageLimit.minAge),
      maxAge: String(job.ageLimit.maxAge),
      relaxationScSt: job.ageLimit.relaxationScSt,
      relaxationObc: job.ageLimit.relaxationObc,
      relaxationPwd: job.ageLimit.relaxationPwd,
      officialNotificationPdf: job.officialNotificationPdf,
      applyOnlineLink: job.applyOnlineLink,
      shortDescription: job.shortDescription,
      qualifications: job.qualifications,
      isTrending: job.isTrending,
    });
    setActiveTab('jobs');
  };

  const deleteResource = async (endpoint: string, label: string) => {
    try {
      if (authStatus.staticHosting) {
        const pat = requireGithubPatForStaticWrite();
        if (!pat) return;
        const segments = endpoint.replace(/^\/api\/admin\//, '').split('/');
        const collectionMap: Record<string, string> = {
          jobs: 'jobs',
          'admit-cards': 'admitCards',
          results: 'results',
          'answer-keys': 'answerKeys',
          syllabus: 'syllabus',
          admissions: 'admissions',
          categories: 'categories',
        };
        const key = collectionMap[segments[0]];
        const targetId = segments[1];
        if (!key || !targetId) return;

        const updatedSnap = await commitRepoFeedFile(
          pat,
          (current) => {
            const list = Array.isArray(current[key]) ? current[key] : [];
            return {
              ...current,
              [key]: list.filter(
                (item) => (item as { id?: string })?.id !== targetId
              ),
            };
          },
          `chore: delete ${label} from ${key}`
        );
        onApplyStaticSnapshot(updatedSnap);
        onToast(`${label} deleted from public/feeds/jobs.json.`);
        return;
      }

      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (!res.ok) {
        onToast(`Could not delete ${label}.`);
      } else {
        await onRefreshPortal();
        onToast(`${label} deleted.`);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Network error during deletion.');
    }
  };

  const createResource = async (
    endpoint: string,
    body: Record<string, unknown>,
    onSuccessReset: () => void,
    label: string
  ) => {
    try {
      if (authStatus.staticHosting) {
        const pat = requireGithubPatForStaticWrite();
        if (!pat) return;
        const resourceType = endpoint.replace(/^\/api\/admin\//, '');
        const nowIso = new Date().toISOString();
        const idSuffix = Date.now().toString(36);

        const updatedSnap = await commitRepoFeedFile(
          pat,
          (current) => {
            if (resourceType === 'admit-cards') {
              const item: AdmitCardItem = {
                id: `ac-${idSuffix}`,
                slug: slugifyJobTitle(String(body.examName || ''), 'admit-card'),
                examName: String(body.examName || '').trim(),
                organization: String(body.organization || '').trim(),
                category: 'SSC Jobs',
                releaseDate: nowIso.slice(0, 10),
                examDate: String(body.examDate || 'Upcoming').trim(),
                downloadUrl: validateSafeHttpUrl(String(body.downloadUrl || 'https://ssc.gov.in/')),
                officialSiteUrl: validateSafeHttpUrl(String(body.downloadUrl || 'https://ssc.gov.in/')),
                status: body.status === 'upcoming' ? 'upcoming' : 'available',
                createdAt: nowIso,
              };
              const list = Array.isArray(current.admitCards) ? current.admitCards : [];
              return { ...current, admitCards: [item, ...list] };
            }
            if (resourceType === 'results') {
              const item: ResultItem = {
                id: `res-${idSuffix}`,
                slug: slugifyJobTitle(String(body.examName || ''), 'result'),
                examName: String(body.examName || '').trim(),
                organization: String(body.organization || '').trim(),
                category: 'SSC Jobs',
                resultDate: nowIso.slice(0, 10),
                resultType: String(body.resultType || 'Merit List PDF').trim(),
                downloadUrl: validateSafeHttpUrl(String(body.downloadUrl || 'https://ssc.gov.in/')),
                cutoffNotes: String(body.cutoffNotes || 'Official Merit List Released').trim(),
                createdAt: nowIso,
              };
              const list = Array.isArray(current.results) ? current.results : [];
              return { ...current, results: [item, ...list] };
            }
            if (resourceType === 'answer-keys') {
              const item: AnswerKeyItem = {
                id: `ak-${idSuffix}`,
                slug: slugifyJobTitle(String(body.examName || ''), 'answer-key'),
                examName: String(body.examName || '').trim(),
                organization: String(body.organization || '').trim(),
                examDate: String(body.examDate || 'Recently Held').trim(),
                releaseDate: nowIso.slice(0, 10),
                objectionLastDate: String(body.objectionLastDate || 'Check Notice').trim(),
                downloadUrl: validateSafeHttpUrl(String(body.downloadUrl || 'https://ssc.gov.in/')),
                createdAt: nowIso,
              };
              const list = Array.isArray(current.answerKeys) ? current.answerKeys : [];
              return { ...current, answerKeys: [item, ...list] };
            }
            if (resourceType === 'syllabus') {
              const item: SyllabusItem = {
                id: `syl-${idSuffix}`,
                slug: slugifyJobTitle(String(body.examName || ''), 'syllabus'),
                examName: String(body.examName || '').trim(),
                organization: String(body.organization || '').trim(),
                examPattern: String(body.examPattern || 'CBT + Skill Test').trim(),
                subjectsSummary: String(
                  body.subjectsSummary || 'General Awareness, Reasoning, Quantitative Aptitude'
                ).trim(),
                pdfUrl: validateSafeHttpUrl(String(body.pdfUrl || 'https://upsc.gov.in/')),
                updatedYear: Number(body.updatedYear) || 2026,
              };
              const list = Array.isArray(current.syllabus) ? current.syllabus : [];
              return { ...current, syllabus: [item, ...list] };
            }
            if (resourceType === 'admissions') {
              const item: AdmissionItem = {
                id: `adm-${idSuffix}`,
                slug: slugifyJobTitle(String(body.programName || ''), 'admission'),
                programName: String(body.programName || '').trim(),
                conductingBody: String(body.conductingBody || '').trim(),
                admissionLevel: String(body.admissionLevel || 'Entrance Exam').trim(),
                lastDate: String(body.lastDate || '2027-01-31').trim(),
                eligibility: String(body.eligibility || '12th Pass / Graduate').trim(),
                applyUrl: validateSafeHttpUrl(String(body.applyUrl || 'https://exams.nta.ac.in/')),
                brochurePdfUrl: validateSafeHttpUrl(String(body.applyUrl || 'https://exams.nta.ac.in/')),
              };
              const list = Array.isArray(current.admissions) ? current.admissions : [];
              return { ...current, admissions: [item, ...list] };
            }
            if (resourceType === 'categories') {
              const name = String(body.name || '').trim();
              const item: CategoryItem = {
                id: `cat-${idSuffix}`,
                name,
                slug: slugifyJobTitle(name),
                description:
                  String(body.description || '').trim() || `${name} recruitment notifications`,
                isFeatured: true,
              };
              const list = Array.isArray(current.categories) ? current.categories : [];
              return { ...current, categories: [...list, item] };
            }
            return current;
          },
          `feat: add ${label} via Admin Panel`
        );
        onSuccessReset();
        onApplyStaticSnapshot(updatedSnap);
        onToast(`${label} saved to public/feeds/jobs.json.`);
        return;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || `Could not create ${label}.`);
      } else {
        onSuccessReset();
        await onRefreshPortal();
        onToast(`${label} added.`);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : `Network error creating ${label}.`);
    }
  };

  // Render Auth Gate if no Bearer token in memory
  if (!token) {
    return (
      <section className="mx-auto max-w-lg py-6">
        <div className="glass-surface rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-950 text-white dark:bg-amber-500 dark:text-slate-950">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {authStatus.needsBootstrap
                  ? 'First-Run Admin Setup'
                  : 'Admin Portal Sign-In'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {authStatus.needsBootstrap
                  ? 'Create a secure admin password to unlock job publishing and sync controls.'
                  : 'Authenticate to manage jobs, admit cards, results, and daily sync.'}
              </p>
            </div>
          </div>

          {authStatus.loading ? (
            <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
              Checking admin configuration...
            </p>
          ) : authStatus.needsBootstrap ? (
            <form onSubmit={handleBootstrap} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-setup-pass"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Choose Admin Password (min 8 characters)
                </label>
                <input
                  id="admin-setup-pass"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="admin-setup-confirm"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Confirm Password
                </label>
                <input
                  id="admin-setup-confirm"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
              {authStatus.staticHosting && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="admin-setup-gh-token"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      GitHub Personal Access Token (to save password in jobs.json)
                    </label>
                    <a
                      href="https://github.com/settings/tokens?type=beta"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-medium text-blue-900 dark:text-amber-400 hover:underline"
                    >
                      Create Token
                    </a>
                  </div>
                  <input
                    id="admin-setup-gh-token"
                    type="password"
                    value={setupGithubToken}
                    onChange={(e) => setSetupGithubToken(e.target.value)}
                    placeholder="github_pat_... (Contents + Actions write)"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Stores your salted password hash in <code className="font-mono-tabular">public/feeds/jobs.json</code> so every browser asks for this password.
                  </p>
                </div>
              )}
              {authError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {authError}
                </p>
              )}
              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-xl bg-blue-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 cursor-pointer disabled:opacity-60"
              >
                {authBusy ? 'Saving...' : 'Claim Admin Access'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-login-pass"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Admin Password
                </label>
                <input
                  id="admin-login-pass"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
              {authError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {authError}
                </p>
              )}
              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-xl bg-blue-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 cursor-pointer disabled:opacity-60"
              >
                {authBusy ? 'Signing In...' : 'Sign In to Admin Dashboard'}
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  const totalVacancies = portal.jobs.reduce((acc, j) => acc + j.totalVacancies, 0);

  const ADMIN_TABS: Array<{ id: AdminTab; label: string }> = [
    { id: 'analytics', label: 'Analytics & Sync' },
    { id: 'jobs', label: `Jobs (${portal.jobs.length})` },
    { id: 'admit-cards', label: `Admit Cards (${portal.admitCards.length})` },
    { id: 'results', label: `Results (${portal.results.length})` },
    { id: 'answer-keys', label: `Answer Keys (${portal.answerKeys.length})` },
    { id: 'syllabus', label: `Syllabus (${portal.syllabus.length})` },
    { id: 'admissions', label: `Admissions (${portal.admissions.length})` },
    { id: 'categories', label: `Categories (${portal.categories.length})` },
  ];

  return (
    <section className="space-y-6">
      {/* Admin Top Header Bar */}
      <div className="glass-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <ShieldCheck
            className="h-6 w-6 text-blue-900 dark:text-amber-400"
            aria-hidden="true"
          />
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Portal Administration &amp; Auto-Sync Console
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage recruitment notifications, exam updates, categories, and daily feed ingestion.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRunSync}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{syncing ? 'Syncing Feeds...' : 'Run Daily Sync Now'}</span>
          </button>

          <button
            type="button"
            onClick={() => onAuthToken(null)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* GitHub Pages Sync & Commit Token Connection */}
      {authStatus.staticHosting && (
        <div className="glass-surface rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                GitHub Actions &amp; JSON Sync Connection
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  githubToken.trim()
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {githubToken.trim() ? 'Token Ready' : 'Token Needed for Write/Sync'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Repository: <code className="font-mono-tabular">{GITHUB_REPO_OWNER}/{GITHUB_REPO_NAME}</code> · Token stays only in this browser tab session.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={patInputRef}
              type="password"
              value={githubToken}
              onChange={(e) => updateSessionGithubToken(e.target.value)}
              placeholder="Paste GitHub PAT (Contents + Actions write)"
              aria-label="GitHub Personal Access Token"
              className="w-full sm:w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            {!hashInRepo && storedJsonHash && githubToken.trim() && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const updatedSnap = await commitRepoFeedFile(
                      githubToken.trim(),
                      (current) => ({ ...current, adminCredentialHash: storedJsonHash }),
                      'chore: save admin password hash to jobs.json'
                    );
                    setHashInRepo(true);
                    if (typeof window !== 'undefined') {
                      window.localStorage.removeItem(LOCAL_ADMIN_HASH_KEY);
                    }
                    onApplyStaticSnapshot(updatedSnap);
                    onToast('Admin password hash saved to public/feeds/jobs.json.');
                  } catch (err) {
                    onToast(
                      err instanceof Error ? err.message : 'Failed to save password hash.'
                    );
                  }
                }}
                className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-600 cursor-pointer"
              >
                Save Password to jobs.json
              </button>
            )}
            <a
              href={`https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/actions/workflows/daily-sync.yml`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <span>Actions</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      )}

      {/* Admin Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {ADMIN_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-blue-950 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                : 'glass-surface text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Analytics & Daily Cron Sync */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="glass-surface rounded-2xl p-5">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Active Vacancies Sum
              </span>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white font-mono-tabular">
                {totalVacancies.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="glass-surface rounded-2xl p-5">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Expired Archived
              </span>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white font-mono-tabular">
                {portal.expiredJobsCount}
              </p>
            </div>
            <div className="glass-surface rounded-2xl p-5">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Alert Subscribers
              </span>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white font-mono-tabular">
                {portal.subscriberCount}
              </p>
            </div>
            <div className="glass-surface rounded-2xl p-5">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Cron Cadence
              </span>
              <p className="mt-1 font-display text-2xl font-bold text-emerald-700 dark:text-emerald-400 font-mono-tabular">
                Every {portal.cronStatus.intervalHours}h
              </p>
            </div>
          </div>

          <VacancyCharts jobs={portal.jobs} isDark={isDark} />

          {/* Configured Government Feed Adapters & Sync Logs */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="glass-surface rounded-2xl p-6">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Connected Feed Adapters
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Next scheduled sync:{' '}
                <span className="font-mono-tabular">
                  {portal.cronStatus.nextRunAt.slice(0, 16).replace('T', ' ')} UTC
                </span>
              </p>

              <ul className="mt-4 divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs">
                {portal.cronStatus.feedSources.map((src) => (
                  <li key={src.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {src.name}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {src.authority} · {src.feedType}
                      </p>
                    </div>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {src.status === 'active' ? 'Active' : 'Ready'}
                    </span>
                  </li>
                ))}
              </ul>

              {/* Custom GitHub / External JSON Feed Auto-Refresh */}
              <div className="mt-5 border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="custom-json-feed-url"
                    className="text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    Custom GitHub / JSON Feed URL (Optional)
                  </label>
                  <a
                    href={authStatus.staticHosting ? GITHUB_RAW_FEED_URL : '/api/feeds/jobs.json'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-medium text-blue-900 dark:text-amber-400 hover:underline"
                  >
                    View Live JSON Feed
                  </a>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="custom-json-feed-url"
                    type="url"
                    value={customFeedUrl}
                    onChange={(e) => setCustomFeedUrl(e.target.value)}
                    placeholder="https://raw.githubusercontent.com/niteshuday/sarkari-job-result/master/public/feeds/jobs.json"
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleRunSync}
                    disabled={syncing}
                    className="rounded-xl bg-blue-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    Save &amp; Sync
                  </button>
                </div>
              </div>
            </div>

            <div className="glass-surface rounded-2xl p-6">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Daily Auto-Update Execution Log
              </h3>
              <div className="mt-4 space-y-3">
                {portal.syncLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between font-mono-tabular">
                      <span className="font-semibold text-blue-900 dark:text-amber-400">
                        {log.runType === 'scheduled_cron' ? 'Scheduled Cron' : 'Manual Sync'}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {log.executedAt.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                    <p className="mt-1.5 text-slate-700 dark:text-slate-300">{log.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Manage Jobs (Add / Edit / Delete) */}
      {activeTab === 'jobs' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveJob}
            className="glass-surface lg:col-span-5 rounded-2xl p-6 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {jobForm.id ? 'Edit Government Job' : 'Add New Government Job'}
              </h3>
              {jobForm.id && (
                <button
                  type="button"
                  onClick={() => setJobForm(EMPTY_JOB_FORM)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label htmlFor="adm-job-title" className="block text-xs font-medium mb-1">
                Job Title *
              </label>
              <input
                id="adm-job-title"
                required
                value={jobForm.title}
                onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })}
                placeholder="e.g. SSC CHSL 10+2 Recruitment 2026"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="adm-job-dept" className="block text-xs font-medium mb-1">
                  Department *
                </label>
                <input
                  id="adm-job-dept"
                  required
                  value={jobForm.departmentName}
                  onChange={(e) =>
                    setJobForm({ ...jobForm, departmentName: e.target.value })
                  }
                  placeholder="e.g. SSC"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="adm-job-advt" className="block text-xs font-medium mb-1">
                  Advt Number *
                </label>
                <input
                  id="adm-job-advt"
                  required
                  value={jobForm.advtNumber}
                  onChange={(e) =>
                    setJobForm({ ...jobForm, advtNumber: e.target.value })
                  }
                  placeholder="e.g. SSC/CHSL/2026"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="adm-job-cat" className="block text-xs font-medium mb-1">
                  Category
                </label>
                <select
                  id="adm-job-cat"
                  value={jobForm.category}
                  onChange={(e) => setJobForm({ ...jobForm, category: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
                >
                  {portal.categories.map((cat) => (
                    <option key={cat.id} value={cat.name}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="adm-job-vac" className="block text-xs font-medium mb-1">
                  Total Vacancies
                </label>
                <input
                  id="adm-job-vac"
                  type="number"
                  min={1}
                  value={jobForm.totalVacancies}
                  onChange={(e) =>
                    setJobForm({ ...jobForm, totalVacancies: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="adm-job-start" className="block text-xs font-medium mb-1">
                  Start Date
                </label>
                <input
                  id="adm-job-start"
                  type="date"
                  value={jobForm.applicationStartDate}
                  onChange={(e) =>
                    setJobForm({ ...jobForm, applicationStartDate: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="adm-job-last" className="block text-xs font-medium mb-1">
                  Last Date *
                </label>
                <input
                  id="adm-job-last"
                  type="date"
                  required
                  value={jobForm.lastDateToApply}
                  onChange={(e) =>
                    setJobForm({ ...jobForm, lastDateToApply: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="adm-job-minage" className="block text-xs font-medium mb-1">
                  Min Age (Yrs)
                </label>
                <input
                  id="adm-job-minage"
                  type="number"
                  value={jobForm.minAge}
                  onChange={(e) => setJobForm({ ...jobForm, minAge: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="adm-job-maxage" className="block text-xs font-medium mb-1">
                  Max Age (Yrs)
                </label>
                <input
                  id="adm-job-maxage"
                  type="number"
                  value={jobForm.maxAge}
                  onChange={(e) => setJobForm({ ...jobForm, maxAge: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="adm-job-loc" className="block text-xs font-medium mb-1">
                  Location
                </label>
                <input
                  id="adm-job-loc"
                  value={jobForm.jobLocation}
                  onChange={(e) =>
                    setJobForm({ ...jobForm, jobLocation: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="adm-job-state" className="block text-xs font-medium mb-1">
                  State
                </label>
                <input
                  id="adm-job-state"
                  value={jobForm.state}
                  onChange={(e) => setJobForm({ ...jobForm, state: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label htmlFor="adm-job-salary" className="block text-xs font-medium mb-1">
                Salary Details
              </label>
              <input
                id="adm-job-salary"
                value={jobForm.salaryDetails}
                onChange={(e) =>
                  setJobForm({ ...jobForm, salaryDetails: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <span className="block text-xs font-medium mb-1.5">
                Qualification &amp; Sector Tags
              </span>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {QUALIFICATION_TAGS.map((tag) => {
                  const checked = jobForm.qualifications.includes(tag);
                  return (
                    <label key={tag} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...jobForm.qualifications, tag]
                            : jobForm.qualifications.filter((t) => t !== tag);
                          setJobForm({ ...jobForm, qualifications: next });
                        }}
                      />
                      <span>{tag}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="adm-job-desc" className="block text-xs font-medium mb-1">
                Description
              </label>
              <textarea
                id="adm-job-desc"
                rows={2}
                value={jobForm.shortDescription}
                onChange={(e) =>
                  setJobForm({ ...jobForm, shortDescription: e.target.value })
                }
                placeholder="Brief post summary and selection stages..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={savingJob}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-950 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>
                {savingJob
                  ? 'Saving...'
                  : jobForm.id
                    ? 'Update Job Notification'
                    : 'Publish Job Notification'}
              </span>
            </button>
          </form>

          <div className="glass-surface lg:col-span-7 rounded-2xl p-6 overflow-x-auto">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
              Published Government Jobs
            </h3>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3">Job Title</th>
                  <th className="py-2.5 px-3">Vacancies</th>
                  <th className="py-2.5 px-3">Last Date</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {portal.jobs.map((job) => (
                  <tr key={job.id}>
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {job.title}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {job.departmentName} · {job.advtNumber}
                      </p>
                    </td>
                    <td className="py-3 px-3 font-mono-tabular">
                      {job.totalVacancies.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-3 font-mono-tabular">{job.lastDateToApply}</td>
                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditJob(job)}
                          aria-label={`Edit ${job.title}`}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            deleteResource(`/api/admin/jobs/${job.id}`, job.title)
                          }
                          aria-label={`Delete ${job.title}`}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Admit Cards */}
      {activeTab === 'admit-cards' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createResource(
                '/api/admin/admit-cards',
                admitForm,
                () =>
                  setAdmitForm({
                    examName: '',
                    organization: '',
                    examDate: '',
                    downloadUrl: 'https://ssc.gov.in/',
                    status: 'available',
                  }),
                'Admit card'
              );
            }}
            className="glass-surface lg:col-span-4 rounded-2xl p-6 space-y-3"
          >
            <h3 className="font-display text-base font-bold">Upload Admit Card</h3>
            <input
              required
              value={admitForm.examName}
              onChange={(e) => setAdmitForm({ ...admitForm, examName: e.target.value })}
              placeholder="Exam Name *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              required
              value={admitForm.organization}
              onChange={(e) =>
                setAdmitForm({ ...admitForm, organization: e.target.value })
              }
              placeholder="Organization *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              value={admitForm.examDate}
              onChange={(e) => setAdmitForm({ ...admitForm, examDate: e.target.value })}
              placeholder="Exam Date (e.g. 28 Dec 2026)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              value={admitForm.downloadUrl}
              onChange={(e) =>
                setAdmitForm({ ...admitForm, downloadUrl: e.target.value })
              }
              placeholder="Download URL (https://...)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-950 px-4 py-2 text-xs font-semibold text-white dark:bg-amber-500 dark:text-slate-950 cursor-pointer"
            >
              Add Admit Card
            </button>
          </form>

          <div className="glass-surface lg:col-span-8 rounded-2xl p-6 space-y-2">
            <h3 className="font-display text-base font-bold mb-3">Admit Cards List</h3>
            {portal.admitCards.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/70 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold">{item.examName}</p>
                  <p className="text-slate-500">{item.organization} · {item.examDate}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    deleteResource(`/api/admin/admit-cards/${item.id}`, item.examName)
                  }
                  aria-label={`Delete ${item.examName}`}
                  className="text-rose-600 dark:text-rose-400 p-1.5 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Results */}
      {activeTab === 'results' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createResource(
                '/api/admin/results',
                resultForm,
                () =>
                  setResultForm({
                    examName: '',
                    organization: '',
                    resultType: 'Final Merit List',
                    cutoffNotes: 'Cut-off PDF Attached',
                    downloadUrl: 'https://ssc.gov.in/',
                  }),
                'Result'
              );
            }}
            className="glass-surface lg:col-span-4 rounded-2xl p-6 space-y-3"
          >
            <h3 className="font-display text-base font-bold">Upload Exam Result</h3>
            <input
              required
              value={resultForm.examName}
              onChange={(e) => setResultForm({ ...resultForm, examName: e.target.value })}
              placeholder="Exam Name *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              required
              value={resultForm.organization}
              onChange={(e) =>
                setResultForm({ ...resultForm, organization: e.target.value })
              }
              placeholder="Organization *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              value={resultForm.cutoffNotes}
              onChange={(e) =>
                setResultForm({ ...resultForm, cutoffNotes: e.target.value })
              }
              placeholder="Cut-off Notes"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              value={resultForm.downloadUrl}
              onChange={(e) =>
                setResultForm({ ...resultForm, downloadUrl: e.target.value })
              }
              placeholder="Result PDF URL"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-950 px-4 py-2 text-xs font-semibold text-white dark:bg-amber-500 dark:text-slate-950 cursor-pointer"
            >
              Publish Result
            </button>
          </form>

          <div className="glass-surface lg:col-span-8 rounded-2xl p-6 space-y-2">
            <h3 className="font-display text-base font-bold mb-3">Declared Results</h3>
            {portal.results.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/70 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold">{item.examName}</p>
                  <p className="text-slate-500">
                    {item.organization} · {item.cutoffNotes}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    deleteResource(`/api/admin/results/${item.id}`, item.examName)
                  }
                  aria-label={`Delete ${item.examName}`}
                  className="text-rose-600 dark:text-rose-400 p-1.5 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 5: Answer Keys */}
      {activeTab === 'answer-keys' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createResource(
                '/api/admin/answer-keys',
                keyForm,
                () =>
                  setKeyForm({
                    examName: '',
                    organization: '',
                    examDate: '',
                    objectionLastDate: '',
                    downloadUrl: 'https://ssc.gov.in/',
                  }),
                'Answer key'
              );
            }}
            className="glass-surface lg:col-span-4 rounded-2xl p-6 space-y-3"
          >
            <h3 className="font-display text-base font-bold">Upload Answer Key</h3>
            <input
              required
              value={keyForm.examName}
              onChange={(e) => setKeyForm({ ...keyForm, examName: e.target.value })}
              placeholder="Exam Name *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              required
              value={keyForm.organization}
              onChange={(e) => setKeyForm({ ...keyForm, organization: e.target.value })}
              placeholder="Organization *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              value={keyForm.objectionLastDate}
              onChange={(e) =>
                setKeyForm({ ...keyForm, objectionLastDate: e.target.value })
              }
              placeholder="Objection Deadline (YYYY-MM-DD)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              value={keyForm.downloadUrl}
              onChange={(e) => setKeyForm({ ...keyForm, downloadUrl: e.target.value })}
              placeholder="Key PDF URL"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-950 px-4 py-2 text-xs font-semibold text-white dark:bg-amber-500 dark:text-slate-950 cursor-pointer"
            >
              Publish Answer Key
            </button>
          </form>

          <div className="glass-surface lg:col-span-8 rounded-2xl p-6 space-y-2">
            <h3 className="font-display text-base font-bold mb-3">Answer Keys</h3>
            {portal.answerKeys.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/70 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold">{item.examName}</p>
                  <p className="text-slate-500">
                    {item.organization} · Objection: {item.objectionLastDate}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    deleteResource(`/api/admin/answer-keys/${item.id}`, item.examName)
                  }
                  aria-label={`Delete ${item.examName}`}
                  className="text-rose-600 dark:text-rose-400 p-1.5 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 6: Syllabus */}
      {activeTab === 'syllabus' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createResource(
                '/api/admin/syllabus',
                syllabusForm,
                () =>
                  setSyllabusForm({
                    examName: '',
                    organization: '',
                    examPattern: '',
                    subjectsSummary: '',
                    pdfUrl: 'https://upsc.gov.in/',
                    updatedYear: '2026',
                  }),
                'Syllabus'
              );
            }}
            className="glass-surface lg:col-span-4 rounded-2xl p-6 space-y-3"
          >
            <h3 className="font-display text-base font-bold">Upload Exam Syllabus</h3>
            <input
              required
              value={syllabusForm.examName}
              onChange={(e) =>
                setSyllabusForm({ ...syllabusForm, examName: e.target.value })
              }
              placeholder="Exam Name *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              required
              value={syllabusForm.organization}
              onChange={(e) =>
                setSyllabusForm({ ...syllabusForm, organization: e.target.value })
              }
              placeholder="Organization *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              value={syllabusForm.examPattern}
              onChange={(e) =>
                setSyllabusForm({ ...syllabusForm, examPattern: e.target.value })
              }
              placeholder="Exam Pattern"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <textarea
              rows={2}
              value={syllabusForm.subjectsSummary}
              onChange={(e) =>
                setSyllabusForm({ ...syllabusForm, subjectsSummary: e.target.value })
              }
              placeholder="Subjects Summary"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-950 px-4 py-2 text-xs font-semibold text-white dark:bg-amber-500 dark:text-slate-950 cursor-pointer"
            >
              Add Syllabus
            </button>
          </form>

          <div className="glass-surface lg:col-span-8 rounded-2xl p-6 space-y-2">
            <h3 className="font-display text-base font-bold mb-3">Exam Syllabi</h3>
            {portal.syllabus.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/70 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold">{item.examName}</p>
                  <p className="text-slate-500">{item.examPattern}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    deleteResource(`/api/admin/syllabus/${item.id}`, item.examName)
                  }
                  aria-label={`Delete ${item.examName}`}
                  className="text-rose-600 dark:text-rose-400 p-1.5 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 7: Admissions */}
      {activeTab === 'admissions' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createResource(
                '/api/admin/admissions',
                admissionForm,
                () =>
                  setAdmissionForm({
                    programName: '',
                    conductingBody: '',
                    admissionLevel: 'Undergraduate Entrance',
                    lastDate: '2027-01-31',
                    eligibility: '12th Pass',
                    applyUrl: 'https://exams.nta.ac.in/',
                  }),
                'Admission'
              );
            }}
            className="glass-surface lg:col-span-4 rounded-2xl p-6 space-y-3"
          >
            <h3 className="font-display text-base font-bold">Add Admission Notice</h3>
            <input
              required
              value={admissionForm.programName}
              onChange={(e) =>
                setAdmissionForm({ ...admissionForm, programName: e.target.value })
              }
              placeholder="Program / Entrance Exam *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              required
              value={admissionForm.conductingBody}
              onChange={(e) =>
                setAdmissionForm({ ...admissionForm, conductingBody: e.target.value })
              }
              placeholder="Conducting Body *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <input
              type="date"
              value={admissionForm.lastDate}
              onChange={(e) =>
                setAdmissionForm({ ...admissionForm, lastDate: e.target.value })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-950 px-4 py-2 text-xs font-semibold text-white dark:bg-amber-500 dark:text-slate-950 cursor-pointer"
            >
              Publish Admission
            </button>
          </form>

          <div className="glass-surface lg:col-span-8 rounded-2xl p-6 space-y-2">
            <h3 className="font-display text-base font-bold mb-3">Admission Forms</h3>
            {portal.admissions.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/70 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold">{item.programName}</p>
                  <p className="text-slate-500">
                    {item.conductingBody} · Last Date {item.lastDate}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    deleteResource(`/api/admin/admissions/${item.id}`, item.programName)
                  }
                  aria-label={`Delete ${item.programName}`}
                  className="text-rose-600 dark:text-rose-400 p-1.5 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 8: Manage Categories */}
      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createResource(
                '/api/admin/categories',
                categoryForm,
                () => setCategoryForm({ name: '', description: '' }),
                'Category'
              );
            }}
            className="glass-surface lg:col-span-4 rounded-2xl p-6 space-y-3"
          >
            <h3 className="font-display text-base font-bold">Add Category</h3>
            <input
              required
              value={categoryForm.name}
              onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
              placeholder="Category Name (e.g. Teaching Jobs) *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <textarea
              rows={2}
              value={categoryForm.description}
              onChange={(e) =>
                setCategoryForm({ ...categoryForm, description: e.target.value })
              }
              placeholder="Short description"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-950 px-4 py-2 text-xs font-semibold text-white dark:bg-amber-500 dark:text-slate-950 cursor-pointer"
            >
              Add Category
            </button>
          </form>

          <div className="glass-surface lg:col-span-8 rounded-2xl p-6 space-y-2">
            <h3 className="font-display text-base font-bold mb-3">
              Active Recruitment Categories
            </h3>
            {portal.categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/70 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold">{cat.name}</p>
                  <p className="text-slate-500">{cat.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    deleteResource(`/api/admin/categories/${cat.id}`, cat.name)
                  }
                  aria-label={`Delete ${cat.name}`}
                  className="text-rose-600 dark:text-rose-400 p-1.5 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
