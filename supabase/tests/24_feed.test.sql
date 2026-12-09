-- Dalğa 3, S4 "Bülleten" (CONTRACTS-WAVE-3 1.2, 3.2, 5.3 "T7", 5.4): feed_likes, feed_comments, sayğac trigger-ləri,
-- feed_list (dostlar + özü, show_in_feed, backfill, moderasiya, blok, açar dəstli səhifələmə), idempotent like,
-- şərhlər (clientId, süzgəc, limit, yalnız müəllif silir), IDOR halları, bildirişlər. Paralel sayğac testi: 25_feed_race.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000024a1', 'a24@test.az', '{"display_name":"Aysel Məmmədova"}'),
  ('00000000-0000-0000-0000-0000000024a2', 'b24@test.az', '{"display_name":"Bəxtiyar Əliyev"}'),
  ('00000000-0000-0000-0000-0000000024a3', 'c24@test.az', '{"display_name":"Cavid Həsənov"}'),
  ('00000000-0000-0000-0000-0000000024a4', 'd24@test.az', '{"display_name":"Dost Olmayan"}'),
  ('00000000-0000-0000-0000-0000000024a5', 'e24@test.az', '{"display_name":"Elvin Qapalı"}'),
  ('00000000-0000-0000-0000-0000000024a6', 'f24@test.az', '{"display_name":"Fidan Dayandırılmış"}');
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000024%';
update public.profiles set suspended_until = now() + interval '1 hour' where id = '00000000-0000-0000-0000-0000000024a6';
-- A dostları: B, C, E (E qapalı profil), F (dayandırılmış). D dost deyil.
insert into public.friendships (user_a, user_b, requested_by, state, responded_at)
select least('00000000-0000-0000-0000-0000000024a1'::uuid, x), greatest('00000000-0000-0000-0000-0000000024a1'::uuid, x), x, 'accepted', now()
from unnest(array['00000000-0000-0000-0000-0000000024a2', '00000000-0000-0000-0000-0000000024a3', '00000000-0000-0000-0000-0000000024a5',
                  '00000000-0000-0000-0000-0000000024a6']::uuid[]) x;
update public.profiles set is_private = true where id = '00000000-0000-0000-0000-0000000024a5';

create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000024' || c)::uuid $$;
create function pg_temp.rl() returns void language sql as $$ delete from public.public_rate_hits; delete from public.public_rate_days; $$;
create temp table outs (r jsonb) on commit drop;
create function pg_temp.o(r jsonb) returns jsonb language plpgsql as $$ begin insert into outs values (r); return r; end $$;
-- Hadisə: istifadəçi, növ, səviyyə, əlavə sahələr.
create function pg_temp.ev(p_user uuid, p_kind text, p_level int, p_backfill boolean default false, p_hidden boolean default false) returns bigint
language sql as $$
  insert into public.feed_events (user_id, kind, scope, level, payload, backfill, hidden_at)
  values (p_user, p_kind, '', p_level, jsonb_build_object('total', p_level), p_backfill, case when p_hidden then now() end) returning id
$$;
create function pg_temp.ids(r jsonb) returns bigint[] language sql as $$ select coalesce(array_agg((x->>'id')::bigint order by o), '{}') from jsonb_array_elements(r->'items') with ordinality t (x, o) $$;
create function pg_temp.cnt(p bigint) returns text language sql as $$
  select like_count || '/' || comment_count || '|' || (select count(*) from public.feed_likes where event_id = p) || '/' ||
         (select count(*) from public.feed_comments where event_id = p and hidden_at is null) from public.feed_events where id = p
$$;
create temp table ev (name text primary key, id bigint) on commit drop;

