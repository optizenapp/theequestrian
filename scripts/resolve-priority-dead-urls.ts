/**
 * Resolve DEAD URLs from priority-url-check.csv using:
 * 1. Exact/legacy /pages/{brand}-size-chart -> /sizing/{brand} or /sizing
 * 2. Legacy /collections/{type}/{brand} -> /brands/{brand} (if 200)
 * 3. Legacy /blogs/news/{slug} -> /news/{slug} (if 200)
 * 4. Discontinued products with no live equivalent -> keep 404 (documented)
 *
 * Inserts verified 200-returning targets into Neon `manual_redirects` with `source = 'manual'`
 * and writes `priority-url-decisions.csv`.
 */

import { config } from 'dotenv';
config({ path: '.env.local' });

import fs from 'node:fs';
import path from 'node:path';
import { createManualRedirect } from '@/lib/redirects/manual';

const BASE = 'https://www.theequestrian.com.au';
const UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

const statusCache = new Map<string, number>();

async function checkStatus(pathname: string): Promise<number> {
  if (statusCache.has(pathname)) return statusCache.get(pathname)!;
  try {
    const res = await fetch(`${BASE}${pathname}`, {
      redirect: 'manual',
      headers: { 'User-Agent': UA },
    });
    statusCache.set(pathname, res.status);
    return res.status;
  } catch {
    statusCache.set(pathname, 0);
    return 0;
  }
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

function csvEsc(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function resolveDeadPath(pathname: string): Promise<{ target: string; reason: string } | null> {
  const segs = pathname.split('/').filter(Boolean);

  // 1. /pages/{brand}-size-chart or sizing-chart -> /sizing/{brand} or /sizing
  if (segs[0] === 'pages' && segs[1]) {
    const slug = segs[1].toLowerCase();
    if (/siz(e|ing)-(chart|guide)s?/.test(slug)) {
      const brand = slug.replace(/-?siz(e|ing)-(chart|guide)s?.*$/, '');
      if (brand && (await checkStatus(`/sizing/${brand}`)) === 200) {
        return { target: `/sizing/${brand}`, reason: 'Legacy brand sizing page -> /sizing/{brand}' };
      }
      if ((await checkStatus('/sizing')) === 200) {
        return { target: '/sizing', reason: 'Legacy sizing page -> /sizing' };
      }
    }
  }

  // 2. /collections/{type}/{brand} -> /brands/{brand} if 200
  if (segs[0] === 'collections' && segs.length >= 2) {
    const last = segs[segs.length - 1].toLowerCase();
    const candidates = [
      `/brands/${last}`,
      `/brands/${last.replace(/-/g, '')}`,
    ];
    for (const c of candidates) {
      if ((await checkStatus(c)) === 200) {
        return { target: c, reason: `Legacy collection brand filter -> ${c}` };
      }
    }
  }

  // 3. /blogs/news/{slug} -> /news/{slug} if 200
  if (segs[0] === 'blogs' && segs.length >= 3) {
    const slug = segs[segs.length - 1];
    if ((await checkStatus(`/news/${slug}`)) === 200) {
      return { target: `/news/${slug}`, reason: 'Legacy blog URL -> /news/{slug}' };
    }
  }

  return null;
}

async function main() {
  const lines = fs
    .readFileSync(path.resolve(process.cwd(), 'priority-url-check.csv'), 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .slice(1);

  const deadRows = lines
    .map(parseCsvLine)
    .filter((cols) => cols[8] === 'DEAD');

  const decisions: Array<{
    url: string;
    clicks: string;
    linkingSites: string;
    decision: 'REDIRECT_MANUAL' | 'KEEP_404';
    target: string;
    reason: string;
  }> = [];

  let created = 0;

  for (const cols of deadRows) {
    const [originalUrl, , clicks, linkingSites] = cols;
    const pathname = new URL(originalUrl).pathname;
    const resolved = await resolveDeadPath(pathname);

    if (resolved) {
      await createManualRedirect(pathname, resolved.target, '301', 'manual');
      created += 1;
      decisions.push({
        url: originalUrl,
        clicks,
        linkingSites,
        decision: 'REDIRECT_MANUAL',
        target: `${BASE}${resolved.target}`,
        reason: resolved.reason,
      });
    } else {
      decisions.push({
        url: originalUrl,
        clicks,
        linkingSites,
        decision: 'KEEP_404',
        target: '',
        reason: 'Discontinued product or retired path with no live 1:1 equivalent',
      });
    }
  }

  const outPath = path.resolve(process.cwd(), 'priority-url-decisions.csv');
  const header = 'url,clicks,linking_sites,decision,target,reason\n';
  const body = decisions
    .map((d) => [d.url, d.clicks, d.linkingSites, d.decision, d.target, d.reason].map(csvEsc).join(','))
    .join('\n');
  fs.writeFileSync(outPath, `${header}${body}\n`, 'utf8');
  console.log(`Processed ${deadRows.length} DEAD URLs: ${created} promoted to manual 301, ${deadRows.length - created} kept as 404 -> ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
