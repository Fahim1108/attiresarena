import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { remainingDueMinor } from "../src/lib/manual-payment";
import { buildSteadfastPayload } from "../src/lib/admin/courier";
import { amountDueMinor, invoiceTotalRows } from "../src/components/admin/sales/invoice-helpers";
import { mergeDbCategories, type CategoryRow } from "../src/lib/store-settings";
import { storeCategories } from "../src/config/catalogue";
import { faqs, policyPages } from "../src/content/policies";
import type { OrderRow } from "../src/lib/admin/orders";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("QA blockers 2026-12-04: COD / amount due", () => {
  it("credits a verified advance against the total (475 - 50 = 425)", () => {
    expect(remainingDueMinor(47500, "paid", 5000)).toBe(42500);
    expect(amountDueMinor({ totalMinor: 47500, paymentStatus: "paid", verifiedAdvanceMinor: 5000 })).toBe(42500);
  });
  it("keeps full total while unpaid with no verified advance", () => {
    expect(remainingDueMinor(47500, "unpaid", 0)).toBe(47500);
  });
  it("manually paid with no advance record owes nothing; refunded owes nothing", () => {
    expect(remainingDueMinor(47500, "paid", 0)).toBe(0);
    expect(remainingDueMinor(47500, "refunded", 5000)).toBe(0);
  });
  it("courier COD amount is the remaining due, not the full total", () => {
    const order = {
      id: "11111111-1111-4111-8111-111111111111",
      order_number: 10022,
      customer_name: "Test QA Courier",
      phone: "01700000002",
      email: null,
      division: "Barishal",
      district: "Barishal",
      area: "Barishal Sadar",
      address_line: "Test Address",
      note: null,
      payment_status: "paid",
      total_minor: 47500,
    } as OrderRow;
    expect(buildSteadfastPayload(order, [], 5000).cod_amount).toBe(425);
    expect(buildSteadfastPayload(order, []).cod_amount).toBe(0);
  });
  it("invoice Amount Due reflects the verified advance", () => {
    const rows = invoiceTotalRows({
      subtotal_minor: 42500,
      delivery_charge_minor: 5000,
      discount_minor: 0,
      total_minor: 47500,
      payment_status: "paid",
      verified_advance_minor: 5000,
    });
    expect(rows.find((r) => r.label === "Amount Due")?.minor).toBe(42500);
  });
});

describe("QA blockers: Pants primary stays top-level", () => {
  const row = (over: Partial<CategoryRow>): CategoryRow => ({
    id: "11111111-1111-4111-8111-111111111111",
    parent_id: null,
    name: "Shirts",
    slug: "shirts",
    published: true,
    description: "",
    image_storage_path: null,
    banner_storage_path: null,
    seo_title: null,
    seo_description: null,
    sort_position: 0,
    ...over,
  });
  it("a stray parent_id on the pants row does not demote it", () => {
    const merged = mergeDbCategories(storeCategories, [
      row({}),
      row({
        id: "33333333-3333-4333-8333-333333333333",
        parent_id: "11111111-1111-4111-8111-111111111111",
        name: "denim pants",
        slug: "pants",
        sort_position: 1,
      }),
    ]);
    const pants = merged.find((c) => c.slug === "pants");
    expect(pants).toBeDefined();
    expect(pants?.parentId ?? null).toBeNull();
  });
});

describe("QA blockers: content / footer / size guide / SEO", () => {
  it("FAQ and Terms describe advance bKash/Nagad + COD, no stale text", () => {
    const text = JSON.stringify(faqs) + JSON.stringify(policyPages.terms);
    expect(text).not.toContain("coming soon");
    expect(text).not.toContain("450 to");
    expect(text).toContain("bKash or Nagad");
  });
  it("footer hides unconfigured social icons", () => {
    const footer = read("src/components/layout/Footer.tsx");
    expect(footer).not.toContain("link not configured");
    expect(footer).toContain("configuredUrl(s.href) !== null");
  });
  it("size-guide page exists and is in the sitemap entries", () => {
    expect(existsSync(join(root, "src/app/(store)/size-guide/page.tsx"))).toBe(true);
    expect(read("src/lib/seo.ts")).toContain('url("/size-guide")');
  });
  it("shop and product default titles carry the thrift-shirt keyword", () => {
    expect(read("src/app/(store)/shop/page.tsx")).toContain("Shop Thrift Shirts in Bangladesh");
    expect(read("src/app/(store)/product/[slug]/page.tsx")).toContain("Thrift Shirt in Bangladesh");
  });
});
