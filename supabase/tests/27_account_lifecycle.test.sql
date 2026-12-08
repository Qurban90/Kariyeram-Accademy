-- Dalğa 3, S5 "Həyat dövrü" (CONTRACTS-WAVE-3 9.2, 9.3; App Store 5.1.1(v), Google Play hesab silmə): tam doldurulmuş
-- istifadəçi (dostlar, iki istiqamətdə gözləyən sorğu və blok, hadisələr, verilən və alınan like/şərh, iki istiqamətdə
-- şikayət, bildirişlər, istifadəçi adı və köhnə adı, avatar, statistika, konspekt oxuları, canlı dərs çatı, limit
-- sayğacları) silinir və cədvəl-cədvəl nəyin silindiyi, nəyin anonim qaldığı yoxlanır. Həmçinin export_my_data v2,
-- prepare_account_deletion v2 (təkrar, yeganə admin, dayandırılmış hesab, müəllim/admin izləri), yetim avatar axtarışı və
-- maintenance_cleanup v3 müddətləri. Paralel silmə: 28_moderation_race.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000027' || c)::uuid, 'u27' || c || '@test.az', jsonb_build_object('display_name', n)
from (values ('d0', 'Dəniz Silinən'), ('f1', 'Fərid Dost'), ('f2', 'Fatimə Dost'), ('a1', 'Gələn Sorğu'), ('a2', 'Gedən Sorğu'),
             ('b1', 'Bloklanan Biri'), ('b2', 'Bloklayan Biri'), ('c1', 'Xəyal Şikayətçi'), ('e1', 'Admin Bir'), ('e2', 'Admin İki'),
             ('c3', 'Dayandırılmış Səbinə'), ('c2', 'Rədd Edən')) v (c, n);
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000027%';
update public.profiles set created_at = now() - interval '10 days' where id::text like '00000000-0000-0000-0000-0000000027%';

create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000027' || c)::uuid $$;
create function pg_temp.no(c text) returns bigint language sql stable as $$ select student_no from public.profiles where id = pg_temp.u(c) $$;
create function pg_temp.rl() returns void language sql as $$ delete from public.public_rate_hits; delete from public.public_rate_days; $$;
create function pg_temp.pair(a text, b text, req text, st text) returns void language sql as $$
  insert into public.friendships (user_a, user_b, requested_by, state, responded_at)
  values (least(pg_temp.u(a), pg_temp.u(b)), greatest(pg_temp.u(a), pg_temp.u(b)), pg_temp.u(req), st, case when st <> 'pending' then now() end)
$$;
create function pg_temp.ev(p_user uuid, p_level int) returns bigint language sql as $$
  insert into public.feed_events (user_id, kind, scope, level, payload) values (p_user, 'solved', '', p_level, jsonb_build_object('total', p_level)) returning id
$$;
create temp table t (name text primary key, id bigint) on commit drop;
create function pg_temp.id(n text) returns bigint language sql stable as $$ select id from t where name = n $$;
-- Hadisənin sayğacları sətir sayına bərabərdir.
create function pg_temp.consistent(p bigint) returns boolean language sql stable as $$
  select e.like_count = (select count(*) from public.feed_likes where event_id = e.id)
     and e.comment_count = (select count(*) from public.feed_comments where event_id = e.id and hidden_at is null)
  from public.feed_events e where e.id = p
$$;

-- ============ Tam doldurulmuş istifadəçi D ============
do $$
declare d uuid := pg_temp.u('d0'); f1 uuid := pg_temp.u('f1'); f2 uuid := pg_temp.u('f2'); x1 uuid := pg_temp.u('c1');
        ed1 bigint; ed2 bigint; ef1 bigint; ef2 bigint; c bigint; li uuid; sess uuid; v uuid;
