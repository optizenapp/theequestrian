# Redirect & Cursor Pagination Audit

## How Redirects Worked Before

Legacy Shopify URLs were handled across four layers:

1. **`middleware.ts` + `lib/redirects/maps.ts`** (generated at build time by `scripts/generate-redirects.ts`):
   - Apex → `www` (301), brand hub consolidations (301), blocked brand hubs (410), `/cart/c/*` → `/cart` (301), `/collections/*` → mapped category (301) or catch-all 410, `/blogs/*` and `/pages/*` → mapped target (301).
   - **Bug:** Redirects cloned `request.nextUrl` directly, preserving legacy query params (`_bt`, `variant`, `currency`, `pr_*`, `utm_*`) on the redirect target.
   - **Bug:** `noindexParamKeys` included `'page'`, sending `X-Robots-Tag: noindex, follow` on `?page=N` URLs.

2. **`app/products/[handle]/page.tsx`**:
   - Resolved the handle via `resolveProductHandleFromSlug` and fetched from Shopify Storefront API.
   - If the product existed and had a canonical category URL, it wrote an auto row to `manual_redirects` and issued a `permanentRedirect()` (308) to the canonical URL.
   - **Bug:** If the product was missing, deleted, or unpublished, it called `permanentRedirectMissingProduct()` / `redirectMissingProduct()` (`lib/redirects/missing-product-redirect.ts`), which looked up stale `product_category_assignments` and **301/302 redirected discontinued products to a category or `/`**. That caused soft-404s and nonsensical category redirects (e.g. `/products/collector-clasp` → `/pet/dog`, `/products/wintec-pony-pad-saddle-black` → `/horse/saddles`).

3. **`lib/redirects/manual.ts` (`manual_redirects` Neon table)**:
   - Stores manual overrides and `source = 'product-delete'` auto redirects created when products are deleted.
   - `followManualRedirectUnlessProductRestored` followed `product-delete` category redirects even for discontinued `/products/{handle}` URLs.

4. **Pagination (`lib/pagination/*`, `app/robots.ts`)**:
   - Category PLPs used `?cursor=gid://shopify/Product/{id}`, which shifted whenever products were added/removed and self-canonicalised on unstable cursor URLs.
   - `app/robots.ts` disallowed `/*?*page=*` for Googlebot, Bingbot, and `*`.

## What Changed

### Part B — Stable `?page=N` Pagination
- Replaced `?cursor=` pagination on category, subcategory, and sub-subcategory PLPs with 1-based `?page=N` (page 1 = clean URL; `?page=1` and invalid `?page=` → permanent redirect to page 1; out-of-range → 404).
- All `?cursor=` requests permanently redirect to the equivalent `?page=N` (if mapped) or page 1 — no `?cursor=` URL returns 200.
- `ProductGridWithFilters` renders server-side numbered `<Link>` pagination (`1, 2, 3 … last` + Previous/Next) in raw HTML.
- Page 2+ (unfiltered, default sort) self-canonicalises to `?page=N` with `" – Page N"` titles and `index, follow`. Filtered/sorted views still canonicalise to the clean URL and send `X-Robots-Tag: noindex, follow`.
- Removed `/*?*page=*` from `app/robots.ts` and removed `'page'` from `noindexParamKeys` in `middleware.ts`.

### Part A — Legacy URL Redirects
- `app/products/[handle]/page.tsx`: Discontinued, missing, or unpublished products now return a real **404** (`notFound()`) with a dedicated `app/products/[handle]/not-found.tsx` page linking to Search, top categories, and Home — instead of redirecting to a category or `/`.
- `followManualRedirectUnlessProductRestored`: Ignores `source = 'product-delete'` category redirects on `/products/[handle]` when `ignoreProductDeleteRedirect: true` is passed, while still honoring genuine manual/replacement redirects.
- `middleware.ts`: Added `cleanRedirectUrl()` to strip legacy/tracking params (`variant`, `currency`, `_bt`, `key`, `pr_*`, `utm_*`) from redirect targets.
- `next.config.ts`: Added `X-Robots-Tag: noindex` response header for `/_next/image` (without blocking `/_next/` in `robots.txt`).
- Added `scripts/audit-legacy-redirects.ts` to audit `/products/{handle}` URLs against live responses and output `redirect-audit.csv`.
