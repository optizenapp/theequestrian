/**
 * Check every URL in priority-urls.csv against production (Googlebot UA).
 *
 * Usage:
 *   INPUT_CSV=/Users/jonosmmachine/Downloads/priority-urls.csv OUTPUT_CSV=priority-url-check.csv npx tsx scripts/check-priority-urls.ts
 */

import fs from 'node:fs';
import path from 'node:path';

const INPUT_CSV = process.env.INPUT_CSV || '/Users/jonosmmachine/Downloads/priority-urls.csv';
const OUTPUT_CSV = process.env.OUTPUT_CSV || path.resolve(process.cwd(), 'priority-url-check.csv');
const UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const CONCURRENCY = Number(process.env.CONCURRENCY || '5');
const DELAY_MS = Number(process.env.DELAY_MS || '100');
const MAX_HOPS = 5;

const STRIP_PREFIXES = ['utm_', 'pr_'];
const STRIP_KEYS = new Set(['country', 'currency', '_bt', 'fbclid', 'gclid']);

interface PriorityInput {
  url: string;
  urlType: string;
  clicks: number;
  impressions: number;
  incomingLinks: number;
  linkingSites: number;
}

interface CheckResult {
  originalUrl: string;
  urlType: string;
  clicks: number;
  linkingSites: number;
  hopChain: string;
  finalUrl: string;
  finalStatus: number;
  canonical: string;
  classification: 'OK' | 'CHAIN' | 'TEMP' | 'CANONICAL_MISMATCH' | 'CATEGORY_FALLBACK' | 'DEAD' | 'ERROR';
}

function parseCsvLine(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cols.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols;
}

function cleanTestUrl(rawUrl: string): string {
  const u = new URL(rawUrl);
  for (const key of Array.from(u.searchParams.keys())) {
    const lower = key.toLowerCase();
    if (STRIP_KEYS.has(lower) || STRIP_PREFIXES.some((p) => lower.startsWith(p))) {
      u.searchParams.delete(key);
    }
  }
  return u.toString();
}

function normalizeUrlForCompare(u: string): string {
  try {
    const parsed = new URL(u);
    const p = parsed.pathname.length > 1 && parsed.pathname.endsWith('/')
      ? parsed.pathname.slice(0, -1)
      : parsed.pathname;
    return `${parsed.origin}${p}${parsed.search}`;
  } catch {
    return u.trim();
  }
}

function isProductLikePath(urlStr: string): boolean {
  try {
    const p = new URL(urlStr).pathname;
    if (p.startsWith('/products/')) return true;
    const segs = p.split('/').filter(Boolean);
    return segs.length >= 3 && !p.startsWith('/news/') && !p.startsWith('/brands/') && !p.startsWith('/collections/') && !p.startsWith('/blogs/') && !p.startsWith('/pages/');
  } catch {
    return false;
  }
}

