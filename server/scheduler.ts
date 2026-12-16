import * as cron from 'node-cron';
import { storage } from './storage';
import { changeDetector } from './change-detector';

export const CHECK_FREQUENCIES = ['Daily', 'Weekly', 'Monthly'] as const;
export type CheckFrequency = typeof CHECK_FREQUENCIES[number];

class SchedulerService {
  private tasks: ReturnType<typeof cron.schedule>[] = [];
  private runningFrequencies = new Set<CheckFrequency>();

  // Times are in the server's local time zone; set TZ (e.g. Asia/Jerusalem) on the host to change it.
  start(): void {
    if (process.env.DISABLE_INTERNAL_SCHEDULER === 'true') {
      console.log('In-process scheduler disabled (DISABLE_INTERNAL_SCHEDULER=true); runs are triggered via /api/cron/run');
      return;
    }
    if (this.tasks.length > 0) {
      console.log('Scheduler already running');
      return;
    }

    this.tasks = [
      cron.schedule('0 9 * * *', () => this.runFrequency('Daily')),
      cron.schedule('0 9 * * 1', () => this.runFrequency('Weekly')),
      cron.schedule('0 9 1 * *', () => this.runFrequency('Monthly')),
    ];

    console.log('✓ Scheduler started successfully');
    console.log('  - Daily checks: every day at 9:00 AM');
    console.log('  - Weekly checks: every Monday at 9:00 AM');
    console.log('  - Monthly checks: 1st of every month at 9:00 AM');
  }

  stop(): void {
    this.tasks.forEach(task => task.stop());
    this.tasks = [];
  }

  isRunning(frequency: CheckFrequency): boolean {
    return this.runningFrequencies.has(frequency);
  }

  async runFrequency(frequency: CheckFrequency): Promise<void> {
    if (this.runningFrequencies.has(frequency)) {
      console.log(`[${frequency} Check] Previous run still in progress, skipping`);
      return;
    }
    this.runningFrequencies.add(frequency);
    try {
      console.log(`[${frequency} Check] Running scheduled checks...`);
      await this.checkSitesByFrequency(frequency);
    } finally {
      this.runningFrequencies.delete(frequency);
    }
  }

  // Sites are checked one at a time: they usually share a host, and parallel crawls
  // (each already 10 requests wide) trigger the rate limiting that shows up as fetch failures.
  private async checkSitesByFrequency(frequency: CheckFrequency): Promise<void> {
    try {
      const allSites = await storage.getAllSites();
      const sitesToCheck = allSites.filter(
        site => site.frequency === frequency && site.status === 'active'
      );

      if (sitesToCheck.length === 0) {
        console.log(`No ${frequency} sites to check`);
        return;
      }

      console.log(`Checking ${sitesToCheck.length} ${frequency} sites...`);

      let successCount = 0;
      let errorCount = 0;

      for (const site of sitesToCheck) {
        try {
          const result = await changeDetector.checkSite(site.id);
          successCount++;
          console.log(`✓ ${site.name}: ${result.hasChanges ? 'Changes detected' : 'No changes'}`);
        } catch (error) {
          errorCount++;
          console.error(`✗ ${site.name}: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
      }

      console.log(`${frequency} check complete: ${successCount} successful, ${errorCount} errors`);
    } catch (error) {
      console.error(`Error in ${frequency} scheduler:`, error);
    }
  }
}

export const scheduler = new SchedulerService();
