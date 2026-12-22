-- "14 açıq" yoxlaması (migrasiya 20261222000010_fourteen_holes; docs/SECURITY.md "14 açıq"). Hər blok bir hücum cəhdidir:
--   1. /admin: hər staff_* və admin_* RPC tələbə və mövcud olmayan istifadəçi üçün `forbidden` (kataloqdan: yeni RPC də düşür).
--   2. Linkdəki ID: başqasının test sessiyası, kartı, gündəliyi, abunəsi (RPC və birbaşa REST/RLS).
--   4–7. Mənfi/çox böyük say, eyni cavabın və eyni kodun təkrarı, seriya qoruyucusu.
--   8. Qeydiyyatda admin olmaq: metadata, birbaşa UPDATE/INSERT.
--   Kataloq: public sxemində klientə açıq funksiya, yazma icazəsi, RLS-siz cədvəl, SELECT-dən başqa siyasət yoxdur;
--   RLS köməkçiləri `private` sxemindədir; question_views-in əsas açarı var.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;

create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000050' || c)::uuid $$;
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.u('a1'), 'a50@test.az', '{"display_name":"Tələbə Qurban"}'),
  (pg_temp.u('b1'), 'b50@test.az', '{"display_name":"Tələbə Hücumçu"}'),
  (pg_temp.u('c1'), 'c50@test.az', '{"display_name":"Müəllim Əlli"}'),
  -- Hücum: qeydiyyat metadatasında rol və daxili sahələr.
  (pg_temp.u('e1'), 'e50@test.az', '{"display_name":"Saxta Admin","role":"admin","student_no":1,"onboarded_at":"2020-01-01","daily_question_limit":999999,"app_metadata":{"role":"admin"}}');
update public.profiles set role = 'teacher' where id = pg_temp.u('c1');
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000050%';
insert into public.subjects (id, name) values ('s50', 'Fənn 50');
insert into public.topics (id, subject_id, name, free) values ('50000000-0000-0000-0000-000000000001', 's50', 'Mövzu 50', true);
insert into public.questions (id, topic_id, stem, options, answer_index, explanation, status)
select md5('q50' || i)::uuid, '50000000-0000-0000-0000-000000000001', '[DEMO] Sual 50-' || i, '["A","B","C","D"]'::jsonb, 0, 'İzah', 'published'
from generate_series(1, 4) i;

