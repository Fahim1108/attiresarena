begin;
-- Contact messages: the storefront "Send a message" form finally delivers.
--
-- ROOT CAUSE (2026-11-29): submitContactForm was never implemented — the
-- storefront action delegated to unavailableServices.submitContactForm,
-- which always returns { ok:false, reason:"not_connected" }. Messages were
-- never saved anywhere and never emailed; the form only showed "This
-- service is not connected. No data was saved." No table, no send path.
--
-- THIS MIGRATION ADDS THE MISSING BACK END (additive only):
--   * public.contact_messages — every submitted message is stored here
--     first, so a message can never be silently lost even when email
--     delivery is down. Staff read is gated by orders.read (same idiom
--     as payment_submissions_staff_read); anon/authenticated have no
--     access at all — writes go only through the service-role RPC below.
--   * public.submit_contact_message(...) — SECURITY DEFINER, service_role
--     only. Validates (mirrors the CHECKs), rate-limits to 5 messages per
--     sender email per hour, inserts, returns the new id.
--   * public.admin_get_smtp_secret_for_server(p_message_id) — the
--     service-role read of private.smtp_config for the contact send,
--     mirroring admin_get_telegram_secret_for_server (20261119000100):
--     refuses every caller except service_role, refuses when SMTP is
--     unconfigured or disabled, audit-logs the retrieval (host only,
--     never credentials). The staff-only admin_get_smtp_secret can never
--     pass during a guest form submit, which is why this read exists.
--   * public.mark_contact_message_emailed(p_message_id) — service_role
--     only; marks a stored message as emailed after a successful send.
--
-- The app sends the email with nodemailer using the stored SMTP settings
-- (src/lib/contact-messages.ts). If SMTP is not configured, the message
-- is still saved and the form says so honestly, pointing the customer at
-- the direct email address on the contact page. No automatic sending
-- exists anywhere else; this changes nothing about checkout, orders, or
-- the admin SMTP test send.
--
-- Additive only. NEVER apply blind: apply only through an explicit,
-- owner-approved migration run, after a schema-drift check.

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  phone text,
  subject text not null,
  message text not null,
  status text not null default 'new',
  email_sent boolean not null default false,
  constraint contact_messages_name_length check (char_length(name) between 2 and 100),
  constraint contact_messages_email_format check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' and char_length(email) <= 254),
  constraint contact_messages_phone_length check (phone is null or char_length(phone) <= 30),
  constraint contact_messages_subject_allowed check (subject in ('Order support', 'Returns & exchange', 'Product question', 'Wholesale', 'Other')),
  constraint contact_messages_message_length check (char_length(message) between 10 and 5000),
  constraint contact_messages_status_allowed check (status in ('new', 'read', 'replied'))
);

alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from public, anon, authenticated;
grant select on public.contact_messages to authenticated;
create policy contact_messages_staff_read on public.contact_messages for select to authenticated
  using ((select private.has_permission('orders.read')));

-- Store one contact message. Service-role only: the public form has no
-- user session, so the server action calls this with the service key.
-- Validation mirrors the CHECKs; CM001 = invalid input, CM002 = rate
-- limited (5 messages per sender email per hour).
create function public.submit_contact_message(p_name text, p_email text, p_phone text, p_subject text, p_message text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_recent integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Contact submission is not allowed' using errcode = '42501';
  end if;
  if p_name is null or char_length(btrim(p_name)) < 2 or char_length(p_name) > 100 then
    raise exception 'Enter your name' using errcode = 'CM001';
  end if;
  if p_email is null or p_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' or char_length(p_email) > 254 then
    raise exception 'Enter a valid email' using errcode = 'CM001';
  end if;
  if p_phone is not null and char_length(p_phone) > 30 then
    raise exception 'Enter a valid phone number' using errcode = 'CM001';
  end if;
  if p_subject is null or p_subject not in ('Order support', 'Returns & exchange', 'Product question', 'Wholesale', 'Other') then
    raise exception 'Choose a subject' using errcode = 'CM001';
  end if;
  if p_message is null or char_length(btrim(p_message)) < 10 or char_length(p_message) > 5000 then
    raise exception 'Please write at least 10 characters' using errcode = 'CM001';
  end if;
  select count(*) into v_recent from public.contact_messages
    where email = btrim(p_email) and created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    raise exception 'Too many messages' using errcode = 'CM002';
  end if;
  insert into public.contact_messages(name, email, phone, subject, message)
  values (btrim(p_name), btrim(p_email), nullif(btrim(coalesce(p_phone, '')), ''), p_subject, btrim(p_message))
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.submit_contact_message(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_contact_message(text, text, text, text, text) to service_role;

-- The stored SMTP credentials, for the server-side contact send only.
-- Refuses when unconfigured or disabled. p_message_id is the stored
-- message the send serves; it becomes the audit target. The credentials
-- are returned only to the server, never logged, never included in an
-- action result, and never stored anywhere else.
create function public.admin_get_smtp_secret_for_server(p_message_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cfg private.smtp_config;
begin
  if p_message_id is null then
    raise exception 'Message id is required' using errcode = '22023';
  end if;
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'SMTP server read is not allowed' using errcode = '42501';
  end if;
  select * into cfg from private.smtp_config where id = true;
  if not found then
    raise exception 'SMTP is not configured' using errcode = '22023';
  end if;
  if not cfg.enabled then
    raise exception 'SMTP is disabled' using errcode = '22023';
  end if;
  insert into public.admin_audit_logs(actor_id, action, target_id, changes)
  values (null, 'smtp.secret_retrieved', p_message_id,
    jsonb_build_object('host', cfg.host, 'via', 'server'));
  return jsonb_build_object('host', cfg.host, 'port', cfg.port, 'secure', cfg.secure,
    'username', cfg.username, 'password', cfg.password, 'from_address', cfg.from_address);
end $$;
revoke all on function public.admin_get_smtp_secret_for_server(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_smtp_secret_for_server(uuid) to service_role;

-- Mark a stored message as emailed after a successful send. Service-role
-- only; a failed mark never breaks the form (the send already happened).
create function public.mark_contact_message_emailed(p_message_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_message_id is null then
    raise exception 'Message id is required' using errcode = '22023';
  end if;
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Contact message update is not allowed' using errcode = '42501';
  end if;
  update public.contact_messages set email_sent = true where id = p_message_id;
end $$;
revoke all on function public.mark_contact_message_emailed(uuid) from public, anon, authenticated;
grant execute on function public.mark_contact_message_emailed(uuid) to service_role;

commit;
