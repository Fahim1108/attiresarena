import { afterEach, describe, expect, it, vi} from "vitest";
import { trackPixelEvent} from "../src/lib/pixel";

// These tests run in the node environment (no jsdom in this repo), so
// window is stubbed with vi.stubGlobal instead of a real DOM.
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("trackPixelEvent guard (pixel wiring 2027-01-01)", () => {
  it("does nothing — and does not throw — when window/fbq is absent (no Pixel ID saved)", () => {
    expect(() =>
      trackPixelEvent("ViewContent", { content_ids: ["p1"]}),
).not.toThrow();
});

  it("calls fbq('track', event, params) when fbq is present", () => {
    const fbq = vi.fn();
    vi.stubGlobal("window", { fbq});
    trackPixelEvent("AddToCart", {
      content_ids: ["p1"],
      content_type: "product",
      value: 350,
      currency: "BDT",
});
    expect(fbq).toHaveBeenCalledTimes(1);
    expect(fbq).toHaveBeenCalledWith("track", "AddToCart", {
      content_ids: ["p1"],
      content_type: "product",
      value: 350,
      currency: "BDT",
});
});

  it("does not throw when fbq itself throws", () => {
    vi.stubGlobal("window", {
      fbq: () => {
        throw new Error("fbq failed");
},
});
    expect(() => trackPixelEvent("Purchase", { value: 500})).not.toThrow();
});

  it("fires without params", () => {
    const fbq = vi.fn();
    vi.stubGlobal("window", { fbq});
    trackPixelEvent("PageView");
    expect(fbq).toHaveBeenCalledWith("track", "PageView", undefined);
});
});

describe("trackPixelEvent queue (ViewContent/AddToCart race, 2027-01-01)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function freshTrackPixelEvent() {
    const mod = await import("../src/lib/pixel");
    return mod.trackPixelEvent;
  }

  it("queues an event fired before fbq exists and flushes it once fbq appears", async () => {
    vi.useFakeTimers();
    const win: { fbq?: (...args: unknown[]) => void } = {};
    vi.stubGlobal("window", win);
    const track = await freshTrackPixelEvent();
    track("ViewContent", { content_ids: ["p1"] });
    // Nothing to call yet — but also no throw, and no lost event.
    const fbq = vi.fn();
    win.fbq = fbq;
    vi.advanceTimersByTime(200);
    expect(fbq).toHaveBeenCalledTimes(1);
    expect(fbq).toHaveBeenCalledWith("track", "ViewContent", {
      content_ids: ["p1"],
    });
  });

  it("flushes several queued events in the order they fired", async () => {
    vi.useFakeTimers();
    const win: { fbq?: (...args: unknown[]) => void } = {};
    vi.stubGlobal("window", win);
    const track = await freshTrackPixelEvent();
    track("ViewContent", { content_ids: ["p1"] });
    track("AddToCart", { content_ids: ["p1"], value: 350 });
    const fbq = vi.fn();
    win.fbq = fbq;
    vi.advanceTimersByTime(600);
    expect(fbq).toHaveBeenCalledTimes(2);
    expect(fbq).toHaveBeenNthCalledWith(1, "track", "ViewContent", {
      content_ids: ["p1"],
    });
    expect(fbq).toHaveBeenNthCalledWith(2, "track", "AddToCart", {
      content_ids: ["p1"],
      value: 350,
    });
  });

  it("drops queued events when fbq never appears within 10s", async () => {
    vi.useFakeTimers();
    const win: { fbq?: (...args: unknown[]) => void } = {};
    vi.stubGlobal("window", win);
    const track = await freshTrackPixelEvent();
    track("ViewContent", { content_ids: ["p1"] });
    vi.advanceTimersByTime(11_000);
    // fbq shows up too late: the stale event must not fire now.
    const fbq = vi.fn();
    win.fbq = fbq;
    vi.advanceTimersByTime(1_000);
    expect(fbq).not.toHaveBeenCalled();
  });
});
