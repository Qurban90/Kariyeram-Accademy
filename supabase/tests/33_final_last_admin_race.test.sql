-- Son təhlükəsizlik rəyi, 4: iki admin eyni anda öz hesabını silir (real paralel sessiyalar, dblink; 28/30 nümunəsi).
-- Əvvəl ikisi də "son admin deyiləm" yoxlamasından keçirdi və admin qalmırdı. İndi prepare_account_deletion adminlər
-- üçün məsləhətçi kilid (_admin_lock) tutur və silinən admini dərhal tələbə edir: ikincisi birincinin commit-indən sonra
-- yoxlayır və last_admin alır. Ayrıca sessiya (lk) kilidi tutur ki, iki çağırış həqiqətən eyni anda gözləsin.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create extension if not exists dblink;

create function pg_temp.conn() returns text language sql as $$
  select format('host=%s port=%s dbname=%s user=%s',
    quote_literal(split_part(current_setting('unix_socket_directories'), ',', 1)),
    current_setting('port'), quote_literal(current_database()), quote_literal(current_user))
$$;
create function pg_temp.u(i int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000033a' || i)::uuid $$;
create function pg_temp.cleanup() returns void language sql as $$
  select dblink_exec(pg_temp.conn(), $q$
    delete from public.audit_events where kind = 'account_deleted' and detail->>'user_hash' in (
      select encode(extensions.digest(('00000000-0000-0000-0000-0000000033a' || i), 'sha256'), 'hex') from generate_series(0, 1) i);
    delete from auth.users where id::text like '00000000-0000-0000-0000-0000000033%';
  $q$);
  select null::void;
$$;
select pg_temp.cleanup();

do $$
begin
  perform tests.ok(not exists (select 1 from public.profiles where role = 'admin'), '4: ilkin şərt: bazada başqa admin yoxdur');
end $$;

create function pg_temp.round() returns text[]
language plpgsql as $$
declare i int; w int; out text[] := '{}'; r text; t0 timestamptz := clock_timestamp();
begin
  perform dblink_exec(pg_temp.conn(), $s$
    insert into auth.users (id, email, raw_user_meta_data)
    select ('00000000-0000-0000-0000-0000000033a' || i)::uuid, 'r33-' || i || '@test.az', '{"display_name":"Paralel Admin"}' from generate_series(0, 1) i
    on conflict (id) do nothing;
    update public.profiles set role = 'admin' where id::text like '00000000-0000-0000-0000-0000000033%';
  $s$);
  perform dblink_connect('lk', pg_temp.conn());
  perform dblink_exec('lk', 'begin');
  perform x from dblink('lk', 'select public._admin_lock()::text') as t (x text);
  for i in 1..2 loop
    perform dblink_connect('c' || i, pg_temp.conn());
    perform dblink_send_query('c' || i, format('select public.prepare_account_deletion(%L)::text /* race33 */', pg_temp.u(i - 1)));
  end loop;
  loop
    perform pg_stat_clear_snapshot();
    select count(*) into w from pg_stat_activity where wait_event_type = 'Lock' and query like '%race33%' and pid <> pg_backend_pid();
    exit when w >= 2 or clock_timestamp() - t0 > interval '10 seconds';
    perform pg_sleep(0.02);
  end loop;
  perform tests.ok(w >= 2, '4: iki adminin silməsi eyni anda admin kilidini gözləyir (' || w || ')');
  perform dblink_exec('lk', 'commit');
  perform dblink_disconnect('lk');
  for i in 1..2 loop
    select t.r into r from dblink_get_result('c' || i) as t (r text);
    out := out || r;
    perform dblink_get_result('c' || i);
    perform dblink_disconnect('c' || i);
  end loop;
  return out;
end $$;

do $$
declare res text[]; k int;
begin
  for k in 1..3 loop
    res := pg_temp.round();
    perform tests.ok((select count(*) from unnest(res) x where (x::jsonb->>'ok')::boolean) = 1
                     and (select count(*) from unnest(res) x where x::jsonb->>'error' = 'last_admin') = 1,
                     '4 raund ' || k || ': biri ok, digəri last_admin (' || array_to_string(res, ' ') || ')');
    perform tests.ok((select count(*) from public.profiles where role = 'admin') = 1, '4 raund ' || k || ': ən azı bir admin qalır');
    perform pg_temp.cleanup();
  end loop;
end $$;

select pg_temp.cleanup();
rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
