import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractDirectLinksFromHtml,
  parseAggregatorListingPage,
  parseRssOrAtomPortalItems,
  isRecruitmentFeedItem,
  parseJsonJobsFeed,
  parseRssOrAtomFeed,
  pickMoreSpecificUrl,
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
          <description>&lt;p&gt;Apply online for 827 Medical Officer posts. Last date to apply: 20/12/2026.&lt;/p&gt;</description>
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
        applyOnlineLink: 'https://www.bpsc.bih.nic.in/apply-online',
      },
    ],
  };
  const jobs = parseJsonJobsFeed(payload, 'GitHub Jobs JSON');
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].totalVacancies, 1950);
  assert.equal(jobs[0].slug, 'bpsc-71st-combined-competitive-exam-2026-bpsc-71-2026');
});

test('parseJsonJobsFeed skips jobs without a verified application deadline', () => {
  const jobs = parseJsonJobsFeed({
    jobs: [
      {
        title: 'Unverified recruitment listing',
        applyOnlineLink: 'https://example.gov.in/apply',
      },
    ],
  });
  assert.equal(jobs.length, 0);
});

test('parseJsonJobsFeed does not invent an unknown vacancy count', () => {
  const [job] = parseJsonJobsFeed({
    jobs: [
      {
        title: 'Recruitment notice with unspecified vacancies',
        lastDateToApply: '2027-01-25',
        applyOnlineLink: 'https://ssc.gov.in/notice/apply',
      },
    ],
  });

  assert.equal(job.totalVacancies, 0);
});

test('job links from external aggregators are discarded', () => {
  const parsed = parseJsonJobsFeed({
    jobs: [
      {
        title: 'Verified deadline but aggregator-only links',
        lastDateToApply: '2027-01-25',
        applyOnlineLink: 'https://indgovtjobs.in/apply',
        officialNotificationPdf: 'https://freejobalert.com/notice.pdf',
      },
    ],
  });
  assert.equal(parsed.length, 0);

  const links = extractDirectLinksFromHtml(
    '<a href="https://freejobalert.com/apply">Apply Online</a>',
    'https://sarkariresult.com.cm/example/'
  );
  assert.equal(links.applyOnlineLink, '#');
  assert.equal(links.officialNotificationPdf, '#');
});

test('job links to official homepages are not exposed as direct apply destinations', () => {
  const [job] = parseJsonJobsFeed({
    jobs: [
      {
        title: 'Official notice with a homepage-only apply URL',
        lastDateToApply: '2027-01-25',
        applyOnlineLink: 'https://ssc.gov.in/',
        officialNotificationPdf: 'https://ssc.gov.in/notices/recruitment-2027.pdf',
      },
    ],
  });
  assert.equal(job.applyOnlineLink, '#');
  assert.equal(
    job.officialNotificationPdf,
    'https://ssc.gov.in/notices/recruitment-2027.pdf'
  );
});

test('RSS job entries without official destinations are excluded outside sync enrichment', () => {
  const parsed = parseRssOrAtomPortalItems(
    `<rss><channel><item>
      <title>Government Recruitment 2027</title>
      <link>https://sarkariresult.com.cm/recruitment/</link>
      <description>Last date to apply: 25/01/2027.</description>
      <pubDate>Thu, 10 Dec 2026 08:00:00 GMT</pubDate>
    </item></channel></rss>`,
    'SarkariResult Live Feed',
    'State Government Jobs',
    new Date('2026-12-11T00:00:00Z')
  );
  assert.equal(parsed.jobs.length, 0);
});

test('RSS enrichment keeps candidates until the linked notice can provide a deadline', () => {
  const parsed = parseRssOrAtomPortalItems(
    `<rss><channel><item>
      <title>Government Recruitment 2027</title>
      <link>https://sarkariresult.com.cm/recruitment/</link>
      <description>Applications are invited for government vacancies.</description>
      <pubDate>Thu, 10 Dec 2026 08:00:00 GMT</pubDate>
    </item></channel></rss>`,
    'SarkariResult Live Feed',
    'State Government Jobs',
    new Date('2026-12-11T00:00:00Z'),
    { followSourceLinksForEnrichment: true }
  );

  assert.equal(parsed.jobs.length, 1);
  assert.equal(parsed.jobs[0].lastDateToApply, '');
  assert.equal(
    parsed.jobs[0].applyOnlineLink,
    'https://sarkariresult.com.cm/recruitment/'
  );
});

test('RSS enrichment recognizes online deadlines with ordinal month dates', () => {
  const links = extractDirectLinksFromHtml(
    '<p>Last Date to Apply Online: 18th December, 2026</p>',
    'https://sarkariresult.com.cm/recruitment/'
  );

  assert.equal(links.lastDateToApply, '2026-12-18');
});