-- ============ 1. Sxem və bağlılıq ============
do $$
declare t text; f text;
begin
  foreach t in array array['public.feed_likes', 'public.feed_comments'] loop
    perform tests.ok((select relrowsecurity from pg_class where oid = t::regclass), t || ': RLS açıqdır');
    perform tests.ok(not exists (select 1 from pg_policies where schemaname || '.' || tablename = t), t || ': klient siyasəti yoxdur');
    perform tests.ok(not has_table_privilege('authenticated', t, 'select') and not has_table_privilege('anon', t, 'select')
                     and not has_table_privilege('authenticated', t, 'insert') and not has_table_privilege('authenticated', t, 'delete'), t || ': klient oxuya və yaza bilmir');
  end loop;
  foreach f in array array['public._can_see_event(uuid,bigint)', 'public._comment_json(uuid,bigint)', 'public.feed_list(uuid,bigint)',
                           'public.feed_like(uuid,bigint,boolean)', 'public.feed_comments(uuid,bigint,bigint)',
                           'public.feed_comment_add(uuid,bigint,text,uuid)', 'public.feed_comment_delete(uuid,bigint)',
                           'public._block_cleanup(uuid,uuid)', 'public.notifications_list(uuid,bigint)'] loop
    perform tests.ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
                     and has_function_privilege('service_role', f, 'execute'), f || ': yalnız service_role');
  end loop;
  foreach t in array array['feed_likes_user', 'feed_comments_event', 'feed_comments_user', 'feed_comments_hidden_by'] loop
    perform tests.ok(exists (select 1 from pg_indexes where schemaname = 'public' and indexname = t), 'indeks: ' || t);
  end loop;
  perform tests.ok(exists (select 1 from pg_constraint where conname = 'notifications_comment_fk' and convalidated), 'notifications.comment_id → feed_comments FK');
end $$;

-- ============ 2. Bülleten: kim görünür ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); c uuid := pg_temp.u('a3'); d uuid := pg_temp.u('a4'); e uuid := pg_temp.u('a5');
        r jsonb; v bigint[];
begin
  insert into ev values ('a_own', pg_temp.ev(a, 'solved', 50)), ('b1', pg_temp.ev(b, 'solved', 50)), ('c1', pg_temp.ev(c, 'solved', 50)),
                        ('d1', pg_temp.ev(d, 'solved', 50)), ('e1', pg_temp.ev(e, 'solved', 50)), ('b_back', pg_temp.ev(b, 'solved', 200, true)),
                        ('b_hidden', pg_temp.ev(b, 'solved', 500, false, true)), ('a_back', pg_temp.ev(a, 'solved', 200, true));
  r := pg_temp.o(public.feed_list(a, null));
  v := pg_temp.ids(r);
  perform tests.ok(v = array(select id from ev where name in ('a_own', 'b1', 'c1', 'e1') order by id desc), 'bülleten: dostlar + özü, id desc');
  perform tests.ok(not ((select id from ev where name = 'd1') = any (v)), 'bülleten: dost olmayanın hadisəsi yoxdur');
  perform tests.ok(not ((select id from ev where name = 'b_back') = any (v)) and not ((select id from ev where name = 'a_back') = any (v)),
                   'bülleten: geriyə doldurulan (backfill) görünmür, özününkü də');
  perform tests.ok(not ((select id from ev where name = 'b_hidden') = any (v)), 'bülleten: moderasiya ilə gizlədilən görünmür');
  perform tests.ok(r->'next' = 'null', 'bülleten: az hadisə → next null');
  -- Forma.
  r := (select x from jsonb_array_elements(r->'items') x where (x->>'id')::bigint = (select id from ev where name = 'e1'));
  perform tests.ok(r->>'kind' = 'solved' and (r->>'level')::int = 50 and r->'payload' = '{"total":50}' and r->>'created_at' is not null
                   and (r->>'like_count')::int = 0 and not (r->>'liked_by_me')::boolean and (r->>'comment_count')::int = 0
                   and r->'actor'->>'name' = 'Elvin Qapalı' and not (r->'actor'->>'me')::boolean, 'bülleten: forma (qapalı dostun adı tam)');
  perform tests.ok((select (x->'actor'->>'me')::boolean from jsonb_array_elements(public.feed_list(a, null)->'items') x
                    where (x->>'id')::bigint = (select id from ev where name = 'a_own')), 'bülleten: öz hadisəm me = true');
  -- show_in_feed = false: başqalarından gizlənir, özünə görünür; açılanda öz yerinə qayıdır.
  perform public.settings_privacy(b, null, false);
  perform tests.ok(not ((select id from ev where name = 'b1') = any (pg_temp.ids(public.feed_list(a, null)))), 'show_in_feed=false: dosta görünmür');
  perform tests.ok((select id from ev where name = 'b1') = any (pg_temp.ids(public.feed_list(b, null))), 'show_in_feed=false: özünə görünür');
  perform public.settings_privacy(b, null, true);
  perform tests.ok(pg_temp.ids(public.feed_list(a, null)) = v, 'show_in_feed yenidən açıq: hadisə öz yerində (id sırası) qayıdır');
  -- Razılığını geri götürən dost: hadisəsi düşür.
  update public.consents set revoked_at = now() where user_id = c and doc = 'terms';
  perform tests.ok(not ((select id from ev where name = 'c1') = any (pg_temp.ids(public.feed_list(a, null)))), 'bülleten: razılıqsız dostun hadisəsi görünmür');
  update public.consents set revoked_at = null where user_id = c and doc = 'terms';
  -- Baxanın razılığı.
  update public.consents set revoked_at = now() where user_id = a and doc = 'terms';
  perform tests.ok(public.feed_list(a, null)->>'error' = 'consent_required', 'bülleten: baxan razılıqsız → consent_required');
  update public.consents set revoked_at = null where user_id = a and doc = 'terms';
