/**
 * Cloudflare Turnstile for checkout order submission.
 *
 * Production is explicit and fail-closed: the public site key falls back to
 * the AttiresArena widget key, a token is always required, and the secret
 * must be present as the Worker secret TURNSTILE_SECRET_KEY. Local/dev and
 * Preview keep working without Turnstile config; verification only switches
 * on there when BOTH a site key and a secret are configured.
 */
export const TURNSTILE_SITE_KEY = "0x4AAAAAAGacObC-B38UUTvz";
export const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export interface TurnstileEnv {
  [key: string]: string | undefined;
  NEXT_PUBLIC_TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

export interface TurnstileConfig {
  required: boolean;
  /** Site key to render in the browser; empty when Turnstile is off. */
  clientSiteKey: string;
  secret: string;
}

export function resolveTurnstileConfig(env: TurnstileEnv, isProduction: boolean): TurnstileConfig {
  const configuredSiteKey = (env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "").trim();
  const secret = (env.TURNSTILE_SECRET_KEY ?? "").trim();
  if (isProduction) {
    return { required: true, clientSiteKey: configuredSiteKey || TURNSTILE_SITE_KEY, secret };
  }
  const required = Boolean(configuredSiteKey && secret);
  return { required, clientSiteKey: required ? configuredSiteKey : "", secret };
}

export type TurnstileVerifyResult =
  | { ok: true }
  | { ok: false; reason: "missing_token" | "missing_secret" | "verification_failed" | "unavailable" };

export const TURNSTILE_ERROR_MESSAGE =
  "নিরাপত্তা যাচাই সম্পন্ন হয়নি। অনুগ্রহ করে যাচাইটি আবার করে অর্ডার করুন। (Security check incomplete — please complete it again and place your order.)";

type FetchFn = typeof fetch;

export async function verifyTurnstileToken(input: {
  token: unknown;
  secret: string;
  remoteIp?: string | null;
  fetchFn?: FetchFn;
}): Promise<TurnstileVerifyResult> {
  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (!token) return { ok: false, reason: "missing_token" };
  if (!input.secret) return { ok: false, reason: "missing_secret" };

  const body = new URLSearchParams({ secret: input.secret, response: token });
  const remoteIp = input.remoteIp?.trim();
  if (remoteIp) body.set("remoteip", remoteIp);

  try {
    const response = await (input.fetchFn ?? fetch)(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return { ok: false, reason: "unavailable" };
    const data: unknown = await response.json().catch(() => null);
    const success =
      data !== null && typeof data === "object" && "success" in data && data.success === true;
    return success ? { ok: true } : { ok: false, reason: "verification_failed" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * Gate used by the order action. When Turnstile is not required
 * (local/dev/Preview without full config) the order proceeds exactly as
 * before; when required, any failure refuses the order before creation.
 */
export async function checkTurnstile(input: {
  config: TurnstileConfig;
  token: unknown;
  remoteIp?: string | null;
  fetchFn?: FetchFn;
}): Promise<TurnstileVerifyResult> {
  if (!input.config.required) return { ok: true };
  return verifyTurnstileToken({
    token: input.token,
    secret: input.config.secret,
    remoteIp: input.remoteIp,
    fetchFn: input.fetchFn,
  });
}
