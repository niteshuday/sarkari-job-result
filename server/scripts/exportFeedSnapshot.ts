import { runDailySyncService } from '../services/syncService';
import { getHourlySearchRegions } from '../../shared/indiaRegions';

async function main() {
  const searchRegions = getHourlySearchRegions();
  console.log(`[FeedSnapshot] Searching ${searchRegions.join(', ')}.`);
  const result = await runDailySyncService('scheduled_cron', undefined, searchRegions);
  console.log('[FeedSnapshot]', result.summary);
}

main().catch((err) => {
  console.error('[FeedSnapshot] Failed:', err);
  process.exit(1);
});
