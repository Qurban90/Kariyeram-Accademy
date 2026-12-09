-- Son təhlükəsizlik rəyinin düzəlişləri (migrasiya 20261209000008_final_review), hesab silmə və ixrac:
-- 2  silinmədən sonra şəxsi iz qalmır: tam doldurulmuş istifadəçi (admin kimi başqasını dayandırıb, özü də əvvəl
--    dayandırılıb, canlı dərsdə olub, cihaz dəyişib, şikayət qeydində telefon yazıb …) silinir, sonra public, auth,
--    storage və private sxemlərinin BÜTÜN mətn/jsonb/uuid/massiv sütunları information_schema üzrə gəzilir (yeni
--    cədvəllər avtomatik əhatə olunur): UUID, tələbə nömrəsindən törəyən mətnlər, ad, istifadəçi adları, e-poçt, cihaz
--    ID-si, telefon, köhnə sha256 hash-lər axtarılır. Tapılan hər şey docs/SECURITY.md saxlama cədvəlindəki icazə
--    siyahısında olmalıdır (account_deleted markeri, istifadəçi adının HMAC-ı).
-- 3  şikayət qeydi (note) silinmədə təmizlənir; silinən adminin detail.by izləri null olur (hash ilə bağlantı yoxdur).
-- 5  export_my_data: srs_cards, question_reports, live_chat, username_holds əlavə olunub (sual mətni və cavab açarı yox),
--    hər bölmə ən çox 2000 sətir (ən yenidən), kəsilən bölmələr `truncated`-da.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000032' || c)::uuid, 'u32' || c || '@test.az', jsonb_build_object('display_name', n)
from (values ('d0', 'Dəniz Silinən'), ('e1', 'Elnur Admin'), ('f1', 'Fərid Dost'), ('f2', 'Fatimə Dost'), ('c1', 'Xəyal Şikayətçi'),
             ('a1', 'Səbinə Dayandırılan')) v (c, n);
update public.profiles set display_name = 'Elnur Müdir' where id = '00000000-0000-0000-0000-0000000032e1';
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000032%';
update public.profiles set created_at = now() - interval '10 days' where id::text like '00000000-0000-0000-0000-0000000032%';
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000032e1';

create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000032' || c)::uuid $$;
create function pg_temp.no(c text) returns bigint language sql stable as $$ select student_no from public.profiles where id = pg_temp.u(c) $$;
create function pg_temp.rl() returns void language sql as $$ delete from public.public_rate_hits; delete from public.public_rate_days; $$;
create temp table t (name text primary key, v text) on commit drop;
create function pg_temp.v(n text) returns text language sql stable as $$ select v from t where name = n $$;

