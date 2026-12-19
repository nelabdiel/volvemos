-- Run this AFTER schema.sql: Dashboard → SQL Editor → New query → paste → Run.
-- Adds a price level to places and an optional food score to reviews.

alter table places
  add column price text not null default ''
  check (price in ('', '$', '$$', '$$$', '$$$$'));

alter table reviews
  add column food int check (food between 1 and 5);  -- optional: null = no food score
