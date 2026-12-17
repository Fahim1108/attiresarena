import { publicSupabaseConfiguration } from "@/lib/supabase-public";
import { storefrontEnabled, isPreviewOnlyPath, reviewInventoryEnabled } from "@/lib/storefront-policy";
import {
  createCachedRedirectConfig,
  fetchRedirectConfig,
  isProtectedPath,
  resolveStorefrontRedirect,
} from "@/lib/redirects";
import { createServerClient } from "@supabase/ssr";
import { readPublishedFeed } from "@/services/adapters/published-thrift";
import { reviewShirts } from "@/services/adapters/review-thrift";
import { NextResponse, after, type NextRequest } from "next/server";
import {
  buildVisitorHash,
  clientIp,
  dhakaDateKey,
  isBotUserAgent,
  isPageViewRequest,
  logPageView,
  normalizePageViewPath,
  pageViewLogConfiguration,
} from "@/lib/page-views";

/**
 * Saved url_redirects, cached for 60s. The config comes from
 * public.resolve_storefront_redirects (migration 20261119000800) via the
 * public Supabase credentials — never a service-role key. Any failure
 * loads null, and requests pass through unchanged (fail open).
 */
const loadRedirectConfig = createCachedRedirectConfig(async () => {
  const config = publicSupabaseConfiguration();
  if (!config) return null;
  return fetchRedirectConfig(config.url, config.key);
});
// Never publish sample inventory or sample customer accounts as a live store.
/**
 * Inbuilt analytics (Fahim 2026-12-01): schedule one server-side page
 * view for this request, after the response is sent. Only real
 * storefront page views qualify — bots, prefetches, /admin, /api,
 * redirects and 404s never reach this call (see isPageViewRequest).
 * The caller picks the return points that serve a page (the
 * customer-account branch and the default fall-through below); the
 * admin branch deliberately never calls it. Logging can never slow
 * the response or break it: after() runs afterwards, and logPageView
 * never throws.
 */
function schedulePageViewLog(request: NextRequest): void {
  const pathname = request.nextUrl.pathname;
  const headers = request.headers;
  const userAgent = headers.get("user-agent");
  const path = normalizePageViewPath(pathname);
  if (
    path === null ||
    !isPageViewRequest(pathname, headers) ||
    isBotUserAgent(userAgent)
  ) {
    return;
  }
  const config = pageViewLogConfiguration();
  if (config === null) return;
  const ip = clientIp(headers);
  const dateKey = dhakaDateKey();
  const agent = userAgent ?? "";
  after(async () => {
    const visitorHash = await buildVisitorHash(ip, agent, dateKey);
    await logPageView(config, path, visitorHash);
  });
}

