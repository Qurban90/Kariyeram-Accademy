-- Dalğa 3, S3: dostluq yazılarının paralel davranışı (real paralel sessiyalar, dblink; 18_rate_concurrency nümunəsi).
-- Determinizm: ayrıca sessiya (lk) cütün məsləhətçi kilidini (_pair_key) tutur; bütün paralel çağırışlar həmin kilidi
-- gözləyənə qədər gözlənilir, sonra kilid buraxılır. Beləcə yarış hər qaçışda ən pis halda yoxlanır.
-- Paralel sessiyalar commit edir: test istifadəçiləri (…0022…) və onların limit sayğacları əvvəldə və sonda silinir.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create extension if not exists dblink;

create function pg_temp.conn() returns text language sql as $$
  select format('host=%s port=%s dbname=%s user=%s',
    quote_literal(split_part(current_setting('unix_socket_directories'), ',', 1)),
    current_setting('port'), quote_literal(current_database()), quote_literal(current_user))
$$;
create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000022' || c)::uuid $$;
create function pg_temp.no(p uuid) returns bigint language sql stable as $$ select student_no from public.profiles where id = p $$;

create function pg_temp.cleanup() returns void language sql as $$
  select dblink_exec(pg_temp.conn(), $q$
    delete from public.public_rate_hits h using (
      select encode(extensions.digest(u.id::text || ':' || b, 'sha256'), 'hex') as k
        from auth.users u cross join unnest(array['profile', 'friend_request', 'block']) b
       where u.id::text like '00000000-0000-0000-0000-0000000022%') x where h.key = x.k;
    delete from auth.users where id::text like '00000000-0000-0000-0000-0000000022%';
  $q$);
  select null::void;
$$;
select pg_temp.cleanup();
select dblink_exec(pg_temp.conn(), $q$
  insert into auth.users (id, email, raw_user_meta_data) values
    ('00000000-0000-0000-0000-0000000022a1', 'x22@test.az', '{"display_name":"Xəyal Paralel"}'),
    ('00000000-0000-0000-0000-0000000022a2', 'y22@test.az', '{"display_name":"Yasəmən Paralel"}'),
    ('00000000-0000-0000-0000-0000000022a3', 'z22@test.az', '{"display_name":"Zaur Paralel"}'),
    ('00000000-0000-0000-0000-0000000022a4', 'w22@test.az', '{"display_name":"Vüsal Paralel"}');
  do $d$ begin
    perform public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000022%';
    -- Limit açarları əvvəlcədən yaradılır: paralel sorğular günün sayğac sətrində yox, cüt kilidində görüşsün.
    perform public._user_rate(id, b, 1000, 1000) from public.profiles cross join unnest(array['profile', 'friend_request', 'block']) b
     where id::text like '00000000-0000-0000-0000-0000000022%';
  end $d$;
$q$);

-- N paralel çağırış (hər biri ayrıca sessiyada, öz tranzaksiyasında): lk cüt kilidini tutur, hamısı gözləyəndə buraxır.
-- Eyni istifadəçinin çağırışları əvvəl öz limit sətrində növbəyə düzülür (o da kilid gözləməsidir).
create function pg_temp.burst(p_sql text[], p_a uuid, p_b uuid) returns jsonb[]
language plpgsql as $$
declare i int; n int := cardinality(p_sql); out jsonb[] := '{}'; r text; w int; t0 timestamptz := clock_timestamp();
begin
  perform dblink_connect('lk', pg_temp.conn());
  perform x from dblink('lk', format('select pg_advisory_lock(%s)::text', public._pair_key(p_a, p_b))) as t (x text);
  for i in 1..n loop
    perform dblink_connect('c' || i, pg_temp.conn());
    perform dblink_send_query('c' || i, 'select (' || p_sql[i] || ')::text /* race22 */');
  end loop;
  loop
    perform pg_stat_clear_snapshot();
    select count(*) into w from pg_stat_activity
     where wait_event_type = 'Lock' and query like '%race22%' and pid <> pg_backend_pid();
    exit when w >= n or clock_timestamp() - t0 > interval '10 seconds';
    perform pg_sleep(0.02);
  end loop;
  perform tests.ok(w >= n, 'paralel: ' || n || ' çağırışın hamısı eyni anda kilid gözləyir (' || w || ')');
  perform x from dblink('lk', format('select pg_advisory_unlock(%s)::text', public._pair_key(p_a, p_b))) as t (x text);
  perform dblink_disconnect('lk');
  for i in 1..n loop
    select t.r into r from dblink_get_result('c' || i) as t (r text);
    out := out || r::jsonb;
    perform dblink_get_result('c' || i);
    perform dblink_disconnect('c' || i);
  end loop;
  return out;
end $$;

