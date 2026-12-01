begin;
-- Inbuilt visitor analytics (Fahim 2026-12-01): total visitors + most
-- viewed pages from the site's own database, like Trust Incubator's
-- page_views. The admin Analytics Total Visitors graph reads Google
-- Analytics through 3 service-account env vars that were never set on
-- the Cloudflare Worker, so it shows its honest empty state. This
-- table is the fallback that needs no Google account at all.
--
-- HOW IT WORKS
-- The Next.js proxy (src/proxy.ts) logs every real storefront page
-- view server-side, after the response is sent, so ad-blockers cannot
-- hide visits and the page is never slowed down. One row per visitor
-- per path per Dhaka day (unique visitor_hash, path, visited_on): a
-- visitor re-reading the same page all day counts once for that page.
-- The visitor is a SHA-256 hash of IP + user-agent + Dhaka date — no
-- raw IP or user-agent is ever stored.
--
-- Bots are filtered in the proxy (user-agent list), not here: anything
-- that reaches this function is counted. The proxy also skips /admin,
-- /api, prefetches and static files, so staff browsing and asset
-- requests never become "visitors".
--
-- READS: the admin Analytics page calls page_view_stats() through the
-- signed-in staff client (authenticated role). The table itself has
-- NO read/write policy for anon or authenticated — only the two
-- SECURITY DEFINER functions below touch it, and the service role
-- (which bypasses RLS) is what the proxy uses to log.
--
-- APPLY: staging first, then production, only through an explicit,
-- owner-approved migration run, after a drift check. One transaction
-- (begin; ... commit;); on any error nothing is applied.
-- VERIFY after apply (read-only):
--   select * from public.page_view_stats();
--   It must return {"total_visitors": 0, "visitors_last_30_days": 0,
--   "top_pages": []} on an empty table — never an error.
--   Then browse the live storefront once and re-run it: total_visitors
--   must be 1 and top_pages must list the page visited.

create table if not exists public.page_views (
  id uuid primary key default gen_random_uuid(),
  path text not null check (path <> '' and length(path) <= 500),
  visitor_hash text not null check (visitor_hash <> '' and length(visitor_hash) <= 128),
  -- Dhaka day, not UTC: the proxy hashes the Dhaka date too, so the
  -- hash and this column always agree at the midnight boundary.
  visited_on date not null default ((now() at time zone 'Asia/Dhaka')::date),
  created_at timestamptz not null default now(),
  unique (visitor_hash, path, visited_on)
);
create index if not exists idx_page_views_visited_on on public.page_views (visited_on desc);
create index if not exists idx_page_views_path on public.page_views (path);

alter table public.page_views enable row level security;
-- Deliberately NO policy for anon or authenticated: the table is
-- written only through log_page_view() (service role) and read only
-- through page_view_stats() (authenticated staff). Direct reads and
-- writes stay closed.

-- Log one page view. Returns silently on bad input (never throws —
-- the proxy calls this after the response, and a logging failure must
-- never surface as a site error). A repeat view by the same visitor
-- on the same path on the same day is a no-op (ON CONFLICT DO
-- NOTHING), never an error.
create or replace function public.log_page_view(p_path text, p_visitor_hash text)
returns void
language plpgsql
security definer
set search_path = '' as $$
begin
  if p_path is null or p_path = '' or length(p_path) > 500 or left(p_path, 1) <> '/' then
    return;
  end if;
  if p_visitor_hash is null or p_visitor_hash = '' or length(p_visitor_hash) > 128 then
    return;
  end if;
  insert into public.page_views (path, visitor_hash)
  values (p_path, p_visitor_hash)
  on conflict (visitor_hash, path, visited_on) do nothing;
end;
$$;
revoke all on function public.log_page_view(text, text) from public, anon, authenticated;
grant execute on function public.log_page_view(text, text) to service_role;

-- One-call stats for the admin Analytics page. All counts are real
-- logged rows only — never estimated, never seeded.
--   total_visitors: distinct visitors ever (all time).
--   visitors_last_30_days: distinct visitors in the trailing 30 days
--     (today + previous 29 Dhaka days).
--   top_pages: the 10 most viewed paths, one view per visitor per
--     path per day, most views first (ties broken by path so the
--     order is stable).
create or replace function public.page_view_stats()
returns jsonb
language sql
security definer
set search_path = '' as $$
  select jsonb_build_object(
    'total_visitors', (
      select count(distinct visitor_hash) from public.page_views
    ),
    'visitors_last_30_days', (
      select count(distinct visitor_hash) from public.page_views
      where visited_on >= ((now() at time zone 'Asia/Dhaka')::date - 29)
    ),
    'top_pages', coalesce((
      select jsonb_agg(t) from (
        select path, count(*)::int as views
        from public.page_views
        group by path
        order by count(*) desc, path asc
        limit 10
      ) t
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.page_view_stats() from public, anon;
grant execute on function public.page_view_stats() to authenticated, service_role;

commit;
