-- Dalğa 3, S4: like və şərh sayğacları real paralel sessiyalarda (dblink; 18 və 22 nümunəsi). Ayrıca sessiya (lk)
-- hadisənin sətrini kilidləyir; sayğacı dəyişən bütün çağırışlar o kilidi gözləyənə qədər gözlənilir, sonra buraxılır.
-- Paralel sessiyalar commit edir: test istifadəçiləri (…0025…) və limit sayğacları əvvəldə və sonda silinir.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create extension if not exists dblink;

create function pg_temp.conn() returns text language sql as $$
  select format('host=%s port=%s dbname=%s user=%s',
    quote_literal(split_part(current_setting('unix_socket_directories'), ',', 1)),
    current_setting('port'), quote_literal(current_database()), quote_literal(current_user))
$$;
create function pg_temp.u(i int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000025a' || i)::uuid $$;
create function pg_temp.cleanup() returns void language sql as $$
  select dblink_exec(pg_temp.conn(), $q$
    delete from public.public_rate_hits h using (
      select encode(extensions.digest(u.id::text || ':' || b, 'sha256'), 'hex') as k
        from auth.users u cross join unnest(array['like', 'comment']) b
       where u.id::text like '00000000-0000-0000-0000-0000000025%') x where h.key = x.k;
    delete from auth.users where id::text like '00000000-0000-0000-0000-0000000025%';
  $q$);
  select null::void;
$$;
select pg_temp.cleanup();
-- Sahib a0 və onun 9 dostu a1..a9; bir hadisə.
select dblink_exec(pg_temp.conn(), $q$
  insert into auth.users (id, email, raw_user_meta_data)
  select ('00000000-0000-0000-0000-0000000025a' || i)::uuid, 'r25-' || i || '@test.az', jsonb_build_object('display_name', '[DEMO] Paralel ' || i)
  from generate_series(0, 9) i;
  do $d$ begin
    perform public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000025%';
    perform public._user_rate(id, b, 1000, 1000) from public.profiles cross join unnest(array['like', 'comment']) b
     where id::text like '00000000-0000-0000-0000-0000000025%';
  end $d$;
  insert into public.friendships (user_a, user_b, requested_by, state, responded_at)
  select least('00000000-0000-0000-0000-0000000025a0'::uuid, x), greatest('00000000-0000-0000-0000-0000000025a0'::uuid, x), x, 'accepted', now()
  from (select ('00000000-0000-0000-0000-0000000025a' || i)::uuid x from generate_series(1, 9) i) s;
  insert into public.feed_events (user_id, kind, scope, level, payload) values ('00000000-0000-0000-0000-0000000025a0', 'solved', '', 50, '{"total":50}');
$q$);

create function pg_temp.ev() returns bigint language sql stable as $$
  select id from public.feed_events where user_id = '00000000-0000-0000-0000-0000000025a0'
$$;
-- Sayğac = sətir sayı (görünən şərhlər).
create function pg_temp.consistent() returns boolean language sql stable as $$
  select e.like_count = (select count(*) from public.feed_likes where event_id = e.id)
     and e.comment_count = (select count(*) from public.feed_comments where event_id = e.id and hidden_at is null)
  from public.feed_events e where e.id = pg_temp.ev()
$$;

-- N paralel çağırış; lk hadisə sətrini tutur; ən az p_wait çağırış kilid gözləyəndə buraxılır.
create function pg_temp.burst(p_sql text[], p_wait int) returns jsonb[]
language plpgsql as $$
declare i int; n int := cardinality(p_sql); out jsonb[] := '{}'; r text; w int; t0 timestamptz := clock_timestamp();
begin
  perform dblink_connect('lk', pg_temp.conn());
  perform dblink_exec('lk', 'begin');
  perform x from dblink('lk', format('select 1 from public.feed_events where id = %s for update', pg_temp.ev())) as t (x int);
  for i in 1..n loop
    perform dblink_connect('c' || i, pg_temp.conn());
    perform dblink_send_query('c' || i, 'select (' || p_sql[i] || ')::text /* race25 */');
  end loop;
  loop
    perform pg_stat_clear_snapshot();
    select count(*) into w from pg_stat_activity where wait_event_type = 'Lock' and query like '%race25%' and pid <> pg_backend_pid();
    exit when w >= p_wait or clock_timestamp() - t0 > interval '10 seconds';
    perform pg_sleep(0.02);
  end loop;
  perform tests.ok(w >= p_wait, 'paralel: ' || p_wait || ' çağırış eyni anda kilid gözləyir (' || w || ')');
  perform dblink_exec('lk', 'commit');
  perform dblink_disconnect('lk');
  for i in 1..n loop
    select t.r into r from dblink_get_result('c' || i) as t (r text);
    out := out || r::jsonb;
    perform dblink_get_result('c' || i);
    perform dblink_disconnect('c' || i);
  end loop;
  return out;
end $$;

-- 1. 8 fərqli istifadəçi eyni anda like: say 8, hər cavab həqiqi (1..8, təkrarsız).
do $$
declare res jsonb[]; e bigint := pg_temp.ev();
begin
  res := pg_temp.burst(array(select format('public.feed_like(%L, %s, true)', pg_temp.u(i), e) from generate_series(1, 8) i), 8);
  perform tests.ok((select like_count from public.feed_events where id = e) = 8 and pg_temp.consistent(), 'like: 8 paralel → like_count 8 = sətir sayı');
  perform tests.ok((select array_agg((r->>'like_count')::int order by (r->>'like_count')::int) from unnest(res) r) = array[1, 2, 3, 4, 5, 6, 7, 8],
                   'like: hər cavab həqiqi say (1..8, təkrarsız)');
end $$;

-- 2. 4 unlike + 4 idempotent təkrar like eyni anda: say 4.
do $$
declare res jsonb[]; e bigint := pg_temp.ev();
begin
  res := pg_temp.burst(array(select format('public.feed_like(%L, %s, %L)', pg_temp.u(i), e, i > 4) from generate_series(1, 8) i), 4);
  perform tests.ok((select like_count from public.feed_events where id = e) = 4 and pg_temp.consistent(), 'like: 4 unlike + 4 təkrar like → 4 = sətir sayı');
end $$;

-- 3. Eyni istifadəçinin sürətli like/unlike növbəsi (və başqası ilə qarışıq): nəticə nə olursa olsun sayğac = sətir.
do $$
declare res jsonb[]; e bigint := pg_temp.ev();
begin
  res := pg_temp.burst(array[format('public.feed_like(%L, %s, true)', pg_temp.u(1), e), format('public.feed_like(%L, %s, false)', pg_temp.u(1), e),
                             format('public.feed_like(%L, %s, true)', pg_temp.u(1), e), format('public.feed_like(%L, %s, true)', pg_temp.u(9), e),
                             format('public.feed_like(%L, %s, false)', pg_temp.u(5), e)], 2);
  perform tests.ok(pg_temp.consistent(), 'like: eyni istifadəçinin paralel like/unlike-ı sayğacı pozmur');
  perform tests.ok((select count(*) from public.feed_likes where event_id = e and user_id = pg_temp.u(1)) <= 1, 'like: istifadəçi başına ən çox bir sətir');
end $$;

-- 4. Şərhlər: 6 fərqli + eyni clientId ilə iki paralel göndəriş → 7 sətir, təkrar eyni şərhi qaytarır.
do $$
declare res jsonb[]; e bigint := pg_temp.ev(); k uuid := gen_random_uuid(); q text[];
begin
  q := array(select format('public.feed_comment_add(%L, %s, %L, %L)', pg_temp.u(i), e, '[DEMO] şərh ' || i, gen_random_uuid()) from generate_series(1, 6) i);
  q := q || format('public.feed_comment_add(%L, %s, %L, %L)', pg_temp.u(7), e, '[DEMO] təkrar', k)
         || format('public.feed_comment_add(%L, %s, %L, %L)', pg_temp.u(7), e, '[DEMO] təkrar', k);
  res := pg_temp.burst(q, 7);
  perform tests.ok((select comment_count from public.feed_events where id = e) = 7 and pg_temp.consistent(), 'şərh: 6 + təkrar cüt → comment_count 7 = sətir sayı');
  perform tests.ok(res[7]->>'id' = res[8]->>'id' and (select count(*) from public.feed_comments where user_id = pg_temp.u(7)) = 1,
                   'şərh: eyni clientId-nin paralel göndərişi bir şərh, eyni id');
end $$;

-- 5. Eyni anda silmə və əlavə (və eyni şərhin iki dəfə silinməsi): sayğac = sətir.
do $$
declare res jsonb[]; e bigint := pg_temp.ev(); c1 bigint; c2 bigint;
begin
  select id into c1 from public.feed_comments where user_id = pg_temp.u(1);
  select id into c2 from public.feed_comments where user_id = pg_temp.u(2);
  res := pg_temp.burst(array[format('public.feed_comment_delete(%L, %s)', pg_temp.u(1), c1), format('public.feed_comment_delete(%L, %s)', pg_temp.u(1), c1),
                             format('public.feed_comment_delete(%L, %s)', pg_temp.u(2), c2),
                             format('public.feed_comment_add(%L, %s, %L, %L)', pg_temp.u(8), e, '[DEMO] yeni', gen_random_uuid()),
                             format('public.feed_comment_delete(%L, %s)', pg_temp.u(3), c2)], 3);
  perform tests.ok((select bool_and(r = '{"deleted":true}') from unnest(res[1:3]) r)
                   and (res[5]->>'error' = 'forbidden' or res[5] = '{"deleted":true}'),
                   'silmə: müəllif silir (təkrar da deleted); başqası forbidden alır və ya şərh artıq silinib (' || res[5]::text || ')');
  perform tests.ok((select comment_count from public.feed_events where id = e) = 6 and pg_temp.consistent(), 'silmə: 7 − 2 + 1 = 6 = sətir sayı');
end $$;

select pg_temp.cleanup();
rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
