-- Run this once in Supabase: Dashboard → SQL Editor → New query → paste → Run.

create table friends (
  name text primary key
);

create table places (
  id   uuid primary key default gen_random_uuid(),
  name text not null,
  area text not null default '',
  kind text not null default ''
);

create table reviews (
  place_id   uuid not null references places(id) on delete cascade,
  friend     text not null references friends(name),
  stars      int  not null check (stars between 1 and 5),
  comment    text not null default '',
  created_at timestamptz not null default now(),
  primary key (place_id, friend)  -- one review per friend per place
);

-- Row Level Security. There are no logins ("pick your name"), so anyone who
-- has the page URL can read and write. No one can delete through the app.
alter table friends enable row level security;
alter table places  enable row level security;
alter table reviews enable row level security;

create policy "read friends"   on friends for select to anon using (true);
create policy "add friends"    on friends for insert to anon with check (true);

create policy "read places"    on places  for select to anon using (true);
create policy "add places"     on places  for insert to anon with check (true);

create policy "read reviews"   on reviews for select to anon using (true);
create policy "add reviews"    on reviews for insert to anon with check (true);
create policy "edit reviews"   on reviews for update to anon using (true) with check (true);
