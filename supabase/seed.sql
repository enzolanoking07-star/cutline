-- =============================================================================
-- Cutline: demo seed data (LOCAL / STAGING ONLY, never production)
-- Mirrors mobile/src/data/mockData.ts and uses the same barber ids.
-- Demo users have no password and cannot sign in; real accounts come from Auth.
-- Dates are relative to today (Europe/Stockholm) so the demo always has upcoming bookings.
-- =============================================================================

-- Helper: local Stockholm time N days from today
create function pg_temp.at_local(days integer, t time) returns timestamptz
language sql stable as $$ select ((current_date + days) + t) at time zone 'Europe/Stockholm' $$;

-- ---------------------------------------------------------------------------
-- Users → profiles (created by the on_auth_user_created trigger)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('c0000000-0000-4000-8000-000000000001', 'oskar.holm@example.com',  '{"role":"customer","full_name":"Oskar Holm"}'),
  ('c0000000-0000-4000-8000-000000000002', 'viktor.lund@example.com', '{"role":"customer","full_name":"Viktor Lund"}'),
  ('c0000000-0000-4000-8000-000000000003', 'samir.h@example.com',     '{"role":"customer","full_name":"Samir Haddad"}'),
  ('c0000000-0000-4000-8000-000000000004', 'gustav.ek@example.com',   '{"role":"customer","full_name":"Gustav Ek"}'),
  ('c0000000-0000-4000-8000-000000000005', 'daniel.ross@example.com', '{"role":"customer","full_name":"Daniel Ross"}'),
  ('c0000000-0000-4000-8000-000000000006', 'isak.berg@example.com',   '{"role":"customer","full_name":"Isak Berg"}'),
  ('a0000000-0000-4000-8000-000000000001', 'adam@example.com',   '{"role":"barber","full_name":"Adam Lindqvist"}'),
  ('a0000000-0000-4000-8000-000000000002', 'yusuf@example.com',  '{"role":"barber","full_name":"Yusuf Demir"}'),
  ('a0000000-0000-4000-8000-000000000003', 'elin@example.com',   '{"role":"barber","full_name":"Elin Berg"}'),
  ('a0000000-0000-4000-8000-000000000004', 'marcus@example.com', '{"role":"barber","full_name":"Marcus Okafor"}'),
  ('a0000000-0000-4000-8000-000000000005', 'johan@example.com',  '{"role":"barber","full_name":"Johan Ek"}'),
  ('a0000000-0000-4000-8000-000000000006', 'ali@example.com',    '{"role":"barber","full_name":"Ali Haddad"}'),
  ('a0000000-0000-4000-8000-000000000007', 'sara@example.com',   '{"role":"barber","full_name":"Sara Nilsson"}'),
  ('a0000000-0000-4000-8000-000000000008', 'nico@example.com',   '{"role":"barber","full_name":"Nico Andersson"}'),
  ('e0000000-0000-4000-8000-000000000001', 'admin@example.com',  '{"full_name":"Cutline Admin"}');

-- Admin role can only be granted by the service role (never through sign-up metadata).
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
update public.profiles set role = 'admin' where id = 'e0000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claims', '{}', false);

update public.profiles set phone = '+46 70 123 45 67', city = 'Stockholm',
       avatar_url = 'https://randomuser.me/api/portraits/men/22.jpg'
 where id = 'c0000000-0000-4000-8000-000000000001';

