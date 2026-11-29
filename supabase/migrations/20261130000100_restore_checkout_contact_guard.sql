begin;
-- Restore the checkout contact-update guard (root cause of the Nov 29 order failure).
--
-- WHAT BROKE (live, Nov 29 23:58-23:59 Dhaka): update_checkout_contact
-- failed 3 times with Postgres 22023 'Checkout session identity fields
-- are immutable', so prepare() treated it as fatal and
-- place_checkout_order was never called (0 calls). Any customer whose
-- session was started with one name/phone and who then placed with a
-- different name/phone could not order at all.
--
-- REGRESSION: migration 20261113000200 Step 2 deliberately revised the
-- guard so "contact details may be corrected until the checkout is
-- completed" — customer_name/phone/email were blocked ONLY once the
-- lifecycle is 'completed'. Migration 20261127000100 (Revived) copied
-- the guard back "verbatim", but the copy silently reverted that
-- carve-out: customer_name/phone/email went back into the unconditional
-- immutable list, so update_checkout_contact could only ever "update"
-- to identical values. Its only intended change was lost -> pending.
--
-- THIS MIGRATION restores the 20261113000200 guard exactly, keeping the
-- one intended Revived change (lost -> pending recovery stays allowed).
-- No other behaviour changes: id/token_hash/user_id/started_at/
-- expires_at/created_at stay unconditionally immutable, a linked order
-- stays immutable, abandoned_at stays preserved, lifecycle and recovery
-- transitions are unchanged apart from lost -> pending.
--
-- APPLY: staging first, then production, only through an explicit,
-- owner-approved migration run, after a drift check. One transaction
-- (begin; ... commit;); on any error nothing is applied.
-- VERIFY after apply (read-only): select pg_get_functiondef(oid) from
-- pg_proc where proname = 'guard_checkout_session_update'; it must
-- contain "Contact details are fixed once the order exists" and must
-- NOT list customer_name/phone/email in the unconditional block.
-- Then run supabase/tests/checkout-contact-guard-regression.sql.
-- NOTE: the app-side restart in service.ts prepare() (same branch)
-- already lets checkout succeed against the old guard; this migration
-- removes the need for that restart.

create or replace function private.guard_checkout_session_update() returns trigger
language plpgsql set search_path = '' as $$
begin
 if new.id is distinct from old.id or new.token_hash is distinct from old.token_hash
  or new.user_id is distinct from old.user_id
  or new.started_at is distinct from old.started_at or new.expires_at is distinct from old.expires_at
  or new.created_at is distinct from old.created_at then
  raise exception 'Checkout session identity fields are immutable' using errcode = '22023';
 end if;
 if old.lifecycle_status = 'completed' and (new.customer_name is distinct from old.customer_name
  or new.phone is distinct from old.phone or new.email is distinct from old.email) then
  raise exception 'Contact details are fixed once the order exists' using errcode = '22023';
 end if;
 if old.order_id is not null and new.order_id is distinct from old.order_id then
  raise exception 'Linked order is immutable' using errcode = '22023';
 end if;
 if old.abandoned_at is not null and new.abandoned_at is distinct from old.abandoned_at then
  raise exception 'abandoned_at is preserved once set' using errcode = '22023';
 end if;
 if old.lifecycle_status is distinct from new.lifecycle_status and not (
     (old.lifecycle_status = 'active' and new.lifecycle_status in ('abandoned','completed'))
  or (old.lifecycle_status = 'abandoned' and new.lifecycle_status = 'completed')) then
  raise exception 'Invalid lifecycle transition % to %', old.lifecycle_status, new.lifecycle_status using errcode = '22023';
 end if;
 if old.recovery_status is distinct from new.recovery_status and not (
     (old.recovery_status = 'pending' and new.recovery_status in ('contacted','lost','recovered'))
  or (old.recovery_status = 'contacted' and new.recovery_status in ('lost','recovered'))
  or (old.recovery_status = 'lost' and new.recovery_status in ('recovered','pending'))) then
  raise exception 'Invalid recovery transition % to %', old.recovery_status, new.recovery_status using errcode = '22023';
 end if;
 return new;
end $$;
revoke all on function private.guard_checkout_session_update() from public, anon, authenticated;

commit;
