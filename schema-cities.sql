-- Run this after schema-group-stats.sql: Dashboard → SQL Editor → New query → paste → Run.
-- Adds city + state to places. "City" means the metro area: all existing places
-- (including Alexandria and Bethesda) become Washington, DC; "area" keeps the
-- neighborhood or suburb.

begin;

alter table places add column city  text not null default 'Washington';
alter table places add column state text not null default 'DC';
-- From now on the Edge Function always sets them; no silent default.
alter table places alter column city  drop default;
alter table places alter column state drop default;

-- Same view as before, with city and state added at the end.
create or replace view place_scores as
with latest as (
  select distinct on (place_id, friend) place_id, stars, food
  from reviews
  order by place_id, friend, created_at desc
)
select
  p.id, p.name, p.area, p.kind, p.price,
  count(l.place_id)::int  as people,
  round(avg(l.stars), 1)  as overall,
  round(avg(l.food), 1)   as food,
  p.city, p.state
from places p
left join latest l on l.place_id = p.id
group by p.id;

commit;
