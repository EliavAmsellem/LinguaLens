# LinguaLens - Multilingual Website Monitoring Application

## Overview

LinguaLens is a full-stack web application that monitors websites for content changes and provides automated multilingual reporting capabilities. The system tracks specified URLs for updates, detects new pages, identifies content modifications, and sends multilingual email reports to stakeholders in their preferred language (Hebrew, Arabic, Russian, English, French, Spanish). Built with a modern TypeScript stack, it features a React frontend with shadcn/ui components and an Express backend with PostgreSQL database storage. The app is privately published with no password protection - access is controlled at the deployment level.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

**Framework & Build System**
- React 18 with TypeScript for type-safe component development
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
- Pages that previously had content but now fail after all retries are reported as "page_unavailable" (medium severity) with email notification
- **Error page detection**: Pages that return HTTP 200 but contain error content (e.g., Hebrew "אירעה שגיאה" / English "error occurred", "try again later") are detected and treated as temporary failures. Their content is NOT saved as a snapshot — the previous good snapshot is preserved instead. This prevents false "page modified" alerts caused by transient server errors. Detection applies to both the main page and recursive sub-pages. Error pages are identified by matching common error patterns in Hebrew, English, and ASP.NET error messages, but only for pages with less than 2000 chars of extracted text (to avoid false positives on legitimate content-rich pages). Logged as `error_page_detected` type in the error log.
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
- Email delivery switched from Resend to Gmail API via Replit's Gmail connector (connection:conn_google-mail). The authenticated Gmail account's address is used as the sender, removing the Resend domain verification limitation that blocked sending to non-owner email addresses.

**Automated Monitoring**
- Background scheduler (`server/scheduler.ts`) using node-cron for automatic site checks
- Schedule frequencies:
  - Hourly: Every hour at :00
  - Daily: Every day at 9:00 AM
  - Weekly: Every Monday at 9:00 AM
- Respects site status (only checks 'active' sites, skips 'paused')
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
- `/api/url-mappings/import/excel` - Import Excel file with URL mappings (POST)

**Error Handling**
- Zod schema validation for request payloads
- Custom error formatting using zod-validation-error
- Consistent JSON error responses with appropriate HTTP status codes

### Development vs Production

**Development Mode**
- Vite dev server with HMR for instant frontend updates
- Source maps enabled via `@jridgewell/trace-mapping`
- Replit-specific plugins: cartographer, dev-banner, runtime-error-modal
- Custom meta images plugin for OpenGraph tag management

**Production Mode**
- Client assets built to `dist/public` via Vite
- Server bundled to `dist/index.js` via esbuild as ESM module
- Static file serving from the build directory
- Environment-based configuration via NODE_ENV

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

### Replit Platform Integration
- **@replit/vite-plugin-cartographer** - Code mapping for Replit environment
- **@replit/vite-plugin-dev-banner** - Development mode banner
- **@replit/vite-plugin-runtime-error-modal** - Runtime error overlay

### Additional Libraries
- **date-fns** - Date formatting and manipulation
- **nanoid** - Unique ID generation
- **recharts** - Charting library
- **exceljs** - Excel file generation and parsing for URL mapping import/export