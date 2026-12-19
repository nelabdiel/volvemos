-- Run this after schema-cities.sql: Dashboard → SQL Editor → New query → paste → Run.
-- Who was at each visit. The admin picks them when generating a code; friends then
-- pick their name from that list instead of typing it, so names always match.

begin;

create table visit_guests (
  visit_code text not null references visits(code) on delete cascade,
  friend     text not null references friends(name),
  primary key (visit_code, friend)
);

-- Private: only the Edge Function (service_role) can read or write it.
alter table visit_guests enable row level security;
grant all on visit_guests to service_role;

-- Existing visits: everyone who reviewed was a guest.
insert into visit_guests (visit_code, friend)
select distinct visit_code, friend from reviews;

commit;
