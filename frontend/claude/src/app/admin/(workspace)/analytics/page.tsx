import { Eye, Users } from "lucide-react";
import { Suspense } from "react";
import { Notice, EmptyState, hrefWithParams } from "@/components/admin/ui";
import { CsvDownloadButton } from "@/components/admin/analytics/csv-download";
import { DonutChart, DONUT_PALETTE } from "@/components/admin/charts/DonutChart";
import { SeriesChart } from "@/components/admin/charts/SeriesChart";
import { PeriodToggle } from "@/components/admin/PeriodToggle";
import { PageHeader } from "@/components/design-system/PageHeader";
import { ChartCard } from "@/components/design-system/ChartCard";
import { StatCard } from "@/components/design-system/StatCard";
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  isOrderStatus,
} from "@/lib/admin/constants";
import {
  exportDailySalesCsv,
  getAnalyticsReport,
} from "@/lib/admin/analytics";
import { formatCount, formatDate, formatMoney, parseDateRange, toDhakaDateKey } from "@/lib/admin/format";
import {
  VISITOR_PERIODS,
  VISITOR_PERIOD_LABELS,
  VISITOR_PERIOD_PARAM,
  getVisitorReport,
  parseVisitorPeriod,
  type VisitorPeriod,
  type VisitorReport,
} from "./visitors";
import {
  getInbuiltVisitorReport,
  type InbuiltVisitorReport,
} from "@/lib/admin/inbuilt-visitors";

/**
 * Analytics shows exactly four things, each distinct from the
 * Dashboard: the daily gross-sales (revenue) graph, the orders-by-
 * status donut (the delivery-status pie chart), total visitors (GA),
 * and the inbuilt site visitors below it (total visitors + daily
 * visitor graph for the last 30 days + most viewed pages from the
 * site's own page_views table — the fallback that needs no Google
 * account). The totals cards, profit panel,
 * best sellers, sales by category, coupon performance, inventory
 * report and customer trends were removed — they duplicated the
 * Dashboard (revenue, orders, customers, best sellers, stock) or
 * were not one of the four. Every figure here still comes from the
 * same real-data loaders; nothing is estimated or filled in. Total
 * Visitors follows the same pattern as before: SeriesChart fed by the
 * co-located visitors.ts seam, which reads the GA Data API when
 * configured and returns an honest unavailable state otherwise.
 * The inbuilt panel follows the same honesty rule through
 * src/lib/admin/inbuilt-visitors.ts.
 *
 * Streaming: the shell (header, presets, date form) renders
 * immediately; the report and the visitor chart stream in behind
 * their own Suspense boundaries. The report and visitor reads start
 * at the same time instead of one after the other.
 */

function shiftDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function presets(): { label: string; from: string; to: string }[] {
  const today = toDhakaDateKey(new Date());
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const prevMonth = new Date(Date.UTC(year, month - 2, 1));
  const prevKey = prevMonth.toISOString().slice(0, 10);
  const prevFirst = `${prevKey.slice(0, 7)}-01`;
  const prevLast = shiftDays(firstOfMonth, -1);
  return [
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: shiftDays(today, -1), to: shiftDays(today, -1) },
    { label: "Last 7 days", from: shiftDays(today, -6), to: today },
    { label: "Last 30 days", from: shiftDays(today, -29), to: today },
    { label: "This month", from: firstOfMonth, to: today },
    { label: "Previous month", from: prevFirst, to: prevLast },
  ];
}

// --- Section skeletons -------------------------------------------------
//
// Same aa-skeleton-row shimmer as the workspace loading state, sized to
// the chart cards they stand in for. All aria-hidden.

function ReportTopSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="aa-skeleton-row" style={{ height: "19rem" }} />
    </div>
  );
}

function ReportBottomSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="aa-skeleton-row" style={{ height: "19rem" }} />
    </div>
  );
}

function VisitorSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="aa-skeleton-row" style={{ height: "19rem" }} />
    </div>
  );
}

function InbuiltVisitorSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="aa-skeleton-row" style={{ height: "19rem" }} />
    </div>
  );
}

// --- Streamed sections -------------------------------------------------
//
// The report promise is shared: the top section (warning + daily sales)
// and the bottom section (orders by status) await the same promise, so
// the report is fetched once. The visitor section sits between them, in
// the same order as before.

async function ReportTopSection({
  reportPromise,
}: {
  reportPromise: ReturnType<typeof getAnalyticsReport>;
}) {
  const report = await reportPromise;
  return (
    <>
      {!report.ordersAvailable ? (
        <Notice kind="warning">
          Order data could not be loaded.
        </Notice>
      ) : null}

      <ChartCard title="Daily gross sales (BDT)" headingLevel="h2">
        <SeriesChart
          points={report.dailySeries}
          formatValue={formatMoney}
          ariaLabel="Daily gross sales"
          emptyMessage="No gross sales in this range."
          emptyGuidance="Daily sales appear here once orders are placed in the selected range."
        />
      </ChartCard>
    </>
  );
}

