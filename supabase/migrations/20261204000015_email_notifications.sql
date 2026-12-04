-- ---------------------------------------------------------------------------
-- Email notifications. The send-email Edge Function (Database Webhook on
-- notifications INSERT) emails booking updates; users can switch it off.
-- ---------------------------------------------------------------------------
alter table public.profiles add column email_notifications boolean not null default true;

-- Users may change their own setting (row access is still limited by profiles_update_own).
grant update (email_notifications) on public.profiles to authenticated;
