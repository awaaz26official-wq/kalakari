-- KALAKARI starter schema (reconstructed to match SETUP.md and middleware.ts)
-- Run once in Supabase SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text default '',
  role text not null default 'scanner' check (role in ('admin', 'focal', 'scanner')),
  active boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  event_date date not null,
  venue text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.event_staff (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  staff_email text not null,
  role text not null check (role in ('admin', 'focal', 'scanner')),
  created_at timestamptz not null default now()
);

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  event_id uuid not null references public.events (id) on delete cascade,
  guest_name text not null,
  contact text default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'used', 'rejected')),
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- Automatically create a profile row when a new auth user is added
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role, active)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'scanner', false)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.event_staff enable row level security;
alter table public.tickets enable row level security;

create policy "Users can read own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Admins manage events"
  on public.events for all
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role = 'admin'));

create policy "Active staff read events"
  on public.events for select
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.active));

create policy "Admins manage event staff"
  on public.event_staff for all
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role = 'admin'));

create policy "Active staff read tickets"
  on public.tickets for select
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.active));

create policy "Active staff manage tickets"
  on public.tickets for all
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.active))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.active));