async function ReportBottomSection({
  reportPromise,
}: {
  reportPromise: ReturnType<typeof getAnalyticsReport>;
}) {
  const report = await reportPromise;

  // Presentation shaping only (the loader is untouched): order the
  // status distribution by the fixed ORDER_STATUSES order, label it
  // with the shared labels, colour it from the shared palette, and
  // link each known status to its filtered order list. Unknown
  // statuses (none are expected) keep their raw label and a neutral
  // grey, so no data is ever dropped or renamed.
  const statusOrder = new Map<string, number>(
    ORDER_STATUSES.map((status, index) => [status, index]),
  );
  const donutSegments = [...report.statusDistribution]
    .sort(
      (a, b) =>
        (statusOrder.get(a.label) ?? ORDER_STATUSES.length) -
        (statusOrder.get(b.label) ?? ORDER_STATUSES.length),
    )
    .map((row) => {
      const status = isOrderStatus(row.label) ? row.label : null;
      const index = status === null ? -1 : (statusOrder.get(status) ?? -1);
      return {
        label: status === null ? row.label : ORDER_STATUS_LABELS[status],
        value: row.value,
        href:
          status === null
            ? undefined
            : `/admin/sales/orders?status=${status}`,
        color: index >= 0 ? (DONUT_PALETTE[index] ?? "#9A9494") : "#9A9494",
      };
    });

  return (
    <ChartCard title="Orders by status" headingLevel="h2">
      {report.statusDistribution.length === 0 ? (
        <EmptyState
          title="No orders in this range"
          description="Orders placed in the selected range will appear here."
        />
      ) : (
        <DonutChart
          segments={donutSegments}
          centerLabel="Orders"
          formatValue={formatCount}
          ariaLabel="Orders by status"
          emptyMessage="No orders in this range."
          emptyGuidance="Orders placed in the selected range will appear here."
        />
      )}
    </ChartCard>
  );
}

async function VisitorSection({
  visitorPromise,
  params,
  visitorPeriod,
}: {
  visitorPromise: Promise<VisitorReport>;
  params: Record<string, string | string[] | undefined>;
  visitorPeriod: VisitorPeriod;
}) {
  const visitorReport = await visitorPromise;
  const visitorPeriodLabel = VISITOR_PERIOD_LABELS[visitorPeriod];
  const visitorPeriodPhrase =
    visitorPeriod === "today" ? "today" : visitorPeriodLabel;
  return (
    <ChartCard
      title="Total Visitors"
      description={`Daily visitor totals for ${visitorPeriodPhrase}.`}
      headingLevel="h2"
    >
      <div className="mb-4">
        <PeriodToggle
          options={VISITOR_PERIODS.map((period) => ({
            value: period,
            label: VISITOR_PERIOD_LABELS[period],
            href: hrefWithParams("/admin/analytics", params, {
              [VISITOR_PERIOD_PARAM]: period,
            }),
          }))}
          activeValue={visitorPeriod}
          ariaLabel="Visitor period"
        />
      </div>
      <SeriesChart
        points={visitorReport.points}
        formatValue={formatCount}
        ariaLabel="Total visitors"
        emptyMessage={`No visitor data for ${visitorPeriodPhrase}.`}
        emptyGuidance={
          visitorReport.status === "available"
            ? "No visitors were recorded in this period."
            : "Visitor data is not connected yet."
        }
      />
    </ChartCard>
  );
}

// --- Inbuilt visitors (no Google account needed) ----------------------
//
// Total visitors + daily visitor graph (last 30 days) + most viewed
// pages from the site's own page_views table (proxy logs each real
// page view server-side). Sits below the
// GA Total Visitors graph on purpose: the GA graph stays exactly as
// it was, and this panel is the fallback that works without the GA
// secrets. Only real logged visits ever show — no estimates, no seed
// data, and the empty states say so. The daily graph counts each
// visitor once per day, so its values add up to more than the
// "last 30 days" total when a visitor comes back on several days —
// that is correct for a daily series, and the note under the heading
// says so in plain words.

