import { 
  type User, 
  type InsertUser,
  type UpdateUser,
  type MonitoredSite,
  type InsertMonitoredSite,
  type UpdateMonitoredSite,
  type ChangeLog,
  type InsertChangeLog,
  type GlobalRecipient,
  type InsertGlobalRecipient,
  type SiteRecipient,
  type InsertSiteRecipient,
  type SiteSnapshot,
  type InsertSiteSnapshot,
  type PageSnapshot,
  type InsertPageSnapshot,
  type UrlMapping,
  type InsertUrlMapping,
  type ErrorLog,
  type InsertErrorLog,
  users,
  monitoredSites,
  changeLogs,
  globalRecipients,
  siteRecipients,
  siteSnapshots,
  pageSnapshots,
  urlMappings,
  errorLogs
} from "@shared/schema";
import { randomUUID } from "crypto";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, desc, and, count, sql } from "drizzle-orm";
import { compressContent, decompressContent } from "./compression";

export interface IStorage {
  // User methods
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, user: UpdateUser): Promise<User | undefined>;
  getFirstUser(): Promise<User | undefined>;

  // Monitored Sites methods
  getAllSites(): Promise<MonitoredSite[]>;
  getSite(id: string): Promise<MonitoredSite | undefined>;
  createSite(site: InsertMonitoredSite): Promise<MonitoredSite>;
  updateSite(id: string, site: UpdateMonitoredSite): Promise<MonitoredSite | undefined>;
  deleteSite(id: string): Promise<void>;

  // Change Logs methods
  getChangeLogs(siteId?: string): Promise<ChangeLog[]>;
  createChangeLog(log: InsertChangeLog): Promise<ChangeLog>;

  // Global Recipients methods
  getAllGlobalRecipients(): Promise<GlobalRecipient[]>;
  createGlobalRecipient(recipient: InsertGlobalRecipient): Promise<GlobalRecipient>;
  updateGlobalRecipient(id: string, recipient: Partial<InsertGlobalRecipient>): Promise<GlobalRecipient | undefined>;
  deleteGlobalRecipient(id: string): Promise<void>;

  // Site Recipients methods
  getRecipients(siteId: string): Promise<SiteRecipient[]>;
  createRecipient(recipient: InsertSiteRecipient): Promise<SiteRecipient>;
  updateRecipient(id: string, recipient: Partial<InsertSiteRecipient>): Promise<SiteRecipient | undefined>;
  deleteRecipient(id: string): Promise<void>;

  // Site Snapshots methods (legacy)
  getLatestSnapshot(siteId: string): Promise<SiteSnapshot | undefined>;
  getSnapshotCount(siteId: string): Promise<number>;
  createSnapshot(snapshot: InsertSiteSnapshot): Promise<SiteSnapshot>;

  // Page Snapshots methods
  getPageSnapshots(siteId: string): Promise<PageSnapshot[]>;
  getPageSnapshotCheckCycleCount(siteId: string): Promise<number>;
  incrementSiteCheckCount(siteId: string): Promise<void>;
  upsertPageSnapshot(siteId: string, url: string, title: string, contentHash: string, content: string, checkTimestamp?: Date): Promise<PageSnapshot>;
  deletePageSnapshot(id: string): Promise<void>;
  deletePageSnapshotsByUrls(siteId: string, urls: string[]): Promise<void>;
  prunePageSnapshots(siteId: string, keepCount: number, urlList?: string[]): Promise<number>;

  // URL Mappings methods
  getUrlMappings(siteId?: string): Promise<UrlMapping[]>;
  getUrlMapping(id: string): Promise<UrlMapping | undefined>;
  createUrlMapping(mapping: InsertUrlMapping): Promise<UrlMapping>;
  updateUrlMapping(id: string, mapping: Partial<InsertUrlMapping>): Promise<UrlMapping | undefined>;
  deleteUrlMapping(id: string): Promise<void>;
  upsertUrlMapping(mapping: InsertUrlMapping): Promise<UrlMapping>;

  // Error Logs methods
  getErrorLogs(siteId?: string): Promise<ErrorLog[]>;
  createErrorLog(log: InsertErrorLog): Promise<ErrorLog>;
  clearErrorLogs(): Promise<void>;
}

