-- LOCAL TEST ONLY for supabase/migrations/20261130000100_restore_checkout_contact_guard.sql.
-- Regression for the Nov 29 order failure: migration 20261127000100
-- (Revived) silently reverted the Step-2 guard, so update_checkout_contact
-- failed with 22023 'Checkout session identity fields are immutable'
-- whenever the form contact differed from the stored contact, and
-- prepare() treated it as fatal — place_checkout_order was never called.
-- Run after bootstrap.sql and every repository migration (including
-- 20261130000100). Rolls back everything. NOT executed in this workspace
-- (no disposable database here); run it on staging before approving the
-- production migration apply.
\set ON_ERROR_STOP on
begin;
create schema test;
create function test.assert_true(condition boolean, label text) returns void language plpgsql as $$
begin if condition is distinct from true then raise exception 'FAIL: %', label; end if; raise notice 'PASS: %', label; end $$;
create function test.denied(command text, expected_code text, label text) returns void language plpgsql as $$
begin
 begin execute command;
 exception when others then
  if sqlstate = expected_code then raise notice 'PASS: %', label; return; end if; raise;
 end;
 raise exception 'FAIL (operation unexpectedly succeeded): %', label;
end $$;

-- ------------------------------------------------------------------ fixtures
insert into public.checkout_sessions(id, token_hash, customer_name, phone, email, lifecycle_status, recovery_status, started_at, last_activity_at, expires_at) values
 ('e1000000-0000-4000-8000-000000000001', repeat('a', 64), 'Old Name', '01711111111', null, 'active', 'pending', now(), now(), now() + interval '7 days'),
 ('e1000000-0000-4000-8000-000000000002', repeat('b', 64), 'Old Name', '01711111111', null, 'abandoned', 'pending', now(), now(), now() + interval '7 days'),
 ('e1000000-0000-4000-8000-000000000003', repeat('c', 64), 'Old Name', '01711111111', null, 'active', 'pending', now(), now(), now() + interval '7 days');
update public.checkout_sessions set abandoned_at = now(), recovery_status = 'lost' where id = 'e1000000-0000-4000-8000-000000000002';
-- Orders reference their session, so the completed session is made complete after its order exists.
insert into public.orders(id, order_number, checkout_session_id, customer_name, phone, division, district, area, address_line, payment_method, subtotal_minor, delivery_charge_minor, total_minor) values
 ('f1000000-0000-4000-8000-000000000001', 10001, 'e1000000-0000-4000-8000-000000000003', 'Old Name', '01711111111', 'Dhaka', 'Dhaka', 'Test', 'House 1, Road 2', 'cod', 100, 0, 100);
update public.checkout_sessions set lifecycle_status = 'completed', order_id = 'f1000000-0000-4000-8000-000000000001' where id = 'e1000000-0000-4000-8000-000000000003';

-- ------------------------------------------------------------------ the regression
-- 1. Active session: contact may be corrected (the Nov 29 live failure).
update public.checkout_sessions set customer_name = 'Test Order', phone = '01800000000' where id = 'e1000000-0000-4000-8000-000000000001';
select test.assert_true((select customer_name = 'Test Order' and phone = '01800000000' from public.checkout_sessions where id = 'e1000000-0000-4000-8000-000000000001'), 'active session contact can be corrected');
-- 2. Abandoned session: contact may be corrected (the exact live case: session was abandoned, place re-tried with new contact).
update public.checkout_sessions set customer_name = 'Test Order', phone = '01800000000' where id = 'e1000000-0000-4000-8000-000000000002';
select test.assert_true((select customer_name = 'Test Order' and phone = '01800000000' from public.checkout_sessions where id = 'e1000000-0000-4000-8000-000000000002'), 'abandoned session contact can be corrected');
-- 3. Completed session: contact is fixed once the order exists.
select test.denied($q$update public.checkout_sessions set customer_name = 'Changed' where id = 'e1000000-0000-4000-8000-000000000003'$q$, '22023', 'completed session contact is fixed');
-- 4. True identity stays immutable on an active session.
select test.denied($q$update public.checkout_sessions set token_hash = repeat('d', 64) where id = 'e1000000-0000-4000-8000-000000000001'$q$, '22023', 'token_hash is immutable');
-- 5. Revived is preserved: lost -> pending still allowed.
update public.checkout_sessions set recovery_status = 'pending' where id = 'e1000000-0000-4000-8000-000000000002';
select test.assert_true((select recovery_status = 'pending' from public.checkout_sessions where id = 'e1000000-0000-4000-8000-000000000002'), 'lost -> pending (Revived) still allowed');
-- 6. Guard text is the restored version, not the reverted one.
select test.assert_true((select pg_get_functiondef(oid) like '%Contact details are fixed once the order exists%' from pg_proc where proname = 'guard_checkout_session_update'), 'guard carries the completed-only contact rule');

select 'ALL CHECKS EXECUTED; rolling back' as result;
rollback;
