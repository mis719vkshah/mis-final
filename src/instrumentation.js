export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startCronJobs, runOnStartup } = await import('./lib/cron.js');
    startCronJobs();
    await runOnStartup();
  }
}