test('deadline extraction supports aggregator phrasing and official link labels', () => {
  const applyAndNotice = extractDirectLinksFromHtml(
    `<h5>Apply Online Link</h5>
      <h5><a href="https://uppbpb.gov.in/apply/constable">Click Here</a></h5>
      <h5>Download Official Notification</h5>
      <h5><a href="https://uppbpb.gov.in/notices/constable.pdf">Click Here</a></h5>`,
    'https://sarkariresult.com.cm/up-police-constable/'
  );
  assert.equal(applyAndNotice.applyOnlineLink, 'https://uppbpb.gov.in/apply/constable');
  assert.equal(
    applyAndNotice.officialNotificationPdf,
    'https://uppbpb.gov.in/notices/constable.pdf'
  );

  const tableLinks = extractDirectLinksFromHtml(
    `<table>
      <tr><td>Notification</td><td><a href="https://bpsc.bihar.gov.in/notice/aedo.pdf">Click Here</a></td></tr>
      <tr><td>Apply Link</td><td><a href="https://bpsconline.bihar.gov.in/aedo/login">Click Here</a></td></tr>
    </table>`,
    'https://fastjob.in/bpsc-aedo/'
  );
  assert.equal(tableLinks.applyOnlineLink, 'https://bpsconline.bihar.gov.in/aedo/login');
  assert.equal(
    tableLinks.officialNotificationPdf,
    'https://bpsc.bihar.gov.in/notice/aedo.pdf'
  );

  assert.equal(
    extractDirectLinksFromHtml(
      '<p>Last Date to Fill Application Form: 21 December 2026</p>',
      'https://fastjob.in/example/'
    ).lastDateToApply,
    '2026-12-21'
  );
  assert.equal(
    extractDirectLinksFromHtml(
      '<p>Online Apply Last Date: 10 January 2027</p>',
      'https://sarkariresult.com.cm/example/'
    ).lastDateToApply,
    '2027-01-10'
  );
});

test('aggregator homepage discovery only accepts same-site recruitment article links', () => {
  const parsed = parseAggregatorListingPage(
    `<a href="/up-police-constable/">UP Police Constable Online Form 2027 (200 Posts)</a>
     <a href="/ssc-cgl-result/">SSC CGL Result 2026</a>
     <a href="https://example.com/fake-job/">Government Job Recruitment 2027</a>`,
    'https://sarkariresult.com.cm/',
    'SarkariResult.com.cm',
    'State Government Jobs',
    new Date('2026-12-13T00:00:00Z'),
    { maxItems: 10 }
  );

  assert.equal(parsed.jobs.length, 1);
  assert.equal(parsed.jobs[0].applyOnlineLink, 'https://sarkariresult.com.cm/up-police-constable/');
  assert.equal(parsed.results.length, 1);
  assert.equal(parsed.results[0].downloadUrl, 'https://sarkariresult.com.cm/ssc-cgl-result/');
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
          <description>Railway Recruitment Board opens online registration for graduates. Last date to apply: 30/12/2026.</description>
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

test('RSS vacancy counts support single-digit values and keep unknown counts unspecified', () => {
  const feed = `<rss><channel>
    <item>
      <title>Recruitment 2026 for Anganwadi workers</title>
      <link>https://upsc.gov.in/recruitment/notice-2026</link>
      <description>Recruitment for 8 vacancies. Last date to apply: 30/12/2026.</description>
      <pubDate>Thu, 10 Dec 2026 08:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Recruitment notice for medical staff</title>
      <link>https://upsc.gov.in/recruitment/notice-medical</link>
      <description>Last date to apply: 30/12/2026.</description>
      <pubDate>Thu, 10 Dec 2026 08:00:00 GMT</pubDate>
    </item>
  </channel></rss>`;
  const parsed = parseRssOrAtomFeed(
    feed,
    'UPSC',
    'UPSC Jobs',
    new Date('2026-12-11T00:00:00Z')
  );

  assert.equal(parsed[0].totalVacancies, 8);
  assert.equal(parsed[1].totalVacancies, 0);
});

test('RSS answer-key notices are retained and expose their direct official download link', () => {
  const feed = `
    <rss><channel><item>
      <title>UP TET 2026 Answer Key and Response Sheet Released</title>
      <link>https://sarkariresult.com.cm/ssc-cgl-answer-key-2026/</link>
      <description><![CDATA[
        <a href="https://ssc.gov.in/login">Answer Key / Response Sheet</a>
      ]]></description>
      <pubDate>Thu, 10 Dec 2026 08:00:00 GMT</pubDate>
    </item></channel></rss>
  `;
  const parsed = parseRssOrAtomPortalItems(
    feed,
    'SarkariResult Live Feed',
    'SSC Jobs',
    new Date('2026-12-11T00:00:00Z'),
    { filterRecruitmentOnly: true }
  );

  assert.equal(parsed.answerKeys.length, 1);
  assert.equal(parsed.answerKeys[0].downloadUrl, 'https://ssc.gov.in/login');
});

test('direct official URLs replace aggregator article links during feed enrichment', () => {
  assert.equal(
    pickMoreSpecificUrl(
      'https://sarkariresult.com.cm/ssc-cgl-2026/',
      'https://ssc.gov.in/login'
    ),
    'https://ssc.gov.in/login'
  );
  assert.equal(
    pickMoreSpecificUrl(
      'https://ssc.gov.in/',
      'https://ssc.gov.in/login'
    ),
    'https://ssc.gov.in/login'
  );
});
