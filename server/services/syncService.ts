import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { generateSitemapXml, isJobExpired } from '../../shared/portalLogic';
import { cleanupExpiredJobsInDb, readDatabase, writeDatabase } from '../store';
import { fetchGovernmentFeedsBatch, OFFICIAL_FEED_SOURCES } from './feedAdapters';
import { extractVacancyCount, pickMoreSpecificUrl } from './feedParser';
import type { IndianRegion } from '../../shared/indiaRegions';
import type { SyncLogEntry } from '../../shared/types';

function normalizeJobTitleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function exportPublicJsonFeedSnapshot(): void {
  try {
    const db = readDatabase();
    const publicDir = path.resolve(process.cwd(), 'public');
    const outDir = path.join(publicDir, 'feeds');
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }
    const now = new Date();
    const snapshot = {
      generatedAt: now.toISOString(),
      portal: 'Bharat Sarkari Jobs Portal',
      adminCredentialHash: db.adminCredentialHash ?? null,
      counts: {
        jobs: db.jobs.length,
        admitCards: db.admitCards.length,
        results: db.results.length,
        answerKeys: db.answerKeys.length,
      },
      expiredJobsCount: db.expiredJobs.length + (db.archivedExpiredCount ?? 0),
      jobs: db.jobs,
      admitCards: db.admitCards,
      results: db.results,
      answerKeys: db.answerKeys,
      syllabus: db.syllabus,
      admissions: db.admissions,
      categories: db.categories,
      syncLogs: db.syncLogs,
      customFeedUrl: db.customFeedUrl,
      cronStatus: {
        enabled: true,
        intervalHours: 1,
        lastRunAt: db.syncLogs[0]?.executedAt ?? now.toISOString(),
        nextRunAt: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
        feedSources: OFFICIAL_FEED_SOURCES,
      },
    };
    fs.writeFileSync(
      path.join(outDir, 'jobs.json'),
      JSON.stringify(snapshot, null, 2),
      'utf-8'
    );
    const baseUrl =
      process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL
        : 'https://niteshuday.github.io/sarkari-job-result';
    fs.writeFileSync(
      path.join(publicDir, 'sitemap.xml'),
      generateSitemapXml(baseUrl, db.jobs),
      'utf-8'
    );
  } catch {
    // Non-fatal if public/feeds is read-only in some environments
  }
}

export async function runDailySyncService(
  runType: 'scheduled_cron' | 'manual_admin' = 'manual_admin',
  customFeedUrl?: string | null,
  searchRegions?: readonly IndianRegion[] | null
): Promise<SyncLogEntry> {
  const now = new Date();
  const expiredCleaned = cleanupExpiredJobsInDb(now);
  const db = readDatabase();
  const feedUrlToUse = customFeedUrl !== undefined ? customFeedUrl : db.customFeedUrl;

  for (const job of db.jobs) {
    if (job.totalVacancies === 100 && /Live RSS/i.test(job.sourcePortal)) {
      job.totalVacancies = extractVacancyCount(`${job.title} ${job.shortDescription}`);
    }
  }

  const batch = await fetchGovernmentFeedsBatch(now, feedUrlToUse, searchRegions);
  const knownTitleKeys = new Set(
    [...db.jobs, ...db.expiredJobs].map((j) => normalizeJobTitleKey(j.title))
  );

  let jobsAdded = 0;
  for (const candidate of batch.jobs) {
    if (isJobExpired(candidate.lastDateToApply, now)) continue;
    const titleKey = normalizeJobTitleKey(candidate.title);
    const existingJob = db.jobs.find(
      (j) =>
        j.slug === candidate.slug ||
        j.advtNumber.toLowerCase() === candidate.advtNumber.toLowerCase() ||
        normalizeJobTitleKey(j.title) === titleKey
    );
    if (existingJob) {
      existingJob.applyOnlineLink = pickMoreSpecificUrl(
        existingJob.applyOnlineLink,
        candidate.applyOnlineLink
      );
      existingJob.officialNotificationPdf = pickMoreSpecificUrl(
        existingJob.officialNotificationPdf,
        candidate.officialNotificationPdf
      );
      if (candidate.totalVacancies > 0) {
        existingJob.totalVacancies = candidate.totalVacancies;
      }
    } else if (
      !knownTitleKeys.has(titleKey) &&
      !db.expiredJobs.some(
        (j) =>
          j.slug === candidate.slug ||
          normalizeJobTitleKey(j.title) === titleKey
      )
    ) {
      db.jobs.unshift(candidate);
      knownTitleKeys.add(titleKey);
      jobsAdded += 1;
    }
  }

  let admitCardsAdded = 0;
  for (const ac of batch.admitCards) {
    const existing = db.admitCards.find((item) => item.slug === ac.slug);
    if (existing) {
      existing.downloadUrl = pickMoreSpecificUrl(existing.downloadUrl, ac.downloadUrl);
      existing.officialSiteUrl = pickMoreSpecificUrl(
        existing.officialSiteUrl,
        ac.officialSiteUrl
      );
    } else {
      db.admitCards.unshift(ac);
      admitCardsAdded += 1;
    }
  }

  let resultsAdded = 0;
  for (const resItem of batch.results) {
    const existing = db.results.find((item) => item.slug === resItem.slug);
    if (existing) {
      existing.downloadUrl = pickMoreSpecificUrl(existing.downloadUrl, resItem.downloadUrl);
    } else {
      db.results.unshift(resItem);
      resultsAdded += 1;
    }
  }

  let answerKeysAdded = 0;
  for (const ak of batch.answerKeys) {
    const existing = db.answerKeys.find((item) => item.slug === ak.slug);
    if (existing) {
      existing.downloadUrl = pickMoreSpecificUrl(existing.downloadUrl, ak.downloadUrl);
    } else {
      db.answerKeys.unshift(ak);
      answerKeysAdded += 1;
    }
  }

  const totalOpen = db.jobs.length;
  const extras = [
    batch.externalFeedUsed ? 'external JSON feed' : null,
    batch.geminiUsed ? 'Gemini Search' : null,
  ].filter(Boolean);
  const feedNote = extras.length > 0 ? ` + ${extras.join(' + ')}` : '';
  const sourcesCount = batch.sourcesReachable;

  const logEntry: SyncLogEntry = {
    id: `sync-${crypto.randomUUID().slice(0, 8)}`,
    runType,
    sourcesChecked: sourcesCount,
    jobsAdded,
    admitCardsAdded,
    resultsAdded,
    answerKeysAdded,
    expiredCleaned,
    status: sourcesCount > 0 ? 'success' : 'partial',
    summary:
      sourcesCount === 0
        ? `No feed sources responded. Keeping the existing ${totalOpen} open jobs and current exam notices; check the sync logs and feed/API configuration.`
        : jobsAdded + admitCardsAdded + resultsAdded + answerKeysAdded + expiredCleaned > 0
        ? `Synced ${sourcesCount} feeds${feedNote}: added ${jobsAdded} open jobs (${totalOpen} total open), ${admitCardsAdded} admit cards, ${resultsAdded} results, ${answerKeysAdded} answer keys; archived ${expiredCleaned} expired.`
        : `Verified ${sourcesCount} feeds${feedNote}: all ${totalOpen} open jobs, admit cards, results & answer keys are up to date.`,
    executedAt: now.toISOString(),
  };

  db.syncLogs.unshift(logEntry);
  db.syncLogs = db.syncLogs.slice(0, 25);
  writeDatabase(db);
  exportPublicJsonFeedSnapshot();

  return logEntry;
}