export async function proxy(request?: NextRequest) {
  if (
    !storefrontEnabled() ||
    (request && isPreviewOnlyPath(request.nextUrl.pathname) && !reviewInventoryEnabled())
  ) {
    return new NextResponse("Page not available", { status: 404 });
  }
  // Saved redirects run before the product-existence check below, so a
  // redirect from a retired product URL wins over the 404 page. They never
  // apply to protected paths (/admin, /api, /_next, /_vercel), and never
  // when the redirect_auto toggle is off — see @/lib/redirects.
  if (request && !isProtectedPath(request.nextUrl.pathname)) {
    const redirectConfig = await loadRedirectConfig();
    if (redirectConfig) {
      const resolved = resolveStorefrontRedirect(request.url, redirectConfig);
      if (resolved) return NextResponse.redirect(resolved.url, resolved.code);
    }
  }
  // Resolve public product existence before streaming can commit a misleading HTTP 200.
  // NOTE (bundle size): the slug set is read straight from the feed
  // reader instead of browsableShirts() — the owner-catalogue adapter
  // pulls the whole checkout/customer stack into the middleware bundle
  // (it was the main size driver). The set is identical: allowlist
  // UNION admin-published slugs (allowlist wins on collision, which
  // does not change the set) plus review slugs when review inventory
  // is enabled — exactly what browsableShirts({ liveReview: false })
  // returns. A failed feed read yields an empty set, so unknown
  // products 404 exactly as before.
  if (request?.nextUrl.pathname.startsWith("/product/")) {
    const slug = request.nextUrl.pathname.slice("/product/".length);
    const feed = await readPublishedFeed();
    const slugs = new Set<string>();
    for (const product of feed.allowlist) slugs.add(product.slug);
    for (const product of feed.published) slugs.add(product.slug);
    for (const product of reviewShirts()) slugs.add(product.slug);
    if (!slugs.has(slug)) {
      return new NextResponse(
        '<!doctype html><html lang="en"><head><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found | Attires Arena</title></head><body style="margin:0;background:#fff;color:#171717;font-family:system-ui"><main style="min-height:100vh;display:grid;place-content:center;text-align:center;padding:24px"><a href="/" aria-label="Attires Arena home"><img src="/brand/logo-maroon.png" alt="Attires Arena" width="96" height="92" style="object-fit:contain"></a><h1 style="color:#6B0202">Page not found</h1><p>This item is not currently available.</p><a href="/category/shirts" style="color:#6B0202">Back to Shirts</a></main></body></html>',
        {
          status: 404,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }
  }
  if (request?.nextUrl.pathname.startsWith("/admin")) {
    let response = NextResponse.next({ request });
    response.headers.set("Cache-Control", "private, no-store");
    const config = publicSupabaseConfiguration();
    if (config) {
      const {url,key}=config;
      const client = createServerClient(url, key, {
        cookieOptions: {
          name: "aa-admin-auth",
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
        },
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: (values) => {
            for (const v of values) request.cookies.set(v.name, v.value);
            response = NextResponse.next({ request });
            response.headers.set("Cache-Control", "private, no-store");
            for (const v of values)
              response.cookies.set(v.name, v.value, v.options);
          },
        },
      });
      // Validate/refresh only admin sessions. Authorization still runs in every data/action boundary.
      // Hardened (admin-findings C, 2026-12-17): a throw here is
      // worker-level — proxy errors bypass every error.tsx — so a
      // transient Supabase auth blip used to serve the platform's
      // generic "server error" page on every admin request. Log with a
      // stable tag and continue unauthenticated; the workspace layout
      // re-validates the session. Watch for [attiresarena:proxy-auth].
      try {
        await client.auth.getUser();
      } catch (error) {
        console.error(
          "[attiresarena:proxy-auth] admin getUser failed, continuing unauthenticated:",
          error instanceof Error ? error.message : String(error),
        );
      }
    }
    return response;
  }
  if (request && (request.nextUrl.pathname === "/account" || request.nextUrl.pathname.startsWith("/account/") || request.nextUrl.pathname.startsWith("/auth/"))) {
    let response = NextResponse.next({ request });
    response.headers.set("Cache-Control", "private, no-store");
    const config = publicSupabaseConfiguration();
    if (config) {
      const {url,key}=config;
      const client = createServerClient(url, key, {
        cookieOptions: {
          name: "aa-customer-auth",
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
        },
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: (values) => {
            for (const v of values) request.cookies.set(v.name, v.value);
            response = NextResponse.next({ request });
            response.headers.set("Cache-Control", "private, no-store");
            for (const v of values)
              response.cookies.set(v.name, v.value, v.options);
          },
        },
      });
      // Validate/refresh only customer sessions. Authorization still runs in every data/action boundary.
      // Never runs for /admin paths (handled above) or other storefront paths.
      // Hardened (admin-findings C, 2026-12-17): same worker-level rule
      // as the admin branch above — log and continue, never throw.
      try {
        await client.auth.getUser();
      } catch (error) {
        console.error(
          "[attiresarena:proxy-auth] customer getUser failed, continuing unauthenticated:",
          error instanceof Error ? error.message : String(error),
        );
      }
    }
    // A signed-in customer page is a real page view: count it.
    schedulePageViewLog(request);
    return response;
  }
  const response=NextResponse.next();
  if (request) schedulePageViewLog(request);
  if(reviewInventoryEnabled()){
    response.headers.set('Cache-Control','private, no-store');
    response.headers.append('Vary','Cookie');
  }
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
