import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { buildStaticSitemaps } from '@/lib/sitemap/build-static';

export interface SitemapPublishResult {
  bucket: string;
  region: string;
  prefix: string;
  uploadedFiles: number;
  urls: string[];
  counts: {
    static: number;
    categories: number;
    news: number;
    products: number;
    productFiles: number;
  };
}

function env(name: string, fallback?: string): string {
  const value = process.env[name] || fallback;
  if (!value || !value.trim()) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value.trim();
}

function optionalEnv(name: string): string | null {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : null;
}

function normalizePrefix(prefix: string): string {
  return prefix.replace(/^\/+/, '').replace(/\/+$/, '');
}

function buildPublicUrl(bucket: string, region: string, key: string): string {
  return `https://${bucket}.s3.${region}.amazonaws.com/${key
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
}

function buildS3Client(region: string): S3Client {
  const accessKeyId = (
    process.env.AWS_ACCESS_KEY_ID ?? process.env.AWS_ARTICLES_ACCESS_KEY_ID
  )?.trim();
  const secretAccessKey = (
    process.env.AWS_ACCESS_KEY_ID
      ? process.env.AWS_SECRET_ACCESS_KEY
      : process.env.AWS_ARTICLES_SECRET_ACCESS_KEY
  )?.trim();

  if (accessKeyId && secretAccessKey) {
    const sessionToken = process.env.AWS_ACCESS_KEY_ID
      ? (process.env.AWS_SESSION_TOKEN ?? '').trim() || undefined
      : undefined;
    return new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey, ...(sessionToken && { sessionToken }) },
    });
  }

  return new S3Client({ region });
}

export async function publishSitemapsToS3(): Promise<SitemapPublishResult> {
  const bucket = env('SITEMAP_S3_BUCKET');
  const region = env('SITEMAP_S3_REGION', 'ap-southeast-2');
  const prefix = normalizePrefix(env('SITEMAP_S3_PREFIX', 'sitemaps'));
  const customBase = optionalEnv('SITEMAP_PUBLIC_BASE_URL')?.replace(/\/+$/, '') || null;

  const artifacts = await buildStaticSitemaps();
  const client = buildS3Client(region);
  const urls: string[] = [];

  for (const file of artifacts.files) {
    const key = `${prefix}/${file.path}`;
    const isIndex = file.path === 'sitemap.xml';
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: file.body,
        ContentType: 'application/xml; charset=utf-8',
        CacheControl: isIndex ? 'public, max-age=300' : 'public, max-age=3600',
      })
    );

    urls.push(customBase ? `${customBase}/${file.path}` : buildPublicUrl(bucket, region, key));
  }

  return {
    bucket,
    region,
    prefix,
    uploadedFiles: artifacts.files.length,
    urls,
    counts: artifacts.counts,
  };
}
