-- Yayım auditi D-105, D-106, D-108, D-207 (migrasiya 20261220000010_hardening_grants_searchpath):
--   1. Köhnə köməkçilər (başqasının ID-si ilə) anon/authenticated üçün bağlıdır, yeni `_my_*` köməkçiləri yalnız öz ID-si ilə
--      işləyir; Edge (service_role) və SECURITY DEFINER RPC yolu açıqdır.
--   2. Yenidən yazılmış siyasətlər KÖHNƏ siyasətlərlə eyni sətirləri verir: 10 istifadəçi × aal1/aal2 × staff_mfa_required
--      açıq/söndürülü × 12 cədvəl. "Köhnə" nəticə superuser ilə köhnə ifadələrin (pg_policies-dəki mətnin) birbaşa
--      hesablanması ilə alınır, "yeni" nəticə `authenticated` rolu ilə RLS-dən.
--   3. anon/authenticated yaza bilmir (cədvəl, sütun, ardıcıllıq və gələcək obyektlər üçün defolt icazə), SELECT qalır.
--   4. public sxemində hər funksiyanın sabit search_path-i var; auth.uid() siyasətlərdə yalnız (select …) içindədir;
--      question_reports-da bir icazə verən siyasət; 10 xarici açarın indeksi.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;

create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000045' || c)::uuid $$;
insert into auth.users (id, email, raw_user_meta_data)
select pg_temp.u(c), 'u45' || c || '@test.az', jsonb_build_object('display_name', n)
from (values ('a1', 'Admin Qırx'), ('f1', 'Müəllim Host'), ('f2', 'Müəllim İki'), ('c1', 'Köməkçi Host'), ('d1', 'İştirakçı Bir'),
             ('b1', 'Bloklu Bir'), ('e2', 'Çıxan Bir'), ('a2', 'Dəvətli Bir'), ('e1', 'Abunəçi Bir'), ('b2', 'Kənar Bir')) v (c, n);
update public.profiles set role = 'admin' where id = pg_temp.u('a1');
update public.profiles set role = 'teacher' where id in (pg_temp.u('f1'), pg_temp.u('f2'));

insert into public.subjects (id, name) values ('sb45', 'Fənn 45'), ('sc45', 'Fənn 45 iki');
insert into public.topics (id, subject_id, name) values ('45000000-0000-0000-0000-0000000000d1', 'sb45', 'Mövzu 45');
insert into public.questions (id, topic_id, stem, options, answer_index, status) values
  ('45000000-0000-0000-0000-0000000000a1', '45000000-0000-0000-0000-0000000000d1', '[DEMO] S45', '["a","b","c","d"]', 0, 'published');
insert into public.enrollments (student_id, subject_id, access_until) values
  (pg_temp.u('e1'), 'sb45', now() + interval '30 days'), (pg_temp.u('b2'), 'sc45', now() - interval '1 day');
insert into public.test_sessions (student_id, mode, subject_id, question_ids, total) values
  (pg_temp.u('e1'), 'topic', 'sb45', array['45000000-0000-0000-0000-0000000000a1'::uuid], 1),
  (pg_temp.u('b2'), 'topic', 'sb45', array['45000000-0000-0000-0000-0000000000a1'::uuid], 1);
insert into public.srs_cards (student_id, question_id, card) values
  (pg_temp.u('e1'), '45000000-0000-0000-0000-0000000000a1', '{}'), (pg_temp.u('b2'), '45000000-0000-0000-0000-0000000000a1', '{}');
insert into public.consents (user_id, doc, version)
select pg_temp.u(c), 'terms', public._current_version('terms') from unnest(array['e1', 'b2']) c on conflict do nothing;
insert into public.question_reports (question_id, student_id, reason) values
  ('45000000-0000-0000-0000-0000000000a1', pg_temp.u('e1'), 'wrong_answer'), ('45000000-0000-0000-0000-0000000000a1', pg_temp.u('b2'), 'typo');
insert into public.diary_entries (student_id, kind, title, payload) values
  (pg_temp.u('e1'), 'grade', 'E1 qiymət', '{}'), (pg_temp.u('b2'), 'note', 'X1 qeyd', '{}'), (pg_temp.u('f1'), 'note', 'H1 öz qeydi', '{}');
