-- =============================================================================
-- Cutline: chat requests
--  * A customer asks to chat with a barber and writes a first message.
--  * The barber accepts or declines. Only accepted chats take more messages.
--  * The barber can close an accepted chat again (status declined), which also
--    stops the customer from writing; reopening is the barber's choice.
--  * All changes go through functions below; the app cannot insert
--    conversations directly any more.
-- =============================================================================

alter table public.conversations
  add column status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  add column responded_at timestamptz;

-- Conversations created before this migration were opened under the old rules.
update public.conversations set status = 'accepted', responded_at = created_at;

create index conversations_customer_idx on public.conversations (customer_id, last_message_at desc);
create index messages_unread_idx on public.messages (conversation_id) where read_at is null;

-- Clients may no longer create conversations directly (request_chat does).
drop policy if exists conversations_insert on public.conversations;
revoke insert on public.conversations from authenticated;

/** True when the caller takes part in the conversation and it is open. */
create function public.can_send_message(p_conversation_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    join public.barbers br on br.id = c.barber_id
    where c.id = p_conversation_id and c.status = 'accepted'
      and (c.customer_id = auth.uid() or br.profile_id = auth.uid())
  );
$$;
revoke all on function public.can_send_message(uuid) from public, anon;
grant execute on function public.can_send_message(uuid) to authenticated;

drop policy messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.can_send_message(conversation_id));

-- ---------------------------------------------------------------------------
-- Notifications for chats
-- ---------------------------------------------------------------------------
alter table public.notifications
  add column conversation_id uuid references public.conversations (id) on delete cascade;
create index notifications_conversation_idx on public.notifications (conversation_id) where conversation_id is not null;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'booking_requested', 'booking_confirmed', 'booking_declined', 'booking_expired',
  'booking_cancelled', 'booking_reminder', 'review_request', 'review_received',
  'review_reply', 'barber_approved', 'barber_suspended',
  'chat_request', 'chat_accepted', 'chat_declined', 'chat_message'));

create function public._notify_chat(p_user uuid, p_type text, p_title text, p_body text,
                                    p_conversation uuid, p_barber uuid)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.notifications (user_id, type, title, body, barber_id, conversation_id)
  select p_user, p_type, left(p_title, 80), left(coalesce(p_body, ''), 300), p_barber, p_conversation
   where p_user is not null;
$$;
revoke all on function public._notify_chat(uuid, text, text, text, uuid, uuid) from public, anon, authenticated;