begin
  perform pg_temp.rl();
  update public.profiles set username = 'deniz.sil', username_changed_at = now() - interval '20 days',
         avatar_path = 'a/11111111-2222-4333-8444-555555555555.jpg', is_private = false where id = d;
  insert into public.username_holds (username, user_id, until) values ('deniz.kohne', d, now() + interval '10 days');
  insert into storage.objects (bucket_id, name, created_at) values ('avatars', 'a/11111111-2222-4333-8444-555555555555.jpg', now() - interval '2 days');
  -- Dostlar f1, f2, x1; gələn sorğu a1 → D; gedən D → a2; D r1-ə sorğu göndərib, r1 rədd edib; D b1-i bloklayıb, b2 D-ni.
  perform pg_temp.pair('d0', 'f1', 'f1', 'accepted'); perform pg_temp.pair('d0', 'f2', 'd0', 'accepted'); perform pg_temp.pair('d0', 'c1', 'c1', 'accepted');
  perform pg_temp.pair('f1', 'c1', 'c1', 'accepted'); perform pg_temp.pair('f1', 'f2', 'f2', 'accepted');
  perform pg_temp.pair('d0', 'a1', 'a1', 'pending'); perform pg_temp.pair('d0', 'a2', 'd0', 'pending');
  perform pg_temp.pair('d0', 'c2', 'd0', 'declined');
  perform public._notify(d, 'friend_request', pg_temp.u('a1')); perform public._notify(pg_temp.u('a2'), 'friend_request', d);
  insert into public.user_blocks (blocker_id, blocked_id) values (d, pg_temp.u('b1')), (pg_temp.u('b2'), d);
  -- Hadisələr: D-nin iki, f1-in iki.
  ed1 := pg_temp.ev(d, 50); ed2 := pg_temp.ev(d, 200); ef1 := pg_temp.ev(f1, 50); ef2 := pg_temp.ev(f1, 200);
  insert into t values ('ed1', ed1), ('ed2', ed2), ('ef1', ef1), ('ef2', ef2);
  -- Alınan like/şərh (f1 → D-nin hadisəsi); verilən (D → f1-in hadisəsi). Birləşmiş like: f2, sonra D (aktor D, say 2).
  perform public.feed_like(f1, ed1, true);
  insert into t values ('cf1_on_d', (public.feed_comment_add(f1, ed1, '[DEMO] f1-in D-yə şərhi', gen_random_uuid())->>'id')::bigint);
  perform public.feed_like(f2, ef1, true);
  perform public.feed_like(d, ef1, true);
  perform public.feed_like(d, ef2, true);
  insert into t values ('cd_on_f', (public.feed_comment_add(d, ef1, '[DEMO] D-nin f1-ə şərhi', gen_random_uuid())->>'id')::bigint);
  insert into t values ('cd_on_f2', (public.feed_comment_add(d, ef2, '[DEMO] D-nin ikinci şərhi', gen_random_uuid())->>'id')::bigint);
  insert into t values ('cx_on_f', (public.feed_comment_add(x1, ef1, '[DEMO] x1-in şərhi', gen_random_uuid())->>'id')::bigint);
  -- Şikayətlər: D x1-in şərhinə; x1 D-nin şərhinə və profilinə; f2 D-nin hadisəsinə.
  perform public.content_report(d, 'comment', pg_temp.id('cx_on_f'), 'spam', '[DEMO] D-nin qeydi');
  perform public.content_report(x1, 'comment', pg_temp.id('cd_on_f'), 'harassment', null);
  perform public.content_report(x1, 'comment', pg_temp.id('cd_on_f2'), 'harassment', null);
  perform public.content_report(x1, 'profile', pg_temp.no('d0'), 'impersonation', null);
  perform public.content_report(f2, 'event', ed2, 'other', null);
  -- Statistika, konspekt oxusu, canlı dərs çatı.
  insert into public.user_stats (user_id, answered_total, correct_total) values (d, 120, 90);
  insert into public.subjects (id, name) values ('s27', '[DEMO] Fənn 27') on conflict do nothing;
  insert into public.library_items (subject_id, title, kind) values ('s27', '[DEMO] Konspekt', 'text') returning id into li;
  insert into public.user_library_reads (user_id, item_id) values (d, li);
  insert into public.venues (kind, name) values ('classroom', '[DEMO] Sinif 27') returning id into v;
  insert into public.live_sessions (venue_id, title, starts_at, ends_at, access) values (v, '[DEMO] Dərs', now(), now() + interval '1 hour', 'public') returning id into sess;
  insert into public.live_chat (session_id, user_id, body) values (sess, d, '[DEMO] D-nin çat mesajı'), (sess, f1, '[DEMO] f1-in çat mesajı');
  insert into t values ('chat_sess', 0);
end $$;

