import { describe, expect, it } from "vitest";
import {
  canDeleteReview,
  reviewDeleteRefusal,
} from "../src/lib/admin/review-guards";
import {
  DELIVERY_CHARGE_DEFAULTS,
  deliveryChargeFieldValue,
  deliveryChargeMinorOrDefault,
  isSettingKey,
  parseDeliveryChargeMinor,
  sanitizePixelEvents,
} from "../src/lib/admin/settings-shared";

describe("review delete guard (admin findings group D)", () => {
  it("allows deleting a pending, non-order review", () => {
    expect(
      reviewDeleteRefusal({ status: "pending", verified_purchase: false }),
    ).toBeNull();
  });

  it("allows deleting a rejected, non-order review (the spam case)", () => {
    expect(
      reviewDeleteRefusal({ status: "rejected", verified_purchase: false }),
    ).toBeNull();
  });

  it("refuses an approved (live) review, even without an order", () => {
    expect(
      reviewDeleteRefusal({ status: "approved", verified_purchase: false }),
    ).toMatch(/live on the store/);
  });

  it("refuses an order-linked review, even when pending", () => {
    expect(
      reviewDeleteRefusal({ status: "pending", verified_purchase: true }),
    ).toMatch(/linked to an order/);
  });

  it("refuses an approved, order-linked review (approved wins)", () => {
    expect(
      reviewDeleteRefusal({ status: "approved", verified_purchase: true }),
    ).toMatch(/live on the store/);
  });

  it("allows delete only for owner and product_manager roles", () => {
    expect(canDeleteReview({ roles: ["owner"] })).toBe(true);
    expect(canDeleteReview({ roles: ["product_manager"] })).toBe(true);
    expect(canDeleteReview({ roles: ["admin"] })).toBe(false);
    expect(canDeleteReview({ roles: ["editor"] })).toBe(false);
    expect(canDeleteReview({ roles: ["moderator"] })).toBe(false);
    expect(canDeleteReview({ roles: [] })).toBe(false);
  });
});

describe("pixel events sanitizer (admin findings group D)", () => {
  it("keeps every event on now that all five are wired (2027-01-01)", () => {
    expect(
      sanitizePixelEvents({
        PageView: true,
        ViewContent: true,
        AddToCart: true,
        InitiateCheckout: true,
        Purchase: true,
      }),
    ).toEqual({
      PageView: true,
      ViewContent: true,
      AddToCart: true,
      InitiateCheckout: true,
      Purchase: true,
    });
  });

  it("keeps PageView off when it was off", () => {
    expect(
      sanitizePixelEvents({
        PageView: false,
        ViewContent: false,
        AddToCart: false,
        InitiateCheckout: false,
        Purchase: false,
      }).PageView,
    ).toBe(false);
  });

  it("keeps an individual event off when it was off", () => {
    expect(
      sanitizePixelEvents({
        PageView: true,
        ViewContent: true,
        AddToCart: false,
        InitiateCheckout: true,
        Purchase: false,
      }),
    ).toEqual({
      PageView: true,
      ViewContent: true,
      AddToCart: false,
      InitiateCheckout: true,
      Purchase: false,
    });
  });
});

describe("delivery charge settings (admin findings group D)", () => {
  it("defaults to the live charges, ৳50 inside / ৳140 outside", () => {
    expect(DELIVERY_CHARGE_DEFAULTS.insideBarishalCityMinor).toBe(5000);
    expect(DELIVERY_CHARGE_DEFAULTS.outsideBarishalCityMinor).toBe(14000);
  });

  it("accepts stored minor-unit charges from ৳1 to ৳1000", () => {
    expect(parseDeliveryChargeMinor(100)).toBe(100);
    expect(parseDeliveryChargeMinor(5000)).toBe(5000);
    expect(parseDeliveryChargeMinor(100000)).toBe(100000);
  });

  it("rejects zero (free delivery was removed), negatives and non-integers", () => {
    expect(parseDeliveryChargeMinor(0)).toBeNull();
    expect(parseDeliveryChargeMinor(-500)).toBeNull();
    expect(parseDeliveryChargeMinor(100001)).toBeNull();
    expect(parseDeliveryChargeMinor(50.5)).toBeNull();
    expect(parseDeliveryChargeMinor("5000")).toBeNull();
    expect(parseDeliveryChargeMinor(null)).toBeNull();
  });

  it("falls back to the live default when the stored value is absent or invalid", () => {
    expect(deliveryChargeMinorOrDefault(undefined, 5000)).toBe(5000);
    expect(deliveryChargeMinorOrDefault(0, 14000)).toBe(14000);
    expect(deliveryChargeMinorOrDefault(7500, 5000)).toBe(7500);
  });

  it("renders the form field value as BDT with two decimals", () => {
    expect(deliveryChargeFieldValue(undefined, 5000)).toBe("50.00");
    expect(deliveryChargeFieldValue(14000, 5000)).toBe("140.00");
    expect(deliveryChargeFieldValue(0, 14000)).toBe("140.00");
  });

  it("registers both delivery keys in the setting-key allowlist", () => {
    expect(isSettingKey("delivery_inside_barishal_city_minor")).toBe(true);
    expect(isSettingKey("delivery_outside_barishal_city_minor")).toBe(true);
  });
});
