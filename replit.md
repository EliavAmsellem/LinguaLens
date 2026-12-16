# LinguaLens - Multilingual Website Monitoring Application

## Overview

LinguaLens is a full-stack web application that monitors websites for content changes and provides automated multilingual reporting capabilities. The system tracks specified URLs for updates, detects new pages, identifies content modifications, and sends multilingual email reports to stakeholders in their preferred language (Hebrew, Arabic, Russian, English, French, Spanish). Built with a modern TypeScript stack, it features a React frontend with shadcn/ui components and an Express backend with PostgreSQL database storage. Access is protected with HTTP Basic auth (`APP_USERNAME` / `APP_PASSWORD`); see Deployment below.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

**Framework & Build System**
- React 19 with TypeScript for type-safe component development
- Vite as the build tool and development server, configured to serve from the `client` directory
- Wouter for lightweight client-side routing instead of React Router
- TanStack Query (React Query) for server state management and API data fetching

**UI Component System**
- shadcn/ui component library (New York style variant) built on Radix UI primitives
- Tailwind CSS v4 for utility-first styling with custom design tokens
- Custom theme system using CSS variables for colors, spacing, and design tokens
- Component aliases configured via tsconfig paths (`@/components`, `@/lib`, etc.)

**State Management Pattern**
- Server state managed through TanStack Query with custom hooks in `client/src/lib/api.ts`
- Query client configured with infinite stale time and disabled automatic refetching
- Custom API wrapper functions for consistent error handling and request formatting

### Backend Architecture

**Server Framework**
- Express.js with TypeScript running on Node.js
- Dual-mode setup: development server with Vite middleware (`server/index-dev.ts`) and production build (`server/index-prod.ts`)
- Custom logging middleware that tracks request duration and JSON responses
- Raw body capture for request verification when needed

**Data Layer**
- Drizzle ORM for type-safe database operations
- PostgreSQL database (Neon serverless) as the primary data store
- Schema-first approach with Drizzle schema definitions in `shared/schema.ts`
- Storage abstraction layer (`server/storage.ts`) providing a clean interface for all database operations

**Database Schema**
- **users**: User profiles with organization details and contact information
- **monitored_sites**: Website monitoring configurations (URL, frequency, scope, sensitivity)
- **change_logs**: Historical record of detected changes with severity levels
- **page_snapshots**: Per-page content snapshots in Markdown format for change comparison (new, optimized system)
- **site_snapshots**: Legacy content snapshots (kept for backward compatibility, no longer written to)
- **global_recipients**: Default email recipients for all monitoring reports
- **site_recipients**: Site-specific email recipients with language preferences
- **url_mappings**: Multilingual URL equivalents mapping original URLs to English, French, Russian, and Arabic versions

**Change Detection System**
- Custom change detector service (`server/change-detector.ts`) using:
  - Axios for HTTP requests with custom User-Agent
  - Cheerio for HTML parsing and content extraction
  - CryptoJS for content hashing to detect changes
- **Per-page Markdown snapshots**: Each crawled page is stored individually in the `page_snapshots` table. Content is serialized as Markdown via `server/markdown-snapshot.ts`. Only pages with changed content hashes are written (deduplication). Change detection compares the set of existing page snapshots against newly crawled pages.
- **Snapshot compression**: All page snapshot content is gzip-compressed and stored as base64 in the text column (prefixed with `gz:`). Compression/decompression is transparent via `server/compression.ts`. Reads automatically detect and decompress the `gz:` prefix; uncompressed legacy content is returned as-is. Migration script: `npx tsx server/migrate-compress-snapshots.ts`.
- **Automatic snapshot pruning**: After each site check, `prunePageSnapshots()` runs to delete excess rows per (site_id, url) beyond `SNAPSHOT_RETENTION_PER_URL` (default: 10), keeping the most recent by `last_seen`. Uses SQL `ROW_NUMBER()` window function. Pruned count is logged when > 0.
- Content filtering to remove dynamic elements (scripts, ads, timestamps)
- Severity classification (low/medium/high) for detected changes
- **URL normalization**: `normalizeUrl()` forces https protocol and decodes URI components. Used for deduplication during crawling.
- **Title cleaning**: `cleanPageTitle()` strips trailing site-branding suffixes (e.g., "| ביטוח לאומי") from `<title>` tag content. Uses regex `\s*\|[^|]{1,30}$` to remove the last pipe-delimited segment if it's ≤30 chars.
- Archive URLs are filtered during crawling (in `extractAllInternalLinks`) so they are never fetched or stored
- 419 errors (relay URLs) are silently skipped — not retried, not reported
- 3 retries with progressive delays (3s, 6s, 10s) for 404/500 errors
- **Headless-browser fallback** (`server/headless-fetcher.ts`, Playwright/Chromium): used only when a plain HTTP fetch fails after retries, returns an error page, or yields almost no text (client-rendered page). Chromium is launched lazily, limited to 2 pages at a time, blocks images/fonts/media, only opens http(s) URLs, and closes after 60s idle. If Chromium can't start (e.g. not installed), the fallback disables itself and plain fetching continues. `HEADLESS_FALLBACK=false` turns it off; `CHROMIUM_PATH` points it at a system Chromium.
- Recursive crawls use a worker pool of 10 concurrent fetches; each page's HTML is parsed once
- Pages that previously had content but now fail after all retries are reported as "page_unavailable" (medium severity) with email notification
- **Error page detection**: Pages that return HTTP 200 but contain error content (e.g., Hebrew "אירעה שגיאה" / English "error occurred", "try again later") are detected and treated as temporary failures. Their content is NOT saved as a snapshot — the previous good snapshot is preserved instead. This prevents false "page modified" alerts caused by transient server errors. Detection applies to both the main page and recursive sub-pages. Error pages are identified by matching common error patterns in Hebrew, English, and ASP.NET error messages against the page title and visible text (not inline scripts, which caused false positives), but only for pages with less than 2000 chars of extracted text (to avoid false positives on legitimate content-rich pages). Logged as `error_page_detected` type in the error log.
- Integrated with notification service to automatically send emails when changes are detected

