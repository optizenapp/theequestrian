/**
 * Time-boxed homepage promo banner. While active it renders in place of the
 * `hero` home section; the slider rows in `home_sections` are untouched and
 * return automatically once `endsAt` passes.
 *
 * Times are ISO strings with an explicit offset (Adelaide, ACDT +10:30).
 * Root layout reads the clock on each request, so the switch happens on the next
 * request after each boundary. Preview/dev can freeze time with PROMO_BANNER_NOW.
 */

export interface PromoBannerImage {
  src: string;
  width: number;
  height: number;
}

export interface PromoBannerConfig {
  key: string;
  startsAt: string;
  endsAt: string;
  /** Visually hidden page H1 (the slider normally supplies it). */
  heading: string;
  alt: string;
  href: string;
  desktop: PromoBannerImage | null;
  mobile: PromoBannerImage | null;
  /** Scrolling header strip messages; each links to `href`. */
  announcements: string[];
  /** Replaces the "Sale" menu pill label while active. */
  navLabel: string;
}

/** Serializable subset passed from the root layout to the client header. */
export type HeaderPromo = {
  endsAt: string;
  href: string;
  navLabel: string;
  announcements: string[];
};

/** Inactive until the next sale: set `desktop` (+ optional `mobile`) and a date window. */
export const PROMO_BANNER: PromoBannerConfig = {
  key: 'boxing-day-2026',
  startsAt: '2026-12-26T00:00:00+10:30',
  endsAt: '2027-01-01T00:00:00+10:30',
  heading: 'Boxing Day Sale | The Equestrian',
  alt: 'Boxing Day Sale at The Equestrian',
  href: '/on-sale',
  desktop: { src: '/hero-boxing-day-desktop.jpg', width: 1024, height: 320 },
  mobile: { src: '/hero-boxing-day-mobile.jpg', width: 853, height: 1024 },
  announcements: [
    'Boxing Day Sale',
    'Saturday 26 December to Thursday 31 December',
    'Shop Boxing Day deals',
  ],
  navLabel: 'Boxing Day Sale',
};

export function getActiveHeaderPromo(nowMs?: number): HeaderPromo | null {
  const banner = getActivePromoBanner(nowMs);
  if (!banner) return null;
  const { endsAt, href, navLabel, announcements } = banner;
  return { endsAt, href, navLabel, announcements };
}

/**
 * Clock used by the promo window. Tests pass `nowMs`. Preview and local runs may
 * set `PROMO_BANNER_NOW` to an ISO timestamp. Production always uses wall clock.
 */
export function getPromoNowMs(nowMs?: number): number {
  if (typeof nowMs === 'number' && Number.isFinite(nowMs)) return nowMs;
  if (process.env.VERCEL_ENV !== 'production') {
    const override = process.env.PROMO_BANNER_NOW?.trim();
    if (override) {
      const parsed = Date.parse(override);
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  return Date.now();
}

/** Set PROMO_BANNER_PREVIEW=1 locally to show the banner outside its window. */
export function getActivePromoBanner(nowMs?: number): PromoBannerConfig | null {
  const banner = PROMO_BANNER;
  if (!banner.desktop) return null;

  if (process.env.PROMO_BANNER_PREVIEW === '1') return banner;

  const start = Date.parse(banner.startsAt);
  const end = Date.parse(banner.endsAt);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  const current = getPromoNowMs(nowMs);
  return current >= start && current < end ? banner : null;
}
