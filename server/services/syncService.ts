import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { generateSitemapXml } from '../../shared/portalLogic';
import { cleanupExpiredJobsInDb, readDatabase, writeDatabase } from '../store';
import { fetchGovernmentFeedsBatch, OFFICIAL_FEED_SOURCES } from './feedAdapters';
import type { SyncLogEntry } from '../../shared/types';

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
      counts: {
        jobs: db.jobs.length,
        admitCards: db.admitCards.length,
        results: db.results.length,
        answerKeys: db.answerKeys.length,
      },
      expiredJobsCount: db.expiredJobs.length,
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
        intervalHours: 24,
        lastRunAt: db.syncLogs[0]?.executedAt ?? now.toISOString(),
        nextRunAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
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
  customFeedUrl?: string | null
): Promise<SyncLogEntry> {
  const now = new Date();
  const expiredCleaned = cleanupExpiredJobsInDb(now);
  const db = readDatabase();
  const feedUrlToUse = customFeedUrl !== undefined ? customFeedUrl : db.customFeedUrl;

  const batch = await fetchGovernmentFeedsBatch(now, feedUrlToUse);

  let jobsAdded = 0;
  for (const candidate of batch.jobs) {
    const exists = db.jobs.some(
      (j) =>
        j.slug === candidate.slug ||
        j.advtNumber.toLowerCase() === candidate.advtNumber.toLowerCase()
    );
    if (!exists) {
      db.jobs.unshift(candidate);
      jobsAdded += 1;
    }
  }

  let admitCardsAdded = 0;
  for (const ac of batch.admitCards) {
    const exists = db.admitCards.some((item) => item.slug === ac.slug);
    if (!exists) {
      db.admitCards.unshift(ac);
      admitCardsAdded += 1;
    }
  }

  let resultsAdded = 0;
  for (const resItem of batch.results) {
    const exists = db.results.some((item) => item.slug === resItem.slug);
    if (!exists) {
      db.results.unshift(resItem);
      resultsAdded += 1;
    }
  }

  for (const ak of batch.answerKeys) {
    const exists = db.answerKeys.some((item) => item.slug === ak.slug);
    if (!exists) {
      db.answerKeys.unshift(ak);
    }
  }

  const totalOpen = db.jobs.length;
  const feedNote = batch.externalFeedUsed ? ` + external JSON feed` : '';
  const logEntry: SyncLogEntry = {
    id: `sync-${crypto.randomUUID().slice(0, 8)}`,
    runType,
    sourcesChecked: OFFICIAL_FEED_SOURCES.length + (batch.externalFeedUsed ? 1 : 0),
    jobsAdded,
    admitCardsAdded,
    resultsAdded,
    expiredCleaned,
    status: 'success',
    summary:
      jobsAdded + admitCardsAdded + resultsAdded + expiredCleaned > 0
        ? `Synced ${OFFICIAL_FEED_SOURCES.length} feeds${feedNote}: added ${jobsAdded} open jobs (${totalOpen} total open), ${admitCardsAdded} admit cards, ${resultsAdded} results; archived ${expiredCleaned} expired.`
        : `Verified ${OFFICIAL_FEED_SOURCES.length} feeds${feedNote}: all ${totalOpen} open jobs, admit cards & results are up to date.`,
    executedAt: now.toISOString(),
  };

  db.syncLogs.unshift(logEntry);
  db.syncLogs = db.syncLogs.slice(0, 25);
  writeDatabase(db);
  exportPublicJsonFeedSnapshot();

  return logEntry;
}
