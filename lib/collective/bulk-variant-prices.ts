import { shopifyAdminFetch } from '@/lib/shopify/admin-client';
import type { ResyncRow } from '@/lib/collective/price-resync';

const VARIANT_GID = 'gid://shopify/ProductVariant/';
const CHUNK = 50;

type NodeRow = { id: string; product: { id: string } | null } | null;

/** Losses first, then every other correction, stable by variant id. */
export function prioritizedPriceUpdates(rows: ResyncRow[]): ResyncRow[] {
  const updates = rows.filter((r) => r.action === 'update' && r.targetPrice != null);
  const loss = (r: ResyncRow) => (r.currentPrice + 0.009 < r.cost ? 0 : 1);
  return updates.sort((a, b) => loss(a) - loss(b) || a.variantId.localeCompare(b.variantId));
}

async function productIdByVariant(variantIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (let i = 0; i < variantIds.length; i += CHUNK) {
    const ids = variantIds.slice(i, i + CHUNK).map((id) => `${VARIANT_GID}${id}`);
    const data = await shopifyAdminFetch<{ nodes: NodeRow[] }>({
      query: `query($ids: [ID!]!) {
        nodes(ids: $ids) { ... on ProductVariant { id product { id } } }
      }`,
      variables: { ids },
    });
    for (const node of data.nodes) {
      if (!node?.product?.id) continue;
      map.set(node.id.replace(VARIANT_GID, ''), node.product.id);
    }
  }
  return map;
}

async function writeProductPrices(
  productId: string,
  variants: Array<{ id: string; price: string; compareAtPrice: string | null }>
): Promise<void> {
  const data = await shopifyAdminFetch<{
    productVariantsBulkUpdate: { userErrors: Array<{ message: string }> };
  }>({
    query: `mutation($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
      productVariantsBulkUpdate(productId: $productId, variants: $variants) {
        userErrors { message }
      }
    }`,
    variables: { productId, variants },
  });
  const errors = data.productVariantsBulkUpdate.userErrors;
  if (errors.length > 0) {
    throw new Error(errors.map((e) => e.message).join('; '));
  }
}

/**
 * Writes prices in product batches. Stops at `deadline` without a partial product write.
 * Returns the variant id to resume after, when a deadline cut the list short.
 */
export async function applyVariantPriceBatches(
  rows: ResyncRow[],
  options: { deadline?: number } = {}
): Promise<{ applied: number; failed: number; remaining: number; errors: string[]; resumeAfterVariantId: string | null }> {
  const updates = prioritizedPriceUpdates(rows);
  const productOf = await productIdByVariant(updates.map((r) => r.variantId));
  let applied = 0;
  let failed = 0;
  const errors: string[] = [];
  let resumeAfterVariantId: string | null = null;
  const batches: ResyncRow[][] = [];
  const byProduct = new Map<string, ResyncRow[]>();
  for (const row of updates) {
    const productId = productOf.get(row.variantId);
    if (!productId) {
      failed += 1;
      errors.push(`${row.variantId}: product not found`);
      continue;
    }
    const list = byProduct.get(productId) ?? [];
    list.push(row);
    byProduct.set(productId, list);
  }
  const products = [...byProduct.values()].sort((a, b) => {
    const loss = (group: ResyncRow[]) => (group.some((r) => r.currentPrice + 0.009 < r.cost) ? 0 : 1);
    return loss(a) - loss(b);
  });
  for (const group of products) {
    for (let i = 0; i < group.length; i += CHUNK) batches.push(group.slice(i, i + CHUNK));
  }

  for (let b = 0; b < batches.length; b += 1) {
    if (options.deadline && Date.now() > options.deadline) {
      const previous = batches[b - 1];
      resumeAfterVariantId = previous ? previous[previous.length - 1].variantId : null;
      const left = batches.slice(b).reduce((sum, batch) => sum + batch.length, 0);
      return { applied, failed, remaining: left, errors, resumeAfterVariantId };
    }
    const batch = batches[b];
    const productId = productOf.get(batch[0].variantId);
    try {
      await writeProductPrices(
        productId as string,
        batch.map((r) => ({
          id: `${VARIANT_GID}${r.variantId}`,
          price: (r.targetPrice as number).toFixed(2),
          compareAtPrice: r.targetCompareAt == null ? null : r.targetCompareAt.toFixed(2),
        }))
      );
      applied += batch.length;
    } catch (e) {
      failed += batch.length;
      errors.push(`${batch[0].variantId}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return {
    applied,
    failed,
    remaining: updates.length - applied - failed,
    errors,
    resumeAfterVariantId,
  };
}
