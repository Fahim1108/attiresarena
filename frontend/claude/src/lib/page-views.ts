/**
 * Inbuilt page-view logging (Fahim 2026-12-01): server-side visitor
 * counting for the admin Analytics page, like Trust Incubator's
 * page_views — no Google account needed.
 *
 * The Next.js proxy (src/proxy.ts) calls this after the response is
 * sent, so logging never slows a page and ad-blockers cannot hide a
 * visit (nothing runs in the browser at all). One row per visitor per
 * path per Dhaka day; the visitor is a SHA-256 hash of IP + user-agent
 * + Dhaka date, so no raw IP or user-agent is ever stored.
 *
 * Edge-safe on purpose: only Web-standard APIs (fetch, crypto.subtle,
 * Intl) — no Node APIs, no `server-only` — so the proxy can import
 * this in either runtime.
 */

import projects from "@/config/supabase-projects.json";

/** Longest path the page_views table accepts (matches its CHECK). */
export const PAGE_VIEW_MAX_PATH_LENGTH = 500;

/** Header carrying the real client IP behind Cloudflare's proxy. */
const CLOUDFLARE_IP_HEADER = "cf-connecting-ip";

/**
 * User-agent tokens that mark a request as a bot, crawler, monitor or
 * script rather than a person browsing the shop. A missing or empty
 * user-agent counts as a bot too: real browsers always send one.
 * Deliberately a small, obvious list — a missed exotic crawler costs
 * one row; a false positive would hide a real customer.
 */
const BOT_USER_AGENT_TOKENS = [
  "bot",
  "crawl",
  "spider",
  "slurp",
  "googlebot",
  "bingbot",
  "baiduspider",
  "yandex",
  "duckduckbot",
  "facebookexternalhit",
  "twitterbot",
  "linkedinbot",
  "whatsapp",
  "telegrambot",
  "pinterest",
  "applebot",
  "semrush",
  "ahrefs",
  "mj12bot",
  "dotbot",
  "petalbot",
  "bytespider",
  "ccbot",
  "gptbot",
  "claudebot",
  "anthropic",
  "oai-searchbot",
  "headless",
  "phantomjs",
  "selenium",
  "lighthouse",
  "pagespeed",
  "uptime",
  "pingdom",
  "newrelic",
  "datadog",
  "statuscake",
  "site24x7",
  "curl",
  "wget",
  "python-requests",
  "python-urllib",
  "go-http-client",
  "okhttp",
  "postman",
  "insomnia",
  "httpclient",
  "scrapy",
  "httpx",
  "node-fetch",
  "undici",
];

const BOT_USER_AGENT_PATTERN = new RegExp(
  BOT_USER_AGENT_TOKENS.map((token) =>
    token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  ).join("|"),
  "i",
);

/** True when the user-agent belongs to a bot/crawler/script, or is absent. */
export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  if (userAgent === null || userAgent === undefined) return true;
  if (userAgent.trim() === "") return true;
  return BOT_USER_AGENT_PATTERN.test(userAgent);
}

/**
 * Normalise a raw request path for logging: drop the query string and
 * fragment, drop a trailing slash (except the root), and reject
 * anything that is not a plain site path. Returns null for anything
 * that must not be logged.
 */
