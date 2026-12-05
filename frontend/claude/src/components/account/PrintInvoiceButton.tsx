"use client";

import { Download } from "lucide-react";

/** Opens the browser print sheet — "Save as PDF" downloads the invoice. */
export function PrintInvoiceButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-11 items-center gap-2 rounded-control bg-primary px-4 py-2 text-sm font-medium text-white print:hidden"
    >
      <Download className="h-4 w-4" aria-hidden />
      Download invoice
    </button>
  );
}
