import Link from "next/link";
import { Download } from "lucide-react";
import { OrderSummary } from "@/components/cart/OrderSummary";
import { SmartImage } from "@/components/ui/SmartImage";
import { formatDateTime, formatPrice } from "@/lib/format";
import type { Order } from "@/types";
import { OrderStatusBadge } from "./OrderStatusBadge";
import { OrderTimeline } from "./OrderTimeline";

export function OrderDetail({ order }: { order: Order }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="break-words font-serif text-3xl text-ink">Order {order.orderNumber}</h2>
          <p className="text-xs text-ink-muted">Placed {formatDateTime(order.placedAt)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OrderStatusBadge status={order.status} />
          <Link
            href={`/account/orders/${order.orderNumber}/invoice`}
            className="inline-flex min-h-11 items-center gap-2 rounded-control border border-line px-3 py-2 text-sm font-medium text-ink hover:text-primary"
          >
            <Download className="h-4 w-4" aria-hidden />
            Download invoice
          </Link>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="rounded-card border border-line p-5" aria-label="Tracking">
          <h3 className="mb-5 text-sm font-semibold uppercase tracking-wider text-ink-muted">Tracking</h3>
          <OrderTimeline events={order.timeline} status={order.status} />
          {order.courier && (
            <p className="mt-6 break-words rounded-control bg-[#F9F8F7] p-3 text-xs text-ink-muted">
              Courier: <span className="text-ink">{order.courier.name}</span> · Tracking code <span className="text-ink">{order.courier.trackingCode}</span>
            </p>
          )}
        </section>
        <div className="space-y-6">
          <section className="rounded-card border border-line p-5" aria-label="Delivery address">
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-ink-muted">Deliver to</h3>
            <p className="break-words text-sm leading-relaxed text-ink">
              {order.shippingAddress.fullName} · {order.shippingAddress.phone}
              <br />
              {order.shippingAddress.addressLine}, {order.shippingAddress.area}, {order.shippingAddress.district}
            </p>
            <p className="mt-3 text-xs text-ink-muted">Payment: {order.paymentMethod === "cod" ? "Cash on Delivery" : "Online"} ({order.paymentStatus})</p>
          </section>
          <section className="rounded-card border border-line p-5">
            <OrderSummary summary={order.summary} title={null} />
          </section>
        </div>
      </div>
      <section className="rounded-card border border-line p-5" aria-label="Items">
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-ink-muted">Items</h3>
        <ul className="divide-y divide-line">
          {order.lines.map((l) => (
            <li key={l.productId + l.size} className="flex items-center gap-4 py-3">
              <span className="relative h-20 w-16 shrink-0 overflow-hidden rounded bg-[#F4F2F0]">
                <SmartImage src={l.image.src} alt="" fill sizes="64px" className="object-cover" />
              </span>
              <span className="min-w-0 flex-1">
                <Link href={`/product/${l.productSlug}`} className="block truncate text-sm text-ink hover:text-primary">
                  {l.name}
                </Link>
                <span className="text-xs text-ink-muted">
                  {l.colorName} · {l.size} · Qty {l.quantity}
                </span>
                {/* Client feedback item 19: review an ordered product
                    from the account. The product page's #reviews section
                    holds the form. Lines without a slug (product left
                    the feed) get no link — there is no page to send
                    the customer to. */}
                {l.productSlug && (
                  <Link href={`/product/${l.productSlug}#reviews`} className="mt-1 block w-fit text-xs font-medium text-primary hover:underline">
                    Write a review
                  </Link>
                )}
              </span>
              <span className="shrink-0 text-sm font-medium tabular-nums">{formatPrice(l.unitPrice * l.quantity)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
