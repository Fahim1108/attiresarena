begin;
-- Handover final fixes (2026-12-04, Fahim approved before client handover).
-- Apply only by an explicit, owner-approved migration run after a
-- schema-drift check, like every prior migration. App code reads the
-- new feed key leniently and parses comma-separated chat IDs, so it
-- behaves identically until this lands; a single chat ID stays valid.
--
-- WHAT CHANGES (additive only):
--  * published_admin_catalogue gains 'secondary_category_id' so
--    storefront sub-category pages can match secondary assignments
--    (they showed 0: only category_id was exposed). Body is
--    20261119001100's verbatim plus the one key.
--  * Telegram chat_id may hold a comma-separated list (max 10 ids)
--    so order alerts can reach owner + client. Table CHECK and the
--    save RPC validation are widened to match; single IDs unchanged.

-- --------------------------------- admin feed + secondary category
create or replace function public.published_admin_catalogue(page_offset integer default 0, page_limit integer default 100)
returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(row_data order by published_at desc nulls last, id), '[]'::jsonb) from (
  select p.id, p.published_at, jsonb_build_object(
   'id', p.id, 'slug', p.slug, 'name', p.name, 'description', p.description,
   'category_id', p.category_id, 'secondary_category_id', p.secondary_category_id,
   'youtube_video_id', p.youtube_video_id,
   'highlights', p.highlights, 'tags', p.tags, 'badges', p.badges,
   'created_at', p.created_at, 'published_at', p.published_at,
   'seo_title', p.seo_title, 'seo_description', p.seo_description,
   'meta_keywords', p.meta_keywords, 'updated_at', p.updated_at,
   'variants', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', v.id, 'size', v.size, 'color', v.color,
      'price_minor', v.price_minor, 'sale_price_minor', v.sale_price_minor,
      'available', greatest(coalesce(s.available, 0), 0)) order by v.color, v.size), '[]'::jsonb)
     from public.product_variants v
     left join public.inventory s on s.variant_id = v.id
     where v.product_id = p.id and v.active and v.price_minor > 0),
   'media', (select coalesce(jsonb_agg(jsonb_build_object(
      'path', m.storage_path, 'alt', m.alt_text) order by m.position), '[]'::jsonb)
     from public.product_media m where m.product_id = p.id)
  ) as row_data
  from public.products p
  where p.is_published and p.status = 'published'
    and not exists (select 1 from public.thrift_intake i where i.product_id = p.id)
    and exists (select 1 from public.categories c where c.id = p.category_id and c.published)
    and exists (select 1 from public.product_media m where m.product_id = p.id)
    and exists (select 1 from public.product_variants v
                 where v.product_id = p.id and v.active and v.price_minor > 0)
  order by p.published_at desc nulls last, p.id
  offset greatest(coalesce(page_offset, 0), 0)
  limit least(greatest(coalesce(page_limit, 100), 1), 100)
 ) q;
$$;
revoke all on function public.published_admin_catalogue(integer, integer) from public;
grant execute on function public.published_admin_catalogue(integer, integer) to anon, authenticated;

-- --------------------------------- telegram multi chat ids
alter table private.telegram_config
  drop constraint if exists telegram_config_chat_id_check;
alter table private.telegram_config
  add constraint telegram_config_chat_id_check
  check (chat_id ~ '^-?[0-9]{5,20}(,-?[0-9]{5,20}){0,9}$');

create or replace function public.admin_save_telegram_config(p_bot_token text, p_chat_id text, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  clean_token text;
  clean_chat text;
begin
  perform private.require_admin('settings.manage');
  clean_token := btrim(coalesce(p_bot_token, ''));
  -- Normalize: strip spaces around commas so "111, 222" stores canonically.
  clean_chat := regexp_replace(btrim(coalesce(p_chat_id, '')), '\s*,\s*', ',', 'g');
  if clean_token !~ '^[0-9]{5,}:[A-Za-z0-9_-]{20,}$' or length(clean_token) > 200 then
    raise exception 'Enter a valid Telegram bot token' using errcode = '22023';
  end if;
  if clean_chat !~ '^-?[0-9]{5,20}(,-?[0-9]{5,20}){0,9}$' then
    raise exception 'Enter a valid numeric Telegram chat ID' using errcode = '22023';
  end if;
  if p_enabled is null then
    raise exception 'Telegram alerts setting is invalid' using errcode = '22023';
  end if;
  insert into private.telegram_config(id, bot_token, chat_id, enabled, updated_by)
  values (true, clean_token, clean_chat, p_enabled, auth.uid())
  on conflict (id) do update set bot_token = excluded.bot_token,
    chat_id = excluded.chat_id, enabled = excluded.enabled,
    updated_by = excluded.updated_by;
  insert into public.admin_audit_logs(actor_id, action, target_id, changes)
  values (auth.uid(), 'telegram.config_saved', auth.uid(),
    jsonb_build_object('chat_id_masked', '***' || right(clean_chat, 4), 'enabled', p_enabled));
end $$;
revoke all on function public.admin_save_telegram_config(text, text, boolean) from public, anon;
grant execute on function public.admin_save_telegram_config(text, text, boolean) to authenticated;

commit;
