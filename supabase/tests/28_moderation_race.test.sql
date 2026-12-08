-- Dalğa 3, S5: real paralel sessiyalarda (dblink; 18, 22, 25 nümunəsi) şikayət təkrarı, avtomatik gizlətmə həddinin
-- tam bir dəfə keçilməsi və hesab silinərkən eyni anda gələn like/şərh/dostluq sorğusu. Ayrıca sessiya (lk) hədəf sətrini
-- kilidləyir; bütün çağırışlar kilid gözləyənə qədər gözlənilir, sonra buraxılır. Paralel sessiyalar commit edir: test
-- istifadəçiləri (…0028…), onların audit, limit və ad sətirləri əvvəldə və sonda silinir.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create extension if not exists dblink;

create function pg_temp.conn() returns text language sql as $$
  select format('host=%s port=%s dbname=%s user=%s',
    quote_literal(split_part(current_setting('unix_socket_directories'), ',', 1)),
    current_setting('port'), quote_literal(current_database()), quote_literal(current_user))
$$;
create function pg_temp.u(i int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000028' || lpad(i::text, 2, '0'))::uuid $$;
create function pg_temp.cleanup() returns void language sql as $$
  select dblink_exec(pg_temp.conn(), $q$
    delete from public.audit_events where kind in ('moderation', 'account_deleted') and (student_id::text like '00000000-0000-0000-0000-0000000028%'
      or detail->>'user_hash' in (select encode(extensions.digest(('00000000-0000-0000-0000-0000000028' || lpad(i::text, 2, '0')), 'sha256'), 'hex') from generate_series(0, 20) i));
    delete from public.public_rate_hits h using (
      select encode(extensions.digest(('00000000-0000-0000-0000-0000000028' || lpad(i::text, 2, '0')) || ':' || b, 'sha256'), 'hex') as k
        from generate_series(0, 20) i cross join unnest(array['like', 'comment', 'report', 'profile', 'friend_request']) b) x where h.key = x.k;
    delete from auth.users where id::text like '00000000-0000-0000-0000-0000000028%';
  $q$);
  select null::void;
$$;
select pg_temp.cleanup();
-- Sahib 00 (şərh müəllifi), D = 10 (silinəcək), şikayətçilər və dostlar 01..09, 11..15. Hamısı 00 və 10 ilə dostdur.
select dblink_exec(pg_temp.conn(), $q$
  insert into auth.users (id, email, raw_user_meta_data)
  select ('00000000-0000-0000-0000-0000000028' || lpad(i::text, 2, '0'))::uuid, 'r28-' || i || '@test.az', jsonb_build_object('display_name', 'Paralel İstifadəçi')
  from generate_series(0, 15) i;
  update public.profiles set created_at = now() - interval '10 days' where id::text like '00000000-0000-0000-0000-0000000028%';
  do $d$ begin
    perform public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000028%';
  end $d$;
  insert into public.friendships (user_a, user_b, requested_by, state, responded_at)
  select least(o, x), greatest(o, x), x, 'accepted', now()
  from unnest(array['00000000-0000-0000-0000-000000002800', '00000000-0000-0000-0000-000000002810']::uuid[]) o
  cross join (select ('00000000-0000-0000-0000-0000000028' || lpad(i::text, 2, '0'))::uuid x from generate_series(1, 15) i where i <> 10) s;
  insert into public.feed_events (user_id, kind, scope, level, payload) values
    ('00000000-0000-0000-0000-000000002800', 'solved', '', 50, '{"total":50}'),
    ('00000000-0000-0000-0000-000000002810', 'solved', '', 50, '{"total":50}'),
    ('00000000-0000-0000-0000-000000002801', 'solved', '', 50, '{"total":50}');
  insert into public.feed_comments (event_id, user_id, body, client_id)
  select e.id, e.user_id, '[DEMO] paralel şərh ' || g, gen_random_uuid()
  from public.feed_events e cross join generate_series(1, 2) g where e.user_id = '00000000-0000-0000-0000-000000002800';
$q$);

create function pg_temp.ev(i int) returns bigint language sql stable as $$ select id from public.feed_events where user_id = pg_temp.u(i) $$;
create function pg_temp.cm(n int) returns bigint language sql stable as $$
  select id from public.feed_comments where user_id = pg_temp.u(0) order by id offset n - 1 limit 1
$$;
create function pg_temp.consistent(p bigint) returns boolean language sql stable as $$
  select e.like_count = (select count(*) from public.feed_likes where event_id = e.id)
     and e.comment_count = (select count(*) from public.feed_comments where event_id = e.id and hidden_at is null)
  from public.feed_events e where e.id = p
$$;

-- N paralel çağırış; lk p_lock sorğusu ilə sətri tutur; ən az p_wait çağırış kilid gözləyəndə buraxılır.
create function pg_temp.burst(p_lock text, p_sql text[], p_wait int) returns jsonb[]
language plpgsql as $$
declare i int; n int := cardinality(p_sql); out jsonb[] := '{}'; r text; w int; t0 timestamptz := clock_timestamp();
begin
  perform dblink_connect('lk', pg_temp.conn());
  perform dblink_exec('lk', 'begin');
  perform x from dblink('lk', p_lock) as t (x int);
  for i in 1..n loop
    perform dblink_connect('c' || i, pg_temp.conn());
    perform dblink_send_query('c' || i, 'select (' || p_sql[i] || ')::text /* race28 */');
  end loop;
  loop
    perform pg_stat_clear_snapshot();
    select count(*) into w from pg_stat_activity where wait_event_type = 'Lock' and query like '%race28%' and pid <> pg_backend_pid();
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

-- 1. Eyni şikayətçinin 4 paralel eyni şikayəti: bir sətir, hamısı {ok}.
do $$
declare res jsonb[]; c bigint := pg_temp.cm(1);
begin
  res := pg_temp.burst(format('select 1 from public.feed_comments where id = %s for update', c),
                       array(select format('public.content_report(%L, %L, %s, %L, null)', pg_temp.u(1), 'comment', c, 'spam') from generate_series(1, 4)), 4);
  perform tests.ok((select bool_and(r = '{"ok": true}') from unnest(res) r), 'təkrar: 4 paralel cavab {ok}');
  perform tests.ok((select count(*) from public.content_reports where target_kind = 'comment' and reporter_id = pg_temp.u(1) and target_id = c) = 1, 'təkrar: bir sətir');
end $$;

-- 2. 6 fərqli şikayətçi eyni anda (həddi 3): şərh bir dəfə gizlədilir, bir audit sətri, sayğac düz.
do $$
declare res jsonb[]; c bigint := pg_temp.cm(2);
begin
  res := pg_temp.burst(format('select 1 from public.feed_comments where id = %s for update', c),
                       array(select format('public.content_report(%L, %L, %s, %L, null)', pg_temp.u(i), 'comment', c, 'harassment') from generate_series(2, 7) i), 6);
  perform tests.ok((select hidden_at is not null from public.feed_comments where id = c), 'hədd: 6 paralel şikayətdən sonra şərh gizlidir');
  perform tests.ok((select count(*) from public.audit_events where kind = 'moderation' and detail->>'action' = 'auto_hide' and (detail->>'target_id')::bigint = c) = 1,
                   'hədd: auto_hide tam bir dəfə');
  perform tests.ok((select count(*) from public.content_reports where target_kind = 'comment' and target_id = c and status = 'open') between 3 and 6
                   and (select bool_and(r = '{"ok": true}' or r->>'error' = 'not_found') from unnest(res) r),
                   'hədd: gizlətmədən sonra gələnlər not_found (görünmür), əvvəlkilər {ok}; xəta yoxdur');
  perform tests.ok(pg_temp.consistent(pg_temp.ev(0)), 'hədd: comment_count = görünən şərh sayı');
end $$;

-- 3. Hesab silinərkən (prepare_account_deletion) eyni anda 3 like, 1 şərh, 1 dostluq sorğusu D-nin hadisəsinə/özünə.
do $$
declare res jsonb[]; e bigint := pg_temp.ev(10); d uuid := pg_temp.u(10); ef bigint := pg_temp.ev(1); q text[];
begin
  -- D-nin özü də f1-in hadisəsini bəyənib (başqasının sayğacı azalmalıdır).
  perform x from dblink(pg_temp.conn(), format('select public.feed_like(%L, %s, true)::text', d, ef)) as t (x text);
  q := array[format('public.prepare_account_deletion(%L)', d)]
       || array(select format('public.feed_like(%L, %s, true)', pg_temp.u(i), e) from generate_series(11, 13) i)
       || format('public.feed_comment_add(%L, %s, %L, %L)', pg_temp.u(14), e, '[DEMO] silinərkən şərh', gen_random_uuid())
       || format('public.friend_request(%L, (select student_no from public.profiles where id = %L))', pg_temp.u(0), d);
  res := pg_temp.burst(format('select 1 from public.feed_events where id = %s for update', e), q, 5);
  perform tests.ok((res[1]->>'ok')::boolean, 'silmə: prepare uğurlu (kilidlənmə yoxdur)');
  perform tests.ok((select bool_and((r ? 'like_count') or r->>'error' = 'not_found') from unnest(res[2:4]) r)
                   and ((res[5] ? 'id') or res[5]->>'error' = 'not_found'),
                   'silmə: paralel like/şərh ya uğurlu, ya not_found (500/FK xətası yox): ' || array_to_string(res[2:5], ' '));
  perform tests.ok(not exists (select 1 from public.feed_events where user_id = d) and not exists (select 1 from public.feed_likes where user_id = d or event_id = e)
                   and not exists (select 1 from public.feed_comments where user_id = d or event_id = e)
                   and not exists (select 1 from public.notifications where user_id = d and kind in ('like', 'comment')),
                   'silmə: prepare-dən sonra D-nin hadisəsinə yazılmış heç nə qalmayıb');
  perform tests.ok(pg_temp.consistent(ef) and (select like_count from public.feed_events where id = ef) = 0, 'silmə: başqasının hadisə sayğacı azaldı');
  -- GoTrue silməsi (kaskad) ayrıca tranzaksiyada.
  perform dblink_exec(pg_temp.conn(), format('delete from auth.users where id = %L', d));
  perform tests.ok(not exists (select 1 from public.profiles where id = d) and not exists (select 1 from public.friendships where d in (user_a, user_b))
                   and not exists (select 1 from public.notifications where d in (user_id, actor_id)), 'silmə: kaskaddan sonra D-yə istinad yoxdur');
  -- Prepare-dən sonra yeni yazılar not_found.
  -- (Ayrı sessiyada: əsas sessiya limit sayğacına yazsa, sondakı təmizlik onu gözləyərdi.)
  perform tests.ok((select x from dblink(pg_temp.conn(), format('select public.feed_like(%L, %s, true)->>''error''', pg_temp.u(11), e)) as t (x text)) = 'not_found',
                   'silindikdən sonra like: not_found');
end $$;

-- 4. Əks sıra: prepare D-nin razılıq sətrində gözləyir (lk tutur), bu arada like/şərhlər tam commit edir; sonra prepare
--    buraxılır və onları (bildirişləri ilə) silir. D = 00 (şərh müəllifi; dostları 01..09, 11..15).
do $$
declare d uuid := pg_temp.u(0); e bigint := pg_temp.ev(0); res jsonb[] := '{}'; pr text; w int; t0 timestamptz := clock_timestamp(); i int; x text;
begin
  perform dblink_exec(pg_temp.conn(), format('delete from public.audit_events where kind = %L and student_id = %L', 'moderation', d));
  perform dblink_connect('lk', pg_temp.conn());
  perform dblink_exec('lk', 'begin');
  perform y from dblink('lk', format('select 1 from public.consents where user_id = %L for update', d)) as t (y int);
  perform dblink_connect('pr', pg_temp.conn());
  perform dblink_send_query('pr', format('select public.prepare_account_deletion(%L)::text /* race28b */', d));
  loop
    perform pg_stat_clear_snapshot();
    select count(*) into w from pg_stat_activity where wait_event_type = 'Lock' and query like '%race28b%' and pid <> pg_backend_pid();
    exit when w >= 1 or clock_timestamp() - t0 > interval '10 seconds';
    perform pg_sleep(0.02);
  end loop;
  perform tests.ok(w = 1, 'əks sıra: prepare razılıq sətrində gözləyir');
  for i in 11..13 loop
    select y into x from dblink(pg_temp.conn(), format('select public.feed_like(%L, %s, true)::text', pg_temp.u(i), e)) as t (y text);
    res := res || x::jsonb;
  end loop;
  select y into x from dblink(pg_temp.conn(), format('select public.feed_comment_add(%L, %s, %L, %L)::text', pg_temp.u(14), e, '[DEMO] əvvəl gələn şərh', gen_random_uuid())) as t (y text);
  res := res || x::jsonb;
  perform tests.ok((select bool_and(r ? 'like_count') from unnest(res[1:3]) r) and res[4] ? 'id',
                   'əks sıra: prepare gözləyərkən like və şərh uğurlu: ' || array_to_string(res, ' '));
  perform dblink_exec('lk', 'commit');
  perform dblink_disconnect('lk');
  select y into pr from dblink_get_result('pr') as t (y text);
  perform dblink_get_result('pr');
  perform dblink_disconnect('pr');
  perform tests.ok((pr::jsonb->>'ok')::boolean, 'əks sıra: prepare uğurlu');
  perform tests.ok(not exists (select 1 from public.feed_events where user_id = d) and not exists (select 1 from public.feed_likes where event_id = e)
                   and not exists (select 1 from public.feed_comments where event_id = e or user_id = d)
                   and not exists (select 1 from public.notifications where user_id = d or actor_id = d), 'əks sıra: əvvəl yazılanlar prepare ilə silindi');
  perform dblink_exec(pg_temp.conn(), format('delete from auth.users where id = %L', d));
  perform tests.ok(not exists (select 1 from public.profiles where id = d) and not exists (select 1 from public.content_reports where target_user = d),
                   'əks sıra: kaskad uğurlu');
end $$;

select pg_temp.cleanup();
rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