end $$;

-- ============ 3. Səhifələmə: sabitlik və has_more sızmasının olmaması ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); d uuid := pg_temp.u('a4'); r1 jsonb; r2 jsonb; i int; all_ids bigint[]; last20 bigint;
begin
  delete from public.feed_events where user_id::text like '00000000-0000-0000-0000-0000000024%';
  -- B-nin 25 görünən hadisəsi.
  for i in 1..25 loop perform pg_temp.ev(b, 'topic_done', i); end loop;
  r1 := pg_temp.o(public.feed_list(a, null));
  perform tests.ok(jsonb_array_length(r1->'items') = 20 and (r1->>'next')::bigint = (r1->'items'->19->>'id')::bigint, 'səhifə: 20 element, next = sonuncunun id-si');
  -- Səhifələr arasında yeni hadisə: ikinci səhifə dəyişmir.
  perform pg_temp.ev(b, 'topic_done', 100);
  r2 := pg_temp.o(public.feed_list(a, (r1->>'next')::bigint));
  perform tests.ok(jsonb_array_length(r2->'items') = 5 and r2->'next' = 'null', 'səhifə: ikinci səhifə 5, next null (yeni hadisə təsir etmir)');
  all_ids := pg_temp.ids(r1) || pg_temp.ids(r2);
  perform tests.ok(cardinality(all_ids) = 25 and (select count(distinct x) from unnest(all_ids) x) = 25
                   and all_ids = (select array_agg(x order by x desc) from unnest(all_ids) x), 'səhifə: təkrar və buraxılma yoxdur, ciddi azalan');
  -- Dəqiq 20 görünən + daha köhnə gizli hadisələr: next null olmalıdır (gizli hadisə has_more-u açmır).
  delete from public.feed_events where user_id::text like '00000000-0000-0000-0000-0000000024%';
  perform pg_temp.ev(d, 'topic_done', 1);                 -- dost deyil
  perform pg_temp.ev(b, 'topic_done', 2, true);           -- backfill
  perform pg_temp.ev(b, 'topic_done', 3, false, true);    -- moderasiya
  for i in 4..23 loop perform pg_temp.ev(b, 'topic_done', i); end loop;
  r1 := public.feed_list(a, null);
  perform tests.ok(jsonb_array_length(r1->'items') = 20 and r1->'next' = 'null', 'sızma: 20 görünən + köhnə gizlilər → next null');
  last20 := (r1->'items'->19->>'id')::bigint;
  perform tests.ok(jsonb_array_length(public.feed_list(a, last20)->'items') = 0, 'sızma: gizli hadisələrin id-si ilə kursor boş səhifə verir');
  perform tests.ok(jsonb_array_length(public.feed_list(a, 9223372036854775807)->'items') = 20, 'kursor: böyük before işləyir');
  -- show_in_feed=false istifadəçinin 21-ci hadisəsi: başqa dostun 20 hadisəsindən sonra next açılmır.
  perform public.settings_privacy(d, null, false);
  insert into public.friendships (user_a, user_b, requested_by, state, responded_at) values (least(a, d), greatest(a, d), a, 'accepted', now());
  perform tests.ok(public.feed_list(a, null)->'next' = 'null', 'sızma: show_in_feed=false dostun köhnə hadisəsi next açmır');
  delete from public.friendships where user_a = least(a, d) and user_b = greatest(a, d);
  perform public.settings_privacy(d, null, true);
