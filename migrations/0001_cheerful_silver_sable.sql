CREATE TABLE IF NOT EXISTS "page_snapshots" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" varchar NOT NULL,
	"url" text NOT NULL,
	"title" text,
	"content_hash" text NOT NULL,
	"content" text NOT NULL,
	"last_seen" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "page_snapshots" ADD CONSTRAINT "page_snapshots_site_id_monitored_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."monitored_sites"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "page_snapshots_site_url_idx" ON "page_snapshots" USING btree ("site_id","url");--> statement-breakpoint
ALTER TABLE "monitored_sites" ADD COLUMN IF NOT EXISTS "check_count" integer DEFAULT 0 NOT NULL;
