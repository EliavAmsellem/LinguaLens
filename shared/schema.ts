import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, integer, boolean, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const SUPPORTED_LANGUAGE_CODES = ["en", "he", "ar", "ru", "fr", "es"];

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

const httpUrl = z.string().trim().refine(isHttpUrl, "Must be a valid http:// or https:// URL");
const optionalHttpUrl = z.string().trim()
  .refine(v => v === "" || isHttpUrl(v), "Must be a valid http:// or https:// URL")
  .nullable()
  .optional();

// Plain strings (not z.enum) so the inferred TypeScript types stay `string` for existing callers.
function oneOf(values: readonly string[]) {
  return z.string().refine(v => values.includes(v), `Must be one of: ${values.join(", ")}`);
}

const languagesSchema = z.array(oneOf(SUPPORTED_LANGUAGE_CODES)).min(1, "Select at least one language");

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  organizationName: text("organization_name"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  address: text("address"),
});

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
});

export const updateUserSchema = createInsertSchema(users).omit({
  id: true,
}).partial();

export type InsertUser = z.infer<typeof insertUserSchema>;
export type UpdateUser = z.infer<typeof updateUserSchema>;
export type User = typeof users.$inferSelect;

export const monitoredSites = pgTable("monitored_sites", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  url: text("url").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  frequency: varchar("frequency", { length: 20 }).notNull().default("Daily"),
  scope: varchar("scope", { length: 20 }).notNull().default("exact"),
  sensitivity: varchar("sensitivity", { length: 20 }).notNull().default("medium"),
  lastChecked: timestamp("last_checked"),
  checkCount: integer("check_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const insertMonitoredSiteSchema = createInsertSchema(monitoredSites).omit({
  id: true,
  createdAt: true,
  lastChecked: true,
  checkCount: true,
}).extend({
  name: z.string().trim().min(1, "Site name is required"),
  url: httpUrl,
  status: oneOf(["active", "paused"]).optional(),
  frequency: oneOf(["Daily", "Weekly", "Monthly"]).optional(),
  scope: oneOf(["exact", "recursive"]).optional(),
  sensitivity: oneOf(["low", "medium", "high"]).optional(),
});

export function nonEmptyPatch<T extends z.ZodTypeAny>(schema: T) {
  return schema.refine(
    (data: Record<string, unknown>) => Object.values(data).some(v => v !== undefined),
    "No editable fields provided",
  );
}

export const patchMonitoredSiteSchema = nonEmptyPatch(insertMonitoredSiteSchema.partial());

export const updateMonitoredSiteSchema = createInsertSchema(monitoredSites).omit({
  id: true,
  createdAt: true,
}).partial();

export type InsertMonitoredSite = z.infer<typeof insertMonitoredSiteSchema>;
export type UpdateMonitoredSite = z.infer<typeof updateMonitoredSiteSchema>;
export type MonitoredSite = typeof monitoredSites.$inferSelect;

export const changeLogs = pgTable("change_logs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siteId: varchar("site_id").notNull().references(() => monitoredSites.id, { onDelete: 'cascade' }),
  siteName: text("site_name").notNull(),
  timestamp: timestamp("timestamp").notNull().default(sql`now()`),
  type: varchar("type", { length: 50 }).notNull(),
  description: text("description").notNull(),
  severity: varchar("severity", { length: 20 }).notNull().default("low"),
  oldContent: text("old_content"),
  newContent: text("new_content"),
  url: text("url"),
});

export const insertChangeLogSchema = createInsertSchema(changeLogs).omit({
  id: true,
  timestamp: true,
});

export type InsertChangeLog = z.infer<typeof insertChangeLogSchema>;
export type ChangeLog = typeof changeLogs.$inferSelect;

// Global recipients - receive notifications for ALL monitored sites
export const globalRecipients = pgTable("global_recipients", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").notNull().unique(),
  languages: text("languages").array().notNull().default(sql`ARRAY['en']::text[]`),
  immediateAlerts: boolean("immediate_alerts").notNull().default(true),
  dailyDigest: boolean("daily_digest").notNull().default(false),
});