-- ---------------------------------------------------------------------------
-- Barbers
-- ---------------------------------------------------------------------------
insert into public.barbers (id, profile_id, display_name, bio, years_experience, specialties, address, area,
                            latitude, longitude, avatar_url, cover_url, status, is_verified, profile_views, created_at) values
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Adam Lindqvist',
   'Classic and modern cuts with a focus on precise fades. Trained in London, cutting in Södermalm since 2018. Relaxed chair, honest advice, no rush.',
   9, '{"Skin fades","Scissor cuts","Beard sculpting"}', 'Götgatan 48', 'Södermalm', 59.3125, 18.0738,
   'https://randomuser.me/api/portraits/men/32.jpg', 'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=800&q=70',
   'active', true, 1843, now() - interval '900 days'),
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'Yusuf Demir',
   'Fast, sharp and affordable. Specialist in tapers and textured crops. Walk-in style service, but booking guarantees your spot.',
   6, '{"Tapers","Textured crops","Line-ups"}', 'Sveavägen 112', 'Vasastan', 59.3446, 18.0535,
   'https://randomuser.me/api/portraits/men/45.jpg', 'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=800&q=70',
   'active', true, 2610, now() - interval '620 days'),
  ('b0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000003', 'Elin Berg',
   'Scissor-first barber for longer styles, curly hair and soft, grown-out shapes. I take the time to understand how your hair actually behaves.',
   11, '{"Curly hair","Long styles","Scissor cuts"}', 'Odengatan 21', 'Vasastan', 59.3456, 18.0662,
   'https://randomuser.me/api/portraits/women/44.jpg', 'https://images.unsplash.com/photo-1512690459411-b9245aed614b?auto=format&fit=crop&w=800&q=70',
   'active', true, 1390, now() - interval '1100 days'),
  ('b0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000004', 'Marcus Okafor',
   'Afro hair specialist. Sponge twists, designs and razor-sharp shape-ups. Products for coarse and coily hair always on hand.',
   8, '{"Afro hair","Designs","Shape-ups"}', 'Rinkebytorget 3', 'Rinkeby', 59.3887, 17.9286,
   'https://randomuser.me/api/portraits/men/75.jpg', 'https://images.unsplash.com/photo-1593702275687-f8b402bf1fb5?auto=format&fit=crop&w=800&q=70',
   'active', true, 1985, now() - interval '780 days'),
  ('b0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000005', 'Johan Ek',
   'Traditional gentleman''s barber. Hot towel shaves, classic side parts and pompadours. Coffee is on the house.',
   17, '{"Hot towel shave","Classic cuts","Pompadour"}', 'Strandvägen 7', 'Östermalm', 59.3326, 18.0838,
   'https://randomuser.me/api/portraits/men/11.jpg', 'https://images.unsplash.com/photo-1567894340315-735d7c361db0?auto=format&fit=crop&w=800&q=70',
   'active', true, 870, now() - interval '1500 days'),
  ('b0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000006', 'Ali Haddad',
   'New to Cutline, not to cutting. Six years in a busy Malmö shop, now independent in Kungsholmen. Opening offer on all fades.',
   6, '{"Fades","Beard","Student prices"}', 'Fleminggatan 33', 'Kungsholmen', 59.3332, 18.0378,
   'https://randomuser.me/api/portraits/men/86.jpg', 'https://images.unsplash.com/photo-1622286342621-4bd786c2447c?auto=format&fit=crop&w=800&q=70',
   'active', false, 144, now() - interval '12 days'),
  ('b0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000007', 'Sara Nilsson',
   'Short-hair specialist for all genders. Buzz cuts, pixie cuts and clean undercuts. Calm, sensory-friendly studio.',
   7, '{"Buzz cuts","Pixie cuts","Undercuts"}', 'Hornsgatan 92', 'Hornstull', 59.3172, 18.0358,
   'https://randomuser.me/api/portraits/women/68.jpg', 'https://images.unsplash.com/photo-1622287162716-f311baa1a2b8?auto=format&fit=crop&w=800&q=70',
   'active', true, 1102, now() - interval '500 days'),
  ('b0000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000008', 'Nico Andersson',
   'Just launched. Mobile-friendly prices for students and anyone on a budget. Clean, simple cuts done properly.',
   3, '{"Budget cuts","Crew cuts"}', 'Medborgarplatsen 4', 'Södermalm', 59.3142, 18.0716,
   'https://randomuser.me/api/portraits/men/52.jpg', 'https://images.unsplash.com/photo-1517832606299-7ae9b720a186?auto=format&fit=crop&w=800&q=70',
   'active', false, 38, now() - interval '4 days');

