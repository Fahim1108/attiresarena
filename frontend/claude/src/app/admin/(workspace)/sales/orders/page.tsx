import Link from "next/link";
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from "@/lib/admin/constants";
import {
  isSteadfastConfigured,
  readShipmentsForOrders,
  sendOrderToCourier,
  toShipmentSummary,
  type ShipmentSummary,
} from "@/lib/admin/courier";
import { formatDateTime, formatMoney, formatOrderNumber } from "@/lib/admin/format";
import {
  bulkTransitionOrders,
  exportOrdersCsv,
  orderFilters,
  previewStaleOrderSweep,
  readOrders,
  runStaleOrderSweep,
  setPaymentStatus,
  transitionOrder,
} from "@/lib/admin/orders";
import { resolveDisplayData } from "@/lib/admin/sample-data";
import { SAMPLE_ORDERS } from "@/lib/admin/sample-sales";
import { Pagination, hrefWithParams, Notice } from "@/components/admin/ui";
import { SampleBadge } from "@/components/admin/SampleBadge";
import { OrdersTable } from "@/components/admin/sales/OrdersTable";
import { SalesNav } from "@/components/admin/sales/SalesNav";
import { StaleOrdersSweepPanel } from "@/components/admin/sales/StaleOrdersSweepPanel";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/design-system/Card";
import { PageHeader } from "@/components/design-system/PageHeader";
import { StatusBadge } from "@/components/design-system/StatusBadge";

