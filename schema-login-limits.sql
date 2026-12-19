-- Wrong admin login attempts, used to block brute force (see startAttempt in
-- supabase/functions/api/index.ts). Only the Edge Function (service role) uses it.
-- To unlock admin login early:  delete from login_failures;
create table login_failures (
  id uuid primary key,
  ip text not null,
  at timestamptz not null default now()
);
create index login_failures_at on login_failures (at);

alter table login_failures enable row level security; -- no policies: the public key can't touch it
grant all on login_failures to service_role;