function isCategoryOrBrandPath(urlStr: string): boolean {
  try {
    const p = new URL(urlStr).pathname;
    if (p.startsWith('/brands/')) return true;
    const segs = p.split('/').filter(Boolean);
    return segs.length <= 2;
  } catch {
    return false;
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function checkOne(item: PriorityInput): Promise<CheckResult> {
  const startUrl = cleanTestUrl(item.url);
  let currentUrl = startUrl;
  const statuses: number[] = [];
  let hasTemp = false;

  try {
    for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(currentUrl, {
        redirect: 'manual',
        headers: { 'User-Agent': UA },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      statuses.push(res.status);
      if (res.status === 302 || res.status === 307) hasTemp = true;
      const loc = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && loc) {
        currentUrl = new URL(loc, currentUrl).toString();
        continue;
      }

      const finalStatus = res.status;
      let canonical = '';
      if (finalStatus === 200) {
        const html = await res.text();
        const m = html.match(/<link[^>]*rel="canonical"[^>]*href="([^"]*)"/i);
        canonical = m ? m[1] : '';
      }

      const hops = statuses.length - 1;
      let classification: CheckResult['classification'] = 'OK';
      if (finalStatus >= 500) {
        classification = 'ERROR';
      } else if (finalStatus === 404 || finalStatus === 410) {
        classification = 'DEAD';
      } else if (hasTemp) {
        classification = 'TEMP';
      } else if (hops >= 2) {
        classification = 'CHAIN';
      } else if (
        hops > 0 &&
        isProductLikePath(startUrl) &&
        isCategoryOrBrandPath(currentUrl)
      ) {
        classification = 'CATEGORY_FALLBACK';
      } else if (
        finalStatus === 200 &&
        canonical &&
        normalizeUrlForCompare(canonical) !== normalizeUrlForCompare(currentUrl)
      ) {
        classification = 'CANONICAL_MISMATCH';
      } else if (finalStatus !== 200) {
        classification = 'ERROR';
      }

      return {
        originalUrl: item.url,
        urlType: item.urlType,
        clicks: item.clicks,
        linkingSites: item.linkingSites,
        hopChain: statuses.join(' -> '),
        finalUrl: currentUrl,
        finalStatus,
        canonical,
        classification,
      };
    }

    return {
      originalUrl: item.url,
      urlType: item.urlType,
      clicks: item.clicks,
      linkingSites: item.linkingSites,
      hopChain: `${statuses.join(' -> ')} -> LOOP`,
      finalUrl: currentUrl,
      finalStatus: 0,
      canonical: '',
      classification: 'ERROR',
    };
  } catch {
    return {
      originalUrl: item.url,
      urlType: item.urlType,
      clicks: item.clicks,
      linkingSites: item.linkingSites,
      hopChain: statuses.length ? `${statuses.join(' -> ')} -> ERR` : 'ERR',
      finalUrl: currentUrl,
      finalStatus: 0,
      canonical: '',
      classification: 'ERROR',
    };
  }
}

function csvEsc(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function main() {
  const raw = fs.readFileSync(INPUT_CSV, 'utf8').split(/\r?\n/).filter(Boolean);
  const items: PriorityInput[] = raw.slice(1).map((line) => {
    const [url, urlType, clicks, impressions, incomingLinks, linkingSites] = parseCsvLine(line);
    return {
      url,
      urlType,
      clicks: Number(clicks) || 0,
      impressions: Number(impressions) || 0,
      incomingLinks: Number(incomingLinks) || 0,
      linkingSites: Number(linkingSites) || 0,
    };
  });

  const results: CheckResult[] = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await checkOne(items[idx]);
      if ((idx + 1) % 100 === 0 || idx + 1 === items.length) {
        console.log(`Checked ${idx + 1}/${items.length}`);
      }
      await sleep(DELAY_MS);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  const header = 'original_url,url_type,clicks,linking_sites,hop_chain,final_url,final_status,canonical,classification\n';
  const body = results
    .map((r) =>
      [r.originalUrl, r.urlType, r.clicks, r.linkingSites, r.hopChain, r.finalUrl, r.finalStatus, r.canonical, r.classification]
        .map(csvEsc)
        .join(',')
    )
    .join('\n');
  fs.writeFileSync(OUTPUT_CSV, `${header}${body}\n`, 'utf8');

  const counts: Record<string, number> = {};
  for (const r of results) counts[r.classification] = (counts[r.classification] || 0) + 1;
  console.log('\nClassification counts:', counts);

  const nonOkBacklinked = results.filter((r) => r.linkingSites >= 1 && r.classification !== 'OK');
  console.log(`\nNon-OK with >=1 linking site (${nonOkBacklinked.length}):`);
  for (const r of nonOkBacklinked) {
    console.log(`  [${r.classification}] sites=${r.linkingSites} clicks=${r.clicks} ${r.originalUrl} (${r.hopChain}) -> ${r.finalUrl}`);
  }

  const deadHighClicks = results.filter((r) => r.classification === 'DEAD' && r.clicks >= 20);
  console.log(`\nDEAD with >=20 clicks (${deadHighClicks.length}):`);
  for (const r of deadHighClicks.slice(0, 30)) {
    console.log(`  clicks=${r.clicks} sites=${r.linkingSites} ${r.originalUrl}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
