-- S1–S2 rəyinin düzəlişləri (migrasiya 20261209000004_review_s1s2): adda görünməz/idarə simvolları, qarışıq əlifba,
-- oxşar hərflərlə (kiril/yunan, leet) rəsmi söz təqlidi, istifadəçi adı yoxlamasının limiti (mövcudluq oracle-ı),
-- finish_session: boş sessiya tests_finished artırmır, milestones yalnız bu sessiyanın öz hadisələri.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000023a1', 'a23@test.az', '{"display_name":"Aysel Məmmədova"}'),
  ('00000000-0000-0000-0000-0000000023a2', 'b23@test.az', '{"display_name":"İkinci Tələbə"}'),
  ('00000000-0000-0000-0000-0000000023c1', 't23@test.az', '{"display_name":"Müəllim"}');
update public.profiles set role = 'teacher' where id = '00000000-0000-0000-0000-0000000023c1';
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000023%';
create function pg_temp.rl() returns void language sql as $$ delete from public.public_rate_hits; delete from public.public_rate_days; $$;
-- Rəy S3–S4 (M4): ad yoxlaması cəhdləri də limitlidir (name_try, dəqiqədə 10); burada hər çağırışdan əvvəl sıfırlanır,
-- limitin özü 29_review_s3s4-də yoxlanır.
create function pg_temp.name(p_user uuid, p text) returns text language plpgsql as $$
begin
  perform pg_temp.rl();
  return coalesce(public.settings_profile(p_user, p, false, null)->>'error', 'ok');
end $$;

-- ============ 1. Ad: görünməz simvol, bidi, oxşar hərf, qarışıq əlifba ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000023a1'; t uuid := '00000000-0000-0000-0000-0000000023c1'; v text;
begin
  perform pg_temp.rl();
  -- Rəydə təkrarlanan iki yan keçid: sıfır enli boşluq və kiril "а".
  perform tests.ok(pg_temp.name(a, U&'Kar\200Byeram Accademy') = 'bad_displayName', 'ad: sıfır enli boşluq (U+200B) rədd');
  perform tests.ok(pg_temp.name(a, U&'K\0430ryeram Accademy') = 'name_reserved', 'ad: kiril "а" ilə "Karyeram" → name_reserved (oxşar hərf latına çevrilir)');
  perform tests.ok(pg_temp.name(a, U&'\0410dmin Əliyev') = 'name_reserved', 'ad: kiril "А" ilə "Admin" → name_reserved');
  perform tests.ok(pg_temp.name(a, U&'\039Coderator Aysel') = 'bad_displayName', 'ad: yunan "Μ" ilə "Moderator" → rədd (Rəy S3–S4: ad icazə siyahısı ilədir, yunan əlifbası yoxdur)');
  perform tests.ok(pg_temp.name(a, U&'Aysel \202Elevomməm') = 'bad_displayName', 'ad: bidi override (U+202E) rədd');
  perform tests.ok(pg_temp.name(a, U&'Aysel\2066 M\2069') = 'bad_displayName', 'ad: bidi izolə (U+2066/2069) rədd');
  perform tests.ok(pg_temp.name(a, U&'Aysel\0007 M') = 'bad_displayName', 'ad: idarə simvolu (Cc) rədd');
  perform tests.ok(pg_temp.name(a, U&'Aysel \E000 M') = 'bad_displayName', 'ad: şəxsi istifadə sahəsi rədd');
  perform tests.ok(pg_temp.name(a, U&'Aysel\FEFF Məmmədova') = 'bad_displayName', 'ad: BOM/ZWNBSP rədd');
  perform tests.ok(pg_temp.name(a, 'Kar yeram Aysel') = 'name_reserved', 'ad: qısa hissəyə bölünmüş söz (boşluq) tutulur');
  perform tests.ok(pg_temp.name(a, 'K.a.r.y.e.r.a.m') = 'name_reserved', 'ad: nöqtələrlə bölünmüş söz tutulur');
  perform tests.ok(pg_temp.name(a, 'Adm1n Aysel') = 'name_reserved', 'ad: leet (1 → i) tutulur');
  perform tests.ok(pg_temp.name(a, 'Kariyeram Dəstək') = 'name_reserved', 'ad: "kariyeram" və "dəstək" tutulur');
  perform tests.ok(pg_temp.name(a, U&'Ays\0435l Məmmədova') = 'name_mixed_script', 'ad: latın + kiril qarışıq → name_mixed_script');
  -- Qanuni adlar keçir (Azərbaycan hərfləri saxlanır).
  perform pg_temp.rl();
  foreach v in array array['Gülşən Çələbiyeva-Ağayeva', 'Rəsmiyyə Əliyeva', 'Mustafa İsmayılov', 'Fərhad Minayev', 'Ülvi Şükürov',
                           'Xədicə Öztürk', 'Nərmin Qasımlı', 'Айсель Мамедова'] loop
    perform pg_temp.rl();  -- ad limiti: dəqiqədə 3, gündə 5
    perform tests.ok(pg_temp.name(a, v) = 'ok', 'ad: qanuni ad keçir: ' || v);
    perform tests.ok((select display_name from public.profiles where id = a) = v, 'ad: hərflər olduğu kimi saxlanır: ' || v);
  end loop;
  -- Müəllimə rəsmi söz icazəlidir, amma görünməz simvol yox.
  perform tests.ok(pg_temp.name(t, 'Karyeram Müəllimi') = 'ok', 'ad: müəllim rəsmi söz işlədə bilər');
  perform tests.ok(pg_temp.name(t, U&'Kar\200Dyeram') = 'bad_displayName', 'ad: müəllimə də görünməz simvol olmaz');
  -- Razılıq ekranı (account/consent) da eyni yoxlamadan keçir.
  perform tests.ok(public.accept_consents(a, array['terms'], U&'Kar\200Byeram')->>'error' = 'bad_name', 'razılıq: görünməz simvollu ad rədd (bad_name)');
  perform tests.ok(public.accept_consents(a, array['terms'], U&'\0410dmin')->>'error' = 'name_reserved', 'razılıq: oxşar hərfli rəsmi söz rədd');
  perform tests.ok(public.accept_consents(a, array['terms'], 'Aysel Məmmədova')->>'error' is null, 'razılıq: qanuni ad keçir');
