-- =============================================================================
-- Cutline: profile photos, cover images and portfolio (Phase 6)
--
-- Image columns can no longer be written directly. They are set through
-- functions that only accept a file the caller has already uploaded to their
-- own Storage folder. That way no one can point a profile at an arbitrary
-- external URL (tracking pixels, offensive content hosted elsewhere).
--
-- Stored value: "<bucket>/<user id>/<file>" (a Storage path). The app turns
-- it into a public URL. Seed/demo rows may still hold full https URLs.
-- =============================================================================

revoke update (avatar_url) on public.profiles from authenticated;
revoke insert (avatar_url, cover_url) on public.barbers from authenticated;
revoke update (avatar_url, cover_url) on public.barbers from authenticated;
revoke insert on public.barber_portfolio from authenticated;

-- Max portfolio size per barber.
create function public.portfolio_limit() returns int language sql immutable as $$ select 24 $$;

-- Validates that p_path is a finished upload in the caller's own folder of p_bucket.
create function public._require_own_upload(p_bucket text, p_path text)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if p_path is null
     or p_path !~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,100}\.(jpg|jpeg|png|webp)$'
     or split_part(p_path, '/', 1) <> auth.uid()::text then
    raise exception 'invalid_image';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = p_bucket and o.name = p_path) then
    raise exception 'invalid_image';
  end if;
end;
$$;

-- Customer or barber: personal profile photo.
create function public.set_my_avatar(p_path text)
returns public.profiles
language plpgsql volatile security definer set search_path = ''
as $$
declare
  result public.profiles;
begin
  if p_path is null then
    update public.profiles set avatar_url = null where id = auth.uid() returning * into result;
  else
    perform public._require_own_upload('avatars', p_path);
    update public.profiles set avatar_url = 'avatars/' || p_path where id = auth.uid() returning * into result;
  end if;
  if result.id is null then
    raise exception 'not_authenticated';
  end if;
  return result;
end;
$$;

-- Barber: avatar ('avatar') or cover ('cover') of their own barber profile.
create function public.set_barber_image(p_barber_id uuid, p_kind text, p_path text)
returns public.barbers
language plpgsql volatile security definer set search_path = ''
as $$
declare
  result public.barbers;
  bucket text := case p_kind when 'avatar' then 'avatars' when 'cover' then 'portfolio' end;
  value text;
begin
  if bucket is null then
    raise exception 'invalid_input';
  end if;
  if not public.owns_barber(p_barber_id) then
    raise exception 'forbidden';
  end if;
  if p_path is not null then
    perform public._require_own_upload(bucket, p_path);
    value := bucket || '/' || p_path;
  end if;
  if p_kind = 'avatar' then
    update public.barbers set avatar_url = value where id = p_barber_id returning * into result;
  else
    update public.barbers set cover_url = value where id = p_barber_id returning * into result;
  end if;
  return result;
end;
$$;

-- Barber: add an uploaded photo to their portfolio.
create function public.add_portfolio_photo(p_barber_id uuid, p_path text, p_caption text default null)
returns public.barber_portfolio
language plpgsql volatile security definer set search_path = ''
as $$
declare
  result public.barber_portfolio;
  n int;
begin
  if not public.owns_barber(p_barber_id) then
    raise exception 'forbidden';
  end if;
  perform public._require_own_upload('portfolio', p_path);
  if p_caption is not null and char_length(p_caption) > 140 then
    raise exception 'invalid_input';
  end if;

  -- Serialise concurrent adds for this barber so the limit holds.
  perform 1 from public.barbers where id = p_barber_id for update;
  select count(*) into n from public.barber_portfolio where barber_id = p_barber_id;
  if n >= public.portfolio_limit() then
    raise exception 'portfolio_full';
  end if;

  insert into public.barber_portfolio (barber_id, image_url, caption, sort_order)
  values (
    p_barber_id,
    'portfolio/' || p_path,
    nullif(trim(p_caption), ''),
    coalesce((select max(sort_order) + 1 from public.barber_portfolio where barber_id = p_barber_id), 0)
  )
  returning * into result;
  return result;
end;
$$;

revoke execute on function public.portfolio_limit(), public._require_own_upload(text, text),
  public.set_my_avatar(text), public.set_barber_image(uuid, text, text),
  public.add_portfolio_photo(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.portfolio_limit() to anon, authenticated;
grant execute on function public.set_my_avatar(text), public.set_barber_image(uuid, text, text),
  public.add_portfolio_photo(uuid, text, text)
  to authenticated;