-- ============ 1. export_my_data v2 (silmədən əvvəl) ============
do $$
declare d uuid := pg_temp.u('d0'); r jsonb; others text;
begin
  r := public.export_my_data(d);
  perform tests.ok(r ? 'profile' and r ? 'consents' and r ? 'tests' and r ? 'live', 'ixrac: əvvəlki bölmələr qalır');
  perform tests.ok(r->'profile'->>'username' = 'deniz.sil' and r->'profile' ? 'avatar_path' and r->'profile' ? 'notify' and r->'profile' ? 'is_private'
                   and not (r->'profile' ? 'suspension_reason'), 'ixrac: profil yeni sütunlarla, suspension_reason yox');
  perform tests.ok((r->'stats'->>'answered_total')::int = 120 and not (r->'stats' ? 'user_id'), 'ixrac: stats');
  perform tests.ok(jsonb_array_length(r->'milestones') = 2, 'ixrac: öz nailiyyətləri (2)');
  perform tests.ok(jsonb_array_length(r->'friends') = 5
                   and (select bool_and(x ? 'no' and x ? 'state' and x ? 'direction' and not (x ? 'user_a')) from jsonb_array_elements(r->'friends') x),
                   'ixrac: dostlar və sorğular nömrə ilə (D-nin rədd edilmiş sorğusu daxil deyil)');
  perform tests.ok(not exists (select 1 from jsonb_array_elements(r->'friends') x where (x->>'no')::bigint = pg_temp.no('c2')), 'ixrac: məni rədd edən görünmür');
  perform tests.ok(jsonb_array_length(r->'blocks') = 1 and (r->'blocks'->0->>'no')::bigint = pg_temp.no('b1'), 'ixrac: yalnız mənim bloklarım (məni bloklayan yox)');
  perform tests.ok(jsonb_array_length(r->'likes') = 2 and jsonb_array_length(r->'comments') = 2
                   and (select bool_and(x->>'body' like '[DEMO] D-nin%') from jsonb_array_elements(r->'comments') x), 'ixrac: öz like və şərhlərim');
  perform tests.ok(jsonb_array_length(r->'reports_made') = 1 and r->'reports_made'->0->>'note' = '[DEMO] D-nin qeydi'
                   and not (r->'reports_made'->0 ? 'snapshot') and r::text not like '%x1-in şərhi%', 'ixrac: şikayətlərim, snapshot (başqasının mətni) yox');
  perform tests.ok(r::text not like '%f1-in D-yə şərhi%', 'ixrac: başqasının mənim hadisəmə şərhi daxil deyil');
  perform tests.ok(jsonb_array_length(r->'notifications') >= 2 and (select bool_and(x ? 'actor_no' and not (x ? 'preview')) from jsonb_array_elements(r->'notifications') x),
                   'ixrac: bildirişlər (aktor nömrə ilə, önizləmə yox)');
  perform tests.ok(jsonb_array_length(r->'konspekt_reads') = 1 and r->'konspekt_reads'->0->>'title' = '[DEMO] Konspekt', 'ixrac: konspekt oxuları');
  select string_agg(id::text, '|') into others from public.profiles where id::text like '00000000-0000-0000-0000-0000000027%' and id <> d;
  perform tests.ok(not exists (select 1 from public.profiles p where p.id <> d and position(p.id::text in r::text) > 0), 'ixrac: başqa istifadəçinin UUID-si yoxdur');
end $$;

