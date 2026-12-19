-- Run this after schema-guests.sql: Dashboard → SQL Editor → New query → paste → Run.
-- Adds an optional drinks score to reviews (null = no drinks score), and its
-- averages to both public views (new columns go at the end).

begin;

alter table reviews add column drinks int check (drinks between 1 and 5);

-- Average by person: each friend's latest review per place.
create or replace view place_scores as
with latest as (
  select distinct on (place_id, friend) place_id, stars, food, drinks
  from reviews
  order by place_id, friend, created_at desc
)
select
  p.id, p.name, p.area, p.kind, p.price,
  count(l.place_id)::int  as people,
  round(avg(l.stars), 1)  as overall,
  round(avg(l.food), 1)   as food,
  p.city, p.state,
  round(avg(l.drinks), 1) as drinks
from places p
left join latest l on l.place_id = p.id
group by p.id;

-- Average by group: visits with 2 or more reviews (exact values; the page rounds).
create or replace view visit_scores as
select
  v.place_id,
  v.created_at  as visited_at,
  count(*)::int as people,
  avg(r.stars)  as overall,
  avg(r.food)   as food,
  avg(r.drinks) as drinks
from visits v
join reviews r on r.visit_code = v.code
group by v.code
having count(*) >= 2;

commit;
