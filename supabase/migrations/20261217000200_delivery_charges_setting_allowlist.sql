begin;
-- Delivery charges: allow the delivery_inside_barishal_city_minor /
-- delivery_outside_barishal_city_minor setting keys so the admin panel
-- (Settings -> Store settings -> Delivery charges) can store the two
-- charges. The values are STORED ONLY: checkout still charges the live
-- ৳50 inside Barishal City / ৳140 outside from private.checkout_settings
-- (migration 20261121000200) and the storefront display still reads the
-- hard-coded src/config/commerce.ts values until Fahim approves wiring
-- these stored values live. Saving here never changes what a customer
-- pays, and the seeds below store exactly the live 50/140.
--
-- DEPENDENCY: apply only by an explicit, owner-approved migration run,
-- after a schema-drift check (same discipline as every prior migration).
-- Until applied, saving these keys fails at the DB allowlist and the
-- admin form reports the failure honestly; live charges are unchanged.
-- Requires 20261206000200 first (its key set is preserved here).
--
-- WHAT CHANGES (additive only — the 20261206000200 key set plus two):
--  * admin_set_setting: both keys join allowed_keys, validated as
--    integers from 100 to 100000 minor units (৳1.00–৳1000.00). Free
--    delivery was deliberately removed, so 0 is rejected. Owner-only
--    (settings.manage) like every other non-announcement key.
--  * The keys are NOT added to the store_settings_public policy: they
--    are not customer-facing until wired live.
--  * Seed (only when absent, never overwrites an admin edit): 5000 /
--    14000 — exactly the live charges.
-- Per-district charges are NOT in this migration: private.delivery_locations
-- is only a (division, district) allowlist with no charge column, and
-- place_checkout_order charges one flat outside rate. Per-district
-- overrides would need a new charges table plus a place_checkout_order
-- change — a Fahim decision, not part of this patch.

comment on table public.store_settings is
  'Public-safe store settings. Allowed keys: announcement_bar, store_name, contact_phone, contact_email, contact_address, contact_hours, whatsapp_number, bkash_number, nagad_number, homepage_sections, social_facebook, social_instagram, social_youtube, social_tiktok, footer_about, seo_default_title, seo_default_description, seo_social_image_path, seo_page_overrides, logo_storage_path, favicon_storage_path, meta_pixel_id, meta_pixel_events, ga_measurement_id, sms_provider, sms_sender_id, sms_enabled, custom_head_code, custom_body_code, seo_keywords, seo_og_title, seo_og_description, seo_og_image_url, seo_twitter_card, seo_canonical_base_url, seo_robots, seo_sitemap, google_search_console_verification, display_currency, display_timezone, low_stock_threshold, delivery_inside_barishal_city_minor, delivery_outside_barishal_city_minor. Custom code keys are writable only via admin_set_custom_code. The SMS API secret is not a setting key; it lives in marketing_secrets. Delivery charge keys are stored only (not public-readable) until wired live. Any other key is rejected by admin_set_setting.';

-- Public reads: the original 17 keys plus the public-safe v2 keys.
drop policy if exists store_settings_public on public.store_settings;
create policy store_settings_public on public.store_settings for select
  to anon, authenticated using (key in (
    'announcement_bar','store_name','contact_phone','contact_email',
    'contact_address','contact_hours','whatsapp_number','bkash_number','nagad_number','homepage_sections','social_facebook','social_instagram',
    'social_youtube','social_tiktok','footer_about','seo_default_title',
    'seo_default_description','seo_social_image_path','seo_page_overrides',
    'logo_storage_path','favicon_storage_path',
    'meta_pixel_id','meta_pixel_events','ga_measurement_id',
    'custom_head_code','custom_body_code',
    'seo_keywords','seo_og_title','seo_og_description','seo_og_image_url',
    'seo_twitter_card','seo_canonical_base_url','seo_robots','seo_sitemap',
    'google_search_console_verification'
  ));

