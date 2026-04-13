CREATE TABLE "change_logs" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" varchar NOT NULL,
	"site_name" text NOT NULL,
	"timestamp" timestamp DEFAULT now() NOT NULL,
	"type" varchar(50) NOT NULL,
	"description" text NOT NULL,
	"severity" varchar(20) DEFAULT 'low' NOT NULL,
	"old_content" text,
	"new_content" text,
	"url" text
);
--> statement-breakpoint
CREATE TABLE "error_logs" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" varchar,
	"site_name" text,
	"type" varchar(50) NOT NULL,
	"message" text NOT NULL,
	"details" text,
	"timestamp" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "global_recipients" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"languages" text[] DEFAULT ARRAY['en']::text[] NOT NULL,
	"immediate_alerts" boolean DEFAULT true NOT NULL,
	"daily_digest" boolean DEFAULT false NOT NULL,
	CONSTRAINT "global_recipients_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "monitored_sites" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"frequency" varchar(20) DEFAULT 'Daily' NOT NULL,
	"scope" varchar(20) DEFAULT 'exact' NOT NULL,
	"sensitivity" varchar(20) DEFAULT 'medium' NOT NULL,
	"last_checked" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "page_snapshots" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" varchar NOT NULL,
	"url" text NOT NULL,
	"title" text,
	"content_hash" text NOT NULL,
	"content" text NOT NULL,
	"last_seen" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_recipients" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" varchar NOT NULL,
	"email" text NOT NULL,
	"languages" text[] DEFAULT ARRAY['en']::text[] NOT NULL,
	"immediate_alerts" boolean DEFAULT true NOT NULL,
	"daily_digest" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_snapshots" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" varchar NOT NULL,
	"content_hash" text NOT NULL,
	"content" text NOT NULL,
	"timestamp" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "url_mappings" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" varchar NOT NULL,
	"original_url" text NOT NULL,
	"title" text,
	"english_url" text,
	"french_url" text,
	"russian_url" text,
	"arabic_url" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"password" text NOT NULL,
	"organization_name" text,
	"contact_email" text,
	"contact_phone" text,
	"address" text,
	CONSTRAINT "users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
ALTER TABLE "change_logs" ADD CONSTRAINT "change_logs_site_id_monitored_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."monitored_sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "error_logs" ADD CONSTRAINT "error_logs_site_id_monitored_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."monitored_sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_snapshots" ADD CONSTRAINT "page_snapshots_site_id_monitored_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."monitored_sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_recipients" ADD CONSTRAINT "site_recipients_site_id_monitored_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."monitored_sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_snapshots" ADD CONSTRAINT "site_snapshots_site_id_monitored_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."monitored_sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "url_mappings" ADD CONSTRAINT "url_mappings_site_id_monitored_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."monitored_sites"("id") ON DELETE cascade ON UPDATE no action;