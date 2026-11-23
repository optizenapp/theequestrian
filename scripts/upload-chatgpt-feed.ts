/**
 * Build and upload ChatGPT product CSV feed to S3.
 *
 * Usage: tsx scripts/upload-chatgpt-feed.ts
 */

import { config } from 'dotenv';
import { resolve } from 'path';

config({ path: resolve(process.cwd(), '.env') });
const localResult = config({ path: resolve(process.cwd(), '.env.local'), override: true });

if (localResult.error) {
  console.warn('Warning: Failed to load .env.local:', localResult.error.message);
}

if (!process.env.SHOPIFY_STORE_DOMAIN || !process.env.SHOPIFY_STOREFRONT_ACCESS_TOKEN) {
  console.error('❌ Missing required env vars!');
  console.error('SHOPIFY_STORE_DOMAIN:', process.env.SHOPIFY_STORE_DOMAIN ? '✓' : '✗');
  console.error(
    'SHOPIFY_STOREFRONT_ACCESS_TOKEN:',
    process.env.SHOPIFY_STOREFRONT_ACCESS_TOKEN ? '✓' : '✗'
  );
  process.exit(1);
}

import { buildChatgptProductCsv } from '@/lib/chatgpt/feed';
import { uploadChatgptFeedToS3 } from '@/lib/chatgpt/s3';
import { getConfiguredChatgptFeedUrl } from '@/lib/chatgpt/content';

async function uploadChatgptFeed() {
  console.log('📡 Building ChatGPT product feed from Shopify inventory...');
  const { csv, itemCount } = await buildChatgptProductCsv();

  console.log('☁️ Uploading ChatGPT product feed to S3...');
  const result = await uploadChatgptFeedToS3(csv);

  console.log(`✅ Items exported: ${itemCount}`);
  console.log(`✅ Uploaded to: ${result.url}`);
  console.log(`✅ Hosted URL for ChatGPT: ${getConfiguredChatgptFeedUrl()}`);

  return result;
}

if (require.main === module) {
  uploadChatgptFeed()
    .then(() => {
      console.log('\n✅ Upload complete!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\n❌ Upload failed:', error);
      process.exit(1);
    });
}

export { uploadChatgptFeed };
