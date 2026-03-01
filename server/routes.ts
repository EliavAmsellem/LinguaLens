import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertMonitoredSiteSchema, insertSiteRecipientSchema, insertChangeLogSchema, insertGlobalRecipientSchema, updateUserSchema, insertUrlMappingSchema } from "@shared/schema";
import { fromError } from "zod-validation-error";
import { changeDetector } from "./change-detector";
import { notificationService } from "./notification-service";
import multer from "multer";
import ExcelJS from "exceljs";

export async function registerRoutes(app: Express): Promise<Server> {
  // User Profile Routes
  app.get("/api/profile", async (req, res) => {
    try {
      const user = await storage.getFirstUser();
      if (!user) {
        return res.status(404).json({ error: "User profile not found" });
      }
      const { password, ...userWithoutPassword } = user;
      res.json(userWithoutPassword);
    } catch (error) {
      console.error("Error fetching user profile:", error);
      res.status(500).json({ error: "Failed to fetch user profile" });
    }
  });

  app.patch("/api/profile/:id", async (req, res) => {
    try {
      const result = updateUserSchema.safeParse(req.body);
      if (!result.success) {
        return res.status(400).json({ error: fromError(result.error).toString() });
      }
      const user = await storage.updateUser(req.params.id, result.data);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }
      const { password, ...userWithoutPassword } = user;
      res.json(userWithoutPassword);
    } catch (error) {
      console.error("Error updating user profile:", error);
      res.status(500).json({ error: "Failed to update user profile" });
    }
  });

  // Monitored Sites Routes
  app.get("/api/sites", async (req, res) => {
    try {
      const sites = await storage.getAllSites();
      res.json(sites);
    } catch (error) {
      console.error("Error fetching sites:", error);
      res.status(500).json({ error: "Failed to fetch sites" });
    }
  });

  app.get("/api/sites/:id", async (req, res) => {
    try {
      const site = await storage.getSite(req.params.id);
      if (!site) {
        return res.status(404).json({ error: "Site not found" });
      }
      res.json(site);
    } catch (error) {
      console.error("Error fetching site:", error);
      res.status(500).json({ error: "Failed to fetch site" });
    }
  });

  app.post("/api/sites", async (req, res) => {
    try {
      const result = insertMonitoredSiteSchema.safeParse(req.body);
      if (!result.success) {
        return res.status(400).json({ error: fromError(result.error).toString() });
      }
      const site = await storage.createSite(result.data);
      res.status(201).json(site);
    } catch (error) {
      console.error("Error creating site:", error);
      res.status(500).json({ error: "Failed to create site" });
    }
  });

  app.patch("/api/sites/:id", async (req, res) => {
    try {
      const site = await storage.updateSite(req.params.id, req.body);
      if (!site) {
        return res.status(404).json({ error: "Site not found" });
      }
      res.json(site);
    } catch (error) {
      console.error("Error updating site:", error);
      res.status(500).json({ error: "Failed to update site" });
    }
  });

  app.delete("/api/sites/:id", async (req, res) => {
    try {
      await storage.deleteSite(req.params.id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting site:", error);
      res.status(500).json({ error: "Failed to delete site" });
    }
  });

  // Manual Check Site for Changes
  app.post("/api/sites/:id/check", async (req, res) => {
    try {
      const result = await changeDetector.checkSite(req.params.id);
      const updatedSite = await storage.getSite(req.params.id);
      res.json({ ...result, site: updatedSite });
    } catch (error) {
      console.error("Error checking site:", error);
      const errorMessage = error instanceof Error ? error.message : "Failed to check site";
      res.status(500).json({ error: errorMessage });
    }
  });

  app.post("/api/sites/:id/refresh-baseline", async (req, res) => {
    try {
      const result = await changeDetector.checkSite(req.params.id, { isBaselineRefresh: true });
      const updatedSite = await storage.getSite(req.params.id);
      res.json({ ...result, site: updatedSite });
    } catch (error) {
      console.error("Error refreshing baseline:", error);
      const errorMessage = error instanceof Error ? error.message : "Failed to refresh baseline";
      res.status(500).json({ error: errorMessage });
    }
  });

  app.get("/api/sites/:id/snapshot-info", async (req, res) => {
    try {
      const snapshot = await storage.getLatestSnapshot(req.params.id);
      const count = await storage.getSnapshotCount(req.params.id);
      res.json({
        latestSnapshotDate: snapshot?.timestamp ?? null,
        snapshotCount: count,
      });
    } catch (error) {
      console.error("Error fetching snapshot info:", error);
      res.status(500).json({ error: "Failed to fetch snapshot info" });
    }
  });

  // Change Logs Routes
  app.get("/api/changes", async (req, res) => {
    try {
      const siteId = req.query.siteId as string | undefined;
      const logs = await storage.getChangeLogs(siteId);
      res.json(logs);
    } catch (error) {
      console.error("Error fetching change logs:", error);
      res.status(500).json({ error: "Failed to fetch change logs" });
    }
  });

  app.post("/api/changes", async (req, res) => {
    try {
      const result = insertChangeLogSchema.safeParse(req.body);
      if (!result.success) {
        return res.status(400).json({ error: fromError(result.error).toString() });
      }
      const log = await storage.createChangeLog(result.data);
      res.status(201).json(log);
    } catch (error) {
      console.error("Error creating change log:", error);
      res.status(500).json({ error: "Failed to create change log" });
    }
  });

  // Site Recipients Routes
  app.get("/api/sites/:id/recipients", async (req, res) => {
    try {
      const recipients = await storage.getRecipients(req.params.id);
      res.json(recipients);
    } catch (error) {
      console.error("Error fetching recipients:", error);
      res.status(500).json({ error: "Failed to fetch recipients" });
    }
  });

  app.post("/api/sites/:id/recipients", async (req, res) => {
    try {
      const result = insertSiteRecipientSchema.safeParse({
        ...req.body,
        siteId: req.params.id
      });
      if (!result.success) {
        return res.status(400).json({ error: fromError(result.error).toString() });
      }
      const recipient = await storage.createRecipient(result.data);
      res.status(201).json(recipient);
    } catch (error) {
      console.error("Error creating recipient:", error);
      res.status(500).json({ error: "Failed to create recipient" });
    }
  });

  app.patch("/api/recipients/:id", async (req, res) => {
    try {
      const recipient = await storage.updateRecipient(req.params.id, req.body);
      if (!recipient) {
        return res.status(404).json({ error: "Recipient not found" });
      }
      res.json(recipient);
    } catch (error) {
      console.error("Error updating recipient:", error);
      res.status(500).json({ error: "Failed to update recipient" });
    }
  });

  app.delete("/api/recipients/:id", async (req, res) => {
    try {
      await storage.deleteRecipient(req.params.id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting recipient:", error);
      res.status(500).json({ error: "Failed to delete recipient" });
    }
  });

  // Global Recipients Routes
  app.get("/api/global-recipients", async (req, res) => {
    try {
      const recipients = await storage.getAllGlobalRecipients();
      res.json(recipients);
    } catch (error) {
      console.error("Error fetching global recipients:", error);
      res.status(500).json({ error: "Failed to fetch global recipients" });
    }
  });

  app.post("/api/global-recipients", async (req, res) => {
    try {
      const result = insertGlobalRecipientSchema.safeParse(req.body);
      if (!result.success) {
        return res.status(400).json({ error: fromError(result.error).toString() });
      }
      const recipient = await storage.createGlobalRecipient(result.data);
      res.status(201).json(recipient);
    } catch (error) {
      console.error("Error creating global recipient:", error);
      res.status(500).json({ error: "Failed to create global recipient" });
    }
  });

  app.patch("/api/global-recipients/:id", async (req, res) => {
    try {
      const recipient = await storage.updateGlobalRecipient(req.params.id, req.body);
      if (!recipient) {
        return res.status(404).json({ error: "Recipient not found" });
      }
      res.json(recipient);
    } catch (error) {
      console.error("Error updating global recipient:", error);
      res.status(500).json({ error: "Failed to update global recipient" });
    }
  });

  app.delete("/api/global-recipients/:id", async (req, res) => {
    try {
      await storage.deleteGlobalRecipient(req.params.id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting global recipient:", error);
      res.status(500).json({ error: "Failed to delete global recipient" });
    }
  });

  app.post("/api/test-email", async (req, res) => {
    try {
      const result = await notificationService.testEmailConfiguration();
      if (result.success) {
        res.json({ message: result.message });
      } else {
        res.status(400).json({ error: result.message });
      }
    } catch (error) {
      console.error("Error testing email:", error);
      res.status(500).json({ error: "Failed to test email configuration" });
    }
  });

  app.post("/api/test-notification", async (req, res) => {
    try {
      const { hebrewContent, recipientEmail, siteName, siteUrl } = req.body;
      
      if (!hebrewContent || !recipientEmail) {
        return res.status(400).json({ error: "Missing required fields: hebrewContent, recipientEmail" });
      }

      const recipients = await storage.getAllGlobalRecipients();
      const targetRecipient = recipients.find(r => r.email === recipientEmail);
      
      if (!targetRecipient) {
        return res.status(404).json({ error: `Recipient ${recipientEmail} not found in global recipients` });
      }

      const testSite = {
        id: "test-site-id",
        name: siteName || "Test Website",
        url: siteUrl || "https://example.com",
        status: "active" as const,
        frequency: "Daily" as const,
        scope: "exact" as const,
        sensitivity: "medium" as const,
        lastChecked: new Date(),
        createdAt: new Date()
      };

      const testChanges = [{
        type: 'new_paragraph' as const,
        url: testSite.url,
        newContent: hebrewContent,
        severity: 'medium' as const
      }];

      await notificationService.sendChangeNotifications(testSite, testChanges, recipientEmail);

      res.json({ 
        success: true, 
        message: `Test notification sent to ${recipientEmail} in languages: ${targetRecipient.languages.join(', ')}` 
      });
    } catch (error) {
      console.error("Error sending test notification:", error);
      res.status(500).json({ error: "Failed to send test notification" });
    }
  });

  app.post("/api/sites/scan-urls", async (req, res) => {
    try {
      const { siteId } = req.body || {};
      let sites;
      if (siteId) {
        const site = await storage.getSite(siteId);
        if (!site) {
          return res.status(404).json({ error: "Site not found" });
        }
        sites = [site];
      } else {
        sites = await storage.getAllSites();
      }
      const results: Array<{ siteId: string; name: string; urlCount: number; error?: string }> = [];

      for (const site of sites) {
        try {
          console.log(`Scanning URLs for: ${site.name}`);
          const result = await changeDetector.scanUrlsOnly(site);
          await storage.updateSite(site.id, { lastChecked: new Date() });

          results.push({ siteId: site.id, name: site.name, urlCount: result.urlCount });
        } catch (err) {
          results.push({ 
            siteId: site.id, 
            name: site.name, 
            urlCount: 0, 
            error: err instanceof Error ? err.message : "Unknown error" 
          });
        }
      }

      res.json({ success: true, results });
    } catch (error) {
      console.error("Error scanning URLs:", error);
      res.status(500).json({ error: "Failed to scan URLs" });
    }
  });

  // URL Mappings Routes
  const upload = multer({ storage: multer.memoryStorage() });

  app.get("/api/url-mappings", async (req, res) => {
    try {
      const siteId = req.query.siteId as string | undefined;
      const mappings = await storage.getUrlMappings(siteId);
      res.json(mappings);
    } catch (error) {
      console.error("Error fetching URL mappings:", error);
      res.status(500).json({ error: "Failed to fetch URL mappings" });
    }
  });

  app.get("/api/url-mappings/export/excel", async (req, res) => {
    try {
      const sites = await storage.getAllSites();
      const workbook = new ExcelJS.Workbook();

      for (const site of sites) {
        const worksheet = workbook.addWorksheet(site.name.substring(0, 31));
        worksheet.columns = [
          { header: "Title", key: "title", width: 30 },
          { header: "Original URL", key: "originalUrl", width: 50 },
          { header: "English URL", key: "englishUrl", width: 50 },
          { header: "French URL", key: "frenchUrl", width: 50 },
          { header: "Russian URL", key: "russianUrl", width: 50 },
          { header: "Arabic URL", key: "arabicUrl", width: 50 },
        ];

        const headerRow = worksheet.getRow(1);
        headerRow.font = { bold: true };
        headerRow.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFD6EAF8" },
        };

        const existingMappings = await storage.getUrlMappings(site.id);
        const snapshot = await storage.getLatestSnapshot(site.id);

        const urlMap = new Map<string, { title: string; originalUrl: string; englishUrl?: string; frenchUrl?: string; russianUrl?: string; arabicUrl?: string }>();

        urlMap.set(site.url, { title: site.name, originalUrl: site.url });

        if (snapshot && snapshot.content) {
          for (const line of snapshot.content.split("\n")) {
            if (!line.startsWith("LINK:")) continue;
            const afterPrefix = line.substring(5);
            const pipeIdx = afterPrefix.lastIndexOf("|");
            if (pipeIdx < 0) continue;
            const title = afterPrefix.substring(0, pipeIdx).trim();
            const url = afterPrefix.substring(pipeIdx + 1).trim();
            if (url && !urlMap.has(url)) {
              urlMap.set(url, { title, originalUrl: url });
            }
          }
        }

        for (const mapping of existingMappings) {
          const existing = urlMap.get(mapping.originalUrl);
          urlMap.set(mapping.originalUrl, {
            title: mapping.title || existing?.title || "",
            originalUrl: mapping.originalUrl,
            englishUrl: mapping.englishUrl || existing?.englishUrl || "",
            frenchUrl: mapping.frenchUrl || existing?.frenchUrl || "",
            russianUrl: mapping.russianUrl || existing?.russianUrl || "",
            arabicUrl: mapping.arabicUrl || existing?.arabicUrl || "",
          });
        }

        for (const row of Array.from(urlMap.values())) {
          worksheet.addRow(row);
        }
      }

      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", "attachment; filename=url-mappings.xlsx");
      await workbook.xlsx.write(res);
      res.end();
    } catch (error) {
      console.error("Error exporting URL mappings:", error);
      res.status(500).json({ error: "Failed to export URL mappings" });
    }
  });

  app.post("/api/url-mappings/import", async (req, res) => {
    try {
      const mappings = req.body;
      if (!Array.isArray(mappings)) {
        return res.status(400).json({ error: "Request body must be an array of mappings" });
      }
      const results = [];
      for (const mapping of mappings) {
        const result = insertUrlMappingSchema.safeParse(mapping);
        if (!result.success) {
          return res.status(400).json({ error: fromError(result.error).toString() });
        }
        const upserted = await storage.upsertUrlMapping(result.data);
        results.push(upserted);
      }
      res.json({ count: results.length, mappings: results });
    } catch (error) {
      console.error("Error importing URL mappings:", error);
      res.status(500).json({ error: "Failed to import URL mappings" });
    }
  });

  app.post("/api/url-mappings/import/excel", upload.single("file"), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }

      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(req.file.buffer);

      const sites = await storage.getAllSites();
      let importCount = 0;

      for (const worksheet of workbook.worksheets) {
        const site = sites.find(s => s.name === worksheet.name);
        if (!site) continue;

        worksheet.eachRow((row, rowNumber) => {
          if (rowNumber === 1) return;
        });

        const rows: any[] = [];
        worksheet.eachRow((row, rowNumber) => {
          if (rowNumber === 1) return;
          rows.push(row);
        });

        for (const row of rows) {
          const title = row.getCell(1).value?.toString() || "";
          const originalUrl = row.getCell(2).value?.toString() || "";
          if (!originalUrl) continue;

          const mapping = {
            siteId: site.id,
            originalUrl,
            title: title || null,
            englishUrl: row.getCell(3).value?.toString() || null,
            frenchUrl: row.getCell(4).value?.toString() || null,
            russianUrl: row.getCell(5).value?.toString() || null,
            arabicUrl: row.getCell(6).value?.toString() || null,
          };

          await storage.upsertUrlMapping(mapping);
          importCount++;
        }
      }

      res.json({ count: importCount });
    } catch (error) {
      console.error("Error importing Excel URL mappings:", error);
      res.status(500).json({ error: "Failed to import Excel URL mappings" });
    }
  });

  app.get("/api/url-mappings/:id", async (req, res) => {
    try {
      const mapping = await storage.getUrlMapping(req.params.id);
      if (!mapping) {
        return res.status(404).json({ error: "URL mapping not found" });
      }
      res.json(mapping);
    } catch (error) {
      console.error("Error fetching URL mapping:", error);
      res.status(500).json({ error: "Failed to fetch URL mapping" });
    }
  });

  app.post("/api/url-mappings", async (req, res) => {
    try {
      const result = insertUrlMappingSchema.safeParse(req.body);
      if (!result.success) {
        return res.status(400).json({ error: fromError(result.error).toString() });
      }
      const mapping = await storage.createUrlMapping(result.data);
      res.status(201).json(mapping);
    } catch (error) {
      console.error("Error creating URL mapping:", error);
      res.status(500).json({ error: "Failed to create URL mapping" });
    }
  });

  app.patch("/api/url-mappings/:id", async (req, res) => {
    try {
      const mapping = await storage.updateUrlMapping(req.params.id, req.body);
      if (!mapping) {
        return res.status(404).json({ error: "URL mapping not found" });
      }
      res.json(mapping);
    } catch (error) {
      console.error("Error updating URL mapping:", error);
      res.status(500).json({ error: "Failed to update URL mapping" });
    }
  });

  app.delete("/api/url-mappings/:id", async (req, res) => {
    try {
      await storage.deleteUrlMapping(req.params.id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting URL mapping:", error);
      res.status(500).json({ error: "Failed to delete URL mapping" });
    }
  });

  app.get("/api/stats", async (req, res) => {
    try {
      const pool = storage.getPool();

      const sitesResult = await pool.query("SELECT COUNT(*) as count FROM monitored_sites");
      const totalSites = parseInt(sitesResult.rows[0].count, 10);

      const snapshotsSizeResult = await pool.query("SELECT COALESCE(SUM(LENGTH(content)), 0) as size FROM site_snapshots");
      const snapshotsSize = parseInt(snapshotsSizeResult.rows[0].size, 10);

      const mappingsResult = await pool.query(`
        SELECT 
          COUNT(*) as total,
          COUNT(CASE WHEN (english_url IS NOT NULL AND english_url != '') 
            OR (french_url IS NOT NULL AND french_url != '') 
            OR (russian_url IS NOT NULL AND russian_url != '') 
            OR (arabic_url IS NOT NULL AND arabic_url != '') THEN 1 END) as mapped
        FROM url_mappings
      `);
      const totalMappings = parseInt(mappingsResult.rows[0].total, 10);
      const totalPages = totalMappings;
      const mappedUrls = parseInt(mappingsResult.rows[0].mapped, 10);

      const mappingsSizeResult = await pool.query(`
        SELECT COALESCE(SUM(
          COALESCE(LENGTH(original_url), 0) + COALESCE(LENGTH(english_url), 0) + 
          COALESCE(LENGTH(french_url), 0) + COALESCE(LENGTH(russian_url), 0) + 
          COALESCE(LENGTH(arabic_url), 0)
        ), 0) as size FROM url_mappings
      `);
      const mappingsSize = parseInt(mappingsSizeResult.rows[0].size, 10);

      res.json({
        totalSites,
        totalPages,
        snapshotsSize,
        totalMappings,
        mappedUrls,
        mappingsSize,
      });
    } catch (error) {
      console.error("Error fetching stats:", error);
      res.status(500).json({ error: "Failed to fetch stats" });
    }
  });

  app.get("/api/error-logs", async (req, res) => {
    try {
      const siteId = req.query.siteId as string | undefined;
      const logs = await storage.getErrorLogs(siteId);
      res.json(logs);
    } catch (error) {
      console.error("Error fetching error logs:", error);
      res.status(500).json({ error: "Failed to fetch error logs" });
    }
  });

  app.delete("/api/error-logs", async (req, res) => {
    try {
      await storage.clearErrorLogs();
      res.json({ success: true });
    } catch (error) {
      console.error("Error clearing error logs:", error);
      res.status(500).json({ error: "Failed to clear error logs" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
