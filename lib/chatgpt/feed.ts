import { buildCatalogFeedItems, type CatalogFeedItem } from '@/lib/feeds/catalog-items';
import { getGmcBaseUrl } from '@/lib/gmc/content';

const FALLBACK_BRAND = 'The Equestrian';
const SELLER_NAME = 'The Equestrian';
const STORE_COUNTRY = 'AU';
const TARGET_COUNTRIES = 'AU';
const TITLE_MAX = 150;
const DESCRIPTION_MAX = 5000;

const CSV_HEADERS = [
  'item_id',
  'title',
  'description',
  'url',
  'brand',
  'seller_name',
  'seller_url',
  'image_url',
  'additional_image_urls',
  'availability',
  'price',
  'sale_price',
  'condition',
  'group_id',
  'listing_has_variations',
  'variant_dict',
  'gtin',
  'mpn',
  'product_category',
  'material',
  'color',
  'size',
  'gender',
  'age_group',
  'shipping_price',
  'target_countries',
  'store_country',
  'is_eligible_search',
] as const;

function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return value.slice(0, max).trimEnd();
}

function chatgptGender(value: string | null): string {
  if (value === 'female' || value === 'male' || value === 'unisex') return value;
  return '';
}

function chatgptAgeGroup(value: string | null): string {
  if (
    value === 'newborn' ||
    value === 'infant' ||
    value === 'toddler' ||
    value === 'kids' ||
    value === 'adult'
  ) {
    return value;
  }
  return '';
}

function buildVariantDict(item: CatalogFeedItem): Record<string, string> {
  const dict: Record<string, string> = {};
  if (item.color) dict.color = item.color;
  if (item.size) dict.size = item.size;
  if (item.material) dict.material = item.material;
  return dict;
}

function formatShippingPrice(item: CatalogFeedItem): string {
  if (item.shipping.rateAud === null) return '';
  return `${item.shipping.rateAud.toFixed(2)} ${item.currency}`;
}

function serializeRow(item: CatalogFeedItem, sellerUrl: string): string {
  const variantDict = buildVariantDict(item);
  const hasVariations = Object.keys(variantDict).length > 0;

  const values: string[] = [
    item.variantId,
    truncate(item.title, TITLE_MAX),
    truncate(item.description, DESCRIPTION_MAX),
    item.link,
    item.brand?.trim() || FALLBACK_BRAND,
    SELLER_NAME,
    sellerUrl,
    item.imageUrl,
    item.additionalImageUrls.join(','),
    item.available ? 'in_stock' : 'out_of_stock',
    item.priceFormatted,
    item.salePriceFormatted ?? '',
    'new',
    item.productId,
    hasVariations ? 'true' : 'false',
    hasVariations ? JSON.stringify(variantDict) : '',
    item.gtin ?? '',
    item.mpn ?? '',
    item.productType ?? '',
    item.material ?? '',
    item.color ?? '',
    item.size ?? '',
    chatgptGender(item.gender),
    chatgptAgeGroup(item.ageGroup),
    formatShippingPrice(item),
    TARGET_COUNTRIES,
    STORE_COUNTRY,
    'true',
  ];

  return values.map(escapeCsvField).join(',');
}

export async function buildChatgptProductCsv() {
  const sellerUrl = getGmcBaseUrl();
  const { items } = await buildCatalogFeedItems('chatgpt:feed');
  const rows = items.map((item) => serializeRow(item, sellerUrl));
  const csv = [CSV_HEADERS.join(','), ...rows].join('\n');
  return {
    csv,
    itemCount: items.length,
    variantIds: items.map((item) => item.variantId),
  };
}