-- Settings write, extended. Same signature, MFA and permission behaviour
-- as migration 005; the announcement-bar branch is unchanged. New keys get
-- shape validation here so a malformed value can never be stored through
-- the RPC, even from a direct PostgREST call.
create or replace function public.admin_set_setting(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  allowed_keys text[] := array[
    'announcement_bar','store_name','contact_phone','contact_email',
    'contact_address','contact_hours','whatsapp_number','bkash_number','nagad_number','homepage_sections','social_facebook','social_instagram',
    'social_youtube','social_tiktok','footer_about','seo_default_title',
    'seo_default_description','seo_social_image_path','seo_page_overrides',
    'logo_storage_path','favicon_storage_path',
    'meta_pixel_id','meta_pixel_events','ga_measurement_id',
    'sms_provider','sms_sender_id','sms_enabled',
    'custom_head_code','custom_body_code',
    'seo_keywords','seo_og_title','seo_og_description','seo_og_image_url',
    'seo_twitter_card','seo_canonical_base_url','seo_robots','seo_sitemap',
    'google_search_console_verification',
    'display_currency','display_timezone','low_stock_threshold',
    'delivery_inside_barishal_city_minor','delivery_outside_barishal_city_minor'
  ];
  text_value text;
begin
  if p_key is null or not (p_key = any (allowed_keys)) then
    raise exception 'Setting key is not allowed' using errcode = '22023';
  end if;
  if p_value is null
    or length(p_value::text) > (case when p_key = 'homepage_sections' then 30000 else 8000 end) then
    raise exception 'Setting value is invalid' using errcode = '22023';
  end if;
  if auth.uid() is null or auth.jwt()->>'aal' is distinct from 'aal2' then
    raise exception 'Staff permission and MFA required' using errcode = '42501';
  end if;
  if p_key in ('custom_head_code','custom_body_code') then
    raise exception 'Custom code must be saved through the owner-only action' using errcode = '42501';
  end if;
  if p_key = 'homepage_sections' then
    if not (private.has_permission('content.manage') or private.has_permission('settings.manage')) then
      raise exception 'Staff permission and MFA required' using errcode = '42501';
    end if;
    if jsonb_typeof(p_value) <> 'object'
      or p_value->'version' is distinct from '1'::jsonb
      or jsonb_typeof(p_value->'sections') <> 'array'
      or jsonb_array_length(p_value->'sections') < 1
      or jsonb_array_length(p_value->'sections') > 30 then
      raise exception 'Homepage sections value is invalid' using errcode = '22023';
    end if;
  elsif p_key = 'announcement_bar' then
    if not (private.has_permission('content.manage') or private.has_permission('settings.manage')) then
      raise exception 'Staff permission and MFA required' using errcode = '42501';
    end if;
    if jsonb_typeof(p_value) <> 'object'
      or not (p_value ? 'text') or not (p_value ? 'visible')
      or jsonb_typeof(p_value->'text') <> 'string'
      or jsonb_typeof(p_value->'visible') <> 'boolean'
      or length(btrim(p_value->>'text')) < 1 or length(p_value->>'text') > 200 then
      raise exception 'Announcement bar value is invalid' using errcode = '22023';
    end if;
  else
    perform private.require_admin('settings.manage');
    if p_key in ('social_facebook','social_instagram','social_youtube','social_tiktok') then
      if jsonb_typeof(p_value) <> 'string' then
        raise exception 'Social link must be text' using errcode = '22023';
      end if;
      text_value := p_value #>> '{}';
      if text_value <> '' and text_value !~ '^https?://' then
        raise exception 'Social link must start with http:// or https://' using errcode = '22023';
      end if;
    elsif p_key in ('logo_storage_path','favicon_storage_path','seo_social_image_path') then
      if jsonb_typeof(p_value) <> 'string' then
        raise exception 'Image path must be text' using errcode = '22023';
      end if;
      text_value := p_value #>> '{}';
      if text_value <> '' and text_value !~ '^brand/' then
        raise exception 'Image path must use the brand/ prefix' using errcode = '22023';
      end if;
    elsif p_key = 'seo_page_overrides' then
      if jsonb_typeof(p_value) <> 'object' then
        raise exception 'Page overrides must be an object' using errcode = '22023';
      end if;
    elsif p_key = 'meta_pixel_id' then
      if jsonb_typeof(p_value) <> 'string' then
        raise exception 'Pixel ID must be text' using errcode = '22023';
      end if;
      text_value := p_value #>> '{}';
      if text_value <> '' and text_value !~ '^[0-9]{5,20}$' then
        raise exception 'Pixel ID must be 5-20 digits' using errcode = '22023';
      end if;
    elsif p_key = 'meta_pixel_events' then
      if jsonb_typeof(p_value) <> 'object'
        or not (p_value ?& array['PageView','ViewContent','AddToCart','InitiateCheckout','Purchase']) then
        raise exception 'Pixel events value is invalid' using errcode = '22023';
      end if;
    elsif p_key = 'ga_measurement_id' then
      if jsonb_typeof(p_value) <> 'string' then
        raise exception 'Measurement ID must be text' using errcode = '22023';
      end if;
      text_value := p_value #>> '{}';
      if text_value <> '' and text_value !~ '^G-[A-Z0-9]{4,20}$' then
        raise exception 'Measurement ID is invalid' using errcode = '22023';
      end if;
    elsif p_key in ('sms_provider','sms_sender_id') then
      if jsonb_typeof(p_value) <> 'string' then
        raise exception 'SMS setting must be text' using errcode = '22023';
      end if;
      text_value := p_value #>> '{}';
      if length(text_value) > 80 then
        raise exception 'SMS setting is too long' using errcode = '22023';
      end if;
    elsif p_key = 'sms_enabled' then
      if jsonb_typeof(p_value) <> 'boolean' then
        raise exception 'SMS enabled must be true or false' using errcode = '22023';
      end if;
    elsif p_key in ('seo_keywords','seo_og_title','seo_og_description') then
      if jsonb_typeof(p_value) <> 'string' then
        raise exception 'SEO setting must be text' using errcode = '22023';
      end if;
      if length(p_value #>> '{}') > 500 then
        raise exception 'SEO setting is too long' using errcode = '22023';
      end if;
    elsif p_key in ('seo_og_image_url','seo_canonical_base_url') then
      if jsonb_typeof(p_value) <> 'string' then
        raise exception 'SEO URL must be text' using errcode = '22023';
      end if;
      text_value := p_value #>> '{}';
      if text_value <> '' and text_value !~ '^https?://' then
        raise exception 'SEO URL must start with http:// or https://' using errcode = '22023';
      end if;
    elsif p_key = 'seo_twitter_card' then
      if jsonb_typeof(p_value) <> 'string'
        or (p_value #>> '{}') not in ('summary','summary_large_image') then
        raise exception 'Twitter card type is invalid' using errcode = '22023';
      end if;
    elsif p_key = 'seo_robots' then
      if jsonb_typeof(p_value) <> 'object'
        or not (p_value ? 'index') or not (p_value ? 'follow')
        or jsonb_typeof(p_value->'index') is distinct from 'boolean'
        or jsonb_typeof(p_value->'follow') is distinct from 'boolean' then
        raise exception 'Robots value is invalid' using errcode = '22023';
      end if;
    elsif p_key = 'seo_sitemap' then
      if jsonb_typeof(p_value) <> 'object'
        or not (p_value ?& array['includeShop','includeCategories','includePolicies','includeProducts']) then
        raise exception 'Sitemap value is invalid' using errcode = '22023';
      end if;
    elsif p_key = 'google_search_console_verification' then
      if jsonb_typeof(p_value) <> 'string' then
        raise exception 'Search Console verification must be text' using errcode = '22023';
      end if;
      text_value := p_value #>> '{}';
      if text_value <> '' and (length(text_value) > 500 or text_value ~ '\s' or text_value ~ '[<>"'']') then
        raise exception 'Search Console verification is invalid' using errcode = '22023';
      end if;
    elsif p_key in ('display_currency','display_timezone') then
      if jsonb_typeof(p_value) <> 'string' then
        raise exception 'Display setting must be text' using errcode = '22023';
      end if;
      text_value := p_value #>> '{}';
      if length(btrim(text_value)) < 1 or length(text_value) > 64 then
        raise exception 'Display setting is invalid' using errcode = '22023';
      end if;
    elsif p_key = 'low_stock_threshold' then
      if jsonb_typeof(p_value) <> 'number'
        or p_value::text !~ '^[0-9]+$'
        or (p_value::text)::integer < 0 or (p_value::text)::integer > 999 then
        raise exception 'Low-stock threshold must be 0-999' using errcode = '22023';
      end if;
    elsif p_key in ('bkash_number','nagad_number') then
      if jsonb_typeof(p_value) <> 'string' then
        raise exception 'Payment number must be text' using errcode = '22023';
      end if;
      text_value := p_value #>> '{}';
      if text_value <> '' and text_value !~ '^(\+?88)?01[3-9][0-9]{8}$' then
        raise exception 'Payment number must be a valid Bangladeshi mobile number' using errcode = '22023';
      end if;
    elsif p_key = 'contact_hours' then
      if jsonb_typeof(p_value) <> 'string' then
        raise exception 'Opening hours must be text' using errcode = '22023';
      end if;
      text_value := p_value #>> '{}';
      if length(text_value) > 120 then
        raise exception 'Opening hours is too long' using errcode = '22023';
      end if;
    elsif p_key in ('delivery_inside_barishal_city_minor','delivery_outside_barishal_city_minor') then
      if jsonb_typeof(p_value) <> 'number'
        or p_value::text !~ '^[0-9]+$'
        or (p_value::text)::integer < 100 or (p_value::text)::integer > 100000 then
        raise exception 'Delivery charge must be 100-100000 minor units (৳1.00–৳1000.00)' using errcode = '22023';
      end if;
    elsif jsonb_typeof(p_value) <> 'string' then
      raise exception 'Setting value must be text' using errcode = '22023';
    end if;
  end if;
  insert into public.store_settings(key, value, updated_by)
    values (p_key, p_value, auth.uid())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
  insert into public.admin_audit_logs(actor_id, action, target_id, changes)
    values (auth.uid(), 'admin_set_setting', auth.uid(), jsonb_build_object('key', p_key, 'value', p_value));
end $$;
revoke all on function public.admin_set_setting(text, jsonb) from public, anon;
grant execute on function public.admin_set_setting(text, jsonb) to authenticated;

-- Seed the live charges only when absent.
insert into public.store_settings(key, value)
  values ('delivery_inside_barishal_city_minor', '5000'::jsonb),
         ('delivery_outside_barishal_city_minor', '14000'::jsonb)
  on conflict (key) do nothing;
commit;
