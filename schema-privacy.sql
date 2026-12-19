-- Run this after the other schema files: Dashboard → SQL Editor → New query → paste → Run.
-- Keeps friends' names private: the public page only sees per-place averages.
-- Names and individual reviews are only available to the admin, through the Edge Function.

-- One row per place with the number of raters and average scores. No names.
-- The view runs with its owner's rights, so it can read reviews even though
-- the public key can't.
create or replace view place_scores as
select
  p.id, p.name, p.area, p.kind, p.price,
  count(r.place_id)::int   as people,
  round(avg(r.stars), 1)   as overall,
  round(avg(r.food), 1)    as food
from places p
left join reviews r on r.place_id = p.id
group by p.id;

grant select on place_scores to anon, authenticated;

-- The public key can no longer read names or individual reviews.
revoke select on friends, reviews from anon, authenticated;
