import { creditedAdvanceMinor, remainingDueMinor } from "@/lib/manual-payment";
import type { Order, OrderStatus } from "@/types";
import { CUSTOMER_ORDER_STATUS_LABELS } from "./orders";

/**
 * Customer invoice projection (Fahim, 2026-12-05): a signed-in
 * customer downloads/prints the invoice from their account order
 * page, and it always shows the order's CURRENT delivery status
 * plus paid/due amounts. Paid/due reuse the COD-due logic from
 * manual-payment.ts: a submitted or verified advance is credited
 * against the total (৳500 total, ৳50 advance => ৳450 due), a
 * rejected advance credits nothing.
 */

export interface CustomerInvoicePayment {
  status: string;
  advanceMinor: number;
}

export interface CustomerInvoiceTotals {
  subtotalMinor: number;
  deliveryMinor: number;
  discountMinor: number;
  totalMinor: number;
  /** Advance credited against the total (submitted or verified). */
  paidMinor: number;
  /** Still to collect on delivery. */
  dueMinor: number;
}

const toMinor = (major: number) => Math.round(major * 100);

export function customerInvoiceTotals(
  order: Order,
  payment: CustomerInvoicePayment | null,
): CustomerInvoiceTotals {
  const totalMinor = toMinor(order.summary.total);
  const paidMinor = Math.min(
    creditedAdvanceMinor(payment),
    totalMinor,
  );
  // Cancelled/returned orders collect nothing more; the advance
  // line still shows what was paid so the customer can see it.
  const dueMinor =
    order.status === "cancelled" || order.status === "returned"
      ? 0
      : remainingDueMinor(totalMinor, order.paymentStatus, paidMinor);
  return {
    subtotalMinor: toMinor(order.summary.subtotal),
    deliveryMinor: toMinor(order.summary.deliveryCharge),
    discountMinor: toMinor(order.summary.discount),
    totalMinor,
    paidMinor,
    dueMinor,
  };
}

/** Plain status line for the invoice, per current delivery status. */
export function customerInvoiceStatusNote(status: OrderStatus): string {
  switch (status) {
    case "pending":
      return "Order received — waiting for confirmation.";
    case "confirmed":
      return "Order confirmed — being prepared.";
    case "packed":
      return "Packed — ready for courier pickup.";
    case "shipped":
      return "Shipped — on the way to you.";
    case "out-for-delivery":
      return "Out for delivery — please keep the due amount ready.";
    case "delivered":
      return "Delivered. Thank you for shopping with Attires Arena.";
    case "cancelled":
      return "This order was cancelled. No amount is due.";
    case "returned":
      return "This order was returned. No amount is due.";
  }
}

export function customerInvoiceStatusLabel(status: OrderStatus): string {
  return CUSTOMER_ORDER_STATUS_LABELS[status];
}
