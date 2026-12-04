-- =============================================================================
-- Cutline: core schema
-- Tables, enums, constraints, indexes and timestamp triggers.
-- Access control lives in 20261204000002_security.sql; server-side business
-- logic (booking, reviews, search) in 20261204000003_functions.sql.
-- =============================================================================

create extension if not exists btree_gist with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('customer', 'barber', 'admin');
create type public.barber_status as enum ('pending_review', 'active', 'suspended');
create type public.booking_status as enum (
  'pending', 'confirmed', 'rejected',
  'cancelled_by_customer', 'cancelled_by_barber',
  'completed', 'no_show'
);
create type public.report_target as enum ('profile', 'barber', 'review', 'message');
create type public.report_status as enum ('open', 'reviewing', 'resolved', 'dismissed');

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
create function public.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user. Role is never writable by the user.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        public.user_role not null default 'customer',
  full_name   text not null default '' check (char_length(full_name) <= 80),
  phone       text check (phone is null or phone ~ '^\+?[0-9 ()-]{6,20}$'),
  avatar_url  text check (avatar_url is null or char_length(avatar_url) <= 500),
  city        text check (city is null or char_length(city) <= 60),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role);

-- ---------------------------------------------------------------------------
-- barbers: public marketplace profile, owned by a profile with role 'barber'.
-- Rating aggregates and moderation fields are maintained server-side only.
-- ---------------------------------------------------------------------------
create table public.barbers (
  id               uuid primary key default gen_random_uuid(),
  profile_id       uuid not null unique default auth.uid() references public.profiles (id) on delete cascade,
  display_name     text not null check (char_length(display_name) between 2 and 60),
  bio              text not null default '' check (char_length(bio) <= 600),
  years_experience smallint not null default 0 check (years_experience between 0 and 60),
  specialties      text[] not null default '{}' check (cardinality(specialties) <= 6),
  address          text not null default '' check (char_length(address) <= 120),
  area             text not null default '' check (char_length(area) <= 60),
  city             text not null default 'Stockholm' check (char_length(city) <= 60),
  latitude         double precision check (latitude between -90 and 90),
  longitude        double precision check (longitude between -180 and 180),
  timezone         text not null default 'Europe/Stockholm',
  avatar_url       text check (avatar_url is null or char_length(avatar_url) <= 500),
  cover_url        text check (cover_url is null or char_length(cover_url) <= 500),
  status           public.barber_status not null default 'pending_review',
  is_verified      boolean not null default false,
  rating_average   numeric(3, 2) not null default 0,
  rating_count     integer not null default 0,
  profile_views    integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((latitude is null) = (longitude is null))
);
create index barbers_status_idx on public.barbers (status);
create index barbers_location_idx on public.barbers (latitude, longitude) where status = 'active';

