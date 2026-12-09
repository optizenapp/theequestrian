/**
 * Category PLP cursor pagination.
 *
 * The cursor is our own: the product GID of the last product on the previous
 * page, looked up in the full filtered + sorted sequence. It is not a Shopify
 * Storefront cursor.
 */

export const CATEGORY_PAGE_SIZE = 36;

export type CategoryCursorStatus = 'none' | 'valid' | 'invalid';

export interface CategoryPagination {
  cursorStatus: CategoryCursorStatus;
  isFirstPage: boolean;
  startIndex: number;
  currentPage: number;
  totalPages: number;
  hasPreviousPage: boolean;
  /** Cursor for the preceding slice; null when the previous page is the clean URL. */
  previousCursor: string | null;
}

export interface CategoryPageSlice<T> {
  products: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  pagination: CategoryPagination;
}

export const FIRST_PAGE_PAGINATION: CategoryPagination = {
  cursorStatus: 'none',
  isFirstPage: true,
  startIndex: 0,
  currentPage: 1,
  totalPages: 1,
  hasPreviousPage: false,
  previousCursor: null,
};

export const INVALID_PAGE_PAGINATION: CategoryPagination = {
  cursorStatus: 'invalid',
  isFirstPage: false,
  startIndex: 0,
  currentPage: 1,
  totalPages: 0,
  hasPreviousPage: false,
  previousCursor: null,
};

/**
 * Slice `items` by 1-based page (`p:N`) or after a legacy product GID cursor.
 * A page/cursor is valid only if it yields a non-empty slice.
 */
export function paginateById<T extends { id: string }>(
  items: T[],
  after: string | null,
  limit: number
): CategoryPageSlice<T> {
  const totalPages = Math.max(1, Math.ceil(items.length / limit));
  let startIndex = 0;
  let pagination: CategoryPagination = {
    ...FIRST_PAGE_PAGINATION,
    totalPages,
  };

  if (after && after.startsWith('p:')) {
    const pageNum = parseInt(after.slice(2), 10);
    if (!Number.isInteger(pageNum) || pageNum < 1) {
      return {
        products: [],
        pageInfo: { hasNextPage: false, endCursor: null },
        pagination: INVALID_PAGE_PAGINATION,
      };
    }
    startIndex = (pageNum - 1) * limit;
    if (pageNum > 1 && startIndex >= items.length) {
      return {
        products: [],
        pageInfo: { hasNextPage: false, endCursor: null },
        pagination: INVALID_PAGE_PAGINATION,
      };
    }
    pagination = {
      cursorStatus: pageNum > 1 ? 'valid' : 'none',
      isFirstPage: pageNum === 1,
      startIndex,
      currentPage: pageNum,
      totalPages,
      hasPreviousPage: pageNum > 1,
      previousCursor: null,
    };
  } else if (after) {
    const cursorIndex = items.findIndex((item) => item.id === after);
    if (cursorIndex === -1 || cursorIndex + 1 >= items.length) {
      return {
        products: [],
        pageInfo: { hasNextPage: false, endCursor: null },
        pagination: INVALID_PAGE_PAGINATION,
      };
    }
    startIndex = cursorIndex + 1;
    const previousStart = Math.max(0, startIndex - limit);
    pagination = {
      cursorStatus: 'valid',
      isFirstPage: false,
      startIndex,
      currentPage: Math.floor(startIndex / limit) + 1,
      totalPages,
      hasPreviousPage: true,
      previousCursor: previousStart === 0 ? null : items[previousStart - 1].id,
    };
  }

  const products = items.slice(startIndex, startIndex + limit);
  const hasNextPage = startIndex + limit < items.length;
  return {
    products,
    pageInfo: {
      hasNextPage,
      endCursor: hasNextPage ? products[products.length - 1].id : null,
    },
    pagination,
  };
}

/** Opt-in DB-first path (`db:N` offsets): validity is "the page has products". */
export function offsetPathPagination(after: string | null, hasProducts: boolean): CategoryPagination {
  if (!after) return FIRST_PAGE_PAGINATION;
  if (!hasProducts) return INVALID_PAGE_PAGINATION;
  return { ...FIRST_PAGE_PAGINATION, cursorStatus: 'valid', isFirstPage: false, hasPreviousPage: true };
}