async function InbuiltVisitorSection({
  inbuiltPromise,
}: {
  inbuiltPromise: Promise<InbuiltVisitorReport>;
}) {
  const report = await inbuiltPromise;
  return (
    <ChartCard
      title="Site visitors (inbuilt)"
      description="Daily visitors for the last 30 days and most viewed pages."
      headingLevel="h2"
    >
      {report.status === "not-configured" ? (
        <EmptyState
          title="Visitor logging is not connected yet"
          description="Visitor data is not ready yet."
        />
      ) : report.status === "unavailable" ? (
        <EmptyState
          title="Visitor data is unavailable"
          description="Could not load visitor data."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4">
            <StatCard
              label="Total visitors (all time)"
              value={formatCount(report.totalVisitors)}
              description="Total visitors."
              icon={<Users size={18} strokeWidth={1.5} aria-hidden="true" />}
            />
            <StatCard
              label="Visitors — last 30 days"
              value={formatCount(report.visitorsLast30Days)}
              description="Last 30 days."
              icon={<Eye size={18} strokeWidth={1.5} aria-hidden="true" />}
            />
          </div>

          <h3 className="mt-6 text-base font-semibold text-admin-text">
            Daily visitors — last 30 days
          </h3>
          <p className="mt-1 text-sm text-admin-text-secondary">
            One visitor counts once per day — a visitor on 5 days counts
            on each of those days.
          </p>
          {report.dailyStatus === "unavailable" ? (
            <EmptyState
              title="Daily graph is unavailable"
              description="The totals above are still from logged visits."
            />
          ) : (
            <div className="mt-3">
              <SeriesChart
                points={report.daily}
                formatValue={formatCount}
                ariaLabel="Daily site visitors, last 30 days"
                emptyMessage="No visits in the last 30 days."
                emptyGuidance="Visits appear here once customers browse the site."
              />
            </div>
          )}

          <h3 className="mt-6 text-base font-semibold text-admin-text">
            Most viewed pages
          </h3>
          {report.topPages.length === 0 ? (
            <EmptyState
              title="No visits recorded yet"
              description="Visits appear here once customers browse the site."
            />
          ) : (
            <div className="mt-3 overflow-x-auto rounded-admin-card border border-admin-border bg-admin-card">
              <table className="w-full min-w-80 text-left text-sm">
                <thead>
                  <tr className="border-b border-admin-border text-xs text-admin-text-secondary">
                    <th className="px-4 py-3">Page</th>
                    <th className="px-4 py-3">Visits</th>
                  </tr>
                </thead>
                <tbody>
                  {report.topPages.map((row) => (
                    <tr
                      key={row.path}
                      className="border-b border-admin-border last:border-0"
                    >
                      <td
                        data-label="Page"
                        className="px-4 py-3 font-semibold text-admin-text"
                      >
                        {row.path}
                      </td>
                      <td data-label="Visits" className="px-4 py-3 text-admin-text">
                        {formatCount(row.views)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </ChartCard>
  );
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  // The range is pure URL state (same parse the report loader uses),
  // so the shell can describe it before any data arrives.
  const range = parseDateRange(params, 30);

  // Total Visitors period: URL state only (visitorsPeriod param), so
  // the selector is a set of deep links and switching periods keeps
  // the report range above untouched. The accessor reads the GA Data
  // API when configured and returns the honest unavailable state
  // otherwise; only the period label, the selector's active option,
  // and the empty-state guidance change between periods.
  const visitorPeriod = parseVisitorPeriod(params[VISITOR_PERIOD_PARAM]);

  // Both reads start now, in parallel: the report no longer waits
  // behind nothing, and the visitor read no longer waits behind the
  // report. Each section streams in as its own read resolves.
  const reportPromise = getAnalyticsReport(params);
  const visitorPromise = getVisitorReport(visitorPeriod);
  const inbuiltPromise = getInbuiltVisitorReport();

  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds">
      <div className="space-y-6">
        <PageHeader
          title="Reports"
          description={`${formatDate(range.from)} to ${formatDate(range.to)}.`}
          actions={
            <CsvDownloadButton action={exportDailySalesCsv} from={range.from} to={range.to} />
          }
        >
          <p className="text-[13px] font-medium text-admin-text-secondary">
            Analytics
          </p>
        </PageHeader>

        <div>
          <PeriodToggle
            options={presets().map((preset) => ({
              value: `${preset.from}|${preset.to}`,
              label: preset.label,
              href: `/admin/analytics?from=${preset.from}&to=${preset.to}`,
            }))}
            activeValue={`${range.from}|${range.to}`}
            ariaLabel="Date presets"
          />
        </div>

        <form
          method="get"
          action="/admin/analytics"
          className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
        >
          <div className="min-w-0">
            <label
              htmlFor="analytics-from"
              className="mb-1 block text-xs font-medium text-admin-text-secondary"
            >
              From
            </label>
            <input
              id="analytics-from"
              type="date"
              name="from"
              defaultValue={range.from}
              className="h-11 rounded-admin-control border border-admin-border bg-admin-card px-3 text-sm text-admin-text"
            />
          </div>
          <div className="min-w-0">
            <label
              htmlFor="analytics-to"
              className="mb-1 block text-xs font-medium text-admin-text-secondary"
            >
              To
            </label>
            <input
              id="analytics-to"
              type="date"
              name="to"
              defaultValue={range.to}
              className="h-11 rounded-admin-control border border-admin-border bg-admin-card px-3 text-sm text-admin-text"
            />
          </div>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-admin-control bg-admin-primary px-4 text-sm font-medium text-white transition-colors hover:bg-admin-primary/90"
          >
            Apply range
          </button>
        </form>

        <Suspense fallback={<ReportTopSkeleton />}>
          <ReportTopSection reportPromise={reportPromise} />
        </Suspense>

        <Suspense fallback={<VisitorSkeleton />}>
          <VisitorSection
            visitorPromise={visitorPromise}
            params={params}
            visitorPeriod={visitorPeriod}
          />
        </Suspense>

        <Suspense fallback={<InbuiltVisitorSkeleton />}>
          <InbuiltVisitorSection inbuiltPromise={inbuiltPromise} />
        </Suspense>

        <Suspense fallback={<ReportBottomSkeleton />}>
          <ReportBottomSection reportPromise={reportPromise} />
        </Suspense>
      </div>
    </main>
  );
}
