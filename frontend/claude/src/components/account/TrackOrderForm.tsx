"use client";

import { PackageSearch } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Field";
import { formatDate, formatPrice } from "@/lib/format";
import { isValidBdPhone } from "@/lib/validation";
import { getOrderByNumberAction, getOrdersByPhoneAction } from "@/services/actions";
import type { Order } from "@/types";
import { OrderStatusBadge } from "./OrderStatusBadge";
import { OrderTimeline } from "./OrderTimeline";

/**
 * Order-number shape, mirroring the server's parseCustomerOrderNumber
 * (lib/customer/orders.ts): an optional AA- prefix and exactly 5
 * digits in the 10000-99999 range. The server is the gate; this only
 * gives instant feedback before the lookup.
 */
function isOrderNumberShape(value: string): boolean {
  const match = /^(?:aa-?)?(\d{5})$/i.exec(value.trim());
  if (!match?.[1]) return false;
  const number = Number(match[1]);
  return number >= 10000 && number <= 99999;
}

export function TrackOrderForm() {
  const [orderNumber, setOrderNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [orderError, setOrderError] = useState<string>();
  const [phoneError, setPhoneError] = useState<string>();
  const [lookupError, setLookupError] = useState<string>();
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [orders, setOrders] = useState<Order[] | undefined>(undefined);
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const focusFirstError = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());
  return (
    <div className="space-y-6">
      <form
        noValidate
        className="grid gap-4 rounded-card border border-line p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-start sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          if (!phone.trim()) {
            setPhoneError("Enter the phone number from your order");
            return focusFirstError("track-phone");
          }
          if (!isValidBdPhone(phone)) {
            setPhoneError("Enter a valid phone number, e.g. 01XXXXXXXXX");
            return focusFirstError("track-phone");
          }
          if (orderNumber.trim() && !isOrderNumberShape(orderNumber)) {
            setOrderError("Enter a valid order number, e.g. AA-10004");
            return focusFirstError("track-orderNumber");
          }
          setOrderError(undefined);
          setPhoneError(undefined);
          setLookupError(undefined);
          setOrder(undefined);
          setOrders(undefined);
          setSelectedOrderNumber(null);
          start(async () => {
            try {
              if (orderNumber.trim()) {
                setOrder(await getOrderByNumberAction(orderNumber, phone));
              } else {
                setOrders(await getOrdersByPhoneAction(phone));
              }
            } catch {
              setLookupError("Tracking is unavailable. Please try again.");
            }
          });
        }}
      >
        <Input id="track-orderNumber" name="order-number" label="Order Number" hint="Optional — leave blank to see all orders for this phone number" autoComplete="off" spellCheck={false} placeholder="AA-10004" value={orderNumber} onChange={(e) => { setOrderNumber(e.target.value); setOrderError(undefined); }} error={orderError} />
        <Input id="track-phone" name="tel" label="Phone Number" type="tel" autoComplete="tel" placeholder="01XXXXXXXXX" value={phone} onChange={(e) => { setPhone(e.target.value); setPhoneError(undefined); }} error={phoneError} required />
        <Button type="submit" size="md" loading={pending} className="sm:mt-[22px]">
          Track
        </Button>
      </form>
      {lookupError && <p className="text-sm text-danger" role="alert">{lookupError}</p>}
      {order === null && <EmptyState icon={<PackageSearch className="h-7 w-7" />} title="Order not found" description="Check the order number and phone number from your confirmation SMS and try again." />}
      {order && (
        <section className="rounded-card border border-line p-5 sm:p-6" aria-live="polite">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
            <h2 className="break-words font-serif text-2xl text-ink">{order.orderNumber}</h2>
            <OrderStatusBadge status={order.status} />
          </div>
          <OrderTimeline events={order.timeline} status={order.status} />
        </section>
      )}
      {orders !== undefined && orders.length === 0 && <EmptyState icon={<PackageSearch className="h-7 w-7" />} title="No orders found" description="No orders were placed with this phone number. Check the number and try again." />}
      {orders !== undefined && orders.length > 0 && (
        <section className="space-y-4" aria-live="polite">
          <h2 className="font-serif text-2xl text-ink">Your orders ({orders.length})</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line">
            {orders.map((listed) => {
              const selected = selectedOrderNumber === listed.orderNumber;
              return (
                <li key={listed.orderNumber}>
                  <button
                    type="button"
                    aria-expanded={selected}
                    onClick={() => setSelectedOrderNumber(selected ? null : listed.orderNumber)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 p-4 text-left transition-colors hover:bg-ink/[0.02]"
                  >
                    <span className="min-w-0">
                      <span className="block break-words font-medium text-ink">Order {listed.orderNumber}</span>
                      <span className="block text-xs text-ink-muted">{formatDate(listed.placedAt)} · {formatPrice(listed.summary.total)}</span>
                    </span>
                    <OrderStatusBadge status={listed.status} />
                  </button>
                  {selected && (
                    <div className="border-t border-line p-5 sm:p-6">
                      <OrderTimeline events={listed.timeline} status={listed.status} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
