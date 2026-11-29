/**
 * Cross-request in-memory cache for anonymous public reads.
 *
 * The storefront already dedupes reads within ONE request via React
 * cache() (see published-thrift.ts and store-settings.ts), but the next
 * request re-fetches everything: every homepage/product load paid for
 * the same 2 Supabase RPCs + settings REST reads again. On Vercel Hobby
 * there is no always-on instance, so a cold function plus ~6-10
 * Supabase round-trips is what made the homepage take 4-5s and product
 * pages ~3.5s live.
 *
 * This loader adds the missing layer: a short TTL (60s, same as the
 * redirect config in src/lib/redirects.ts) shared across requests on
 * one warm instance, with in-flight dedupe so a burst of concurrent
 * requests still triggers one upstream fetch. It is deliberately
 * separate from React cache(): React cache() is per-request, this is
 * per-instance.
 *
 * Freshness: public catalogue/settings data may be up to 60s stale on
 * the storefront (price/stock on listings and product pages). That is
 * safe because ordering never trusts the cached feed — checkout
 * validates and reserves stock live through its own RPC at order time.
 * Admin saves invalidate the cache on the instance that handled the
 * save (see invalidate* in the feed/settings modules); other instances
 * pick the change up within the 60s TTL at most.
 *
 * Failures are never cached: a transient Supabase blip retries on the
 * next request instead of serving an error/unavailable state for a
 * minute. Only values the caller marks cacheable are stored.
 *
 * Runtime-agnostic (closures + Date.now only): the same module is used
 * by the Node server components and by proxy.ts (Edge), which also
 * reads the feed on every /product/* request.
 */

/** Shared TTL for storefront public reads: 60s. */
export const STOREFRONT_CACHE_TTL_MS = 60_000;

export interface CachedLoader<T> {
  /** Resolve the value, using the cache when it is still fresh. */
  load: () => Promise<T>;
  /** Drop the cached value (and keep any in-flight fetch). Next load re-fetches. */
  invalidate: () => void;
}

/**
 * Every loader created through this module. Test support: the TTL
 * cache is module-level by design, so a test that stubs fetch would
 * otherwise read the previous test's cached value (React cache() does
 * not leak across tests here, so the TTL layer must not either).
 * tests/setup.ts calls invalidateAllCachedLoaders() in beforeEach.
 * Safe to call in production too, but prefer the targeted invalidate
 * functions for admin saves.
 */
const allLoaders = new Set<CachedLoader<unknown>>();

export function invalidateAllCachedLoaders(): void {
  for (const loader of allLoaders) loader.invalidate();
}

export function createCachedLoader<T>(
  loader: () => Promise<T>,
  ttlMs: number = STOREFRONT_CACHE_TTL_MS,
  options: {
    /** Only cache values that pass (default: cache everything that resolves). */
    cacheable?: (value: T) => boolean;
    /** Clock, injectable for tests. */
    now?: () => number;
  } = {},
): CachedLoader<T> {
  const cacheable = options.cacheable ?? (() => true);
  const now = options.now ?? Date.now;
  let cached: { at: number; value: T } | null = null;
  let inflight: Promise<T> | null = null;

  const load = async (): Promise<T> => {
    if (cached && now() - cached.at < ttlMs) return cached.value;
    if (inflight) return inflight;
    inflight = loader();
    try {
      const value = await inflight;
      if (cacheable(value)) cached = { at: now(), value };
      return value;
    } finally {
      inflight = null;
    }
  };

  const created: CachedLoader<T> = {
    load,
    invalidate: () => {
      cached = null;
    },
  };
  allLoaders.add(created);
  return created;
}
