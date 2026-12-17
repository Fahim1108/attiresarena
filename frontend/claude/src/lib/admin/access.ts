import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { adminClient } from "./supabase";
import { rolesSchema, snapshotSchema } from "./validation";

/**
 * Client feedback item 17 (admin speed): the staff session check
 * gates every admin page — the workspace layout awaits it before
 * the shell can stream, and pages call it again for their data
 * client, so a dashboard load used to run it twice (6 sequential
 * Supabase calls: getUser, roles, MFA, twice). Two changes:
 *
 * 1. getUser and the MFA assurance check run in PARALLEL: they are
 *    independent (the assurance level needs no user id). The
 *    redirect ORDER is unchanged — no user, then no roles, then MFA
 *    — so a signed-out or role-less caller still lands on the same
 *    page as before.
 * 2. React cache() dedupes the check per request: the layout's call
 *    and the page's call share one execution (same args). Server
 *    actions get the same dedupe within one invocation.
 */
export const staffSession = cache(async function staffSession(requireMfa = true) {
  const client = await adminClient();
  // Hardened (admin-findings C, 2026-12-17): a transient auth-service
  // failure (network/Supabase blip) used to throw out of this layout
  // gate and 500 every workspace page until reload. Treat it as
  // unauthenticated instead — the sign-in page re-checks the session,
  // so a live session bounces straight back — and log with a stable
  // tag. Watch for [attiresarena:staff-session] in the Worker logs.
  const [userResult, assurance] = await Promise.all([
    client.auth.getUser(),
    client.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]).catch((error: unknown) => {
    console.error(
      "[attiresarena:staff-session] auth check failed:",
      error instanceof Error ? error.message : String(error),
    );
    redirect("/admin/sign-in");
  });
  const {
    data: { user },
    error,
  } = userResult;
  if (error || !user || user.is_anonymous) redirect("/admin/sign-in");
  const roles = await client
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);
  const parsed = rolesSchema.safeParse(roles.data);
  if (roles.error || !parsed.success || parsed.data.length === 0)
    redirect("/admin/sign-in?denied=1");
  if (assurance.error) {
    console.error(
      "[attiresarena:staff-session] MFA assurance check failed:",
      assurance.error.message,
    );
    redirect("/admin/sign-in");
  }
  if (requireMfa && assurance.data.currentLevel !== "aal2")
    redirect("/admin/mfa");
  return {
    client,
    user,
    roles: parsed.data.map((r) => r.role),
    aal: assurance.data.currentLevel,
  };
});
export async function catalogueSnapshot() {
  const session = await staffSession();
  if (
    !session.roles.some((r) =>
      ["owner", "product_manager", "order_manager", "analyst"].includes(r),
    )
  )
    return { session, snapshot: null };
  const result = await session.client.rpc("admin_catalogue_snapshot");
  if (result.error)
    throw new Error(
      "Catalogue unavailable. Check the development admin migration and session.",
    );
  return { session, snapshot: snapshotSchema.parse(result.data) };
}
