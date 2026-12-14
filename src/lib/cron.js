import cron from 'node-cron';
import { markOverdueTasks, generateTasksForNext90Days } from './taskGenerator.js';

let scheduled = false;

export function startCronJobs() {
  if (scheduled) return;
  scheduled = true;

  cron.schedule('5 0 * * *', async () => {
    console.log('[CRON] Running daily task generation...');
    try {
      await markOverdueTasks();
      const count = await generateTasksForNext90Days();
      console.log(`[CRON] Marked overdue, generated ${count} new instances.`);
    } catch (err) {
      console.error('[CRON] Daily job failed:', err);
    }
  }, { timezone: 'Asia/Kolkata' });

  console.log('[CRON] Daily task generator scheduled at 00:05 IST.');
}

export async function runOnStartup() {
  console.log('[STARTUP] Running task generator on boot...');
  try {
    await markOverdueTasks();
    const count = await generateTasksForNext90Days();
    console.log(`[STARTUP] Marked overdue, generated ${count} new instances.`);
  } catch (err) {
    console.error('[STARTUP] Task generation failed:', err);
  }
}