export function normalizePageViewPath(rawPath: string): string | null {
  if (typeof rawPath !== "string" || rawPath === "") return null;
  const withoutQuery = rawPath.split(/[?#]/, 1)[0] ?? "";
  if (!withoutQuery.startsWith("/")) return null;
  const trimmed =
    withoutQuery.length > 1
      ? withoutQuery.replace(/\/+$/, "")
      : withoutQuery;
  if (trimmed === "" || trimmed.length > PAGE_VIEW_MAX_PATH_LENGTH) {
    return null;
  }
  return trimmed;
}

/** Minimal header shape (Headers satisfies it; tests pass fakes). */
export type HeaderGetter = {
  get(name: string): string | null;
};

/**
 * Whether this request is a real storefront page view worth logging.
 * A full document load counts, and so does a client-side navigation
 * (RSC request). Prefetches are not views yet, XHR/fetch calls are
 * not page views, and /admin + /api are staff traffic, never visitors.
 * The proxy matcher already excludes most of these; this is the
 * second line of defence.
 */
export function isPageViewRequest(
  pathname: string,
  headers: HeaderGetter,
): boolean {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return false;
  if (pathname === "/api" || pathname.startsWith("/api/")) return false;
  if (headers.get("next-router-prefetch") === "1") return false;
  if (headers.get("sec-fetch-dest") === "document") return true;
  if (headers.get("rsc") === "1") return true;
  return false;
}

/** "2026-12-01" in Asia/Dhaka (the shop's day, not UTC). */
const DHAKA_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function dhakaDateKey(date: Date = new Date()): string {
  return DHAKA_DATE_FORMATTER.format(date);
}

/**
 * Real client IP: Cloudflare's connecting-IP header first, then the
 * first entry of X-Forwarded-For. "unknown" when neither is present
 * (local development) — the hash still works, it just cannot tell
 * local visitors apart.
 */
export function clientIp(headers: HeaderGetter): string {
  const connectingIp = headers.get(CLOUDFLARE_IP_HEADER)?.trim();
  if (connectingIp) return connectingIp;
  const forwarded = headers.get("x-forwarded-for")?.trim();
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return "unknown";
}

/**
 * Visitor hash: SHA-256 hex of `ip|user-agent|Dhaka-date`. The same
 * person on the same day always hashes the same way, so the database
 * unique key (visitor_hash, path, visited_on) counts one view per
 * visitor per path per day. A different day re-hashes, so yesterday's
 * visitor counts again tomorrow — that is the point of "per day".
 */
export async function buildVisitorHash(
  ip: string,
  userAgent: string,
  dateKey: string,
): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${ip}|${userAgent}|${dateKey}`),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export interface PageViewLogConfiguration {
  url: string;
  /** Server-only service-role key. Never the publishable key. */
  serviceKey: string;
}

/**
 * Env-gated logging config (checkout/config.ts shape): null when the
 * Supabase URL is not one of the two pinned projects, or the service
 * key is missing, too short, or the publishable key in disguise.
 * Returns null instead of throwing — the proxy then simply logs
 * nothing, and the admin panel says so honestly.
 */
export function pageViewLogConfiguration(
  env: Record<string, string | undefined> = process.env,
): PageViewLogConfiguration | null {
  const url = (env.SUPABASE_URL ?? "").replace(/\/$/, "");
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const publishableKey =
    env.SUPABASE_PUBLISHABLE_KEY ??
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    "";
  const knownUrls = new Set([
    `https://${projects.production}.supabase.co`,
    `https://${projects.staging}.supabase.co`,
  ]);
  if (!knownUrls.has(url)) return null;
  if (serviceKey.length < 20 || serviceKey === publishableKey) return null;
  return { url, serviceKey };
}

/**
 * Log one page view through the log_page_view RPC (PostgREST, plain
 * fetch — no Supabase client in the proxy, keeping its bundle small).
 * Never throws and never rejects: a logging failure must never surface
 * as a site error, and the caller (after()) must not be held up by it.
 */
export async function logPageView(
  config: PageViewLogConfiguration,
  path: string,
  visitorHash: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  try {
    const response = await fetchImpl(
      `${config.url}/rest/v1/rpc/log_page_view`,
      {
        method: "POST",
        headers: {
          apikey: config.serviceKey,
          Authorization: `Bearer ${config.serviceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_path: path, p_visitor_hash: visitorHash }),
        signal: AbortSignal.timeout(5000),
      },
    );
    // Drain the body so the connection closes cleanly; the outcome
    // (inserted vs already-counted) is irrelevant to the caller.
    await response.arrayBuffer().catch(() => undefined);
  } catch {
    /* Logging is best-effort by design. */
  }
}
