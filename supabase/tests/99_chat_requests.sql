-- Chat requests: a customer asks, the barber decides, only open chats take messages.
begin;

do $$
declare
  oskar uuid := 'c0000000-0000-4000-8000-000000000001';
  viktor uuid := 'c0000000-0000-4000-8000-000000000002';
  adam uuid := 'a0000000-0000-4000-8000-000000000001';
  adam_barber uuid := 'b0000000-0000-4000-8000-000000000001';
  conv uuid;
  r record;
  n int;
begin
  -- Oskar asks to chat.
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);

  begin
    insert into public.conversations (customer_id, barber_id) values (oskar, adam_barber);
    raise exception 'client created a conversation directly';
  exception when insufficient_privilege then null; end;
  begin
    perform public.request_chat(adam_barber, '   ');
    raise exception 'empty request accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid_input' then raise; end if;
  end;
  begin
    perform public.request_chat(adam_barber, repeat('x', 501));
    raise exception 'long request accepted';
  exception when raise_exception then
    if sqlerrm <> 'chat_message_too_long' then raise; end if;
  end;

  conv := public.request_chat(adam_barber, 'Hej! Klipper du lockigt hår?');
  select * into r from public.get_my_conversations(conv);
  if r.status <> 'pending' or r.my_side <> 'customer' or r.other_name <> 'Adam Lindqvist' or r.last_message <> 'Hej! Klipper du lockigt hår?' then
    raise exception 'customer view wrong: %', row_to_json(r);
  end if;

  -- While pending, the customer cannot write more.
  begin
    insert into public.messages (conversation_id, body) values (conv, 'Hallå?');
    raise exception 'message sent before the barber accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.request_chat(adam_barber, 'Igen');
    raise exception 'second request accepted';
  exception when raise_exception then
    if sqlerrm <> 'chat_request_pending' then raise; end if;
  end;
  -- Only the barber may answer.
  begin
    perform public.respond_chat_request(conv, true);
    raise exception 'customer accepted own request';
  exception when raise_exception then
    if sqlerrm <> 'forbidden' then raise; end if;
  end;

  -- Others see nothing.
  perform set_config('request.jwt.claims', json_build_object('sub', viktor, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.get_my_conversations()) or exists (select 1 from public.messages where conversation_id = conv) then
    raise exception 'another customer sees the chat';
  end if;
  begin
    perform public.mark_conversation_read(conv);
    raise exception 'outsider marked the chat read';
  exception when raise_exception then
    if sqlerrm <> 'forbidden' then raise; end if;
  end;

  -- The barber got one notification and sees the request with the customer's short name.
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  select * into r from public.get_my_conversations(conv);
  if r.status <> 'pending' or r.my_side <> 'barber' or r.other_name <> 'Oskar H.' or r.unread_count <> 1 then
    raise exception 'barber view wrong: %', row_to_json(r);
  end if;
  if (select count(*) from public.notifications where user_id = adam and type = 'chat_request' and conversation_id = conv) <> 1 then
    raise exception 'barber not notified of the request';
  end if;
  begin
    insert into public.messages (conversation_id, body) values (conv, 'Hej!');
    raise exception 'barber wrote before accepting';
  exception when insufficient_privilege then null; end;

  perform public.respond_chat_request(conv, true);
  insert into public.messages (conversation_id, body) values (conv, 'Ja, absolut!');
  insert into public.messages (conversation_id, body) values (conv, 'Välkommen in.');

  -- Customer: told about the answer, one notification for two messages, can now write.
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  if (select count(*) from public.notifications where user_id = oskar and type = 'chat_accepted') <> 1 then
    raise exception 'customer not told about the acceptance';
  end if;
  if (select count(*) from public.notifications where user_id = oskar and type = 'chat_message') <> 1 then
    raise exception 'expected one message notification until read';
  end if;
  select * into r from public.get_my_conversations(conv);
  if r.unread_count <> 2 or r.last_message <> 'Välkommen in.' or r.last_sender_is_me then raise exception 'unread wrong: %', row_to_json(r); end if;
  perform public.mark_conversation_read(conv);
  if (select unread_count from public.get_my_conversations(conv)) <> 0 then raise exception 'not marked read'; end if;
  if exists (select 1 from public.notifications where user_id = oskar and conversation_id = conv and read_at is null) then
    raise exception 'chat notifications not marked read';
  end if;
  insert into public.messages (conversation_id, body) values (conv, 'Tack!');
  -- Asking again when the chat is open just returns it.
  if public.request_chat(adam_barber, 'Hej igen') <> conv then raise exception 'open chat not reused'; end if;

  -- The barber closes the chat: nobody can write, and the customer cannot ask again.
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  perform public.respond_chat_request(conv, false);
  begin
    insert into public.messages (conversation_id, body) values (conv, 'Efter stängning');
    raise exception 'barber wrote in a closed chat';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', oskar, 'role', 'authenticated')::text, true);
  begin
    insert into public.messages (conversation_id, body) values (conv, 'Hallå?');
    raise exception 'customer wrote in a closed chat';
  exception when insufficient_privilege then null; end;
  begin
    perform public.request_chat(adam_barber, 'Snälla');
    raise exception 'request after decline accepted';
  exception when raise_exception then
    if sqlerrm <> 'chat_request_declined' then raise; end if;
  end;
  -- The customer still sees the closed chat and can report the barber's messages.
  if (select status from public.get_my_conversations(conv)) <> 'declined' then raise exception 'closed chat hidden'; end if;
  perform public.report_content('message', (select id from public.messages where conversation_id = conv and sender_id = adam limit 1), 'spam', null);

  -- A barber cannot ask to chat, and nobody can ask themselves.
  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  begin
    perform public.request_chat(adam_barber, 'Hej mig');
    raise exception 'barber chatted with self';
  exception when raise_exception then
    if sqlerrm <> 'cannot_chat_self' then raise; end if;
  end;
  reset role;

  -- Spam limit: 10 new requests a day. Make enough extra barbers by copying Adam's profile.
  update public.barbers set status = 'active';
  for n in 1..6 loop
    insert into auth.users (id, email, raw_user_meta_data)
    values (('f0000000-0000-4000-8000-00000000000' || n)::uuid, 'extra' || n || '@example.com', '{"role":"barber","full_name":"Extra Frisör"}');
    insert into public.barbers (id, profile_id, display_name, address, area, city, latitude, longitude, status)
    select ('f1000000-0000-4000-8000-00000000000' || n)::uuid, ('f0000000-0000-4000-8000-00000000000' || n)::uuid,
           'Extra ' || n, b.address, b.area, b.city, b.latitude, b.longitude, 'active'
      from public.barbers b where b.id = adam_barber;
  end loop;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', viktor, 'role', 'authenticated')::text, true);
  n := 0;
  begin
    for r in select id from public.barbers where id <> adam_barber order by id loop
      perform public.request_chat(r.id, 'Hej!');
      n := n + 1;
    end loop;
  exception when raise_exception then
    if sqlerrm <> 'too_many_chat_requests' then raise; end if;
  end;
  if n > 10 then raise exception 'spam limit not applied (% requests)', n; end if;
  reset role;

  -- Guests cannot use any of it.
  set local role anon;
  begin
    perform public.request_chat(adam_barber, 'Hej');
    raise exception 'anon requested a chat';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;
rollback;

select 'chat request tests passed';