-- ============ 2. prepare_account_deletion v2: gizlətmə və sosial izlərin silinməsi ============
do $$
declare d uuid := pg_temp.u('d0'); f1 uuid := pg_temp.u('f1'); r jsonb; n jsonb;
begin
  perform tests.ok((public._friends_count(f1)) = 3, 'əvvəl: f1-in 3 dostu');
  perform tests.ok((select actor_id = d and count = 2 from public.notifications where user_id = f1 and kind = 'like' and event_id = pg_temp.id('ef1')),
                   'əvvəl: birləşmiş like bildirişi (aktor D, say 2)');
  r := public.prepare_account_deletion(d);
  perform tests.ok((r->>'ok')::boolean and r->>'avatar_path' = 'a/11111111-2222-4333-8444-555555555555.jpg' and r->'rooms' = '[]'::jsonb,
                   'prepare: ok, köhnə avatar yolu (Edge silir), otaqlar');
  perform tests.ok((select avatar_path is null and username is null from public.profiles where id = d), 'prepare: avatar yolu və istifadəçi adı bazada təmizləndi (sətir birinci)');
  perform tests.ok(public.profile_view(f1, pg_temp.no('d0'))->>'error' = 'not_found' and public.profile_search(f1, '#' || pg_temp.no('d0'))->'result' = 'null'::jsonb,
                   'prepare-dən sonra D heç kimə görünmür');
  perform tests.ok(public.friend_request(pg_temp.u('c2'), pg_temp.no('d0'))->>'error' = 'not_found', 'prepare-dən sonra D-yə yeni sorğu: not_found');
  perform tests.ok(public.feed_like(d, pg_temp.id('ef1'), true)->>'error' = 'consent_required', 'prepare-dən sonra D-nin öz yazıları bağlıdır');
  n := (select to_jsonb(x) from public.notifications x where user_id = f1 and kind = 'like' and event_id = pg_temp.id('ef1'));
  perform tests.ok((n->>'actor_id')::uuid = pg_temp.u('f2') and (n->>'count')::int = 1, 'birləşmiş like bildirişi: aktor f2-yə keçdi, say 1');
  r := public.prepare_account_deletion(d);
  perform tests.ok((r->>'ok')::boolean and r->'avatar_path' = 'null'::jsonb, 'prepare təkrarı: ok, avatar artıq null (idempotent)');
  perform tests.ok((select count(*) from public.audit_events where kind = 'account_deleted'
                     and detail->>'user_hash' = encode(extensions.digest(d::text, 'sha256'), 'hex')) = 1, 'audit sətri bir dəfə');
end $$;

-- ============ 3. GoTrue silməsi (kaskad) və cədvəl-cədvəl yoxlama ============
do $$
declare d uuid := pg_temp.u('d0'); f1 uuid := pg_temp.u('f1'); f2 uuid := pg_temp.u('f2'); x1 uuid := pg_temp.u('c1');
        -- Son rəy (20261209000008): sha256 yox, server sirri ilə HMAC.
        h text := public._name_hash('deniz.sil'); h2 text := public._name_hash('deniz.kohne');
