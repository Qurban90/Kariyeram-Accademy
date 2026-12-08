-- S3–S4 rəyi M2: blok ilə eyni anda gələn like/şərh (real paralel sessiyalar, dblink; 22/25/28 nümunəsi). Ayrıca sessiya
-- (lk) cütün məsləhətçi kilidini tutur; blok, like və şərh o kilidi gözləyənə qədər gözlənilir, sonra buraxılır. Hansı
-- sıra ilə icra olunsalar da: blokdan sonra iki tərəf arasında like/şərh qalmır, sayğaclar sətir sayına bərabərdir.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create extension if not exists dblink;

create function pg_temp.conn() returns text language sql as $$
  select format('host=%s port=%s dbname=%s user=%s',
    quote_literal(split_part(current_setting('unix_socket_directories'), ',', 1)),
    current_setting('port'), quote_literal(current_database()), quote_literal(current_user))
$$;
create function pg_temp.u(i int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000030a' || i)::uuid $$;
create function pg_temp.cleanup() returns void language sql as $$
  select dblink_exec(pg_temp.conn(), $q$
    delete from public.public_rate_hits h using (
      select encode(extensions.digest(('00000000-0000-0000-0000-0000000030a' || i) || ':' || b, 'sha256'), 'hex') as k
        from generate_series(0, 3) i cross join unnest(array['like', 'comment', 'block', 'profile', 'friend_request']) b) x where h.key = x.k;
    delete from auth.users where id::text like '00000000-0000-0000-0000-0000000030%';
  $q$);
  select null::void;
$$;
select pg_temp.cleanup();
-- B = a0 (hadisənin sahibi), A = a1 (like/şərh yazan), a2 başqa dost (sayğac yoxlaması üçün).
select dblink_exec(pg_temp.conn(), $q$
  insert into auth.users (id, email, raw_user_meta_data)
  select ('00000000-0000-0000-0000-0000000030a' || i)::uuid, 'r30-' || i || '@test.az', '{"display_name":"Paralel Blok"}' from generate_series(0, 2) i;
  do $d$ begin
    perform public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000030%';
  end $d$;
  insert into public.feed_events (user_id, kind, scope, level, payload) values ('00000000-0000-0000-0000-0000000030a0', 'solved', '', 50, '{"total":50}');
$q$);
create function pg_temp.ev() returns bigint language sql stable as $$ select id from public.feed_events where user_id = pg_temp.u(0) $$;
create function pg_temp.consistent() returns boolean language sql stable as $$
  select e.like_count = (select count(*) from public.feed_likes where event_id = e.id)
     and e.comment_count = (select count(*) from public.feed_comments where event_id = e.id and hidden_at is null)
  from public.feed_events e where e.id = pg_temp.ev()
$$;

-- Bir raund: dostluq qurulur, lk cüt kilidini tutur, blok + like + şərh göndərilir, hamısı gözləyəndə buraxılır.
create function pg_temp.round(p_order int) returns jsonb[]
language plpgsql as $$
declare q text[]; i int; w int; out jsonb[] := '{}'; r text; t0 timestamptz := clock_timestamp(); a uuid := pg_temp.u(1); b uuid := pg_temp.u(0); e bigint := pg_temp.ev();
begin
  perform dblink_exec(pg_temp.conn(), format($s$
    delete from public.user_blocks where blocker_id = %1$L;
    delete from public.friendships where user_a = least(%1$L::uuid, %2$L::uuid) and user_b = greatest(%1$L::uuid, %2$L::uuid);
    insert into public.friendships (user_a, user_b, requested_by, state, responded_at)
    select least(%1$L::uuid, x), greatest(%1$L::uuid, x), x, 'accepted', now() from unnest(array[%2$L, %3$L]::uuid[]) x on conflict do nothing;
    delete from public.public_rate_hits;
  $s$, b, a, pg_temp.u(2)));
  q := array[format('public.block_set(%L, (select student_no from public.profiles where id = %L), true)', b, a),
             format('public.feed_like(%L, %s, true)', a, e),
             format('public.feed_comment_add(%L, %s, %L, %L)', a, e, 'yarış şərhi', gen_random_uuid())];
  if p_order = 2 then q := array[q[2], q[3], q[1]]; end if;
  perform dblink_connect('lk', pg_temp.conn());
  perform dblink_exec('lk', 'begin');
  perform x from dblink('lk', format('select public._pair_lock(%L, %L)::text', a, b)) as t (x text);
  for i in 1..3 loop
    perform dblink_connect('c' || i, pg_temp.conn());
    perform dblink_send_query('c' || i, 'select (' || q[i] || ')::text /* race30 */');
  end loop;
  loop
    perform pg_stat_clear_snapshot();
    select count(*) into w from pg_stat_activity where wait_event_type = 'Lock' and query like '%race30%' and pid <> pg_backend_pid();
    exit when w >= 3 or clock_timestamp() - t0 > interval '10 seconds';
    perform pg_sleep(0.02);
  end loop;
  perform tests.ok(w >= 3, 'M2: blok, like, şərh eyni anda cüt kilidini gözləyir (' || w || ')');
  perform dblink_exec('lk', 'commit');
  perform dblink_disconnect('lk');
  for i in 1..3 loop
    select t.r into r from dblink_get_result('c' || i) as t (r text);
    out := out || r::jsonb;
    perform dblink_get_result('c' || i);
    perform dblink_disconnect('c' || i);
  end loop;
  return out;
end $$;

do $$
declare res jsonb[]; k int; e bigint := pg_temp.ev();
begin
  for k in 1..4 loop
    res := pg_temp.round(1 + k % 2);
    perform tests.ok(exists (select 1 from public.user_blocks where blocker_id = pg_temp.u(0) and blocked_id = pg_temp.u(1)), 'M2 raund ' || k || ': blok qüvvədədir');
    perform tests.ok(not exists (select 1 from public.feed_likes where event_id = e and user_id = pg_temp.u(1))
                     and not exists (select 1 from public.feed_comments where event_id = e and user_id = pg_temp.u(1))
                     and not exists (select 1 from public.notifications where user_id = pg_temp.u(0) and actor_id = pg_temp.u(1)),
                     'M2 raund ' || k || ': bloklanan tərəfin like/şərh/bildirişi qalmayıb (' || array_to_string(res, ' ') || ')');
    perform tests.ok(pg_temp.consistent(), 'M2 raund ' || k || ': sayğaclar = sətir sayı');
  end loop;
end $$;

select pg_temp.cleanup();
rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
