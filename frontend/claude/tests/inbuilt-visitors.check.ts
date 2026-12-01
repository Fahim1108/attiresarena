import { describe, expect, it, vi } from "vitest";
import {
  buildVisitorHash,
  clientIp,
  dhakaDateKey,
  isBotUserAgent,
  isPageViewRequest,
  logPageView,
  normalizePageViewPath,
  pageViewLogConfiguration,
} from "../src/lib/page-views";
import {
  getInbuiltVisitorReport,
  parsePageViewStats,
} from "../src/lib/admin/inbuilt-visitors";

const CHROME_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

function headers(entries: Record<string, string>): Headers {
  return new Headers(entries);
}

describe("isBotUserAgent", () => {
  it("flags known crawlers and scripts", () => {
    expect(isBotUserAgent("Googlebot/2.1 (+http://www.google.com/bot.html)")).toBe(true);
    expect(isBotUserAgent("facebookexternalhit/1.1")).toBe(true);
    expect(isBotUserAgent("curl/8.0.1")).toBe(true);
    expect(isBotUserAgent("Mozilla/5.0 (compatible; SemrushBot/7.0)")).toBe(true);
    expect(isBotUserAgent("GPTBot/1.0")).toBe(true);
  });

  it("treats a missing or empty user-agent as a bot", () => {
    expect(isBotUserAgent(null)).toBe(true);
    expect(isBotUserAgent(undefined)).toBe(true);
    expect(isBotUserAgent("   ")).toBe(true);
  });

  it("passes a real mobile browser through", () => {
    expect(isBotUserAgent(CHROME_UA)).toBe(false);
  });
});

describe("normalizePageViewPath", () => {
  it("keeps plain paths and drops query strings and fragments", () => {
    expect(normalizePageViewPath("/shop")).toBe("/shop");
    expect(normalizePageViewPath("/shop?sort=price")).toBe("/shop");
    expect(normalizePageViewPath("/product/shirt#details")).toBe("/product/shirt");
    expect(normalizePageViewPath("/")).toBe("/");
  });

  it("drops a trailing slash except on the root", () => {
    expect(normalizePageViewPath("/shop/")).toBe("/shop");
    expect(normalizePageViewPath("/category/shirts///")).toBe("/category/shirts");
  });

  it("rejects anything that is not a plain site path", () => {
    expect(normalizePageViewPath("")).toBeNull();
    expect(normalizePageViewPath("shop")).toBeNull();
    expect(normalizePageViewPath("https://attiresarena.com/shop")).toBeNull();
    expect(normalizePageViewPath(`/${"a".repeat(600)}`)).toBeNull();
  });
});

describe("isPageViewRequest", () => {
  const documentHeaders = () =>
    headers({ "sec-fetch-dest": "document", "user-agent": CHROME_UA });
  const rscHeaders = () =>
    headers({ "sec-fetch-dest": "empty", rsc: "1", "user-agent": CHROME_UA });

  it("counts a full document load and a client-side navigation", () => {
    expect(isPageViewRequest("/shop", documentHeaders())).toBe(true);
    expect(isPageViewRequest("/product/shirt", rscHeaders())).toBe(true);
  });

  it("ignores prefetches, XHR/fetch calls, /admin and /api", () => {
    expect(
      isPageViewRequest(
        "/shop",
        headers({ "sec-fetch-dest": "document", "next-router-prefetch": "1" }),
      ),
    ).toBe(false);
    expect(
      isPageViewRequest(
        "/shop",
        headers({ "sec-fetch-dest": "empty", rsc: "1", "next-router-prefetch": "1" }),
      ),
    ).toBe(false);
    expect(
      isPageViewRequest("/shop", headers({ "sec-fetch-dest": "empty" })),
    ).toBe(false);
    expect(isPageViewRequest("/admin/analytics", documentHeaders())).toBe(false);
    expect(isPageViewRequest("/api/cart", documentHeaders())).toBe(false);
  });
});

describe("dhakaDateKey", () => {
  it("uses the Asia/Dhaka day, not UTC", () => {
    // 00:30 UTC on Dec 1 is 06:30 Dhaka on Dec 1.
    expect(dhakaDateKey(new Date("2026-12-01T00:30:00Z"))).toBe("2026-12-01");
    // 18:30 UTC on Nov 30 is 00:30 Dhaka on Dec 1.
    expect(dhakaDateKey(new Date("2026-11-30T18:30:00Z"))).toBe("2026-12-01");
    // 17:30 UTC on Nov 30 is 23:30 Dhaka on Nov 30.
    expect(dhakaDateKey(new Date("2026-11-30T17:30:00Z"))).toBe("2026-11-30");
  });
});

