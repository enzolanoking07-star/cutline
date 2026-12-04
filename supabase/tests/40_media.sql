-- =============================================================================
-- Phase 6: images can only be set from the caller's own finished uploads
-- =============================================================================
begin;
set local role authenticated;
-- Adam (barber b…01, user a…01)
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

do $$
declare
  me constant text := 'a0000000-0000-4000-8000-000000000001';
  other constant text := 'a0000000-0000-4000-8000-000000000002';
  b public.barbers;
  p public.profiles;
  item public.barber_portfolio;
  n int;
begin
  -- direct writes to image columns are no longer allowed
  begin
    update public.barbers set avatar_url = 'https://evil.example/x.png' where id = 'b0000000-0000-4000-8000-000000000001';
    raise exception 'direct avatar update allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.profiles set avatar_url = 'https://evil.example/x.png' where id = me::uuid;
    raise exception 'direct profile avatar update allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.barber_portfolio (barber_id, image_url) values ('b0000000-0000-4000-8000-000000000001', 'https://evil.example/x.png');
    raise exception 'direct portfolio insert allowed';
  exception when insufficient_privilege then null; end;

  -- upload then attach
  insert into storage.objects (bucket_id, name) values ('avatars', me || '/avatar-1.jpg'), ('portfolio', me || '/cover-1.jpg'), ('portfolio', me || '/p-1.jpg');

  b := public.set_barber_image('b0000000-0000-4000-8000-000000000001', 'avatar', me || '/avatar-1.jpg');
  if b.avatar_url <> 'avatars/' || me || '/avatar-1.jpg' then raise exception 'avatar not set: %', b.avatar_url; end if;
  b := public.set_barber_image('b0000000-0000-4000-8000-000000000001', 'cover', me || '/cover-1.jpg');
  if b.cover_url <> 'portfolio/' || me || '/cover-1.jpg' then raise exception 'cover not set'; end if;
  p := public.set_my_avatar(me || '/avatar-1.jpg');
  if p.avatar_url is null then raise exception 'profile avatar not set'; end if;
  p := public.set_my_avatar(null);
  if p.avatar_url is not null then raise exception 'profile avatar not cleared'; end if;

  select count(*) into n from public.barber_portfolio where barber_id = 'b0000000-0000-4000-8000-000000000001';
  item := public.add_portfolio_photo('b0000000-0000-4000-8000-000000000001', me || '/p-1.jpg', '  Skin fade  ');
  if item.image_url <> 'portfolio/' || me || '/p-1.jpg' or item.caption <> 'Skin fade' or item.sort_order < n then
    raise exception 'portfolio add wrong: %', row_to_json(item);
  end if;

  -- a file that was never uploaded
  begin
    perform public.add_portfolio_photo('b0000000-0000-4000-8000-000000000001', me || '/missing.jpg');
    raise exception 'missing upload accepted';
  exception when others then if sqlerrm <> 'invalid_image' then raise; end if; end;

  -- someone else's file (even if it exists)
  reset role;
  insert into storage.objects (bucket_id, name) values ('portfolio', other || '/theirs.jpg');
  set local role authenticated;
  begin
    perform public.add_portfolio_photo('b0000000-0000-4000-8000-000000000001', other || '/theirs.jpg');
    raise exception 'foreign upload accepted';
  exception when others then if sqlerrm <> 'invalid_image' then raise; end if; end;

  -- path tricks and non-images
  begin
    perform public.add_portfolio_photo('b0000000-0000-4000-8000-000000000001', me || '/../x.jpg');
    raise exception 'path traversal accepted';
  exception when others then if sqlerrm <> 'invalid_image' then raise; end if; end;
  begin
    perform public.set_barber_image('b0000000-0000-4000-8000-000000000001', 'avatar', me || '/script.svg');
    raise exception 'svg accepted';
  exception when others then if sqlerrm <> 'invalid_image' then raise; end if; end;
  begin
    perform public.set_barber_image('b0000000-0000-4000-8000-000000000001', 'banner', null);
    raise exception 'bad kind accepted';
  exception when others then if sqlerrm <> 'invalid_input' then raise; end if; end;

  -- someone else's barber profile
  begin
    perform public.set_barber_image('b0000000-0000-4000-8000-000000000002', 'avatar', null);
    raise exception 'foreign barber image changed';
  exception when others then if sqlerrm <> 'forbidden' then raise; end if; end;
  begin
    perform public.add_portfolio_photo('b0000000-0000-4000-8000-000000000002', me || '/p-1.jpg');
    raise exception 'foreign portfolio add';
  exception when others then if sqlerrm <> 'forbidden' then raise; end if; end;

  -- owner can delete their own portfolio rows, not others'
  delete from public.barber_portfolio where id = item.id;
  if found is false then raise exception 'own delete failed'; end if;
  delete from public.barber_portfolio where barber_id = 'b0000000-0000-4000-8000-000000000002';
  reset role;
  if not exists (select 1 from public.barber_portfolio where barber_id = 'b0000000-0000-4000-8000-000000000002') then
    raise exception 'foreign portfolio rows deleted';
  end if;
  set local role authenticated;

  -- limit
  reset role;
  for i in 1..30 loop
    insert into storage.objects (bucket_id, name) values ('portfolio', me || '/bulk-' || i || '.jpg');
  end loop;
  set local role authenticated;
  begin
    for i in 1..30 loop
      perform public.add_portfolio_photo('b0000000-0000-4000-8000-000000000001', me || '/bulk-' || i || '.jpg');
    end loop;
    raise exception 'portfolio limit not enforced';
  exception when others then if sqlerrm <> 'portfolio_full' then raise; end if; end;
  -- (the failed loop rolled back with its sub-block; limit raised before exceeding 24)
end $$;

-- anon cannot call the functions
reset role;
set local role anon;
do $$
begin
  perform public.set_my_avatar(null);
  raise exception 'anon could call set_my_avatar';
exception when insufficient_privilege then null; end $$;
rollback;

select 'media tests passed';
