/**
 * Inbuilt visitor report for the Analytics page (Fahim 2026-12-01).
 *
 * Source: the site's own page_views table, written server-side by the
 * proxy (src/proxy.ts) through log_page_view() — no Google account
 * needed, unlike the GA Total Visitors graph above it
 * (visitors.ts / ga-visitors.ts), whose 3 service-account env vars
 * were never set on the Worker. This panel is the fallback that works
 * without them; the GA graph is left untouched.
 *
 * Honest states, like the GA seam: "available" means the RPC
 * answered (points may still be zero when nobody has visited yet);
 * "not-configured" means the page_views migration has not been
 * applied yet (the function does not exist); "unavailable" means any
 * other read failure. Nothing is ever estimated or seeded.
 *
 * Daily series (Fahim 2026-12-19): the page_view_stats() RPC returns
 * totals + top pages only — no per-day breakdown. A new RPC would
 * need a migration, which was not approved, so the daily read is a
 * read-only PostgREST select of page_views through the existing
 * service-role logging config (pageViewLogConfiguration): RLS has no
 * policy for the authenticated role, so the staff client cannot read
 * the table directly — only the service role (which bypasses RLS)
 * can. The page itself is staff-gated, so this read is only ever
 * reachable by signed-in staff. Rows are grouped in code into
 * distinct visitors per Dhaka day; a day with no rows is genuinely
 * zero (logging has run since 2026-12-01), never filled in. If the
 * 30-day window ever holds more rows than the cap, the read returns
 * unavailable instead of a partial count — a truncated series would
 * be a wrong graph, and the honest fix then is a daily RPC
 * (migration, owner-approved).
 */

import "server-only";

import { dhakaDateKey, pageViewLogConfiguration } from "../page-views";
import { requireStaff } from "./authorization";
import { areaRoles } from "./constants";

/** One most-viewed page: path + views (one per visitor per path per day). */
export interface TopPage {
  path: string;
  views: number;
}

export type InbuiltVisitorStatus =
  | "available"
  | "not-configured"
  | "unavailable";

/** One plotted day: Dhaka date key + "18 Dec" label + distinct visitors. */
export interface InbuiltDailyPoint {
  dateKey: string;
  label: string;
  value: number;
}

export type InbuiltDailyStatus = "available" | "unavailable";

export interface InbuiltVisitorReport {
  status: InbuiltVisitorStatus;
  /** Distinct visitors ever (all time). */
  totalVisitors: number;
  /** Distinct visitors in the trailing 30 days (today + previous 29). */
  visitorsLast30Days: number;
  /** The 10 most viewed paths, most views first. */
  topPages: TopPage[];
  /** Daily distinct visitors for the trailing 30 days, oldest first.
   * A visitor on 5 different days counts on each of those days, so
   * the daily values add up to MORE than visitorsLast30Days — that is
   * correct for a daily series, not a mismatch. */
  daily: InbuiltDailyPoint[];
  /** "unavailable" when the daily read failed; totals above are
   * unaffected and the page says so instead of drawing a graph. */
  dailyStatus: InbuiltDailyStatus;
}

const EMPTY_REPORT: Omit<InbuiltVisitorReport, "status"> = {
  totalVisitors: 0,
  visitorsLast30Days: 0,
  topPages: [],
  daily: [],
  dailyStatus: "unavailable",
};

/** Days plotted on the inbuilt graph: today + the previous 29. */
export const INBUILT_DAILY_DAYS = 30;

/** Row cap for the daily read: one row per visitor per path per day,
 * so 10,000 rows is far above the shop's real volume (217 visitors
 * all time at build time). Past the cap the read is unavailable
 * rather than truncated — see the module comment. */
const INBUILT_DAILY_ROW_LIMIT = 10000;

/** Per-request cap so a hung Supabase call never hangs the page. */
const DAILY_READ_TIMEOUT_MS = 10000;

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function shiftDateKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The 30 Dhaka date keys the graph covers, oldest first. */
export function inbuiltDailyRange(todayKey: string): string[] {
  const days: string[] = [];
  for (let offset = INBUILT_DAILY_DAYS - 1; offset >= 0; offset -= 1) {
    days.push(shiftDateKey(todayKey, -offset));
  }
  return days;
}

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** "2026-12-18" -> "18 Dec". Pure date-part parsing: no timezone shift. */
export function formatInbuiltDayLabel(dateKey: string): string {
  const day = Number(dateKey.slice(8, 10));
  const month = MONTH_SHORT_NAMES[Number(dateKey.slice(5, 7)) - 1] ?? "";
  return `${day} ${month}`;
}

/**
 * Group raw page_views rows into one distinct-visitor count per day
 * of the trailing 30 days. A visitor counts once per day no matter
 * how many pages they opened that day; days with no rows are 0.
 * Rows with an unusable date or hash are skipped (never coerced into
 * a fake number); a non-array body yields null. Exported for tests.
 */
