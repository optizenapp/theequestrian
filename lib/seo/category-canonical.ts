import { getCanonicalSiteUrl } from '@/lib/seo/site-url';
import { isDefaultCategoryView, type CategorySearchParams } from '@/lib/pagination/category-query';
import type { CategoryPagination } from '@/lib/pagination/category-cursor';

/** Clean category URL, or category URL + `?page=N` for deeper pages (N >= 2). */
export function buildCategoryCanonicalUrl(pathname: string, page: number | null): string {
  const base = `${getCanonicalSiteUrl()}${pathname}`;
  if (!page || page <= 1) return base;
  return `${base}?page=${page}`;
}

/**
 * Page number to include in the canonical: only for a valid page >= 2 on the
 * unfiltered default-sort sequence. Filtered / sorted views keep the clean-path canonical.
 */
export function selfCanonicalPage(
  sp: CategorySearchParams,
  pagination: CategoryPagination
): number | null {
  if (pagination.cursorStatus !== 'valid' || pagination.currentPage <= 1) return null;
  return isDefaultCategoryView(sp) ? pagination.currentPage : null;
}
