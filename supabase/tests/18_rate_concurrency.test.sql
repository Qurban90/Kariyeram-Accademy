-- IP limitinin paralel davranışı (public_rate_take): real paralel sessiyalar dblink ilə (asinxron sorğular).
-- Ayrıca fayldır: 17-ci test migrasiyanı tranzaksiya daxilində təkrar tətbiq edir və cədvəllərə kilid saxlayır,
-- paralel sessiyalar onu gözləyib donardı. Paralel sessiyaların yazıları commit olunur: sonda dblink ilə silinir.
-- Günlər gələcəkdədir (2031-01-0x) ki, real sayğaclarla qarışmasın.
-- Təkrar işə salına bilir: əvvəlki uğursuz qaçışın commit olunmuş sətirləri ƏVVƏLCƏ (və sonda) silinir.
-- Determinizm: hər "burst"-dan əvvəl ayrıca sessiya (lk) günün sayğac sətrini kilidləyir; bütün paralel sorğular
-- kilid gözləmədə görünənə qədər gözlənilir, sonra kilid buraxılır. Beləcə yarış hər qaçışda ən pis halda yoxlanır
-- (sorğuların bir-birindən sonra təsadüfən sıra ilə gəlməsi testi səhvən keçirmir).
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create extension if not exists dblink;

create function pg_temp.conn() returns text language sql as $$
  select format('host=%s port=%s dbname=%s user=%s',
    quote_literal(split_part(current_setting('unix_socket_directories'), ',', 1)),
    current_setting('port'), quote_literal(current_database()), quote_literal(current_user))
$$;

-- Bu testin commit olunmuş sətirləri (2031-01-01..04): ayrıca sessiyada silinir (əsas tranzaksiya geri qaytarılır).
create function pg_temp.cleanup() returns void language sql as $$
  select dblink_exec(pg_temp.conn(), $q$
    delete from public.public_rate_hits where day between '2031-01-01' and '2031-01-04';
    delete from public.public_rate_days where day between '2031-01-01' and '2031-01-04';
    delete from public.audit_events where kind = 'public_rate_capacity' and detail->>'day' between '2031-01-01' and '2031-01-04';
  $q$);
  select null::void;
$$;
select pg_temp.cleanup();

-- N paralel sorğu: hər sessiyaya bir çağırış göndərilir (asinxron), sonra nəticələr toplanır.
-- p_lock = false: köhnə mənbə gün sayğacına toxunmur, kilid gözləməsi olmur (ardıcıl göndərilir).
create function pg_temp.burst(p_keys text[], p_max_keys int, p_now timestamptz, p_lock boolean default true) returns text[]
language plpgsql as $$
declare i int; n int := cardinality(p_keys); out text[] := '{}'; r text; w int; t0 timestamptz := clock_timestamp();
        v_day date := (p_now at time zone 'utc')::date;
begin
  -- Günün sayğac sətri (yoxdursa keys = 0 ilə) commit olunur, sonra lk sessiyası onu açıq tranzaksiyada kilidləyir.
  if p_lock then
    perform dblink_exec(pg_temp.conn(), format('insert into public.public_rate_days (day, keys) values (%L, 0) on conflict do nothing', v_day));
    perform dblink_connect('lk', pg_temp.conn());
    perform dblink_exec('lk', 'begin');
    perform x from dblink('lk', format('select 1 from public.public_rate_days where day = %L for update', v_day)) as t (x int);
  end if;
  for i in 1..n loop
    perform dblink_connect('c' || i, pg_temp.conn());
  end loop;
  for i in 1..n loop
    perform dblink_send_query('c' || i, format('select public.public_rate_take(%L, 10, 100, %s, %L)::text', p_keys[i], p_max_keys, p_now));
  end loop;
  -- Hamısı kilid gözləyənə qədər (ən çox 10 s): yalnız bu "burst"-un sessiyaları sayılır (sorğu mətnində gün var).
  loop
    exit when not p_lock;
    -- pg_stat_activity tranzaksiya ərzində keşlənir: hər yoxlamadan əvvəl təzə görüntü.
    perform pg_stat_clear_snapshot();
    select count(*) into w from pg_stat_activity
     where wait_event_type = 'Lock' and query like '%public_rate_take(%' and query like '%' || p_now::text || '%';
    exit when w >= n or clock_timestamp() - t0 > interval '10 seconds';
    perform pg_sleep(0.02);
  end loop;
  if p_lock then
    perform tests.ok(w >= n, 'paralel: ' || n || ' sorğunun hamısı eyni anda kilid gözləyir (' || w || ')');
    perform dblink_exec('lk', 'commit');
    perform dblink_disconnect('lk');
  end if;
  for i in 1..n loop
    select t.r into r from dblink_get_result('c' || i) as t (r text);
    out := out || r;
    perform dblink_get_result('c' || i);  -- boş nəticə: sorğu bitdi
    perform dblink_disconnect('c' || i);
  end loop;
  return out;
end $$;

do $$
declare k text := repeat('7a', 32); res text[]; d1 timestamptz := '2031-01-01 10:00:05+00'; d2 timestamptz := '2031-01-02 10:00:05+00';
        d3 timestamptz := '2031-01-03 10:00:05+00'; v_keys text[]; n_ok int; n_cap int;
