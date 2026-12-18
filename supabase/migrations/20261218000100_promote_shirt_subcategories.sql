-- Promote shirt sub-categories to main categories (owner decision 2026-12-18)
--
-- WHAT: the six shirt types (Casual, Formal, Denim, Solid, Print, Check)
-- become top-level categories; the Shirts parent is retired. No product
-- and no category is deleted.
--
-- HOW TO APPLY (Fahim, Supabase SQL Editor, project attire-arena-dev):
--   1. DRIFT CHECK FIRST (do not skip): run the SELECT in step 0 below
--      on its own and read the rows. It must show exactly the six
--      canonical rows (slugs casual-shirt, formal-shirt, denim-shirt,
--      solid-shirt, print-shirt, check-shirt) plus the Shirts row.
--      If a solid/print slug differs (e.g. "solid-shirts"), STOP and
--      report the drift output — the guard in step 1 aborts the run
--      rather than promoting the wrong rows.
--   2. Run this whole file. If any guard raises an exception, nothing
--      is changed (single transaction) — report the error message.
--   3. Only after it commits without error, record the version:
--        insert into public.schema_migrations (version)
--        values ('20261218000100');
--   4. In admin, check: /categories shows Casual, Formal, Denim, Solid,
--      Print, Check (no Shirts tile); each type page lists its products;
--      /category/shirts redirects to /categories (code change, ships
--      with the same deploy).
--
-- STEP 0 — DRIFT CHECK (read-only; run on its own before the migration)
--   select id, slug, name, parent_id, published, sort_position
--     from public.categories
--    where slug in ('casual-shirt','formal-shirt','denim-shirt',
--                   'solid-shirt','print-shirt','check-shirt','shirts')
--       or slug = 'formal-shirts'
--       or slug like 'staging-%'
--       or slug = 'denim-shirt-test'
--    order by slug;
--   select p.id, p.slug as product_slug, p.category_id, p.secondary_category_id
--     from public.products p
--    where p.category_id in (select id from public.categories where slug = 'shirts')
--    order by p.slug;

begin;

-- STEP 1 — GUARDS. Abort (nothing changes) when the live rows do not
-- match what the promotion expects.
do $$
declare
  v_canonical int;
  v_shirts int;
begin
  select count(*) into v_canonical
    from public.categories
   where slug in ('casual-shirt','formal-shirt','denim-shirt',
                  'solid-shirt','print-shirt','check-shirt');
  if v_canonical <> 6 then
    raise exception 'Expected 6 canonical shirt rows, found % — stop and report the drift-check output (a solid/print slug may differ)', v_canonical;
  end if;
  select count(*) into v_shirts
    from public.categories where slug = 'shirts';
  if v_shirts <> 1 then
    raise exception 'Expected exactly 1 shirts row, found % — stop and report the drift-check output', v_shirts;
  end if;
end $$;

-- STEP 2 — PROMOTE the six canonical rows: top-level (parent_id NULL)
-- and short display names without "shirt". Slugs never change, so every
-- existing /category/<slug> URL keeps working. Published state is left
-- untouched: a hidden type stays hidden.
update public.categories
   set parent_id = null,
       name = case slug
         when 'casual-shirt' then 'Casual'
         when 'formal-shirt' then 'Formal'
         when 'denim-shirt' then 'Denim'
         when 'solid-shirt' then 'Solid'
         when 'print-shirt' then 'Print'
         when 'check-shirt' then 'Check'
       end
 where slug in ('casual-shirt','formal-shirt','denim-shirt',
                'solid-shirt','print-shirt','check-shirt');

-- STEP 3 — HIDE duplicate rows for the same types (never delete).
-- A duplicate is a row whose canonical type matches but whose slug is
-- not the canonical slug: the "Formal shirts" plural row
-- (slug formal-shirts) and any "Casual shirt" row with a garbage
-- staging- slug (matched by name, because its slug says nothing).
-- The denim-shirt-test primary is NOT a duplicate: its slug is real
-- ("denim shirt test" is no shirt type), so it is left alone.
update public.categories
   set published = false
 where slug not in ('casual-shirt','formal-shirt','denim-shirt',
                    'solid-shirt','print-shirt','check-shirt')
   and (
     -- normalized slug is a shirt type ("formal-shirts" -> "formal shirt")
     lower(regexp_replace(regexp_replace(regexp_replace(trim(slug), '-', ' ', 'g'), '\s+', ' ', 'g'), 'shirts$', ' shirt'))
       in ('casual shirt','formal shirt','denim shirt','solid shirt','print shirt','check shirt')
     -- or a staging slug whose NAME is a shirt type
     or (slug like 'staging-%'
         and lower(regexp_replace(regexp_replace(trim(name), '\s+', ' ', 'g'), ' shirts$', ' shirt'))
           in ('casual shirt','formal shirt','denim shirt','solid shirt','print shirt','check shirt'))
   );

-- STEP 4 — HIDE the Shirts parent (reversible in admin: re-publish
-- it any time). The storefront code no longer treats it as a listing
-- category; /category/shirts redirects to /categories.
update public.categories
   set published = false
 where slug = 'shirts';

-- STEP 5 — RE-POINT products filed primary=Shirts with a secondary in
-- the six: the secondary becomes the primary, secondary becomes NULL.
-- Trigger-safe: the assignment trigger returns early when the secondary
-- is NULL. Products with primary=Shirts and NO secondary (or a
-- secondary outside the six) are left alone — assign them in admin;
-- the verification query below reports how many remain.
update public.products p
   set category_id = p.secondary_category_id,
       secondary_category_id = null
 where p.category_id in (select id from public.categories where slug = 'shirts')
   and p.secondary_category_id in (
         select id from public.categories
          where slug in ('casual-shirt','formal-shirt','denim-shirt',
                         'solid-shirt','print-shirt','check-shirt')
       );

-- STEP 6 — VERIFICATION (read-only output; check before committing).
-- The six rows must be top-level (parent_id NULL) with short names and
-- published; Shirts must be unpublished; no product may still have
-- primary=Shirts with a secondary in the six.
select slug, name, parent_id, published
  from public.categories
 where slug in ('casual-shirt','formal-shirt','denim-shirt',
                'solid-shirt','print-shirt','check-shirt','shirts')
 order by slug;

select count(*) as shirts_primary_products_remaining
  from public.products
 where category_id in (select id from public.categories where slug = 'shirts');

commit;

-- After a clean commit, record the version (separate statement):
--   insert into public.schema_migrations (version) values ('20261218000100');
