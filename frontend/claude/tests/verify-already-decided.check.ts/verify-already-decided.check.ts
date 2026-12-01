import { describe, expect, it } from "vitest";
import { toActionError } from "../src/lib/admin/authorization";

/**
 * Verify's "already decided" error must reach the admin verbatim.
 * The database raises 'This payment was already decided' (22023,
 * migration 20261121000100) when a submission was decided by an
 * earlier click; before this fix the allowlist in toActionError did
 * not match it, so the admin only ever saw the generic "could not be
 * verified" fallback and could not tell a retry from a real failure.
 */
describe("toActionError — already-decided payment", () => {
  const fallback =
    "The advance payment could not be verified. Check your access and try again.";

  it("surfaces 'This payment was already decided' instead of the generic fallback", () => {
    expect(
      toActionError({ message: "This payment was already decided" }, fallback),
    ).toBe("This payment was already decided");
  });

  it("still falls back for an unknown database message", () => {
    expect(
      toActionError({ message: "something unexpected happened" }, fallback),
    ).toBe(fallback);
  });

  it("still passes through other allowlisted phrases", () => {
    expect(
      toActionError({ message: "Checkout session changed; reload" }, fallback),
    ).toBe("Checkout session changed; reload");
  });
});
