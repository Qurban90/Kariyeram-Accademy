-- IP limitinin paralel davranışı (public_rate_take): real paralel sessiyalar dblink ilə (asinxron sorğular).
-- Ayrıca fayldır: 17-ci test migrasiyanı tranzaksiya daxilində təkrar tətbiq edir və cədvəllərə kilid saxlayır,
-- paralel sessiyalar onu gözləyib donardı. Paralel sessiyaların yazıları commit olunur: sonda dblink ilə silinir.
-- Günlər gələcəkdədir (2031-01-0x) ki, real sayğaclarla qarışmasın.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create extension if not exists dblink;

create function pg_temp.conn() returns text language sql as $$
  select format('host=%s port=%s dbname=%s user=%s',
    quote_literal(split_part(current_setting('unix_socket_directories'), ',', 1)),
    current_setting('port'), quote_literal(current_database()), quote_literal(current_user))
$$;

-- N paralel sorğu: hər sessiyaya bir çağırış göndərilir (asinxron), sonra nəticələr toplanır.
create function pg_temp.burst(p_keys text[], p_max_keys int, p_now timestamptz) returns text[]
language plpgsql as $$
declare i int; n int := cardinality(p_keys); out text[] := '{}'; r text;
begin
  for i in 1..n loop
    perform dblink_connect('c' || i, pg_temp.conn());
  end loop;
  for i in 1..n loop
    perform dblink_send_query('c' || i, format('select public.public_rate_take(%L, 10, 100, %s, %L)::text', p_keys[i], p_max_keys, p_now));
  end loop;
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
  res := pg_temp.burst(v_keys, 3, d3 + interval '1 minute');
  perform tests.ok((res[1]::jsonb->>'ok')::boolean, 'paralel: hədd dolanda köhnə mənbə davam edir');
end $$;

-- Paralel sessiyaların commit olunmuş yazılarını sil.
select dblink_exec(pg_temp.conn(), $q$
  delete from public.public_rate_hits where day between '2031-01-01' and '2031-01-03';
  delete from public.public_rate_days where day between '2031-01-01' and '2031-01-03';
  delete from public.audit_events where kind = 'public_rate_capacity' and detail->>'day' between '2031-01-01' and '2031-01-03';
$q$);
rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
