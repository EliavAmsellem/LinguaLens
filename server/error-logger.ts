import { storage } from "./storage";

export async function logError(opts: {
  type: 'crawl_error' | 'email_error' | 'translation_error';
  message: string;
  details?: string;
  siteId?: string;
  siteName?: string;
}) {
  try {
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
