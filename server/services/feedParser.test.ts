import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseJsonJobsFeed,
  parseRssOrAtomFeed,
  validatePublicFeedUrl,
} from './feedParser';

test('validatePublicFeedUrl allows public HTTPS feeds and blocks SSRF targets', () => {
  assert.equal(
    validatePublicFeedUrl('https://raw.githubusercontent.com/user/repo/main/jobs.json'),
    'https://raw.githubusercontent.com/user/repo/main/jobs.json'
  );
  assert.equal(validatePublicFeedUrl('http://localhost:3000/api'), null);
  assert.equal(validatePublicFeedUrl('https://127.0.0.1/feed.json'), null);
  assert.equal(validatePublicFeedUrl('https://169.254.169.254/latest'), null);
  assert.equal(validatePublicFeedUrl('https://10.0.0.5/internal.json'), null);
  assert.equal(validatePublicFeedUrl('https://192.168.1.1/feed'), null);
  assert.equal(validatePublicFeedUrl('javascript:alert(1)'), null);
});

test('parseRssOrAtomFeed extracts valid items and strips HTML tags', () => {
  const sampleRss = `
    <rss version="2.0">
      <channel>
        <item>
          <title><![CDATA[UPSC Combined Medical Services Examination 2026]]></title>
          <link>https://upsc.gov.in/cms-2026</link>
          <description>&lt;p&gt;Apply online for 827 Medical Officer posts.&lt;/p&gt;</description>
          <pubDate>Thu, 04 Dec 2026 08:00:00 GMT</pubDate>
        </item>
      </channel>
    </rss>
  `;
  const jobs = parseRssOrAtomFeed(sampleRss, 'UPSC', 'UPSC Jobs');
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].title, 'UPSC Combined Medical Services Examination 2026');
  assert.equal(jobs[0].departmentName, 'UPSC');
  assert.equal(jobs[0].officialNotificationPdf, 'https://upsc.gov.in/cms-2026');
  assert.ok(jobs[0].shortDescription.includes('827 Medical Officer posts'));
});

test('parseJsonJobsFeed parses GitHub-style JSON feed arrays and objects', () => {
  const payload = {
    jobs: [
      {
        title: 'BPSC 71st Combined Competitive Exam 2026',
        departmentName: 'Bihar Public Service Commission',
        advtNumber: 'BPSC/71/2026',
        lastDateToApply: '2027-01-25',
        totalVacancies: 1950,
        category: 'State Government Jobs',
        qualifications: ['Graduates', 'State Government Jobs'],
        applyOnlineLink: 'https://www.bpsc.bih.nic.in/',
      },
    ],
  };
  const jobs = parseJsonJobsFeed(payload, 'GitHub Jobs JSON');
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].totalVacancies, 1950);
  assert.equal(jobs[0].slug, 'bpsc-71st-combined-competitive-exam-2026-bpsc-71-2026');
});