-- Canlı dərs: S1 dəvətli (h1), S2 ictimai (t2), S3 abunəçilər sb45 (h1), S4 abunəçilər sc45 (h1).
insert into public.venues (id, kind, name, owner_id) values ('45000000-0000-0000-0000-0000000000f1', 'classroom', 'Otaq 45', pg_temp.u('f1'));
insert into public.live_sessions (id, venue_id, host_id, title, starts_at, ends_at, access, subject_id) values
  ('45000000-0000-0000-0000-0000000000e1', '45000000-0000-0000-0000-0000000000f1', pg_temp.u('f1'), 'Dəvətli 45', now(), now() + interval '1 hour', 'invite', null),
  ('45000000-0000-0000-0000-0000000000e2', '45000000-0000-0000-0000-0000000000f1', pg_temp.u('f2'), 'İctimai 45', now(), now() + interval '1 hour', 'public', null),
  ('45000000-0000-0000-0000-0000000000e3', '45000000-0000-0000-0000-0000000000f1', pg_temp.u('f1'), 'Abunə 45', now(), now() + interval '1 hour', 'enrolled', 'sb45'),
  ('45000000-0000-0000-0000-0000000000e4', '45000000-0000-0000-0000-0000000000f1', pg_temp.u('f1'), 'Abunə iki 45', now(), now() + interval '1 hour', 'enrolled', 'sc45');
insert into public.live_invites (session_id, user_id) values
  ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('a2')), ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('d1')),
  ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('c1'));
insert into public.live_participants (session_id, user_id, role, joined_at, left_at, banned) values
  ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('c1'), 'cohost', now(), null, false),
  ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('d1'), 'audience', now(), null, false),
  ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('b1'), 'audience', now(), null, true),
  ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('e2'), 'audience', now() - interval '10 minutes', now(), false),
  ('45000000-0000-0000-0000-0000000000e3', pg_temp.u('e1'), 'audience', now(), null, false);
insert into public.live_chat (session_id, user_id, body, deleted_at) values
  ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('d1'), 'P1 mesajı', null),
  ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('c1'), 'C1 mesajı', null),
  ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('d1'), 'Silinmiş', now()),
  ('45000000-0000-0000-0000-0000000000e3', pg_temp.u('e1'), 'E1 mesajı', null);
insert into public.live_hands (session_id, user_id) values
  ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('d1')), ('45000000-0000-0000-0000-0000000000e1', pg_temp.u('c1')),
  ('45000000-0000-0000-0000-0000000000e3', pg_temp.u('e1'));

