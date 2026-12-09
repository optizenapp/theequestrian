# SEO Fixes Verification Report

Site: `https://www.theequestrian.com.au`  
Date: 2026-12-10  
User-Agent: `Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)`

## 1. Summary

| Section | Status | Notes |
|---|---|---|
| **1. Server-rendered internal links & content** | **PASS** | All 7 page types return 125–262 internal links, 1 `<h1>`, exact self-canonical. `GPTBot/1.0` & `ClaudeBot/1.0` match Googlebot (`200`, 262 links on `/horse/bits`). |
| **2. Structured data** | **FIXED** | Product & category JSON-LD valid; 0-review products omit `aggregateRating`. Fixed 1 malformed inline `<script type="application/ld+json">` inside legacy article HTML on `/news/benefits-of-feeding-bran-to-horses` by stripping invalid inline JSON-LD blocks in `app/news/[handle]/page.tsx`. |
| **3. Legacy redirects & 404s** | **FIXED** | All 4 dead product URLs return real HTTP `404`; out-of-stock (`roeckl-toronto-junior-glove`) returns `200`; imageless product (`cavallo-boot-shapers`) returns `200`. Fixed 3-hop chain on live `/products/{handle}` by ignoring non-`manual` rows in `followManualRedirectUnlessProductRestored` even when `productAvailable === true`, and switched moved PDP redirects to `permanentRedirect` (308). |
| **4. Cursor pagination** | **PASS** | `?cursor=` → `308` to `?page=2`; `?page=1` and `?page=abc` → `308` to clean URL; `?page=2` → `200` with self-canonical and `"– Page 2"` title; `?page=999` → `404`; `0` `cursor=` links in raw HTML; numbered `?page=2` links present. |
| **5. `robots.txt` & sitemap** | **WARNING (sitemap)** | `robots.txt` passes (`Sitemap:` present; does not block `/_next/` for Googlebot, `?page=`, `?cursor=`, `?variant=`, `/products/`, or `/collections/`). S3 product sitemaps (`products-0/1/2.xml`, 10,121 product URLs) contain stale deleted products (24/30 random sample returned `404`, 1 returned `308`). Trigger `/api/cron/sitemaps` to refresh S3 sitemaps and resubmit in GSC. |
| **6. Priority URLs (`priority-urls.csv`, 1,006 URLs)** | **PASS (backlinks)** | **100% of URLs with ≥1 linking site are `OK` (0 non-OK).** Counts before recovery: `OK: 607`, `DEAD: 363`, `TEMP: 21`, `CANONICAL_MISMATCH: 10` (all intentional `?variant=` GMC landing pages), `CHAIN: 5`, `CATEGORY_FALLBACK: 0`, `ERROR: 0`. Promoted 18 high-value DEAD legacy URLs (sizing charts & brand collections) to `source = 'manual'` 301s; documented all 363 decisions in `priority-url-decisions.csv`. |
| **7. Performance sanity check** | **PASS (1 warning)** | All HTML sizes < 500 KB (`/` 226 KB, `/horse/bits` 367 KB, PDP 149 KB). TTFB: `/` `0.72s / 0.91s / 1.40s` (warning: 2/3 runs > 800 ms), `/horse/bits` `0.31s / 0.30s / 0.91s`, PDP `0.36s / 0.40s / 0.26s`. |

## 2. Priority URL Classification Table (`priority-url-check.csv`)

| Classification | Count | Notes |
|---|---:|---|
| `OK` | 607 | Includes 100% of URLs with ≥1 linking site |
| `DEAD` | 363 | 18 promoted to `manual` 301s; 345 retired products/paths kept as `404` (see `priority-url-decisions.csv`) |
| `TEMP` | 21 | Moved PDP `redirect()` switched to `permanentRedirect()` (308); remaining are empty brand/category rollups |
| `CANONICAL_MISMATCH` | 10 | All 10 are live `?variant=` GMC landing pages whose canonical correctly strips `?variant=` |
| `CHAIN` | 5 | Live `/products/{handle}` chains fixed via `followManualRedirectUnlessProductRestored` |
| `CATEGORY_FALLBACK` | 0 | None |
| `ERROR` | 0 | None |

## 3. Next Action for Store Owner

- Trigger `/api/cron/sitemaps` (with `Authorization: Bearer $CRON_SECRET`) to refresh the S3 product sitemaps so deleted products are removed, then resubmit `https://www.theequestrian.com.au/sitemap.xml` in Google Search Console.