-- 1. Qarşılıqlı eyni anda sorğu: bir sətir, dostluq; biri outgoing, digəri friend.
do $$
declare x uuid := pg_temp.u('a1'); y uuid := pg_temp.u('a2'); res jsonb[];
begin
  res := pg_temp.burst(array[format('public.friend_request(%L, %s)', x, pg_temp.no(y)), format('public.friend_request(%L, %s)', y, pg_temp.no(x))], x, y);
  perform tests.ok((select count(*) from public.friendships where user_a = least(x, y) and user_b = greatest(x, y)) = 1, 'qarşılıqlı: bir sətir');
  perform tests.ok((select state from public.friendships where user_a = least(x, y) and user_b = greatest(x, y)) = 'accepted', 'qarşılıqlı: dostluq yaranır (iki pending yox)');
  perform tests.ok((select array_agg(r->>'relation' order by r->>'relation') from unnest(res) r) = array['friend', 'outgoing'],
                   'qarşılıqlı: cavablar outgoing + friend (' || array_to_string(res, ', ') || ')');
  perform tests.ok((select count(*) from public.notifications where kind = 'friend_accept' and user_id in (x, y) and actor_id in (x, y)) = 1,
                   'qarşılıqlı: bir friend_accept bildirişi');
end $$;

-- 2. Eyni sorğunun paralel təkrarı (şəbəkə təkrarı): bir sətir, bir bildiriş, ikisi də outgoing.
do $$
declare x uuid := pg_temp.u('a1'); z uuid := pg_temp.u('a3'); res jsonb[]; q text;
begin
  q := format('public.friend_request(%L, %s)', x, pg_temp.no(z));
  res := pg_temp.burst(array[q, q, q], x, z);
  perform tests.ok((select bool_and(r = '{"relation":"outgoing"}') from unnest(res) r), 'təkrar: hamısı outgoing');
  perform tests.ok((select count(*) from public.friendships where user_a = least(x, z) and user_b = greatest(x, z) and state = 'pending') = 1, 'təkrar: bir pending sətir');
  perform tests.ok((select count(*) from public.notifications where user_id = z and actor_id = x and kind = 'friend_request') = 1, 'təkrar: bir bildiriş');
end $$;

-- 3. Eyni anda qəbul + ləğv: nəticə ardıcıl icralardan biridir, ara vəziyyət və yetim bildiriş yoxdur.
do $$
declare x uuid := pg_temp.u('a1'); w uuid := pg_temp.u('a4'); res jsonb[]; st text; i int;
begin
  for i in 1..2 loop
    perform dblink_exec(pg_temp.conn(), format($q$
      delete from public.friendships where user_a = least(%1$L::uuid, %2$L::uuid) and user_b = greatest(%1$L::uuid, %2$L::uuid);
      delete from public.notifications where user_id in (%1$L, %2$L);
      do $d$ begin perform public.friend_request(%1$L, %3$s); end $d$;$q$, x, w, pg_temp.no(w)));
    -- i = 1: qəbul əvvəl göndərilir; i = 2: ləğv əvvəl (kilid buraxılandan sonrakı sıra yenə də təsadüfidir).
    if i = 1 then
      res := pg_temp.burst(array[format('public.friend_respond(%L, %s, true)', w, pg_temp.no(x)), format('public.friend_cancel(%L, %s)', x, pg_temp.no(w))], x, w);
    else
      res := pg_temp.burst(array[format('public.friend_cancel(%L, %s)', x, pg_temp.no(w)), format('public.friend_respond(%L, %s, true)', w, pg_temp.no(x))], x, w);
      res := array[res[2], res[1]];
    end if;
    select state into st from public.friendships where user_a = least(x, w) and user_b = greatest(x, w);
    if res[1] = '{"relation":"friend"}' then
      perform tests.ok(st = 'accepted' and res[2] = '{"relation":"friend"}', 'qəbul+ləğv ' || i || ': qəbul qalib: dostluq, ləğv həqiqi vəziyyəti (friend) qaytarır');
      perform tests.ok(exists (select 1 from public.notifications where user_id = x and actor_id = w and kind = 'friend_accept'), 'qəbul+ləğv ' || i || ': friend_accept var');
    else
      perform tests.ok(res[1]->>'error' = 'not_found' and st is null and res[2] = '{"relation":"none"}', 'qəbul+ləğv ' || i || ': ləğv qalib: sətir yoxdur, qəbul not_found');
      perform tests.ok(not exists (select 1 from public.notifications where user_id in (x, w) and actor_id in (x, w)), 'qəbul+ləğv ' || i || ': yetim bildiriş yoxdur');
    end if;
  end loop;
end $$;

-- 4. Eyni anda blok + sorğu: sonda blok var, dostluq/sorğu və bildiriş yoxdur.
do $$
declare y uuid := pg_temp.u('a2'); z uuid := pg_temp.u('a3'); res jsonb[];
begin
  res := pg_temp.burst(array[format('public.friend_request(%L, %s)', z, pg_temp.no(y)), format('public.block_set(%L, %s, true)', y, pg_temp.no(z))], y, z);
  perform tests.ok(res[2] = '{"blocked":true}', 'blok+sorğu: blok uğurlu');
  perform tests.ok(res[1] = '{"relation":"outgoing"}' or res[1]->>'error' = 'not_found', 'blok+sorğu: sorğu ya əvvəl keçib, ya not_found (' || res[1]::text || ')');
  perform tests.ok(exists (select 1 from public.user_blocks where blocker_id = y and blocked_id = z), 'blok+sorğu: blok sətri var');
  perform tests.ok(not exists (select 1 from public.friendships where user_a = least(y, z) and user_b = greatest(y, z)), 'blok+sorğu: sorğu sətri qalmır');
  perform tests.ok(not exists (select 1 from public.notifications where user_id in (y, z) and actor_id in (y, z)), 'blok+sorğu: bildiriş qalmır');
end $$;

select pg_temp.cleanup();
rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
