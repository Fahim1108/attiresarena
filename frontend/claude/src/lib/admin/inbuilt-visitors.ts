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
 */

import "server-only";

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

export interface InbuiltVisitorReport {
  status: InbuiltVisitorStatus;
  /** Distinct visitors ever (all time). */
  totalVisitors: number;
  /** Distinct visitors in the trailing 30 days (today + previous 29). */
  visitorsLast30Days: number;
  /** The 10 most viewed paths, most views first. */
  topPages: TopPage[];
}

const EMPTY_REPORT: Omit<InbuiltVisitorReport, "status"> = {
  totalVisitors: 0,
  visitorsLast30Days: 0,
  topPages: [],
};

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
 * authenticated role.
 */
export type InbuiltVisitorReportOverrides = {
  client?: PageViewStatsClient;
};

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
  return { status: "available", ...parsed };
}
