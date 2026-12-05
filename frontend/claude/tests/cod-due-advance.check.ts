import { describe, expect, it } from "vitest";
import { creditedAdvanceMinor, remainingDueMinor } from "../src/lib/manual-payment";
import { buildSteadfastPayload } from "../src/lib/admin/courier";
import { amountDueMinor } from "../src/components/admin/sales/invoice-helpers";
import type { OrderRow } from "../src/lib/admin/orders";

/* Fahim 2026-12-05: total includes delivery charge, customer pays it
   in advance (50 inside Barishal / 140 outside), courier COD and
   amount due = total - advance. AA-10026: 490 total, 140 advance
   submitted but not verified, COD wrongly went out as full 490. */
describe("COD/due = total - advance delivery charge", () => {
  it("500 total, 50 advance => 450 due", () => {
    const advance = creditedAdvanceMinor({ status: "submitted", advanceMinor: 5000 });
    expect(remainingDueMinor(50000, "unpaid", advance)).toBe(45000);
  });
  it("490 total, 140 advance submitted (not verified) => 350 due, COD 350", () => {
    const advance = creditedAdvanceMinor({ status: "submitted", advanceMinor: 14000 });
    expect(advance).toBe(14000);
    expect(remainingDueMinor(49000, "unpaid", advance)).toBe(35000);
    expect(amountDueMinor({ totalMinor: 49000, paymentStatus: "unpaid", advanceMinor: advance })).toBe(35000);
    const order = {
      id: "11111111-1111-4111-8111-111111111111",
      order_number: 10026,
      customer_name: "Test Customer",
      phone: "01700000026",
      email: null,
      division: "Dhaka",
      district: "Dhaka",
      area: "Dhaka Sadar",
      address_line: "Test Address",
      note: null,
      payment_status: "unpaid",
      total_minor: 49000,
    } as OrderRow;
    expect(buildSteadfastPayload(order, [], advance).cod_amount).toBe(350);
  });
  it("verified advance credits the same; rejected or missing credits nothing", () => {
    expect(creditedAdvanceMinor({ status: "verified", advanceMinor: 14000 })).toBe(14000);
    expect(creditedAdvanceMinor({ status: "rejected", advanceMinor: 14000 })).toBe(0);
    expect(creditedAdvanceMinor(null)).toBe(0);
    expect(remainingDueMinor(49000, "unpaid", 0)).toBe(49000);
  });
  it("paid status with advance never zeroes due; manual paid, refunded owe 0", () => {
    expect(remainingDueMinor(50000, "paid", 5000)).toBe(45000);
    expect(remainingDueMinor(50000, "paid", 0)).toBe(0);
    expect(remainingDueMinor(50000, "refunded", 5000)).toBe(0);
  });
});