export function parseDailyPageViews(
  rows: unknown,
  todayKey: string,
): InbuiltDailyPoint[] | null {
  if (!Array.isArray(rows)) return null;
  const days = inbuiltDailyRange(todayKey);
  const perDay = new Map<string, Set<string>>();
  for (const day of days) perDay.set(day, new Set());
  for (const row of rows) {
    if (typeof row !== "object" || row === null) continue;
    const entry = row as Record<string, unknown>;
    const visitedOn = entry.visited_on;
    const hash = entry.visitor_hash;
    if (typeof visitedOn !== "string" || !DATE_KEY_PATTERN.test(visitedOn))
      continue;
    if (typeof hash !== "string" || hash === "") continue;
    perDay.get(visitedOn)?.add(hash);
  }
  return days.map((day) => ({
    dateKey: day,
    label: formatInbuiltDayLabel(day),
    value: perDay.get(day)?.size ?? 0,
  }));
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

/**
 * Defensive parse of the page_view_stats() jsonb payload. Rows with an
 * unusable path or view count are skipped (never coerced into a fake
 * number); a wholly malformed body yields null. Exported for tests.
 */
export function parsePageViewStats(payload: unknown): {
  totalVisitors: number;
  visitorsLast30Days: number;
  topPages: TopPage[];
} | null {
  if (typeof payload !== "object" || payload === null) return null;
  const record = payload as Record<string, unknown>;
  const topRaw = record.top_pages;
  const topPages: TopPage[] = [];
  if (Array.isArray(topRaw)) {
    for (const row of topRaw) {
      if (typeof row !== "object" || row === null) continue;
      const entry = row as Record<string, unknown>;
      if (typeof entry.path !== "string" || entry.path === "") continue;
      topPages.push({ path: entry.path, views: num(entry.views) });
      if (topPages.length >= 10) break;
    }
  }
  return {
    totalVisitors: num(record.total_visitors),
    visitorsLast30Days: num(record.visitors_last_30_days),
    topPages,
  };
}

/** Minimal RPC client shape (the real staff client satisfies it). */
export interface PageViewStatsClient {
  rpc(
    fn: string,
  ): Promise<{
    data: unknown;
    error: { code?: string; message: string } | null;
  }>;
}

/**
 * Test-only overrides (client injection, ga-visitors.ts pattern).
 * Production callers pass none: the signed-in staff session's client
 * is used, and the page_view_stats() function is granted to the
 * authenticated role. The daily read takes its own env/fetch
 * overrides (same pattern); `todayKey` pins "today" for tests so the
 * 30-day window is deterministic.
 */
export type InbuiltVisitorReportOverrides = {
  client?: PageViewStatsClient;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  todayKey?: string;
};

/**
 * Daily visitor points for the trailing 30 days, or null when the
 * read is unconfigured or fails. Read-only PostgREST select of
 * page_views (service role, so RLS does not block it) through the
 * existing logging config — no new RPC, no migration. Never throws:
 * the loader turns null into the honest daily-unavailable state.
 * `env`/`fetchImpl`/`todayKey` overrides exist for tests only;
 * production callers pass none.
 */
export async function readInbuiltDailyVisitors(
  overrides?: InbuiltVisitorReportOverrides,
): Promise<InbuiltDailyPoint[] | null> {
  const config = pageViewLogConfiguration(overrides?.env);
  if (config === null) return null;
  const todayKey = overrides?.todayKey ?? dhakaDateKey();
  const days = inbuiltDailyRange(todayKey);
  const from = days[0];
  const to = days[days.length - 1];
  if (from === undefined || to === undefined) return null;
  const url =
    `${config.url}/rest/v1/page_views` +
    `?select=visited_on,visitor_hash` +
    `&visited_on=gte.${from}&visited_on=lte.${to}` +
    `&order=visited_on.asc&limit=${INBUILT_DAILY_ROW_LIMIT + 1}`;
  let response: Response;
  try {
    response = await (overrides?.fetchImpl ?? fetch)(url, {
      headers: {
        apikey: config.serviceKey,
        Authorization: `Bearer ${config.serviceKey}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(DAILY_READ_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return null;
  }
  if (!Array.isArray(payload)) return null;
  // One row over the cap means the window was truncated: never draw
  // a partial series as if it were the real one.
  if (payload.length > INBUILT_DAILY_ROW_LIMIT) return null;
  return parseDailyPageViews(payload, todayKey);
}

function isFunctionNotFound(error: { code?: string; message: string }): boolean {
  if (error.code === "PGRST202") return true;
  return (
    /page_view_stats/i.test(error.message) &&
    /not find|does not exist|not exist/i.test(error.message)
  );
}

export async function getInbuiltVisitorReport(
  overrides?: InbuiltVisitorReportOverrides,
): Promise<InbuiltVisitorReport> {
  // Both reads start now, in parallel: the totals RPC and the daily
  // series. A failed daily read never takes the totals down with it —
  // the page draws the totals and says the graph is unavailable.
  const dailyPromise = readInbuiltDailyVisitors(overrides);
  const client =
    overrides?.client ??
    (await requireStaff(areaRoles("analytics"))).client;
  let result: {
    data: unknown;
    error: { code?: string; message: string } | null;
  };
  try {
    result = await client.rpc("page_view_stats");
  } catch {
    return { status: "unavailable", ...EMPTY_REPORT };
  }
  if (result.error) {
    return {
      status: isFunctionNotFound(result.error)
        ? "not-configured"
        : "unavailable",
      ...EMPTY_REPORT,
    };
  }
  const parsed = parsePageViewStats(result.data);
  if (parsed === null) {
    return { status: "unavailable", ...EMPTY_REPORT };
  }
  const daily = await dailyPromise;
  return {
    status: "available",
    ...parsed,
    daily: daily ?? [],
    dailyStatus: daily === null ? "unavailable" : "available",
  };
}
