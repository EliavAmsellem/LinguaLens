import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertMonitoredSiteSchema, insertSiteRecipientSchema, insertChangeLogSchema, insertGlobalRecipientSchema, updateUserSchema } from "@shared/schema";
import { fromError } from "zod-validation-error";
import { changeDetector } from "./change-detector";
import { notificationService } from "./notification-service";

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

  // Manual site check endpoint
  app.post("/api/sites/:id/check", async (req, res) => {
    try {
      const site = await storage.getSite(req.params.id);
      if (!site) {
        return res.status(404).json({ error: "Site not found" });
      }
      // This will be implemented when we add the monitoring service
      res.json({ message: "Site check scheduled", siteId: req.params.id });
    } catch (error) {
      console.error("Error checking site:", error);
      res.status(500).json({ error: "Failed to check site" });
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
        type: 'content_change' as const,
        url: testSite.url,
        content: hebrewContent,
        oldContent: "תוכן ישן לדוגמה",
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

  const httpServer = createServer(app);
  return httpServer;
}
