begin;
-- Guest order tracking by phone only: list every order placed with
-- one phone number, newest first.
--
-- PURPOSE: the /track-order page required the order number, so a
-- customer who lost the confirmation SMS could not track anything.
-- The order number is now optional; the phone alone lists all of
-- that phone's orders, and adding the number still narrows it to
-- one order (through the existing single-order function). This
-- migration adds the single database read the phone-only list
-- needs. It changes no table, no policy, and no existing function.
--
-- WHY THIS FUNCTION EXISTS: the customer client reads orders
-- through RLS `orders_own_read` (authenticated users see only
-- their own user_id rows), and guests have no session at all, so
-- no client-side query can ever return a guest order. The function
-- runs SECURITY DEFINER and checks the phone itself: the phone is
-- the only key, so it must match the strict stored form before
-- anything is returned.
--
-- SECRET-HANDLING DESIGN (same rules as migration 20261119000500):
--  * The function refuses every caller except service_role, checked
--    with auth.role(). Grants go to service_role ONLY; anon and
--    authenticated are revoked, so no browser or signed-in customer
--    can call it through PostgREST. Only the app server calls it,
--    with the server-only credential, from the getOrdersByPhone
--    server action (see lib/customer/tracking.ts).
--  * The phone is normalised inside the function with the existing
--    private.normalize_bd_phone (spaces/dashes stripped, +88/88
--    prefix removed), then must match the strict stored form
--    ^01[3-9][0-9]{8}$ — the same CHECK the orders table enforces.
--    A phone that does not normalise to that form yields an empty
--    list, exactly like a phone with no orders: the caller can
--    never tell which part was wrong.
--  * The returned payload contains ONLY the columns the customer
--    order read already selects (CUSTOMER_ORDER_COLUMNS /
--    CUSTOMER_ORDER_ITEM_COLUMNS in lib/customer/orders.ts). The
--    order note is never returned (it can hold payment details),
--    user_id and checkout_session_id are never returned, and the SKU
--    column is never returned. Courier columns are never returned:
--    shipment records live in the staff-only order_shipments table.
--  * The list is capped at 50 orders, newest first — the same cap
--    as the signed-in history read (CUSTOMER_ORDER_LIMIT).
--  * The per-phone rate bucket is the same 'track' bucket the
--    single lookup consumes (30 lookups / 1 hour per phone,
--    migration 20261119001200), so a phone-only list costs exactly
--    one lookup like a single-order check.
--  * A miss returns an empty array, never an error: the page shows
--    the same "No orders found" state for an unknown phone, a
--    wrong phone, and a phone with no orders alike.
--
-- Additive only. NEVER apply blind: apply only through an explicit,
-- owner-approved migration run, after a schema-drift check.

-- All orders for one phone, newest first, for guest tracking.
-- Service-role only.
create function public.customer_track_orders_by_phone(p_phone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_phone text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Guest order tracking is not allowed' using errcode = '42501';
  end if;
  v_phone := private.normalize_bd_phone(p_phone);
  if v_phone !~ '^01[3-9][0-9]{8}$' then
    return '[]'::jsonb;
  end if;
  perform private.consume_checkout_rate('track', 'phone:' || v_phone, interval '1 hour', 30);
  return coalesce((
    select jsonb_agg(payload order by o_placed_at desc, o_id desc)
    from (
      select
        jsonb_build_object(
          'order', jsonb_build_object(
            'id', o.id,
            'order_number', o.order_number,
            'customer_name', o.customer_name,
            'phone', o.phone,
            'email', o.email,
            'division', o.division,
            'district', o.district,
            'area', o.area,
            'address_line', o.address_line,
            'payment_method', o.payment_method,
            'payment_status', o.payment_status,
            'status', o.status,
            'subtotal_minor', o.subtotal_minor,
            'delivery_charge_minor', o.delivery_charge_minor,
            'discount_minor', o.discount_minor,
            'total_minor', o.total_minor,
            'placed_at', o.placed_at
          ),
          'items', (
            select coalesce(jsonb_agg(jsonb_build_object(
              'id', i.id,
              'order_id', i.order_id,
              'product_id', i.product_id,
              'variant_id', i.variant_id,
              'product_name', i.product_name,
              'size', i.size,
              'color', i.color,
              'unit_price_minor', i.unit_price_minor,
              'quantity', i.quantity,
              'line_total_minor', i.line_total_minor,
              'created_at', i.created_at
            ) order by i.created_at, i.id), '[]'::jsonb)
            from public.order_items i where i.order_id = o.id
          )
        ) as payload,
        o.placed_at as o_placed_at,
        o.id as o_id
      from public.orders o
      where o.phone = v_phone
      order by o.placed_at desc, o.id desc
      limit 50
    ) ranked
  ), '[]'::jsonb);
end $$;
revoke all on function public.customer_track_orders_by_phone(text) from public, anon, authenticated;
grant execute on function public.customer_track_orders_by_phone(text) to service_role;

commit;