export const insertGlobalRecipientSchema = createInsertSchema(globalRecipients).omit({
  id: true,
}).extend({
  email: z.string().trim().email(),
  languages: languagesSchema.optional(),
});

export type InsertGlobalRecipient = z.infer<typeof insertGlobalRecipientSchema>;
export type GlobalRecipient = typeof globalRecipients.$inferSelect;

// Site-specific recipients - receive notifications ONLY for specific sites
export const siteRecipients = pgTable("site_recipients", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siteId: varchar("site_id").notNull().references(() => monitoredSites.id, { onDelete: 'cascade' }),
  email: text("email").notNull(),
  languages: text("languages").array().notNull().default(sql`ARRAY['en']::text[]`),
  immediateAlerts: boolean("immediate_alerts").notNull().default(true),
  dailyDigest: boolean("daily_digest").notNull().default(false),
});

export const insertSiteRecipientSchema = createInsertSchema(siteRecipients).omit({
  id: true,
}).extend({
  email: z.string().trim().email(),
  languages: languagesSchema.optional(),
});

export type InsertSiteRecipient = z.infer<typeof insertSiteRecipientSchema>;
export type SiteRecipient = typeof siteRecipients.$inferSelect;

export const siteSnapshots = pgTable("site_snapshots", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siteId: varchar("site_id").notNull().references(() => monitoredSites.id, { onDelete: 'cascade' }),
  contentHash: text("content_hash").notNull(),
  content: text("content").notNull(),
  timestamp: timestamp("timestamp").notNull().default(sql`now()`),
});

export const insertSiteSnapshotSchema = createInsertSchema(siteSnapshots).omit({
  id: true,
  timestamp: true,
});

export type InsertSiteSnapshot = z.infer<typeof insertSiteSnapshotSchema>;
export type SiteSnapshot = typeof siteSnapshots.$inferSelect;

export const pageSnapshots = pgTable("page_snapshots", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siteId: varchar("site_id").notNull().references(() => monitoredSites.id, { onDelete: 'cascade' }),
  url: text("url").notNull(),
  title: text("title"),
  contentHash: text("content_hash").notNull(),
  content: text("content").notNull(),
  lastSeen: timestamp("last_seen").notNull().default(sql`now()`),
}, (table) => [
  uniqueIndex("page_snapshots_site_url_idx").on(table.siteId, table.url),
]);

export const insertPageSnapshotSchema = createInsertSchema(pageSnapshots).omit({
  id: true,
  lastSeen: true,
});

export type InsertPageSnapshot = z.infer<typeof insertPageSnapshotSchema>;
export type PageSnapshot = typeof pageSnapshots.$inferSelect;

export const urlMappings = pgTable("url_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siteId: varchar("site_id").notNull().references(() => monitoredSites.id, { onDelete: 'cascade' }),
  originalUrl: text("original_url").notNull(),
  title: text("title"),
  englishUrl: text("english_url"),
  frenchUrl: text("french_url"),
  russianUrl: text("russian_url"),
  arabicUrl: text("arabic_url"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

export const insertUrlMappingSchema = createInsertSchema(urlMappings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  originalUrl: httpUrl,
  englishUrl: optionalHttpUrl,
  frenchUrl: optionalHttpUrl,
  russianUrl: optionalHttpUrl,
  arabicUrl: optionalHttpUrl,
});

export type InsertUrlMapping = z.infer<typeof insertUrlMappingSchema>;
export type UrlMapping = typeof urlMappings.$inferSelect;

export const errorLogs = pgTable("error_logs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siteId: varchar("site_id").references(() => monitoredSites.id, { onDelete: 'cascade' }),
  siteName: text("site_name"),
  type: varchar("type", { length: 50 }).notNull(),
  message: text("message").notNull(),
  details: text("details"),
  timestamp: timestamp("timestamp").notNull().default(sql`now()`),
});

export const insertErrorLogSchema = createInsertSchema(errorLogs).omit({
  id: true,
  timestamp: true,
});

export type InsertErrorLog = z.infer<typeof insertErrorLogSchema>;
export type ErrorLog = typeof errorLogs.$inferSelect;
