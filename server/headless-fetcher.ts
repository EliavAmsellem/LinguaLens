import type { Browser } from "playwright";

const MAX_CONCURRENT_PAGES = 2;
const NAVIGATION_TIMEOUT_MS = 30000;
const IDLE_CLOSE_MS = 60000;
const BLOCKED_RESOURCE_TYPES = new Set(["image", "media", "font"]);

class HeadlessFetcher {
  private browserPromise: Promise<Browser> | null = null;
  private disabledReason: string | null = null;
  private activePages = 0;
  private waiters: Array<() => void> = [];
  private idleTimer: NodeJS.Timeout | null = null;

  isAvailable(): boolean {
    return this.disabledReason === null && process.env.HEADLESS_FALLBACK !== "false";
  }

  async fetchHtml(url: string): Promise<string> {
    const protocol = new URL(url).protocol;
    if (protocol !== "http:" && protocol !== "https:") {
      throw new Error(`Headless fetch refused for non-http URL: ${url}`);
    }
    if (!this.isAvailable()) {
      throw new Error(`Headless browser unavailable: ${this.disabledReason ?? "disabled by HEADLESS_FALLBACK=false"}`);
    }

    await this.acquireSlot();
    try {
      const browser = await this.getBrowser();
      const context = await browser.newContext({
        acceptDownloads: false,
        javaScriptEnabled: true,
      });
      try {
        await context.route("**/*", route =>
          BLOCKED_RESOURCE_TYPES.has(route.request().resourceType()) ? route.abort() : route.continue()
        );
        const page = await context.newPage();
        const response = await page.goto(url, { waitUntil: "load", timeout: NAVIGATION_TIMEOUT_MS });
        const status = response?.status() ?? 0;
        if (status >= 400) {
          throw new Error(`Headless fetch of ${url} returned status ${status}`);
        }
        // Pages with long-polling never go fully idle, so cap the wait for client-rendered content.
        await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
        return await page.content();
      } finally {
        await context.close().catch(() => {});
      }
    } finally {
      this.releaseSlot();
    }
  }

  private async getBrowser(): Promise<Browser> {
    if (!this.browserPromise) {
      this.browserPromise = this.launch();
    }
    try {
      const browser = await this.browserPromise;
      if (!browser.isConnected()) {
        this.browserPromise = this.launch();
        return await this.browserPromise;
      }
      return browser;
    } catch (err) {
      this.browserPromise = null;
      this.disabledReason = err instanceof Error ? err.message.split("\n")[0] : "launch failed";
      console.warn(`[headless] Browser fallback disabled: ${this.disabledReason}`);
      throw err;
    }
  }

  private async launch(): Promise<Browser> {
    const { chromium } = await import("playwright");
    console.log("[headless] Launching Chromium for fallback fetches");
    return chromium.launch({
      headless: true,
      executablePath: process.env.CHROMIUM_PATH || undefined,
    });
  }

  private async acquireSlot(): Promise<void> {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.activePages < MAX_CONCURRENT_PAGES) {
      this.activePages++;
      return;
    }
    await new Promise<void>(resolve => this.waiters.push(resolve));
  }

  private releaseSlot(): void {
    const next = this.waiters.shift();
    if (next) {
      next();
      return;
    }
    this.activePages--;
    if (this.activePages === 0) {
      this.idleTimer = setTimeout(() => this.close(), IDLE_CLOSE_MS);
      this.idleTimer.unref();
    }
  }

  async close(): Promise<void> {
    const pending = this.browserPromise;
    this.browserPromise = null;
    if (!pending) return;
    try {
      const browser = await pending;
      await browser.close();
      console.log("[headless] Chromium closed after idle period");
    } catch {
    }
  }
}

export const headlessFetcher = new HeadlessFetcher();
