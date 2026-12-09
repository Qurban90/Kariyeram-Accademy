-- Gate 3 auditi, Important 2 (migrasiya 20261209000010_user_rate_scope): istifadəçi limit açarları qonaqların gündəlik
-- yeni mənbə həddini (public_rate_days) yemir; qonaq həddi dəqiq qalır; capacity audit-i yalnız qonaq yolundadır;
-- təmizlik hər ikisini silir. Real paralel sessiyalar dblink ilə (test 18 kimi; ayrıca fayl, yazılar commit olunur və
-- sonda silinir). Günlər gələcəkdədir (2031-02-0x). Təkrar işə salına bilir.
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
    delete from public.public_rate_hits where day between '2031-02-01' and '2031-02-05';
    delete from public.public_rate_days where day between '2031-02-01' and '2031-02-05';
    delete from public.audit_events where kind = 'public_rate_capacity' and detail->>'day' between '2031-02-01' and '2031-02-05';
  $q$);
  select null::void;
$$;
select pg_temp.cleanup();

create function pg_temp.k(p text) returns text language sql immutable as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

-- N paralel sorğu (hər biri ayrı sessiyada, asinxron). p_hold: 'guest' → lk sessiyası qonaq gün sətrini kilidləyir;
-- 'key:<açar>' → lk sessiyası həmin açarın sətrini commit etmədən yaradır (ilk insert yarışının ən pis halı).
-- Kilid buraxılmadan ƏVVƏL: istifadəçi sorğularından neçəsi artıq bitib (kilid gözləmədən) — nəticə out[1].
create function pg_temp.burst(p_sql text[], p_day date, p_hold text, p_expect_wait int) returns text[]
language plpgsql as $$
declare i int; n int := cardinality(p_sql); out text[] := '{}'; r text; w int; t0 timestamptz := clock_timestamp(); done_before int := 0;
begin
  perform dblink_connect('lk', pg_temp.conn());
  perform dblink_exec('lk', 'begin');
  if p_hold = 'guest' then
    perform dblink_exec(pg_temp.conn(), format('insert into public.public_rate_days (day, keys) values (%L, 0) on conflict do nothing', p_day));
    perform x from dblink('lk', format('select 1 from public.public_rate_days where day = %L for update', p_day)) as t (x int);
  else
    perform dblink_exec('lk', format('insert into public.public_rate_hits (key, day, day_hits, min_start, min_hits) values (%L, %L, 0, now(), 0)',
                                     substr(p_hold, 5), p_day));
  end if;
  for i in 1..n loop perform dblink_connect('c' || i, pg_temp.conn()); end loop;
  for i in 1..n loop perform dblink_send_query('c' || i, p_sql[i]); end loop;
  -- Gözlənilən sayda sorğu kilid gözləyənə qədər (ən çox 10 s); qalanlarının bitməsi üçün də vaxt.
  loop
    perform pg_stat_clear_snapshot();
    select count(*) into w from pg_stat_activity where wait_event_type = 'Lock' and query like '%/*b35*/%';
    select count(*) into done_before from generate_series(1, n) j where dblink_is_busy('c' || j) = 0;
    exit when (w >= p_expect_wait and w + done_before >= n) or clock_timestamp() - t0 > interval '10 seconds';
    perform pg_sleep(0.02);
  end loop;
  perform tests.ok(w = p_expect_wait, 'paralel: kilid gözləyən sorğu sayı ' || p_expect_wait || ' (' || w || ')');
  perform dblink_exec('lk', 'rollback');
  perform dblink_disconnect('lk');
  for i in 1..n loop
    select t.r into r from dblink_get_result('c' || i) as t (r text);
    out := out || r;
    perform dblink_get_result('c' || i);
    perform dblink_disconnect('c' || i);
  end loop;
  return array[done_before::text] || out;
end $$;

do $$
declare d1 timestamptz := '2031-02-01 10:00:05+00'; d2 timestamptz := '2031-02-02 10:00:05+00'; d3 timestamptz := '2031-02-03 10:00:05+00';
        d4 timestamptz := '2031-02-04 10:00:05+00'; res text[]; q text[]; n_ok int; n_cap int; k text;
