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

interface ExtractedLink {
  title: string;
  url: string;
}

interface ParsedContent {
  title: string;
  description: string;
  textContent: string;
  links: ExtractedLink[];
}

export class ChangeDetector {
  private normalizeUrl(url: string): string {
    try {
      const parsed = new URL(url);
      parsed.protocol = "https:";
      const normalized = `${parsed.protocol}//${parsed.host}${decodeURIComponent(parsed.pathname)}`;
      return normalized;
    } catch {
      return url;
    }
  }

  private extractAllInternalLinks(html: string, pageUrl: string, basePath: string): ExtractedLink[] {
    const $ = cheerio.load(html);
    const links: ExtractedLink[] = [];
    const seenUrls = new Set<string>();

    let baseHost: string;
    try {
      baseHost = new URL(pageUrl).host;
    } catch {
      return links;
    }

    const basePathLower = basePath.toLowerCase();

    $("a").each((_, elem) => {
      const $link = $(elem);
      let linkHref = $link.attr("href") || "";
      let linkText = $link.text().trim().replace(/\s+/g, " ");

      if (!linkHref || linkHref.startsWith("#") || linkHref.startsWith("javascript:") ||
          linkHref.startsWith("mailto:") || linkHref.startsWith("tel:") ||
          linkHref.includes("void(0)")) {
        return;
      }

      try {
        const resolved = new URL(linkHref, pageUrl);
        if (resolved.host !== baseHost) return;

        const resolvedPath = decodeURIComponent(resolved.pathname);
        if (!resolvedPath.toLowerCase().startsWith(basePathLower)) return;

        const skipExtensions = /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|zip|rar|jpg|jpeg|png|gif|svg|mp4|mp3|css|js)$/i;
        if (skipExtensions.test(resolvedPath)) return;

        if (resolvedPath.includes("/_layouts/")) return;
        if (resolvedPath.includes("/_vti_")) return;

        const fullUrl = this.normalizeUrl(`${resolved.protocol}//${resolved.host}${resolved.pathname}`);

        if (seenUrls.has(fullUrl)) return;
        seenUrls.add(fullUrl);

        if (!linkText || linkText.length < 3) {
          const imgAlt = $link.find("img").attr("alt");
          linkText = imgAlt || resolvedPath.split("/").filter(Boolean).pop()?.replace(/\.aspx$/i, "") || "";
        }

        const dateMatch = linkText.match(/^(\d{1,2}\.\d{1,2}\.\d{4})\s*/);
        if (dateMatch) {
          linkText = linkText.replace(dateMatch[0], "").trim();
        }

        const normalizedPageUrl = this.normalizeUrl(pageUrl);
        if (linkText && fullUrl !== normalizedPageUrl) {
          links.push({ title: linkText, url: fullUrl });
        }
      } catch {
        // invalid URL, skip
      }
    });

