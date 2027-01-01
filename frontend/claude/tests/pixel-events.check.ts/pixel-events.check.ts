import { afterEach, describe, expect, it, vi } from "vitest";
import { trackPixelEvent } from "../src/lib/pixel";

// These tests run in the node environment (no jsdom in this repo), so
// window is stubbed with vi.stubGlobal instead of a real DOM.
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("trackPixelEvent guard (pixel wiring 2027-01-01)", () => {
  it("does nothing — and does not throw — when window/fbq is absent (no Pixel ID saved)", () => {
    expect(() =>
      trackPixelEvent("ViewContent", { content_ids: ["p1"] }),
    ).not.toThrow();
  });

  it("calls fbq('track', event, params) when fbq is present", () => {
    const fbq = vi.fn();
    vi.stubGlobal("window", { fbq });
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
    expect(() => trackPixelEvent("Purchase", { value: 500 })).not.toThrow();
  });

  it("fires without params", () => {
    const fbq = vi.fn();
    vi.stubGlobal("window", { fbq });
    trackPixelEvent("PageView");
    expect(fbq).toHaveBeenCalledWith("track", "PageView", undefined);
  });
});
