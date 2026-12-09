import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { ADMIN_COOKIE, verifyAdminSession } from '@/lib/admin/session';
import { BRAND_HUB_CONSOLIDATIONS } from '@/lib/brands/hub-consolidations';
import { blogRedirects, collectionRedirects, pageRedirects } from '@/lib/redirects/maps';

const LEGACY_REDIRECT_STRIP_PREFIXES = ['pr_', 'utm_'] as const;
const LEGACY_REDIRECT_STRIP_KEYS = new Set(['variant', 'currency', '_bt', 'key']);

function cleanRedirectUrl(request: NextRequest, targetPathname: string): URL {
  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = targetPathname;
  for (const key of Array.from(redirectUrl.searchParams.keys())) {
    const lower = key.toLowerCase();
    if (
      LEGACY_REDIRECT_STRIP_KEYS.has(lower) ||
      LEGACY_REDIRECT_STRIP_PREFIXES.some((prefix) => lower.startsWith(prefix))
    ) {
      redirectUrl.searchParams.delete(key);
    }
  }
  return redirectUrl;
}

const goneResponse = () =>
  new NextResponse(null, {
    status: 410,
    statusText: 'Gone',
    headers: {
      'X-Robots-Tag': 'noindex',
      'Cache-Control': 'public, max-age=86400',
    },
  });

// Reached by an unauthenticated browser: login, and OAuth providers redirecting back (CSRF via state cookie).
const PUBLIC_ADMIN_API = new Set([
  '/api/admin/auth',
  '/api/admin/gmc/callback',
  '/api/admin/social/youtube/callback',
  '/api/admin/social/facebook/callback',
]);

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/api/admin/') && !PUBLIC_ADMIN_API.has(pathname.replace(/\/+$/, ''))) {
    if (!(await verifyAdminSession(request.cookies.get(ADMIN_COOKIE)?.value))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }
  const decodedPath = decodeURIComponent(pathname);
  const searchParams = request.nextUrl.searchParams;

  // Keep SES SNS webhook requests untouched so AWS delivery is never redirected.
  if (pathname === '/api/webhooks/aws/ses-sns') {
    return NextResponse.next();
  }

  // Force www — redirect apex domain to www before any other logic.
  if (request.nextUrl.hostname === 'theequestrian.com.au') {
    const wwwUrl = request.nextUrl.clone();
    wwwUrl.hostname = 'www.theequestrian.com.au';
    return NextResponse.redirect(wwwUrl, 301);
  }

  // Duplicate brand URLs: consolidate on canonical brand handles.
  if (pathname.startsWith('/brands/')) {
    const handle = pathname.slice('/brands/'.length);
    if (handle && !handle.includes('/')) {
      const canonical = BRAND_HUB_CONSOLIDATIONS[handle];
      if (canonical && canonical !== handle) {
        return NextResponse.redirect(cleanRedirectUrl(request, `/brands/${canonical}`), 301);
      }
    }
  }

  // Hard-stop blocked brand hubs at edge so cached/runtime content cannot revive them.
  if (
    pathname === '/brands/rm-williams' ||
    pathname === '/brands/penelope' ||
    pathname === '/brands/penelope-leprevost' ||
    pathname === '/brands/penelope-leprovost' ||
    pathname === '/brands/igroom' ||
    pathname === '/brands/progroom' ||
    pathname === '/brands/furex' ||
    pathname === '/brands/plush-puppy' ||
    pathname === '/brands/melanie-newman' ||
    pathname === '/brands/natures-specialties' ||
    pathname === '/brands/wa-dog-grooming-supplies'
  ) {
    return goneResponse();
  }

  if (pathname === '/accessories/collectibles') {
    return NextResponse.redirect(cleanRedirectUrl(request, '/accessories/toys'), 301);
  }

  // Redirect legacy cart permalinks (Shopify cart share URLs)
  // Format: /cart/c/[cart-id]?key=...
  if (pathname.startsWith('/cart/c/')) {
    return NextResponse.redirect(cleanRedirectUrl(request, '/cart'), 301);
  }

  // Redirect legacy collection URLs.
  if (pathname.startsWith('/collections/')) {
    const target = collectionRedirects[pathname];
    if (target) {
      return NextResponse.redirect(cleanRedirectUrl(request, target), 301);
    }
  }

  // ------------------------------------------------------------------
  // 1. KILL MULTI-TAG "+" COMBINATIONS
  // ------------------------------------------------------------------
  if (decodedPath.includes('+')) {
    return goneResponse();
  }

  // ------------------------------------------------------------------
  // 2. KILL RSS / ATOM FEEDS
  // ------------------------------------------------------------------
  if (decodedPath.endsWith('.atom') || decodedPath.endsWith('.rss')) {
    return goneResponse();
  }

  // ------------------------------------------------------------------
  // 3. KILL SHOPIFY APP JUNK
  // ------------------------------------------------------------------
  const appJunkPatterns = ['globo_basis', 'globo-', 'secomapp', 'toolbox'];
  if (appJunkPatterns.some((pattern) => decodedPath.includes(pattern))) {
    return goneResponse();
  }

  // ------------------------------------------------------------------
  // 4. KILL /collections/ CATCH-ALL (after redirects are checked)
  // ------------------------------------------------------------------
  if (decodedPath.startsWith('/collections/') || decodedPath === '/collections') {
    return goneResponse();
  }

  // Redirect legacy blog URLs (specific map, then fallback to strip /blogs).
  if (pathname.startsWith('/blogs/')) {
    const target = blogRedirects[pathname] ?? pathname.replace(/^\/blogs/, '');
    return NextResponse.redirect(cleanRedirectUrl(request, target), 301);
  }

  // Redirect legacy page URLs (specific map, then fallback to strip /pages).
  if (pathname.startsWith('/pages/')) {
    const target = pageRedirects[pathname] ?? pathname.replace(/^\/pages/, '');
    return NextResponse.redirect(cleanRedirectUrl(request, target), 301);
  }

  // Only protect /admin routes
  if (pathname.startsWith('/admin')) {
    // Check if user is authenticated
    const isAuthenticated = await verifyAdminSession(request.cookies.get(ADMIN_COOKIE)?.value);
    
    // If not authenticated and not on login page, redirect to login
    if (!isAuthenticated && !request.nextUrl.pathname.startsWith('/admin/login')) {
      const loginUrl = new URL('/admin/login', request.url);
      loginUrl.searchParams.set('redirect', request.nextUrl.pathname);
      return NextResponse.redirect(loginUrl);
    }
    
    // If authenticated and on login page, redirect to dashboard
    if (isAuthenticated && request.nextUrl.pathname.startsWith('/admin/login')) {
      return NextResponse.redirect(new URL('/admin', request.url));
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-path', pathname);

  const noindexParamKeys = new Set([
    'brand',
    'variant',
    'size',
    'price',
    'color',
    'colour',
    'sort',
    'sort_by',
    'filter',
  ]);
  const shouldNoindexQueryPage = Array.from(searchParams.keys()).some((key) =>
    noindexParamKeys.has(key.toLowerCase())
  );
  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  if (shouldNoindexQueryPage) {
    response.headers.set('X-Robots-Tag', 'noindex, follow');
  }
  return response;
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/collections/:path*',
    '/blogs/:path*',
    '/pages/:path*',
    '/cart/c/:path*',
    '/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|llms.txt).*)',
  ],
};