export class DrizzleStorage implements IStorage {
  private db;
  private pool;

  constructor() {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is not set");
    }
    this.pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
    this.db = drizzle(this.pool);
  }

  getPool() {
    return this.pool;
  }

  // User methods
  async getUser(id: string): Promise<User | undefined> {
    const result = await this.db.select().from(users).where(eq(users.id, id));
    return result[0];
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const result = await this.db.select().from(users).where(eq(users.username, username));
    return result[0];
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const result = await this.db.insert(users).values(insertUser).returning();
    return result[0];
  }

  async updateUser(id: string, updateUser: UpdateUser): Promise<User | undefined> {
    const result = await this.db
      .update(users)
      .set(updateUser)
      .where(eq(users.id, id))
      .returning();
    return result[0];
  }

  async getFirstUser(): Promise<User | undefined> {
    const result = await this.db.select().from(users).limit(1);
    return result[0];
  }

  // Monitored Sites methods
  async getAllSites(): Promise<MonitoredSite[]> {
    return this.db.select().from(monitoredSites);
  }

  async getSite(id: string): Promise<MonitoredSite | undefined> {
    const result = await this.db.select().from(monitoredSites).where(eq(monitoredSites.id, id));
    return result[0];
  }

  async createSite(site: InsertMonitoredSite): Promise<MonitoredSite> {
    const result = await this.db.insert(monitoredSites).values(site).returning();
    return result[0];
  }

  async updateSite(id: string, site: UpdateMonitoredSite): Promise<MonitoredSite | undefined> {
    const result = await this.db
      .update(monitoredSites)
      .set(site)
      .where(eq(monitoredSites.id, id))
      .returning();
    return result[0];
  }

  async deleteSite(id: string): Promise<void> {
    await this.db.delete(monitoredSites).where(eq(monitoredSites.id, id));
  }

  // Change Logs methods
  async getChangeLogs(siteId?: string): Promise<ChangeLog[]> {
    if (siteId) {
      return this.db
        .select()
        .from(changeLogs)
        .where(eq(changeLogs.siteId, siteId))
        .orderBy(desc(changeLogs.timestamp));
    }
    return this.db.select().from(changeLogs).orderBy(desc(changeLogs.timestamp));
  }

  async createChangeLog(log: InsertChangeLog): Promise<ChangeLog> {
    const result = await this.db.insert(changeLogs).values(log).returning();
    return result[0];
  }

  // Global Recipients methods
  async getAllGlobalRecipients(): Promise<GlobalRecipient[]> {
    return this.db.select().from(globalRecipients);
  }

  async createGlobalRecipient(recipient: InsertGlobalRecipient): Promise<GlobalRecipient> {
    const result = await this.db.insert(globalRecipients).values(recipient).returning();
    return result[0];
  }

  async updateGlobalRecipient(id: string, recipient: Partial<InsertGlobalRecipient>): Promise<GlobalRecipient | undefined> {
    const result = await this.db
      .update(globalRecipients)
      .set(recipient)
      .where(eq(globalRecipients.id, id))
      .returning();
    return result[0];
  }

  async deleteGlobalRecipient(id: string): Promise<void> {
    await this.db.delete(globalRecipients).where(eq(globalRecipients.id, id));
  }

  // Site Recipients methods
  async getRecipients(siteId: string): Promise<SiteRecipient[]> {
    return this.db.select().from(siteRecipients).where(eq(siteRecipients.siteId, siteId));
  }

  async createRecipient(recipient: InsertSiteRecipient): Promise<SiteRecipient> {
    const result = await this.db.insert(siteRecipients).values(recipient).returning();
    return result[0];
  }

  async updateRecipient(id: string, recipient: Partial<InsertSiteRecipient>): Promise<SiteRecipient | undefined> {
    const result = await this.db
      .update(siteRecipients)
      .set(recipient)
      .where(eq(siteRecipients.id, id))
      .returning();
    return result[0];
  }

  async deleteRecipient(id: string): Promise<void> {
    await this.db.delete(siteRecipients).where(eq(siteRecipients.id, id));
  }

  // Site Snapshots methods
  async getLatestSnapshot(siteId: string): Promise<SiteSnapshot | undefined> {
    const result = await this.db
      .select()
      .from(siteSnapshots)
      .where(eq(siteSnapshots.siteId, siteId))
      .orderBy(desc(siteSnapshots.timestamp))
      .limit(1);
    return result[0];
  }

  async getSnapshotCount(siteId: string): Promise<number> {
    const result = await this.db
      .select({ count: count() })
      .from(siteSnapshots)
      .where(eq(siteSnapshots.siteId, siteId));
    return result[0]?.count ?? 0;
  }

  async createSnapshot(snapshot: InsertSiteSnapshot): Promise<SiteSnapshot> {
    const result = await this.db.insert(siteSnapshots).values(snapshot).returning();
    return result[0];
  }

  // Page Snapshots methods
  async getPageSnapshots(siteId: string): Promise<PageSnapshot[]> {
    const rows = await this.db
      .select()
      .from(pageSnapshots)
      .where(eq(pageSnapshots.siteId, siteId));
    return rows.map(row => ({
      ...row,
      content: decompressContent(row.content),
    }));
  }

  async getPageSnapshotCheckCycleCount(siteId: string): Promise<number> {
    const result = await this.db
      .select({ checkCount: monitoredSites.checkCount })
      .from(monitoredSites)
      .where(eq(monitoredSites.id, siteId));
    return result[0]?.checkCount ?? 0;
  }

  async incrementSiteCheckCount(siteId: string): Promise<void> {
    await this.db
      .update(monitoredSites)
      .set({ checkCount: sql`${monitoredSites.checkCount} + 1` })
      .where(eq(monitoredSites.id, siteId));
  }

  async upsertPageSnapshot(siteId: string, url: string, title: string, contentHash: string, content: string, checkTimestamp?: Date): Promise<PageSnapshot> {
    const ts = checkTimestamp || new Date();
    const compressed = compressContent(content);
    const existing = await this.db
      .select()
      .from(pageSnapshots)
      .where(
        and(
          eq(pageSnapshots.siteId, siteId),
          eq(pageSnapshots.url, url)
        )
      );
    if (existing.length > 0) {
      const result = await this.db
        .update(pageSnapshots)
        .set({ title, contentHash, content: compressed, lastSeen: ts })
        .where(eq(pageSnapshots.id, existing[0].id))
        .returning();
      return { ...result[0], content };
    }
    const result = await this.db
      .insert(pageSnapshots)
      .values({ siteId, url, title, contentHash, content: compressed })
      .returning();
    if (result[0]) {
      await this.db
        .update(pageSnapshots)
        .set({ lastSeen: ts })
        .where(eq(pageSnapshots.id, result[0].id));
      result[0].lastSeen = ts;
    }
    return { ...result[0], content };
  }

  async deletePageSnapshot(id: string): Promise<void> {
    await this.db
      .delete(pageSnapshots)
      .where(eq(pageSnapshots.id, id));
  }

  async deletePageSnapshotsByUrls(siteId: string, urls: string[]): Promise<void> {
    if (urls.length === 0) return;
    const placeholders = urls.map((_, i) => `$${i + 2}`).join(', ');
    await this.pool.query(
      `DELETE FROM page_snapshots WHERE site_id = $1 AND url IN (${placeholders})`,
      [siteId, ...urls]
    );
  }

  async prunePageSnapshots(siteId: string, keepCount: number, urlList?: string[]): Promise<number> {
    let query: string;
    let params: any[];

    if (urlList && urlList.length > 0) {
      const placeholders = urlList.map((_, i) => `$${i + 3}`).join(', ');
      query = `DELETE FROM page_snapshots
       WHERE id IN (
         SELECT id FROM (
           SELECT id, ROW_NUMBER() OVER (
             PARTITION BY site_id, url
             ORDER BY last_seen DESC, id DESC
           ) as rn
           FROM page_snapshots
           WHERE site_id = $1 AND url IN (${placeholders})
         ) ranked
         WHERE rn > $2
       )`;
      params = [siteId, keepCount, ...urlList];
    } else {
      query = `DELETE FROM page_snapshots
       WHERE id IN (
         SELECT id FROM (
           SELECT id, ROW_NUMBER() OVER (
             PARTITION BY site_id, url
             ORDER BY last_seen DESC, id DESC
           ) as rn
           FROM page_snapshots
           WHERE site_id = $1
         ) ranked
         WHERE rn > $2
       )`;
      params = [siteId, keepCount];
    }

    const result = await this.pool.query(query, params);
    return result.rowCount ?? 0;
  }

  // URL Mappings methods
  async getUrlMappings(siteId?: string): Promise<UrlMapping[]> {
    if (siteId) {
      return this.db
        .select()
        .from(urlMappings)
        .where(eq(urlMappings.siteId, siteId))
        .orderBy(desc(urlMappings.updatedAt));
    }
    return this.db.select().from(urlMappings).orderBy(desc(urlMappings.updatedAt));
  }

  async getUrlMapping(id: string): Promise<UrlMapping | undefined> {
    const result = await this.db.select().from(urlMappings).where(eq(urlMappings.id, id));
    return result[0];
  }

  async createUrlMapping(mapping: InsertUrlMapping): Promise<UrlMapping> {
    const result = await this.db.insert(urlMappings).values(mapping).returning();
    return result[0];
  }

  async updateUrlMapping(id: string, mapping: Partial<InsertUrlMapping>): Promise<UrlMapping | undefined> {
    const result = await this.db
      .update(urlMappings)
      .set({ ...mapping, updatedAt: new Date() })
      .where(eq(urlMappings.id, id))
      .returning();
    return result[0];
  }

  async deleteUrlMapping(id: string): Promise<void> {
    await this.db.delete(urlMappings).where(eq(urlMappings.id, id));
  }

  async upsertUrlMapping(mapping: InsertUrlMapping): Promise<UrlMapping> {
    const existing = await this.db
      .select()
      .from(urlMappings)
      .where(
        and(
          eq(urlMappings.siteId, mapping.siteId),
          eq(urlMappings.originalUrl, mapping.originalUrl)
        )
      );
    if (existing.length > 0) {
      const result = await this.db
        .update(urlMappings)
        .set({ ...mapping, updatedAt: new Date() })
        .where(eq(urlMappings.id, existing[0].id))
        .returning();
      return result[0];
    }
    const result = await this.db.insert(urlMappings).values(mapping).returning();
    return result[0];
  }

  async getErrorLogs(siteId?: string): Promise<ErrorLog[]> {
    if (siteId) {
      return await this.db.select().from(errorLogs).where(eq(errorLogs.siteId, siteId)).orderBy(desc(errorLogs.timestamp));
    }
    return await this.db.select().from(errorLogs).orderBy(desc(errorLogs.timestamp)).limit(500);
  }

  async createErrorLog(log: InsertErrorLog): Promise<ErrorLog> {
    const [result] = await this.db.insert(errorLogs).values(log).returning();
    return result;
  }

  async clearErrorLogs(): Promise<void> {
    await this.db.delete(errorLogs);
  }
}

export const storage = new DrizzleStorage();
