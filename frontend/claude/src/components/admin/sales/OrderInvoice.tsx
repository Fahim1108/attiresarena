import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/admin/constants";
import { formatDate, formatMoney, formatOrderNumber, paymentProviderLabel } from "@/lib/admin/format";
import type { OrderItemView, OrderRow } from "@/lib/admin/orders";
import { stripPaymentNoteLine } from "@/lib/manual-payment";
import { InvoiceQrCode } from "./InvoiceQrCode";
import { TrackingBarcode } from "./TrackingBarcode";
import {
  INVOICE_WEBSITE_HOST,
  INVOICE_WEBSITE_URL,
  buildInvoiceQrPayload,
  invoiceItemRows,
  invoiceTotalRows,
  normalizeTrackingCode,
  resolveInvoicePayment,
  type InvoicePaymentSubmission,
} from "./invoice-helpers";

/**
 * Printable invoice sheet: the only section of the order detail page that
 * prints (everything else carries aa-no-print). Presentational only — the
 * page owns data loading; every value here comes from the stored order,
 * its items, the recorded shipment, or the recorded advance payment.
 * No SKUs, no invented rows: the barcode and courier rows appear only
 * when a booking exists, the discount row only when the order has one,
 * and the payment details + "Advance paid" row only when an advance
 * payment was recorded (submission, or the payment line in the order
 * note for older orders). Amount Due is always total minus the
 * credited advance — the payment rows never change it.
 */