begin
  -- 1. Bir yeni mənbədən 20 paralel İLK sorğu: gündəlik mənbə sayğacı dəqiq 1 artır, bir sətir, dəqiqədə dəqiq 10 keçir.
  res := pg_temp.burst(array_fill(k, array[20]), 20000, d1);
  perform tests.ok((select keys from public.public_rate_days where day = '2031-01-01') = 1, 'paralel: bir mənbənin 20 ilk sorğusu sayğacı 1 artırır');
  perform tests.ok((select count(*) from public.public_rate_hits where key = k and day = '2031-01-01') = 1, 'paralel: bir mənbə, bir sətir');
  perform tests.ok((select count(*) from unnest(res) x where (x::jsonb->>'ok')::boolean) = 10, 'paralel: dəqiqədə dəqiq 10 sorğu keçir');
  perform tests.ok((select day_hits from public.public_rate_hits where key = k and day = '2031-01-01') = 20, 'paralel: bütün 20 sorğu sayılır');

  -- 2. N fərqli mənbə paralel: sayğac dəqiq N artır.
  v_keys := array(select md5('src' || i) || md5('src2' || i) from generate_series(1, 12) i);
  res := pg_temp.burst(v_keys, 20000, d2);
  perform tests.ok((select keys from public.public_rate_days where day = '2031-01-02') = 12, 'paralel: 12 fərqli mənbə sayğacı 12 artırır');
  perform tests.ok((select count(*) from unnest(res) x where (x::jsonb->>'ok')::boolean) = 12, 'paralel: hamısı keçir');

  -- 3. Hədd (3) paralel 8 yeni mənbə ilə: dəqiq 3 keçir, qalanı capacity, yalnız 3 sətir; köhnə mənbə davam edir.
  v_keys := array(select md5('cap' || i) || md5('cap2' || i) from generate_series(1, 8) i);
  res := pg_temp.burst(v_keys, 3, d3);
  select count(*) filter (where (x::jsonb->>'ok')::boolean), count(*) filter (where x::jsonb->>'reason' = 'capacity') into n_ok, n_cap from unnest(res) x;
  perform tests.ok(n_ok = 3 and n_cap = 5, 'paralel: hədd 3 olanda dəqiq 3 yeni mənbə keçir, 5-i capacity (' || n_ok || '/' || n_cap || ')');
  perform tests.ok((select count(*) from public.public_rate_hits where day = '2031-01-03') = 3, 'paralel: rədd olunan mənbəyə sətir qalmır');
  perform tests.ok((select count(*) from public.audit_events where kind = 'public_rate_capacity' and detail->>'day' = '2031-01-03') = 1,
                   'paralel: hədd aşılanda audit-ə gündə bir qeyd');
  v_keys := array(select key from public.public_rate_hits where day = '2031-01-03' limit 1);
  res := pg_temp.burst(v_keys, 3, d3 + interval '1 minute', false);
  perform tests.ok((res[1]::jsonb->>'ok')::boolean, 'paralel: hədd dolanda köhnə mənbə davam edir');
end $$;

-- 4. Hədd dolduqdan sonra yeni mənbə: sətir yaradılıb silinmir və sayğac artmır (gərəksiz yazı yoxdur); audit bir dəfədir.
do $$
declare d4 timestamptz := '2031-01-04 10:00:05+00'; r jsonb; v_keys int; k text;
begin
  -- Hədd 2: iki mənbə keçir, üçüncü ilk rədddə sayğacı bir dəfə (hədd + 1) qaldırır və audit yazır.
  perform tests.ok((public.public_rate_take(md5('q1') || md5('q1b'), 10, 100, 2, d4)->>'ok')::boolean, 'hədd: 1-ci mənbə keçir');
  perform tests.ok((public.public_rate_take(md5('q2') || md5('q2b'), 10, 100, 2, d4)->>'ok')::boolean, 'hədd: 2-ci mənbə keçir');
  r := public.public_rate_take(md5('q3') || md5('q3b'), 10, 100, 2, d4);
  perform tests.ok(r->>'reason' = 'capacity', 'hədd: 3-cü mənbə capacity');
  select keys into v_keys from public.public_rate_days where day = '2031-01-04';
  perform tests.ok(v_keys = 3, 'hədd: ilk rədd sayğacı hədd + 1 edir (' || v_keys || ')');
  for k in select md5('r' || i) || md5('rb' || i) from generate_series(1, 5) i loop
    perform tests.ok(public.public_rate_take(k, 10, 100, 2, d4)->>'reason' = 'capacity', 'hədd: sonrakı yeni mənbə də capacity');
  end loop;
  perform tests.ok((select keys from public.public_rate_days where day = '2031-01-04') = 3, 'hədd: sonrakı rəddlər sayğacı artırmır');
  perform tests.ok((select count(*) from public.public_rate_hits where day = '2031-01-04') = 2, 'hədd: rədd olunana sətir yaradılmır');
  perform tests.ok((select count(*) from public.audit_events where kind = 'public_rate_capacity' and detail->>'day' = '2031-01-04') = 1,
                   'hədd: audit qeydi bir dəfə');
  perform tests.ok((public.public_rate_take(md5('q1') || md5('q1b'), 10, 100, 2, d4)->>'ok')::boolean, 'hədd: köhnə mənbə davam edir');
end $$;

-- Paralel sessiyaların commit olunmuş yazılarını sil.
select pg_temp.cleanup();
rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