-- Ümumi skan: verilən sxemlərin bütün baza cədvəllərinin mətnə çevrilə bilən sütunları (text, varchar, jsonb, json, uuid,
-- massiv; rəqəm sütunları yox: başqa sətirlərin id-si tələbə nömrəsinə təsadüfən bərabər ola bilər). İğnələr: dəqiq
-- alt sətirlər; tələbə nömrəsi ayrıca kontekstli regex ilə (Tələbə N, #N, u/N, "no": N, "..._no": N, "watermark": N).
create function pg_temp.scan(p_needles text[], p_no bigint)
returns table (tbl text, col text, needle text, n bigint) language plpgsql as $$
declare c record; k bigint; x text;
begin
  for c in
    select cl.table_schema as s, cl.table_name as tn, cl.column_name as cn
      from information_schema.columns cl join information_schema.tables tb
        on tb.table_schema = cl.table_schema and tb.table_name = cl.table_name and tb.table_type = 'BASE TABLE'
     where cl.table_schema in ('public', 'auth', 'storage', 'private')
       and cl.data_type in ('text', 'character varying', 'character', 'jsonb', 'json', 'uuid', 'ARRAY', 'USER-DEFINED')
     order by 1, 2, 3
  loop
    foreach x in array p_needles loop
      execute format('select count(*) from %I.%I where position(%L in %I::text) > 0', c.s, c.tn, x, c.cn) into k;
      if k > 0 then tbl := c.s || '.' || c.tn; col := c.cn; needle := x; n := k; return next; end if;
    end loop;
    execute format($q$select count(*) from %I.%I where %I::text ~* ('(tələbə |#|u/|"no": |_no": |"watermark": )' || %L || '([^0-9]|$)')$q$,
                   c.s, c.tn, c.cn, p_no::text) into k;
    if k > 0 then tbl := c.s || '.' || c.tn; col := c.cn; needle := 'student_no ' || p_no; n := k; return next; end if;
  end loop;
end $$;

-- ============ Tam doldurulmuş D (admin) ============
do $$
declare d uuid := pg_temp.u('d0'); e uuid := pg_temp.u('e1'); f1 uuid := pg_temp.u('f1'); f2 uuid := pg_temp.u('f2'); x1 uuid := pg_temp.u('c1');
        s1 uuid := pg_temp.u('a1'); ed bigint; ef bigint; c bigint; v uuid; sess uuid; q uuid; s uuid; r jsonb; li uuid;
begin
  perform pg_temp.rl();
  -- 1) D əvvəl tələbə ikən adı ilə dayandırılıb (səbəb sərbəst mətndir, ad ehtiva edir), sonra bərpa olunub.
  perform tests.ok((public.admin_suspend(e, d, 1, '[DEMO] Dəniz Silinən başqasını təhqir edir, tel +994 50 000 00 00')->>'ok')::boolean, 'hazırlıq: E D-ni dayandırır');
  perform public.admin_unsuspend(e, d);
  insert into public.audit_events (student_id, kind, detail) values (d, 'client_error', jsonb_build_object('context', 'Dəniz Silinən profil ekranı'));
  -- 2) D admin olur və başqasını dayandırır, canlı dərsdə qadağa qoyur (detail.by = D).
  update public.profiles set role = 'admin' where id = d;
  perform tests.ok((public.admin_suspend(d, s1, 1, '[DEMO] qayda pozuntusu')->>'ok')::boolean, 'hazırlıq: D S1-i dayandırır');
  -- 3) Profil, istifadəçi adı, köhnə ad, avatar.
  update public.profiles set username = 'deniz.sil', username_changed_at = now() - interval '20 days',
         avatar_path = 'a/32323232-2222-4333-8444-555555555555.jpg' where id = d;
  insert into public.username_holds (username, user_id, until) values ('deniz.kohne', d, now() + interval '10 days');
  insert into storage.objects (bucket_id, name, created_at) values ('avatars', 'a/32323232-2222-4333-8444-555555555555.jpg', now() - interval '2 days');
  -- 4) Öyrənmə: cihaz (iki dəfə: device_replaced auditi cihaz ID-si ilə), abunə, kod, test, cavab, baxış, SRS, sual xətası, gündəlik.
  insert into public.subjects (id, name, sort) values ('f32', '[DEMO] Fənn 32', 932);
  insert into public.topics (id, subject_id, name, sort, free) values ('32000000-0000-0000-0000-000000000001', 'f32', '[DEMO] Mövzu 32', 1, true);
  insert into public.questions (id, topic_id, stem, options, answer_index, explanation, status)
  select md5('f32q' || i)::uuid, '32000000-0000-0000-0000-000000000001', '[DEMO] Gizli sual mətni ' || i, '["[DEMO] Açar A","B","C","D"]'::jsonb, 0, 'İzah', 'published'
  from generate_series(1, 5) i;
  update public.app_config set free_access = true;
  perform public.claim_device(d, 'device-32-kohne');
  perform public.claim_device(d, 'device-32-deniz');
  insert into public.enrollments (student_id, subject_id, access_until, source) values (d, 'f32', now() + interval '30 days', 'code');
  insert into public.access_codes (code_hash, subject_id, days, redeemed_by, redeemed_at) values (repeat('c', 64), 'f32', 30, d, now());
  s := (public.create_session(d, 'device-32-deniz', 'topic', 'f32', array(select md5('f32q' || i)::uuid from generate_series(1, 5) i), 5)->>'session_id')::uuid;
  r := public.next_question(d, 'device-32-deniz', s);
  q := (r->>'question_id')::uuid;
  perform public.submit_answer(d, 'device-32-deniz', s, q, 0::smallint, 1000);
  insert into t values ('q', q::text);
  insert into public.srs_cards (student_id, question_id, card, last_correct)
  select d, md5('f32q' || i)::uuid, jsonb_build_object('due', now(), 'stability', 1.5, 'reps', 1), true from generate_series(1, 5) i
  on conflict do nothing;
  perform tests.ok((public.report_question(d, q, 'typo', '[DEMO] Dəniz Silinən: yazı xətası')->>'error') is null, 'hazırlıq: sual xətası bildirişi');
  insert into public.diary_entries (student_id, kind, title, payload) values (d, 'note', '[DEMO] Dənizin qeydi', '{}');
  -- 5) Canlı dərs: iştirak, əl, dəvət, çat, webhook hadisəsi (payload.identity = D).
  insert into public.venues (kind, name) values ('classroom', '[DEMO] Sinif 32') returning id into v;
  insert into public.live_sessions (venue_id, title, starts_at, ends_at, access, livekit_room, state)
  values (v, '[DEMO] Dərs 32', now() - interval '10 minutes', now() + interval '1 hour', 'public', 'room-32', 'live') returning id into sess;
  insert into t values ('sess', sess::text);
  insert into public.live_participants (session_id, user_id, role, joined_at) values (sess, d, 'audience', now() - interval '5 minutes');
  insert into public.live_hands (session_id, user_id) values (sess, d);
  insert into public.live_invites (session_id, user_id) values (sess, d);
  insert into public.live_chat (session_id, user_id, body) values (sess, d, '[DEMO] Dənizin çat mesajı'), (sess, f1, '[DEMO] f1-in çat mesajı');
  perform public.live_webhook_event('ev-32-join', 'participant_joined', 'room-32', d, now() - interval '5 minutes');
  insert into public.audit_events (student_id, kind, detail) values (x1, 'live_banned', jsonb_build_object('session', sess, 'by', d));
  -- 6) Sosial: dostlar, hadisələr, like/şərh, bildiriş, blok, şikayətlər (D-nin qeydində telefon və ad).
  insert into public.friendships (user_a, user_b, requested_by, state, responded_at)
  select least(d, o), greatest(d, o), o, 'accepted', now() from unnest(array[f1, f2, x1]) o;
  insert into public.friendships (user_a, user_b, requested_by, state, responded_at) values (least(f1, f2), greatest(f1, f2), f1, 'accepted', now()), (least(f1, x1), greatest(f1, x1), x1, 'accepted', now());
  insert into public.feed_events (user_id, kind, scope, level, payload) values (d, 'solved', '', 50, '{"total":50}') returning id into ed;
  insert into public.feed_events (user_id, kind, scope, level, payload) values (f1, 'solved', '', 50, '{"total":50}') returning id into ef;
  perform public.feed_like(f1, ed, true);
  perform public.feed_comment_add(f1, ed, '[DEMO] f1-in şərhi', gen_random_uuid());
  perform public.feed_like(f2, ef, true);
  perform public.feed_like(d, ef, true);
  c := (public.feed_comment_add(d, ef, '[DEMO] Dənizin şərhi', gen_random_uuid())->>'id')::bigint;
  insert into t values ('cx', (public.feed_comment_add(x1, ef, '[DEMO] x1-in şərhi', gen_random_uuid())->>'id'));
  insert into public.user_blocks (blocker_id, blocked_id) values (d, s1);
  perform public.content_report(d, 'comment', pg_temp.v('cx')::bigint, 'spam', '[DEMO] Dəniz Silinən, zəng: +994 50 000 00 00');
  perform public.content_report(x1, 'comment', c, 'harassment', null);
  perform public.content_report(x1, 'profile', pg_temp.no('d0'), 'impersonation', '[DEMO] bu Dəniz Silinən deyil');
  insert into public.user_stats (user_id, answered_total, correct_total) values (d, 120, 90) on conflict (user_id) do update set answered_total = 120;
  insert into public.library_items (subject_id, title, kind) values ('f32', '[DEMO] Konspekt 32', 'text') returning id into li;
  insert into public.user_library_reads (user_id, item_id) values (d, li);