end $$;

-- ============ 4. Like: idempotent, həqiqi say, IDOR ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); c uuid := pg_temp.u('a3'); d uuid := pg_temp.u('a4'); f uuid := pg_temp.u('a6');
        eb bigint; ed bigint; eh bigint; ebf bigint; ea bigint; r jsonb; i int;
begin
  perform pg_temp.rl();
  delete from public.feed_events where user_id::text like '00000000-0000-0000-0000-0000000024%';
  eb := pg_temp.ev(b, 'solved', 50); ed := pg_temp.ev(d, 'solved', 50); eh := pg_temp.ev(b, 'solved', 200, false, true);
  ebf := pg_temp.ev(b, 'solved', 500, true); ea := pg_temp.ev(a, 'solved', 50);
  -- C həm də B-nin dostudur (bölmə 4–7).
  insert into public.friendships (user_a, user_b, requested_by, state, responded_at) values (least(b, c), greatest(b, c), b, 'accepted', now());
  r := pg_temp.o(public.feed_like(a, eb, true));
  perform tests.ok(r = jsonb_build_object('event', eb, 'liked', true, 'like_count', 1), 'like: {event, liked, like_count}');
  perform tests.ok(public.feed_like(a, eb, true) = jsonb_build_object('event', eb, 'liked', true, 'like_count', 1), 'like: təkrar (idempotent) say 1');
  perform tests.ok(public.feed_like(c, eb, true)->>'like_count' = '2', 'like: ikinci dostun like-ı → 2 (həqiqi say)');
  perform tests.ok(public.feed_like(a, eb, false) = jsonb_build_object('event', eb, 'liked', false, 'like_count', 1), 'like: geri götürmə → 1');
  perform tests.ok(public.feed_like(a, eb, false)->>'like_count' = '1', 'like: təkrar geri götürmə idempotent');
  perform tests.ok((select (x->>'liked_by_me')::boolean from jsonb_array_elements(public.feed_list(c, null)->'items') x where (x->>'id')::bigint = eb)
                   and (select (x->>'like_count')::int from jsonb_array_elements(public.feed_list(c, null)->'items') x where (x->>'id')::bigint = eb) = 1,
                   'like: bülletendə liked_by_me və like_count');
  perform tests.ok(pg_temp.cnt(eb) = '1/0|1/0', 'like: sayğac = sətir sayı');
  perform tests.ok(public.feed_like(a, ea, true)->>'error' = 'self_target', 'like: öz hadisəsinə → self_target');
  -- Görünməyən hadisə (IDOR): dost olmayan, moderasiya, backfill, təxmin edilmiş id, show_in_feed=false → eyni not_found.
  perform tests.ok(public.feed_like(a, ed, true)->>'error' = 'not_found', 'IDOR like: dost olmayanın hadisəsi → not_found');
  perform tests.ok(public.feed_like(a, eh, true)->>'error' = 'not_found', 'IDOR like: gizlədilmiş hadisə → not_found');
  perform tests.ok(public.feed_like(a, ebf, true)->>'error' = 'not_found', 'IDOR like: backfill hadisə → not_found');
  perform tests.ok(public.feed_like(a, 987654321, true)->>'error' = 'not_found', 'IDOR like: təxmin edilmiş id → not_found');
  perform public.settings_privacy(b, null, false);
  perform tests.ok(public.feed_like(c, eb, true)->>'error' = 'not_found', 'IDOR like: show_in_feed=false → not_found');
  perform public.settings_privacy(b, null, true);
  perform tests.ok(not exists (select 1 from public.feed_likes where event_id in (ed, eh, ebf, ea)), 'IDOR like: heç bir sətir yazılmayıb');
  -- Dayandırılmış: yaza bilmir.
  perform tests.ok(public.feed_like(f, eb, true)->>'error' = 'suspended', 'like: dayandırılmış → suspended');
  -- Bildiriş: birləşir; oxunandan sonra yenisi; ayar söndürülübsə yoxdur.
  perform tests.ok((select count(*) from public.notifications where user_id = b and kind = 'like' and event_id = eb and read_at is null) = 1
                   and (select count from public.notifications where user_id = b and kind = 'like' and event_id = eb and read_at is null) = 2,
                   'bildiriş: like-lar bir oxunmamış sətirdə birləşir (count 2: A və C; idempotent təkrar sayılmır)');
  perform public.notifications_read(b, null);
  perform public.feed_like(a, eb, true);
  perform tests.ok((select count(*) from public.notifications where user_id = b and kind = 'like' and event_id = eb) = 2, 'bildiriş: oxunandan sonra yeni sətir');
  perform public.settings_notify(b, '{"likes": false}');
  perform public.feed_like(a, eb, false);
  perform public.notifications_read(b, null);
  perform public.feed_like(a, eb, true);
  perform tests.ok(not exists (select 1 from public.notifications where user_id = b and kind = 'like' and read_at is null), 'bildiriş: notify.likes=false → yazılmır');
  perform public.settings_notify(b, '{"likes": true}');
  -- Limit: dəqiqədə 60.
  perform pg_temp.rl();
  for i in 1..60 loop perform public.feed_like(c, eb, i % 2 = 0); end loop;
  perform tests.ok(public.feed_like(c, eb, true)->>'error' = 'rate_limited', 'like: dəqiqədə 61-ci → rate_limited');
  perform tests.ok(pg_temp.cnt(eb) = (select count(*) from public.feed_likes where event_id = eb) || '/0|' || (select count(*) from public.feed_likes where event_id = eb) || '/0',
                   'like: limitdən sonra da sayğac düzdür');
