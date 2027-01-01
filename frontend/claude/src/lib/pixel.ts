/**
 * Meta Pixel event helper for the storefront.
 *
 * Single guard for every fbq call: returns silently when there is no
 * window (server render) or no fbq (no Pixel ID saved, or the Pixel
 * script has not loaded yet). Tracking must never break shopping, so a
 * throwing fbq is also swallowed.
 *
 * The Pixel ID itself is never hardcoded here — it comes from the admin
 * Marketing setting and is loaded by MarketingScripts.
 */
export type PixelEventParams = Record<string, unknown>;

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

export function trackPixelEvent(
  event: string,
  params?: PixelEventParams,
): void {
  if (typeof window === "undefined") return;
  const fbq = window.fbq;
  if (typeof fbq !== "function") return;
  try {
    fbq("track", event, params);
  } catch {
    // Tracking is best-effort: never break the shopper's flow.
  }
}
