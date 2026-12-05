import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PrintInvoiceButton } from "@/components/account/PrintInvoiceButton";
import { formatDateTime, formatPrice } from "@/lib/format";
import {
  customerInvoiceStatusLabel,
  customerInvoiceStatusNote,
  customerInvoiceTotals,
} from "@/lib/customer/invoice";
import { readOwnOrderAdvance } from "@/lib/customer/invoice-payment";
import {
  parseCustomerOrderNumber,
  readCustomerOrderByNumber,
} from "@/lib/customer/orders";
import { customerSession } from "@/lib/customer/session";
import { PRIVATE_PAGE_ROBOTS } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Invoice",
  robots: PRIVATE_PAGE_ROBOTS,
};
export const dynamic = "force-dynamic";

/**
 * Customer invoice (Fahim, 2026-12-05): own orders only — the
 * session + readCustomerOrderByNumber (own-row RLS, explicit
 * user_id) gate this page; guests and other customers get
 * notFound(). Status and paid/due are read fresh on every load,
 * so the downloaded invoice always matches the current delivery
 * status. Print sheet = download (Save as PDF).
 */
export default async function CustomerInvoicePage({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}) {
  const parsed = parseCustomerOrderNumber(
    decodeURIComponent((await params).orderNumber),
  );
  if (parsed === null) notFound();
  const session = await customerSession();
  if (!session) notFound();
  const order = await readCustomerOrderByNumber(
    session.client,
    session.user.id,
    parsed,
    new Map(),
  );
  if (!order) notFound();
  const payment = await readOwnOrderAdvance(order.id);
  const totals = customerInvoiceTotals(order, payment);
  const money = (minor: number) => formatPrice(minor / 100);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/account/orders/${order.orderNumber}`}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm text-ink-muted hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> Order details
        </Link>
        <PrintInvoiceButton />
      </div>

      <section
        aria-label={`Invoice for order AA-${order.orderNumber}`}
        className="rounded-card border border-line bg-white p-5 text-ink sm:p-8 print:border-0 print:p-0"
      >
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div>
            <p className="font-serif text-2xl">Attires Arena</p>
            <p className="text-xs text-ink-muted">www.attiresarena.com</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-semibold">
              Invoice AA-{order.orderNumber}
            </p>
            <p className="text-xs text-ink-muted">
              Placed {formatDateTime(order.placedAt)}
            </p>
          </div>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-4">
          <p className="text-sm">
            <span className="font-semibold">
              {customerInvoiceStatusLabel(order.status)}
            </span>{" "}
            <span className="text-ink-muted">
              — {customerInvoiceStatusNote(order.status)}
            </span>
          </p>
        </div>

        <div className="border-b border-line py-4 text-sm leading-relaxed">
          <p className="font-semibold">{order.shippingAddress.fullName}</p>
          <p className="text-ink-muted">
            {order.shippingAddress.phone}
            <br />
            {order.shippingAddress.addressLine},{" "}
            {order.shippingAddress.area}, {order.shippingAddress.district},{" "}
            {order.shippingAddress.division}
          </p>
        </div>

        <ul className="divide-y divide-line">
          {order.lines.map((line) => (
            <li
              key={line.productId + line.size + line.colorName}
              className="flex items-center justify-between gap-4 py-3 text-sm"
            >
              <span className="min-w-0">
                <span className="block break-words font-medium">
                  {line.name}
                </span>
                <span className="text-xs text-ink-muted">
                  {line.colorName} · {line.size} · Qty {line.quantity} ×{" "}
                  {formatPrice(line.unitPrice)}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">
                {formatPrice(line.unitPrice * line.quantity)}
              </span>
            </li>
          ))}
        </ul>

        <dl className="space-y-1.5 border-t border-line pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-ink-muted">Subtotal</dt>
            <dd className="tabular-nums">{money(totals.subtotalMinor)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-muted">Delivery Fee</dt>
            <dd className="tabular-nums">{money(totals.deliveryMinor)}</dd>
          </div>
          {totals.discountMinor > 0 && (
            <div className="flex justify-between">
              <dt className="text-ink-muted">Discount</dt>
              <dd className="tabular-nums">−{money(totals.discountMinor)}</dd>
            </div>
          )}
          <div className="flex justify-between font-semibold">
            <dt>Total Payable</dt>
            <dd className="tabular-nums">{money(totals.totalMinor)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-muted">Paid (advance)</dt>
            <dd className="tabular-nums">{money(totals.paidMinor)}</dd>
          </div>
          <div className="flex justify-between text-base font-semibold">
            <dt>Amount Due</dt>
            <dd className="tabular-nums">{money(totals.dueMinor)}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
