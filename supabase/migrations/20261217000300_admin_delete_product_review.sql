begin;
-- Delete a spam/TEST product review (admin findings group D, 2026-12-17).
-- There was no review delete anywhere: moderation could only approve or
-- reject. This adds one narrow delete path, owner/product-manager only,
-- for spam/TEST reviews only.
--
-- DEPENDENCY: apply only by an explicit, owner-approved migration run,
-- after a schema-drift check (same discipline as every prior migration).
-- Until applied, the admin delete button fails honestly (missing RPC)
-- and reviews can only be approved/rejected as before. Nothing here
-- changes any live review, product, order or charge.
--
-- WHAT CHANGES (additive only — one new RPC):
--  * public.admin_delete_product_review(target_review uuid):
--    - Staff gate: private.require_admin('catalogue.manage') (MFA AAL2
--      + catalogue.manage permission, same as moderate_product_review).
--    - Role gate: the caller must hold the owner or product_manager role
--      in public.user_roles. Admins and editors can moderate but cannot
--      delete; the app checks the same roles before showing the button.
--    - Refuses with a clear message when the review is approved (live on
--      the store — reject it first) or verified_purchase (linked to a
--      real order via private.customer_ordered_product). Pending and
--      rejected non-order reviews may be deleted.
--    - Audit: the deletion is written to public.admin_audit_logs (action
--      'review.delete') with the review's product, author, rating,
--      status and full moderation history BEFORE anything is removed.
--      public.review_moderation_log rows reference the review
--      ON DELETE RESTRICT, so they are deleted only after their history
--      is copied into that audit entry — the history is preserved, in
--      the audit log, not destroyed.
--    - The review row is then deleted; its product_review_photos rows
--      cascade (migration 20261124000300). The photo FILES in the
--      review-photos bucket are left as unreachable orphans: the
--      delivery policy only serves photos of approved reviews, so a
--      deleted review's photos stop being served, but the bytes are not
--      removed by this RPC.
--    - Deleting a review can unblock a product delete: admin_delete_product
--      refuses products that still have reviews.

create function public.admin_delete_product_review(target_review uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_verified boolean;
  v_product uuid;
  v_customer uuid;
  v_author text;
  v_rating integer;
  v_history jsonb;
begin
  perform private.require_admin('catalogue.manage');
  if not exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role in ('owner', 'product_manager')
  ) then
    raise exception 'Only the owner or product manager can delete reviews' using errcode = '42501';
  end if;

  select status, verified_purchase, product_id, customer_id, author_display_name, rating
    into v_status, v_verified, v_product, v_customer, v_author, v_rating
    from public.product_reviews where id = target_review for update;
  if not found then
    raise exception 'Review not found' using errcode = '22023';
  end if;
  if v_status = 'approved' then
    raise exception 'This review is approved and live on the store, so it cannot be deleted. Reject it first if it should not be shown.' using errcode = '22023';
  end if;
  if v_verified then
    raise exception 'This review is linked to an order and cannot be deleted.' using errcode = '22023';
  end if;

  -- Preserve the moderation history in the audit log before removing it.
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'actor_id', actor_id,
      'previous_status', previous_status,
      'new_status', new_status,
      'created_at', created_at
    ) order by created_at
  ), '[]'::jsonb)
  into v_history
  from public.review_moderation_log where review_id = target_review;

  insert into public.admin_audit_logs (actor_id, action, target_id, changes)
    values (auth.uid(), 'review.delete', target_review, jsonb_build_object(
      'product_id', v_product,
      'customer_id', v_customer,
      'author_display_name', v_author,
      'rating', v_rating,
      'status', v_status,
      'verified_purchase', v_verified,
      'moderation_history', v_history
    ));

  delete from public.review_moderation_log where review_id = target_review;
  delete from public.product_reviews where id = target_review;
end $$;
revoke all on function public.admin_delete_product_review(uuid) from public, anon;
grant execute on function public.admin_delete_product_review(uuid) to authenticated;
commit;