end $$;

-- ============ 5. export_my_data: yeni bölmələr və həcm sərhədi ============
do $$
declare d uuid := pg_temp.u('d0'); r jsonb;
begin
  r := public.export_my_data(d);
  perform tests.ok(jsonb_array_length(r->'srs_cards') = 5
                   and (select bool_and(x ? 'question_id' and x ? 'card' and not (x ? 'stem') and not (x ? 'answer_index') and not (x ? 'student_id'))
                          from jsonb_array_elements(r->'srs_cards') x), '5: ixrac: srs_cards (sual id-si və FSRS vəziyyəti, mətn/açar yox)');
  perform tests.ok(jsonb_array_length(r->'question_reports') = 1 and r->'question_reports'->0->>'note' = '[DEMO] Dəniz Silinən: yazı xətası'
                   and not (r->'question_reports'->0 ? 'resolved_by') and not (r->'question_reports'->0 ? 'student_id'),
                   '5: ixrac: sual xətası bildirişləri (qeyd, status; həll edən işçinin UUID-si yox)');
  perform tests.ok(jsonb_array_length(r->'live_chat') = 1 and r->'live_chat'->0->>'body' = '[DEMO] Dənizin çat mesajı', '5: ixrac: öz çat mesajları (başqasınınkı yox)');
  perform tests.ok(jsonb_array_length(r->'username_holds') = 1 and r->'username_holds'->0->>'username' = 'deniz.kohne', '5: ixrac: köhnə istifadəçi adı saxlaması');
  perform tests.ok(r::text not like '%Gizli sual mətni%' and r::text not like '%Açar A%', '5: ixrac: sual mətni və variantlar (açar) yoxdur');
  perform tests.ok(r->'truncated' = '[]'::jsonb, '5: ixrac: heç bir bölmə kəsilməyib');
  perform tests.ok(not exists (select 1 from public.profiles p where p.id <> d and position(p.id::text in r::text) > 0), '5: ixrac: başqa istifadəçinin UUID-si yoxdur');
  -- Həcm sərhədi: 2001 çat mesajı → 2000 (ən yenidən), live_chat truncated.
  insert into public.live_chat (session_id, user_id, body, created_at)
  select pg_temp.v('sess')::uuid, d, '[DEMO] kütləvi ' || i, now() - make_interval(secs => 3000 - i) from generate_series(1, 2001) i;
  r := public.export_my_data(d);
  perform tests.ok(jsonb_array_length(r->'live_chat') = 2000 and r->'truncated' = '["live_chat"]'::jsonb, '5: ixrac: bölmə 2000 sətirlə kəsilir, truncated göstərir');
  perform tests.ok(r->'live_chat'->0->>'body' = '[DEMO] Dənizin çat mesajı' and r->'live_chat'->1->>'body' = '[DEMO] kütləvi 2001', '5: ixrac: ən yenidən köhnəyə');
  delete from public.live_chat where body like '[DEMO] kütləvi %';
