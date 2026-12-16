import type { CronStatus } from '../../shared/types';
import { getHourlySearchRegions } from '../../shared/indiaRegions';
import { OFFICIAL_FEED_SOURCES } from './feedAdapters';
import { runDailySyncService } from './syncService';
import { readDatabase } from '../store';

const ONE_HOUR_MS = 60 * 60 * 1000;

let nextRunTimestamp = Date.now() + ONE_HOUR_MS;
let timerHandle: ReturnType<typeof setInterval> | null = null;

export function startDailyCronScheduler(): void {
  if (timerHandle) return;
  nextRunTimestamp = Date.now() + ONE_HOUR_MS;
  timerHandle = setInterval(() => {
    nextRunTimestamp = Date.now() + ONE_HOUR_MS;
    const searchRegions = getHourlySearchRegions();
    console.log(`[CronScheduler] Searching ${searchRegions.join(', ')}.`);
    runDailySyncService('scheduled_cron', undefined, searchRegions).catch((err) => {
      console.error('[CronScheduler] Hourly sync failed:', err);
    });
  }, ONE_HOUR_MS);
  if (typeof timerHandle.unref === 'function') {
    timerHandle.unref();
  }
}

export function getCronStatus(): CronStatus {
  const db = readDatabase();
  const latest = db.syncLogs[0] ?? null;
  return {
    enabled: true,
    intervalHours: 1,
    lastRunAt: latest ? latest.executedAt : null,
    nextRunAt: new Date(nextRunTimestamp).toISOString(),
    feedSources: OFFICIAL_FEED_SOURCES,
  };
}
