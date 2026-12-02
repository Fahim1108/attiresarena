import { z } from "zod";
import { ORDER_STATUSES } from "./constants";

/**
 * Columns the history panel renders: order number + date + status +
 * total + a link (the id). The helper used to select full ORDER_COLUMNS
 * (21 columns x 11 rows, zod-parsed); on the Workers Free 10 ms CPU
 * budget that cost the incomplete detail page its render. Only these
 * five columns are selected now. Client-safe (no server-only imports):
 * the previous-orders loader validates its fetch response against
 * previousOrderRowSchema in the browser.
 */
export const HISTORY_PANEL_COLUMNS = "id,order_number,status,total_minor,placed_at";

export const previousOrderRowSchema = z.object({
  id: z.uuid(),
  order_number: z.number().int().nullable(),
  status: z.enum(ORDER_STATUSES),
  total_minor: z.number().int(),
  placed_at: z.iso.datetime({ offset: true }),
});

export type PreviousOrderRow = z.infer<typeof previousOrderRowSchema>;