**Email & Notification System**
- Email service (`server/email-service.ts`) using Resend API for email delivery
- Multilingual notification support (Hebrew, Arabic, Russian, English, French, Spanish)
- Translation service (`server/translation-service.ts`) using Google Translate API for content translation
- Email templates (`server/email-templates.ts`) with HTML formatting:
  - New page detection with full translated content preview
  - Content changes with highlighted diffs (added/removed words)
  - Page deletions with strikethrough formatting
- Notification orchestrator (`server/notification-service.ts`) that:
  - Fetches global and site-specific recipients
  - Groups recipients by language preference
  - Translates content for each language
  - Sends personalized emails in bulk
- Email delivery uses the Gmail API. Off Replit it authenticates with an OAuth refresh token (`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`); the Replit Gmail connector is only used when those are not set. Each recipient gets their own message, so recipients never see each other's addresses. Recipients listed both globally and per site are emailed once.
- Translations are cached per full text (bounded at 5000 entries) and an email's changes are translated at most 4 at a time to avoid rate limiting.

**Automated Monitoring**
- Background scheduler (`server/scheduler.ts`) using node-cron for automatic site checks
- Schedule frequencies (server local time; set `TZ`, e.g. `Asia/Jerusalem`):
  - Daily: Every day at 9:00 AM
  - Weekly: Every Monday at 9:00 AM
  - Monthly: 1st of every month at 9:00 AM
- Respects site status (only checks 'active' sites, skips 'paused')
- Sites are checked one at a time (they usually share a host; parallel crawls trigger rate limiting). A site already being checked rejects a second check with HTTP 409, and a frequency run already in progress is skipped.
- External trigger: `POST /api/cron/run?frequency=Daily|Weekly|Monthly` with `Authorization: Bearer $CRON_SECRET` starts a run in the background (202). Disabled unless `CRON_SECRET` is set. Set `DISABLE_INTERNAL_SCHEDULER=true` when an external scheduler is used instead of the in-process one.
- Scheduler starts automatically when server launches
- **Notification suppression**: No emails sent during first crawl (baseline creation) or second crawl (establishing comparison pair). Only the 3rd+ crawl with detected changes triggers notifications.

### API Design

**RESTful Endpoints**
- `/api/profile` - User profile management (GET, PATCH)
- `/api/sites` - Monitored sites CRUD operations
- `/api/sites/:id/settings` - Individual site configuration
- `/api/sites/:id/check` - Manual change detection trigger
- `/api/sites/:id/snapshot-info` - Get latest snapshot date and count (GET)
- `/api/changes` - Change log retrieval with optional site filtering
- `/api/global-recipients` - Global email recipient management (GET, POST, PATCH, DELETE)
- `/api/recipients/:siteId` - Site-specific recipient management (GET, POST, PATCH, DELETE)
- `/api/test-email` - Test email configuration and send test email (POST)
- `/api/url-mappings` - Multilingual URL mappings CRUD (GET, POST, PATCH, DELETE)
- `/api/url-mappings/export/excel` - Export all URLs to Excel file (GET)
- `/api/url-mappings/import/excel` - Import Excel file with URL mappings (POST, max 5 MB)
- `/api/cron/run?frequency=Daily|Weekly|Monthly` - Start a scheduled run (GET/POST, `Authorization: Bearer $CRON_SECRET`, outside Basic auth)
- `/healthz` - Health check for the host (outside Basic auth)

**Error Handling**
- Zod schema validation for request payloads, including PATCH bodies (unknown fields are dropped; an update with no editable fields is a 400). Site and URL-mapping URLs must be http(s); recipient emails and language codes are validated.
- Custom error formatting using zod-validation-error
- Consistent JSON error responses with appropriate HTTP status codes

