import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isRecruitmentFeedItem,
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
  const jobs = parseRssOrAtomFeed(
    sampleRss,
    'UPSC',
    'UPSC Jobs',
    new Date('2026-12-06T00:00:00Z')
  );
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

test('parseRssOrAtomFeed filters non-recruitment noise and extracts vacancy count', () => {
  assert.equal(isRecruitmentFeedItem('SSC CGL 2026 Recruitment for 4,500 posts'), true);
  assert.equal(isRecruitmentFeedItem('Nifty and Sensex close higher today'), false);

  const mixedRss = `
    <rss version="2.0">
      <channel>
        <item>
          <title>RRB NTPC 2026 Notification Out for 4,500 Posts - Indian Express</title>
          <link>https://indianrailways.gov.in/ntpc</link>
          <source>Indian Express</source>
          <description>Railway Recruitment Board opens online registration for graduates.</description>
          <pubDate>Thu, 10 Dec 2026 08:00:00 GMT</pubDate>
        </item>
        <item>
          <title>IPL Auction 2027 Live Updates</title>
          <link>https://example.com/ipl</link>
          <description>Cricket auction news.</description>
          <pubDate>Thu, 10 Dec 2026 08:00:00 GMT</pubDate>
        </item>
      </channel>
    </rss>
  `;
  const parsed = parseRssOrAtomFeed(
    mixedRss,
    'Central Govt News',
    'State Government Jobs',
    new Date('2026-12-11T00:00:00Z'),
    { filterRecruitmentOnly: true }
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].totalVacancies, 4500);
  assert.equal(parsed[0].category, 'Railway Jobs');
  assert.equal(parsed[0].title, 'RRB NTPC 2026 Notification Out for 4,500 Posts');
});