begin
  delete from auth.users where id = d;
  perform tests.ok(not exists (select 1 from public.profiles where id = d), 'profiles: silindi');
  perform tests.ok(not exists (select 1 from public.user_stats where user_id = d) and not exists (select 1 from public.user_library_reads where user_id = d),
                   'user_stats, user_library_reads: silindi');
  perform tests.ok(not exists (select 1 from public.feed_events where user_id = d) and not exists (select 1 from public.feed_events where id in (pg_temp.id('ed1'), pg_temp.id('ed2'))),
                   'feed_events (D-nin): silindi');
  perform tests.ok(not exists (select 1 from public.feed_likes where user_id = d) and not exists (select 1 from public.feed_likes where event_id in (pg_temp.id('ed1'), pg_temp.id('ed2'))),
                   'feed_likes: verilən və alınan silindi');
  perform tests.ok(not exists (select 1 from public.feed_comments where user_id = d)
                   and not exists (select 1 from public.feed_comments where id = pg_temp.id('cf1_on_d')), 'feed_comments: yazdığı və hadisələrinə yazılan silindi');
  perform tests.ok(pg_temp.consistent(pg_temp.id('ef1')) and pg_temp.consistent(pg_temp.id('ef2'))
                   and (select like_count from public.feed_events where id = pg_temp.id('ef1')) = 1
                   and (select comment_count from public.feed_events where id = pg_temp.id('ef1')) = 1
                   and (select like_count + comment_count from public.feed_events where id = pg_temp.id('ef2')) = 0,
                   'başqalarının hadisə sayğacları azaldı və sətir sayına bərabərdir');
  perform tests.ok(not exists (select 1 from public.notifications where user_id = d or actor_id = d)
                   and not exists (select 1 from public.notifications n where n.actor_id not in (select id from public.profiles))
                   and not exists (select 1 from public.notifications n where n.event_id is not null and not exists (select 1 from public.feed_events e where e.id = n.event_id))
                   and not exists (select 1 from public.notifications n where n.comment_id is not null and not exists (select 1 from public.feed_comments c where c.id = n.comment_id)),
                   'notifications: D-yə və D-dən yoxdur; silinmiş aktora/hadisəyə/şərhə işarə edən bildiriş yoxdur');
  perform tests.ok(not exists (select 1 from public.friendships where d in (user_a, user_b) or requested_by = d), 'friendships: hər iki istiqamət (gözləyən, rədd, dost) silindi');
  perform tests.ok(not exists (select 1 from public.user_blocks where d in (blocker_id, blocked_id)), 'user_blocks: iki istiqamət silindi');
  perform tests.ok(public._friends_count(f1) = 2 and public._friends_count(f2) = 1 and (public.profile_view(f1, null)->>'friends_count')::int = 2,
                   'başqalarının dost sayı düzəldi');
  perform tests.ok(not exists (select 1 from public.content_reports where target_user = d), 'content_reports: D-yə qarşı şikayətlər silindi');
  -- Son rəy (20261209000008): şikayətçinin qeydi (telefon ola bilər) silinmədə təmizlənir.
  perform tests.ok((select count(*) from public.content_reports where target_kind = 'comment' and reporter_id is null and target_id = pg_temp.id('cx_on_f') and note is null) = 1,
                   'content_reports: D-nin şikayəti anonim qalır (reporter_id null, qeyd null)');
  perform tests.ok(not exists (select 1 from public.username_holds where user_id = d), 'username_holds: silindi');
  perform tests.ok(exists (select 1 from public.username_released where name_hash = h and until > now() + interval '29 days')
                   and exists (select 1 from public.username_released where name_hash = h2 and until between now() + interval '9 days' and now() + interval '11 days')
                   and not exists (select 1 from public.username_released where name_hash in ('deniz.sil', 'deniz.kohne')),
                   'username_released: ad 30 gün, köhnə ad qalan müddət, yalnız HMAC');
  perform tests.ok(public._username_check('deniz.sil', x1) = 'username_reserved' and public._username_check('deniz.kohne', x1) = 'username_reserved',
                   'silinmiş hesabın adını 30 gün heç kim götürə bilmir');
  perform tests.ok(not exists (select 1 from public.live_chat where body like '[DEMO] D-nin%') and exists (select 1 from public.live_chat where body like '[DEMO] f1-in%'),
                   'live_chat: D-nin mesajları silindi (FK set null mətni saxlayardı), başqasınınkı qalır');
  perform tests.ok(not exists (select 1 from public.public_rate_hits where key = any (public._user_rate_keys(d))), 'public_rate_hits: D-nin limit açarları silindi');
  perform tests.ok(not exists (select 1 from public.consents where user_id = d) and not exists (select 1 from public.devices where student_id = d)
                   and not exists (select 1 from public.enrollments where student_id = d), 'Dalğa 1: razılıq, cihaz, abunə kaskadla silindi');
  perform tests.ok(not exists (select 1 from public.audit_events where student_id = d)
                   and exists (select 1 from public.audit_events where kind = 'account_deleted' and student_id is null), 'audit_events: student_id null, hash');
  -- Başqalarının ixracında D yoxdur.
  perform tests.ok(not exists (select 1 from public.profiles p where p.id::text like '00000000-0000-0000-0000-0000000027%'
                                and (public.export_my_data(p.id)::text like '%' || d::text || '%'
                                     or public.export_my_data(p.id)::text like '%Dəniz%' or public.export_my_data(p.id)::text like '%deniz.sil%')),
                   'heç bir başqa istifadəçinin ixracında D-nin UUID-si, adı və istifadəçi adı yoxdur');
  perform tests.ok(not exists (select 1 from public.profiles p where p.id::text like '00000000-0000-0000-0000-0000000027%'
                                and (public.notifications_list(p.id, null)::text like '%Dəniz%' or public.feed_list(p.id, null)::text like '%Dəniz%')),
                   'başqalarının bildiriş və bülletenində D-nin adı yoxdur');
  -- Yetim avatar: fayl Storage-da qalıb (SQL testi Edge-i işə salmır), heç bir profil ona işarə etmir.
  perform tests.ok(public.avatar_orphans(10)->'paths' ? 'a/11111111-2222-4333-8444-555555555555.jpg', 'avatar_orphans: D-nin faylı yetim kimi tapılır');
  perform tests.ok(public.prepare_account_deletion(d)->>'error' = 'no_profile', 'silindikdən sonra prepare: no_profile');
end $$;

