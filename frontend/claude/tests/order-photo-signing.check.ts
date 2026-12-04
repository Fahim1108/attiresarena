import { afterEach, describe, expect, it, vi } from "vitest";
import { signResolvedOrderMedia } from "@/lib/customer/order-media-signing";
import type { CustomerOrderMedia } from "@/lib/customer/orders";

const PATH =
  "11111111-2222-4333-8444-555555555555/66666666-7777-4888-8999-aaaaaaaaaaaa.jpg";
const resolved = new Map<string, CustomerOrderMedia>([
  [
    "product-1",
    {
      slug: "test-all-size-shirt-10",
      image: { src: `/api/product-media/${PATH}`, alt: "Shirt" },
    },
  ],
]);

function stubEnv() {
  vi.stubEnv("SUPABASE_URL", "https://jwccyndyaamodxjtjtfo.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key-0123456789");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "test-publishable-key");
}

afterEach(() => vi.unstubAllEnvs());

describe("order-history photo signing (unpublished product)", () => {
  it("replaces the published-only delivery URL with a signed Storage URL", async () => {
    stubEnv();
    const fetchImpl = vi.fn(async (url: string) => {
      expect(url).toBe(
        `https://jwccyndyaamodxjtjtfo.supabase.co/storage/v1/object/sign/attires-product-drafts/${PATH}`,
      );
      return {
        ok: true,
        json: async () => ({
          signedURL: `/object/sign/attires-product-drafts/${PATH}?token=abc`,
        }),
      } as Response;
    });
    const signed = await signResolvedOrderMedia(
      resolved,
      fetchImpl as unknown as typeof fetch,
    );
    expect(signed.get("product-1")?.image.src).toBe(
      `https://jwccyndyaamodxjtjtfo.supabase.co/storage/v1/object/sign/attires-product-drafts/${PATH}?token=abc`,
    );
    expect(signed.get("product-1")?.slug).toBe("test-all-size-shirt-10");
  });

  it("drops the entry when signing fails, so the logo fallback shows", async () => {
    stubEnv();
    const fetchImpl = vi.fn(async () => ({ ok: false }) as Response);
    const signed = await signResolvedOrderMedia(
      resolved,
      fetchImpl as unknown as typeof fetch,
    );
    expect(signed.size).toBe(0);
  });

  it("drops everything when the server credential is unavailable", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const signed = await signResolvedOrderMedia(resolved);
    expect(signed.size).toBe(0);
  });
});