-- ---------------------------------------------------------------------------
-- Services (ids: d<barber>-…-<n>)
-- ---------------------------------------------------------------------------
insert into public.barber_services (id, barber_id, name, description, duration_minutes, price_minor, sort_order) values
  ('d0000001-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'Haircut', 'Consultation, wash, cut and style.', 45, 35000, 1),
  ('d0000001-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 'Skin fade', 'Foil-shaver finish with a crisp line-up.', 50, 39000, 2),
  ('d0000001-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001', 'Beard trim & shape', null, 25, 22000, 3),
  ('d0000001-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000001', 'Haircut + beard', null, 70, 52000, 4),
  ('d0000002-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'Haircut', null, 30, 25000, 1),
  ('d0000002-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'Taper fade', null, 40, 29000, 2),
  ('d0000002-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000002', 'Kids cut (under 12)', null, 25, 19000, 3),
  ('d0000002-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000002', 'Line-up only', null, 15, 12000, 4),
  ('d0000003-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000003', 'Scissor cut', 'Detailed scissor work, wash and finish.', 60, 45000, 1),
  ('d0000003-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003', 'Curly cut', null, 75, 52000, 2),
  ('d0000003-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000003', 'Fringe & tidy-up', null, 20, 18000, 3),
  ('d0000004-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000004', 'Haircut', null, 40, 26000, 1),
  ('d0000004-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000004', 'Cut + design', null, 60, 36000, 2),
  ('d0000004-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000004', 'Sponge twists', null, 45, 30000, 3),
  ('d0000004-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000004', 'Beard line-up', null, 15, 13000, 4),
  ('d0000005-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000005', 'Classic cut', null, 45, 42000, 1),
  ('d0000005-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000005', 'Hot towel shave', null, 40, 38000, 2),
  ('d0000005-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000005', 'The full service', 'Cut, hot towel shave and facial massage.', 90, 72000, 3),
  ('d0000006-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000006', 'Haircut', null, 30, 19900, 1),
  ('d0000006-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000006', 'Fade', null, 40, 22900, 2),
  ('d0000006-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000006', 'Haircut + beard', null, 50, 29900, 3),
  ('d0000007-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000007', 'Short cut', null, 40, 32000, 1),
  ('d0000007-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000007', 'Buzz cut', null, 20, 18000, 2),
  ('d0000007-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000007', 'Undercut + style', null, 50, 38000, 3),
  ('d0000008-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000008', 'Haircut', null, 30, 17900, 1),
  ('d0000008-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000008', 'Crew cut', null, 25, 15900, 2);

-- ---------------------------------------------------------------------------
-- Working hours
-- ---------------------------------------------------------------------------
insert into public.availability (barber_id, weekday, start_time, end_time)
select b, d, s::time, e::time
  from (values
    ('b0000000-0000-4000-8000-000000000001'::uuid, '{1,2,3,4,5,6}'::int[], '09:00', '18:00'),
    ('b0000000-0000-4000-8000-000000000002'::uuid, '{1,2,3,4,5,6}'::int[], '10:00', '19:00'),
    ('b0000000-0000-4000-8000-000000000003'::uuid, '{2,3,4,5,6}'::int[],   '09:00', '17:00'),
    ('b0000000-0000-4000-8000-000000000004'::uuid, '{1,2,3,4,5,6}'::int[], '11:00', '20:00'),
    ('b0000000-0000-4000-8000-000000000005'::uuid, '{1,2,3,4,5}'::int[],   '08:00', '16:00'),
    ('b0000000-0000-4000-8000-000000000006'::uuid, '{0,1,2,3,4,5,6}'::int[], '10:00', '18:00'),
    ('b0000000-0000-4000-8000-000000000007'::uuid, '{2,3,4,5,6}'::int[],   '10:00', '18:00'),
    ('b0000000-0000-4000-8000-000000000008'::uuid, '{1,2,3,4,5}'::int[],   '12:00', '20:00')
  ) as v(b, days, s, e),
  unnest(v.days) as d;

-- ---------------------------------------------------------------------------
-- Portfolio
-- ---------------------------------------------------------------------------
insert into public.barber_portfolio (barber_id, image_url, sort_order)
select b.id,
       'https://images.unsplash.com/photo-' || p.photo || '?auto=format&fit=crop&w=800&q=70',
       p.ord
  from public.barbers b
  cross join lateral (
    select photo, ord from unnest(array[
      '1503951914875-452162b0f3f1','1621605815971-fbc98d665033','1605497788044-5a32c7078486',
      '1517832606299-7ae9b720a186','1567894340315-735d7c361db0','1585747860715-2ba37e788b70'
    ]) with ordinality as x(photo, ord)
    where ord <= case when b.rating_count = 0 and b.created_at > now() - interval '7 days' then 2 else 4 end
  ) p;

-- ---------------------------------------------------------------------------
-- Historical completed bookings + verified reviews (drive rating aggregates)
-- ---------------------------------------------------------------------------
with plan(barber_no, n_reviews, low_score_every) as (
  values (1, 6, 0), (2, 6, 3), (3, 5, 0), (4, 6, 4), (5, 4, 2), (6, 3, 0), (7, 5, 5)
),
rows as (
  select format('b0000000-0000-4000-8000-%s', lpad(p.barber_no::text, 12, '0'))::uuid as barber_id,
         format('d%s-0000-4000-8000-000000000001', lpad(p.barber_no::text, 7, '0'))::uuid as service_id,
         format('c0000000-0000-4000-8000-%s', lpad((2 + (i % 5))::text, 12, '0'))::uuid as customer_id,
         i,
         case when p.low_score_every > 0 and i % p.low_score_every = 0 then 4 else 5 end as rating
    from plan p, generate_series(1, p.n_reviews) as i
),
inserted as (
  insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes,
                               starts_at, ends_at, status, created_at)
  select r.barber_id, r.customer_id, s.id, s.name, s.price_minor, s.duration_minutes,
         pg_temp.at_local(-(r.i * 6), '12:00'),
         pg_temp.at_local(-(r.i * 6), '12:00') + make_interval(mins => s.duration_minutes),
         'completed', now() - make_interval(days => r.i * 6 + 2)
    from rows r join public.barber_services s on s.id = r.service_id
  returning id, barber_id, customer_id, starts_at
)
insert into public.reviews (booking_id, barber_id, customer_id, rating, author_name, comment, created_at)
select ins.id, ins.barber_id, ins.customer_id, r.rating,
       public.short_display_name((select p.full_name from public.profiles p where p.id = ins.customer_id)),
       (array[
         'Best fade I have had in Stockholm. Took his time and the result held up for weeks.',
         'On time, friendly and really listened to what I wanted. Booked again straight away.',
         'Great value for the price. Clean studio and a sharp finish.',
         'Explained how to style it at home. Very professional.',
         'Solid cut, slightly late start but made up for it with the detail.',
         'Easily the most relaxed barber visit I have had.'
       ])[1 + (r.i % 6)],
       ins.starts_at + interval '1 day'
  from inserted ins
  join rows r on r.barber_id = ins.barber_id and r.customer_id = ins.customer_id
             and pg_temp.at_local(-(r.i * 6), '12:00') = ins.starts_at;

-- ---------------------------------------------------------------------------
-- Demo customer (Oskar) and demo barber (Adam) bookings
-- ---------------------------------------------------------------------------
insert into public.bookings (barber_id, customer_id, service_id, service_name, price_minor, duration_minutes,
                             starts_at, ends_at, status, created_at)
select s.barber_id, v.customer_id::uuid, s.id, s.name, s.price_minor, s.duration_minutes,
       pg_temp.at_local(v.days, v.t::time),
       pg_temp.at_local(v.days, v.t::time) + make_interval(mins => s.duration_minutes),
       v.status::public.booking_status, now() - interval '2 days'
  from (values
    -- Oskar
    ('c0000000-0000-4000-8000-000000000001', 'd0000001-0000-4000-8000-000000000002',   2, '11:00', 'confirmed'),
    ('c0000000-0000-4000-8000-000000000001', 'd0000003-0000-4000-8000-000000000001',   9, '14:00', 'pending'),
    ('c0000000-0000-4000-8000-000000000001', 'd0000002-0000-4000-8000-000000000001', -21, '16:00', 'completed'),
    ('c0000000-0000-4000-8000-000000000001', 'd0000005-0000-4000-8000-000000000003', -48, '09:00', 'completed'),
    ('c0000000-0000-4000-8000-000000000001', 'd0000004-0000-4000-8000-000000000001', -70, '13:00', 'cancelled_by_customer'),
    -- Adam's calendar
    ('c0000000-0000-4000-8000-000000000002', 'd0000001-0000-4000-8000-000000000001',   0, '15:00', 'confirmed'),
    ('c0000000-0000-4000-8000-000000000003', 'd0000001-0000-4000-8000-000000000004',   1, '10:00', 'confirmed'),
    ('c0000000-0000-4000-8000-000000000004', 'd0000001-0000-4000-8000-000000000003',   1, '13:30', 'pending'),
    ('c0000000-0000-4000-8000-000000000005', 'd0000001-0000-4000-8000-000000000001',   3, '09:30', 'pending'),
    ('c0000000-0000-4000-8000-000000000006', 'd0000001-0000-4000-8000-000000000002',   4, '16:00', 'confirmed')
  ) as v(customer_id, service_id, days, t, status)
  join public.barber_services s on s.id = v.service_id::uuid;
