import { runDailySyncService } from '../services/syncService';

async function main() {
  const result = await runDailySyncService('scheduled_cron');
  console.log('[FeedSnapshot]', result.summary);
}

main().catch((err) => {
  console.error('[FeedSnapshot] Failed:', err);
  process.exit(1);
});
