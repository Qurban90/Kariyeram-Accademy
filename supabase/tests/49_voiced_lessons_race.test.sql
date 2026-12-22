-- Eyni biletin paralel istifadəsi (real paralel sessiyalar, dblink; 22_friends_race nümunəsi): yalnız biri keçir.
-- Determinizm: lk sessiyası bilet sətrini kilidləyir, bütün çağırışlar kilidi gözləyəndə buraxır.
-- Paralel sessiyalar commit edir: test istifadəçisi (…0049…) əvvəldə və sonda silinir (audit student_id ilə birlikdə).
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create extension if not exists dblink;
create function pg_temp.conn() returns text language sql as $$
  select format('host=%s port=%s dbname=%s user=%s',
    quote_literal(split_part(current_setting('unix_socket_directories'), ',', 1)),
    current_setting('port'), quote_literal(current_database()), quote_literal(current_user))
$$;
create function pg_temp.cleanup() returns void language sql as $$
  select dblink_exec(pg_temp.conn(), $q$
    delete from public.audit_events where student_id = '00000000-0000-0000-0000-0000000049a1';
    delete from auth.users where id = '00000000-0000-0000-0000-0000000049a1';
  $q$);
  select null::void;
$$;
select pg_temp.cleanup();
select dblink_exec(pg_temp.conn(), $q$
  insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000049a1', 'x49@test.az', '{"display_name":"Paralel Bilet"}');
  do $d$ begin
    perform public.accept_consents('00000000-0000-0000-0000-0000000049a1', array['terms', 'privacy', 'age18']);
    perform public.lesson_ticket_create('00000000-0000-0000-0000-0000000049a1', 'hw', repeat('49', 32));
  end $d$;
$q$);

do $$
declare n int := 8; w int; r text; res jsonb[] := '{}'; t0 timestamptz := clock_timestamp();
begin
  perform dblink_connect('lk', pg_temp.conn());
  perform dblink_exec('lk', 'begin');
  perform x from dblink('lk', $q$select 1 from public.lesson_tickets where hash = repeat('49', 32) for update$q$) as t (x int);
  for i in 1..n loop
    perform dblink_connect('c' || i, pg_temp.conn());
    perform dblink_send_query('c' || i, $q$select public.lesson_ticket_redeem(repeat('49', 32))::text /* race49 */$q$);
  end loop;
  loop
    perform pg_stat_clear_snapshot();
    select count(*) into w from pg_stat_activity where wait_event_type = 'Lock' and query like '%race49%' and pid <> pg_backend_pid();
    exit when w >= n or clock_timestamp() - t0 > interval '10 seconds';
    perform pg_sleep(0.02);
  end loop;
  perform tests.ok(w >= n, '49: ' || n || ' çağırışın hamısı eyni anda kilid gözləyir (' || w || ')');
  perform dblink_exec('lk', 'commit');
  perform dblink_disconnect('lk');
  for i in 1..n loop
    select t.r into r from dblink_get_result('c' || i) as t (r text);
    res := res || r::jsonb;
    perform dblink_get_result('c' || i);
    perform dblink_disconnect('c' || i);
  end loop;
  perform tests.ok((select count(*) from unnest(res) x where x->>'lesson' = 'hw') = 1
                   and (select count(*) from unnest(res) x where x = '{"error": "ticket_invalid"}') = n - 1, '49: paralel istifadədə dəqiq biri keçir, qalanı ticket_invalid');
  perform tests.ok((select count(*) from public.audit_events where student_id = '00000000-0000-0000-0000-0000000049a1' and kind = 'lesson_open') = 1, '49: bir açılış yazılır');
end $$;

select pg_temp.cleanup();
rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
