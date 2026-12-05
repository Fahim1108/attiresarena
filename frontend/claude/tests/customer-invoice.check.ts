import { describe, expect, it } from "vitest";
import {
  customerInvoiceStatusLabel,
  customerInvoiceStatusNote,
  customerInvoiceTotals,
} from "../src/lib/customer/invoice";
import type { Order } from "../src/types";

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    orderNumber: "10026",
    placedAt: "2026-12-04T17:52:00.000Z",
    status: "pending",
    paymentMethod: "cod",
    paymentStatus: "unpaid",
    lines: [],
    summary: {
      itemCount: 1,
      subtotal: 350,
      discount: 0,
      deliveryCharge: 140,
      total: 490,
    },
    shippingAddress: {
      label: "",
      fullName: "Test",
      phone: "01700000000",
      division: "Dhaka",
      district: "Dhaka",
      area: "Bangshal",
      addressLine: "Test",
    },
    timeline: [],
    ...overrides,
  };
}

describe("customer invoice totals", () => {
  it("credits a submitted advance against the due amount", () => {
    const totals = customerInvoiceTotals(order(), {
      status: "submitted",
      advanceMinor: 14000,
    });
    expect(totals.paidMinor).toBe(14000);
    expect(totals.dueMinor).toBe(35000);
  });

  it("credits a verified advance the same way", () => {
    const totals = customerInvoiceTotals(
      order({ paymentStatus: "paid", status: "confirmed" }),
      { status: "verified", advanceMinor: 14000 },
    );
    expect(totals.dueMinor).toBe(35000);
  });

  it("credits nothing for a rejected advance", () => {
    const totals = customerInvoiceTotals(order(), {
      status: "rejected",
      advanceMinor: 14000,
    });
    expect(totals.paidMinor).toBe(0);
    expect(totals.dueMinor).toBe(49000);
  });

  it("shows no due amount on cancelled orders", () => {
    const totals = customerInvoiceTotals(order({ status: "cancelled" }), {
      status: "submitted",
      advanceMinor: 14000,
    });
    expect(totals.paidMinor).toBe(14000);
    expect(totals.dueMinor).toBe(0);
  });
});

describe("customer invoice status", () => {
  it("labels and notes follow the current delivery status", () => {
    expect(customerInvoiceStatusLabel("out-for-delivery")).toBe(
      "Out for delivery",
    );
    expect(customerInvoiceStatusNote("delivered")).toContain("Delivered");
    expect(customerInvoiceStatusNote("cancelled")).toContain("cancelled");
  });
});
