import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { staffSession } from "./access";
import { COST_VIEWING_ROLES } from "./constants";
import type { StaffRole } from "./constants";

export type StaffSession = Awaited<ReturnType<typeof staffSession>>;

/**
 * Require a signed-in staff session (MFA AAL2 enforced by staffSession) whose
 * roles intersect `allowed`. Redirects to the staff sign-in page otherwise.
 * Every new admin page and Server Action must go through this helper (or
 * staffSession directly) — never trust a role passed from the client.
 */
export async function requireStaff(
  allowed?: readonly StaffRole[],
): Promise<StaffSession> {
  const session = await staffSession();
  if (allowed && allowed.length > 0) {
    const ok = session.roles.some((role) =>
      (allowed as readonly string[]).includes(role),
    );
    if (!ok) redirect("/admin/sign-in?denied=1");
  }
  return session;
}

export function hasAnyRole(
  session: Pick<StaffSession, "roles">,
  allowed: readonly string[],
): boolean {
  return session.roles.some((role) => allowed.includes(role));
}

export function isOwner(session: Pick<StaffSession, "roles">): boolean {
  return session.roles.includes("owner");
}

/**
 * Whether the session may view product cost prices. Moderators and editors
 * must never see costs; only owner, admin and product_manager roles may.
 *
 * This is a role-based forward path for loaders: the authoritative check is
 * the database `costs.read` permission (private.has_permission, extended by
 * migration 010 to include per-user grants). A session whose roles are
 * outside COST_VIEWING_ROLES but who holds a per-user costs.read grant is
 * rare by design (grants are owner-managed) and stays hidden from costs by
 * this role-only helper; loaders that need exactness must call the
 * `admin_can_view_product_costs` RPC instead of this helper.
 * Costs are served only via the `admin_variant_costs` RPC behind this
 * role gate: direct reads of product_variants can no longer return
 * cost_price_minor (the column-list grant in migration 20261117000200
 * excludes it; a direct cost select fails with 42501). Never SELECT
 * the cost column from product_variants directly.
 */
export function canViewProductCosts(
  session: Pick<StaffSession, "roles">,
): boolean {
  return session.roles.some((role) =>
    (COST_VIEWING_ROLES as readonly string[]).includes(role),
  );
}

/** Result shape for admin Server Actions: never throw user-facing errors. */
export type AdminActionResult =
  | { ok: true; message: string }
  | { ok: false; error: string; section?: string };

export function actionOk(message: string): AdminActionResult {
  return { ok: true, message };
}

export function actionError(error: string): AdminActionResult {
  return { ok: false, error };
}

/** Map a Supabase/PostgREST error to a safe user-facing message. */
export function toActionError(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === "string" && message.trim()) {
      // Database exceptions raised by the admin RPCs carry safe messages.
      if (
        /reload|not available|not authorized|permission|MFA|Invalid|not found|insufficient|duplicate|already exists|already decided|required|cannot be deleted|linked to an order/i.test(
          message,
        )
      ) {
        return message;
      }
    }
  }
  return fallback;
}

/**
 * Next.js control-flow throws: redirect() throws with digest
 * NEXT_REDIRECT, notFound() with NEXT_NOT_FOUND. They are not errors:
 * auth redirects and 404s must propagate untouched, or sign-in flows
 * break. Only these two digests count — any other NEXT_* throw is an
 * unexpected error and becomes the fallback instead.
 */
export function isNextControlFlowError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const digest = (error as { digest?: unknown }).digest;
  return digest === "NEXT_REDIRECT" || digest === "NEXT_NOT_FOUND";
}

/**
 * Safety net for admin Server Actions (Workers Free gives 10 ms CPU per
 * request; a cold-isolate action POST can be killed at the edge, and a
 * transient Supabase Auth assurance failure throws in staffSession).
 * An unexpected throw becomes the caller's fallback value instead of
 * the admin error boundary. Control-flow throws still propagate.
 * The fallback must describe the failure honestly: for a single-RPC
 * action it can say the change could not be made (a throw can only
 * happen before the write, once revalidation is best-effort — see
 * safeRevalidatePath); for multi-step actions use a fallback that
 * admits partial progress may have happened.
 */
export async function runAdminAction<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isNextControlFlowError(error)) throw error;
    return fallback;
  }
}

/**
 * Best-effort revalidation after a mutation already committed: a
 * failure here must not report the change as failed (and must not
 * throw into the error boundary). The page refreshes on the next
 * navigation instead.
 */
export function safeRevalidatePath(path: string): void {
  try {
    revalidatePath(path);
  } catch {
    // Mutation already committed; stale list refreshes on next navigation.
  }
}
