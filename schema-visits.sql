-- Run this after schema-privacy.sql: Dashboard → SQL Editor → New query → paste → Run.
-- Each meal code is now a "visit": one outing to one place with a group of friends.
-- Reviews belong to a visit, so a friend can review the same place again on a later visit.

begin;

-- 1. Meal codes become visits. created_at is the visit date (null = imported, date unknown).
alter table meal_codes rename to visits;
alter table visits add column created_at timestamptz default now();

-- 2. Existing reviews: one imported visit per place, holding everyone who rated it.
--    A place only one person rated becomes a one-person visit, which the
--    "2 or more reviews" rule below leaves out of the group stats.
insert into visits (code, place_id, expires_at, created_at)
select distinct 'IMPORT-' || place_id, place_id, timestamptz '2000-01-01', null::timestamptz
from reviews;

alter table reviews add column visit_code text references visits(code) on delete cascade;
update reviews set visit_code = 'IMPORT-' || place_id;
alter table reviews alter column visit_code set not null;

-- 3. One review per friend per VISIT (was: per place).
alter table reviews drop constraint reviews_pkey;
alter table reviews add primary key (visit_code, friend);

-- 4. Average by person: each friend counts once per place, with their latest review.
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
  round(avg(l.food), 1)   as food
from places p
left join latest l on l.place_id = p.id
group by p.id;

-- 5. Average by group: one row per visit with 2 or more reviews. No names, no codes.
create view visit_scores as
select
  v.place_id,
  v.created_at           as visited_at,
  count(*)::int          as people,
  round(avg(r.stars), 1) as overall,
  round(avg(r.food), 1)  as food
from visits v
join reviews r on r.visit_code = v.code
group by v.code
having count(*) >= 2;

grant select on visit_scores to anon, authenticated;

commit;
