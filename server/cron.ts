import type { Express, RequestHandler } from "express";
import { safeEqual } from "./auth";
import { scheduler, CHECK_FREQUENCIES, type CheckFrequency } from "./scheduler";

// Lets an external scheduler (Render cron job, GitHub Actions, Cloud Scheduler...) trigger runs instead of,
// or in addition to, the in-process cron. Disabled unless CRON_SECRET is set.
export function registerCronRoutes(app: Express) {
  const handler: RequestHandler = (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret) {
      return res.status(404).json({ error: "Not found" });
    }
    if (!safeEqual(req.headers.authorization ?? "", `Bearer ${secret}`)) {
      return res.status(401).json({ error: "Invalid cron secret" });
    }

    const frequency = String(req.query.frequency ?? "") as CheckFrequency;
    if (!CHECK_FREQUENCIES.includes(frequency)) {
      return res.status(400).json({ error: `frequency must be one of: ${CHECK_FREQUENCIES.join(", ")}` });
    }
    if (scheduler.isRunning(frequency)) {
      return res.status(409).json({ error: `A ${frequency} run is already in progress` });
    }

    // A full crawl can take far longer than an HTTP request should stay open, so it runs in the background.
    scheduler.runFrequency(frequency).catch(err => console.error(`[cron] ${frequency} run failed:`, err));
    res.status(202).json({ started: true, frequency });
  };

  app.route("/api/cron/run").get(handler).post(handler);
}