describe("clientIp", () => {
  it("prefers cf-connecting-ip, then the first forwarded address", () => {
    expect(
      clientIp(
        headers({
          "cf-connecting-ip": "103.1.2.3",
          "x-forwarded-for": "1.2.3.4, 5.6.7.8",
        }),
      ),
    ).toBe("103.1.2.3");
    expect(
      clientIp(headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" })),
    ).toBe("1.2.3.4");
    expect(clientIp(headers({}))).toBe("unknown");
  });
});

describe("buildVisitorHash", () => {
  it("is deterministic, 64 hex chars, and changes with ip or day", async () => {
    const first = await buildVisitorHash("103.1.2.3", CHROME_UA, "2026-12-01");
    const second = await buildVisitorHash("103.1.2.3", CHROME_UA, "2026-12-01");
    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(await buildVisitorHash("103.1.2.4", CHROME_UA, "2026-12-01")).not.toBe(
      first,
    );
    expect(await buildVisitorHash("103.1.2.3", CHROME_UA, "2026-12-02")).not.toBe(
      first,
    );
  });
});

describe("pageViewLogConfiguration", () => {
  const baseEnv = {
    SUPABASE_URL: "https://euoannuvovsbwxjqnriw.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key-that-is-long-enough",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  };

  it("accepts the pinned production project with a real service key", () => {
    expect(pageViewLogConfiguration(baseEnv)).toEqual({
      url: "https://euoannuvovsbwxjqnriw.supabase.co",
      serviceKey: "service-role-key-that-is-long-enough",
    });
  });

  it("accepts the pinned staging project too", () => {
    expect(
      pageViewLogConfiguration({
        ...baseEnv,
        SUPABASE_URL: "https://jwccyndyaamodxjtjtfo.supabase.co",
      }),
    ).not.toBeNull();
  });

  it("rejects an unknown project, a short key, or the publishable key", () => {
    expect(
      pageViewLogConfiguration({ ...baseEnv, SUPABASE_URL: "https://evil.example.co" }),
    ).toBeNull();
    expect(
      pageViewLogConfiguration({ ...baseEnv, SUPABASE_SERVICE_ROLE_KEY: "short" }),
    ).toBeNull();
    expect(
      pageViewLogConfiguration({
        ...baseEnv,
        SUPABASE_SERVICE_ROLE_KEY: "sb_publishable_test",
      }),
    ).toBeNull();
    expect(pageViewLogConfiguration({})).toBeNull();
  });
});

describe("logPageView", () => {
  const config = {
    url: "https://euoannuvovsbwxjqnriw.supabase.co",
    serviceKey: "service-role-key-that-is-long-enough",
  };

  it("posts the path and hash to the log_page_view RPC with the service key", async () => {
    const fetchImpl = vi.fn(async () => ({
      arrayBuffer: async () => new ArrayBuffer(0),
    }));
    await logPageView(
      config,
      "/shop",
      "a".repeat(64),
      fetchImpl as unknown as typeof fetch,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "https://euoannuvovsbwxjqnriw.supabase.co/rest/v1/rpc/log_page_view",
    );
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).apikey).toBe(
      "service-role-key-that-is-long-enough",
    );
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer service-role-key-that-is-long-enough",
    );
    expect(JSON.parse(String(init.body))).toEqual({
      p_path: "/shop",
      p_visitor_hash: "a".repeat(64),
    });
  });

  it("never throws when the request fails", async () => {
    const failing = vi.fn(async () => {
      throw new Error("network down");
    });
    await expect(
      logPageView(config, "/shop", "a".repeat(64), failing as unknown as typeof fetch),
    ).resolves.toBeUndefined();
  });
});

describe("parsePageViewStats", () => {
  it("parses a full payload", () => {
    expect(
      parsePageViewStats({
        total_visitors: 189,
        visitors_last_30_days: 120,
        top_pages: [
          { path: "/", views: 90 },
          { path: "/shop", views: 45 },
        ],
      }),
    ).toEqual({
      totalVisitors: 189,
      visitorsLast30Days: 120,
      topPages: [
        { path: "/", views: 90 },
        { path: "/shop", views: 45 },
      ],
    });
  });

  it("returns null for a malformed body and skips bad rows", () => {
    expect(parsePageViewStats(null)).toBeNull();
    expect(parsePageViewStats("nope")).toBeNull();
    expect(
      parsePageViewStats({
        total_visitors: "189",
        visitors_last_30_days: -5,
        top_pages: [{ path: "/shop", views: 10 }, { path: "", views: 3 }, null],
      }),
    ).toEqual({
      totalVisitors: 0,
      visitorsLast30Days: 0,
      topPages: [{ path: "/shop", views: 10 }],
    });
  });

  it("caps top pages at 10", () => {
    const payload = {
      total_visitors: 10,
      visitors_last_30_days: 10,
      top_pages: Array.from({ length: 15 }, (_, i) => ({
        path: `/p${i}`,
        views: 15 - i,
      })),
    };
    expect(parsePageViewStats(payload)?.topPages).toHaveLength(10);
  });
});

describe("getInbuiltVisitorReport", () => {
  const okClient = {
    rpc: async () => ({
      data: {
        total_visitors: 189,
        visitors_last_30_days: 120,
        top_pages: [{ path: "/", views: 90 }],
      },
      error: null,
    }),
  };

  it("returns the parsed report when the RPC answers", async () => {
    await expect(
      getInbuiltVisitorReport({ client: okClient }),
    ).resolves.toEqual({
      status: "available",
      totalVisitors: 189,
      visitorsLast30Days: 120,
      topPages: [{ path: "/", views: 90 }],
    });
  });

  it("reports not-configured when the function does not exist yet", async () => {
    const client = {
      rpc: async () => ({
        data: null,
        error: { code: "PGRST202", message: "Could not find the function" },
      }),
    };
    await expect(getInbuiltVisitorReport({ client })).resolves.toEqual({
      status: "not-configured",
      totalVisitors: 0,
      visitorsLast30Days: 0,
      topPages: [],
    });
  });

  it("reports unavailable on other failures, throws and malformed data", async () => {
    const failing = {
      rpc: async () => ({
        data: null,
        error: { code: "500", message: "boom" },
      }),
    };
    await expect(getInbuiltVisitorReport({ client: failing })).resolves.toMatchObject({
      status: "unavailable",
    });
    const throwing = {
      rpc: async () => {
        throw new Error("network down");
      },
    };
    await expect(getInbuiltVisitorReport({ client: throwing })).resolves.toMatchObject({
      status: "unavailable",
    });
    const malformed = { rpc: async () => ({ data: "nope", error: null }) };
    await expect(getInbuiltVisitorReport({ client: malformed })).resolves.toMatchObject({
      status: "unavailable",
    });
  });
});
