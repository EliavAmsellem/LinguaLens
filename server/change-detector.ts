import axios from "axios";
import * as cheerio from "cheerio";
import CryptoJS from "crypto-js";
import { storage } from "./storage";
import { notificationService } from "./notification-service";
import { logError } from "./error-logger";
import type { DetectedChange, PageDiff } from "./email-templates";
import type { MonitoredSite, PageSnapshot } from "@shared/schema";
import { pageToMarkdown, parseMarkdownPage } from "./markdown-snapshot";
import { headlessFetcher } from "./headless-fetcher";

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

interface CrawledPage {
  title: string;
  url: string;
  textContent: string;
  contentHash: string;
}

interface CrawlResult {
  pages: CrawledPage[];
  failedUrls: string[];
}

interface FetchedPage {
  html: string;
  title: string;
  links: ExtractedLink[];
  textContent: string;
  visibleText: string;
  isError: boolean;
  // The page needed the browser but rendering failed transiently: treat as a failed fetch so the
  // previous (rendered) snapshot is kept instead of being diffed against an empty static shell.
  renderFailed: boolean;
}

interface ParsedContent {
  title: string;
  description: string;
  textContent: string;
  links: ExtractedLink[];
  pages: Map<string, { title: string; textContent: string; contentHash: string }>;
}

const SNAPSHOT_RETENTION_PER_URL = 10;
const CRAWL_CONCURRENCY = 10;
const MAX_RESPONSE_BYTES = 15 * 1024 * 1024;
// Below this much extracted text, a page is likely client-rendered and worth re-fetching with a browser.
const MIN_STATIC_TEXT_LENGTH = 50;

function isRelayStatus(err: unknown): boolean {
  const errMsg = err instanceof Error ? err.message : "";
  return (err as any)?.statusCode === 419 || errMsg.includes("status code 419");
}

export class SiteCheckInProgressError extends Error {
  constructor(siteName: string) {
    super(`A check is already running for ${siteName}`);
  }
}

export class ChangeDetector {
  private sitesInProgress = new Set<string>();

  private static ERROR_PATTERNS_HE = [
    /אירעה שגיאה/,
    /שגיאה בדף/,
    /שגיאה אירעה/,
    /נסה שנית/,
    /נסו שנית/,
    /לא ניתן להציג/,
    /הדף אינו זמין/,
    /השירות אינו זמין/,
    /תקלה זמנית/,
    /הדף לא נמצא/,
  ];