create function pg_temp.claims(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
end $$;
-- Rol üçün ifadə icazə xətası (42501) verirmi.
create function pg_temp.denied(p_role text, p_user uuid, p_sql text) returns boolean language plpgsql as $$
begin
  perform pg_temp.claims(p_user);
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
  exception when insufficient_privilege then
    reset role;
    return true;
  end;
  reset role;
  return false;
end $$;
-- authenticated rolu ilə (RLS) sətir sayı; cədvəl ümumiyyətlə bağlıdırsa (42501) -1.
create function pg_temp.seen(p_user uuid, p_from text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.claims(p_user);
  set local role authenticated;
  begin
    execute 'select count(*) from ' || p_from into n;
  exception when insufficient_privilege then
    n := -1;
  end;
  reset role;
  return n;
end $$;

-- ============ Kataloq: klient səthi ============
do $$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
  perform tests.ok(v is null, '50 kataloq: public sxemində klientin (anon, authenticated) çağıra bildiyi funksiya yoxdur ' || coalesce(v, ''));
  select string_agg(p.proname, ', ') into v from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like '\_my\_%' or p.proname = '_staff_aal_ok');
  perform tests.ok(v is null, '50 kataloq: RLS köməkçiləri public sxemində qalmayıb ' || coalesce(v, ''));
  perform tests.ok((select count(*) from pg_proc p where p.pronamespace = 'private'::regnamespace and p.prosecdef
                     and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
                     and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')) = 7,
                   '50 kataloq: private sxemində 7 köməkçi (SECURITY DEFINER, sabit search_path, yalnız authenticated)');
  perform tests.ok(not has_schema_privilege('anon', 'private', 'usage'), '50 kataloq: anon private sxemini görmür');

  select string_agg(c.relname, ', ') into v from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity;
  perform tests.ok(v is null, '50 kataloq: public sxemində RLS-siz cədvəl yoxdur ' || coalesce(v, ''));
  select string_agg(c.relname, ', ') into v from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm');
  perform tests.ok(v is null, '50 kataloq: public sxemində görünüş (RLS-dən yan keçə bilən) yoxdur ' || coalesce(v, ''));
  select string_agg(distinct g.table_name || ':' || g.grantee || ':' || g.privilege_type, ', ') into v from information_schema.role_table_grants g
   where g.table_schema = 'public' and g.grantee in ('anon', 'authenticated', 'PUBLIC') and g.privilege_type <> 'SELECT';
  perform tests.ok(v is null, '50 kataloq: klientin heç bir cədvəldə yazma icazəsi yoxdur ' || coalesce(v, ''));
  select string_agg(distinct g.table_name || '.' || g.column_name || ':' || g.privilege_type, ', ') into v from information_schema.column_privileges g
   where g.table_schema = 'public' and g.grantee in ('anon', 'authenticated', 'PUBLIC') and g.privilege_type <> 'SELECT';
  perform tests.ok(v is null, '50 kataloq: sütun səviyyəsində də yazma icazəsi yoxdur ' || coalesce(v, ''));
  select string_agg(tablename || '.' || policyname, ', ') into v from pg_policies where schemaname = 'public' and cmd <> 'SELECT';
  perform tests.ok(v is null, '50 kataloq: SELECT-dən başqa RLS siyasəti yoxdur ' || coalesce(v, ''));
  select string_agg(tablename || '.' || policyname, ', ') into v from pg_policies
   where schemaname = 'public' and 'anon' = any (roles) and tablename not in ('app_config', 'legal_documents');
  perform tests.ok(v is null, '50 kataloq: anon yalnız app_config və legal_documents oxuyur ' || coalesce(v, ''));
  -- Cavab açarı və sual mətni: tələbə üçün icazə verən siyasət yalnız müəllim qoludur.
  perform tests.ok((select count(*) from pg_policies where schemaname = 'public' and tablename = 'questions' and permissive = 'PERMISSIVE') = 1
                   and (select qual ~ '_my_is_staff' from pg_policies where schemaname = 'public' and tablename = 'questions' and permissive = 'PERMISSIVE'),
                   '50 kataloq: questions-da yeganə icazə verən siyasət müəllim qoludur');

  perform tests.ok(exists (select 1 from pg_constraint where conrelid = 'public.question_views'::regclass and contype = 'p'),
                   '50 kataloq: question_views-in əsas açarı var');
  select string_agg(c.relname, ', ') into v from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
     and not exists (select 1 from pg_constraint k where k.conrelid = c.oid and k.contype = 'p');
  perform tests.ok(v is null, '50 kataloq: əsas açarsız cədvəl yoxdur ' || coalesce(v, ''));
  select string_agg(c.relname, ', ') into v from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
     and (has_sequence_privilege('anon', c.oid, 'usage') or has_sequence_privilege('authenticated', c.oid, 'usage'));
  perform tests.ok(v is null, '50 kataloq: ardıcıllıqlar klientə bağlıdır ' || coalesce(v, ''));
end $$;

-- ============ 1. /admin: hər staff_* və admin_* RPC ============
do $$
declare r record; v jsonb; n int := 0; actors uuid[] := array[pg_temp.u('b1'), '00000000-0000-0000-0000-00000000dead'::uuid];
        a uuid; v_sql text;
begin
  for r in
    select p.oid, p.proname, p.proargtypes::oid[] as args from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname ~ '^(staff|admin)_' and p.prorettype = 'jsonb'::regtype
     order by p.proname
  loop
    -- Birinci arqument aktordur (uuid), qalanları NULL: icazə yoxlaması giriş yoxlamasından ƏVVƏL gəlməlidir.
    perform tests.ok(r.args[0] = 'uuid'::regtype, '50 /admin: ' || r.proname || ' birinci arqumenti aktordur (uuid)');
    select format('select public.%I($1%s)', r.proname, coalesce(string_agg(format(', null::%s', t::regtype), '' order by ord), ''))
      into v_sql from unnest(r.args[1:]) with ordinality as x (t, ord);
    foreach a in array actors loop
      execute v_sql into v using a;
      perform tests.ok(v->>'error' = 'forbidden', '50 /admin: ' || r.proname || ' kənar aktor üçün forbidden (' || coalesce(v::text, 'null') || ')');
    end loop;
    n := n + 1;
  end loop;
  perform tests.ok(n >= 19, '50 /admin: ' || n || ' staff/admin RPC yoxlandı');
  -- Cədvəl qaytaran köhnə kod generatoru xəta atır.
  begin
    perform public.create_codes(pg_temp.u('b1'), 's50', 1, 30);
    perform tests.ok(false, '50 /admin: create_codes tələbə üçün rədd olunmalı idi');
  exception when insufficient_privilege then
    perform tests.ok(true, '50 /admin: create_codes tələbə üçün 42501');
  end;
  perform tests.ok(not public.is_staff(pg_temp.u('b1')) and not public.is_admin(pg_temp.u('c1')) and public.is_staff(pg_temp.u('c1')),
                   '50 /admin: tələbə staff deyil, müəllim admin deyil');
  -- Müəllim admin əməliyyatı edə bilmir.
  perform tests.ok(public.admin_set_role(pg_temp.u('c1'), pg_temp.u('b1'), 'teacher')->>'error' = 'forbidden'
                   and public.admin_set_config(pg_temp.u('c1'), null, true, null)->>'error' = 'forbidden',
                   '50 /admin: müəllim rol verə və texniki iş rejimini aça bilmir');
  perform tests.ok((select role from public.profiles where id = pg_temp.u('b1')) = 'student' and not (select maintenance from public.app_config where id),
                   '50 /admin: rədd olunan cəhdlərdən sonra heç nə dəyişməyib');
end $$;

-- ============ 8. Qeydiyyatda admin olmaq ============
do $$
declare e uuid := pg_temp.u('e1'); b uuid := pg_temp.u('b1'); pr public.profiles;
begin
  select * into pr from public.profiles where id = e;
  perform tests.ok(pr.role = 'student', '50 rol: metadatadakı role=admin nəzərə alınmır');
  perform tests.ok(pr.student_no <> 1 or not exists (select 1 from public.profiles where student_no = 1 and id <> e),
                   '50 rol: student_no metadatadan götürülmür');
  perform tests.ok(pr.daily_question_limit < 999999 and pr.onboarding_done_at is null,
                   '50 rol: limit və onboarding metadatadan yazılmır');
  perform tests.ok(not public.is_staff(e) and not public.is_admin(e), '50 rol: saxta admin staff/admin deyil');
  -- Birbaşa REST yazıları (authenticated rolu, öz sətri).
  perform tests.ok(pg_temp.denied('authenticated', b, format('update public.profiles set role = ''admin'' where id = %L', b)), '50 rol: profiles.role UPDATE → 42501');
  perform tests.ok(pg_temp.denied('authenticated', b, format('update public.profiles set onboarded_at = now(), daily_question_limit = 100000 where id = %L', b)),
                   '50 rol: onboarded_at/limit UPDATE → 42501 (student_no identity-dir: yalnız DEFAULT)');
  perform tests.ok(pg_temp.denied('authenticated', b, format('update public.profiles set suspended_until = null where id = %L', b)), '50 rol: dayandırmanı özü götürə bilmir');
  perform tests.ok(pg_temp.denied('authenticated', b, format('insert into public.enrollments (student_id, subject_id, access_until) values (%L, ''s50'', now() + interval ''10 years'')', b)),
                   '50 paket: enrollments INSERT → 42501');
  perform tests.ok(pg_temp.denied('authenticated', b, format('insert into public.user_stats (user_id, streak_current, correct_total) values (%L, 999, 99999)', b)),
                   '50 statistika: user_stats INSERT → 42501');
  perform tests.ok(pg_temp.denied('authenticated', b, 'update public.user_stats set streak_current = 999'), '50 statistika: user_stats UPDATE → 42501');
  perform tests.ok(pg_temp.denied('authenticated', b, 'update public.app_config set free_access = true, maintenance = true'), '50 konfiqurasiya: app_config UPDATE → 42501');
  perform tests.ok(pg_temp.denied('authenticated', b, 'delete from public.audit_events'), '50 audit: DELETE → 42501');
  perform tests.ok(pg_temp.denied('anon', null, 'insert into public.profiles (id, role) values (gen_random_uuid(), ''admin'')'), '50 rol: anon profiles INSERT → 42501');
  perform tests.ok(pg_temp.denied('authenticated', b, format('select public.admin_set_role(%L, %L, ''teacher'')', b, b)), '50 rol: admin_set_role birbaşa RPC → 42501');
  perform tests.ok(pg_temp.denied('authenticated', b, format('select public.redeem_code(%L, ''AAAA-BBBB-CCCC'')', b)), '50 paket: redeem_code birbaşa RPC → 42501');
  perform tests.ok(pg_temp.denied('authenticated', b, format('select public.streak_freeze_earn(%L)', b)), '50 seriya: streak_freeze_earn birbaşa RPC → 42501');
end $$;

-- ============ 2. Linkdəki ID (IDOR) + 4–7. təkrar və hədlər ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('b1'); c uuid := pg_temp.u('c1');
        da text := 'device-50-AAAA'; db text := 'device-50-BBBB';
        ids uuid[] := array[md5('q501')::uuid, md5('q502')::uuid, md5('q503')::uuid];
        r jsonb; s uuid; q uuid; v_stats public.user_stats; v_code text; v_until timestamptz; v_cursor int;
begin
  perform public.claim_device(a, da);
  perform public.claim_device(b, db);
  -- Ölçü: boş, təkrarlı, 201 sual, bank xaricində ID.
  perform tests.ok(public.create_session(a, da, 'topic', 's50', '{}', 1)->>'error' = 'bad_size', '50 ölçü: boş test rədd');
  perform tests.ok(public.create_session(a, da, 'topic', 's50', array[ids[1], ids[1]], 1)->>'error' = 'duplicate_questions', '50 ölçü: təkrarlanan sual rədd');
  perform tests.ok(public.create_session(a, da, 'topic', 's50', array(select gen_random_uuid() from generate_series(1, 201)), 1)->>'error' = 'bad_size', '50 ölçü: 201 sual rədd');
  perform tests.ok(public.create_session(a, da, 'topic', 's50', array[gen_random_uuid()], 1)->>'error' = 'invalid_questions', '50 ölçü: bankda olmayan ID rədd');
  -- Başqasının cihazı ilə: cihaz tələbəyə bağlıdır.
  perform tests.ok(public.create_session(b, da, 'topic', 's50', ids, 1)->>'error' = 'device_not_active', '50 IDOR: başqasının cihaz ID-si işləmir');

  r := public.create_session(a, da, 'topic', 's50', ids, 7);
  s := (r->>'session_id')::uuid;
  r := public.next_question(a, da, s);
  q := (r->>'question_id')::uuid;
  perform tests.ok(not (r ? 'answer_index') and not (r ? 'correct') and not (r ? 'explanation') and r::text !~ 'answer_index|correct_display',
                   '50 açar: next_question cavab açarını qaytarmır');

  -- B, A-nın sessiya ID-sini bilir.
  perform tests.ok(public.next_question(b, db, s)->>'error' = 'not_found', '50 IDOR: başqasının sessiyasından sual → not_found');
  perform tests.ok(public.submit_answer(b, db, s, q, 0::smallint, 5000)->>'error' = 'not_found', '50 IDOR: başqasının sessiyasına cavab → not_found');
  perform tests.ok(public.finish_session(b, s)->>'error' = 'not_found', '50 IDOR: başqasının sessiyasını bitirmək → not_found');
  perform tests.ok(public.session_review(b, s)->>'error' = 'not_found', '50 IDOR: başqasının nəticəsinə baxış → not_found');
  perform tests.ok((select state = 'active' and cursor = 0 from public.test_sessions where id = s), '50 IDOR: cəhdlər sessiyanı dəyişməyib');
  perform tests.ok(public.report_question(b, q, 'typo')->>'error' = 'not_found', '50 IDOR: görmədiyi suala şikayət → not_found');

  -- Seçim hədləri və təkrar cavab.
  perform tests.ok(public.submit_answer(a, da, s, q, (-1)::smallint, 5000)->>'error' = 'bad_choice'
                   and public.submit_answer(a, da, s, q, 99::smallint, 5000)->>'error' = 'bad_choice', '50 hədd: mənfi və çox böyük variant rədd');
  perform tests.ok(public.submit_answer(a, da, s, ids[3], 0::smallint, 5000)->>'error' = 'out_of_order', '50 hədd: növbədən kənar sual rədd');
  r := public.submit_answer(a, da, s, q, 0::smallint, -999999);
  perform tests.ok((r->>'accepted')::boolean, '50 cavab qəbul olundu');
  perform tests.ok((select ms = 0 and server_ms between 0 and 3600000 from public.answers where session_id = s and question_id = q),
                   '50 vaxt: mənfi klient vaxtı 0-a kəsilir, server vaxtı ayrıca ölçülür');
  select * into v_stats from public.user_stats where user_id = a;
  select cursor into v_cursor from public.test_sessions where id = s;
  -- Eyni cavabın təkrar göndərilməsi (replay): 5 dəfə.
  for i in 1..5 loop
    perform tests.ok(public.submit_answer(a, da, s, q, 0::smallint, 5000)->>'error' = 'out_of_order', '50 təkrar: eyni cavab ' || i || '-ci dəfə rədd');
  end loop;
  perform tests.ok((select count(*) from public.answers where session_id = s) = 1 and (select cursor from public.test_sessions where id = s) = v_cursor
                   and (select (answered_total, correct_total, study_ms) = (v_stats.answered_total, v_stats.correct_total, v_stats.study_ms) from public.user_stats where user_id = a),
                   '50 təkrar: cavab, kursor və statistika dəyişməyib');
  -- Görülməmiş suala cavab (next_question çağırmadan).
  perform tests.ok(public.submit_answer(a, da, s, (select question_ids[2] from public.test_sessions where id = s), 0::smallint, 5000)->>'error' = 'not_viewed',
                   '50 hədd: verilməmiş suala cavab rədd');

  -- Bitirmə təkrarı: statistika və gündəlik bir dəfə.
  r := public.finish_session(a, s);
  perform tests.ok(not (r ? 'already'), '50 bitirmə: birinci çağırış');
  select * into v_stats from public.user_stats where user_id = a;
  for i in 1..3 loop r := public.finish_session(a, s); end loop;
  perform tests.ok((r->>'already')::boolean and (select tests_finished = v_stats.tests_finished from public.user_stats where user_id = a)
                   and (select count(*) from public.diary_entries where student_id = a and payload->>'session_id' = s::text) = 1,
                   '50 bitirmə: təkrar çağırış statistikanı və gündəliyi artırmır');
  perform tests.ok(public.submit_answer(a, da, s, q, 0::smallint, 5000)->>'error' = 'session_closed', '50 bitmiş sessiyaya cavab rədd');

  -- Birbaşa REST (RLS): B, A-nın sətirlərini görmür; A özününkünü görür.
  perform tests.ok(pg_temp.seen(b, format('public.test_sessions where id = %L', s)) = 0 and pg_temp.seen(a, format('public.test_sessions where id = %L', s)) = 1,
                   '50 RLS: sessiya yalnız sahibinə görünür');
  perform tests.ok(pg_temp.seen(b, format('public.diary_entries where student_id = %L', a)) = 0 and pg_temp.seen(a, format('public.diary_entries where student_id = %L', a)) = 1,
                   '50 RLS: gündəlik yalnız sahibinə görünür');
  perform tests.ok(pg_temp.seen(b, format('public.profiles where id = %L', a)) = 0 and pg_temp.seen(b, 'public.profiles') = 1, '50 RLS: tələbə yalnız öz profilini görür');
  perform tests.ok(pg_temp.seen(b, 'public.consents') = (select count(*) from public.consents where user_id = b), '50 RLS: razılıqlar yalnız özününkü');
  perform tests.ok(pg_temp.seen(b, 'public.questions') = 0 and pg_temp.seen(b, 'public.question_views') = 0 and pg_temp.seen(b, 'public.access_codes') = 0
                   and pg_temp.seen(b, 'public.audit_events') = 0 and pg_temp.seen(b, 'public.devices') = 0 and pg_temp.seen(b, 'public.library_bodies') = 0,
                   '50 RLS: sual bankı, baxışlar, kodlar, audit, cihazlar, konspekt mətni tələbəyə sətir vermir');
  perform tests.ok(pg_temp.seen(b, 'public.answers') = -1 and pg_temp.seen(b, 'public.user_stats') = -1 and pg_temp.seen(b, 'public.lesson_tickets') = -1,
                   '50 RLS: cavablar, statistika və biletlər klientə tam bağlıdır (42501)');
  -- Müəllim aal1 ilə (TOTP-siz) başqasının sətrini və sual bankını görmür (məhdudlaşdırıcı siyasət köçürmədən sonra da işləyir).
  perform tests.ok(pg_temp.seen(c, 'public.questions') = 0 and pg_temp.seen(c, format('public.profiles where id = %L', a)) = 0,
                   '50 RLS: müəllim aal1 sessiyası ilə sual bankını və başqasının profilini oxumur');
  perform set_config('request.jwt.claim.sub', c::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', c, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  perform tests.ok((select count(*) from public.questions) >= 4 and (select count(*) from public.profiles where id = a) = 1,
                   '50 RLS: müəllim aal2 ilə oxuyur (private köməkçilər siyasətdə işləyir)');
  reset role;

  -- Kod: say və gün hədləri, eyni kodun təkrarı.
  perform tests.ok(public.staff_create_codes(c, 's50', 0, 30)->>'error' = 'bad_count' and public.staff_create_codes(c, 's50', -5, 30)->>'error' = 'bad_count'
                   and public.staff_create_codes(c, 's50', 201, 30)->>'error' = 'bad_count' and public.staff_create_codes(c, 's50', 1, -1)->>'error' = 'bad_days'
                   and public.staff_create_codes(c, 's50', 1, 100000)->>'error' = 'bad_days' and public.staff_create_codes(c, 'yoxdur', 1, 30)->>'error' = 'not_found',
                   '50 kod: mənfi, sıfır, çox böyük say və gün rədd');
  v_code := public.staff_create_codes(c, 's50', 1, 30)->'codes'->>0;
  r := public.redeem_code(a, v_code);
  v_until := (r->>'access_until')::timestamptz;
  perform tests.ok(v_until between now() + interval '29 days' and now() + interval '31 days', '50 kod: 30 günlük giriş');
  for i in 1..100 loop r := public.redeem_code(a, v_code); end loop;
  perform tests.ok((r->>'already')::boolean and (select access_until = v_until from public.enrollments where student_id = a and subject_id = 's50'),
                   '50 kod: eyni kodu 100 dəfə işlətmək müddəti uzatmır');
  perform tests.ok(public.redeem_code(b, v_code)->>'error' = 'code_used' and not exists (select 1 from public.enrollments where student_id = b),
                   '50 kod: başqası işlənmiş kodla giriş almır');
  -- Başqasının kodunu ləğv etmək (müəllim deyil).
  perform tests.ok(public.staff_revoke_code(b, (select id from public.access_codes where redeemed_by = a))->>'error' = 'forbidden', '50 IDOR: tələbə kod ləğv edə bilmir');

  -- Seriya qoruyucusu: gündə 1, əldə ən çox 2.
  perform tests.ok((public.streak_freeze_earn(b)->>'freeze_left')::int = 1, '50 seriya: birinci qoruyucu');
  for i in 1..20 loop r := public.streak_freeze_earn(b); end loop;
  perform tests.ok(r->>'error' = 'freeze_today' and (select freeze_left from public.user_stats where user_id = b) = 1, '50 seriya: eyni gün 20 təkrar çağırış artırmır');
  -- Reklam serverdən söndürülüb: video göstərilmir, qoruyucu da verilmir (birbaşa çağırışla da).
  update public.app_config set ads_enabled = false;
  perform tests.ok(public.streak_freeze_earn(a)->>'error' = 'ads_disabled' and coalesce((select freeze_left from public.user_stats where user_id = a), 0) = 0,
                   '50 seriya: reklam söndürülübsə qoruyucu qazanılmır');
  update public.app_config set ads_enabled = true;
  update public.profiles set suspended_until = now() + interval '1 hour' where id = a;
  perform tests.ok(public.streak_freeze_earn(a)->>'error' = 'forbidden', '50 seriya: dayandırılmış hesab qoruyucu qazanmır');
  update public.profiles set suspended_until = null where id = a;
  perform tests.ok(public.streak_freeze_earn('00000000-0000-0000-0000-00000000dead')->>'error' = 'forbidden', '50 seriya: mövcud olmayan istifadəçi üçün sətir yaranmır');
  perform tests.ok((public.streak_freeze_earn(a)->>'freeze_left')::int = 1, '50 seriya: reklam açıq olanda qazanılır');
end $$;

-- ============ 7. İşlənmiş kod: sahibi hesabını silib yenidən qeydiyyatdan keçir ============
do $$
declare c uuid := pg_temp.u('c1'); o uuid := pg_temp.u('d1'); n uuid := pg_temp.u('d2'); v_code text; v_id uuid; r jsonb;
begin
  insert into auth.users (id, email, raw_user_meta_data) values (o, 'kod50@test.az', '{"display_name":"Kod Sahibi"}');
  perform public.accept_consents(o, array['terms', 'privacy', 'age18']);
  v_code := public.staff_create_codes(c, 's50', 1, 30)->'codes'->>0;
  perform tests.ok(public.redeem_code(o, v_code) ? 'access_until', '50 kod/silmə: sahib kodu işlədir');
  select id into v_id from public.access_codes where code_hash = public._hash_code(v_code);
  -- Hesab silinir (Edge: prepare_account_deletion, sonra GoTrue istifadəçini silir → kaskad).
  perform public.prepare_account_deletion(o);
  delete from auth.users where id = o;
  perform tests.ok((select redeemed_by is null and redeemed_at is not null from public.access_codes where id = v_id),
                   '50 kod/silmə: sahib silinəndə redeemed_by null olur, redeemed_at qalır');
  -- Eyni e-poçtla yeni hesab və tamam başqa hesab: kod artıq işləmir.
  insert into auth.users (id, email, raw_user_meta_data) values (n, 'kod50@test.az', '{"display_name":"Kod Sahibi"}');
  perform public.accept_consents(n, array['terms', 'privacy', 'age18']);
  r := public.redeem_code(n, v_code);
  perform tests.ok(r->>'error' = 'code_used', '50 kod/silmə: yenidən qeydiyyatdan keçən eyni kodu işlədə bilmir (' || r::text || ')');
  perform tests.ok(public.redeem_code(pg_temp.u('b1'), v_code)->>'error' = 'code_used', '50 kod/silmə: başqası da işlədə bilmir');
  perform tests.ok(not exists (select 1 from public.enrollments where student_id in (n, pg_temp.u('b1')) and subject_id = 's50'),
                   '50 kod/silmə: giriş verilməyib');
  perform tests.ok((select state from jsonb_to_recordset(public.staff_list_codes(c, 's50')->'codes') as x (id uuid, state text) where x.id = v_id) = 'redeemed',
                   '50 kod/silmə: müəllim siyahısında kod işlənmiş görünür');
  perform tests.ok(not exists (select 1 from public.suspension_holds), '50 silmə: dayandırılmamış hesab üçün heş saxlanmır');
end $$;

-- ============ Dayandırma: hesabı silib yenidən yaratmaqla itmir ============
do $$
declare o uuid := pg_temp.u('f1'); n uuid := pg_temp.u('f2'); x uuid := pg_temp.u('f3'); p1 uuid := pg_temp.u('f4'); p2 uuid := pg_temp.u('f5');
        v_until timestamptz := now() + interval '48 hours'; pr public.profiles;
begin
  insert into auth.users (id, email, phone, raw_user_meta_data) values (o, 'Ban50@Test.az', null, '{"display_name":"Dayandırılan Bir"}'),
                                                                         (p1, null, '994501115050', '{"display_name":"Telefonlu Bir"}');
  perform public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id in (o, p1);
  update public.profiles set suspended_until = v_until, suspension_reason = 'admin: təhqir' where id = o;
  update public.profiles set suspended_until = now() + interval '1 hour', suspension_reason = 'pace' where id = p1;
  perform public.prepare_account_deletion(o);
  perform public.prepare_account_deletion(o); -- klient təkrarı: idempotent
  perform public.prepare_account_deletion(p1);
  delete from auth.users where id in (o, p1);
  perform tests.ok((select count(*) from public.suspension_holds) = 2
                   and not exists (select 1 from public.suspension_holds where identity_hash ~* 'ban50|test\.az|99450' or reason ~ 'təhqir'),
                   '50 dayandırma: iki heş sətri; ünvan və səbəb mətni saxlanmır');
  -- Eyni e-poçt (hərf registri fərqli) → dayandırılmış başlayır.
  insert into auth.users (id, email, raw_user_meta_data) values (n, 'ban50@test.az', '{"display_name":"Dayandırılan Bir"}');
  select * into pr from public.profiles where id = n;
  perform tests.ok(pr.suspended_until = v_until and pr.suspension_reason like 'admin:%', '50 dayandırma: eyni e-poçtla yeni hesab dayandırılmış başlayır');
  perform public.accept_consents(n, array['terms', 'privacy', 'age18']);
  perform public.claim_device(n, 'device-50-NNNN');
  perform tests.ok(public.create_session(n, 'device-50-NNNN', 'topic', 's50', array[md5('q501')::uuid], 1)->>'error' = 'suspended'
                   and public._actor_ok(n) = 'suspended', '50 dayandırma: yeni hesab test başlada və sosial əməl edə bilmir');
  perform tests.ok(exists (select 1 from public.audit_events where student_id = n and kind = 'suspension_carried'), '50 dayandırma: audit yazılır');
  -- Eyni telefon (+ ilə) → sürət dayandırması keçir.
  insert into auth.users (id, phone, raw_user_meta_data) values (p2, '+994501115050', '{"display_name":"Telefonlu Bir"}');
  perform tests.ok((select suspended_until > now() and suspension_reason = 'pace' from public.profiles where id = p2), '50 dayandırma: eyni telefonla da keçir');
  -- Başqa ünvan toxunulmur.
  insert into auth.users (id, email, raw_user_meta_data) values (x, 'temiz50@test.az', '{"display_name":"Təmiz Hesab"}');
  perform tests.ok((select suspended_until is null from public.profiles where id = x), '50 dayandırma: başqa e-poçt dayandırılmır');
  -- Müddət bitəndən sonra: yeni hesab sərbəstdir və köhnə sətir növbəti silinmədə təmizlənir.
  update public.suspension_holds set until = now() - interval '1 minute';
  delete from auth.users where id = n;
  insert into auth.users (id, email, raw_user_meta_data) values (n, 'ban50@test.az', '{"display_name":"Dayandırılan Bir"}');
  perform tests.ok((select suspended_until is null from public.profiles where id = n), '50 dayandırma: müddət bitibsə yeni hesab sərbəstdir');
  perform public.prepare_account_deletion(x);
  perform tests.ok(not exists (select 1 from public.suspension_holds), '50 dayandırma: vaxtı keçmiş heşlər silinir');
  perform tests.ok(pg_temp.seen(pg_temp.u('b1'), 'public.suspension_holds') = -1, '50 dayandırma: cədvəl klientə tam bağlıdır');
  perform tests.ok(public._identity_hash('') is null and public._identity_hash(null) is null
                   and public._identity_hash(' A@B.az ') = public._identity_hash('a@b.az') and public._identity_hash('+994 50 111') = public._identity_hash('99450111'),
                   '50 dayandırma: heş normallaşdırılır, boş dəyər heşlənmir');
end $$;

-- ============ Limit açarları: pw_check də hesab silinəndə təmizlənir ============
do $$
declare z uuid := pg_temp.u('91'); k text; v_keys text[];
begin
  insert into auth.users (id, email, raw_user_meta_data) values (z, 'rate50@test.az', '{"display_name":"Limit Sahibi"}');
  v_keys := public._user_rate_keys(z);
  k := encode(extensions.digest(z::text || ':pw_check', 'sha256'), 'hex');
  perform tests.ok(cardinality(v_keys) = 13 and k = any (v_keys) and encode(extensions.digest(z::text || ':lesson_ticket', 'sha256'), 'hex') = any (v_keys),
                   '50 limit: _user_rate_keys 13 bucket qaytarır, pw_check daxildir');
  perform tests.ok(not has_function_privilege('anon', 'public._user_rate_keys(uuid)', 'execute') and not has_function_privilege('authenticated', 'public._user_rate_keys(uuid)', 'execute')
                   and has_function_privilege('service_role', 'public._user_rate_keys(uuid)', 'execute'), '50 limit: _user_rate_keys yalnız service_role');
  perform tests.ok(public._user_rate(z, 'pw_check', 5, 20), '50 limit: pw_check limiti işləyir');
  perform tests.ok(exists (select 1 from public.public_rate_hits where key = k), '50 limit: pw_check sayğacı yazılır');
  for i in 1..5 loop perform public._user_rate(z, 'pw_check', 5, 20); end loop;
  perform tests.ok(not public._user_rate(z, 'pw_check', 5, 20), '50 limit: hədd aşılanda rədd');
  delete from auth.users where id = z;
  perform tests.ok(not exists (select 1 from public.public_rate_hits where key = k), '50 limit: hesab silinəndə pw_check sayğacı da silinir');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