-- ============ 4. Admin, müəllim izləri, yeganə admin, dayandırılmış hesab ============
do $$
declare e1 uuid := pg_temp.u('e1'); e2 uuid := pg_temp.u('e2'); s1 uuid := pg_temp.u('c3'); rid bigint; c bigint;
begin
  perform pg_temp.rl();
  update public.profiles set role = 'admin' where id = e1;
  perform tests.ok(public.prepare_account_deletion(e1)->>'error' = 'last_admin', 'yeganə admin hesabını silə bilməz: last_admin');
  perform tests.ok(public._consented(e1), 'last_admin rəddi heç nəyi dəyişmir');
  update public.profiles set role = 'admin' where id = e2;
  -- e1 moderasiya edir: şərhi gizlədir, şikayəti bağlayır, termin əlavə edir.
  c := (public.feed_comment_add(pg_temp.u('c1'), pg_temp.id('ef1'), '[DEMO] gizlənəcək', gen_random_uuid())->>'id')::bigint;
  perform public.content_report(pg_temp.u('f2'), 'comment', c, 'spam', null);
  select id into rid from public.content_reports where target_kind = 'comment' and target_id = c;
  perform public.admin_moderation_act(e1, rid, 'hide');
  insert into public.moderation_terms (term, added_by) values ('demoterm27', e1);
  perform tests.ok((public.prepare_account_deletion(e1)->>'ok')::boolean, 'ikinci admin varkən admin silə bilər');
  delete from auth.users where id = e1;
  perform tests.ok((select hidden_at is not null and hidden_by is null from public.feed_comments where id = c), 'admin silindi: gizlətmə qalır, hidden_by null');
  perform tests.ok((select resolved_by is null and status = 'actioned' from public.content_reports where id = rid), 'admin silindi: şikayət bağlı, resolved_by null');
  perform tests.ok((select added_by is null from public.moderation_terms where term = 'demoterm27'), 'admin silindi: moderation_terms.added_by null');
  -- Dayandırılmış hesab silə bilər (məlumat hüququ).
  update public.profiles set suspended_until = now() + interval '30 days', suspension_reason = 'admin: [DEMO]' where id = s1;
  perform tests.ok((public.prepare_account_deletion(s1)->>'ok')::boolean, 'dayandırılmış hesab silinməni hazırlaya bilir');
end $$;

-- ============ 5. maintenance_cleanup v3 müddətləri ============
do $$
declare f1 uuid := pg_temp.u('f1'); f2 uuid := pg_temp.u('f2'); x1 uuid := pg_temp.u('c1'); a1 uuid := pg_temp.u('a1'); a2 uuid := pg_temp.u('a2');
        r1 uuid := pg_temp.u('c2'); b1 uuid := pg_temp.u('b1'); r jsonb; c_old bigint; c_new bigint; n_old bigint; n_new bigint; n_unread_old bigint;
