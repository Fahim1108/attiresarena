-- Applied from approved fix branch; see FIX_SPEC.md in workspace/attiresarena-shirtdel-fix-20261213.
-- and the approved migration process (schema-drift check first).
--
-- Fix 1 — secondary category save fails (live-reproduced 2026-12-13):
--   Re-apply the known-good admin_assign_product_categories definition
--   from migration 20261115000900 verbatim. If production already
--   matches, this is a no-op; if production holds a stale variant
--   (e.g. from an unrecorded migration), it is healed. No logic change.
--   The frontend change (pass the save RPC's returned updated_at to the
--   assign step; log assign errors) ships with the Worker deploy.
--
-- Fix 2 — unpublished products cannot be deleted:
--   Replace admin_delete_product (originally migration
--   20261115000200). History-bound products (orders, checkouts, reviews,
--   thrift intake) are still refused with the original messages.
--   Inactive + unpublished products now cascade-delete their variants,
--   inventory rows, inventory movements, media rows and catalogue-term
--   assignments in FK-safe order. Published (or archived-but-still-
--   published) products are refused with a gate message.
--   Storage-object rows for removed images are left orphaned in the
--   private bucket, exactly like the existing media-remove path.
begin;

-- ------------------------------------------------- Fix 1: assign function
create or replace function public.admin_assign_product_categories(
  target_id uuid, expected_updated_at timestamptz,
  primary_category_id uuid, secondary_category_id uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  previous public.products;
  saved timestamptz;
  secondary_parent uuid;
  primary_parent uuid;
begin
  perform private.require_admin('catalogue.manage');
  select * into previous from public.products where id = target_id for update;
  if not found then raise exception 'Product not found' using errcode = '22023'; end if;
  if expected_updated_at is null or previous.updated_at is distinct from expected_updated_at then
    raise exception 'Product changed; reload' using errcode = 'PT409';
  end if;
  if secondary_category_id is not null and primary_category_id is null then
    raise exception 'A secondary category requires a primary category' using errcode = '22023';
  end if;
  if primary_category_id is not null then
    select parent_id into primary_parent
      from public.categories where id = primary_category_id;
    if not found then raise exception 'Primary category not found' using errcode = '22023'; end if;
    if primary_parent is not null then
      raise exception 'The primary category must be a top-level category' using errcode = '22023';
    end if;
  end if;
  if secondary_category_id is not null then
    select parent_id into secondary_parent
      from public.categories where id = secondary_category_id;
    if not found then raise exception 'Secondary category not found' using errcode = '22023'; end if;
    if secondary_parent is distinct from primary_category_id then
      raise exception 'The secondary category must belong to the primary category' using errcode = '22023';
    end if;
  end if;
  update public.products
     set category_id = primary_category_id,
         secondary_category_id = secondary_category_id
   where id = target_id
   returning updated_at into saved;
  insert into public.admin_audit_logs (actor_id, action, target_id, changes)
  values (auth.uid(), 'product.categories_assigned', target_id,
          jsonb_build_object(
            'before', jsonb_build_object('category_id', previous.category_id, 'secondary_category_id', previous.secondary_category_id),
            'after', jsonb_build_object('category_id', primary_category_id, 'secondary_category_id', secondary_category_id)));
  return saved;
end $$;
revoke all on function public.admin_assign_product_categories(uuid, timestamptz, uuid, uuid) from public, anon;
grant execute on function public.admin_assign_product_categories(uuid, timestamptz, uuid, uuid) to authenticated;

-- ------------------------------------------------- Fix 2: delete function
create or replace function public.admin_delete_product(target_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  previous public.products;
  removed_variants integer := 0;
  removed_media integer := 0;
  removed_terms integer := 0;
begin
  perform private.require_admin('catalogue.manage');
  select * into previous from public.products where id = target_id for update;
  if not found then raise exception 'Product not found' using errcode = '22023'; end if;
  -- History-bound products can never be deleted from the admin panel.
  if exists (select 1 from public.order_items where product_id = target_id) then
    raise exception 'This product appears in orders and cannot be deleted' using errcode = '22023';
  end if;
  if exists (select 1 from public.checkout_items where product_id = target_id) then
    raise exception 'This product appears in checkouts and cannot be deleted' using errcode = '22023';
  end if;
  if exists (select 1 from public.product_reviews where product_id = target_id) then
    raise exception 'This product has reviews and cannot be deleted' using errcode = '22023';
  end if;
  if exists (select 1 from public.thrift_intake where product_id = target_id) then
    raise exception 'This imported garment record cannot be deleted here' using errcode = '22023';
  end if;
  -- Only inactive, unpublished products may cascade-delete their
  -- variants, stock, images and term assignments. A published (or
  -- archived-but-still-published) product must be unpublished first:
  -- unpublish archives it and revokes public image access.
  if previous.status <> 'archived' or coalesce(previous.is_published, false) then
    raise exception 'Only inactive, unpublished products can be deleted. Unpublish it first.' using errcode = '22023';
  end if;
  -- Cascade order respects ON DELETE RESTRICT: term assignments and
  -- media rows first, then movements -> inventory -> variants.
  delete from public.product_catalogue_terms where product_id = target_id;
  get diagnostics removed_terms = row_count;
  delete from public.product_media where product_id = target_id;
  get diagnostics removed_media = row_count;
  -- NOTE: storage.objects rows for the removed images stay orphaned in
  -- the private bucket, exactly like the existing media-remove path
  -- (admin_remove_product_media / gallery remove delete only the
  -- product_media row). Orphan cleanup is separate storage housekeeping.
  delete from public.inventory_movements
   where variant_id in (select id from public.product_variants where product_id = target_id);
  delete from public.inventory
   where variant_id in (select id from public.product_variants where product_id = target_id);
  delete from public.product_variants where product_id = target_id;
  get diagnostics removed_variants = row_count;
  delete from public.products where id = target_id;
  insert into public.admin_audit_logs (actor_id, action, target_id, changes)
  values (auth.uid(), 'product.deleted', target_id,
          jsonb_build_object('name', previous.name, 'slug', previous.slug,
                             'removed_variants', removed_variants,
                             'removed_media', removed_media,
                             'removed_terms', removed_terms));
end $$;
revoke all on function public.admin_delete_product(uuid) from public, anon;
grant execute on function public.admin_delete_product(uuid) to authenticated;

commit;
