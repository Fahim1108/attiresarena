import { describe, expect, it, vi } from "vitest";
import {
  createCachedLoader,
  STOREFRONT_CACHE_TTL_MS,
} from "../src/lib/cached-loader";

describe("createCachedLoader", () => {
  it("calls the loader once for repeated loads inside the TTL", async () => {
    const loader = vi.fn(async () => ({ ok: true, n: 1 }));
    const cached = createCachedLoader(loader, 60_000);
    await expect(cached.load()).resolves.toEqual({ ok: true, n: 1 });
    await expect(cached.load()).resolves.toEqual({ ok: true, n: 1 });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("shares one in-flight fetch between concurrent loads", async () => {
    let resolve!: (value: number) => void;
    const loader = vi.fn(
      () => new Promise<number>((r) => { resolve = r; }),
    );
    const cached = createCachedLoader(loader, 60_000);
    const a = cached.load();
    const b = cached.load();
    resolve(7);
    await expect(a).resolves.toBe(7);
    await expect(b).resolves.toBe(7);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("re-fetches after the TTL expires", async () => {
    let now = 1_000;
    const loader = vi.fn(async () => "v");
    const cached = createCachedLoader(loader, 60_000, { now: () => now });
    await cached.load();
    now += 60_001;
    await cached.load();
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("does not cache values the cacheable check rejects", async () => {
    const loader = vi.fn(async () => ({ ok: false }));
    const cached = createCachedLoader(loader, 60_000, {
      cacheable: (value) => value.ok,
    });
    await cached.load();
    await cached.load();
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("does not cache failures, and a later load retries", async () => {
    const loader = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce("ok");
    const cached = createCachedLoader(loader, 60_000);
    await expect(cached.load()).rejects.toThrow("boom");
    await expect(cached.load()).resolves.toBe("ok");
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("invalidate forces the next load to re-fetch", async () => {
    const loader = vi.fn(async () => "v");
    const cached = createCachedLoader(loader, 60_000);
    await cached.load();
    cached.invalidate();
    await cached.load();
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("uses the 60s storefront TTL by default", () => {
    expect(STOREFRONT_CACHE_TTL_MS).toBe(60_000);
  });
});
