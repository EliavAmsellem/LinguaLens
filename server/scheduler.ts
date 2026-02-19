import * as cron from 'node-cron';
import { storage } from './storage';
import { changeDetector } from './change-detector';

class SchedulerService {
  private tasks: Map<string, ReturnType<typeof cron.schedule>> = new Map();
  private isRunning = false;

  start(): void {
    if (this.isRunning) {
      console.log('Scheduler already running');
      return;
    }

    console.log('Starting ChangeWatch scheduler...');
    this.isRunning = true;

    cron.schedule('0 9 * * *', async () => {
      console.log('[Daily Check] Running scheduled checks...');
      await this.checkSitesByFrequency('Daily');
    });

    cron.schedule('0 9 * * 1', async () => {
      console.log('[Weekly Check] Running scheduled checks...');
      await this.checkSitesByFrequency('Weekly');
    });

    cron.schedule('0 9 1 * *', async () => {
      console.log('[Monthly Check] Running scheduled checks...');
      await this.checkSitesByFrequency('Monthly');
    });

    console.log('✓ Scheduler started successfully');
    console.log('  - Daily checks: every day at 9:00 AM');
    console.log('  - Weekly checks: every Monday at 9:00 AM');
    console.log('  - Monthly checks: 1st of every month at 9:00 AM');
  }

  stop(): void {
    if (!this.isRunning) {
      return;
    }

    this.tasks.forEach(task => task.stop());
    this.tasks.clear();
    this.isRunning = false;
    console.log('Scheduler stopped');
  }

  private async checkSitesByFrequency(frequency: 'Daily' | 'Weekly' | 'Monthly'): Promise<void> {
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

      const results = await Promise.allSettled(
        sitesToCheck.map(site => this.checkSingleSite(site.id, site.name))
      );

      let successCount = 0;
      let errorCount = 0;

      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          successCount++;
          if (result.value.hasChanges) {
            console.log(`✓ ${sitesToCheck[index].name}: Changes detected`);
          } else {
            console.log(`✓ ${sitesToCheck[index].name}: No changes`);
          }
        } else {
          errorCount++;
          console.error(`✗ ${sitesToCheck[index].name}: ${result.reason?.message || 'Unknown error'}`);
        }
      });

      console.log(`${frequency} check complete: ${successCount} successful, ${errorCount} errors`);
    } catch (error) {
      console.error(`Error in ${frequency} scheduler:`, error);
    }
  }

  private async checkSingleSite(siteId: string, siteName: string) {
    try {
      const result = await changeDetector.checkSite(siteId);
      return result;
    } catch (error) {
      console.error(`Failed to check ${siteName}:`, error instanceof Error ? error.message : 'Unknown error');
      throw error;
    }
  }

  async runManualCheck(): Promise<void> {
    console.log('[Manual Check] Checking all active sites...');
    const allSites = await storage.getAllSites();
    const activeSites = allSites.filter(site => site.status === 'active');

    console.log(`Found ${activeSites.length} active sites to check`);

    for (const site of activeSites) {
      try {
        await this.checkSingleSite(site.id, site.name);
      } catch (error) {
        console.error(`Error checking ${site.name}:`, error);
      }
    }

    console.log('Manual check complete');
  }

  getStatus(): { running: boolean; taskCount: number } {
    return {
      running: this.isRunning,
      taskCount: this.tasks.size
    };
  }
}

export const scheduler = new SchedulerService();