end $$;

-- ============ 5. Şərhlər ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); c uuid := pg_temp.u('a3'); d uuid := pg_temp.u('a4');
        eb bigint; ed bigint; eh bigint; ea bigint; r jsonb; r2 jsonb; k1 uuid := gen_random_uuid(); cid bigint; i int; nb bigint;
begin
  perform pg_temp.rl();
  delete from public.feed_events where user_id::text like '00000000-0000-0000-0000-0000000024%';
  delete from public.notifications where user_id::text like '00000000-0000-0000-0000-0000000024%';
  eb := pg_temp.ev(b, 'solved', 50); ed := pg_temp.ev(d, 'solved', 50); eh := pg_temp.ev(b, 'solved', 200, false, true); ea := pg_temp.ev(a, 'solved', 50);
  r := pg_temp.o(public.feed_comment_add(a, eb, '  Təbriklər!  ', k1));
  cid := (r->>'id')::bigint;
  perform tests.ok(r->>'body' = 'Təbriklər!' and (r->>'mine')::boolean and (r->'author'->>'no')::bigint = (select student_no from public.profiles where id = a)
                   and r->>'created_at' is not null, 'şərh: forma {id, author, body (trim), created_at, mine}');
  r2 := pg_temp.o(public.feed_comment_add(a, eb, 'başqa mətn', k1));
  perform tests.ok(r2 = r and (select count(*) from public.feed_comments where user_id = a and client_id = k1) = 1, 'şərh: eyni clientId → eyni şərh, bir sətir');
  perform tests.ok(pg_temp.cnt(eb) = '0/1|0/1', 'şərh: comment_count 1');
  perform tests.ok(exists (select 1 from public.notifications where user_id = b and kind = 'comment' and comment_id = cid and actor_id = a), 'şərh: sahibinə bildiriş');
  perform tests.ok((select x->>'preview' from jsonb_array_elements(public.notifications_list(b, null)->'items') x where x->>'kind' = 'comment') = 'Təbriklər!',
                   'bildiriş: preview = şərh mətni');
  -- Validasiya və süzgəc.
  perform tests.ok(public.feed_comment_add(a, eb, '   ', gen_random_uuid())->>'error' = 'bad_body', 'şərh: boş → bad_body');
  perform tests.ok(public.feed_comment_add(a, eb, repeat('ə', 301), gen_random_uuid())->>'error' = 'bad_body', 'şərh: 301 simvol → bad_body');
  perform tests.ok(public.feed_comment_add(a, eb, repeat('ə', 300), gen_random_uuid())->>'error' is null, 'şərh: 300 simvol keçir');
  perform tests.ok(public.feed_comment_add(a, eb, 'bax https://x.io', gen_random_uuid())->>'error' = 'link_not_allowed', 'şərh: keçid → link_not_allowed');
  perform tests.ok(public.feed_comment_add(a, eb, 'saytım example.az', gen_random_uuid())->>'error' = 'link_not_allowed', 'şərh: domen → link_not_allowed');
  insert into public.moderation_terms (term) values ('[demo]pis');
  perform tests.ok(public.feed_comment_add(a, eb, 'Bu [DEMO]PİS sözdür', gen_random_uuid())->>'error' = 'content_blocked', 'şərh: termin → content_blocked');
  -- IDOR: görünməyən hadisəyə şərh.
  perform tests.ok(public.feed_comment_add(a, ed, 'salam', gen_random_uuid())->>'error' = 'not_found', 'IDOR şərh: dost olmayanın hadisəsi → not_found');
  perform tests.ok(public.feed_comment_add(a, eh, 'salam', gen_random_uuid())->>'error' = 'not_found', 'IDOR şərh: gizlədilmiş hadisə → not_found');
  perform tests.ok(public.feed_comment_add(a, 987654321, 'salam', gen_random_uuid())->>'error' = 'not_found', 'IDOR şərh: təxmin edilmiş id → not_found');
  perform tests.ok(public.feed_comments(a, ed, null)->>'error' = 'not_found', 'IDOR oxu: dost olmayanın şərhləri → not_found');
  perform tests.ok(public.feed_comments(a, 987654321, null)->>'error' = 'not_found', 'IDOR oxu: təxmin edilmiş id → not_found');
  perform pg_temp.rl();  -- görünməyən hadisəyə cəhdlər də limitə sayılır (yoxlama oracle-ı)
  perform tests.ok(public.feed_comment_add(a, ea, 'öz hadisəmə', gen_random_uuid())->>'error' is null
                   and not exists (select 1 from public.notifications where user_id = a and kind = 'comment'), 'şərh: öz hadisəsinə yazmaq olar, özünə bildiriş yox');
  -- Limit: dəqiqədə 5.
  perform pg_temp.rl();
  for i in 1..5 loop perform public.feed_comment_add(c, eb, 'şərh ' || i, gen_random_uuid()); end loop;
  perform tests.ok(public.feed_comment_add(c, eb, 'altıncı', gen_random_uuid())->>'error' = 'rate_limited', 'şərh: dəqiqədə 6-cı → rate_limited');
  perform tests.ok(public.feed_comment_add(a, eb, 'yenə', k1) = r, 'şərh: eyni clientId-nin təkrarı limitdən asılı deyil');
  -- Silmə: yalnız müəllif.
  perform tests.ok(public.feed_comment_delete(b, cid)->>'error' = 'forbidden', 'IDOR silmə: hadisə sahibi başqasının şərhini silə bilmir → forbidden');
  perform tests.ok(public.feed_comment_delete(c, cid)->>'error' = 'forbidden', 'IDOR silmə: başqa istifadəçi → forbidden');
  perform tests.ok(exists (select 1 from public.feed_comments where id = cid), 'IDOR silmə: şərh yerindədir');
  nb := (select comment_count from public.feed_events where id = eb);
  perform tests.ok(pg_temp.o(public.feed_comment_delete(a, cid)) = '{"deleted":true}', 'silmə: müəllif silir');
  perform tests.ok(not exists (select 1 from public.feed_comments where id = cid), 'silmə: sərt silmə (sətir yoxdur)');
  perform tests.ok((select comment_count from public.feed_events where id = eb) = nb - 1, 'silmə: comment_count azalır');
  perform tests.ok(not exists (select 1 from public.notifications where comment_id = cid), 'silmə: şərhin bildirişi də silinir');
  perform tests.ok(public.feed_comment_delete(a, cid) = '{"deleted":true}' and public.feed_comment_delete(a, 987654321) = '{"deleted":true}', 'silmə: olmayan şərh → deleted true (idempotent)');
  -- notify.comments = false.
  perform public.settings_notify(b, '{"comments": false}');
  perform pg_temp.rl();
  perform public.feed_comment_add(a, eb, 'səssiz', gen_random_uuid());
  perform tests.ok(not exists (select 1 from public.notifications where user_id = b and kind = 'comment' and read_at is null and actor_id = a
                                 and comment_id = (select max(id) from public.feed_comments where user_id = a)), 'bildiriş: notify.comments=false → yazılmır');
  perform public.settings_notify(b, '{"comments": true}');
