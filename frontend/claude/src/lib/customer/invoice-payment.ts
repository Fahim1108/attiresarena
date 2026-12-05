import "server-only";
import { z } from "zod";
import { trackingRpcConfiguration } from "@/lib/checkout/config";
import type { CustomerInvoicePayment } from "./invoice";

/**
 * Advance payment row for ONE order the caller already proved they
 * own (readCustomerOrderByNumber: own-row RLS + explicit user_id).
 * payment_submissions is staff-read only, so this server-only read
 * uses the service configuration — scoped to that single order id,
 * selecting only advance_minor + status (never TxID/sender). Any
 * failure yields null: the invoice then shows no advance credit,
 * never another customer's data.
 */

const paymentRowSchema = z.object({
  advance_minor: z.number().int().nonnegative(),
  status: z.enum(["submitted", "verified", "rejected"]),
});

export async function readOwnOrderAdvance(
  orderId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CustomerInvoicePayment | null> {
  const configuration = trackingRpcConfiguration();
  if (!configuration) return null;
  try {
    const response = await fetchImpl(
      `${configuration.url}/rest/v1/payment_submissions?order_id=eq.${encodeURIComponent(orderId)}&select=advance_minor,status&order=submitted_at.desc&limit=1`,
      {
        headers: {
          apikey: configuration.serviceKey,
          Authorization: `Bearer ${configuration.serviceKey}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!response.ok) return null;
    const rows: unknown = await response.json();
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const parsed = paymentRowSchema.safeParse(rows[0]);
    if (!parsed.success) return null;
    return {
      status: parsed.data.status,
      advanceMinor: parsed.data.advance_minor,
    };
  } catch {
    return null;
  }
}