end $$;
-- Qeydiyyat (user_metadata klientdən gəlir): uyğunsuz ad saxlanmır, boş qalır ("Tələbə N").
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000023d1', 'd23@test.az', '{"display_name":"Admin Karyeram"}'),
  ('00000000-0000-0000-0000-0000000023d2', 'e23@test.az', jsonb_build_object('display_name', U&'Ays\200Bel')),
  ('00000000-0000-0000-0000-0000000023d3', 'f23@test.az', '{"display_name":"Ləman Həsənli"}');
do $$
begin
  perform tests.ok((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000023d1') = '', 'qeydiyyat: rəsmi söz saxlanmır');
  perform tests.ok((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000023d2') = '', 'qeydiyyat: görünməz simvollu ad saxlanmır');
  perform tests.ok((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000023d3') = 'Ləman Həsənli', 'qeydiyyat: qanuni ad saxlanır');
end $$;

-- ============ 2. İstifadəçi adı: oxşar və leet formalar, qanuni adlar ============
do $$
declare v text;
begin
  foreach v in array array['kariyeram', 'k4ryeram', 'adm1n', 'rnoderator', 'teacher1', 'muellim.ali', 'suppport', 'staff.az', 'dest3k',
                           'offic1al', 'karyeram.az', 'ka.ryeram', 'k.a.r.y.e.r.a.m', 'mue11im', 'accademy1', 'academy.x'] loop
    perform tests.ok(public._username_check(v) = 'username_reserved', 'istifadəçi adı: "' || v || '" → username_reserved');
  end loop;
  foreach v in array array['aysel', 'leman', 'gunay', 'resad', 'sebine', 'elcin', 'nermin', 'tural', 'orxan', 'xedice', 'kamran', 'ferid',
                           'medine', 'ilkin', 'sahin', 'cingiz', 'ulvi', 'mustafa', 'rasmiyya', 'resmiyye', 'ferhad.minayev', 'elmira',
                           'samir', 'nurlan', 'arnold', 'destegul', 'aysel1995', 'murad_m', 'zaur.88'] loop
    perform tests.ok(public._username_check(v) is null, 'istifadəçi adı: adi ad keçir: ' || v);
  end loop;
end $$;

-- ============ 3. İstifadəçi adı cəhdlərinin limiti (mövcudluq oracle-ı) ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000023a1'; b uuid := '00000000-0000-0000-0000-0000000023a2'; i int; k text;
begin
  perform pg_temp.rl();
  update public.profiles set username = 'tutulub.ad' where id = b;
  for i in 1..10 loop
    perform tests.ok(public.settings_profile(a, null, true, 'tutulub.ad')->>'error' = 'username_taken', 'oracle: ' || i || '-ci cəhd cavablanır');
  end loop;
  perform tests.ok(public.settings_profile(a, null, true, 'tutulub.ad')->>'error' = 'rate_limited', 'oracle: dəqiqədə 11-ci cəhd → rate_limited');
  perform tests.ok(public.settings_profile(a, null, true, 'basqa.ad')->>'error' = 'rate_limited', 'oracle: limit uğurlu ola biləcək cəhdə də aiddir');
  perform tests.ok(public.settings_profile(a, 'Aysel Məmmədova', false, null)->>'error' is null, 'oracle: ad dəyişməsi bu limitə tabe deyil');
  perform tests.ok(public.settings_profile(a, null, true, null)->>'error' is null, 'oracle: istifadəçi adını silmək limitə sayılmır');
  -- Gündə 50.
  perform pg_temp.rl();
  k := encode(extensions.digest(a::text || ':uname', 'sha256'), 'hex');
  perform public.public_rate_take(k, 100, 100, 100000000);
  update public.public_rate_hits set day_hits = 50, min_hits = 0 where key = k;
  perform tests.ok(public.settings_profile(a, null, true, 'yeni.ad')->>'error' = 'rate_limited', 'oracle: gündə 50 cəhddən sonra → rate_limited');
end $$;

-- ============ 4. finish_session: boş sessiya sayılmır; milestones yalnız bu sessiyanınkı ============
insert into public.subjects (id, name, sort) values ('f23', 'Rəy fənni', 923);
insert into public.topics (id, subject_id, name, sort, free) values ('23000000-0000-0000-0000-000000000001', 'f23', 'Rəy mövzusu', 1, true);
insert into public.questions (id, topic_id, stem, options, answer_index, explanation, status)
select md5('f23q' || i)::uuid, '23000000-0000-0000-0000-000000000001', '[DEMO] Sual ' || i, '["A","B","C","D"]'::jsonb, 0, 'İzah', 'published'
from generate_series(1, 5) i;
update public.app_config set free_access = true;
do $$
declare a uuid := '00000000-0000-0000-0000-0000000023a2'; d text := 'device-23-BBBB'; s uuid; s2 uuid; r jsonb; q jsonb; n0 int; e_old bigint; e_now bigint;
begin
  perform public.claim_device(a, d);
  -- Boş sessiya: bitir, amma tests_finished artmır.
  s := (public.create_session(a, d, 'topic', 'f23', array(select md5('f23q' || i)::uuid from generate_series(1, 5) i), 5)->>'session_id')::uuid;
  n0 := coalesce((select tests_finished from public.user_stats where user_id = a), 0);
  r := public.finish_session(a, s);
  perform tests.ok(r->>'error' is null and coalesce((select tests_finished from public.user_stats where user_id = a), 0) = n0,
                   'finish: cavabsız sessiya tests_finished artırmır');
  -- Cavablı sessiya: +1. Başqa sessiyanın (köhnə vaxtlı) hadisəsi cavabda yoxdur; bu sessiyanın tranzaksiyasında yaranan var.
  s2 := (public.create_session(a, d, 'topic', 'f23', array(select md5('f23q' || i)::uuid from generate_series(1, 5) i), 5)->>'session_id')::uuid;
  update public.test_sessions set started_at = now() - interval '10 minutes' where id = s2;
  q := public.next_question(a, d, s2);
  perform public.submit_answer(a, d, s2, (q->>'question_id')::uuid, 0::smallint, 1000);
  insert into public.feed_events (user_id, kind, scope, level, payload, created_at)
  values (a, 'streak', '', 7, '{"days":7}', now() - interval '1 minute') returning id into e_old;
  insert into public.feed_events (user_id, kind, scope, level, payload) values (a, 'solved', '', 50, '{"total":50}') returning id into e_now;
  r := public.finish_session(a, s2);
  perform tests.ok((select tests_finished from public.user_stats where user_id = a) = n0 + 1, 'finish: cavablı sessiya tests_finished +1');
  perform tests.ok(not (r->'milestones' @> jsonb_build_array(jsonb_build_object('id', e_old))), 'finish: sessiya vaxt aralığındakı başqa hadisə qaytarılmır');
  perform tests.ok(r->'milestones' @> jsonb_build_array(jsonb_build_object('id', e_now)), 'finish: bu sessiyanın cavab tranzaksiyasında yaranan hadisə qaytarılır');
  r := public.finish_session(a, s2);
  perform tests.ok((r->>'already')::boolean and r->'milestones' @> jsonb_build_array(jsonb_build_object('id', e_now))
                   and not (r->'milestones' @> jsonb_build_array(jsonb_build_object('id', e_old))), 'finish: təkrar çağırış eyni dəsti qaytarır');
  perform tests.ok((select tests_finished from public.user_stats where user_id = a) = n0 + 1, 'finish: təkrar çağırış sayğacı artırmır');
end $$;

-- ============ 5. İcazələr ============
do $$
declare f text;
begin
  foreach f in array array['public._bad_chars(text)', 'public._reserved_skeleton(text)', 'public._display_name_check(uuid,text)',
                           'public._finish_milestones(uuid,uuid,timestamptz)'] loop
    perform tests.ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
                     and has_function_privilege('service_role', f, 'execute'), f || ': yalnız service_role');
  end loop;
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
