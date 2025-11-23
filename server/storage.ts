import { 
  type User, 
  type InsertUser,
  type MonitoredSite,
  type InsertMonitoredSite,
  type ChangeLog,
  type InsertChangeLog,
  type SiteRecipient,
  type InsertSiteRecipient,
  type SiteSnapshot,
  type InsertSiteSnapshot,
  users,
  monitoredSites,
  changeLogs,
  siteRecipients,
  siteSnapshots
} from "@shared/schema";
import { randomUUID } from "crypto";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq, desc } from "drizzle-orm";

export interface IStorage {
  // User methods
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;

  // Monitored Sites methods
  getAllSites(): Promise<MonitoredSite[]>;
  getSite(id: string): Promise<MonitoredSite | undefined>;
  createSite(site: InsertMonitoredSite): Promise<MonitoredSite>;
  updateSite(id: string, site: Partial<InsertMonitoredSite>): Promise<MonitoredSite | undefined>;
  deleteSite(id: string): Promise<void>;

  // Change Logs methods
  getChangeLogs(siteId?: string): Promise<ChangeLog[]>;
  createChangeLog(log: InsertChangeLog): Promise<ChangeLog>;

  // Site Recipients methods
  getRecipients(siteId: string): Promise<SiteRecipient[]>;
  createRecipient(recipient: InsertSiteRecipient): Promise<SiteRecipient>;
  updateRecipient(id: string, recipient: Partial<InsertSiteRecipient>): Promise<SiteRecipient | undefined>;
  deleteRecipient(id: string): Promise<void>;

  // Site Snapshots methods
  getLatestSnapshot(siteId: string): Promise<SiteSnapshot | undefined>;
  createSnapshot(snapshot: InsertSiteSnapshot): Promise<SiteSnapshot>;
}

export class DrizzleStorage implements IStorage {
  private db;

  constructor() {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is not set");
    }
    const sql = neon(process.env.DATABASE_URL);
    this.db = drizzle(sql);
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

  async updateSite(id: string, site: Partial<InsertMonitoredSite>): Promise<MonitoredSite | undefined> {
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
}

export const storage = new DrizzleStorage();
