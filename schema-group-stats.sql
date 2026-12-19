-- Run this after schema-visits.sql: Dashboard → SQL Editor → New query → paste → Run.
-- Sends each group's exact average (no rounding), so the page can average the
-- group averages without rounding errors. The page rounds for display.

create or replace view visit_scores as
select
  v.place_id,
  v.created_at  as visited_at,
  count(*)::int as people,
  avg(r.stars)  as overall,
  avg(r.food)   as food
from visits v
join reviews r on r.visit_code = v.code
group by v.code
having count(*) >= 2;
