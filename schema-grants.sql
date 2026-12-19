-- Run this after the other schema files: Dashboard → SQL Editor → New query → paste → Run.
-- Newer Supabase projects don't automatically grant table access to the API roles,
-- so the RLS policies alone aren't enough.

grant usage on schema public to anon, authenticated, service_role;

-- The public page can only READ (no insert/update/delete).
grant select on friends, places, reviews to anon, authenticated;

-- The Edge Function uses service_role and does all the writing.
grant all on friends, places, reviews, meal_codes to service_role;