-- Claim-lər PostgREST-in qoyduğu kimi.
create function pg_temp.claims(p_user uuid, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
end $$;
-- Yeni: authenticated rolu ilə RLS-dən görünən açarlar (sıralı mətn).
create function pg_temp.rls_keys(p_user uuid, p_aal text, p_key text, p_from text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.claims(p_user, p_aal);
  set local role authenticated;
  execute format('select coalesce(string_agg(k, %L order by k collate "C"), %L) from (select (%s)::text k from %s) x', ' ', '', p_key, p_from) into v;
  reset role;
  return v;
end $$;
-- Köhnə: superuser (RLS yoxdur) köhnə siyasət ifadəsi ilə; ifadədə U = istifadəçi.
create function pg_temp.old_keys(p_user uuid, p_aal text, p_key text, p_from text, p_pred text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.claims(p_user, p_aal);
  execute format('select coalesce(string_agg(k, %L order by k collate "C"), %L) from (select (%s)::text k from %s where %s) x', ' ', '', p_key, p_from,
                 replace(p_pred, 'U', coalesce(quote_literal(p_user::text) || '::uuid', 'null::uuid'))) into v;
  return v;
end $$;
-- Rol üçün ifadə icazə xətası (42501) verirmi.
create function pg_temp.denied(p_role text, p_user uuid, p_sql text) returns boolean language plpgsql as $$
begin
  perform pg_temp.claims(p_user, 'aal1');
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
-- p_user adından authenticated rolu ilə skalyar ifadə.
create function pg_temp.as_user(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.claims(p_user, 'aal1');
  set local role authenticated;
  execute 'select (' || p_sql || ')::text' into v;
  reset role;
  return v;
end $$;

-- ============ 1. D-105: köhnə köməkçilər klientə bağlı, Edge yolu açıq ============
do $$
declare f text; r text; x uuid := pg_temp.u('b2'); t2 uuid := pg_temp.u('f2'); c1 uuid := pg_temp.u('c1');
        q_s1 text := '''45000000-0000-0000-0000-0000000000e1''::uuid';
begin
  foreach f in array array['public.is_staff(uuid)', 'public._live_is_host(uuid,uuid)', 'public._live_is_host_own(uuid,uuid)',
                           'public._live_is_participant(uuid,uuid)', 'public._live_can_access(uuid,public.live_sessions)',
                           'public._live_can_access_own(uuid,public.live_sessions)', 'public._mask_email(text)', 'public._mask_phone(text)'] loop
    foreach r in array array['anon', 'authenticated', 'public'] loop
      perform tests.ok(not has_function_privilege(r, f, 'execute'), '45 D-105/108: ' || f || ' ' || r || ' üçün bağlıdır');
    end loop;
    perform tests.ok(has_function_privilege('service_role', f, 'execute'), '45 D-105/108: ' || f || ' service_role üçün açıqdır');
  end loop;

  -- Sui-istifadə cəhdi: x1 (tələbə) başqasının ID-si ilə soruşur → icazə xətası.
  perform tests.ok(pg_temp.denied('authenticated', x, format('select public.is_staff(%L::uuid)', t2)), '45 D-105: is_staff(başqası) authenticated → 42501');
  perform tests.ok(pg_temp.denied('authenticated', x, format('select public._live_is_host(%L::uuid, %s)', c1, q_s1)), '45 D-105: _live_is_host(başqası) → 42501');
  perform tests.ok(pg_temp.denied('authenticated', x, format('select public._live_is_host_own(%L::uuid, %s)', c1, q_s1)), '45 D-105: _live_is_host_own(başqası) → 42501');
  perform tests.ok(pg_temp.denied('authenticated', x, format('select public._live_is_participant(%L::uuid, %s)', c1, q_s1)), '45 D-105: _live_is_participant(başqası) → 42501');
  perform tests.ok(pg_temp.denied('authenticated', x, format('select public._live_can_access(%L::uuid, jsonb_populate_record(null::public.live_sessions, ''{"access":"enrolled","subject_id":"sb45"}''))', pg_temp.u('e1'))),
                   '45 D-105: _live_can_access(başqası, uydurma sətir) → 42501');
  perform tests.ok(pg_temp.denied('authenticated', x, format('select public._live_can_access_own(%L::uuid, jsonb_populate_record(null::public.live_sessions, ''{"access":"enrolled","subject_id":"sb45"}''))', pg_temp.u('e1'))),
                   '45 D-105: _live_can_access_own(başqası, uydurma sətir) → 42501');
  perform tests.ok(pg_temp.denied('anon', null, format('select public.is_staff(%L::uuid)', t2)), '45 D-105: is_staff anon → 42501');
  perform tests.ok(pg_temp.denied('anon', null, $q$select public._mask_email('a@b.az')$q$) and pg_temp.denied('authenticated', x, $q$select public._mask_phone('994501234567')$q$),
                   '45 D-108: _mask_email/_mask_phone klient → 42501');

  -- Klientin çağıra bildiyi funksiyalar dəqiq bu siyahıdır (heç biri istifadəçi ID-si qəbul etmir). 20261222000010-dan
  -- onlar `private` sxemindədir (PostgREST-ə açıq deyil); `public` sxemində klientə açıq funksiya QALMIR.
  -- Sıra `collate "C"` ilədir: bazanın dil ayarından asılı olmasın (en_US-də "_" və "(" nəzərə alınmır, sıra dəyişir).
  perform tests.ok((select coalesce(array_agg(fn order by fn collate "C"), '{}') from (select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' fn from pg_proc p
                     where p.pronamespace = 'private'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')) x)
                   = array['_my_is_staff()', '_my_live_can_access(s live_sessions)', '_my_live_can_access_own(s live_sessions)',
                           '_my_live_is_host(p_session uuid)', '_my_live_is_host_own(p_session uuid)', '_my_live_is_participant(p_session uuid)', '_staff_aal_ok()'],
                   '45 D-105: authenticated yalnız parametrsiz/öz ID-li köməkçiləri çağırır (private sxemi)');
  perform tests.ok(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')),
                   '45 D-105: authenticated public sxemində heç bir funksiya çağırmır');
  perform tests.ok(not exists (select 1 from pg_proc p where p.pronamespace = 'private'::regnamespace and has_function_privilege('anon', p.oid, 'execute')),
                   '45 D-105: anon private sxemində heç bir funksiya çağırmır');
  perform tests.ok(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')),
                   '45 D-105: anon public sxemində heç bir funksiya çağırmır');
  perform tests.ok(not exists (select 1 from pg_depend d where d.refclassid = 'pg_proc'::regclass and d.classid in ('pg_policy'::regclass, 'pg_rewrite'::regclass)
                     and d.refobjid in ('public.is_staff(uuid)'::regprocedure, 'public._live_is_host(uuid,uuid)'::regprocedure,
                                        'public._live_is_host_own(uuid,uuid)'::regprocedure, 'public._live_is_participant(uuid,uuid)'::regprocedure,
                                        'public._live_can_access(uuid,public.live_sessions)'::regprocedure,
                                        'public._live_can_access_own(uuid,public.live_sessions)'::regprocedure)),
                   '45 D-105: heç bir siyasət/görünüş köhnə köməkçidən asılı deyil');
end $$;

-- `_my_*` yalnız sorğu edənin özü haqqında cavab verir.
do $$
declare s1 text := '''45000000-0000-0000-0000-0000000000e1''::uuid'; s3 text := '''45000000-0000-0000-0000-0000000000e3''::uuid';
        -- Uydurma sətir (cədvələ müraciət etmədən): abunəçilər üçün sb45 sessiyası.
        fake text := $f$jsonb_populate_record(null::public.live_sessions, '{"id":"45000000-0000-0000-0000-0000000000e9","access":"enrolled","subject_id":"sb45"}')$f$;
begin
  perform tests.ok(pg_temp.as_user(pg_temp.u('f2'), 'private._my_is_staff()') = 'true' and pg_temp.as_user(pg_temp.u('e1'), 'private._my_is_staff()') = 'false'
                   and pg_temp.as_user(pg_temp.u('a1'), 'private._my_is_staff()') = 'true', '45 _my_is_staff: müəllim/admin true, tələbə false');
  perform tests.ok(pg_temp.as_user(pg_temp.u('c1'), 'private._my_live_is_host(' || s1 || ')') = 'true'
                   and pg_temp.as_user(pg_temp.u('b2'), 'private._my_live_is_host(' || s1 || ')') = 'false'
                   and pg_temp.as_user(pg_temp.u('a1'), 'private._my_live_is_host(' || s1 || ')') = 'true', '45 _my_live_is_host: köməkçi və admin true, kənar false');
  perform tests.ok(pg_temp.as_user(pg_temp.u('a1'), 'private._my_live_is_host_own(' || s1 || ')') = 'false'
                   and pg_temp.as_user(pg_temp.u('f1'), 'private._my_live_is_host_own(' || s1 || ')') = 'true', '45 _my_live_is_host_own: admin qolu yoxdur, host true');
  perform tests.ok(pg_temp.as_user(pg_temp.u('d1'), 'private._my_live_is_participant(' || s1 || ')') = 'true'
                   and pg_temp.as_user(pg_temp.u('b1'), 'private._my_live_is_participant(' || s1 || ')') = 'false'
                   and pg_temp.as_user(pg_temp.u('e2'), 'private._my_live_is_participant(' || s1 || ')') = 'false', '45 _my_live_is_participant: bloklu və çıxan false');
  -- Uydurma/başqa sətirlə soruşmaq yalnız SORĞU EDƏNİN girişini göstərir (e1 abunəçidir, x1 deyil).
  perform tests.ok(pg_temp.as_user(pg_temp.u('e1'), 'private._my_live_can_access(' || fake || ')') = 'true'
                   and pg_temp.as_user(pg_temp.u('b2'), 'private._my_live_can_access(' || fake || ')') = 'false'
                   and pg_temp.as_user(pg_temp.u('b2'), 'private._my_live_can_access_own(' || fake || ')') = 'false',
                   '45 _my_live_can_access: başqasının abunəsini göstərmir');
  perform tests.ok(pg_temp.as_user(pg_temp.u('e1'), 'private._my_live_is_participant(' || s3 || ')') = 'true', '45 _my_live_is_participant: S3 iştirakçısı');
end $$;

-- Edge yolu: service_role köhnə köməkçini və onu işlədən SECURITY DEFINER RPC-ləri çağırır.
do $$
declare v boolean; r jsonb; t2 uuid := pg_temp.u('f2'); c1 uuid := pg_temp.u('c1');
begin
  set local role service_role;
  v := public.is_staff(t2);
  r := public.live_hands_queue(c1, '45000000-0000-0000-0000-0000000000e1');
  reset role;
  perform tests.ok(v, '45 Edge: service_role is_staff çağırır (library.ts uploadUrl)');
  perform tests.ok(jsonb_array_length(r->'hands') = 2, '45 Edge: service_role live_hands_queue (daxildə _live_is_host) işləyir: ' || left(r::text, 80));
end $$;

-- ============ 2. Siyasətlərin eyni mənası: köhnə ifadə ilə müqayisə ============
do $$
declare
  users uuid[] := array[pg_temp.u('a1'), pg_temp.u('f1'), pg_temp.u('f2'), pg_temp.u('c1'), pg_temp.u('d1'), pg_temp.u('b1'),
                        pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('e1'), pg_temp.u('b2')];
  -- cədvəl | açar | from | köhnə ifadə (20261104…–20261209000009 siyasətləri; icazə verənlər OR, məhdudlaşdırıcılar AND)
  cases text[][] := array[
    ['profiles', 'id', 'public.profiles', '(id = U or public.is_staff(U)) and (id = U or private._staff_aal_ok())'],
    ['diary_entries', 'id', 'public.diary_entries', '(student_id = U or public.is_staff(U)) and (student_id = U or private._staff_aal_ok())'],
    ['enrollments', 'student_id::text || subject_id', 'public.enrollments', 'student_id = U'],
    ['test_sessions', 'id', 'public.test_sessions', 'student_id = U'],
    ['srs_cards', 'student_id::text || question_id::text', 'public.srs_cards', 'student_id = U'],
    ['consents', 'user_id::text || doc || version', 'public.consents', 'user_id = U'],
    ['question_reports', 'id', 'public.question_reports', 'student_id = U or (public.is_staff(U) and private._staff_aal_ok())'],
    ['questions', 'id', 'public.questions', 'public.is_staff(U) and private._staff_aal_ok()'],
    ['live_sessions', 'id', 'public.live_sessions t', 'public._live_can_access(U, t) and (public._live_can_access_own(U, t) or private._staff_aal_ok())'],
    ['live_participants', 'session_id::text || user_id::text', 'public.live_participants',
     '(public._live_is_participant(U, session_id) or public._live_is_host(U, session_id)) and (public._live_is_participant(U, session_id) or public._live_is_host_own(U, session_id) or private._staff_aal_ok())'],
    ['live_chat', 'id', 'public.live_chat',
     'deleted_at is null and (public._live_is_participant(U, session_id) or public._live_is_host(U, session_id)) and (public._live_is_participant(U, session_id) or public._live_is_host_own(U, session_id) or private._staff_aal_ok())'],
    ['live_hands', 'id', 'public.live_hands',
     '(user_id = U or public._live_is_host(U, session_id)) and (user_id = U or public._live_is_host_own(U, session_id) or private._staff_aal_ok())']];
  i int; usr uuid; aal text; req boolean; o text; n text; bad text; nonempty int;
begin
  for i in 1 .. array_length(cases, 1) loop
    bad := ''; nonempty := 0;
    foreach req in array array[true, false] loop
      update public.app_config set staff_mfa_required = req;
      foreach usr in array users loop
        foreach aal in array array['aal1', 'aal2'] loop
          o := pg_temp.old_keys(usr, aal, cases[i][2], cases[i][3], cases[i][4]);
          n := pg_temp.rls_keys(usr, aal, cases[i][2], cases[i][3]);
          if o is distinct from n then bad := bad || format(' [%s %s req=%s: köhnə=%s yeni=%s]', right(usr::text, 2), aal, req, left(o, 200), left(n, 200)); end if;
          if n <> '' then nonempty := nonempty + 1; end if;
        end loop;
      end loop;
    end loop;
    perform tests.ok(bad = '', format('45 D-105/207: %s siyasəti köhnə ilə eyni sətirləri verir (40 hal, %s boş deyil)%s', cases[i][1], nonempty, bad));
    perform tests.ok(nonempty > 0, '45 D-105/207: ' || cases[i][1] || ' müqayisəsi boş deyil (məlumat var)');
  end loop;
  update public.app_config set staff_mfa_required = true;
end $$;

-- Sahib öz sətirlərini görür, başqasınınkını yox (açıq gözlənilən dəyərlər).
do $$
declare e text := pg_temp.u('e1')::text; x text := pg_temp.u('b2')::text;
begin
  perform tests.ok(pg_temp.rls_keys(pg_temp.u('e1'), 'aal1', 'id', 'public.profiles') = e, '45 RLS: tələbə yalnız öz profilini görür');
  perform tests.ok(pg_temp.rls_keys(pg_temp.u('e1'), 'aal1', 'student_id', 'public.enrollments') = e
                   and pg_temp.rls_keys(pg_temp.u('e1'), 'aal1', 'student_id', 'public.test_sessions') = e
                   and pg_temp.rls_keys(pg_temp.u('e1'), 'aal1', 'student_id', 'public.srs_cards') = e
                   and pg_temp.rls_keys(pg_temp.u('e1'), 'aal1', 'student_id', 'public.diary_entries') = e
                   and pg_temp.rls_keys(pg_temp.u('e1'), 'aal1', 'student_id', 'public.question_reports') = e
                   and pg_temp.rls_keys(pg_temp.u('e1'), 'aal1', 'user_id', 'public.consents') like e || '%',
                   '45 RLS: tələbə öz abunəsini, sessiyasını, kartını, gündəliyini, bildirişini, razılığını görür');
  perform tests.ok(pg_temp.rls_keys(pg_temp.u('b2'), 'aal1', 'student_id', 'public.question_reports') = x
                   and pg_temp.rls_keys(pg_temp.u('b2'), 'aal1', 'id', 'public.questions') = '', '45 RLS: tələbə başqasının bildirişini və sual bankını görmür');
  perform tests.ok(pg_temp.rls_keys(pg_temp.u('f2'), 'aal1', 'student_id', 'public.question_reports') = ''
                   and pg_temp.rls_keys(pg_temp.u('f2'), 'aal2', 'count(*) over ()', 'public.question_reports where question_id = ''45000000-0000-0000-0000-0000000000a1''') like '2%',
                   '45 RLS: müəllim bildirişləri yalnız aal2 ilə görür (birləşmiş siyasət)');
  perform tests.ok(pg_temp.rls_keys(pg_temp.u('b2'), 'aal1', 'id', 'public.live_chat') = ''
                   and pg_temp.rls_keys(pg_temp.u('d1'), 'aal1', 'body', 'public.live_chat') = 'C1 mesajı P1 mesajı',
                   '45 RLS: canlı çat iştirakçıya görünür (silinmiş yox), kənara yox (Realtime eyni siyasəti işlədir)');
end $$;

-- ============ 3. D-106: yazma icazələri yoxdur, SELECT qalır ============
do $$
declare r record; v_bad text := ''; p text;
  -- MAINTAIN icazəsi yalnız PostgreSQL 17-dən var (istehsal 17-dir, CI 16-da işləyir): köhnə versiyada bu adı
  -- soruşmaq özü xətadır ("unrecognized privilege type"), ona görə yalnız 17+ olanda yoxlanır.
  v_privs text[] := array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];
begin
  if current_setting('server_version_num')::int >= 170000 then v_privs := array_append(v_privs, 'MAINTAIN'); end if;
  for r in select c.oid, c.relname, c.relkind from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f') loop
    foreach p in array v_privs loop
      if has_table_privilege('anon', r.oid, p) then v_bad := v_bad || ' anon:' || r.relname || ':' || p; end if;
      if has_table_privilege('authenticated', r.oid, p) then v_bad := v_bad || ' authenticated:' || r.relname || ':' || p; end if;
    end loop;
    foreach p in array array['INSERT', 'UPDATE', 'REFERENCES'] loop
      if has_any_column_privilege('anon', r.oid, p) or has_any_column_privilege('authenticated', r.oid, p) then
        v_bad := v_bad || ' sütun:' || r.relname || ':' || p;
      end if;
    end loop;
  end loop;
  perform tests.ok(v_bad = '', '45 D-106: anon/authenticated heç bir cədvəldə yazma tipli icazəyə malik deyil' || v_bad);
  perform tests.ok(not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
                                 and (has_sequence_privilege('anon', c.oid, 'USAGE') or has_sequence_privilege('anon', c.oid, 'UPDATE')
                                      or has_sequence_privilege('authenticated', c.oid, 'USAGE') or has_sequence_privilege('authenticated', c.oid, 'UPDATE')
                                      or has_sequence_privilege('authenticated', c.oid, 'SELECT'))),
                   '45 D-106: ardıcıllıqlar klientə bağlıdır');
  -- Klientin birbaşa oxumaları (apps/app) dəyişmir.
  perform tests.ok((select bool_and(has_table_privilege('authenticated', t, 'SELECT')) from unnest(array[
                      'public.subjects', 'public.topics', 'public.enrollments', 'public.live_sessions', 'public.diary_entries', 'public.venues',
                      'public.library_items', 'public.live_hands', 'public.live_chat', 'public.consents', 'public.questions', 'public.profiles',
                      'public.legal_documents', 'public.srs_cards', 'public.question_reports']) t)
                   and has_column_privilege('authenticated', 'public.test_sessions', 'student_id', 'SELECT')
                   and has_column_privilege('authenticated', 'public.app_config', 'staff_mfa_required', 'SELECT')
                   and has_column_privilege('anon', 'public.app_config', 'min_version', 'SELECT')
                   and has_table_privilege('anon', 'public.legal_documents', 'SELECT')
                   and has_table_privilege('service_role', 'public.profiles', 'INSERT'),
                   '45 D-106: klientin SELECT icazələri və service_role-un yazması qalır');
end $$;

do $$
declare e uuid := pg_temp.u('e1');
begin
  perform tests.ok(pg_temp.denied('authenticated', e, format('update public.profiles set display_name = %L where id = %L', 'Hack', e)), '45 D-106: authenticated öz profilini birbaşa dəyişə bilmir');
  perform tests.ok(pg_temp.denied('authenticated', e, format('insert into public.enrollments (student_id, subject_id, access_until) values (%L, %L, now() + interval %L)', e, 'sc45', '1 year')),
                   '45 D-106: authenticated özünə abunə yaza bilmir');
  perform tests.ok(pg_temp.denied('authenticated', e, format('delete from public.srs_cards where student_id = %L', e)), '45 D-106: authenticated kartını silə bilmir');
  perform tests.ok(pg_temp.denied('authenticated', e, 'truncate public.live_chat'), '45 D-106: authenticated TRUNCATE edə bilmir (RLS TRUNCATE-i saxlamır)');
  perform tests.ok(pg_temp.denied('authenticated', e, format('insert into public.live_chat (session_id, user_id, body) values (%L, %L, %L)', '45000000-0000-0000-0000-0000000000e1', e, 'x')),
                   '45 D-106: authenticated çata birbaşa yaza bilmir');
  perform tests.ok(pg_temp.denied('authenticated', e, $q$select nextval('public.live_chat_id_seq')$q$), '45 D-106: authenticated ardıcıllığı işlədə bilmir');
  perform tests.ok(pg_temp.denied('anon', null, $q$insert into public.legal_documents (doc, version) values ('x45', '1')$q$)
                   and pg_temp.denied('anon', null, 'truncate public.subjects'), '45 D-106: anon yaza və TRUNCATE edə bilmir');
end $$;

-- Gələcək obyektlər (defolt icazələr): yeni cədvəl və ardıcıllıq klientə yazma icazəsi almır.
create table public.t45_probe (id bigint generated always as identity primary key, v text);
do $$
declare v_maintain boolean := false;  -- MAINTAIN yalnız PostgreSQL 17+ (yuxarıdakı qeydə bax)
begin
  if current_setting('server_version_num')::int >= 170000 then v_maintain := has_table_privilege('anon', 'public.t45_probe', 'MAINTAIN'); end if;
  perform tests.ok(not has_table_privilege('authenticated', 'public.t45_probe', 'INSERT') and not has_table_privilege('authenticated', 'public.t45_probe', 'UPDATE')
                   and not has_table_privilege('authenticated', 'public.t45_probe', 'DELETE') and not has_table_privilege('authenticated', 'public.t45_probe', 'TRUNCATE')
                   and not has_table_privilege('anon', 'public.t45_probe', 'INSERT') and not v_maintain
                   and not has_sequence_privilege('authenticated', 'public.t45_probe_id_seq', 'USAGE')
                   and has_table_privilege('service_role', 'public.t45_probe', 'INSERT'),
                   '45 D-106: yeni cədvəl/ardıcıllıq klientə yazma icazəsi almır (defolt icazə), service_role alır');
end $$;
drop table public.t45_probe;

-- ============ 4. D-108 və D-207: kataloq ============
do $$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  perform tests.ok(v is null, '45 D-108: public sxemində hər funksiyanın sabit search_path-i var ' || coalesce(v, ''));
  perform tests.ok((select proconfig = array['search_path=public'] from pg_proc where oid = 'public._fold(text)'::regprocedure)
                   and public._fold('ƏLİ') = 'əli' and public._baku_today() is not null and public._text_ok('salam') is null,
                   '45 D-108: search_path=public, köməkçilər işləyir');

  select string_agg(tablename || '.' || policyname, ', ') into v from pg_policies
   where schemaname = 'public' and regexp_replace(coalesce(qual, '') || coalesce(with_check, ''), '\( SELECT auth\.uid\(\) AS uid\)', '', 'g') ~ 'auth\.uid\(\)';
  perform tests.ok(v is null, '45 D-207: siyasətlərdə auth.uid() yalnız (select …) içindədir ' || coalesce(v, ''));
  perform tests.ok((select count(*) from pg_policy where polrelid = 'public.question_reports'::regclass and polpermissive and polcmd in ('r', '*')) = 1,
                   '45 D-207: question_reports-da bir icazə verən SELECT siyasəti');
  select string_agg(x, ', ') into v from unnest(array[
      'test_sessions(subject_id)', 'enrollments(subject_id)', 'live_sessions(subject_id)', 'live_sessions(venue_id)', 'venues(owner_id)',
      'venues(subject_id)', 'access_codes(subject_id)', 'consents(doc,version)', 'question_reports(resolved_by)', 'app_config(updated_by)']) x
   where not exists (select 1 from pg_index i where i.indrelid = ('public.' || split_part(x, '(', 1))::regclass
                       and (select string_agg(a.attname, ',' order by k.o) from unnest(i.indkey::int2[]) with ordinality k (n, o)
                              join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.n where k.o <= cardinality(string_to_array(rtrim(split_part(x, '(', 2), ')'), ',')))
                           = rtrim(split_part(x, '(', 2), ')'));
  perform tests.ok(v is null, '45 D-207: 10 xarici açarın indeksi var ' || coalesce(v, ''));
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
