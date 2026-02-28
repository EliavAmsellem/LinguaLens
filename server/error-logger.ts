import { storage } from "./storage";

const recentErrors = new Map<string, number>();
const DEDUP_WINDOW_MS = 60 * 60 * 1000;

export async function logError(opts: {
  type: 'crawl_error' | 'email_error' | 'translation_error' | 'error_page_detected';
  message: string;
  details?: string;
  siteId?: string;
  siteName?: string;
}) {
  try {
    const dedupeKey = `${opts.type}:${opts.siteId || ''}:${opts.message}:${opts.details || ''}`;
    const lastLogged = recentErrors.get(dedupeKey);
    const now = Date.now();

    if (lastLogged && now - lastLogged < DEDUP_WINDOW_MS) {
      return;
    }
    recentErrors.set(dedupeKey, now);

    if (recentErrors.size > 500) {
      const cutoff = now - DEDUP_WINDOW_MS;
      const keysToDelete: string[] = [];
      recentErrors.forEach((ts, key) => {
        if (ts < cutoff) keysToDelete.push(key);
      });
      keysToDelete.forEach(key => recentErrors.delete(key));
    }

    await storage.createErrorLog({
      type: opts.type,
      message: opts.message,
      details: opts.details || null,
      siteId: opts.siteId || null,
      siteName: opts.siteName || null,
    });
  } catch (err) {
    console.error("Failed to log error:", err);
  }
}
