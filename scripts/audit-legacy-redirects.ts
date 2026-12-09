/**
 * Audit legacy /products/{handle} redirects against the live or preview site.
 *
 * Usage:
 *   BASE_URL=https://www.theequestrian.com.au npx tsx scripts/audit-legacy-redirects.ts
 *   BASE_URL=https://www.theequestrian.com.au INPUT_CSV=not-indexed-urls-classified.csv npx tsx scripts/audit-legacy-redirects.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import { shopifyAdminFetch } from '@/lib/shopify/admin-client';

const BASE_URL = (process.env.BASE_URL || 'https://www.theequestrian.com.au').replace(/\/+$/, '');
const INPUT_CSV = process.env.INPUT_CSV || '';
const LIMIT = Number(process.env.LIMIT || '200');
const MAX_HOPS = 5;

interface AuditRow {
  legacyUrl: string;
  statusChain: string;
  finalUrl: string;
  hops: number;
  productStatus: string;
  mismatch: 'Y' | 'N';
}

async function fetchShopifyHandles(limit: number): Promise<Map<string, string>> {
  const handles = new Map<string, string>();
  let cursor: string | null = null;
  let hasNextPage = true;

  while (hasNextPage && handles.size < limit) {
    const data = await shopifyAdminFetch<{
      products: {
        edges: Array<{ node: { handle: string; status: string } }>;
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
      };
    }>({
      query: `
        query AuditProductHandles($first: Int!, $after: String) {
          products(first: $first, after: $after) {
            edges { node { handle status } }
            pageInfo { hasNextPage endCursor }
          }
        }
      `,
      variables: { first: Math.min(100, limit - handles.size), after: cursor },
    });

    for (const edge of data.products.edges) {
      handles.set(edge.node.handle, edge.node.status);
    }
    hasNextPage = data.products.pageInfo.hasNextPage;
    cursor = data.products.pageInfo.endCursor;
  }

  return handles;
}

function readHandlesFromCsv(csvPath: string): string[] {
  if (!csvPath || !fs.existsSync(csvPath)) return [];
  const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/);
  const handles: string[] = [];
  for (const line of lines.slice(1)) {
    const match = line.match(/\/products\/([a-zA-Z0-9_-]+)/);
    if (match) handles.push(match[1]);
  }
  return Array.from(new Set(handles));
}

async function traceUrl(startPath: string): Promise<{ statusChain: string; finalUrl: string; hops: number }> {
  const statuses: number[] = [];
  let currentUrl = `${BASE_URL}${startPath}`;

  for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
    const res = await fetch(currentUrl, {
      redirect: 'manual',
      headers: { 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' },
    });
    statuses.push(res.status);
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    return { statusChain: statuses.join(' -> '), finalUrl: currentUrl, hops: hop };
  }

  return { statusChain: `${statuses.join(' -> ')} -> LOOP`, finalUrl: currentUrl, hops: MAX_HOPS };
}

function csvEscape(value: string | number): string {
  const str = String(value);
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

async function main() {
  const shopifyHandles = await fetchShopifyHandles(LIMIT);
  const csvHandles = readHandlesFromCsv(INPUT_CSV);
  const allHandles = Array.from(new Set([...csvHandles, ...shopifyHandles.keys()])).slice(0, LIMIT);

  const rows: AuditRow[] = [];
  for (const handle of allHandles) {
    const productStatus = shopifyHandles.get(handle) || 'DELETED_OR_UNKNOWN';
    const legacyPath = `/products/${handle}`;
    const trace = await traceUrl(legacyPath);
    const finalPath = new URL(trace.finalUrl).pathname;
    const isActive = productStatus === 'ACTIVE';
    const redirectedToCategory = trace.hops > 0 && !finalPath.endsWith(`/${handle}`);
    const mismatch: 'Y' | 'N' =
      trace.hops > 1 ||
      (isActive && redirectedToCategory) ||
      (!isActive && trace.hops > 0 && !trace.statusChain.endsWith('404') && !trace.statusChain.endsWith('410'))
        ? 'Y'
        : 'N';

    rows.push({
      legacyUrl: `${BASE_URL}${legacyPath}`,
      statusChain: trace.statusChain,
      finalUrl: trace.finalUrl,
      hops: trace.hops,
      productStatus,
      mismatch,
    });
  }

  const outPath = path.resolve(process.cwd(), 'redirect-audit.csv');
  const header = 'legacy_url,status_chain,final_url,hops,product_status,mismatch\n';
  const body = rows
    .map((r) =>
      [r.legacyUrl, r.statusChain, r.finalUrl, r.hops, r.productStatus, r.mismatch]
        .map(csvEscape)
        .join(',')
    )
    .join('\n');
  fs.writeFileSync(outPath, `${header}${body}\n`, 'utf8');
  const mismatches = rows.filter((r) => r.mismatch === 'Y').length;
  console.log(`Audited ${rows.length} URLs (${mismatches} mismatches) -> ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
