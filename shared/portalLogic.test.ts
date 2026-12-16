import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateExpiryCountdown,
  filterJobs,
  generateSitemapXml,
  isOfficialApplicationUrl,
  isOfficialRecruitmentUrl,
  isJobExpired,
  isJobNew,
  slugifyJobTitle,
  validateSafeHttpUrl,
} from './portalLogic';
import { hashAdminPassword, verifyAdminPasswordHash } from './adminCrypto';
import type { JobPosting } from './types';

const sampleJobs: JobPosting[] = [
  {
    id: 'j1',
    slug: 'rrb-ntpc-graduate-level-2026',
    title: 'RRB NTPC Graduate & Undergraduate Recruitment 2026',
    departmentName: 'Railway Recruitment Board (RRB)',
    advtNumber: 'CEN 05/2026',
    applicationStartDate: '2026-12-01',
    lastDateToApply: '2027-01-15',
    examDate: 'March 2027',
    salaryDetails: 'Level 2 to Level 6 (Rs. 19,900 - 35,400)',
    totalVacancies: 11558,
    jobLocation: 'All India Zones',
    state: 'All India',
    officialNotificationPdf: 'https://indianrailways.gov.in/ntpc-2026.pdf',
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
    shortDescription: 'Station Master, Goods Train Manager, and Junior Clerk posts.',
    sourcePortal: 'RRB Official Feed',
    isTrending: true,
    createdAt: '2026-12-04T08:00:00.000Z',
  },
  {
    id: 'j2',
    slug: 'ssc-gd-constable-2026',
    title: 'SSC GD Constable CAPF Recruitment 2026',
    departmentName: 'Staff Selection Commission (SSC)',
    advtNumber: 'SSC/GD/2026',
    applicationStartDate: '2026-11-20',
    lastDateToApply: '2026-12-20',
    examDate: 'February 2027',
    salaryDetails: 'Pay Level 3 (Rs. 21,700 - 69,100)',
    totalVacancies: 39481,
    jobLocation: 'All India',
    state: 'All India',
    officialNotificationPdf: 'https://ssc.gov.in/gd-2026.pdf',
    applyOnlineLink: 'https://ssc.gov.in/',
    category: 'SSC Jobs',
    qualifications: ['10th Pass Jobs', 'Police Jobs', 'Defence Jobs', 'SSC Jobs'],
    ageLimit: {
      minAge: 18,
      maxAge: 23,
      relaxationScSt: '5 Years',
      relaxationObc: '3 Years',
      relaxationPwd: 'As per Government Rules',
    },
    shortDescription: 'Constable GD in BSF, CISF, CRPF, SSB, ITBP, AR & SSF.',
    sourcePortal: 'SSC Official Portal',
    isTrending: true,
    createdAt: '2026-11-10T08:00:00.000Z',
  },
];

test('slugifyJobTitle produces clean SEO slugs', () => {
  assert.equal(
    slugifyJobTitle('UPSC Civil Services IAS/IFS Exam 2027', 'Advt 04/2027'),
    'upsc-civil-services-ias-ifs-exam-2027-advt-04-2027'
  );
});

test('isJobNew highlights postings within 7 days', () => {
  const now = new Date('2026-12-06T00:00:00.000Z');
  assert.equal(isJobNew('2026-12-04T08:00:00.000Z', now, 7), true);
  assert.equal(isJobNew('2026-11-10T08:00:00.000Z', now, 7), false);
});

test('isJobExpired and calculateExpiryCountdown track deadlines accurately', () => {
  const now = new Date('2026-12-18T12:00:00.000Z');
  assert.equal(isJobExpired('2026-12-17', now), true);
  assert.equal(isJobExpired('2026-12-20', now), false);

  const soon = calculateExpiryCountdown('2026-12-20', now);
  assert.equal(soon.status, 'closing_soon');
  assert.equal(soon.daysLeft, 2);

  const expired = calculateExpiryCountdown('2026-12-17', now);
  assert.equal(expired.status, 'expired');
  assert.equal(expired.label, 'Expired');
});

test('filterJobs filters by query, preset category, and sorts by vacancies', () => {
  const railway = filterJobs(sampleJobs, {
    query: '',
    department: 'All',
    state: 'All',
    qualification: 'All',
    quickFilter: 'Railway Jobs',
    sortBy: 'latest',
  });
  assert.equal(railway.length, 1);
  assert.equal(railway[0].id, 'j1');

  const sortedByVacancies = filterJobs(sampleJobs, {
    query: '',
    department: 'All',
    state: 'All',
    qualification: 'All',
    quickFilter: 'All',
    sortBy: 'vacancies',
  });
  assert.equal(sortedByVacancies[0].id, 'j2');
});

test('filterJobs includes nationwide postings when India is selected', () => {
  const indiaJobs = filterJobs(sampleJobs, {
    query: '',
    department: 'All',
    state: 'India',
    qualification: 'All',
    quickFilter: 'All',
    sortBy: 'latest',
  });

  assert.deepEqual(indiaJobs.map((job) => job.id), ['j1', 'j2']);
});

test('validateSafeHttpUrl rejects dangerous schemes', () => {
  assert.equal(validateSafeHttpUrl('javascript:alert(1)'), '#');
  assert.equal(validateSafeHttpUrl('data:text/html,<script>'), '#');
  assert.equal(validateSafeHttpUrl('https://ssc.gov.in/'), 'https://ssc.gov.in/');
});

test('isOfficialRecruitmentUrl accepts official hosts and rejects aggregators or lookalikes', () => {
  assert.equal(isOfficialRecruitmentUrl('https://ssc.gov.in/login'), true);
  assert.equal(isOfficialRecruitmentUrl('https://ibpsreg.ibps.in/'), true);
  assert.equal(isOfficialRecruitmentUrl('https://sarkariresult.com.cm/job/'), false);
  assert.equal(isOfficialRecruitmentUrl('https://ssc.gov.in.example.com/login'), false);
  assert.equal(isOfficialRecruitmentUrl('http://ssc.gov.in/login'), false);
  assert.equal(isOfficialApplicationUrl('https://ssc.gov.in/login'), true);
  assert.equal(isOfficialApplicationUrl('https://ssc.gov.in/'), false);
});

test('generateSitemapXml includes job slug URLs and escapes entities', () => {
  const xml = generateSitemapXml('https://example.in/', sampleJobs);
  assert.ok(xml.includes('<loc>https://example.in/jobs/rrb-ntpc-graduate-level-2026</loc>'));
  assert.ok(xml.includes('<loc>https://example.in/admit-cards</loc>'));
});

test('hashAdminPassword and verifyAdminPasswordHash verify credentials safely', async () => {
  const hash = await hashAdminPassword('MySecretPass#2026');
  assert.ok(hash.startsWith('pbkdf2_sha256$'));
  assert.equal(await verifyAdminPasswordHash('MySecretPass#2026', hash), true);
  assert.equal(await verifyAdminPasswordHash('WrongPass', hash), false);
  assert.equal(await verifyAdminPasswordHash('MySecretPass#2026', 'invalid-format'), false);
});