export function OrderInvoice({
  invoiceNo,
  order,
  items,
  shipment,
  isSample,
  advanceMinor = 0,
  payment = null,
}: {
  invoiceNo: string;
  order: OrderRow;
  advanceMinor?: number;
  items: readonly OrderItemView[];
  shipment: { tracking_code: string } | null;
  isSample: boolean;
  /** Latest advance-payment submission for the order, or null. */
  payment?: InvoicePaymentSubmission | null;
}) {
  const trackingCode = normalizeTrackingCode(shipment?.tracking_code ?? null);
  const rows = invoiceItemRows(items);
  const totals = invoiceTotalRows({ ...order, advance_minor: advanceMinor });
  const invoicePayment = resolveInvoicePayment(payment, order.note);
  const paymentMethod = PAYMENT_METHOD_LABELS[order.payment_method] ?? order.payment_method;
  const paymentStatus = PAYMENT_STATUS_LABELS[order.payment_status] ?? order.payment_status;
  const address = [order.address_line, order.area, order.district, order.division]
    .filter(Boolean)
    .join(", ");
  // The payment line is shown in the Payment section below; strip it
  // from the customer note so it does not print twice, once raw.
  const customerNote = stripPaymentNoteLine(order.note);

  return (
    <section className="aa-invoice" aria-label={`Invoice ${invoiceNo}`}>
      {isSample ? (
        <p className="aa-invoice-sample" role="status">
          Sample record — layout testing only. Not a real order.
        </p>
      ) : null}

      <div className="aa-invoice-head">
        <div className="aa-invoice-brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- print sheet: plain img keeps the logo in the printed output without optimizer URL params */}
          <img
            src="/brand/logo-maroon.png"
            alt="Attires Arena"
            width={72}
            height={69}
            className="aa-invoice-logo"
          />
          <div>
            <p className="aa-invoice-brand-name">ATTIRES ARENA</p>
            <p className="aa-invoice-brand-sub">Style Elevated</p>
          </div>
        </div>
        <div className="aa-invoice-title-block">
          <h2 className="aa-invoice-title">INVOICE</h2>
          <dl className="aa-invoice-meta">
            <div>
              <dt>Invoice No</dt>
              <dd>{invoiceNo}</dd>
            </div>
            <div>
              <dt>Invoice Date</dt>
              <dd>
                <time dateTime={order.placed_at}>{formatDate(order.placed_at)}</time>
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="aa-invoice-parties">
        <div className="aa-invoice-party">
          <h3 className="aa-invoice-party-title">Bill To</h3>
          <p className="aa-invoice-customer">{order.customer_name}</p>
          <p>Phone: {order.phone}</p>
          {order.email ? <p>Email: {order.email}</p> : null}
          <p>Address: {address}</p>
          {customerNote ? (
            <p className="aa-invoice-note">
              <strong>Note:</strong> {customerNote}
            </p>
          ) : null}
        </div>
        <div className="aa-invoice-party aa-invoice-party--details">
          <h3 className="aa-invoice-party-title">Order Details</h3>
          <dl className="aa-invoice-details">
            <div>
              <dt>Order No</dt>
              <dd>{order.order_number ? formatOrderNumber(order.order_number) : "—"}</dd>
            </div>
            <div>
              <dt>Order Date</dt>
              <dd>
                <time dateTime={order.placed_at}>{formatDate(order.placed_at)}</time>
              </dd>
            </div>
            {invoicePayment ? (
              <>
                <div>
                  <dt>Payment Provider</dt>
                  <dd>{paymentProviderLabel(invoicePayment.provider)}</dd>
                </div>
                <div>
                  <dt>Transaction ID</dt>
                  <dd>{invoicePayment.transactionId}</dd>
                </div>
                <div>
                  <dt>Sender Number</dt>
                  <dd>{invoicePayment.senderNumber}</dd>
                </div>
              </>
            ) : null}
            {trackingCode ? (
              <>
                <div>
                  <dt>Courier</dt>
                  <dd>Steadfast</dd>
                </div>
                <div>
                  <dt>Tracking ID</dt>
                  <dd>{trackingCode}</dd>
                </div>
              </>
            ) : null}
          </dl>
        </div>
      </div>

      <div className="aa-invoice-table-wrap">
        <table className="aa-invoice-table">
          <caption className="sr-only">Ordered items</caption>
          <thead>
            <tr>
              <th scope="col">SL</th>
              <th scope="col">Item Description</th>
              <th scope="col">Size</th>
              <th scope="col">Qty</th>
              <th scope="col">Unit Price</th>
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6}>No items recorded.</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.sl}>
                  <td>{row.sl}</td>
                  <th scope="row">
                    <span className="aa-cell-main">{row.description}</span>
                  </th>
                  <td data-label="Size">
                    {row.size}
                    {row.color.trim() ? (
                      <span className="aa-invoice-color">{row.color}</span>
                    ) : null}
                  </td>
                  <td data-label="Qty">{row.quantity}</td>
                  <td data-label="Unit Price">{formatMoney(row.unitPriceMinor)}</td>
                  <td data-label="Total">{formatMoney(row.lineTotalMinor)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="aa-invoice-bottom">
        <div className="aa-invoice-codes">
          <figure className="aa-invoice-code">
            <InvoiceQrCode
              payload={buildInvoiceQrPayload({
                invoiceNo,
                trackingCode,
                totalMinor: order.total_minor,
              })}
              label={`Order details QR code for invoice ${invoiceNo}`}
            />
            <figcaption className="aa-invoice-caption">Scan to see order details</figcaption>
          </figure>
          {trackingCode ? (
            <div className="aa-invoice-code">
              <p className="aa-invoice-code-label">Courier Tracking Barcode</p>
              <TrackingBarcode trackingCode={trackingCode} />
              <p className="aa-invoice-tracking-number">{trackingCode}</p>
              <p className="aa-invoice-caption">Scan to track the parcel</p>
            </div>
          ) : null}
        </div>
        <dl className="aa-invoice-totals">
          {totals.map((row) => (
            <div key={row.label} className={`aa-invoice-total-row aa-invoice-total-row--${row.kind}`}>
              <dt>{row.label}</dt>
              <dd>
                {row.kind === "discount" || row.kind === "advance"
                  ? `−${formatMoney(row.minor)}`
                  : formatMoney(row.minor)}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <p className="aa-invoice-payment">
        <strong>Payment Method:</strong> {paymentMethod} · {paymentStatus}
      </p>
      {invoicePayment?.source === "note" ? (
        <p className="aa-invoice-note">
          Payment details from the order note — no payment submission on file; advance amount
          not recorded.
        </p>
      ) : null}

      <footer className="aa-invoice-foot">
        <a href={INVOICE_WEBSITE_URL}>{INVOICE_WEBSITE_HOST}</a>
      </footer>

      <p className="aa-invoice-thanks">Thank you for your shopping</p>
    </section>
  );
}
