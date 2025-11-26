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

    // Remove non-content elements
    $("script, style, noscript, iframe, svg, img").remove();
    $("header, nav, footer, aside").remove();
    $("[role='navigation'], [role='banner'], [role='contentinfo']").remove();
    $("[id*='cookie'], [class*='cookie']").remove();
    $("[id*='banner'], [class*='banner']").remove();
    $("[id*='popup'], [class*='popup']").remove();
    $("[id*='menu'], [class*='menu']").remove();
    $("[id*='sidebar'], [class*='sidebar']").remove();
    $("[id*='header'], [class*='header']").remove();
    $("[id*='footer'], [class*='footer']").remove();
    $("[id*='nav'], [class*='nav']").remove();

    // Try to find main content area
    let mainContent = $("article").first();
    if (mainContent.length === 0) {
      mainContent = $("main").first();
    }
    if (mainContent.length === 0) {
      mainContent = $("[role='main']").first();
    }
    if (mainContent.length === 0) {
      // Find the element with most text content (likely the main content)
      let maxTextLength = 0;
      let mainElement = $("body");
      $("div").each((_, elem) => {
        const textLength = $(elem).text().trim().length;
        if (textLength > maxTextLength) {
          maxTextLength = textLength;
          mainElement = $(elem);
        }
      });
      mainContent = mainElement;
    }

    const title = $("title").text().trim();
    const metaDescription = $('meta[name="description"]').attr("content") || "";

    // Extract text content
    const contentText = mainContent.text()
      .replace(/\s+/g, " ")
      .trim();

    // Extract links with their text
    const links: string[] = [];
    mainContent.find("a[href]").each((_, elem) => {
      const linkText = $(elem).text().trim();
      const linkHref = $(elem).attr("href");
      if (linkText && linkHref && linkHref.startsWith("http")) {
        links.push(`LINK: ${linkText} -> ${linkHref}`);
      }
    });

    return `TITLE: ${title}\nDESCRIPTION: ${metaDescription}\nCONTENT: ${contentText}\nLINKS:\n${links.join("\n")}`;
  }

  private calculateHash(content: string): string {
    return CryptoJS.SHA256(content).toString();
  }

  private extractLinks(content: string): string[] {
    const lines = content.split("\n");
    const linksSection = lines.slice(lines.findIndex(l => l === "LINKS:") + 1);
    return linksSection.filter(l => l.startsWith("LINK:"));
  }

  private extractCleanContent(content: string): string {
    const lines = content.split("\n");
    const contentLine = lines.find((l) => l.startsWith("CONTENT:"));
    return contentLine ? contentLine.replace("CONTENT: ", "") : "";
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

    // Extract links
    const oldLinks = this.extractLinks(oldContent);
    const newLinks = this.extractLinks(newContent);

    const addedLinks = newLinks.filter(l => !oldLinks.includes(l));
    const removedLinks = oldLinks.filter(l => !newLinks.includes(l));

    // Check for new links first (highest priority)
    if (addedLinks.length > 0) {
      const linkTexts = addedLinks.map(l => {
        const match = l.match(/LINK: (.+?) -> (.+)/);
        return match ? match[1] : "Unknown";
      }).join(", ");
      
      return {
        type: "New Links Added",
        description: `${addedLinks.length} new link(s) added: ${linkTexts}`,
        severity: "high",
      };
    }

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

    // Extract main content text (excluding metadata and links)
    const oldContentText = oldLines.find((l) => l.startsWith("CONTENT:"))?.replace("CONTENT: ", "") || "";
    const newContentText = newLines.find((l) => l.startsWith("CONTENT:"))?.replace("CONTENT: ", "") || "";

    // Use character-based comparison for better accuracy with Hebrew
    const oldLength = oldContentText.length;
    const newLength = newContentText.length;
    
    if (oldLength === 0) {
      return {
        type: "Content Update",
        description: "New content detected",
        severity: "medium",
      };
    }

    const lengthDiff = Math.abs(newLength - oldLength);
    const changePercentage = (lengthDiff / oldLength) * 100;

    let severity: "low" | "medium" | "high" = "low";
    if (changePercentage > 30) severity = "high";
    else if (changePercentage > 10) severity = "medium";

    return {
      type: "Content Update",
      description: `Content changed: ${changePercentage.toFixed(1)}% modification detected`,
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
      content: this.extractCleanContent(content),
      oldContent: this.extractCleanContent(previousSnapshot.content),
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
