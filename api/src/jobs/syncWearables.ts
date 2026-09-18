import { pool } from "../db/client.js";
import { syncAllConnections } from "../services/wearables/sync.js";

/**
 * Scheduled wearable sync. In production this is invoked by a scheduler
 * (cron / Cloud Scheduler / a queue worker). Run manually with:
 *   npx tsx src/jobs/syncWearables.ts
 */
async function main(): Promise<void> {
  const result = await syncAllConnections();
  console.log(`[syncWearables] synced=${result.synced} failed=${result.failed}`);
  await pool.end();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
