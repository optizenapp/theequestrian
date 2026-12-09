import { notFound, permanentRedirect } from 'next/navigation';
import {
  buildCategoryPagePath,
  parseCursorParam,
  parsePageParam,
  type CategorySearchParams,
} from '@/lib/pagination/category-query';
import { CATEGORY_PAGE_SIZE, type CategoryPagination } from '@/lib/pagination/category-cursor';

/**
 * Validate `?cursor=` and `?page=` before fetching.
 * - Empty or malformed `?cursor=` → permanent redirect to page 1.
 * - Valid `?cursor=` → returns the cursor so the page can resolve its page number and redirect.
 * - `?page=1` or invalid `?page=` (`0`, `abc`, negative, repeated) → permanent redirect to page 1.
 * - Valid `?page=N` (N ≥ 2) → returns `p:N` for `getProductsByCategory`.
 */
export function requireCategoryCursor(pathname: string, sp: CategorySearchParams): string | null {
  if (sp.cursor !== undefined) {
    const parsedCursor = parseCursorParam(sp.cursor);
    if (parsedCursor.kind !== 'value') {
      permanentRedirect(buildCategoryPagePath(pathname, sp, 1));
    }
    return parsedCursor.cursor;
  }

  const parsedPage = parsePageParam(sp.page);
  if (parsedPage.kind === 'first' || parsedPage.kind === 'invalid') {
    permanentRedirect(buildCategoryPagePath(pathname, sp, 1));
  }
  return parsedPage.kind === 'page' ? `p:${parsedPage.page}` : null;
}

/**
 * Retire legacy `?cursor=` URLs: permanently redirect to `?page=N` if the cursor
 * mapped into the current sequence, or to page 1 otherwise. Never serves 200.
 */
export function redirectLegacyCursor(
  pathname: string,
  sp: CategorySearchParams,
  pagination: CategoryPagination
): void {
  if (sp.cursor === undefined) return;
  if (pagination.cursorStatus === 'valid' && pagination.startIndex > 0) {
    const targetPage = Math.floor(pagination.startIndex / CATEGORY_PAGE_SIZE) + 1;
    permanentRedirect(buildCategoryPagePath(pathname, sp, targetPage));
  }
  permanentRedirect(buildCategoryPagePath(pathname, sp, 1));
}

/** Out-of-range page on a real category → 404 (never a silent page 1). */
export function requireValidCategoryPage(pagination: CategoryPagination): void {
  if (pagination.cursorStatus === 'invalid') notFound();
}
