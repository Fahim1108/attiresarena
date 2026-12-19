import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PieChart } from "../src/components/admin/charts/PieChart";
import { SeriesChart } from "../src/components/admin/charts/SeriesChart";
import { HorizontalBarList } from "../src/components/admin/charts/HorizontalBarList";
import { parseDailyPageViews } from "../src/lib/admin/inbuilt-visitors";

/**
 * Server-rendered smoke checks for the dashboard charts: honest empty
 * states with zero data (no fabricated numbers, no crash) and the
 * populated render (values, totals, links). Geometry math is covered
 * separately in admin-charts.check.ts.
 */
describe("dashboard chart rendering", () => {
  it("renders honest empty states with zero data", () => {
    const pie = renderToStaticMarkup(
      createElement(PieChart, {
        segments: [
          { label: "Pending", value: 0 },
          { label: "Delivered", value: 0 },
        ],
        totalLabel: "orders",
        formatValue: (v: number) => String(v),
        ariaLabel: "Orders by status",
        emptyMessage: "No orders in this period.",
      }),
    );
    expect(pie).toContain("No orders in this period.");
    // No chart is drawn: the empty state carries a decorative glyph,
    // so assert on the chart's role instead of the absence of <svg>.
    expect(pie).not.toContain('role="img"');
    const series = renderToStaticMarkup(
      createElement(SeriesChart, {
        points: [{ label: "1 Nov", value: 0 }],
        formatValue: (v: number) => String(v),
        ariaLabel: "Revenue",
        emptyMessage: "No revenue in this period.",
      }),
    );
    expect(series).toContain("No revenue in this period.");
    const bars = renderToStaticMarkup(
      createElement(HorizontalBarList, {
        items: [],
        valueKey: "units",
        formatUnits: (v: number) => String(v),
        formatRevenue: (v: number) => String(v),
        emptyMessage: "No sales in this period.",
      }),
    );
    expect(bars).toContain("No sales in this period.");
  });
  it("renders populated charts with values and links", () => {
    const pie = renderToStaticMarkup(
      createElement(PieChart, {
        segments: [
          { label: "Pending", value: 3, href: "/admin/sales/orders?status=pending" },
          { label: "Delivered", value: 1, href: "/admin/sales/orders?status=delivered" },
        ],
        totalLabel: "orders",
        formatValue: (v: number) => String(v),
        ariaLabel: "Orders by status",
      }),
    );
    expect(pie).toContain("<svg");
    expect(pie).toContain("Total 4 orders");
    expect(pie).toContain("Pending · 3 (75%)");
    expect(pie).toContain("/admin/sales/orders?status=pending");
    const bars = renderToStaticMarkup(
      createElement(HorizontalBarList, {
        items: [
          { productId: "p1", productName: "Shirt A", imageUrl: null, imageAlt: "Shirt A", units: 2, revenueMinor: 1000 },
        ],
        valueKey: "units",
        formatUnits: (v: number) => String(v),
        formatRevenue: (v: number) => `BDT ${v}`,
        emptyMessage: "No sales in this period.",
      }),
    );
    expect(bars).toContain("Shirt A");
    expect(bars).toContain("2 units");
    expect(bars).toContain("/admin/catalog/products/p1");
    const series = renderToStaticMarkup(
      createElement(SeriesChart, {
        points: [
          { label: "1 Nov", value: 100 },
          { label: "2 Nov", value: 200 },
        ],
        comparePoints: [
          { label: "1 Nov", value: 50 },
          { label: "2 Nov", value: 60 },
        ],
        formatValue: (v: number) => `X${v}`,
        ariaLabel: "Revenue",
      }),
    );
    expect(series).toContain("<svg");
    expect(series).toContain("X200");
    expect(series).toContain("View chart data as a table");
  });
});

describe("series chart readout", () => {
  it("renders a smooth wave with a gradient fill and focusable points", () => {
    const series = renderToStaticMarkup(
      createElement(SeriesChart, {
        points: [
          { label: "1 Nov", value: 100 },
          { label: "2 Nov", value: 200 },
          { label: "3 Nov", value: 150 },
        ],
        formatValue: (v: number) => `X${v}`,
        ariaLabel: "Revenue",
      }),
    );
    expect(series).toContain("linearGradient");
    expect(series).toContain(" C");
    expect(series).toContain('tabindex="0"');
    expect(series).toContain("2 Nov: X200");
  });
  it("keeps long series out of the tab order (data table stays the path)", () => {
    const points = Array.from({ length: 40 }, (_, index) => ({
      label: `Day ${index + 1}`,
      value: 10 + index,
    }));
    const series = renderToStaticMarkup(
      createElement(SeriesChart, {
        points,
        formatValue: (v: number) => String(v),
        ariaLabel: "Revenue",
      }),
    );
    expect(series).not.toContain('tabindex="0"');
    expect(series).toContain("View chart data as a table");
  });
});

describe("inbuilt daily visitor series (30 days)", () => {
  it("renders one dot per day with first/last labels and a fluid width", () => {
    const points = parseDailyPageViews(
      [
        { visited_on: "2026-11-20", visitor_hash: "aaa" },
        { visited_on: "2026-12-18", visitor_hash: "aaa" },
        { visited_on: "2026-12-18", visitor_hash: "bbb" },
        { visited_on: "2026-12-19", visitor_hash: "aaa" },
        { visited_on: "2026-12-19", visitor_hash: "bbb" },
        { visited_on: "2026-12-19", visitor_hash: "ccc" },
      ],
      "2026-12-19",
    );
    expect(points).toHaveLength(30);
    const series = renderToStaticMarkup(
      createElement(SeriesChart, {
        points: points ?? [],
        formatValue: (v: number) => v.toLocaleString("en-US"),
        ariaLabel: "Daily site visitors, last 30 days",
        emptyMessage: "No visits in the last 30 days.",
        emptyGuidance: "Visits appear here once customers browse the site.",
      }),
    );
    // One plotted dot per day; the 640-wide viewBox scales to the
    // card width (width="100%") instead of overflowing a 390px phone.
    expect(series.match(/<circle/g)?.length).toBe(30);
    expect(series).toContain('viewBox="0 0 640 280"');
    expect(series).toContain('width="100%"');
    expect(series).toContain("Daily site visitors, last 30 days");
    expect(series).toContain("20 Nov");
    expect(series).toContain("19 Dec");
    expect(series).toContain("View chart data as a table");
  });

  it("renders the honest empty state when no visits happened in 30 days", () => {
    const points = parseDailyPageViews([], "2026-12-19");
    const series = renderToStaticMarkup(
      createElement(SeriesChart, {
        points: points ?? [],
        formatValue: (v: number) => String(v),
        ariaLabel: "Daily site visitors, last 30 days",
        emptyMessage: "No visits in the last 30 days.",
        emptyGuidance: "Visits appear here once customers browse the site.",
      }),
    );
    expect(series).toContain("No visits in the last 30 days.");
    expect(series).not.toContain('role="img"');
  });
});