    return links;
  }

  private async recursiveCrawl(
    siteUrl: string,
    maxDepth: number = 4,
    maxPages: number = 500
  ): Promise<ExtractedLink[]> {
    const allLinks: Map<string, ExtractedLink> = new Map();
    const visited = new Set<string>();
    const queue: Array<{ url: string; depth: number }> = [];

    let basePath: string;
    try {
      let pathName = new URL(siteUrl).pathname;
      if (pathName.endsWith("/default.aspx")) {
        pathName = pathName.replace(/\/default\.aspx$/i, "/");
      } else if (pathName.endsWith(".aspx")) {
        pathName = pathName.substring(0, pathName.lastIndexOf("/") + 1);
      }

      if (pathName.toLowerCase().endsWith("/pages/")) {
        basePath = pathName.substring(0, pathName.toLowerCase().lastIndexOf("/pages/") + 1);
      } else {
        basePath = pathName;
      }
      console.log(`  Base path for crawling: ${basePath}`);
    } catch {
      return [];
    }

    const normalizedSiteUrl = this.normalizeUrl(siteUrl);
    queue.push({ url: siteUrl, depth: 0 });
    visited.add(normalizedSiteUrl);

    while (queue.length > 0 && visited.size <= maxPages) {
      const batch = queue.splice(0, Math.min(5, queue.length));

      const results = await Promise.allSettled(
        batch.map(async ({ url, depth }) => {
          try {
            console.log(`  Crawling [depth=${depth}]: ${url}`);
            const html = await this.fetchWebsiteContent(url);
            const $ = cheerio.load(html);
            const pageTitle = $("title").text().trim();

            const normalizedUrl = this.normalizeUrl(url);
            if (!allLinks.has(normalizedUrl)) {
              allLinks.set(normalizedUrl, { title: pageTitle || url, url: normalizedUrl });
            }

            if (depth < maxDepth) {
              const foundLinks = this.extractAllInternalLinks(html, url, basePath);
              for (const link of foundLinks) {
                const normalizedLink = this.normalizeUrl(link.url);
                if (!allLinks.has(normalizedLink)) {
                  allLinks.set(normalizedLink, { ...link, url: normalizedLink });
                }
                if (!visited.has(normalizedLink) && visited.size < maxPages) {
                  visited.add(normalizedLink);
                  queue.push({ url: link.url, depth: depth + 1 });
                }
              }
            }
          } catch (err) {
            console.log(`  Failed to crawl ${url}: ${err instanceof Error ? err.message : "unknown error"}`);
          }
        })
      );
    }

    console.log(`  Recursive crawl complete: found ${allLinks.size} URLs`);
    return Array.from(allLinks.values());
  }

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

    const title = $("title").text().trim();
    const metaDescription = $('meta[name="description"]').attr("content") || "";

    $("script, style, noscript, iframe, svg").remove();

    const links: string[] = [];
    const seenUrls = new Set<string>();

    const isArticleUrl = (href: string): boolean => {
      const skipPatterns = [
        /\/Pages\/default\.aspx$/i,
        /^javascript:/i,
        /^#/,
        /^mailto:/i,
        /^tel:/i,
        /void\(0\)/i
      ];
      
      if (skipPatterns.some(p => p.test(href))) return false;
      
      const articlePatterns = [
        /\/news\/Pages\/[^\/]+\.aspx$/i,
        /\/newspapers\/Pages\/[^\/]+\.aspx$/i,
        /\/article/i,
        /\/post\//i,
        /\/blog\//i
      ];
      
      return articlePatterns.some(p => p.test(href));
    };

    $(".OP_List li a").each((_, elem) => {
      const $link = $(elem);
      let linkText = $link.text().trim();
      let linkHref = $link.attr("href") || "";

      const dateMatch = linkText.match(/^(\d{1,2}\.\d{1,2}\.\d{4})\s*/);
      if (dateMatch) {
        linkText = linkText.replace(dateMatch[0], "").trim();
      }

      if (linkHref.startsWith("/")) {
        try {
          const baseUrl = new URL(url);
          linkHref = `${baseUrl.protocol}//${baseUrl.host}${linkHref}`;
        } catch {}
      }

      if (linkText && linkText.length > 10 && linkHref && !seenUrls.has(linkHref)) {
        seenUrls.add(linkHref);
        links.push(`LINK:${linkText}|${linkHref}`);
      }
    });

    const contentAreaSelectors = [
      "#contentBox > div > div > div > ul",
      ".envelopeDiv ul",
      "#BTL ul",
      ".wrap > div > ul"
    ];

    for (const selector of contentAreaSelectors) {
      $(selector).each((_, ulElem) => {
        const $ul = $(ulElem);
        
        $ul.find("li > a").each((_, elem) => {
          const $link = $(elem);
          let linkText = $link.text().trim();
          let linkHref = $link.attr("href") || "";

          const dateMatch = linkText.match(/^(\d{1,2}\.\d{1,2}\.\d{4})\s*/);
          if (dateMatch) {
            linkText = linkText.replace(dateMatch[0], "").trim();
          }

          if (linkHref.startsWith("/")) {
            try {
              const baseUrl = new URL(url);
              linkHref = `${baseUrl.protocol}//${baseUrl.host}${linkHref}`;
            } catch {}
          }

          if (linkText && linkText.length > 15 && linkHref && !seenUrls.has(linkHref) && isArticleUrl(linkHref)) {
            seenUrls.add(linkHref);
            links.push(`LINK:${linkText}|${linkHref}`);
          }
        });
      });
    }

    $("header, nav, footer, aside").remove();
    $("[role='navigation'], [role='banner'], [role='contentinfo']").remove();
    $("[id*='cookie'], [class*='cookie']").remove();
    $("[id*='popup'], [class*='popup']").remove();
    $("[id*='sidebar'], [class*='sidebar']").remove();
    $("[id*='footer'], [class*='footer']").remove();
    $(".top-menu, .top-menu-logo, .mega-menu, .megamenu").remove();

    let mainContent = $("article").first();
    if (mainContent.length === 0) {
      mainContent = $("main").first();
    }
    if (mainContent.length === 0) {
      mainContent = $("[role='main']").first();
    }
    if (mainContent.length === 0) {
      mainContent = $(".OP_List").first();
    }
    if (mainContent.length === 0) {
      mainContent = $("[class*='content']").first();
    }
    if (mainContent.length === 0) {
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

    const contentText = mainContent.text()
      .replace(/\s+/g, " ")
      .trim();

    return `TITLE:${title}\nDESCRIPTION:${metaDescription}\nCONTENT:${contentText}\nLINKS:\n${links.join("\n")}`;
  }

  private parseContent(content: string): ParsedContent {
    const lines = content.split("\n");
    const titleLine = lines.find(l => l.startsWith("TITLE:")) || "TITLE:";
    const descLine = lines.find(l => l.startsWith("DESCRIPTION:")) || "DESCRIPTION:";
    const contentLine = lines.find(l => l.startsWith("CONTENT:")) || "CONTENT:";
    
    const linksStartIndex = lines.findIndex(l => l === "LINKS:");
    const linkLines = linksStartIndex >= 0 ? lines.slice(linksStartIndex + 1) : [];
    
    const links: ExtractedLink[] = linkLines
      .filter(l => l.startsWith("LINK:"))
      .map(l => {
        const parts = l.replace("LINK:", "").split("|");
        return { title: parts[0] || "", url: parts[1] || "" };
      });

    return {
      title: titleLine.replace("TITLE:", ""),
      description: descLine.replace("DESCRIPTION:", ""),
      textContent: contentLine.replace("CONTENT:", ""),
      links
    };
  }

  private calculateHash(content: string): string {
    return CryptoJS.SHA256(content).toString();
  }

  private findNewPages(oldLinks: ExtractedLink[], newLinks: ExtractedLink[]): ExtractedLink[] {
    const oldUrls = new Set(oldLinks.map(l => l.url));
    return newLinks.filter(l => !oldUrls.has(l.url));
  }

  private findDeletedPages(oldLinks: ExtractedLink[], newLinks: ExtractedLink[]): ExtractedLink[] {
    const newUrls = new Set(newLinks.map(l => l.url));
    return oldLinks.filter(l => !newUrls.has(l.url));
  }

  private findTextChanges(oldText: string, newText: string): {
    newParagraphs: string[];
    deletedText: string[];
    modifiedWords: Array<{ old: string; new: string }>;
  } {
    const oldSentences = oldText.split(/[.!?،。]/g).map(s => s.trim()).filter(s => s.length > 5);
    const newSentences = newText.split(/[.!?،。]/g).map(s => s.trim()).filter(s => s.length > 5);

    const oldSet = new Set(oldSentences);
    const newSet = new Set(newSentences);

    const newParagraphs = newSentences.filter(s => !oldSet.has(s));
    const deletedText = oldSentences.filter(s => !newSet.has(s));

    const modifiedWords: Array<{ old: string; new: string }> = [];

    if (newParagraphs.length > 0 && deletedText.length > 0 && 
        newParagraphs.length === deletedText.length) {
      for (let i = 0; i < newParagraphs.length; i++) {
        const oldWords = deletedText[i].split(/\s+/);
        const newWords = newParagraphs[i].split(/\s+/);
        
        if (Math.abs(oldWords.length - newWords.length) <= 3) {
          let diffCount = 0;
          let oldDiff = "";
          let newDiff = "";
          
          const maxLen = Math.max(oldWords.length, newWords.length);
          for (let j = 0; j < maxLen; j++) {
            if (oldWords[j] !== newWords[j]) {
              diffCount++;
              if (oldWords[j]) oldDiff += (oldDiff ? " " : "") + oldWords[j];
              if (newWords[j]) newDiff += (newDiff ? " " : "") + newWords[j];
            }
          }
          
          if (diffCount <= 5 && diffCount > 0) {
            modifiedWords.push({ old: oldDiff || deletedText[i], new: newDiff || newParagraphs[i] });
          }
        }
      }
    }

    const finalNewParagraphs = modifiedWords.length > 0 ? [] : newParagraphs;
    const finalDeletedText = modifiedWords.length > 0 ? [] : deletedText;

    return {
      newParagraphs: finalNewParagraphs,
      deletedText: finalDeletedText,
      modifiedWords
    };
  }

  private categorizeChanges(oldContent: ParsedContent, newContent: ParsedContent, siteUrl: string): DetectedChange[] {
    const changes: DetectedChange[] = [];

    const newPages = this.findNewPages(oldContent.links, newContent.links);
    for (const page of newPages) {
      changes.push({
        type: 'new_page',
        url: page.url,
        title: page.title,
        severity: 'high'
      });
    }

    const deletedPages = this.findDeletedPages(oldContent.links, newContent.links);
    for (const page of deletedPages) {
      changes.push({
        type: 'page_deleted',
        url: page.url,
        title: page.title,
        severity: 'high'
      });
    }

    const textChanges = this.findTextChanges(oldContent.textContent, newContent.textContent);

    for (const para of textChanges.newParagraphs) {
      changes.push({
        type: 'new_paragraph',
        url: siteUrl,
        newContent: para,
        severity: 'medium'
      });
    }

    for (const text of textChanges.deletedText) {
      changes.push({
        type: 'text_deleted',
        url: siteUrl,
        oldContent: text,
        severity: 'medium'
      });
    }

    for (const mod of textChanges.modifiedWords) {
      changes.push({
        type: 'word_modified',
        url: siteUrl,
        oldContent: mod.old,
        newContent: mod.new,
        severity: 'low'
      });
    }

    return changes;
  }

  private appendRecursiveLinks(content: string, links: ExtractedLink[], siteUrl: string, siteTitle: string): string {
    const existingLinks = new Set<string>();
    const linkRegex = /LINK:([^|]*)\|(.+)/g;
    let match;
    while ((match = linkRegex.exec(content)) !== null) {
      existingLinks.add(match[2].trim());
    }

    const newLinkLines: string[] = [];

    if (!existingLinks.has(siteUrl)) {
      newLinkLines.push(`LINK:${siteTitle}|${siteUrl}`);
    }

    for (const link of links) {
      if (!existingLinks.has(link.url)) {
        newLinkLines.push(`LINK:${link.title}|${link.url}`);
      }
    }

    if (newLinkLines.length === 0) return content;

    const linksIndex = content.indexOf("LINKS:");
    if (linksIndex >= 0) {
      const afterLinks = content.substring(linksIndex + "LINKS:".length);
      const existingLinkContent = afterLinks.trim();
      const allLinkContent = existingLinkContent
        ? `${newLinkLines.join("\n")}\n${existingLinkContent}`
        : newLinkLines.join("\n");
      return content.substring(0, linksIndex) + "LINKS:\n" + allLinkContent;
    }

    return content + "\nLINKS:\n" + newLinkLines.join("\n");
  }

  async checkSiteForChanges(site: MonitoredSite): Promise<ChangeDetectionResult> {
    console.log(`Checking site: ${site.name} (${site.url})`);

    const rawHtml = await this.fetchWebsiteContent(site.url);
    let content = this.extractRelevantContent(rawHtml, site.url);

    const $ = cheerio.load(rawHtml);
    const siteTitle = $("title").text().trim() || site.name;

    if (site.scope === "recursive") {
      console.log(`  Performing recursive crawl for: ${site.name}`);
      const discoveredLinks = await this.recursiveCrawl(site.url);
      content = this.appendRecursiveLinks(content, discoveredLinks, site.url, siteTitle);
      console.log(`  Total links after recursive crawl: ${discoveredLinks.length}`);
    } else {
      content = this.appendRecursiveLinks(content, [], site.url, siteTitle);
    }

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

    const oldParsed = this.parseContent(previousSnapshot.content);
    const newParsed = this.parseContent(content);

    const detectedChanges = this.categorizeChanges(oldParsed, newParsed, site.url);

    if (detectedChanges.length === 0) {
      return {
        hasChanges: false,
        contentHash,
        content,
      };
    }

    if (site.sensitivity === "low") {
      const hasHighSeverity = detectedChanges.some(c => c.severity === "high");
      if (!hasHighSeverity) {
        return { hasChanges: false, contentHash, content };
      }
    } else if (site.sensitivity === "medium") {
      const hasMediumOrHighSeverity = detectedChanges.some(c => c.severity === "medium" || c.severity === "high");
      if (!hasMediumOrHighSeverity) {
        return { hasChanges: false, contentHash, content };
      }
    }

    await storage.createSnapshot({
      siteId: site.id,
      contentHash,
      content,
    });

    const changeDescription = this.summarizeChanges(detectedChanges);
    const highestSeverity = this.getHighestSeverity(detectedChanges);

    await storage.createChangeLog({
      siteId: site.id,
      siteName: site.name,
      type: changeDescription.type,
      description: changeDescription.description,
      severity: highestSeverity,
      oldContent: previousSnapshot.content,
      newContent: content,
      url: site.url,
    });

    await notificationService.sendChangeNotifications(site, detectedChanges);

    return {
      hasChanges: true,
      changeType: changeDescription.type,
      description: changeDescription.description,
      severity: highestSeverity,
      contentHash,
      content,
    };
  }

  private summarizeChanges(changes: DetectedChange[]): { type: string; description: string } {
    const counts = {
      new_page: 0,
      new_paragraph: 0,
      word_modified: 0,
      page_deleted: 0,
      text_deleted: 0
    };

    for (const change of changes) {
      counts[change.type]++;
    }

    const parts: string[] = [];
    if (counts.new_page > 0) parts.push(`${counts.new_page} new page(s)`);
    if (counts.new_paragraph > 0) parts.push(`${counts.new_paragraph} new paragraph(s)`);
    if (counts.word_modified > 0) parts.push(`${counts.word_modified} modification(s)`);
    if (counts.page_deleted > 0) parts.push(`${counts.page_deleted} page(s) deleted`);
    if (counts.text_deleted > 0) parts.push(`${counts.text_deleted} text deletion(s)`);

    let type = "Content Update";
    if (counts.new_page > 0 || counts.page_deleted > 0) {
      type = "Page Changes";
    } else if (counts.word_modified > 0) {
      type = "Content Modified";
    } else if (counts.new_paragraph > 0 || counts.text_deleted > 0) {
      type = "Text Changes";
    }

    return {
      type,
      description: parts.join(", ") || "Minor changes detected"
    };
  }

  private getHighestSeverity(changes: DetectedChange[]): "low" | "medium" | "high" {
    if (changes.some(c => c.severity === "high")) return "high";
    if (changes.some(c => c.severity === "medium")) return "medium";
    return "low";
  }

  async scanUrlsOnly(site: MonitoredSite): Promise<{ content: string; urlCount: number }> {
    console.log(`Scanning URLs for: ${site.name} (${site.url})`);

    const rawHtml = await this.fetchWebsiteContent(site.url);
    let content = this.extractRelevantContent(rawHtml, site.url);

    const $ = cheerio.load(rawHtml);
    const siteTitle = $("title").text().trim() || site.name;

    if (site.scope === "recursive") {
      console.log(`  Performing recursive crawl for: ${site.name}`);
      const discoveredLinks = await this.recursiveCrawl(site.url);
      content = this.appendRecursiveLinks(content, discoveredLinks, site.url, siteTitle);
    } else {
      content = this.appendRecursiveLinks(content, [], site.url, siteTitle);
    }

    const contentHash = this.calculateHash(content);

    await storage.createSnapshot({
      siteId: site.id,
      contentHash,
      content,
    });

    let urlCount = 0;
    const linkRegex = /LINK:([^|]*)\|(.+)/g;
    let match;
    const discoveredUrls: Array<{ title: string; url: string }> = [];
    while ((match = linkRegex.exec(content)) !== null) {
      urlCount++;
      discoveredUrls.push({ title: match[1], url: match[2] });
    }

    for (const { title, url } of discoveredUrls) {
      try {
        await storage.upsertUrlMapping({
          siteId: site.id,
          originalUrl: url,
          title: title || url,
        });
      } catch (err) {
        // silently skip duplicates or errors
      }
    }

    return { content, urlCount };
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
