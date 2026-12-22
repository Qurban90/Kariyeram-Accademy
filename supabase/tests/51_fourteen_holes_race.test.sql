-- "14 açıq", bənd 7 (kuponu 100 dəfə işlətmək) və eyni cavabın paralel təkrarı: real paralel sessiyalar (dblink;
-- 22_friends_race və 49_voiced_lessons_race nümunəsi). Determinizm: lk sessiyası hədəf sətri kilidləyir, bütün çağırışlar
-- kilidi gözləyəndə buraxır: yarış hər qaçışda ən pis halda yoxlanır.
--   1. Bir kod, 6 fərqli tələbə eyni anda: dəqiq biri giriş alır.
--   2. Bir kod, bir tələbə 6 paralel sorğu: müddət bir dəfə (30 gün) əlavə olunur.
--   3. Eyni cavab 6 paralel sorğu ilə: bir cavab sətri, statistika bir dəfə artır.
-- Paralel sessiyalar commit edir: test məlumatı (…0051…, fənn s51) əvvəldə və sonda silinir.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create extension if not exists dblink;
create function pg_temp.conn() returns text language sql as $$
  select format('host=%s port=%s dbname=%s user=%s',
    quote_literal(split_part(current_setting('unix_socket_directories'), ',', 1)),
    current_setting('port'), quote_literal(current_database()), quote_literal(current_user))