end $$;

-- ============ 6. Şərh siyahısı: səhifələmə, blok və moderasiya süzgəci, qapalı müəllif ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); c uuid := pg_temp.u('a3'); e uuid := pg_temp.u('a5'); eb bigint; r1 jsonb; r2 jsonb; hid bigint;
begin
  delete from public.feed_events where user_id::text like '00000000-0000-0000-0000-0000000024%';
  eb := pg_temp.ev(b, 'solved', 50);
  insert into public.feed_comments (event_id, user_id, body, client_id) select eb, c, '[DEMO] ' || i, gen_random_uuid() from generate_series(1, 33) i;
  insert into public.feed_comments (event_id, user_id, body, client_id) values (eb, e, '[DEMO] qapalı yazır', gen_random_uuid());
  insert into public.feed_comments (event_id, user_id, body, client_id, hidden_at) values (eb, c, '[DEMO] gizli', gen_random_uuid(), now()) returning id into hid;
  perform tests.ok(pg_temp.cnt(eb) = '0/34|0/34', 'sayğac: gizlədilmiş şərh comment_count-a düşmür');
  r1 := pg_temp.o(public.feed_comments(a, eb, null));
  perform tests.ok(jsonb_array_length(r1->'items') = 30 and (r1->>'next')::bigint = (r1->'items'->29->>'id')::bigint, 'şərhlər: 30-luq səhifə, ən yenidən');
  perform tests.ok(r1->'items'->0->'author'->>'name' = 'Elvin Qapalı', 'şərhlər: dostun qapalı profilli müəllif adı A üçün tam (dost)');
  perform tests.ok((select r->'items'->0->'author'->>'name' from (select public.feed_comments(b, eb, null) r) x) = 'Elvin Q.', 'şərhlər: dost olmayana qapalı müəllif qısa adla');
  r2 := public.feed_comments(a, eb, (r1->>'next')::bigint);
  perform tests.ok(jsonb_array_length(r2->'items') = 4 and r2->'next' = 'null', 'şərhlər: ikinci səhifə 4, next null');
  perform tests.ok(not (hid = any (pg_temp.ids(r1) || pg_temp.ids(r2))), 'şərhlər: gizlədilmiş şərh göstərilmir');
  -- A C-ni bloklayır: C-nin şərhləri A üçün süzülür (hadisə B-nindir, C ilə A arasında blok).
  perform pg_temp.rl();
  perform public.block_set(a, (select student_no from public.profiles where id = c), true);
  r1 := public.feed_comments(a, eb, null);
  perform tests.ok(jsonb_array_length(r1->'items') = 1 and r1->'next' = 'null', 'şərhlər: bloklanan müəllifin şərhləri görünmür');
  perform public.block_set(a, (select student_no from public.profiles where id = c), false);