begin
  -- dostluq: köhnə rədd (31 gün) və təzə rədd; köhnə cavabsız (91 gün) bildirişi ilə və təzə cavabsız.
  delete from public.friendships where user_a in (a1, a2, r1, b1) or user_b in (a1, a2, r1, b1);
  perform pg_temp.pair('a1', 'c2', 'a1', 'declined'); update public.friendships set responded_at = now() - interval '31 days' where requested_by = a1 and state = 'declined';
  perform pg_temp.pair('a2', 'c2', 'a2', 'declined');
  perform pg_temp.pair('a1', 'b1', 'a1', 'pending'); update public.friendships set created_at = now() - interval '91 days' where requested_by = a1 and state = 'pending';
  perform public._notify(b1, 'friend_request', a1);
  perform pg_temp.pair('a2', 'b1', 'a2', 'pending');
  -- bildirişlər: oxunmuş 91 gün, oxunmuş 10 gün, oxunmamış 181 gün, oxunmamış 100 gün.
  insert into public.notifications (user_id, kind, actor_id, created_at, read_at) values (f2, 'friend_accept', x1, now() - interval '95 days', now() - interval '91 days') returning id into n_old;
  insert into public.notifications (user_id, kind, actor_id, created_at, read_at) values (f2, 'friend_accept', x1, now() - interval '95 days', now() - interval '10 days') returning id into n_new;
  insert into public.notifications (user_id, kind, actor_id, created_at) values (f2, 'friend_accept', a1, now() - interval '181 days') returning id into n_unread_old;
  insert into public.notifications (user_id, kind, actor_id, created_at) values (f2, 'friend_accept', a2, now() - interval '100 days');
  -- şikayətlər: bağlanmış 181 gün, bağlanmış 10 gün, açıq 400 gün.
  insert into public.content_reports (reporter_id, target_kind, target_user, target_id, reason, status, action, resolved_at, created_at, snapshot) values
    (f1, 'profile', x1, 0, 'spam', 'dismissed', 'dismiss', now() - interval '181 days', now() - interval '200 days', '[DEMO] köhnə'),
    (f2, 'profile', x1, 0, 'spam', 'actioned', 'reset_name', now() - interval '10 days', now() - interval '20 days', '[DEMO] təzə'),
    (a1, 'profile', x1, 0, 'spam', 'open', null, null, now() - interval '400 days', '[DEMO] açıq');
  -- gizlədilmiş şərhlər: 181 gün və 10 gün.
  c_old := (public.feed_comment_add(f2, pg_temp.id('ef1'), '[DEMO] köhnə gizli', gen_random_uuid())->>'id')::bigint;
  c_new := (public.feed_comment_add(f2, pg_temp.id('ef2'), '[DEMO] təzə gizli', gen_random_uuid())->>'id')::bigint;
  update public.feed_comments set hidden_at = now() - interval '181 days' where id = c_old;
  update public.feed_comments set hidden_at = now() - interval '10 days' where id = c_new;
  -- ad saxlamaları
  insert into public.username_holds (username, user_id, until) values ('vaxti.kecmis', f1, now() - interval '1 minute'), ('hele.qalir', f1, now() + interval '1 day');
  insert into public.username_released (name_hash, until) values (repeat('a', 64), now() - interval '1 minute'), (repeat('b', 64), now() + interval '1 day');
  -- təzə yetim (1 gündən az) sayılmır.
  insert into storage.objects (bucket_id, name) values ('avatars', 'a/99999999-2222-4333-8444-555555555555.jpg');
  insert into storage.objects (bucket_id, name, created_at) values ('avatars', 'b/kenar-fayl.jpg', now() - interval '5 days');

  r := public.maintenance_cleanup(1);   -- hissə 1: dövrlər bir neçə dəfə işləyir
  perform tests.ok((r->>'friendships_declined')::int >= 1 and not exists (select 1 from public.friendships where requested_by = a1 and state = 'declined')
                   and exists (select 1 from public.friendships where requested_by = a2 and state = 'declined'), 'rədd: 30 gündən köhnə silinir, təzə qalır');
  perform tests.ok((r->>'friendships_pending')::int >= 1 and not exists (select 1 from public.friendships where requested_by = a1 and state = 'pending')
                   and not exists (select 1 from public.notifications where user_id = b1 and actor_id = a1 and kind = 'friend_request')
                   and exists (select 1 from public.friendships where requested_by = a2 and state = 'pending'), 'cavabsız: 90 gündən köhnə sorğu və onun bildirişi silinir');
  perform tests.ok(not exists (select 1 from public.notifications where id in (n_old, n_unread_old)) and exists (select 1 from public.notifications where id = n_new)
                   and exists (select 1 from public.notifications where user_id = f2 and actor_id = a2), 'bildiriş: oxunmuş 90, oxunmamış 180 gün');
  perform tests.ok(not exists (select 1 from public.content_reports where snapshot = '[DEMO] köhnə') and exists (select 1 from public.content_reports where snapshot = '[DEMO] təzə')
                   and exists (select 1 from public.content_reports where snapshot = '[DEMO] açıq'), 'şikayət: bağlanmış 180 gün, açıq qalır');
  perform tests.ok(not exists (select 1 from public.feed_comments where id = c_old) and exists (select 1 from public.feed_comments where id = c_new)
                   and pg_temp.consistent(pg_temp.id('ef1')), 'gizli şərh 180 gündən sonra silinir, sayğac düzdür');
  perform tests.ok(not exists (select 1 from public.username_holds where username = 'vaxti.kecmis') and exists (select 1 from public.username_holds where username = 'hele.qalir')
                   and not exists (select 1 from public.username_released where name_hash = repeat('a', 64)) and exists (select 1 from public.username_released where name_hash = repeat('b', 64)),
                   'ad saxlamaları: vaxtı keçən silinir');
  perform tests.ok((r->>'avatar_orphans')::int = 1 and (public.avatar_orphans(100)->'paths') = '["a/11111111-2222-4333-8444-555555555555.jpg"]'::jsonb,
                   'yetim avatar: yalnız 1 gündən köhnə, bizim formatda, profilsiz fayl sayılır');
  r := public.maintenance_cleanup();
  perform tests.ok((r->>'friendships_declined')::int = 0 and (r->>'notifications')::int = 0 and (r->>'content_reports')::int = 0, 'təkrar işə salma: 0');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
