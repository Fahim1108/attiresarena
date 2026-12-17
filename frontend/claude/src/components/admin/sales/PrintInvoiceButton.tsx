"use client";

import { Download } from "lucide-react";

/**
 * Downloads the invoice as a PDF via the browser print sheet
 * ("Save as PDF") — same pattern as the customer invoice button.
 * Only the OrderInvoice section prints; the rest of the order detail
 * page carries aa-no-print. No PDF library: a real generated PDF
 * would need a new dependency (see B-invoice-notes.md).
 */
export function PrintInvoiceButton() {
  return (
    <button
      type="button"
      className="aa-secondary gap-2 aa-no-print"
      onClick={() => window.print()}
    >
      <Download size={16} strokeWidth={1.6} aria-hidden="true" />
      Download invoice (PDF)
    </button>
  );
}
