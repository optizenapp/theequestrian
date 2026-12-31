import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PROMO_BANNER,
  getActiveHeaderPromo,
  getActivePromoBanner,
  getPromoNowMs,
} from '../lib/content/promo-banner';

const DURING_SALE_MS = Date.parse('2026-12-31T13:29:59.000Z'); // 23:59:59 ACDT
const AT_END_MS = Date.parse('2026-12-31T13:30:00.000Z'); // 00:00:00 ACDT 1 Jan 2027
const BEFORE_SALE_MS = Date.parse('2026-12-25T13:29:59.000Z'); // 23:59:59 ACDT 25 Dec

test('Boxing Day promo ends at 00:00 ACDT on 1 Jan 2027', () => {
  assert.equal(PROMO_BANNER.endsAt, '2027-01-01T00:00:00+10:30');
  assert.equal(Date.parse(PROMO_BANNER.endsAt), AT_END_MS);
});

test('sale surfaces stay active one second before midnight Adelaide', () => {
  const banner = getActivePromoBanner(DURING_SALE_MS);
  const header = getActiveHeaderPromo(DURING_SALE_MS);
  assert.ok(banner);
  assert.equal(banner.key, 'boxing-day-2026');
  assert.equal(banner.desktop?.src, '/hero-boxing-day-desktop.jpg');
  assert.equal(banner.mobile?.src, '/hero-boxing-day-mobile.jpg');
  assert.deepEqual(banner.announcements, [
    'Boxing Day Sale',
    'Saturday 26 December to Thursday 31 December',
    'Shop Boxing Day deals',
  ]);
  assert.equal(header?.navLabel, 'Boxing Day Sale');
});

test('sale surfaces revert at midnight Adelaide', () => {
  assert.equal(getActivePromoBanner(AT_END_MS), null);
  assert.equal(getActiveHeaderPromo(AT_END_MS), null);
});

test('promo stays off before the Boxing Day window', () => {
  assert.equal(getActivePromoBanner(BEFORE_SALE_MS), null);
  assert.equal(getActiveHeaderPromo(BEFORE_SALE_MS), null);
});

test('explicit nowMs wins over PROMO_BANNER_NOW', () => {
  const previous = process.env.PROMO_BANNER_NOW;
  process.env.PROMO_BANNER_NOW = '2026-12-31T12:00:00.000Z';
  try {
    assert.equal(getPromoNowMs(AT_END_MS), AT_END_MS);
    assert.equal(getActivePromoBanner(AT_END_MS), null);
  } finally {
    if (previous === undefined) delete process.env.PROMO_BANNER_NOW;
    else process.env.PROMO_BANNER_NOW = previous;
  }
});