  private static ERROR_PATTERNS_EN = [
    /error\s+(?:has\s+)?occur(?:r?ed)?/i,
    /try\s+again\s+later/i,
    /page\s+(?:is\s+)?not\s+(?:available|found)/i,
    /something\s+went\s+wrong/i,
    /service\s+(?:is\s+)?(?:temporarily\s+)?unavailable/i,
    /an?\s+unexpected\s+error/i,
    /internal\s+server\s+error/i,
    /runtime\s+error/i,
    /server\s+error\s+in/i,
    /http\s*(?:error|exception)/i,
    /application\s+error/i,
    /this\s+page\s+can(?:'?t|\s*not)\s+be\s+displayed/i,
    /we\s+(?:are\s+)?sorry.*error/i,
  ];

  private cleanPageTitle(title: string): string {
    const cleaned = title.replace(/\s*\|[^|]{1,30}$/, '').trim();
    return cleaned.length >= 3 ? cleaned : title;
  }

  // Matches against visible text only: inline scripts carry generic error strings that caused false positives.
  private isErrorPage(extractedText: string, visibleText: string, pageTitle: string): boolean {
    const textLength = extractedText.replace(/\s+/g, ' ').trim().length;
    if (textLength > 2000) {
      return false;
    }

    const combinedText = `${pageTitle} ${visibleText}`;

    for (const pattern of ChangeDetector.ERROR_PATTERNS_HE) {
      if (pattern.test(combinedText)) {
        return true;
      }
    }

    for (const pattern of ChangeDetector.ERROR_PATTERNS_EN) {
      if (pattern.test(combinedText)) {
        return true;
      }
    }

    if (/error|שגיאה|404|500|503/.test(pageTitle.toLowerCase()) && textLength < 500) {
      return true;
    }

    return false;
  }

  private parsePage(html: string, pageUrl: string, linkBasePath?: string): FetchedPage {
    const $ = cheerio.load(html);
    const title = this.cleanPageTitle($("title").text().trim());
    const links = linkBasePath !== undefined ? this.extractAllInternalLinks($, pageUrl, linkBasePath) : [];
    $("script, style, noscript").remove();
    const visibleText = $("body").text().replace(/\s+/g, " ").trim();
    const textContent = this.extractTextFromHtml($);
    return {
      html,
      title,
      links,
      textContent,
      visibleText,
      isError: this.isErrorPage(textContent, visibleText, title),
      renderFailed: false,
    };
  }

  // Plain HTTP first (fast, cheap); headless browser only for pages that fail, error out, or render client-side.
  private async fetchPage(url: string, linkBasePath?: string): Promise<FetchedPage> {
    let html: string;
    try {
      html = await this.fetchWebsiteContent(url);
    } catch (err) {
      if (isRelayStatus(err) || !headlessFetcher.isAvailable()) throw err;
      console.log(`  Plain fetch failed, retrying with headless browser: ${url}`);
      try {
        return this.parsePage(await headlessFetcher.fetchHtml(url), url, linkBasePath);
      } catch (headlessErr) {
        console.log(`  Headless fetch also failed for ${url}: ${headlessErr instanceof Error ? headlessErr.message : headlessErr}`);
        throw err;
      }
    }

    const page = this.parsePage(html, url, linkBasePath);
    const looksClientRendered = page.textContent.length < MIN_STATIC_TEXT_LENGTH;
    if ((page.isError || looksClientRendered) && headlessFetcher.isAvailable()) {
      try {
        const rendered = this.parsePage(await headlessFetcher.fetchHtml(url), url, linkBasePath);
        if (!rendered.isError && (page.isError || rendered.textContent.length > page.textContent.length)) {
          console.log(`  Using headless-rendered content for ${url}`);
          return rendered;
        }
      } catch (headlessErr) {
        console.log(`  Headless re-fetch failed for ${url}: ${headlessErr instanceof Error ? headlessErr.message : headlessErr}`);
        // Still available means a transient failure, not a missing browser (which would be consistent run to run).
        if (looksClientRendered && headlessFetcher.isAvailable()) {
          return { ...page, renderFailed: true };
        }
      }
    }
    return page;
  }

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

  private isArchiveUrl(url: string): boolean {
    try {
      const pathname = new URL(url).pathname.toLowerCase();
      return pathname.includes('archivefolder') || /\/archive(\/|$)/.test(pathname);
    } catch {
      return false;
    }
  }

  private extractAllInternalLinks($: cheerio.CheerioAPI, pageUrl: string, basePath: string): ExtractedLink[] {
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

        if (this.isArchiveUrl(fullUrl)) return;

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
      }
    });

    return links;
  }

  // Mutates $: strips chrome (nav, footer, scripts) before reading the main content.
  private extractTextFromHtml($: cheerio.CheerioAPI): string {
    $("script, style, noscript, iframe, svg").remove();
    $("header, nav, footer, aside").remove();
    $("[role='navigation'], [role='banner'], [role='contentinfo']").remove();
    $("[id*='cookie'], [class*='cookie']").remove();
    $("[id*='popup'], [class*='popup']").remove();
    $("[id*='sidebar'], [class*='sidebar']").remove();
    $("[id*='footer'], [class*='footer']").remove();
    $(".top-menu, .top-menu-logo, .mega-menu, .megamenu").remove();

    let mainContent = $("article").first();
    if (mainContent.length === 0) mainContent = $("main").first();
    if (mainContent.length === 0) mainContent = $("[role='main']").first();
    if (mainContent.length === 0) mainContent = $(".OP_List").first();
    if (mainContent.length === 0) mainContent = $("[class*='content']").first();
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

    const text = mainContent.text().replace(/\s+/g, " ").trim();
    return text.substring(0, 5000);
  }

  private async recursiveCrawl(
    siteUrl: string,
    maxDepth: number = 6,
    maxPages: number = 1000
  ): Promise<CrawlResult> {
    const allPages: Map<string, CrawledPage> = new Map();
    const visited = new Set<string>();
    const failedUrls: string[] = [];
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
      return { pages: [], failedUrls: [] };
    }

    const normalizedSiteUrl = this.normalizeUrl(siteUrl);
    queue.push({ url: siteUrl, depth: 0 });
    visited.add(normalizedSiteUrl);

    const crawlOne = async ({ url, depth }: { url: string; depth: number }) => {
      try {
        console.log(`  Crawling [depth=${depth}]: ${url}`);
        const page = await this.fetchPage(url, depth < maxDepth ? basePath : undefined);

        if (page.isError || page.renderFailed) {
          console.log(`  Sub-page returned error content or failed to render, skipping: ${url}`);
          failedUrls.push(this.normalizeUrl(url));
          return;
        }

        const pageHash = CryptoJS.SHA256(page.textContent).toString().substring(0, 16);

        const normalizedUrl = this.normalizeUrl(url);
        allPages.set(normalizedUrl, {
          title: page.title || url,
          url: normalizedUrl,
          textContent: page.textContent,
          contentHash: pageHash
        });

        for (const link of page.links) {
          const normalizedLink = this.normalizeUrl(link.url);
          if (!allPages.has(normalizedLink)) {
            allPages.set(normalizedLink, {
              title: link.title,
              url: normalizedLink,
              textContent: "",
              contentHash: ""
            });
          }
          if (!visited.has(normalizedLink) && visited.size < maxPages) {
            visited.add(normalizedLink);
            queue.push({ url: link.url, depth: depth + 1 });
          }
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : "unknown error";
        if (isRelayStatus(err)) {
          console.log(`  Skipped relay URL (419) ${url}`);
        } else {
          console.log(`  Failed to crawl ${url}: ${errMsg}`);
          logError({
            type: 'crawl_error',
            message: `Failed to crawl ${url}`,
            details: errMsg,
          });
          failedUrls.push(this.normalizeUrl(url));
        }
      }
    };

    // Worker pool: a slow or retrying page no longer stalls a whole batch.
    await new Promise<void>(resolve => {
      let active = 0;
      const pump = () => {
        while (active < CRAWL_CONCURRENCY && queue.length > 0) {
          const item = queue.shift()!;
          active++;
          crawlOne(item).finally(() => {
            active--;
            pump();
          });
        }
        if (active === 0 && queue.length === 0) resolve();
      };
      pump();
    });

    const pagesWithContent = Array.from(allPages.values()).filter(p => p.textContent && p.contentHash);
    console.log(`  Recursive crawl complete: found ${allPages.size} URLs, ${pagesWithContent.length} with content (${failedUrls.length} failed)`);
    return { pages: Array.from(allPages.values()), failedUrls };
  }

  private async fetchWebsiteContent(url: string, maxAttempts: number = 4): Promise<string> {
    const retryDelays = [3000, 6000, 10000];
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const response = await axios.get(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.5",
          },
          timeout: 20000,
          maxRedirects: 5,
          responseType: "text",
          maxContentLength: MAX_RESPONSE_BYTES,
        });
        return response.data;
      } catch (error) {
        const statusCode = axios.isAxiosError(error) ? error.response?.status : undefined;
        if (statusCode === 419) {
          const err = new Error(`Failed to fetch ${url}: Request failed with status code 419`);
          (err as any).statusCode = 419;
          throw err;
        }
        if (attempt < maxAttempts - 1) {
          const delay = retryDelays[attempt] || 10000;
          console.log(`    Retry ${attempt + 1}/3 for ${url} in ${delay / 1000}s...`);
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }
        if (axios.isAxiosError(error)) {
          throw new Error(`Failed to fetch ${url}: ${error.message}`);
        }
        throw error;
      }
    }
    throw new Error(`Failed to fetch ${url}: max retries exceeded`);
  }

  private extractRelevantContent(html: string, url: string): string {
    const $ = cheerio.load(html);

    const title = this.cleanPageTitle($("title").text().trim());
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
    const pagesStartIndex = lines.findIndex(l => l === "PAGES:");
    const linksEndIndex = pagesStartIndex >= 0 ? pagesStartIndex : lines.length;
    const linkLines = linksStartIndex >= 0 ? lines.slice(linksStartIndex + 1, linksEndIndex) : [];
    
    const links: ExtractedLink[] = linkLines
      .filter(l => l.startsWith("LINK:"))
      .map(l => {
        const afterPrefix = l.replace("LINK:", "");
        const pipeIndex = afterPrefix.lastIndexOf("|");
        if (pipeIndex < 0) return { title: afterPrefix, url: "" };
        return { title: afterPrefix.substring(0, pipeIndex), url: afterPrefix.substring(pipeIndex + 1) };
      });

    const pages = new Map<string, { title: string; textContent: string; contentHash: string }>();
    if (pagesStartIndex >= 0) {
      let i = pagesStartIndex + 1;
      while (i < lines.length) {
        const line = lines[i];
        if (line.startsWith("PAGE:")) {
          const parts = line.substring(5).split("|");
          const pageUrl = parts[0] || "";
          const pageHash = parts[1] || "";
          const pageTitle = parts[2] || "";
          const textLines: string[] = [];
          i++;
          while (i < lines.length && lines[i] !== "END_PAGE") {
            textLines.push(lines[i]);
            i++;
          }
          if (pageUrl) {
            pages.set(pageUrl, {
              title: pageTitle,
              textContent: textLines.join("\n"),
              contentHash: pageHash
            });
          }
        }
        i++;
      }
    }

    return {
      title: titleLine.replace("TITLE:", ""),
      description: descLine.replace("DESCRIPTION:", ""),
      textContent: contentLine.replace("CONTENT:", ""),
      links,
      pages
    };
  }

  private calculateHash(content: string): string {
    return CryptoJS.SHA256(content).toString();
  }

  private findNewPages(oldLinks: ExtractedLink[], newLinks: ExtractedLink[]): ExtractedLink[] {
    const oldUrls = new Set(oldLinks.map(l => this.normalizeUrl(l.url)));
    return newLinks.filter(l => !oldUrls.has(this.normalizeUrl(l.url)) && !this.isArchiveUrl(l.url));
  }

  private findDeletedPages(oldLinks: ExtractedLink[], newLinks: ExtractedLink[], failedUrls: string[] = []): ExtractedLink[] {
    const newUrls = new Set(newLinks.map(l => this.normalizeUrl(l.url)));
    const candidates = oldLinks.filter(l => !newUrls.has(this.normalizeUrl(l.url)) && !this.isArchiveUrl(l.url));

    if (failedUrls.length === 0) return candidates;

    return candidates.filter(candidate => {
      const candidateNorm = this.normalizeUrl(candidate.url);
      for (const failedUrl of failedUrls) {
        try {
          const failedPath = new URL(failedUrl).pathname.toLowerCase().replace(/\/pages\/[^/]*$/i, '/').replace(/\/+$/, '');
          const candidatePath = new URL(candidateNorm).pathname.toLowerCase().replace(/\/+$/, '');
          if (candidatePath.startsWith(failedPath + '/') || candidatePath === failedPath) {
            return false;
          }
        } catch {}
      }
      return true;
    });
  }

  private findModifiedPages(
    oldPages: Map<string, { title: string; textContent: string; contentHash: string }>,
    newPages: Map<string, { title: string; textContent: string; contentHash: string }>
  ): Array<{ url: string; title: string; oldText: string; newText: string }> {
    const modified: Array<{ url: string; title: string; oldText: string; newText: string }> = [];

    const oldByNormalized = new Map<string, { title: string; textContent: string; contentHash: string }>();
    oldPages.forEach((data, url) => {
      oldByNormalized.set(this.normalizeUrl(url), data);
    });

    newPages.forEach((newPage, url) => {
      if (this.isArchiveUrl(url)) return;
      const normalizedUrl = this.normalizeUrl(url);
      const oldPage = oldByNormalized.get(normalizedUrl);
      if (oldPage && newPage.contentHash && oldPage.contentHash && newPage.contentHash !== oldPage.contentHash) {
        modified.push({
          url,
          title: newPage.title || oldPage.title,
          oldText: oldPage.textContent,
          newText: newPage.textContent
        });
      }
    });

    return modified;
  }

  private generateContextualDiff(oldText: string, newText: string): Array<{
    type: 'added' | 'removed' | 'modified';
    paragraph: string;
    oldFragment?: string;
    newFragment?: string;
  }> {
    const oldParas = this.splitIntoParagraphs(oldText);
    const newParas = this.splitIntoParagraphs(newText);

    const oldSet = new Set(oldParas);
    const newSet = new Set(newParas);

    const diffs: Array<{
      type: 'added' | 'removed' | 'modified';
      paragraph: string;
      oldFragment?: string;
      newFragment?: string;
    }> = [];

    const addedParas = newParas.filter(p => !oldSet.has(p));
    const removedParas = oldParas.filter(p => !newSet.has(p));

    const matched = new Set<number>();

    for (let i = 0; i < addedParas.length; i++) {
      let bestMatch = -1;
      let bestScore = 0;

      for (let j = 0; j < removedParas.length; j++) {
        if (matched.has(j)) continue;
        const score = this.similarity(addedParas[i], removedParas[j]);
        if (score > bestScore && score > 0.4) {
          bestScore = score;
          bestMatch = j;
        }
      }

      if (bestMatch >= 0) {
        matched.add(bestMatch);
        const wordDiff = this.wordLevelDiff(removedParas[bestMatch], addedParas[i]);
        if (wordDiff) {
          diffs.push({
            type: 'modified',
            paragraph: addedParas[i],
            oldFragment: wordDiff.removed,
            newFragment: wordDiff.added
          });
        }
      } else {
        diffs.push({
          type: 'added',
          paragraph: addedParas[i]
        });
      }
    }

    for (let j = 0; j < removedParas.length; j++) {
      if (!matched.has(j)) {
        diffs.push({
          type: 'removed',
          paragraph: removedParas[j]
        });
      }
    }

    return diffs;
  }

  private splitIntoParagraphs(text: string): string[] {
    let parts = text.split(/(?<=[.!?।。:،])\s+/g)
      .map(s => s.trim())
      .filter(s => s.length > 10);

    if (parts.length <= 1 && text.length > 50) {
      parts = text.split(/\s{2,}|\n+/g)
        .map(s => s.trim())
        .filter(s => s.length > 10);
    }

    if (parts.length <= 1 && text.length > 50) {
      const words = text.split(/\s+/);
      const chunks: string[] = [];
      for (let i = 0; i < words.length; i += 20) {
        const chunk = words.slice(i, i + 20).join(" ");
        if (chunk.length > 10) chunks.push(chunk);
      }
      return chunks.length > 0 ? chunks : [text.substring(0, 500)];
    }

    return parts.length > 0 ? parts : (text.length > 10 ? [text.substring(0, 500)] : []);
  }

  private similarity(a: string, b: string): number {
    const arrA = a.split(/\s+/);
    const wordsB = new Set(b.split(/\s+/));
    let overlap = 0;
    arrA.forEach(w => {
      if (wordsB.has(w)) overlap++;
    });
    const total = Math.max(arrA.length, wordsB.size);
    return total > 0 ? overlap / total : 0;
  }

  private wordLevelDiff(oldStr: string, newStr: string): { removed: string; added: string; context: string } | null {
    const oldWords = oldStr.split(/\s+/);
    const newWords = newStr.split(/\s+/);

    let prefixLen = 0;
    while (prefixLen < oldWords.length && prefixLen < newWords.length && oldWords[prefixLen] === newWords[prefixLen]) {
      prefixLen++;
    }

    let suffixLen = 0;
    while (
      suffixLen < (oldWords.length - prefixLen) &&
      suffixLen < (newWords.length - prefixLen) &&
      oldWords[oldWords.length - 1 - suffixLen] === newWords[newWords.length - 1 - suffixLen]
    ) {
      suffixLen++;
    }

    const removedWords = oldWords.slice(prefixLen, oldWords.length - suffixLen);
    const addedWords = newWords.slice(prefixLen, newWords.length - suffixLen);

    if (removedWords.length === 0 && addedWords.length === 0) return null;

    const contextBefore = oldWords.slice(Math.max(0, prefixLen - 5), prefixLen).join(" ");
    const contextAfter = oldWords.slice(oldWords.length - suffixLen, oldWords.length - suffixLen + 5).join(" ");

    return {
      removed: removedWords.join(" "),
      added: addedWords.join(" "),
      context: `...${contextBefore} [CHANGE] ${contextAfter}...`
    };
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

  private categorizeChanges(oldContent: ParsedContent, newContent: ParsedContent, siteUrl: string, failedUrls: string[] = []): DetectedChange[] {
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

    const deletedPages = this.findDeletedPages(oldContent.links, newContent.links, failedUrls);
    for (const page of deletedPages) {
      changes.push({
        type: 'page_deleted',
        url: page.url,
        title: page.title,
        severity: 'high'
      });
    }

    if (failedUrls.length > 0) {
      const failedUrlSet = new Set(failedUrls.map(u => this.normalizeUrl(u)));
      for (const [pageUrl, pageData] of oldContent.pages) {
        const norm = this.normalizeUrl(pageUrl);
        if (failedUrlSet.has(norm) && pageData.textContent && pageData.contentHash) {
          changes.push({
            type: 'page_unavailable',
            url: pageUrl,
            title: pageData.title || pageUrl,
            severity: 'medium'
          });
        }
      }
    }

    const normalizedMainUrl = this.normalizeUrl(siteUrl);
    const modifiedPages = this.findModifiedPages(oldContent.pages, newContent.pages);
    for (const mod of modifiedPages) {
      if (this.normalizeUrl(mod.url) === normalizedMainUrl) continue;
      const diffs = this.generateContextualDiff(mod.oldText, mod.newText);
      if (diffs.length === 0) continue;

      const pageDiffs: PageDiff[] = [];
      for (const diff of diffs) {
        if (diff.type === 'modified') {
          pageDiffs.push({
            kind: 'modified',
            oldText: diff.oldFragment || '',
            newText: diff.newFragment || '',
            context: diff.paragraph,
          });
        } else if (diff.type === 'added') {
          pageDiffs.push({
            kind: 'added',
            newText: diff.paragraph,
          });
        } else if (diff.type === 'removed') {
          pageDiffs.push({
            kind: 'removed',
            oldText: diff.paragraph,
          });
        }
      }

      if (pageDiffs.length > 0) {
        changes.push({
          type: 'page_modified',
          url: mod.url,
          title: mod.title,
          diffs: pageDiffs,
          severity: 'medium',
        });
      }
    }

    const textChanges = this.findTextChanges(oldContent.textContent, newContent.textContent);
    const mainPageDiffs: PageDiff[] = [];

    for (const para of textChanges.newParagraphs) {
      mainPageDiffs.push({ kind: 'added', newText: para });
    }
    for (const text of textChanges.deletedText) {
      mainPageDiffs.push({ kind: 'removed', oldText: text });
    }
    for (const mod of textChanges.modifiedWords) {
      mainPageDiffs.push({ kind: 'modified', oldText: mod.old, newText: mod.new });
    }

    if (mainPageDiffs.length > 0) {
      const onlyWordMods =
        textChanges.newParagraphs.length === 0 &&
        textChanges.deletedText.length === 0 &&
        textChanges.modifiedWords.length > 0;
      changes.push({
        type: 'page_modified',
        url: siteUrl,
        title: newContent.title || oldContent.title || siteUrl,
        diffs: mainPageDiffs,
        severity: onlyWordMods ? 'low' : 'medium',
      });
    }

    return changes;
  }

  private buildSnapshotContent(
    baseContent: string,
    crawledPages: CrawledPage[],
    siteUrl: string,
    siteTitle: string,
    failedUrls: string[] = [],
    previousSnapshotContent?: string
  ): string {
    const existingLinks = new Set<string>();
    for (const line of baseContent.split("\n")) {
      if (!line.startsWith("LINK:")) continue;
      const afterPrefix = line.substring(5);
      const pipeIdx = afterPrefix.lastIndexOf("|");
      if (pipeIdx >= 0) {
        existingLinks.add(afterPrefix.substring(pipeIdx + 1).trim());
      }
    }

    const newLinkLines: string[] = [];

    if (!existingLinks.has(siteUrl)) {
      newLinkLines.push(`LINK:${siteTitle}|${siteUrl}`);
    }

    for (const page of crawledPages) {
      if (!existingLinks.has(page.url)) {
        newLinkLines.push(`LINK:${page.title}|${page.url}`);
      }
    }

    const crawledUrlSet = new Set(crawledPages.map(p => this.normalizeUrl(p.url)));
    crawledUrlSet.add(this.normalizeUrl(siteUrl));

    const allKnownNormalized = new Set<string>();
    existingLinks.forEach(url => {
      allKnownNormalized.add(this.normalizeUrl(url));
    });
    for (const line of newLinkLines) {
      const pipeIdx = line.lastIndexOf('|');
      if (pipeIdx >= 0) {
        allKnownNormalized.add(this.normalizeUrl(line.substring(pipeIdx + 1)));
      }
    }

    if (previousSnapshotContent) {
      for (const line of previousSnapshotContent.split("\n")) {
        if (!line.startsWith("LINK:")) continue;
        const afterPrefix = line.substring(5);
        const pipeIdx = afterPrefix.lastIndexOf("|");
        if (pipeIdx < 0) continue;
        const prevTitle = afterPrefix.substring(0, pipeIdx);
        const prevUrl = afterPrefix.substring(pipeIdx + 1).trim();
        const prevNorm = this.normalizeUrl(prevUrl);
        if (!allKnownNormalized.has(prevNorm)) {
          newLinkLines.push(`LINK:${prevTitle}|${prevUrl}`);
          allKnownNormalized.add(prevNorm);
        }
      }
    }

    let result = baseContent;
    if (newLinkLines.length > 0) {
      const linksIndex = result.indexOf("LINKS:");
      if (linksIndex >= 0) {
        const afterLinks = result.substring(linksIndex + "LINKS:".length);
        const existingLinkContent = afterLinks.trim();
        const allLinkContent = existingLinkContent
          ? `${newLinkLines.join("\n")}\n${existingLinkContent}`
          : newLinkLines.join("\n");
        result = result.substring(0, linksIndex) + "LINKS:\n" + allLinkContent;
      } else {
        result = result + "\nLINKS:\n" + newLinkLines.join("\n");
      }
    }

    const pageLines: string[] = ["PAGES:"];
    for (const page of crawledPages) {
      if (page.textContent && page.contentHash) {
        pageLines.push(`PAGE:${page.url}|${page.contentHash}|${page.title}`);
        pageLines.push(page.textContent.replace(/\n/g, " ").substring(0, 3000));
        pageLines.push("END_PAGE");
      }
    }

    if (previousSnapshotContent) {
      const prevParsed = this.parseContent(previousSnapshotContent);
      prevParsed.pages.forEach((pageData, pageUrl) => {
        const pageNorm = this.normalizeUrl(pageUrl);
        if (!crawledUrlSet.has(pageNorm) && pageData.textContent && pageData.contentHash) {
          pageLines.push(`PAGE:${pageUrl}|${pageData.contentHash}|${pageData.title}`);
          pageLines.push(pageData.textContent.replace(/\n/g, " ").substring(0, 3000));
          pageLines.push("END_PAGE");
        }
      });
    }

    result += "\n" + pageLines.join("\n");

    return result;
  }

  private buildPageSnapshotMap(existingSnapshots: PageSnapshot[]): Map<string, { title: string; textContent: string; contentHash: string }> {
    const map = new Map<string, { title: string; textContent: string; contentHash: string }>();
    for (const snap of existingSnapshots) {
      const parsed = parseMarkdownPage(snap.content);
      map.set(this.normalizeUrl(snap.url), {
        title: snap.title || snap.url,
        textContent: parsed.textContent,
        contentHash: snap.contentHash,
      });
    }
    return map;
  }

  private buildNewPagesMap(crawledPages: CrawledPage[]): Map<string, { title: string; textContent: string; contentHash: string }> {
    const map = new Map<string, { title: string; textContent: string; contentHash: string }>();
    for (const page of crawledPages) {
      if (page.textContent && page.contentHash) {
        map.set(this.normalizeUrl(page.url), {
          title: page.title,
          textContent: page.textContent,
          contentHash: page.contentHash,
        });
      }
    }
    return map;
  }

  private deduplicateLinks(links: ExtractedLink[]): ExtractedLink[] {
    const seen = new Set<string>();
    const result: ExtractedLink[] = [];
    for (const link of links) {
      const normalized = this.normalizeUrl(link.url);
      if (!seen.has(normalized)) {
        seen.add(normalized);
        result.push(link);
      }
    }
    return result;
  }

  private extractLinksFromSnapshots(existingSnapshots: PageSnapshot[]): ExtractedLink[] {
    const links: ExtractedLink[] = [];
    for (const snap of existingSnapshots) {
      links.push({ title: snap.title || snap.url, url: snap.url });
      const parsed = parseMarkdownPage(snap.content);
      if (parsed.links) {
        for (const link of parsed.links) {
          links.push({ title: link.title, url: link.url });
        }
      }
    }
    return this.deduplicateLinks(links);
  }

  private extractLinksFromCrawledPages(crawledPages: CrawledPage[], siteUrl: string, siteTitle: string): ExtractedLink[] {
    const links: ExtractedLink[] = [{ title: siteTitle, url: this.normalizeUrl(siteUrl) }];
    for (const page of crawledPages) {
      links.push({ title: page.title, url: this.normalizeUrl(page.url) });
    }
    return links;
  }

  private async savePageSnapshots(
    siteId: string,
    mainPageUrl: string,
    mainPageTitle: string,
    mainPageDescription: string,
    mainPageText: string,
    mainPageLinks: ExtractedLink[],
    crawledPages: CrawledPage[],
    existingSnapshots: PageSnapshot[],
    checkTimestamp: Date,
    failedUrls: string[] = []
  ): Promise<void> {
    const existingByUrl = new Map<string, PageSnapshot>();
    for (const snap of existingSnapshots) {
      existingByUrl.set(this.normalizeUrl(snap.url), snap);
    }

    const mainHash = CryptoJS.SHA256(mainPageText).toString().substring(0, 16);
    const mainMarkdown = pageToMarkdown({
      url: mainPageUrl,
      title: mainPageTitle,
      description: mainPageDescription,
      textContent: mainPageText,
      contentHash: mainHash,
      links: mainPageLinks,
    });
    const normalizedMainUrl = this.normalizeUrl(mainPageUrl);
    const existingMain = existingByUrl.get(normalizedMainUrl);
    if (!existingMain || existingMain.contentHash !== mainHash) {
      await storage.upsertPageSnapshot(siteId, normalizedMainUrl, mainPageTitle, mainHash, mainMarkdown, checkTimestamp);
    }

    const currentUrls = new Set<string>([normalizedMainUrl]);
    for (const page of crawledPages) {
      if (!page.textContent || !page.contentHash) continue;
      const normalizedUrl = this.normalizeUrl(page.url);
      if (normalizedUrl === normalizedMainUrl) continue;
      currentUrls.add(normalizedUrl);

      const existing = existingByUrl.get(normalizedUrl);
      if (existing && existing.contentHash === page.contentHash) {
        continue;
      }

      const markdown = pageToMarkdown({
        url: page.url,
        title: page.title,
        textContent: page.textContent,
        contentHash: page.contentHash,
      });
      await storage.upsertPageSnapshot(siteId, normalizedUrl, page.title, page.contentHash, markdown, checkTimestamp);
    }

    if (failedUrls.length === 0) {
      const deletedUrls: string[] = [];
      existingByUrl.forEach((_, existingUrl) => {
        if (!currentUrls.has(existingUrl)) {
          deletedUrls.push(existingUrl);
        }
      });
      if (deletedUrls.length > 0) {
        await storage.deletePageSnapshotsByUrls(siteId, deletedUrls);
      }
    }
  }

  async checkSiteForChanges(site: MonitoredSite): Promise<ChangeDetectionResult> {
    console.log(`Checking site: ${site.name} (${site.url})`);
    const checkTimestamp = new Date();

    const mainPage = await this.fetchPage(site.url);
    const extractedContent = this.extractRelevantContent(mainPage.html, site.url);
    const siteTitle = mainPage.title || site.name;

    const existingPageSnapshots = await storage.getPageSnapshots(site.id);
    const checkCycleCount = await storage.getPageSnapshotCheckCycleCount(site.id);
    await storage.incrementSiteCheckCount(site.id);

    const parsedMain = this.parseContent(extractedContent);
    const mainPageText = parsedMain.textContent;

    if (mainPage.renderFailed || this.isErrorPage(mainPageText, mainPage.visibleText, mainPage.title)) {
      console.log(`  Main page returned error content for ${site.name}, skipping snapshot update`);
      logError({
        type: 'error_page_detected',
        message: `Main page returned error content for ${site.name}`,
        details: `URL: ${site.url} - extracted text length: ${mainPageText.length} chars`,
        siteId: site.id,
        siteName: site.name,
      });
      if (existingPageSnapshots.length > 0) {
        return {
          hasChanges: false,
          contentHash: 'unchanged',
          content: '',
        };
      }
    }

    let crawledPages: CrawledPage[] = [];
    let failedUrls: string[] = [];

    if (site.scope === "recursive") {
      console.log(`  Performing recursive crawl for: ${site.name}`);
      const crawlResult = await this.recursiveCrawl(site.url);
      crawledPages = crawlResult.pages;
      failedUrls = crawlResult.failedUrls;
      if (failedUrls.length > 0) {
        console.log(`  ${failedUrls.length} failed URLs during crawl`);
      }
      console.log(`  Total pages after recursive crawl: ${crawledPages.length}`);
    }

    const isFirstCrawl = existingPageSnapshots.length === 0;
    const suppressNotifications = checkCycleCount <= 1;
    const allLinks = this.deduplicateLinks([...parsedMain.links, ...this.extractLinksFromCrawledPages(crawledPages, site.url, siteTitle)]);

    if (isFirstCrawl) {
      console.log(`  First crawl for ${site.name} - saving baseline page snapshots (no notifications)`);
      await this.savePageSnapshots(
        site.id, site.url, siteTitle, parsedMain.description, mainPageText,
        allLinks, crawledPages, existingPageSnapshots, checkTimestamp, failedUrls
      );

      return { hasChanges: false, contentHash: 'baseline', content: '' };
    }

    const oldPages = this.buildPageSnapshotMap(existingPageSnapshots);
    const newPages = this.buildNewPagesMap(crawledPages);
    const normalizedMainUrl = this.normalizeUrl(site.url);
    const mainTextHash = CryptoJS.SHA256(mainPageText).toString().substring(0, 16);
    newPages.set(normalizedMainUrl, {
      title: siteTitle,
      textContent: mainPageText,
      contentHash: mainTextHash,
    });

    const oldLinks = this.extractLinksFromSnapshots(existingPageSnapshots);

    const oldParsed: ParsedContent = {
      title: '',
      description: '',
      textContent: '',
      links: oldLinks,
      pages: oldPages,
    };

    const mainSnap = existingPageSnapshots.find(s => this.normalizeUrl(s.url) === normalizedMainUrl);
    if (mainSnap) {
      const parsed = parseMarkdownPage(mainSnap.content);
      oldParsed.title = parsed.title;
      oldParsed.description = parsed.description || '';
      oldParsed.textContent = parsed.textContent;
    }

    const newParsed: ParsedContent = {
      title: siteTitle,
      description: parsedMain.description,
      textContent: mainPageText,
      links: allLinks,
      pages: newPages,
    };

    const detectedChanges = this.categorizeChanges(oldParsed, newParsed, site.url, failedUrls);

    await this.savePageSnapshots(
      site.id, site.url, siteTitle, parsedMain.description, mainPageText,
      allLinks, crawledPages, existingPageSnapshots, checkTimestamp, failedUrls
    );

    if (detectedChanges.length === 0) {
      return { hasChanges: false, contentHash: 'updated', content: '' };
    }

    if (suppressNotifications) {
      console.log(`  Second crawl for ${site.name} - establishing baseline comparison (no notifications)`);
      return { hasChanges: false, contentHash: 'updated', content: '' };
    }

    if (site.sensitivity === "low") {
      const hasHighSeverity = detectedChanges.some(c => c.severity === "high");
      if (!hasHighSeverity) {
        return { hasChanges: false, contentHash: 'updated', content: '' };
      }
    } else if (site.sensitivity === "medium") {
      const hasMediumOrHighSeverity = detectedChanges.some(c => c.severity === "medium" || c.severity === "high");
      if (!hasMediumOrHighSeverity) {
        return { hasChanges: false, contentHash: 'updated', content: '' };
      }
    }

    const changeDescription = this.summarizeChanges(detectedChanges);
    const highestSeverity = this.getHighestSeverity(detectedChanges);

    await storage.createChangeLog({
      siteId: site.id,
      siteName: site.name,
      type: changeDescription.type,
      description: changeDescription.description,
      severity: highestSeverity,
      url: site.url,
    });

    await notificationService.sendChangeNotifications(site, detectedChanges);

    return {
      hasChanges: true,
      changeType: changeDescription.type,
      description: changeDescription.description,
      severity: highestSeverity,
      contentHash: 'updated',
      content: '',
    };
  }

  private summarizeChanges(changes: DetectedChange[]): { type: string; description: string } {
    const counts: Record<string, number> = {
      new_page: 0,
      new_paragraph: 0,
      word_modified: 0,
      page_deleted: 0,
      text_deleted: 0,
      page_modified: 0,
      page_unavailable: 0
    };

    for (const change of changes) {
      counts[change.type] = (counts[change.type] || 0) + 1;
    }

    const parts: string[] = [];
    if (counts.new_page > 0) parts.push(`${counts.new_page} new page(s)`);
    if (counts.page_modified > 0) parts.push(`${counts.page_modified} page modification(s)`);
    if (counts.page_deleted > 0) parts.push(`${counts.page_deleted} page(s) deleted`);
    if (counts.page_unavailable > 0) parts.push(`${counts.page_unavailable} page(s) unavailable`);

    let type = "Content Update";
    if (counts.new_page > 0 || counts.page_deleted > 0) {
      type = "Page Changes";
    } else if (counts.page_modified > 0) {
      type = "Page Modified";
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
    const checkTimestamp = new Date();

    const mainPage = await this.fetchPage(site.url);
    const extractedContent = this.extractRelevantContent(mainPage.html, site.url);
    const siteTitle = mainPage.title || site.name;

    const parsedMain = this.parseContent(extractedContent);

    let crawledPages: CrawledPage[] = [];
    let failedUrls: string[] = [];
    if (site.scope === "recursive") {
      console.log(`  Performing recursive crawl for: ${site.name}`);
      const crawlResult = await this.recursiveCrawl(site.url);
      crawledPages = crawlResult.pages;
      failedUrls = crawlResult.failedUrls;
    }

    const existingSnapshots = await storage.getPageSnapshots(site.id);
    const allLinks = this.deduplicateLinks([...parsedMain.links, ...this.extractLinksFromCrawledPages(crawledPages, site.url, siteTitle)]);

    await this.savePageSnapshots(
      site.id, site.url, siteTitle, parsedMain.description, parsedMain.textContent,
      allLinks, crawledPages, existingSnapshots, checkTimestamp, failedUrls
    );

    const discoveredUrls: Array<{ title: string; url: string }> = [];
    const seenUrls = new Set<string>();

    discoveredUrls.push({ title: siteTitle, url: site.url });
    seenUrls.add(this.normalizeUrl(site.url));

    for (const page of crawledPages) {
      const norm = this.normalizeUrl(page.url);
      if (!seenUrls.has(norm)) {
        seenUrls.add(norm);
        discoveredUrls.push({ title: page.title, url: page.url });
      }
    }

    for (const link of parsedMain.links) {
      const norm = this.normalizeUrl(link.url);
      if (!seenUrls.has(norm)) {
        seenUrls.add(norm);
        discoveredUrls.push({ title: link.title, url: link.url });
      }
    }

    for (const { title, url } of discoveredUrls) {
      try {
        await storage.upsertUrlMapping({
          siteId: site.id,
          originalUrl: url,
          title: title || url,
        });
      } catch (err) {
      }
    }

    return { content: '', urlCount: discoveredUrls.length };
  }

  async checkSite(siteId: string): Promise<ChangeDetectionResult> {
    const site = await storage.getSite(siteId);
    if (!site) {
      throw new Error(`Site not found: ${siteId}`);
    }

    if (site.status === "paused") {
      throw new Error(`Site is paused: ${site.name}`);
    }

    if (this.sitesInProgress.has(siteId)) {
      throw new SiteCheckInProgressError(site.name);
    }
    this.sitesInProgress.add(siteId);

    try {
      const result = await this.checkSiteForChanges(site);

      await storage.updateSite(siteId, {
        lastChecked: new Date(),
      });

      const pruned = await storage.prunePageSnapshots(siteId, SNAPSHOT_RETENTION_PER_URL);
      if (pruned > 0) {
        console.log(`  Pruned ${pruned} old snapshot rows for ${site.name}`);
      }

      return result;
    } catch (err) {
      logError({
        type: 'crawl_error',
        message: `Site check failed for ${site.name}`,
        details: err instanceof Error ? err.message : "unknown error",
        siteId: site.id,
        siteName: site.name,
      });
      throw err;
    } finally {
      this.sitesInProgress.delete(siteId);
    }
  }
}

export const changeDetector = new ChangeDetector();