/** One line of a message for a notification: no line breaks, at most 120 characters. */
create function public._message_preview(p_body text) returns text
language sql immutable set search_path = ''
as $$
  select case when char_length(t) > 120 then left(t, 119) || '…' else t end
    from (select btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g')) as t) s;
$$;

-- ---------------------------------------------------------------------------
-- What the app reads: the caller's conversations with the other party's name
-- ---------------------------------------------------------------------------
create function public.get_my_conversations(p_id uuid default null)
returns table (
  id uuid,
  barber_id uuid,
  customer_id uuid,
  status text,
  my_side text,
  other_name text,
  other_avatar_url text,
  last_message text,
  last_message_at timestamptz,
  last_sender_is_me boolean,
  unread_count int,
  created_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.barber_id, c.customer_id, c.status,
         case when c.customer_id = auth.uid() then 'customer' else 'barber' end,
         case when c.customer_id = auth.uid() then br.display_name else public.short_display_name(p.full_name) end,
         case when c.customer_id = auth.uid() then br.avatar_url else p.avatar_url end,
         lm.body, coalesce(c.last_message_at, c.created_at), lm.sender_id = auth.uid(),
         (select count(*)::int from public.messages m
           where m.conversation_id = c.id and m.read_at is null and m.sender_id <> auth.uid()),
         c.created_at
    from public.conversations c
    join public.barbers br on br.id = c.barber_id
    join public.profiles p on p.id = c.customer_id
    left join lateral (
      select m.body, m.sender_id from public.messages m
       where m.conversation_id = c.id order by m.created_at desc limit 1
    ) lm on true
   where auth.uid() is not null
     and (c.customer_id = auth.uid() or br.profile_id = auth.uid())
     and (p_id is null or c.id = p_id)
     -- A customer whose request was declined still sees it, so they know the answer.
   order by coalesce(c.last_message_at, c.created_at) desc
   limit 200;
$$;
revoke all on function public.get_my_conversations(uuid) from public, anon;
grant execute on function public.get_my_conversations(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Customer: ask to chat
-- ---------------------------------------------------------------------------
create function public.request_chat(p_barber_id uuid, p_message text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  br record;
  conv record;
  msg text := btrim(coalesce(p_message, ''));
  who text;
  new_id uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if char_length(msg) < 1 then raise exception 'invalid_input'; end if;
  if char_length(msg) > 500 then raise exception 'chat_message_too_long'; end if;

  select b.id, b.profile_id, b.status into br from public.barbers b where b.id = p_barber_id;
  if br.id is null or br.status <> 'active' then raise exception 'barber_unavailable'; end if;
  if br.profile_id = me then raise exception 'cannot_chat_self'; end if;
  if not exists (select 1 from public.profiles where id = me and role = 'customer') then
    raise exception 'forbidden';
  end if;

  select c.id, c.status into conv from public.conversations c
   where c.customer_id = me and c.barber_id = p_barber_id for update;
  if conv.id is not null then
    if conv.status = 'accepted' then return conv.id; end if;
    if conv.status = 'pending' then raise exception 'chat_request_pending'; end if;
    raise exception 'chat_request_declined';
  end if;

  -- Spam protection: at most 10 new chat requests per customer per day.
  if (select count(*) from public.conversations c
       where c.customer_id = me and c.created_at > now() - interval '1 day') >= 10 then
    raise exception 'too_many_chat_requests';
  end if;

  insert into public.conversations (customer_id, barber_id, status)
  values (me, p_barber_id, 'pending') returning id into new_id;
  insert into public.messages (conversation_id, sender_id, body) values (new_id, me, msg);

  select coalesce(public.short_display_name(p.full_name), 'En kund') into who from public.profiles p where p.id = me;
  perform public._notify_chat(br.profile_id, 'chat_request', 'Ny chattförfrågan',
    coalesce(who, 'En kund') || ': ' || public._message_preview(msg), new_id, br.id);
  return new_id;
end;
$$;
revoke all on function public.request_chat(uuid, text) from public, anon;
grant execute on function public.request_chat(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Barber: accept or decline (also closes or reopens an earlier chat)
-- ---------------------------------------------------------------------------
create function public.respond_chat_request(p_conversation_id uuid, p_accept boolean)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  conv record;
  next_status text := case when p_accept then 'accepted' else 'declined' end;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_accept is null then raise exception 'invalid_input'; end if;

  select c.id, c.status, c.customer_id, c.barber_id, br.display_name into conv
    from public.conversations c join public.barbers br on br.id = c.barber_id
   where c.id = p_conversation_id and br.profile_id = auth.uid()
   for update of c;
  if conv.id is null then raise exception 'forbidden'; end if;
  if conv.status = next_status then return conv.id; end if;

  update public.conversations set status = next_status, responded_at = now() where id = conv.id;

  if p_accept then
    perform public._notify_chat(conv.customer_id, 'chat_accepted', 'Chattförfrågan godkänd',
      conv.display_name || ' har godkänt din förfrågan. Nu kan ni skriva till varandra.', conv.id, conv.barber_id);
  elsif conv.status = 'pending' then
    perform public._notify_chat(conv.customer_id, 'chat_declined', 'Chattförfrågan nekad',
      conv.display_name || ' kan inte chatta just nu. Du kan fortfarande boka en tid.', conv.id, conv.barber_id);
  end if;
  -- Closing an accepted chat sends no notification; the chat shows that it is closed.
  return conv.id;
end;
$$;
revoke all on function public.respond_chat_request(uuid, boolean) from public, anon;
grant execute on function public.respond_chat_request(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Reading: mark the other party's messages and the chat's notifications read
-- ---------------------------------------------------------------------------
create function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.is_conversation_participant(p_conversation_id) then raise exception 'forbidden'; end if;
  update public.messages set read_at = now()
   where conversation_id = p_conversation_id and read_at is null and sender_id <> auth.uid();
  update public.notifications set read_at = now()
   where conversation_id = p_conversation_id and user_id = auth.uid() and read_at is null;
end;
$$;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- New message in an open chat -> one notification until the chat is read
-- ---------------------------------------------------------------------------
create function public._on_message_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  c record;
  recipient uuid;
  sender_name text;
begin
  select cv.id, cv.status, cv.customer_id, cv.barber_id, br.profile_id, br.display_name into c
    from public.conversations cv join public.barbers br on br.id = cv.barber_id
   where cv.id = new.conversation_id;
  if c.status <> 'accepted' then return new; end if; -- the request itself is notified by request_chat

  if new.sender_id = c.customer_id then
    recipient := c.profile_id;
    select public.short_display_name(p.full_name) into sender_name from public.profiles p where p.id = new.sender_id;
  else
    recipient := c.customer_id;
    sender_name := c.display_name;
  end if;

  if exists (select 1 from public.notifications n
              where n.user_id = recipient and n.conversation_id = c.id
                and n.type = 'chat_message' and n.read_at is null) then
    return new;
  end if;
  perform public._notify_chat(recipient, 'chat_message', 'Nytt meddelande från ' || coalesce(sender_name, 'Cutline'),
    public._message_preview(new.body), c.id, c.barber_id);
  return new;
end;
$$;
revoke all on function public._on_message_insert() from public, anon, authenticated;
create trigger messages_notify
  after insert on public.messages
  for each row execute function public._on_message_insert();
