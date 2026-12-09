-- M5 (S3–S4 rəyi): 1000 razılıqlı dostla feed_list, profile_view (friends_count), friends_list vaxtı. Yalnız lokal test
-- bazasında (supabase/tests/run.sh klasteri), tranzaksiyada, sonda rollback. psql "dbname=..." -f scripts/bench-consent.sql
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000009' || lpad(i::text, 5, '0'))::uuid, 'b' || i || '@bench.az', '{"display_name":"Bench Ad"}'
from generate_series(0, 1000) i;
select count(public.accept_consents(id, array['terms', 'privacy', 'age18'])) from public.profiles where id::text like '00000000-0000-0000-0000-0000009%';
insert into public.friendships (user_a, user_b, requested_by, state, responded_at)
select least(v, x), greatest(v, x), x, 'accepted', now() - (i || ' minutes')::interval
from (select '00000000-0000-0000-0000-000000900000'::uuid v) a,
     (select ('00000000-0000-0000-0000-0000009' || lpad(i::text, 5, '0'))::uuid x, i from generate_series(1, 1000) i) s;
insert into public.feed_events (user_id, kind, scope, level, payload)
select ('00000000-0000-0000-0000-0000009' || lpad(i::text, 5, '0'))::uuid, 'solved', '', 50, '{"total":50}' from generate_series(1, 1000) i;
analyze;
create temp table tm (f text, ms numeric);
do $$
declare v uuid := '00000000-0000-0000-0000-000000900000'; t timestamptz; i int; r jsonb;
begin
  for i in 1..25 loop
    t := clock_timestamp(); r := public.feed_list(v, null); insert into tm values ('feed_list', extract(epoch from clock_timestamp() - t) * 1000);
    t := clock_timestamp(); r := public.profile_view(v, null); insert into tm values ('profile_view(self)', extract(epoch from clock_timestamp() - t) * 1000);
    t := clock_timestamp(); r := public.friends_list(v, 'friends', null); insert into tm values ('friends_list', extract(epoch from clock_timestamp() - t) * 1000);
  end loop;
  raise notice 'check: feed % items, friends_count %, friends total %', jsonb_array_length(public.feed_list(v, null)->'items'),
    public.profile_view(v, null)->>'friends_count', public.friends_list(v, 'friends', null)->>'total';
end $$;
select f, round(percentile_cont(0.5) within group (order by ms)::numeric, 2) as p50_ms,
       round(percentile_cont(0.95) within group (order by ms)::numeric, 2) as p95_ms
from (select * from tm offset 0) x group by f order by f;
rollback;