$$;
create function pg_temp.u(i int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000051a' || i)::uuid $$;
create function pg_temp.cleanup() returns void language sql as $$
  select dblink_exec(pg_temp.conn(), $q$
    delete from public.audit_events where student_id::text like '00000000-0000-0000-0000-0000000051%';
    delete from public.access_codes where subject_id = 's51';
    delete from auth.users where id::text like '00000000-0000-0000-0000-0000000051%';
    delete from public.questions where topic_id = '51000000-0000-0000-0000-000000000001';
    delete from public.topics where subject_id = 's51';
    delete from public.subjects where id = 's51';
  $q$);
  select null::void;
$$;
select pg_temp.cleanup();
select dblink_exec(pg_temp.conn(), $q$
  insert into auth.users (id, email, raw_user_meta_data)
  select ('00000000-0000-0000-0000-0000000051a' || i)::uuid, 'r51' || i || '@test.az', '{"display_name":"Paralel Kod"}' from generate_series(1, 6) i;
  insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000051c1', 't51@test.az', '{"display_name":"Müəllim Paralel"}');
  update public.profiles set role = 'teacher' where id = '00000000-0000-0000-0000-0000000051c1';
  insert into public.subjects (id, name) values ('s51', 'Fənn 51');
  insert into public.topics (id, subject_id, name, free) values ('51000000-0000-0000-0000-000000000001', 's51', 'Mövzu 51', true);
  insert into public.questions (id, topic_id, stem, options, answer_index, status)
  select md5('q51' || i)::uuid, '51000000-0000-0000-0000-000000000001', '[DEMO] Sual 51-' || i, '["A","B","C","D"]'::jsonb, 0, 'published' from generate_series(1, 2) i;
  do $d$ begin
    perform public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000051%';
  end $d$;
$q$);

-- Ortaq sürücü: `p_lock` sətrini kilidlə, `p_sqls` sorğularını paralel göndər, hamısı gözləyəndə burax, cavabları qaytar.
create function pg_temp.race(p_tag text, p_lock text, p_sqls text[]) returns jsonb[] language plpgsql as $$
declare n int := cardinality(p_sqls); w int; r text; res jsonb[] := '{}'; t0 timestamptz := clock_timestamp();
begin
  perform dblink_connect('lk', pg_temp.conn());
  perform dblink_exec('lk', 'begin');
  perform x from dblink('lk', p_lock) as t (x int);
  for i in 1..n loop
    perform dblink_connect('c' || i, pg_temp.conn());
    perform dblink_send_query('c' || i, p_sqls[i] || ' /* ' || p_tag || ' */');
  end loop;
  loop
    perform pg_stat_clear_snapshot();
    select count(*) into w from pg_stat_activity where wait_event_type = 'Lock' and query like '%' || p_tag || '%' and pid <> pg_backend_pid();
    exit when w >= n or clock_timestamp() - t0 > interval '10 seconds';
    perform pg_sleep(0.02);
  end loop;
  perform tests.ok(w >= n, '51 ' || p_tag || ': ' || n || ' çağırışın hamısı eyni anda kilid gözləyir (' || w || ')');
  perform dblink_exec('lk', 'commit');
  perform dblink_disconnect('lk');
  for i in 1..n loop
    select t.r into r from dblink_get_result('c' || i) as t (r text);
    res := res || r::jsonb;
    perform dblink_get_result('c' || i);
    perform dblink_disconnect('c' || i);
  end loop;
  return res;
end $$;

do $$
declare c uuid := '00000000-0000-0000-0000-0000000051c1'; v_code text; res jsonb[]; sqls text[]; v_id uuid; v_until timestamptz;
        s uuid; q uuid; d text := 'device-51-AAAA';
begin
  -- 1. Bir kod, 6 fərqli tələbə.
  select x into v_code from dblink(pg_temp.conn(), format('select public.staff_create_codes(%L, ''s51'', 1, 30)->''codes''->>0', c)) as t (x text);
  select id into v_id from public.access_codes where code_hash = public._hash_code(v_code);
  select array_agg(format('select public.redeem_code(%L, %L)::text', pg_temp.u(i), v_code)) into sqls from generate_series(1, 6) i;
  res := pg_temp.race('race51a', format('select 1 from public.access_codes where id = %L for update', v_id), sqls);
  perform tests.ok((select count(*) from unnest(res) x where x ? 'access_until') = 1 and (select count(*) from unnest(res) x where x->>'error' = 'code_used') = 5,
                   '51 kod, 6 tələbə: dəqiq biri giriş alır, qalanı code_used');
  perform tests.ok((select count(*) from public.enrollments where subject_id = 's51') = 1
                   and (select redeemed_by from public.access_codes where id = v_id) = (select student_id from public.enrollments where subject_id = 's51'),
                   '51 kod, 6 tələbə: bir abunə sətri, kodun sahibi odur');

  -- 2. Yeni kod, bir tələbə, 6 paralel sorğu (abunəsi olmayan tələbə: nəticə dəqiq 30 gün olmalıdır).
  select x into v_code from dblink(pg_temp.conn(), format('select public.staff_create_codes(%L, ''s51'', 1, 30)->''codes''->>0', c)) as t (x text);
  select id into v_id from public.access_codes where code_hash = public._hash_code(v_code);
  select pg_temp.u(i) into s from generate_series(1, 6) i where not exists (select 1 from public.enrollments e where e.student_id = pg_temp.u(i)) limit 1;
  select array_agg(format('select public.redeem_code(%L, %L)::text', s, v_code)) into sqls from generate_series(1, 6) i;
  res := pg_temp.race('race51b', format('select 1 from public.access_codes where id = %L for update', v_id), sqls);
  select access_until into v_until from public.enrollments where student_id = s and subject_id = 's51';
  perform tests.ok((select count(*) from unnest(res) x where x ? 'access_until') = 1 and (select count(*) from unnest(res) x where (x->>'already')::boolean) = 5,
                   '51 kod, bir tələbə: bir sorğu işlədir, qalanı already');
  perform tests.ok(v_until between now() + interval '29 days' and now() + interval '31 days', '51 kod, bir tələbə: müddət bir dəfə əlavə olunub (30 gün, 180 yox)');

  -- 3. Eyni cavab 6 paralel sorğu ilə.
  select x::uuid into s from dblink(pg_temp.conn(), format($q$
    select (public.claim_device(%1$L, %2$L) || public.create_session(%1$L, %2$L, 'topic', 's51', array[md5('q511')::uuid, md5('q512')::uuid], 3))->>'session_id'
  $q$, pg_temp.u(1), d)) as t (x text);
  select x::uuid into q from dblink(pg_temp.conn(), format('select public.next_question(%L, %L, %L)->>''question_id''', pg_temp.u(1), d, s)) as t (x text);
  perform tests.ok(q is not null, '51 cavab: sessiya və sual hazırdır');
  select array_agg(format('select public.submit_answer(%L, %L, %L, %L, 0::smallint, 4000)::text', pg_temp.u(1), d, s, q)) into sqls from generate_series(1, 6) i;
  res := pg_temp.race('race51c', format('select 1 from public.test_sessions where id = %L for update', s), sqls);
  perform tests.ok((select count(*) from unnest(res) x where (x->>'accepted')::boolean) = 1 and (select count(*) from unnest(res) x where x->>'error' = 'out_of_order') = 5,
                   '51 cavab: paralel 6 sorğudan biri qəbul olunur, qalanı out_of_order');
  perform tests.ok((select count(*) from public.answers where session_id = s) = 1 and (select cursor from public.test_sessions where id = s) = 1
                   and (select answered_total from public.user_stats where user_id = pg_temp.u(1)) = 1,
                   '51 cavab: bir cavab sətri, kursor 1, statistika bir dəfə');
end $$;

select pg_temp.cleanup();
rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
