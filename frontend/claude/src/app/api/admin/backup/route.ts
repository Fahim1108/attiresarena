import { createClient } from "@supabase/supabase-js";
import { isNextControlFlowError, requireStaff } from "@/lib/admin/authorization";
import { adminConfiguration } from "@/lib/admin/supabase";
import {
  backupErrorLabel,
  isMissingBackupTableError,
  readBackupPageWithRetry,
} from "@/lib/admin/backup-read";

/**
 * Manual owner backup: one JSON file downloaded to the owner's device.
 * Data only — photo files are not included (their storage paths are).
 * Secrets are excluded by table allowlist (no auth, private schema,
 * marketing_secrets or checkout_sessions) and by stripping secret-like
 * keys from every row as a second guard.
 */
export const dynamic = "force-dynamic";

const TABLES = [
  "categories",
  "products",
  "product_variants",
  "product_media",
  "catalogue_terms",
  "product_catalogue_terms",
  "inventory",
  "inventory_movements",
  "orders",
  "order_items",
  "order_shipments",
  "payment_submissions",
  "coupons",
  "coupon_redemptions",
  "profiles",
  "customer_addresses",
  "blocked_customers",
  "store_settings",
  "layout_settings",
  "content_blocks",
  "banners",
  "homepage_widgets",
  "url_redirects",
  "product_reviews",
  "product_review_photos",
  "thrift_intake",
  "user_roles",
  "role_permissions",
  "user_permissions",
] as const;

const SECRET_KEY = /(secret|password|token|api[_-]?key|private[_-]?key)/i;
const PAGE_SIZE = 1000;

function stripSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !SECRET_KEY.test(key))
        .map(([key, item]) => [key, stripSecrets(item)]),
    );
  }
  return value;
}

export async function POST(): Promise<Response> {
  try {
    const session = await requireStaff(["owner"]);
    const config = adminConfiguration();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!config || !serviceKey) {
      return new Response("Backup is not configured on this deployment.", {
        status: 503,
      });
    }
    const db = createClient(config.url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      // Bound each page read so a hung request fails as a retryable
      // transport error instead of hanging the whole backup.
      db: { timeout: 20000 },
    });

    const tables: Record<string, unknown[]> = {};
    const counts: Record<string, number> = {};
    const skippedTables: { table: string; code: string }[] = [];
    for (const table of TABLES) {
      const rows: unknown[] = [];
      let skipped = false;
      for (let from = 0; ; from += PAGE_SIZE) {
        const result = await readBackupPageWithRetry(() =>
          db.from(table).select("*").range(from, from + PAGE_SIZE - 1),
        );
        if (result.error && from === 0 && isMissingBackupTableError(result.error)) {
          // Table not created in this deployment (e.g. customer_addresses
          // migration never applied): record it in the manifest and keep
          // backing up everything else. Permission/other errors still fail.
          console.error("[backup] table missing, skipped", {
            table,
            code: result.error.code || null,
          });
          skippedTables.push({
            table,
            code: backupErrorLabel(result.error, result.status),
          });
          skipped = true;
          break;
        }
        if (result.error) {
          // Table + code + message only: no row data, no secrets.
          console.error("[backup] read failed", {
            table,
            code: result.error.code || null,
            status: result.status ?? null,
            message: result.error.message || null,
          });
          return new Response(
            `Backup failed while reading ${table} (code: ${backupErrorLabel(result.error, result.status)}).`,
            { status: 502 },
          );
        }
        rows.push(...(result.data ?? []));
        if (!result.data || result.data.length < PAGE_SIZE) break;
      }
      if (skipped) continue;
      tables[table] = stripSecrets(rows) as unknown[];
      counts[table] = rows.length;
    }

    const createdAt = new Date();
    await db.from("admin_audit_logs").insert({
      actor_id: session.user.id,
      action: "manual_backup_download",
      target_id: session.user.id,
      changes: { counts, skipped_tables: skippedTables },
    });

    const body = JSON.stringify(
      {
        format: "attiresarena-manual-backup-v1",
        created_at: createdAt.toISOString(),
        note: "Store data only. Photo files are not included; storage paths are in the rows. No passwords, tokens or secrets.",
        counts,
        skipped_tables: skippedTables,
        tables,
      },
    );
    const date = createdAt.toISOString().slice(0, 10);
    return new Response(body, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="attiresarena-backup-${date}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (isNextControlFlowError(error)) throw error;
    console.error("[backup] failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return new Response("Backup could not be created. Try again.", {
      status: 503,
    });
  }
}
