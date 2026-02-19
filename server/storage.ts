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
  type UrlMapping,
  type InsertUrlMapping,
  type AppAuth,
  type ErrorLog,
  type InsertErrorLog,
  users,
  monitoredSites,
  changeLogs,
  globalRecipients,
  siteRecipients,
  siteSnapshots,
  urlMappings,
  appAuth,
  errorLogs
} from "@shared/schema";
import { randomUUID } from "crypto";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, desc, and } from "drizzle-orm";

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

  // Site Snapshots methods
  getLatestSnapshot(siteId: string): Promise<SiteSnapshot | undefined>;
  createSnapshot(snapshot: InsertSiteSnapshot): Promise<SiteSnapshot>;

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

  // Auth methods
  getAppAuth(): Promise<AppAuth | undefined>;
  createAppAuth(passwordHash: string): Promise<AppAuth>;
  setResetToken(id: string, token: string, expiry: Date): Promise<void>;
  updateAppAuthPassword(id: string, passwordHash: string): Promise<void>;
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

  async createSnapshot(snapshot: InsertSiteSnapshot): Promise<SiteSnapshot> {
    const result = await this.db.insert(siteSnapshots).values(snapshot).returning();
    return result[0];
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

  async getAppAuth(): Promise<AppAuth | undefined> {
    const result = await this.db.select().from(appAuth).limit(1);
    return result[0];
  }

  async createAppAuth(passwordHash: string): Promise<AppAuth> {
    const result = await this.db.insert(appAuth).values({ passwordHash }).returning();
    return result[0];
  }

  async setResetToken(id: string, token: string, expiry: Date): Promise<void> {
    await this.db
      .update(appAuth)
      .set({ resetToken: token, resetTokenExpiry: expiry })
      .where(eq(appAuth.id, id));
  }

  async updateAppAuthPassword(id: string, passwordHash: string): Promise<void> {
    await this.db
      .update(appAuth)
      .set({ passwordHash, resetToken: null, resetTokenExpiry: null })
      .where(eq(appAuth.id, id));
  }
}

export const storage = new DrizzleStorage();
