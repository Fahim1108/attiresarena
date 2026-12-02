import { describe, expect, it, vi } from "vitest";
import {
  checkTurnstile,
  resolveTurnstileConfig,
  TURNSTILE_SITE_KEY,
  verifyTurnstileToken,
} from "../src/lib/checkout/turnstile";

describe("turnstile config", () => {
  it("production always requires Turnstile with the AttiresArena site key fallback", () => {
    expect(resolveTurnstileConfig({}, true)).toEqual({
      required: true,
      clientSiteKey: TURNSTILE_SITE_KEY,
      secret: "",
    });
    expect(
      resolveTurnstileConfig(
        { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" },
        true,
      ),
    ).toEqual({ required: true, clientSiteKey: "site", secret: "secret" });
  });

  it("local/dev without full config keeps checkout unchanged", () => {
    expect(resolveTurnstileConfig({}, false).required).toBe(false);
    expect(resolveTurnstileConfig({ TURNSTILE_SECRET_KEY: "secret" }, false)).toEqual({
      required: false,
      clientSiteKey: "",
      secret: "secret",
    });
    expect(resolveTurnstileConfig({ NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site" }, false).required).toBe(false);
    expect(
      resolveTurnstileConfig(
        { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" },
        false,
      ),
    ).toEqual({ required: true, clientSiteKey: "site", secret: "secret" });
  });
});

describe("turnstile verification", () => {
  it("requires a token and a secret before calling Cloudflare", async () => {
    const fetchFn = vi.fn();
    await expect(verifyTurnstileToken({ token: "", secret: "s", fetchFn })).resolves.toEqual({
      ok: false,
      reason: "missing_token",
    });
    await expect(verifyTurnstileToken({ token: "tok", secret: "", fetchFn })).resolves.toEqual({
      ok: false,
      reason: "missing_secret",
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("posts secret, response and remote IP to siteverify and accepts success", async () => {
    const fetchFn = vi.fn(async () =>
      Response.json({ success: true, hostname: "attiresarena.com" }),
    );
    await expect(
      verifyTurnstileToken({ token: "tok", secret: "s", remoteIp: "203.0.113.7", fetchFn }),
    ).resolves.toEqual({ ok: true });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const body = init.body as URLSearchParams;
    expect(body.get("secret")).toBe("s");
    expect(body.get("response")).toBe("tok");
    expect(body.get("remoteip")).toBe("203.0.113.7");
  });

  it("rejects failed, malformed and unavailable verification", async () => {
    await expect(
      verifyTurnstileToken({
        token: "tok",
        secret: "s",
        fetchFn: async () => Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] }),
      }),
    ).resolves.toEqual({ ok: false, reason: "verification_failed" });
    await expect(
      verifyTurnstileToken({
        token: "tok",
        secret: "s",
        fetchFn: async () => new Response("nope", { status: 502 }),
      }),
    ).resolves.toEqual({ ok: false, reason: "unavailable" });
    await expect(
      verifyTurnstileToken({
        token: "tok",
        secret: "s",
        fetchFn: async () => {
          throw new Error("network");
        },
      }),
    ).resolves.toEqual({ ok: false, reason: "unavailable" });
  });

  it("gate skips verification only when Turnstile is not required", async () => {
    const fetchFn = vi.fn();
    await expect(
      checkTurnstile({
        config: resolveTurnstileConfig({}, false),
        token: undefined,
        fetchFn,
      }),
    ).resolves.toEqual({ ok: true });
    expect(fetchFn).not.toHaveBeenCalled();
    await expect(
      checkTurnstile({
        config: resolveTurnstileConfig({}, true),
        token: undefined,
        fetchFn,
      }),
    ).resolves.toEqual({ ok: false, reason: "missing_token" });
  });
});