export const metadata = { title: "Orders" };

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const result = await readOrders(params);
  const filters = result?.filters ?? orderFilters(params);
  // Null means unavailable: show labeled sample rows with no actions.
  // A live empty list stays an honest empty state inside OrdersTable.
  const { items: orders, isSample } = resolveDisplayData(
    result?.orders ?? null,
    SAMPLE_ORDERS,
  );
  const count = result?.count ?? orders.length;
  const narrowed = result?.narrowed ?? false;
  const totalPages = Math.max(1, Math.ceil(count / filters.pageSize));
  // Shipment state for the expanded cards (live data only; samples never
  // book). A failed read degrades to an honest per-card notice.
  const shipmentsResult = isSample
    ? null
    : await readShipmentsForOrders(orders.map((order) => order.id));
  const shipments: Record<string, ShipmentSummary> = {};
  if (shipmentsResult) {
    for (const [orderId, row] of shipmentsResult) {
      shipments[orderId] = toShipmentSummary(row);
    }
  }
  const shipmentsUnavailable = !isSample && shipmentsResult === null;
  const courierConfigured = isSteadfastConfigured();

  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds aa-orders-v2">
      <div className="space-y-6">
        <PageHeader
          title="Orders"
          description="Cash-on-delivery orders placed through checkout. Status changes follow the fixed order workflow and update stock where the rules require it."
        >
          <p className="text-[13px] font-medium text-admin-text-secondary">
            Sales
          </p>
        </PageHeader>
        <SalesNav current="orders" />

        {!isSample ? (
          <nav aria-label="Filter orders by status" className="flex flex-wrap gap-2">
            {[
              { value: "", label: "All" },
              ...ORDER_STATUSES.map((status) => ({
                value: status,
                label: ORDER_STATUS_LABELS[status],
              })),
            ].map((option) => {
              const active = filters.status === option.value;
              return (
                <Link
                  key={option.value || "all"}
                  href={hrefWithParams("/admin/sales/orders", params, {
                    status: option.value,
                    page: "1",
                  })}
                  aria-current={active ? "true" : undefined}
                  className={`inline-flex min-h-[44px] items-center rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-admin-primary ${
                    active
                      ? "border-admin-primary bg-admin-primary text-white"
                      : "border-admin-border bg-admin-card text-admin-primary hover:bg-admin-soft-bg"
                  }`}
                >
                  {option.label}
                </Link>
              );
            })}
          </nav>
        ) : null}

        {isSample ? (
          <div
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-admin-card border border-admin-border border-l-4 border-l-admin-primary bg-admin-soft-bg px-4 py-3 text-sm leading-6 text-admin-text"
            role="status"
          >
            <SampleBadge />
            <span>
              Live order data is unavailable — the orders data could not be read.
              These sample rows are for testing the layout only. No changes can
              be made, and no sample data is saved.
            </span>
          </div>
        ) : null}

        {!isSample ? (
          <Card>
            <CardContent>
              <form className="aa-toolbar" action="/admin/sales/orders" method="get">
                <div className="aa-field aa-field--grow">
                  <label htmlFor="orders-q">Search order number, name or phone</label>
                  <input id="orders-q" name="q" type="search" maxLength={120} defaultValue={filters.q} />
                </div>
                <div className="aa-field">
                  <label htmlFor="orders-status">Status</label>
                  <select id="orders-status" name="status" defaultValue={filters.status}>
                    <option value="">All statuses</option>
                    {ORDER_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {ORDER_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="aa-field">
                  <label htmlFor="orders-payment">Payment status</label>
                  <select id="orders-payment" name="payment" defaultValue={filters.payment}>
                    <option value="">All payment statuses</option>
                    <option value="unpaid">Unpaid</option>
                    <option value="paid">Paid</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </div>
                <div className="aa-field">
                  <label htmlFor="orders-from">Placed from</label>
                  <input id="orders-from" name="from" type="date" defaultValue={filters.from} />
                </div>
                <div className="aa-field">
                  <label htmlFor="orders-to">Placed to</label>
                  <input id="orders-to" name="to" type="date" defaultValue={filters.to} />
                </div>
                <div className="aa-field">
                  <label htmlFor="orders-verify">
                    <input
                      id="orders-verify"
                      name="verify"
                      type="checkbox"
                      value="awaiting"
                      defaultChecked={filters.verify === "awaiting"}
                    />
                    Awaiting payment verification only
                  </label>
                </div>
                <div className="aa-field">
                  <label htmlFor="orders-sort">Sort</label>
                  <select id="orders-sort" name="sort" defaultValue={filters.sort}>
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                    <option value="total-desc">Total: high to low</option>
                    <option value="total-asc">Total: low to high</option>
                  </select>
                </div>
                <div className="aa-field">
                  <label htmlFor="orders-size">Per page</label>
                  <select id="orders-size" name="pageSize" defaultValue={String(filters.pageSize)}>
                    <option value="25">25</option>
                    <option value="50">50</option>
                    <option value="100">100</option>
                  </select>
                </div>
                <button type="submit" className="aa-button">
                  Apply filters
                </button>
                <Link className="aa-secondary" href="/admin/sales/orders">
                  Clear
                </Link>
              </form>
            </CardContent>
          </Card>
        ) : null}

        {narrowed ? (
          <Notice kind="warning">
            Search matched more than 150 orders. Only the first 150 are shown — narrow the search
            to see the rest.
          </Notice>
        ) : null}
        <p role="status" className="aa-orders-count">
          {isSample ? (
            <>
              {orders.length} sample order{orders.length === 1 ? "" : "s"} shown
            </>
          ) : (
            <>
              {count} order{count === 1 ? "" : "s"} · Page {filters.page} of {totalPages}
            </>
          )}
        </p>

        {!isSample ? (
          <Card>
            <CardHeader>
              <CardTitle headingLevel="h2">Unverified orders older than 3 hours</CardTitle>
              <CardDescription>
                Pending orders hold their stock until verified. Reviewing them cancels the stale ones and restocks their items — orders already sent to the courier are always skipped.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <StaleOrdersSweepPanel
                previewAction={previewStaleOrderSweep}
                runAction={runStaleOrderSweep}
              />
            </CardContent>
          </Card>
        ) : null}

        {isSample ? (
          <Card>
            <CardContent>
              <div className="aa-table-scroll">
                <table className="aa-table">
                  <thead>
                    <tr>
                      <th scope="col">Order</th>
                      <th scope="col">Customer</th>
                      <th scope="col">Status</th>
                      <th scope="col">Payment</th>
                      <th scope="col">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => (
                      <tr key={order.id}>
                        <td data-label="Order">
                          <span className="aa-cell-main">
                            {formatOrderNumber(order.order_number)}
                          </span>
                          <span className="aa-cell-sub">{formatDateTime(order.placed_at)}</span>
                        </td>
                        <td data-label="Customer">
                          <span className="aa-cell-main">{order.customer_name}</span>
                          <span className="aa-cell-sub">{order.phone}</span>
                        </td>
                        <td data-label="Status">
                          <StatusBadge status={order.status} />
                        </td>
                        <td data-label="Payment">{PAYMENT_STATUS_LABELS[order.payment_status] ?? order.payment_status}</td>
                        <td data-label="Total" className="admin-ds-numeric">{formatMoney(order.total_minor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        ) : (
          <OrdersTable
            rows={orders.map((order) => {
              const payment = result?.payments?.get(order.id) ?? null;
              const cover = result?.covers?.get(order.id) ?? null;
              return {
                id: order.id,
                order_number: order.order_number,
                customer_name: order.customer_name,
                phone: order.phone,
                status: order.status,
                payment_status: order.payment_status,
                total_minor: order.total_minor,
                placed_at: order.placed_at,
                updated_at: order.updated_at,
                payment: payment
                  ? {
                      provider: payment.provider,
                      transaction_id: payment.transaction_id,
                      sender_number: payment.sender_number,
                      advance_minor: payment.advance_minor,
                      status: payment.status,
                    }
                  : null,
                coverUrl: cover?.url ?? null,
                coverAlt: cover?.alt ?? order.customer_name,
              };
            })}
            exportFilters={{
              q: filters.q,
              status: filters.status,
              payment: filters.payment,
              verify: filters.verify,
              from: filters.from,
              to: filters.to,
              sort: filters.sort,
            }}
            bulkAction={bulkTransitionOrders}
            exportAction={exportOrdersCsv}
            statusAction={transitionOrder}
            paymentAction={setPaymentStatus}
            courierAction={sendOrderToCourier}
            shipments={shipments}
            shipmentsUnavailable={shipmentsUnavailable}
            courierConfigured={courierConfigured}
          />
        )}

        {!isSample ? (
          <Pagination
            page={filters.page}
            totalPages={totalPages}
            hrefFor={(page) => hrefWithParams("/admin/sales/orders", params, { page: String(page) })}
          />
        ) : null}
      </div>
    </main>
  );
}
