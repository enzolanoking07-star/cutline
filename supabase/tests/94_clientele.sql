-- =============================================================================
-- Clientele (men / women / kids): owner-editable, validated, search filter
-- =============================================================================
begin;
do $$
declare
  adam  constant uuid := 'a0000000-0000-4000-8000-000000000001';
  adam_barber constant uuid := 'b0000000-0000-4000-8000-000000000001';
  n_all int;
  n_women int;
begin
  if (select clientele from public.barbers where id = adam_barber) <> array['men'] then
    raise exception 'existing barbers default to men';
  end if;

  set local role anon;
  select count(*) into n_all from public.search_barbers(59.33, 18.06);
  if (select count(*) from public.search_barbers(59.33, 18.06, p_clientele => 'women')) <> 0 then
    raise exception 'women filter should match nobody yet';
  end if;
  begin
    perform * from public.search_barbers(59.33, 18.06, p_clientele => 'pets');
    raise exception 'bad clientele accepted';
  exception when others then
    if sqlerrm <> 'invalid_input' then raise; end if;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', adam, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.barbers set clientele = array['men', 'women'] where id = adam_barber;
  begin
    update public.barbers set clientele = array['robots'] where id = adam_barber;
    raise exception 'invalid clientele saved';
  exception when check_violation then null;
  end;
  begin
    update public.barbers set clientele = '{}' where id = adam_barber;
    raise exception 'empty clientele saved';
  exception when check_violation then null;
  end;
  reset role;

  set local role anon;
  select count(*) into n_women from public.search_barbers(59.33, 18.06, p_clientele => 'women');
  if n_women <> 1 then raise exception 'women filter: %', n_women; end if;
  if (select count(*) from public.search_barbers(59.33, 18.06, p_clientele => 'men')) <> n_all then
    raise exception 'men filter should keep everyone';
  end if;
  reset role;
end;
$$;
rollback;
select 'clientele tests passed';
