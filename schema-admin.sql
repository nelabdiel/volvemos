-- Run this AFTER schema.sql: Dashboard → SQL Editor → New query → paste → Run.
-- From now on the public (anon) key can only READ. All writes go through the
-- "api" Edge Function, which checks the admin password or a meal code.

drop policy if exists "add friends"  on friends;
drop policy if exists "add places"   on places;
drop policy if exists "add reviews"  on reviews;
drop policy if exists "edit reviews" on reviews;

-- 60-minute codes the admin hands out after a meal. One code unlocks rating one place.
create table meal_codes (
  code       text primary key,
  place_id   uuid not null references places(id) on delete cascade,
  expires_at timestamptz not null
);

-- RLS on with no policies: the anon key cannot read or write codes at all.
-- Only the Edge Function (which uses the service role key) can.
alter table meal_codes enable row level security;
