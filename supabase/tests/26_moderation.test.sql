-- Dalğa 3, S5 "Moderasiya" (CONTRACTS-WAVE-3 1.2 content_reports, 5.3 report və admin/moderation/*, 9.1 D · təcavüz):
-- şikayət (validasiya, görünmə, özünə, təkrar, limit), şikayətçinin öz görünüşü, 3 şikayətlə avtomatik gizlətmə və
-- sui-istifadə qoruması (yeni hesablar, rədd tarixçəsi, admin qərarı, istifadəçi başına 24 saat həddi, profil heç vaxt),
-- admin siyahısı və əməlləri, audit, şərhin silinməsində dedup açarı. Paralel hallar: 28_moderation_race.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000026' || c)::uuid, 'u26' || c || '@test.az', jsonb_build_object('display_name', n)
from (values ('a1', 'Aysel Məmmədova'), ('a2', 'Bəxtiyar Əliyev'),
             ('b1', 'Cavid Həsənov'), ('b2', 'Dilarə Quliyeva'), ('b3', 'Elvin Rzayev'), ('b4', 'Fidan Kərimova'),
             ('b5', 'Gülnar Səfərova'), ('b6', 'Həsən Babayev'),
             ('c1', 'Yeni Bir'), ('c2', 'Yeni İki'), ('c3', 'Yeni Üç'),
             ('d1', 'Kənar Adam'), ('e1', 'Baş Admin'), ('e2', 'İkinci Admin'), ('e3', 'Müəllim Nərmin'), ('e4', 'Limit Yoxlayan')) v (c, n);
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000026%';
-- Köhnə hesablar (≥ 72 saat); c1..c3 yenidir.
update public.profiles set created_at = now() - interval '10 days'
 where id::text like '00000000-0000-0000-0000-0000000026%' and id::text not like '%0026c_';
update public.profiles set role = 'admin' where id in ('00000000-0000-0000-0000-0000000026e1', '00000000-0000-0000-0000-0000000026e2');
update public.profiles set role = 'teacher' where id = '00000000-0000-0000-0000-0000000026e3';
update public.profiles set username = 'aysel26', avatar_path = 'a/0e8f2a7c-1b2d-4c3e-8f9a-0b1c2d3e4f50.jpg' where id = '00000000-0000-0000-0000-0000000026a1';
-- A və B-nin dostları: b1..b6, c1..c3, e4. d1 dost deyil.
insert into public.friendships (user_a, user_b, requested_by, state, responded_at)
select least(t, x), greatest(t, x), x, 'accepted', now()
from unnest(array['00000000-0000-0000-0000-0000000026a1', '00000000-0000-0000-0000-0000000026a2']::uuid[]) t
cross join (select ('00000000-0000-0000-0000-0000000026' || c)::uuid x
            from unnest(array['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'c1', 'c2', 'c3', 'e4']) c) s;

create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000026' || c)::uuid $$;
create function pg_temp.no(c text) returns bigint language sql stable as $$ select student_no from public.profiles where id = pg_temp.u(c) $$;
create function pg_temp.rl() returns void language sql as $$ delete from public.public_rate_hits; delete from public.public_rate_days; $$;
create function pg_temp.ev(p_user uuid, p_level int) returns bigint language sql as $$
  insert into public.feed_events (user_id, kind, scope, level, payload) values (p_user, 'solved', '', p_level, jsonb_build_object('total', p_level)) returning id
$$;
create function pg_temp.cm(p_event bigint, p_user uuid, p_body text) returns bigint language sql as $$
  insert into public.feed_comments (event_id, user_id, body, client_id) values (p_event, p_user, p_body, gen_random_uuid()) returning id
$$;
create function pg_temp.rep(r text, k text, t bigint, reason text default 'harassment') returns jsonb language sql as $$
  select public.content_report(pg_temp.u(r), k, t, reason, null)
$$;
create function pg_temp.hidden(p bigint) returns boolean language sql stable as $$ select hidden_at is not null from public.feed_comments where id = p $$;
create function pg_temp.cids(r jsonb) returns bigint[] language sql as $$ select coalesce(array_agg((x->>'id')::bigint), '{}') from jsonb_array_elements(r->'items') x $$;
create temp table t (name text primary key, id bigint) on commit drop;
create function pg_temp.id(n text) returns bigint language sql stable as $$ select id from t where name = n $$;
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); ea bigint; eb bigint; i int;
begin
  ea := pg_temp.ev(a, 50); eb := pg_temp.ev(b, 50);
  insert into t values ('ea', ea), ('eb', eb), ('ea2', pg_temp.ev(a, 200)), ('ea3', pg_temp.ev(a, 500));
  for i in 1..8 loop insert into t values ('c' || i, pg_temp.cm(ea, a, '[DEMO] A şərhi ' || i)); end loop;
  for i in 1..3 loop insert into t values ('bc' || i, pg_temp.cm(eb, b, '[DEMO] B şərhi ' || i)); end loop;
  insert into t values ('xb1', pg_temp.cm(ea, pg_temp.u('b1'), '[DEMO] b1-in A hadisəsinə şərhi'));
end $$;

-- ============ 1. Sxem və bağlılıq ============
do $$
declare f text; i text;
begin
  perform tests.ok((select relrowsecurity from pg_class where oid = 'public.content_reports'::regclass)
                   and (select relrowsecurity from pg_class where oid = 'public.username_released'::regclass), 'RLS açıqdır');
  perform tests.ok(not exists (select 1 from pg_policies where tablename in ('content_reports', 'username_released')), 'klient siyasəti yoxdur');
  perform tests.ok(not has_table_privilege('authenticated', 'public.content_reports', 'select') and not has_table_privilege('anon', 'public.content_reports', 'select')
                   and not has_table_privilege('authenticated', 'public.content_reports', 'insert')
                   and not has_table_privilege('authenticated', 'public.username_released', 'select'), 'klient oxuya və yaza bilmir');
  foreach f in array array['public.content_report(uuid,text,bigint,text,text)', 'public.admin_moderation_list(uuid,text,bigint)',
                           'public.admin_moderation_act(uuid,bigint,text)', 'public._auto_hide(text,uuid,bigint)', 'public._report_counts(uuid)',
                           'public.prepare_account_deletion(uuid)', 'public.export_my_data(uuid)', 'public.avatar_orphans(int)',
                           'public.maintenance_cleanup(int)', 'public._delete_social(uuid)', 'public._username_release(uuid)'] loop
    perform tests.ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
                     and has_function_privilege('service_role', f, 'execute'), f || ': yalnız service_role');
  end loop;
  foreach i in array array['content_reports_reporter', 'content_reports_target', 'content_reports_comment', 'content_reports_event',
                           'content_reports_resolved_by', 'content_reports_open', 'content_reports_once', 'username_released_until'] loop
    perform tests.ok(exists (select 1 from pg_indexes where schemaname = 'public' and indexname = i), 'indeks: ' || i);
  end loop;
  perform tests.ok((select indexdef from pg_indexes where indexname = 'content_reports_once') like '%UNIQUE%(reporter_id, target_kind, target_user, target_id) WHERE (status = ''open''::text)',
                   'dedup açarı sabit target_id üzərindədir (set null sütunları üzərində deyil)');
end $$;

-- ============ 2. Validasiya, aktor, limit ============
do $$
declare r jsonb;
begin
  perform pg_temp.rl();
  perform tests.ok(pg_temp.rep('b1', 'user', pg_temp.id('c1'))->>'error' = 'bad_kind', 'bad_kind');
  perform tests.ok(pg_temp.rep('b1', 'comment', 0)->>'error' = 'bad_target' and pg_temp.rep('b1', 'comment', null)->>'error' = 'bad_target', 'bad_target');
  perform tests.ok(pg_temp.rep('b1', 'comment', pg_temp.id('c1'), 'spamm')->>'error' = 'bad_reason', 'bad_reason');
  perform tests.ok(public.content_report(pg_temp.u('b1'), 'comment', pg_temp.id('c1'), 'other', repeat('x', 301))->>'error' = 'bad_note', 'bad_note: 301 simvol');
  update public.profiles set suspended_until = now() + interval '1 hour' where id = pg_temp.u('b6');
  perform tests.ok(pg_temp.rep('b6', 'comment', pg_temp.id('c1'))->>'error' = 'suspended', 'dayandırılmış hesab şikayət edə bilmir');
  update public.profiles set suspended_until = null where id = pg_temp.u('b6');
  update public.consents set revoked_at = now() where user_id = pg_temp.u('b6');
  perform tests.ok(pg_temp.rep('b6', 'comment', pg_temp.id('c1'))->>'error' = 'consent_required', 'razılıqsız şikayət edə bilmir');
  update public.consents set revoked_at = null where user_id = pg_temp.u('b6');
  perform tests.ok(not exists (select 1 from public.content_reports), 'rədd olunan cəhdlər sətir yaratmır');
end $$;

-- ============ 3. Görünmə: olmayan, görünməyən, blok, özünə ============
do $$
declare a uuid := pg_temp.u('a1');
begin
  perform pg_temp.rl();
  perform tests.ok(pg_temp.rep('d1', 'comment', pg_temp.id('c1'))->>'error' = 'not_found', 'dost olmayan: başqasının hadisəsindəki şərh → not_found');
  perform tests.ok(pg_temp.rep('d1', 'event', pg_temp.id('ea'))->>'error' = 'not_found', 'dost olmayan: hadisə → not_found');
  perform tests.ok(pg_temp.rep('b2', 'comment', 999999999)->>'error' = 'not_found' and pg_temp.rep('b2', 'event', 999999999)->>'error' = 'not_found'
                   and pg_temp.rep('b2', 'profile', 9999999999)->>'error' = 'not_found', 'olmayan id/nömrə → not_found');
  perform tests.ok(pg_temp.rep('a1', 'comment', pg_temp.id('c1'))->>'error' = 'self_target' and pg_temp.rep('a1', 'event', pg_temp.id('ea'))->>'error' = 'self_target'
                   and pg_temp.rep('a1', 'profile', pg_temp.no('a1'))->>'error' = 'self_target', 'özünə şikayət → self_target');
  -- A d1-i bloklayır: d1 A-nı görmür → not_found; A-nın blokladığı istifadəçinin profilinə A şikayət edə bilir (blocked_by_me).
  insert into public.user_blocks (blocker_id, blocked_id) values (a, pg_temp.u('d1'));
  perform tests.ok(pg_temp.rep('d1', 'profile', pg_temp.no('a1'))->>'error' = 'not_found', 'məni bloklayanın profili → not_found');
  perform tests.ok((public.content_report(a, 'profile', pg_temp.no('d1'), 'spam', 'qeyd')->>'ok')::boolean, 'blokladığım istifadəçiyə şikayət edə bilərəm');
  delete from public.user_blocks where blocker_id = a;
  -- Dost olmayan açıq profilə şikayət mümkündür (kart ictimaidir).
  perform tests.ok((pg_temp.rep('d1', 'profile', pg_temp.no('a1'), 'impersonation')->>'ok')::boolean, 'açıq profilə dost olmayan da şikayət edə bilər');
  perform tests.ok((select snapshot from public.content_reports where reporter_id = pg_temp.u('d1') and target_kind = 'profile') = 'Aysel Məmmədova @aysel26',
                   'profil snapshot: ad + istifadəçi adı');
end $$;

-- ============ 4. Təkrar və şikayətçinin öz görünüşü ============
do $$
declare r jsonb; ea bigint := pg_temp.id('ea');
begin
  perform pg_temp.rl();
  perform tests.ok((public.content_report(pg_temp.u('b1'), 'comment', pg_temp.id('c1'), 'harassment', '  təhqir  ')->>'ok')::boolean, 'şikayət: {ok: true}');
  perform tests.ok(pg_temp.rep('b1', 'comment', pg_temp.id('c1'), 'spam') = '{"ok": true}', 'təkrar şikayət: eyni cavab');
  perform tests.ok((select count(*) from public.content_reports where reporter_id = pg_temp.u('b1') and target_kind = 'comment') = 1, 'təkrar sətir yaratmır');
  perform tests.ok((select row(target_user, target_id, comment_id, event_id, reason, note, snapshot, status)::text from public.content_reports where reporter_id = pg_temp.u('b1'))
                   = row(pg_temp.u('a1'), pg_temp.id('c1'), pg_temp.id('c1'), null::bigint, 'harassment', 'təhqir', '[DEMO] A şərhi 1', 'open')::text,
                   'sətir: hədəf, səbəb, qeyd (trim), snapshot (şərh mətni)');
  perform tests.ok(not (pg_temp.id('c1') = any (pg_temp.cids(public.feed_comments(pg_temp.u('b1'), ea, null)))), 'şikayətçi şərhi dərhal görmür');
  perform tests.ok(pg_temp.id('c1') = any (pg_temp.cids(public.feed_comments(pg_temp.u('b2'), ea, null))), 'başqası hələ görür');
  -- (STABLE feed_list eyni ifadədəki yazını görmür: şikayət ayrıca əmrdə.)
  perform tests.ok((pg_temp.rep('b1', 'event', pg_temp.id('ea2'))->>'ok')::boolean, 'hadisəyə şikayət: {ok}');
  perform tests.ok(not (pg_temp.id('ea2') = any (pg_temp.cids(public.feed_list(pg_temp.u('b1'), null))))
                   and pg_temp.id('ea2') = any (pg_temp.cids(public.feed_list(pg_temp.u('b2'), null))), 'şikayət etdiyim hadisə mənim bülletenimdə yoxdur, başqasında var');
  perform tests.ok((select snapshot from public.content_reports where reporter_id = pg_temp.u('b1') and target_kind = 'event') like 'solved 200 %', 'hadisə snapshot');
  -- Bildiriş önizləməsi: b1-in A hadisəsinə şərhi A-ya bildiriş; A şikayət edəndə önizləmə null.
  perform public._notify(pg_temp.u('a1'), 'comment', pg_temp.u('b1'), ea, pg_temp.id('xb1'));
  perform tests.ok((select n->>'preview' from jsonb_array_elements(public.notifications_list(pg_temp.u('a1'), null)->'items') n where n->>'kind' = 'comment') like '[DEMO] b1%',
                   'önizləmə əvvəl görünür');
  perform pg_temp.rep('a1', 'comment', pg_temp.id('xb1'), 'spam');
  perform tests.ok((select n->'preview' from jsonb_array_elements(public.notifications_list(pg_temp.u('a1'), null)->'items') n where n->>'kind' = 'comment') = 'null'::jsonb,
                   'şikayət etdiyim şərhin önizləməsi null');
end $$;

-- ============ 5. Avtomatik gizlətmə: 3 hesaba alınan şikayətçi ============
do $$
declare ea bigint := pg_temp.id('ea'); c1 bigint := pg_temp.id('c1'); cc int;
begin
  perform pg_temp.rl();
  cc := (select comment_count from public.feed_events where id = ea);
  perform pg_temp.rep('b2', 'comment', c1);
  perform tests.ok(not pg_temp.hidden(c1), '2 şikayətçi: gizlədilmir');
  perform pg_temp.rep('b3', 'comment', c1);
  perform tests.ok(pg_temp.hidden(c1) and (select hidden_by is null from public.feed_comments where id = c1), '3-cü fərqli şikayətçi: avtomatik gizlədilir (hidden_by null)');
  perform tests.ok((select comment_count from public.feed_events where id = ea) = cc - 1, 'gizlədilmiş şərh comment_count-dan düşür');
  perform tests.ok(not (c1 = any (pg_temp.cids(public.feed_comments(pg_temp.u('b5'), ea, null)))), 'gizlədilmiş şərh heç kimə görünmür');
  perform tests.ok(exists (select 1 from public.audit_events where kind = 'moderation' and student_id = pg_temp.u('a1') and detail->>'action' = 'auto_hide'
                            and (detail->>'target_id')::bigint = c1 and detail->'by' = 'null'::jsonb), 'audit: auto_hide');
  perform tests.ok(pg_temp.rep('b5', 'comment', c1)->>'error' = 'not_found', 'gizlədilmiş şərhə yeni şikayət: not_found (görünmür)');
  perform tests.ok(pg_temp.rep('b2', 'comment', c1) = '{"ok": true}', 'öz şikayətimin təkrarı gizlədildikdən sonra da {ok} (nəticə sızmır)');
  perform tests.ok((select count(*) from public.content_reports where target_kind = 'comment' and target_id = c1 and status = 'open') = 3, 'şikayətlər açıq qalır (admin növbəsi)');
end $$;

-- ============ 6. Sui-istifadə: razılaşmış hesablar istifadəçini susdura bilmir ============
do $$
declare c2 bigint := pg_temp.id('c2'); c3 bigint := pg_temp.id('c3'); c4 bigint := pg_temp.id('c4'); c5 bigint := pg_temp.id('c5');
        c6 bigint := pg_temp.id('c6'); r jsonb;
begin
  perform pg_temp.rl();
  -- (a) 3 yeni hesab (< 72 saat): gizlətmir, şikayətlər növbədədir.
  perform pg_temp.rep('c1', 'comment', c2); perform pg_temp.rep('c2', 'comment', c2); perform pg_temp.rep('c3', 'comment', c2);
  perform tests.ok(not pg_temp.hidden(c2) and (select count(*) from public.content_reports where target_kind = 'comment' and target_id = c2 and status = 'open') = 3,
                   'yeni hesablar: 3 şikayət gizlətmir, növbədədir');
  -- (b) 2 köhnə + 1 yeni: gizlətmir; 3-cü köhnə gələndə gizlədir.
  perform pg_temp.rep('b1', 'comment', c3); perform pg_temp.rep('b2', 'comment', c3); perform pg_temp.rep('c1', 'comment', c3);
  perform tests.ok(not pg_temp.hidden(c3), '2 köhnə + 1 yeni: gizlətmir');
  perform pg_temp.rep('b3', 'comment', c3);
  perform tests.ok(pg_temp.hidden(c3), '3 köhnə: gizlədir');
  -- (c) İstifadəçi başına 24 saatda ən çox 3 avtomatik gizlətmə: c1, c3, c4 gizli; c5, c6 açıq qalır.
  perform pg_temp.rl();
  perform pg_temp.rep('b1', 'comment', c4); perform pg_temp.rep('b2', 'comment', c4); perform pg_temp.rep('b3', 'comment', c4);
  perform tests.ok(pg_temp.hidden(c4), '3-cü avtomatik gizlətmə');
  perform pg_temp.rep('b1', 'comment', c5); perform pg_temp.rep('b2', 'comment', c5);
  perform pg_temp.rl();
  perform pg_temp.rep('b3', 'comment', c5);
  perform pg_temp.rep('b1', 'comment', c6); perform pg_temp.rep('b2', 'comment', c6); perform pg_temp.rep('b3', 'comment', c6);
  perform tests.ok(not pg_temp.hidden(c5) and not pg_temp.hidden(c6), '24 saat həddi: 4-cü və 5-ci şərh avtomatik gizlədilmir');
  perform tests.ok((select count(*) from public.audit_events where kind = 'moderation' and student_id = pg_temp.u('a1') and detail->>'action' = 'auto_hide') = 3,
                   'auto_hide auditi düz 3');
  -- (d) Profil şikayəti heç nəyi gizlətmir, hesabı dayandırmır: A yenə yazır.
  perform pg_temp.rl();
  perform pg_temp.rep('b4', 'profile', pg_temp.no('a1')); perform pg_temp.rep('b5', 'profile', pg_temp.no('a1')); perform pg_temp.rep('b6', 'profile', pg_temp.no('a1'));
  perform tests.ok((select suspended_until is null from public.profiles where id = pg_temp.u('a1'))
                   and public.profile_view(pg_temp.u('b4'), pg_temp.no('a1'))->>'relation' = 'friend', 'profil şikayəti: hesab dayandırılmır, profil görünür');
  r := public.feed_comment_add(pg_temp.u('a1'), pg_temp.id('ea'), '[DEMO] hələ yaza bilirəm', gen_random_uuid());
  perform tests.ok(r ? 'id' and not (r ? 'error'), 'hədəf istifadəçi yazmağa davam edir (susdurulmayıb)');
  -- (e) Rədd tarixçəsi: son 90 gündə 3 rədd edilmiş şikayəti olan hesab sayılmır.
  insert into public.content_reports (reporter_id, target_kind, target_user, target_id, reason, status, action, resolved_at)
  select pg_temp.u('b4'), 'profile', pg_temp.u('e4'), 0, 'spam', 'dismissed', 'dismiss', now() - (g || ' days')::interval
  from generate_series(1, 3) g;
  perform tests.ok(not public._report_counts(pg_temp.u('b4')) and public._report_counts(pg_temp.u('b5')) and not public._report_counts(pg_temp.u('c1')),
                   '_report_counts: rədd tarixçəsi və yeni hesab sayılmır');
  perform pg_temp.rep('b4', 'comment', pg_temp.id('bc1')); perform pg_temp.rep('b5', 'comment', pg_temp.id('bc1')); perform pg_temp.rep('b6', 'comment', pg_temp.id('bc1'));
  perform tests.ok(not pg_temp.hidden(pg_temp.id('bc1')), 'rədd tarixçəsi olan şikayətçi ilə 3 şikayət gizlətmir');
  -- (f) Limit: dəqiqədə 5 şikayət.
  perform pg_temp.rl();
  perform pg_temp.rep('e4', 'comment', pg_temp.id('bc1')); perform pg_temp.rep('e4', 'comment', pg_temp.id('bc2')); perform pg_temp.rep('e4', 'comment', pg_temp.id('bc3'));
  perform pg_temp.rep('e4', 'event', pg_temp.id('eb')); perform pg_temp.rep('e4', 'profile', pg_temp.no('a2'));
  perform tests.ok(pg_temp.rep('e4', 'event', pg_temp.id('ea3'))->>'error' = 'rate_limited', 'limit: 6-cı şikayət dəqiqədə → rate_limited');
end $$;

-- ============ 7. Admin: siyahı ============
do $$
declare r jsonb; rx jsonb; adm uuid := pg_temp.u('e1');
begin
  perform tests.ok(public.admin_moderation_list(pg_temp.u('e3'), 'open', null)->>'error' = 'forbidden'
                   and public.admin_moderation_list(pg_temp.u('b1'), 'open', null)->>'error' = 'forbidden', 'müəllim və tələbə: forbidden');
  perform tests.ok(public.admin_moderation_list(adm, 'all', null)->>'error' = 'bad_status', 'bad_status');
  r := public.admin_moderation_list(adm, null, null);
  perform tests.ok(jsonb_array_length(r->'reports') between 1 and 50, 'açıq şikayətlər siyahısı');
  perform tests.ok((select bool_and(x->>'status' = 'open') from jsonb_array_elements(r->'reports') x), 'defolt: yalnız open');
  select y into rx from jsonb_array_elements(r->'reports') y where (y->>'comment_id')::bigint = pg_temp.id('c1') and (y->>'reporter_no')::bigint = pg_temp.no('b1');
  perform tests.ok(rx->>'kind' = 'comment' and rx->>'reason' = 'harassment' and rx->>'note' = 'təhqir' and rx->>'snapshot' = '[DEMO] A şərhi 1'
                   and (rx->'target'->>'no')::bigint = pg_temp.no('a1') and rx->'target'->>'name' = 'Aysel Məmmədova'
                   and rx->'target'->>'username' = 'aysel26' and rx->'target'->>'user_id' = pg_temp.u('a1')::text
                   and rx->'target' ? 'avatar_path' and (rx->>'open_count')::int = 3 and (rx->>'hidden')::boolean, 'sahələr: hədəf kartı, şikayətçi nömrəsi, açıq say, gizli');
  perform tests.ok((select array_agg((z.v->>'id')::bigint order by z.o) from jsonb_array_elements(r->'reports') with ordinality z (v, o))
                   = array(select (y->>'id')::bigint from jsonb_array_elements(r->'reports') y order by (y->>'id')::bigint desc), 'sıra: id desc');
  perform tests.ok(not exists (select 1 from jsonb_array_elements(public.admin_moderation_list(adm, 'open', (rx->>'id')::bigint)->'reports') y
                               where (y->>'id')::bigint >= (rx->>'id')::bigint), 'before kursoru');
end $$;

-- ============ 8. Admin: əməllər, audit ============
do $$
declare adm uuid := pg_temp.u('e1'); r jsonb; rid bigint; c1 bigint := pg_temp.id('c1'); c5 bigint := pg_temp.id('c5'); c2 bigint := pg_temp.id('c2');
        ea bigint := pg_temp.id('ea'); cc int;
begin
  select id into rid from public.content_reports where target_kind = 'comment' and target_id = c5 and status = 'open' limit 1;
  perform tests.ok(public.admin_moderation_act(pg_temp.u('e3'), rid, 'hide')->>'error' = 'forbidden', 'müəllim act: forbidden');
  perform tests.ok(public.admin_moderation_act(adm, rid, 'ban')->>'error' = 'bad_action', 'naməlum əməl: bad_action');
  perform tests.ok(public.admin_moderation_act(adm, 999999999, 'hide')->>'error' = 'not_found', 'olmayan şikayət: not_found');
  -- hide: admin gizlədir, eyni hədəfin bütün açıq şikayətləri bağlanır.
  cc := (select comment_count from public.feed_events where id = ea);
  r := public.admin_moderation_act(adm, rid, 'hide');
  perform tests.ok((r->>'resolved')::int = 3 and pg_temp.hidden(c5) and (select hidden_by from public.feed_comments where id = c5) = adm
                   and (select comment_count from public.feed_events where id = ea) = cc - 1, 'hide: 3 şikayət bağlandı, hidden_by = admin, sayğac − 1');
  perform tests.ok(not exists (select 1 from public.content_reports where target_kind = 'comment' and target_id = c5 and status = 'open')
                   and (select bool_and(status = 'actioned' and action = 'hide' and resolved_by = adm and resolved_at is not null) from public.content_reports where target_kind = 'comment' and target_id = c5),
                   'şikayətlər actioned/hide/resolved_by');
  perform tests.ok(exists (select 1 from public.audit_events where kind = 'moderation' and student_id = pg_temp.u('a1') and detail->>'action' = 'hide'
                            and detail->>'by' = adm::text and (detail->>'report')::bigint = rid and (detail->>'resolved')::int = 3), 'audit: moderation hide, detail.by');
  -- dismiss: avtomatik gizlədilmiş c1 bərpa olunur; admin gizlətdiyi c5-ə toxunmur.
  select id into rid from public.content_reports where target_kind = 'comment' and target_id = c1 and status = 'open' limit 1;
  r := public.admin_moderation_act(adm, rid, 'dismiss');
  perform tests.ok((r->>'resolved')::int = 3 and not pg_temp.hidden(c1) and (select comment_count from public.feed_events where id = ea) = cc,
                   'dismiss: avtomatik gizlətmə bərpa olunur, sayğac + 1');
  perform tests.ok((select bool_and(status = 'dismissed') from public.content_reports where target_kind = 'comment' and target_id = c1), 'dismiss: şikayətlər dismissed');
  -- (g) Admin qərarından sonra yeni şikayətçilər hədəfi yenidən avtomatik gizlədə bilmir.
  perform pg_temp.rl();
  perform pg_temp.rep('b4', 'comment', c1); perform pg_temp.rep('b5', 'comment', c1); perform pg_temp.rep('b6', 'comment', c1);
  perform tests.ok(not pg_temp.hidden(c1), 'admin bərpa etdikdən sonra 3 yeni şikayət yenidən gizlətmir');
  perform tests.ok(pg_temp.rep('b1', 'comment', c1) = '{"ok": true}' and (select count(*) from public.content_reports where target_kind = 'comment' and reporter_id = pg_temp.u('b1') and target_id = c1) = 1,
                   'eyni şikayətçi bağlanmış şikayətdən sonra təkrar sətir yarada bilmir');
  -- unhide: admin gizlətdiyi c5 bərpa olunur (şikayət bağlıdır: resolved 0).
  select id into rid from public.content_reports where target_kind = 'comment' and target_id = c5 limit 1;
  r := public.admin_moderation_act(adm, rid, 'unhide');
  perform tests.ok((r->>'resolved')::int = 0 and not pg_temp.hidden(c5), 'unhide: bağlı şikayət üzərindən də bərpa');
  -- profil əməlləri
  select id into rid from public.content_reports where target_kind = 'profile' and target_user = pg_temp.u('a1') and status = 'open' limit 1;
  perform tests.ok(public.admin_moderation_act(adm, rid, 'hide')->>'error' = 'bad_action', 'profil şikayətində hide: bad_action');
  r := public.admin_moderation_act(adm, rid, 'clear_avatar');
  perform tests.ok(r->>'old_path' = 'a/0e8f2a7c-1b2d-4c3e-8f9a-0b1c2d3e4f50.jpg' and (select avatar_path is null from public.profiles where id = pg_temp.u('a1'))
                   and (r->>'resolved')::int >= 3, 'clear_avatar: yol təmizləndi, köhnə yol Edge-ə qaytarılır');
  perform public.content_report(pg_temp.u('b1'), 'profile', pg_temp.no('a1'), 'impersonation', null);
  select id into rid from public.content_reports where target_kind = 'profile' and target_user = pg_temp.u('a1') and status = 'open' limit 1;
  r := public.admin_moderation_act(adm, rid, 'reset_username');
  perform tests.ok((select username is null and username_changed_at > now() - interval '1 minute' from public.profiles where id = pg_temp.u('a1'))
                   and exists (select 1 from public.username_holds where username = 'aysel26' and until > now() + interval '29 days'), 'reset_username: ad silindi, 30 gün saxlanır');
  perform tests.ok(public._username_check('aysel26', pg_temp.u('b2')) = 'username_reserved', 'sıfırlanmış adı başqası götürə bilmir');
  perform public.content_report(pg_temp.u('b2'), 'profile', pg_temp.no('a1'), 'impersonation', null);
  select id into rid from public.content_reports where target_kind = 'profile' and target_user = pg_temp.u('a1') and status = 'open' limit 1;
  perform public.admin_moderation_act(adm, rid, 'reset_name');
  perform tests.ok((select display_name from public.profiles where id = pg_temp.u('a1')) = ''
                   and public.profile_view(pg_temp.u('b2'), pg_temp.no('a1'))->'card'->>'name' = 'Tələbə ' || pg_temp.no('a1'), 'reset_name: "Tələbə N" göstərilir');
  -- Başqa adminin profilinə əməl: forbidden; şərhi gizlətmək olar.
  insert into public.content_reports (reporter_id, target_kind, target_user, target_id, reason) values (pg_temp.u('b1'), 'profile', pg_temp.u('e2'), 0, 'spam') returning id into rid;
  perform tests.ok(public.admin_moderation_act(adm, rid, 'reset_name')->>'error' = 'forbidden'
                   and public.admin_moderation_act(adm, rid, 'clear_avatar')->>'error' = 'forbidden', 'başqa adminin profilinə əməl: forbidden');
  perform tests.ok((public.admin_moderation_act(adm, rid, 'dismiss')->>'resolved')::int = 1, 'admin haqqında şikayəti rədd etmək olar');
  perform tests.ok(public.admin_moderation_act(adm, rid, 'handled') ? 'resolved'
                   and public.admin_moderation_act(adm, (select max(id) from public.content_reports where target_kind = 'comment'), 'handled')->>'error' = 'bad_action', 'handled yalnız profil şikayəti üçündür');
  -- Bağlanmış siyahı
  perform tests.ok((select bool_and(x->>'status' in ('actioned', 'dismissed')) and count(*) > 0 from jsonb_array_elements(public.admin_moderation_list(adm, 'closed', null)->'reports') x),
                   'closed: actioned və dismissed');
end $$;

-- ============ 9. Şərh silinəndə dedup açarı toqquşmur (kontraktın coalesce açarının xətası) ============
do $$
declare x1 bigint; x2 bigint; r jsonb;
begin
  perform pg_temp.rl();
  x1 := pg_temp.cm(pg_temp.id('eb'), pg_temp.u('a2'), '[DEMO] silinəcək 1');
  x2 := pg_temp.cm(pg_temp.id('eb'), pg_temp.u('a2'), '[DEMO] silinəcək 2');
  perform pg_temp.rep('b1', 'comment', x1); perform pg_temp.rep('b1', 'comment', x2);
  r := public.feed_comment_delete(pg_temp.u('a2'), x1);
  r := public.feed_comment_delete(pg_temp.u('a2'), x2);
  perform tests.ok(r = '{"deleted": true}' and not exists (select 1 from public.feed_comments where id in (x1, x2)), 'müəllif iki şikayət edilmiş şərhini silə bilir');
  perform tests.ok((select count(*) from public.content_reports where target_kind = 'comment' and reporter_id = pg_temp.u('b1') and target_id in (x1, x2) and comment_id is null and status = 'open'
                    and snapshot like '[DEMO] silinəcək%') = 2, 'şikayətlər açıq qalır, snapshot saxlanır, comment_id null');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
