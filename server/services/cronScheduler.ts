import type { CronStatus } from '../../shared/types';
import { OFFICIAL_FEED_SOURCES } from './feedAdapters';
import { runDailySyncService } from './syncService';
import { readDatabase } from '../store';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

let nextRunTimestamp = Date.now() + ONE_DAY_MS;
let timerHandle: ReturnType<typeof setInterval> | null = null;

export function startDailyCronScheduler(): void {
  if (timerHandle) return;
  nextRunTimestamp = Date.now() + ONE_DAY_MS;
  timerHandle = setInterval(() => {
    nextRunTimestamp = Date.now() + ONE_DAY_MS;
    runDailySyncService('scheduled_cron').catch((err) => {
      console.error('[CronScheduler] Daily sync failed:', err);
    });
  }, ONE_DAY_MS);
  if (typeof timerHandle.unref === 'function') {
    timerHandle.unref();
  }
}

export function getCronStatus(): CronStatus {
  const db = readDatabase();
  const latest = db.syncLogs[0] ?? null;
  return {
    enabled: true,
    intervalHours: 24,
    lastRunAt: latest ? latest.executedAt : null,
    nextRunAt: new Date(nextRunTimestamp).toISOString(),
    feedSources: OFFICIAL_FEED_SOURCES,
  };
}