begin
  -- 1. 50 istifadəçi açarı: qonaq gün sayğacı yaranmır; sonra qonaq həddi (3) dəqiq işləyir.
  for i in 1..50 loop
    perform tests.ok((public._user_rate_take(pg_temp.k('u35:' || i), 20, 500, d1)->>'ok')::boolean, 'istifadəçi açarı keçir #' || i);
  end loop;
  perform tests.ok(not exists (select 1 from public.public_rate_days where day = '2031-02-01'), '1: 50 istifadəçi açarı qonaq sayğacını yaratmır');
  perform tests.ok((select count(*) from public.public_rate_hits where day = '2031-02-01') = 50, '1: istifadəçi sətirləri ortaq cədvəldədir (silmə/təmizlik eyni)');
  for i in 1..3 loop
    perform tests.ok((public.public_rate_take(pg_temp.k('g35:' || i), 10, 100, 3, d1)->>'ok')::boolean, '1: qonaq #' || i || ' həddə qədər keçir');
  end loop;
  perform tests.ok(public.public_rate_take(pg_temp.k('g35:4'), 10, 100, 3, d1)->>'reason' = 'capacity', '1: 4-cü qonaq capacity (hədd dəqiq qalır)');
  perform tests.ok((select keys from public.public_rate_days where day = '2031-02-01') = 4, '1: qonaq sayğacında yalnız qonaqlar (3 + ilk rədd)');
  perform tests.ok((public._user_rate_take(pg_temp.k('u35:51'), 20, 500, d1)->>'ok')::boolean, '1: qonaq həddi dolanda yeni istifadəçi açarı yenə keçir');

  -- 2. Auditorun ssenarisi: gündə 20 001 istifadəçi açarı → yeni qonaq defolt hədd (20 000) ilə keçir, audit yoxdur.
  perform public._user_rate_take(pg_temp.k('u35b:' || i), 20, 500, d2) from generate_series(1, 20001) i;
  perform tests.ok((select count(*) from public.public_rate_hits where day = '2031-02-02') = 20001, '2: 20 001 istifadəçi sətri');
  perform tests.ok((public.public_rate_take(pg_temp.k('g35b:1'), 10, 100, 20000, d2)->>'ok')::boolean, '2: 20 001 istifadəçi açarından sonra yeni qonaq keçir');
  perform tests.ok((select keys from public.public_rate_days where day = '2031-02-02') = 1, '2: qonaq sayğacı = 1');
  perform tests.ok(not exists (select 1 from public.audit_events where kind = 'public_rate_capacity' and detail->>'day' = '2031-02-02'),
                   '2: saxta public_rate_capacity audit sətri yoxdur');
  perform tests.ok((select count(*) from public.audit_events where kind = 'public_rate_capacity' and detail->>'day' = '2031-02-01') = 1,
                   '2: audit yalnız qonaq həddi dolanda (gün 1, bir dəfə)');

  -- 3. Paralel, qarışıq: qonaq gün sətri kilidlidir; 6 yeni qonaq (hədd 3) və 6 istifadəçi açarı eyni anda.
  --    İstifadəçilər kilidi gözləmir (hamısı kilid buraxılmadan bitir), qonaqlar gözləyir; sonra qonaqlar dəqiq 3/3.
  q := array(select format('/*b35*/ select public.public_rate_take(%L, 10, 100, 3, %L)::text', pg_temp.k('g35c:' || i), d3) from generate_series(1, 6) i)
    || array(select format('/*b35*/ select public._user_rate_take(%L, 20, 500, %L)::text', pg_temp.k('u35c:' || i), d3) from generate_series(1, 6) i);
  res := pg_temp.burst(q, '2031-02-03', 'guest', 6);
  perform tests.ok(res[1]::int = 6, '3: 6 istifadəçi sorğusu qonaq kilidi altında gözləmədən bitdi (' || res[1] || ')');
  select count(*) filter (where (x::jsonb->>'ok')::boolean), count(*) filter (where x::jsonb->>'reason' = 'capacity') into n_ok, n_cap from unnest(res[2:7]) x;
  perform tests.ok(n_ok = 3 and n_cap = 3, '3: paralel qonaqlar: dəqiq 3 keçir, 3 capacity (' || n_ok || '/' || n_cap || ')');
  perform tests.ok((select count(*) from unnest(res[8:13]) x where (x::jsonb->>'ok')::boolean) = 6, '3: 6 istifadəçi açarının hamısı keçir');
  -- Paralel rəddlər sərhəddə sayğacı qaldırır (test 18 qaydası): 6 = yalnız 6 qonaq, 6 istifadəçi açarı sayılmır.
  perform tests.ok((select keys from public.public_rate_days where day = '2031-02-03') = 6, '3: qonaq sayğacı yalnız 6 qonağı sayır, istifadəçiləri yox');

  -- 4. Eyni istifadəçi açarının 20 paralel İLK sorğusu (ilk insert yarışı, lk sətri commit etmədən tutur):
  --    bir sətir, hamısı sayılır, dəqiqədə dəqiq 10 keçir, qonaq sayğacı yaranmır.
  k := pg_temp.k('u35d');
  res := pg_temp.burst(array_fill(format('/*b35*/ select public._user_rate_take(%L, 10, 500, %L)::text', k, d4), array[20]), '2031-02-04', 'key:' || k, 20);
  perform tests.ok((select count(*) from public.public_rate_hits where key = k and day = '2031-02-04') = 1, '4: paralel: bir açar, bir sətir');
  perform tests.ok((select day_hits from public.public_rate_hits where key = k and day = '2031-02-04') = 20, '4: paralel: 20 sorğunun hamısı sayılır');
  perform tests.ok((select count(*) from unnest(res[2:21]) x where (x::jsonb->>'ok')::boolean) = 10, '4: paralel: dəqiqədə dəqiq 10 keçir');
  perform tests.ok(not exists (select 1 from public.public_rate_days where day = '2031-02-04'), '4: paralel: qonaq sayğacı yaranmır');
  -- Paralel sessiyaların commit etdiyi sətrə əsas tranzaksiyadan yazmaq olmaz (sətir kilidi sonda dblink təmizliyini
  -- gözlədərdi): ayrıca sessiyada.
  perform tests.ok((select (x::jsonb->>'ok')::boolean from dblink(pg_temp.conn(),
                     format('select public._user_rate_take(%L, 10, 500, %L)::text', k, d4 + interval '1 minute')) as t (x text)),
                   '4: növbəti dəqiqə yenə keçir');
  perform tests.ok((select not (x::jsonb->>'ok')::boolean from dblink(pg_temp.conn(),
                     format('select public._user_rate_take(%L, 10, 21, %L)::text', k, d4 + interval '2 minute')) as t (x text)),
                   '4: gündəlik hədd (21) aşılır');