### Development vs Production

**Development Mode**
- Vite dev server with HMR for instant frontend updates
- Source maps enabled via `@jridgewell/trace-mapping`
- Custom meta images plugin for OpenGraph tag management (uses `PUBLIC_APP_URL`, or Replit's domain on Replit)

**Production Mode**
- Client assets built to `dist/public` via Vite
- Server bundled to `dist/index.js` via esbuild as ESM module
- Static file serving from the build directory
- Environment-based configuration via NODE_ENV

## Deployment

**Recommended:** a persistent Node host (Render or Railway web service, built from the `Dockerfile`) with Supabase Postgres. A serverless host such as Vercel is not a good fit: recursive crawls run longer than serverless time limits, and the headless-browser fallback needs Chromium. All configuration is via environment variables; see `.env.example`.

**Migrating from Replit**
1. Create a Supabase project. Copy the data: `pg_dump --no-owner --no-acl "$REPLIT_DATABASE_URL" | psql "$SUPABASE_DATABASE_URL"` (schema and data together; psql/libpq handles `sslmode=require`).
2. For the app, set `DATABASE_URL` (without `sslmode`) and `DATABASE_CA_CERT` to Supabase's CA certificate (Database settings > SSL Configuration). The `pg` driver treats `sslmode=require` as full verification against public CAs, which Supabase's certificates fail.
3. Gmail: in Google Cloud, enable the Gmail API, create an OAuth client, and set the OAuth consent screen's publishing status to "In production" (in "Testing", refresh tokens expire after 7 days). Get a refresh token for the sending account with the `https://www.googleapis.com/auth/gmail.send` scope (e.g. with the OAuth 2.0 Playground using your own client), then set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`.
4. Set `APP_PASSWORD` (and optionally `APP_USERNAME`, default `admin`), `TZ`, and `CRON_SECRET` if an external scheduler will be used.
5. Deploy, use "Send test email" in Settings, run "Check Now" on one site, then point DNS at the new host. Keep the Replit deployment idle for a billing cycle before cancelling.

**While still deployed on Replit**
- Production refuses to start without `APP_PASSWORD` unless `AUTH_DISABLED=true`. `.replit` sets `AUTH_DISABLED=true` so the private Replit deployment keeps working without a password; it only applies on Replit. Remove it (or set `APP_PASSWORD`) if the Replit deployment becomes public.
- Replit "autoscale" deployments can scale to zero (the 9:00 run never fires) or run several instances (duplicate runs and emails). Use a Reserved VM deployment, or set `DISABLE_INTERNAL_SCHEDULER=true` and call `/api/cron/run` from an external scheduler.

### Shared Code

**TypeScript Configuration**
- Shared types and schemas in `shared/` directory accessible to both client and server
- Path aliases configured for clean imports: `@shared/*` for shared code
- Drizzle schemas export both TypeScript types and Zod validation schemas
- Consistent type safety across the full stack

## External Dependencies

### Database & ORM
- **pg** - Standard PostgreSQL client with connection pooling (replaced @neondatabase/serverless HTTP driver due to persistent null response issues)
- **drizzle-orm** - TypeScript ORM with type-safe query builder
- **drizzle-kit** - Migration and schema management tools

### UI Framework
- **@radix-ui/** packages (20+ primitives) - Accessible, unstyled component primitives
- **tailwindcss** - Utility-first CSS framework
- **@tailwindcss/vite** - Tailwind v4 Vite plugin
- **lucide-react** - Icon library
- **class-variance-authority** - Component variant management
- **tailwind-merge** & **clsx** - Conditional class name utilities

### Data Fetching & Forms
- **@tanstack/react-query** - Async state management and data fetching
- **axios** - HTTP client for web scraping
- **react-hook-form** - Form state management
- **@hookform/resolvers** - Form validation resolver
- **zod** - Schema validation
- **zod-validation-error** - Human-readable validation errors

### Web Scraping & Content Processing
- **cheerio** - Server-side HTML parsing and manipulation
- **crypto-js** - Content hashing for change detection
- **@types/crypto-js** - TypeScript definitions

### Routing & Navigation
- **wouter** - Lightweight client-side router (React Router alternative)

### Development Tools
- **vite** - Build tool and dev server
- **@vitejs/plugin-react** - React plugin for Vite
- **esbuild** - JavaScript bundler for production server build
- **tsx** - TypeScript execution for development server
- **typescript** - TypeScript compiler

### Web Scraping Fallback
- **playwright** - Headless Chromium for the crawler's fallback fetches

### Additional Libraries
- **date-fns** - Date formatting and manipulation
- **nanoid** - Unique ID generation
- **recharts** - Charting library
- **exceljs** - Excel file generation and parsing for URL mapping import/export