end $$;

-- ============ 2–3. Silmə və ümumi skan ============
do $$
declare d uuid := pg_temp.u('d0'); e uuid := pg_temp.u('e1'); r jsonb; needles text[]; bad text; nd bigint := pg_temp.no('d0');
begin
  r := public.prepare_account_deletion(d);
  perform tests.ok((r->>'ok')::boolean, 'silmə: prepare ok (ikinci admin var)');
  delete from auth.users where id = d;
  -- Gecikmiş LiveKit webhook-u (Edge D-ni otaqdan çıxarandan sonra): silinmiş istifadəçinin UUID-si saxlanmır.
  perform public.live_webhook_event('ev-32-left', 'participant_left', 'room-32', d, now());
  perform tests.ok((select payload->'identity' = 'null'::jsonb from public.live_events where event_id = 'ev-32-left'), '2: gecikmiş webhook: identity null');
  perform tests.ok((select not (payload ? 'identity') or payload->'identity' = 'null'::jsonb from public.live_events where event_id = 'ev-32-join'),
                   '2: live_events: silinmiş istifadəçinin identity-si təmizləndi');
  -- Audit: kind/tarix qalır, sərbəst mətn markerlə əvəz olunur.
  perform tests.ok((select count(*) from public.audit_events where kind = 'admin_suspended' and student_id is null and detail->>'reason' = '[silinib]'
                      and detail->>'by' = e::text) = 1, '2: D haqqında admin_suspended: səbəb [silinib], kind və tarix qalır, dayandıran admin qalır');
  perform tests.ok((select count(*) from public.audit_events where kind = 'client_error' and student_id is null and detail->>'context' = '[silinib]') = 1,
                   '2: D haqqında client_* konteksti [silinib]');
  perform tests.ok((select count(*) from public.audit_events where kind = 'device_replaced' and student_id is null and detail->>'device' = '[silinib]') >= 1,
                   '2: D-nin device_replaced auditində cihaz ID-si [silinib]');
  perform tests.ok((select detail->'by' = 'null'::jsonb and detail->>'reason' = '[DEMO] qayda pozuntusu' from public.audit_events
                     where kind = 'admin_suspended' and student_id = pg_temp.u('a1')), '3: D-nin admin əməli: detail.by null (hash ilə bağlantı yoxdur), S1 haqqında səbəb qalır');
  perform tests.ok((select detail->'by' = 'null'::jsonb from public.audit_events where kind = 'live_banned' and student_id = pg_temp.u('c1')), '3: live_banned detail.by null');
  -- Şikayət qeydi (note) təmizlənir, şikayət özü anonim qalır.
  perform tests.ok((select count(*) from public.content_reports where reporter_id is null and target_id = pg_temp.v('cx')::bigint and note is null) = 1,
                   '3: D-nin şikayəti: reporter_id null, qeyd (telefon ola bilər) silindi');
  perform tests.ok(not exists (select 1 from public.question_reports where note like '%Dəniz%'), '2: sual xətası bildirişi silindi (kaskad)');
  perform tests.ok((select redeemed_by is null from public.access_codes where code_hash = repeat('c', 64)), '2: access_codes.redeemed_by null');
  -- Ümumi skan.
  needles := array[d::text, 'Dəniz Silinən', 'Silinən', 'DƏNİZ SİLİNƏN', 'deniz.sil', 'deniz.kohne', 'u32d0@test.az', 'device-32-deniz', 'device-32-kohne',
                   '000 00 00', 'Dənizin',
                   encode(extensions.digest('deniz.sil', 'sha256'), 'hex'), encode(extensions.digest('deniz.kohne', 'sha256'), 'hex'),
                   -- saxlanması sənədləşdirilmiş izlər (icazə siyahısı aşağıda):
                   encode(extensions.digest(d::text, 'sha256'), 'hex'), public._name_hash('deniz.sil'), public._name_hash('deniz.kohne')];
  select string_agg(s.tbl || '.' || s.col || ' ∋ ' || s.needle || ' ×' || s.n, '; ') into bad
    from pg_temp.scan(needles, nd) s
   where not ((s.tbl, s.col, s.needle) in (('public.audit_events', 'detail', encode(extensions.digest(d::text, 'sha256'), 'hex')),
                                           ('public.username_released', 'name_hash', public._name_hash('deniz.sil')),
                                           ('public.username_released', 'name_hash', public._name_hash('deniz.kohne'))));
  perform tests.ok(bad is null, '2: ümumi skan (bütün mətn/jsonb/uuid sütunları): sənədləşdirilməmiş iz yoxdur' || coalesce(' — TAPILDI: ' || bad, ''));
  -- İcazə siyahısındakı izlər həqiqətən gözlənilən formadadır (sənəd dəqiqdir).
  perform tests.ok((select count(*) from public.audit_events where kind = 'account_deleted' and detail = jsonb_build_object('user_hash', encode(extensions.digest(d::text, 'sha256'), 'hex'))) = 1,
                   '3: account_deleted markeri: yalnız sha256(uuid), başqa sahə yox');
  perform tests.ok((select count(*) from public.username_released where name_hash in (public._name_hash('deniz.sil'), public._name_hash('deniz.kohne'))) = 2
                   and public._name_hash('deniz.sil') <> encode(extensions.digest('deniz.sil', 'sha256'), 'hex'),
                   '2: istifadəçi adı HMAC (server sirri ilə) saxlanır, açıq sha256 yox');
  perform tests.ok(public._username_check('deniz.sil', pg_temp.u('c1')) = 'username_reserved' and public._username_check('deniz.kohne', pg_temp.u('c1')) = 'username_reserved',
                   '2: silinmiş adı 30 gün heç kim götürə bilmir (HMAC ilə)');
  -- Skanın özü işləyir: silinməmiş istifadəçinin UUID-si və adı tapılır (yalançı mənfi yoxdur).
  perform tests.ok(exists (select 1 from pg_temp.scan(array[pg_temp.u('f1')::text, 'Fərid Dost'], pg_temp.no('f1')) s where s.tbl = 'public.profiles'),
                   '2: skanın özünün yoxlanması: mövcud istifadəçi tapılır');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
