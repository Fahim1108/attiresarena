/**
 * Meta Pixel event helper for the storefront.
 *
 * Single guard for every fbq call: returns silently when there is no
 * window (server render). Tracking must never break shopping, so a
 * throwing fbq is also swallowed.
 *
 * Why the queue exists (bug found 2027-01-01): the pixel base code loads
 * with `strategy="afterInteractive"`, so `window.fbq` is only defined
 * once that script runs after hydration — but the product page fires
 * ViewContent from a `useEffect` on mount, and a shopper can tap Add to
 * Cart within a second of the page loading. Both fired before fbq
 * existed, `trackPixelEvent` silently dropped them, and they never
 * retried — so Meta saw PageView and InitiateCheckout (both fire later
 * or from inside the snippet itself) but ViewContent/AddToCart stayed 0.
 * Events fired while fbq is missing are therefore queued and flushed as
 * soon as fbq appears (polled for up to 10s, then dropped — never fired
 * late, and never kept past a page the shopper already left).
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

interface QueuedPixelEvent {
  event: string;
  params?: PixelEventParams;
}

/** How long to wait for the pixel script after an early event, in ms. */
const FBQ_WAIT_MS = 10_000;
/** How often to check whether fbq has appeared, in ms. */
const FBQ_POLL_MS = 200;

let queuedEvents: QueuedPixelEvent[] = [];
let waitingForFbq = false;

function flushQueuedEvents(): void {
  if (typeof window === "undefined") return;
  const fbq = window.fbq;
  if (typeof fbq !== "function") return;
  const pending = queuedEvents;
  queuedEvents = [];
  for (const { event, params } of pending) {
    try {
      fbq("track", event, params);
    } catch {
      // Tracking is best-effort: never break the shopper's flow.
    }
  }
}

function waitForFbq(): void {
  if (waitingForFbq) return;
  waitingForFbq = true;
  const started = Date.now();
  const timer = setInterval(() => {
    if (typeof window !== "undefined" && typeof window.fbq === "function") {
      clearInterval(timer);
      waitingForFbq = false;
      flushQueuedEvents();
      return;
    }
    if (Date.now() - started > FBQ_WAIT_MS) {
      clearInterval(timer);
      waitingForFbq = false;
      // The pixel never loaded (blocked or failed): drop the queued
      // events instead of firing them minutes late.
      queuedEvents = [];
    }
  }, FBQ_POLL_MS);
}

export function trackPixelEvent(
  event: string,
  params?: PixelEventParams,
): void {
  if (typeof window === "undefined") return;
  const fbq = window.fbq;
  if (typeof fbq === "function") {
    try {
      fbq("track", event, params);
    } catch {
      // Tracking is best-effort: never break the shopper's flow.
    }
    return;
  }
  // The pixel script has not run yet: queue the event and flush it as
  // soon as fbq appears.
  queuedEvents.push({ event, params });
  waitForFbq();
}