end $$;

select pg_temp.cleanup();

-- 5. _user_rate (bugünkü real yol): qonaq sayğacına toxunmur; təmizlik hər iki növ köhnə sətri silir; icazələr.
do $$
declare v_before int; u uuid := gen_random_uuid(); old date := (now() at time zone 'utc')::date - 3;
begin
  select coalesce((select keys from public.public_rate_days where day = (now() at time zone 'utc')::date), -1) into v_before;
  for i in 1..5 loop perform public._user_rate(u, 'b35_' || i, 10, 50); end loop;
  perform tests.ok(coalesce((select keys from public.public_rate_days where day = (now() at time zone 'utc')::date), -1) = v_before,
                   '5: _user_rate bugünkü qonaq sayğacını dəyişmir');
  perform tests.ok((select count(*) from public.public_rate_hits where key = any (array(select encode(extensions.digest(u::text || ':b35_' || i, 'sha256'), 'hex')
                    from generate_series(1, 5) i))) = 5, '5: _user_rate sətirləri yazılır');
  perform tests.ok(public._user_rate(u, 'b35_x', 2, 50) and public._user_rate(u, 'b35_x', 2, 50) and not public._user_rate(u, 'b35_x', 2, 50),
                   '5: _user_rate dəqiqə həddi işləyir');
  insert into public.public_rate_hits (key, day, day_hits, min_start, min_hits) values
    (pg_temp.k('old-user'), old, 1, now(), 1), (pg_temp.k('old-guest'), old, 1, now(), 1);
  insert into public.public_rate_days (day, keys) values (old, 1) on conflict (day) do nothing;
  perform public.maintenance_cleanup();
  perform tests.ok(not exists (select 1 from public.public_rate_hits where day = old) and not exists (select 1 from public.public_rate_days where day = old),
                   '5: maintenance_cleanup köhnə istifadəçi və qonaq sətirlərini və gün sayğacını silir');
  perform tests.ok(not has_function_privilege('authenticated', 'public._user_rate_take(text,integer,integer,timestamptz)', 'execute')
                   and not has_function_privilege('anon', 'public._user_rate_take(text,integer,integer,timestamptz)', 'execute')
                   and has_function_privilege('service_role', 'public._user_rate_take(text,integer,integer,timestamptz)', 'execute'),
                   '5: _user_rate_take yalnız service_role');
  perform tests.ok(public._user_rate_take('xyz', 1, 1)->>'error' = 'bad_key', '5: açar formatı yoxlanır');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