end $$;

-- ============ 7. Blok: qarşılıqlı like və şərhlər silinir, sayğaclar düzdür ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); c uuid := pg_temp.u('a3'); ea bigint; eb bigint; r jsonb;
begin
  perform pg_temp.rl();
  delete from public.feed_events where user_id::text like '00000000-0000-0000-0000-0000000024%';
  delete from public.notifications where user_id::text like '00000000-0000-0000-0000-0000000024%';
  ea := pg_temp.ev(a, 'solved', 50); eb := pg_temp.ev(b, 'solved', 50);
  insert into public.friendships (user_a, user_b, requested_by, state, responded_at) values (least(b, c), greatest(b, c), b, 'accepted', now())
  on conflict do nothing;
  perform public.feed_like(a, eb, true); perform public.feed_comment_add(a, eb, 'A-dan', gen_random_uuid());
  perform public.feed_like(b, ea, true); perform public.feed_comment_add(b, ea, 'B-dən', gen_random_uuid());
  perform public.feed_like(c, eb, true); perform public.feed_comment_add(c, eb, 'C-dən', gen_random_uuid());
  perform tests.ok(pg_temp.cnt(eb) = '2/2|2/2' and pg_temp.cnt(ea) = '1/1|1/1', 'blok: hazırlıq sayğacları');
  r := public.block_set(b, (select student_no from public.profiles where id = a), true);
  perform tests.ok(r = '{"blocked":true}', 'blok: B A-nı bloklayır');
  perform tests.ok(pg_temp.cnt(eb) = '1/1|1/1' and pg_temp.cnt(ea) = '0/0|0/0', 'blok: qarşılıqlı like/şərh silinir, sayğaclar düzdür, C-ninki qalır');
  perform tests.ok(not exists (select 1 from public.notifications where (user_id = a and actor_id = b) or (user_id = b and actor_id = a)), 'blok: like/şərh bildirişləri də silinir');
  perform tests.ok(public.feed_like(a, eb, true)->>'error' = 'not_found' and public.feed_comment_add(a, eb, 'x', gen_random_uuid())->>'error' = 'not_found'
                   and public.feed_comments(a, eb, null)->>'error' = 'not_found', 'blok: bloklananın hadisəsinə like/şərh/oxu → not_found');
  perform tests.ok(not (eb = any (pg_temp.ids(public.feed_list(a, null)))) and not (ea = any (pg_temp.ids(public.feed_list(b, null)))), 'blok: bülletendə qarşılıqlı yoxdur');
end $$;

-- ============ 8. UUID sızması yoxdur ============
do $$
begin
  perform tests.ok((select count(*) from outs) >= 8, 'uuid: cavablar toplanıb');
  perform tests.ok(not exists (select 1 from outs o join public.profiles p on position(p.id::text in o.r::text) > 0), 'uuid: cavablarda istifadəçi ID-si yoxdur');
  perform tests.ok(not exists (select 1 from outs o where o.r::text like '%client_id%'), 'uuid: clientId cavabda geri qaytarılmır');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
