import axios from "axios";
import * as cheerio from "cheerio";
import CryptoJS from "crypto-js";
import { storage } from "./storage";
import { notificationService } from "./notification-service";
import type { DetectedChange } from "./email-templates";
import type { MonitoredSite } from "@shared/schema";

export interface ChangeDetectionResult {
  hasChanges: boolean;
  changeType?: string;
  description?: string;
  severity?: "low" | "medium" | "high";
  contentHash: string;
  content: string;
}

export class ChangeDetector {
  private async fetchWebsiteContent(url: string): Promise<string> {
    try {
      const response = await axios.get(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
        timeout: 15000,
        maxRedirects: 5,
      });
      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        throw new Error(`Failed to fetch ${url}: ${error.message}`);
      }
      throw error;
    }
  }

  private extractRelevantContent(html: string, url: string): string {
    const $ = cheerio.load(html);

    $("script").remove();
    $("style").remove();
    $("noscript").remove();
    $("iframe").remove();
    $("svg").remove();
    $("img").remove();

    $("[id*='cookie']").remove();
    $("[class*='cookie']").remove();
    $("[id*='banner']").remove();
    $("[class*='banner']").remove();
    $("[id*='popup']").remove();
    $("[class*='popup']").remove();

    const bodyText = $("body").text();
    const cleanedText = bodyText
      .replace(/\s+/g, " ")
      .trim();

    const title = $("title").text().trim();
    const metaDescription = $('meta[name="description"]').attr("content") || "";

    return `TITLE: ${title}\nDESCRIPTION: ${metaDescription}\nCONTENT: ${cleanedText}`;
  }

  private calculateHash(content: string): string {
    return CryptoJS.SHA256(content).toString();
  }

  private analyzeChanges(oldContent: string, newContent: string): {
    type: string;
    description: string;
    severity: "low" | "medium" | "high";
  } {
    const oldLines = oldContent.split("\n");
    const newLines = newContent.split("\n");

    const oldTitle = oldLines.find((l) => l.startsWith("TITLE:")) || "";
    const newTitle = newLines.find((l) => l.startsWith("TITLE:")) || "";

    const oldDesc = oldLines.find((l) => l.startsWith("DESCRIPTION:")) || "";
    const newDesc = newLines.find((l) => l.startsWith("DESCRIPTION:")) || "";

    const oldContentText = oldContent.replace(oldTitle, "").replace(oldDesc, "");
    const newContentText = newContent.replace(newTitle, "").replace(newDesc, "");

    if (oldTitle !== newTitle) {
      return {
        type: "Title Change",
        description: `Page title changed from "${oldTitle.replace("TITLE: ", "")}" to "${newTitle.replace("TITLE: ", "")}"`,
        severity: "medium",
      };
    }

    if (oldDesc !== newDesc) {
      return {
        type: "Meta Description Change",
        description: "Page meta description has been updated",
        severity: "low",
      };
    }

    const oldWords = oldContentText.split(" ").filter((w) => w.length > 3);
    const newWords = newContentText.split(" ").filter((w) => w.length > 3);

    const addedWords = newWords.filter((w) => !oldWords.includes(w));
    const removedWords = oldWords.filter((w) => !newWords.includes(w));

    const totalWords = oldWords.length;
    const changePercentage = ((addedWords.length + removedWords.length) / totalWords) * 100;

    let severity: "low" | "medium" | "high" = "low";
    if (changePercentage > 30) severity = "high";
    else if (changePercentage > 10) severity = "medium";

    const addedCount = addedWords.length;
    const removedCount = removedWords.length;

    return {
      type: "Content Update",
      description: `Content changed: ${addedCount} words added, ${removedCount} words removed (${changePercentage.toFixed(1)}% change)`,
      severity,
    };
  }

  async checkSiteForChanges(site: MonitoredSite): Promise<ChangeDetectionResult> {
    console.log(`Checking site: ${site.name} (${site.url})`);

    const rawHtml = await this.fetchWebsiteContent(site.url);
    const content = this.extractRelevantContent(rawHtml, site.url);
    const contentHash = this.calculateHash(content);

    const previousSnapshot = await storage.getLatestSnapshot(site.id);

    if (!previousSnapshot) {
      await storage.createSnapshot({
        siteId: site.id,
        contentHash,
        content,
      });

      return {
        hasChanges: false,
        contentHash,
        content,
      };
    }

    if (previousSnapshot.contentHash === contentHash) {
      return {
        hasChanges: false,
        contentHash,
        content,
      };
    }

    const changeAnalysis = this.analyzeChanges(previousSnapshot.content, content);

    if (site.sensitivity === "low") {
      if (changeAnalysis.severity === "low") {
        return {
          hasChanges: false,
          contentHash,
          content,
        };
      }
    } else if (site.sensitivity === "medium") {
      if (changeAnalysis.severity === "low") {
        return {
          hasChanges: false,
          contentHash,
          content,
        };
      }
    }

    await storage.createSnapshot({
      siteId: site.id,
      contentHash,
      content,
    });

    await storage.createChangeLog({
      siteId: site.id,
      siteName: site.name,
      type: changeAnalysis.type,
      description: changeAnalysis.description,
      severity: changeAnalysis.severity,
      oldContent: previousSnapshot.content,
      newContent: content,
      url: site.url,
    });

    const detectedChanges: DetectedChange[] = [{
      type: 'content_change',
      url: site.url,
      content: content,
      oldContent: previousSnapshot.content,
      severity: changeAnalysis.severity
    }];

    await notificationService.sendChangeNotifications(site, detectedChanges);

    return {
      hasChanges: true,
      changeType: changeAnalysis.type,
      description: changeAnalysis.description,
      severity: changeAnalysis.severity,
      contentHash,
      content,
    };
  }

  async checkSite(siteId: string): Promise<ChangeDetectionResult> {
    const site = await storage.getSite(siteId);
    if (!site) {
      throw new Error(`Site not found: ${siteId}`);
    }

    if (site.status === "paused") {
      throw new Error(`Site is paused: ${site.name}`);
    }

    const result = await this.checkSiteForChanges(site);

    await storage.updateSite(siteId, {
      lastChecked: new Date(),
    });

    return result;
  }
}

export const changeDetector = new ChangeDetector();
