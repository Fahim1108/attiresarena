// OpenNext config for Cloudflare Workers (free tier, no card on file).
//
// No incremental-cache override on purpose: the default ("dummy") cache is
// used. R2 was dropped because activating R2 demands a credit/debit card on
// the Cloudflare account, and Fahim decided NO card (2026-11-30). The app
// does not need a persistent ISR cache — every storefront page is
// force-dynamic and data is fetched from Supabase per request — so the
// dummy cache loses nothing. If ISR persistence is ever wanted, switch to
// the KV incremental cache (binding NEXT_INC_CACHE_KV); KV is free-tier,
// but verify namespace creation needs no card before relying on it.
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig({});
