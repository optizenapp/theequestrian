import { getChatgptFeedS3Config } from '@/lib/chatgpt/s3';

/** Public S3 URL for ChatGPT merchant portal hosted-feed fetch. */
export function getConfiguredChatgptFeedUrl(): string {
  const explicit = process.env.CHATGPT_FEED_URL?.trim();
  if (explicit) return explicit;

  const { bucket, region, key } = getChatgptFeedS3Config();
  const safeKey = key.split('/').map(encodeURIComponent).join('/');
  return `https://${bucket}.s3.${region}.amazonaws.com/${safeKey}`;
}