-- ---------------------------------------------------------------------------
-- barber_services: never hard-deleted (bookings reference them); use is_active.
-- Prices in minor units (öre). 50 kr – 5 000 kr.
-- ---------------------------------------------------------------------------
create table public.barber_services (
  id               uuid primary key default gen_random_uuid(),
  barber_id        uuid not null references public.barbers (id) on delete cascade,
  name             text not null check (char_length(name) between 2 and 50),
  description      text check (description is null or char_length(description) <= 200),
  duration_minutes smallint not null check (duration_minutes between 10 and 240),
  price_minor      integer not null check (price_minor between 5000 and 500000),
  is_active        boolean not null default true,
  sort_order       smallint not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index barber_services_barber_idx on public.barber_services (barber_id, sort_order) where is_active;

-- ---------------------------------------------------------------------------
-- barber_portfolio
-- ---------------------------------------------------------------------------
create table public.barber_portfolio (
  id          uuid primary key default gen_random_uuid(),
  barber_id   uuid not null references public.barbers (id) on delete cascade,
  image_url   text not null check (char_length(image_url) <= 500),
  caption     text check (caption is null or char_length(caption) <= 140),
  sort_order  smallint not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index barber_portfolio_barber_idx on public.barber_portfolio (barber_id, sort_order);

-- ---------------------------------------------------------------------------
-- availability: weekly working hours in the barber's local timezone.
-- weekday: 0 = Sunday … 6 = Saturday (matches JS Date.getDay and Postgres dow).
-- ---------------------------------------------------------------------------
create table public.availability (
  id          uuid primary key default gen_random_uuid(),
  barber_id   uuid not null references public.barbers (id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),
  start_time  time not null,
  end_time    time not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (start_time < end_time),
  unique (barber_id, weekday)
);

-- ---------------------------------------------------------------------------
-- bookings: created and transitioned only through server functions.
-- Service name, price and duration are snapshotted at booking time.
-- The exclusion constraint makes overlapping active bookings for the same
-- barber impossible, even under concurrent requests.
-- ---------------------------------------------------------------------------
create table public.bookings (
  id               uuid primary key default gen_random_uuid(),
  barber_id        uuid not null references public.barbers (id) on delete restrict,
  customer_id      uuid not null references public.profiles (id) on delete restrict,
  service_id       uuid not null references public.barber_services (id) on delete restrict,
  service_name     text not null,
  price_minor      integer not null check (price_minor > 0),
  duration_minutes smallint not null check (duration_minutes > 0),
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  slot             tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored,
  status           public.booking_status not null default 'pending',
  note             text check (note is null or char_length(note) <= 200),
  responded_at     timestamptz,
  cancelled_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (ends_at > starts_at),
  constraint bookings_no_overlap exclude using gist (
    barber_id with =,
    slot with &&
  ) where (status in ('pending', 'confirmed'))
);
create index bookings_customer_idx on public.bookings (customer_id, starts_at desc);
create index bookings_barber_idx on public.bookings (barber_id, starts_at);
create index bookings_service_idx on public.bookings (service_id);
create index bookings_status_idx on public.bookings (status, starts_at);

-- ---------------------------------------------------------------------------
-- reviews: exactly one per completed booking (enforced in submit_review()).
-- ---------------------------------------------------------------------------
create table public.reviews (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null unique references public.bookings (id) on delete cascade,
  barber_id    uuid not null references public.barbers (id) on delete cascade,
  customer_id  uuid not null references public.profiles (id) on delete cascade,
  rating       smallint not null check (rating between 1 and 5),
  comment      text not null default '' check (char_length(comment) <= 1000),
  -- Public display name ("Erik S."): customer profiles themselves are private.
  author_name  text not null default '' check (char_length(author_name) <= 40),
  is_hidden    boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index reviews_barber_idx on public.reviews (barber_id, created_at desc) where not is_hidden;
create index reviews_customer_idx on public.reviews (customer_id);

-- ---------------------------------------------------------------------------
-- conversations & messages (customer ↔ barber)
-- ---------------------------------------------------------------------------
create table public.conversations (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references public.profiles (id) on delete cascade,
  barber_id        uuid not null references public.barbers (id) on delete cascade,
  booking_id       uuid references public.bookings (id) on delete set null,
  last_message_at  timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (customer_id, barber_id)
);
create index conversations_barber_idx on public.conversations (barber_id, last_message_at desc);
create index conversations_booking_idx on public.conversations (booking_id);

create table public.messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references public.conversations (id) on delete cascade,
  sender_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body             text not null check (char_length(btrim(body)) between 1 and 2000),
  read_at          timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);
create index messages_sender_idx on public.messages (sender_id);

-- ---------------------------------------------------------------------------
-- reports: user-submitted moderation reports, handled in the admin dashboard.
-- ---------------------------------------------------------------------------
create table public.reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type  public.report_target not null,
  target_id    uuid not null,
  reason       text not null check (char_length(reason) between 3 and 100),
  details      text check (details is null or char_length(details) <= 1000),
  status       public.report_status not null default 'open',
  resolved_by  uuid references public.profiles (id) on delete set null,
  resolved_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index reports_status_idx on public.reports (status, created_at desc);
create index reports_target_idx on public.reports (target_type, target_id);
create index reports_reporter_idx on public.reports (reporter_id);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles','barbers','barber_services','barber_portfolio','availability',
                           'bookings','reviews','conversations','messages','reports']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
                   t || '_set_updated_at', t);
  end loop;
end;
$$;
