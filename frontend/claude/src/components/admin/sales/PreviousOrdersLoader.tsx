"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { previousOrderRowSchema } from "@/lib/admin/history-rows";
import { CustomerOrderHistoryPanel } from "@/components/admin/sales/CustomerOrderHistoryPanel";

const historyResponseSchema = z.object({
  phone: z.string().nullable(),
  orders: previousOrderRowSchema.array(),
  truncated: z.boolean(),
  unavailable: z.boolean(),
});

type HistoryResponse = z.infer<typeof historyResponseSchema>;

/**
 * Previous orders for one incomplete checkout, loaded after the page
 * renders. The detail page's server render 1102'd with the history
 * read in it (Workers Free 10 ms CPU); this fetch runs in the route
 * handler's own Worker invocation with its own budget. Loading and
 * failure states say so honestly — a failed load never pretends there
 * are no previous orders.
 */
export function PreviousOrdersLoader({ sessionId }: { sessionId: string }) {
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(
          `/api/admin/incomplete/${encodeURIComponent(sessionId)}/previous-orders`,
          { cache: "no-store" },
        );
        if (!response.ok) throw new Error("Previous orders request failed.");
        const parsed = historyResponseSchema.safeParse(await response.json());
        if (!parsed.success) throw new Error("Previous orders response was unreadable.");
        if (!cancelled) setHistory(parsed.data);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (failed) {
    return <p>Previous orders could not be loaded. Try again later.</p>;
  }
  if (!history) {
    return <p>Loading previous orders…</p>;
  }
  return (
    <CustomerOrderHistoryPanel
      orders={history.orders}
      phone={history.phone}
      truncated={history.truncated}
      unavailable={history.unavailable}
    />
  );
}
