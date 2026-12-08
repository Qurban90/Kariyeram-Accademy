-- Dalğa 2: girişsiz diaqnostika hovuzu, IP limiti, onboarding/complete, tur statusu, hovuzun müəllim tərəfindən idarəsi.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000017a1', 'a17@test.az', '{"display_name":"Qonaq tələbə"}'),
  ('00000000-0000-0000-0000-0000000017a2', 'b17@test.az', '{"display_name":"Atlayan tələbə"}'),
  ('00000000-0000-0000-0000-0000000017a3', 'c17@test.az', '{"display_name":"Razılıqsız"}'),
  ('00000000-0000-0000-0000-0000000017a4', 'd17@test.az', '{"display_name":"Dayandırılmış"}'),
  ('00000000-0000-0000-0000-0000000017a5', 'e17@test.az', '{"display_name":"Köhnə istifadəçi"}'),
  ('00000000-0000-0000-0000-0000000017c1', 't17@test.az', '{"display_name":"Müəllim"}');
update public.profiles set role = 'teacher' where id = '00000000-0000-0000-0000-0000000017c1';
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles
 where id in ('00000000-0000-0000-0000-0000000017a1', '00000000-0000-0000-0000-0000000017a2', '00000000-0000-0000-0000-0000000017a4',
              '00000000-0000-0000-0000-0000000017a5', '00000000-0000-0000-0000-0000000017c1');
update public.profiles set suspended_until = now() + interval '1 day' where id = '00000000-0000-0000-0000-0000000017a4';

insert into public.subjects (id, name, sort) values ('f17a', 'Diaqnostika A', 901), ('f17b', 'Diaqnostika B', 902), ('f17c', 'Dolu hovuz', 903), ('f17d', 'Hovuzsuz', 904);
insert into public.topics (id, subject_id, name, sort) values
  ('17000000-0000-0000-0000-00000000000a', 'f17a', 'A mövzusu', 1),
  ('17000000-0000-0000-0000-00000000000b', 'f17b', 'B mövzusu', 1),
  ('17000000-0000-0000-0000-00000000000c', 'f17c', 'C mövzusu', 1),
  ('17000000-0000-0000-0000-00000000000d', 'f17d', 'D mövzusu', 1);
-- f17a: 1..3 dərc olunub, 4 qaralamadır; f17b: 5 dərc olunub; f17c: 21 dərc olunmuş sual; f17d: bir dərc olunmuş, işarəsiz.
insert into public.questions (id, topic_id, stem, options, answer_index, explanation, status)
select md5('f17q' || i)::uuid,
       case when i <= 4 then '17000000-0000-0000-0000-00000000000a'::uuid
            when i = 5 then '17000000-0000-0000-0000-00000000000b'::uuid
            when i = 6 then '17000000-0000-0000-0000-00000000000d'::uuid
            else '17000000-0000-0000-0000-00000000000c'::uuid end,
       'Diaqnostika sualı ' || i, '["A","B","C","D"]'::jsonb, (i % 4)::smallint, 'İzah ' || i,
       case when i = 4 then 'draft' else 'published' end::public.question_status
from generate_series(1, 27) i;

-- ============ 1. Sxem və mövcud istifadəçilər ============
do $$
declare legacy uuid := '00000000-0000-0000-0000-0000000017a5'; fresh uuid := '00000000-0000-0000-0000-0000000017a3';
begin
  perform tests.ok((select not diagnostic from public.questions where id = md5('f17q1')::uuid), 'sxem: questions.diagnostic defolt false');
  perform tests.ok(exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'questions_diagnostic'), 'sxem: diaqnostika üçün qismən indeks');
  perform tests.ok((select not store_enabled from public.app_config), 'sxem: app_config.store_enabled defolt false');
  perform tests.ok((select onboarding_done_at is null and tour_done_at is null and study_prefs is null and diagnostic_result is null
                      from public.profiles where id = legacy), 'sxem: yeni profil sütunları boşdur (razılıq onboarding sayılmır)');
  -- Migrasiyadan əvvəlki vəziyyət: razılıq var, onboarding_done_at yoxdur. Migrasiya təkrar tətbiq olunur (idempotent olmalıdır).
  update public.profiles set onboarded_at = now() - interval '30 day' where id = legacy;
end $$;
\ir ../migrations/20261208000001_onboarding_diagnostic.sql
do $$
declare legacy uuid := '00000000-0000-0000-0000-0000000017a5'; fresh uuid := '00000000-0000-0000-0000-0000000017a3';
begin
  perform tests.ok((select onboarding_done_at = onboarded_at from public.profiles where id = legacy), 'köhnə istifadəçi: onboarding_done_at = onboarded_at (backfill)');
  perform tests.ok((select onboarding_done_at is null from public.profiles where id = fresh), 'razılıq verməmiş istifadəçiyə onboarding yazılmır');
  -- Qalan test istifadəçiləri migrasiyadan SONRA qeydiyyatdan keçmiş sayılır: təkrar tətbiqin backfill-i onlardan geri alınır.
  update public.profiles set onboarding_done_at = null where id <> legacy and id::text like '00000000-0000-0000-0000-0000000017%';
end $$;

-- ============ 2. Hovuzun idarəsi (staff/question/diagnostic) ============
do $$
declare t uuid := '00000000-0000-0000-0000-0000000017c1'; s uuid := '00000000-0000-0000-0000-0000000017a1'; r jsonb; i int;
begin
  perform tests.ok(public.staff_set_question_diagnostic(s, md5('f17q1')::uuid, true)->>'error' = 'forbidden', 'hovuz: tələbə işarələyə bilmir');
  perform tests.ok(public.staff_set_question_diagnostic(t, gen_random_uuid(), true)->>'error' = 'not_found', 'hovuz: olmayan sual');
  perform tests.ok(public.staff_set_question_diagnostic(t, md5('f17q4')::uuid, true)->>'error' = 'not_published', 'hovuz: qaralama sual işarələnmir');
  r := public.staff_set_question_diagnostic(t, md5('f17q1')::uuid, true);
  perform tests.ok((r->>'diagnostic')::boolean and (r->>'changed')::boolean, 'hovuz: müəllim dərc olunmuş sualı işarələyir');
  perform tests.ok(not (public.staff_set_question_diagnostic(t, md5('f17q1')::uuid, true)->>'changed')::boolean, 'hovuz: təkrar işarələmə dəyişiklik deyil');
  perform tests.ok(exists (select 1 from public.audit_events where student_id = t and kind = 'question_diagnostic'
                             and detail->>'question' = md5('f17q1')::uuid::text and (detail->>'on')::boolean), 'hovuz: audit jurnalına yazılır');
  perform public.staff_set_question_diagnostic(t, md5('f17q2')::uuid, true);
  perform public.staff_set_question_diagnostic(t, md5('f17q5')::uuid, true);
  -- Qaralamaya keçmiş işarəli sual (hovuzdan düşməlidir) və onu işarədən çıxarmaq həmişə mümkündür.
  update public.questions set diagnostic = true where id = md5('f17q4')::uuid;
  perform tests.ok(not (public.staff_set_question_diagnostic(t, md5('f17q3')::uuid, false)->>'diagnostic')::boolean, 'hovuz: işarəni götürmək');

  -- Fənn başına ən çox 20 sual.
  for i in 7..26 loop
    perform tests.ok(public.staff_set_question_diagnostic(t, md5('f17q' || i)::uuid, true)->>'error' is null, 'hovuz: limitə qədər işarələnir (' || i || ')');
  end loop;
  perform tests.ok(public.staff_set_question_diagnostic(t, md5('f17q27')::uuid, true)->>'error' = 'diagnostic_pool_full', 'hovuz: fənn başına 20-dən çox olmur');
  perform tests.ok(not (public.staff_set_question_diagnostic(t, md5('f17q7')::uuid, false)->>'diagnostic')::boolean, 'hovuz: dolu hovuzdan çıxarmaq olur');
  perform tests.ok(public.staff_set_question_diagnostic(t, md5('f17q27')::uuid, true)->>'error' is null, 'hovuz: yer boşalandan sonra işarələnir');
  perform tests.ok(not has_function_privilege('authenticated', 'public.staff_set_question_diagnostic(uuid, uuid, boolean)', 'execute'), 'hovuz funksiyası klientə açıq deyil');
end $$;

-- ============ 3. Girişsiz diaqnostika sualları ============
do $$
declare r jsonb; a jsonb; b jsonb; i int;
begin
  r := public.diagnostic_items();
  perform tests.ok(jsonb_typeof(r->'items') = 'array', 'diaqnostika: items massivi');
  select x into a from jsonb_array_elements(r->'items') x where x->>'subject' = 'f17a';
  select x into b from jsonb_array_elements(r->'items') x where x->>'subject' = 'f17b';
  perform tests.ok(a->>'question' in (md5('f17q1')::uuid::text, md5('f17q2')::uuid::text), 'diaqnostika: fəndən yalnız dərc olunmuş, işarəli sual (qaralama yox)');
  perform tests.ok(b->>'question' = md5('f17q5')::uuid::text and b->>'subject_name' = 'Diaqnostika B' and b->>'stem' = 'Diaqnostika sualı 5'
                   and b->'options' = '["A","B","C","D"]'::jsonb, 'diaqnostika: fənn adı, mətn və variantlar (saxlanmış sırada)');
  perform tests.ok(not exists (select 1 from jsonb_array_elements(r->'items') x where x->>'subject' = 'f17d'), 'diaqnostika: hovuzsuz fənn çıxmır');
  perform tests.ok((select count(*) from jsonb_array_elements(r->'items') x where x->>'subject' like 'f17%') = 3, 'diaqnostika: hər fəndən bir sual');
  perform tests.ok(r::text not like '%answer%' and r::text not like '%İzah%' and r::text not like '%correct%', 'diaqnostika: cavab açarı və izah yoxdur');
  -- Təsadüfi seçim: bir neçə çağırışda f17a-dan iki sual da gəlir.
  create temp table seen17 (q text) on commit drop;
  for i in 1..60 loop
    insert into seen17 select x->>'question' from jsonb_array_elements(public.diagnostic_items()->'items') x where x->>'subject' = 'f17a';
  end loop;
  perform tests.ok((select count(distinct q) from seen17) = 2, 'diaqnostika: sual təsadüfi seçilir');

  r := public.diagnostic_check(md5('f17q5')::uuid, 1);
  perform tests.ok((r->>'correct')::boolean and (r->>'correct_index')::int = 1 and r->>'explanation' = 'İzah 5', 'cavab: düz variant, indeks və izah');
  r := public.diagnostic_check(md5('f17q5')::uuid, 0);
  perform tests.ok(not (r->>'correct')::boolean and (r->>'correct_index')::int = 1, 'cavab: səhv variant');
  perform tests.ok(not (public.diagnostic_check(md5('f17q5')::uuid, null)->>'correct')::boolean, 'cavab: boş cavab düz sayılmır');
  update public.questions set explanation = '' where id = md5('f17q2')::uuid;
  perform tests.ok(public.diagnostic_check(md5('f17q2')::uuid, 2)->'explanation' = 'null'::jsonb, 'cavab: boş izah null qayıdır');
  perform tests.ok(public.diagnostic_check(md5('f17q6')::uuid, 0)->>'error' = 'not_found', 'cavab: işarəsiz sual = not_found');
  perform tests.ok(public.diagnostic_check(md5('f17q4')::uuid, 0)->>'error' = 'not_found', 'cavab: işarəli qaralama = not_found');
  perform tests.ok(public.diagnostic_check(gen_random_uuid(), 0)->>'error' = 'not_found', 'cavab: olmayan sual da eyni not_found');
  perform tests.ok(public.diagnostic_check(md5('f17q5')::uuid, 9)->>'error' = 'bad_chosen', 'cavab: diapazondan kənar variant');
  perform tests.ok(not exists (select 1 from public.answers a join public.test_sessions s on s.id = a.session_id where a.question_id = md5('f17q5')::uuid), 'cavab: heç nə yazılmır');
  perform tests.ok(not has_function_privilege('anon', 'public.diagnostic_items()', 'execute')
               and not has_function_privilege('anon', 'public.diagnostic_check(uuid, integer)', 'execute')
               and not has_function_privilege('authenticated', 'public.diagnostic_check(uuid, integer)', 'execute'), 'diaqnostika RPC-ləri yalnız serverdədir (anon çağıra bilmir)');
end $$;

-- ============ 4. Sual bankının məxfiliyi dəyişmir ============
set local role anon;
do $$ begin
  perform tests.ok((select count(*) from public.questions) = 0, 'məxfilik: anon sual cədvəlini (diaqnostika suallarını da) oxumur');
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000017a1', true);
do $$ begin
  perform tests.ok((select count(*) from public.questions where diagnostic) = 0, 'məxfilik: tələbə diaqnostika işarəli sualları birbaşa oxumur');
end $$;
reset role;
do $$ begin
  perform tests.ok(not has_table_privilege('anon', 'public.public_rate_hits', 'insert') and not has_table_privilege('authenticated', 'public.public_rate_hits', 'select')
                   and not has_table_privilege('authenticated', 'public.public_rate_days', 'select'),
                   'məxfilik: limit cədvəlinə klient icazəsi yoxdur');
end $$;

-- ============ 5. IP limiti (dəqiqədə 10, gündə 100; mənbə başına gündə bir sətir; gündəlik yeni mənbə həddi) ============
do $$
declare k text := repeat('ab', 32); k2 text := repeat('cd', 32); t0 timestamptz := '2026-12-08 10:00:30+00'; i int; r jsonb;
        t1 timestamptz := '2026-12-20 08:00:00+00';
begin
  perform tests.ok(public.public_rate_take('203.0.113.7')->>'error' = 'bad_key', 'limit: xam IP qəbul olunmur (yalnız heş)');
  perform tests.ok(public.public_rate_take(upper(k))->>'error' = 'bad_key', 'limit: açar kiçik hərfli hex olmalıdır');
  for i in 1..10 loop
    perform tests.ok((public.public_rate_take(k, 10, 100, 20000, t0)->>'ok')::boolean, 'limit: dəqiqədə ' || i || '-ci sorğu');
  end loop;
  r := public.public_rate_take(k, 10, 100, 20000, t0 + interval '20 second');
  perform tests.ok(not (r->>'ok')::boolean, 'limit: 11-ci sorğu eyni dəqiqədə rədd edilir');
  perform tests.ok((public.public_rate_take(k2, 10, 100, 20000, t0)->>'ok')::boolean, 'limit: başqa mənbəyə təsir etmir');
  perform tests.ok((public.public_rate_take(k, 10, 100, 20000, t0 + interval '1 minute')->>'ok')::boolean, 'limit: növbəti dəqiqədə yenə açılır');
  -- Günə qədər doldur: artıq 12 sorğu sayılıb (rədd olunan da sayılır); daha 88 sorğu müxtəlif dəqiqələrdə.
  for i in 1..88 loop
    perform public.public_rate_take(k, 10, 100, 20000, t0 + make_interval(mins => 2 + i / 8));
  end loop;
  perform tests.ok(not (public.public_rate_take(k, 10, 100, 20000, t0 + interval '3 hour')->>'ok')::boolean, 'limit: gündə 100-dən sonra rədd');
  perform tests.ok((public.public_rate_take(k, 10, 100, 20000, t0 + interval '1 day')->>'ok')::boolean, 'limit: növbəti gün yenə açılır');
  perform tests.ok((select count(*) from public.public_rate_hits where key = k) = 2, 'limit: mənbə başına gündə bir sətir (102 sorğu → 2 sətir)');
  perform tests.ok(not exists (select 1 from public.public_rate_hits where key !~ '^[0-9a-f]{64}$'), 'limit: cədvəldə yalnız heş saxlanır');

  -- Gündəlik yeni mənbə həddi: cədvəl bir mənbədən (çoxlu IP-dən) sonsuz böyüyə bilməz.
  perform tests.ok((public.public_rate_take(repeat('01', 32), 10, 100, 3, t1)->>'ok')::boolean
               and (public.public_rate_take(repeat('02', 32), 10, 100, 3, t1)->>'ok')::boolean
               and (public.public_rate_take(repeat('03', 32), 10, 100, 3, t1)->>'ok')::boolean, 'limit: həddə qədər yeni mənbələr');
  r := public.public_rate_take(repeat('04', 32), 10, 100, 3, t1);
  perform tests.ok(not (r->>'ok')::boolean and r->>'reason' = 'capacity', 'limit: gündəlik yeni mənbə həddi aşılanda rədd (capacity)');
  perform tests.ok((public.public_rate_take(repeat('01', 32), 10, 100, 3, t1 + interval '1 minute')->>'ok')::boolean, 'limit: hədd dolanda köhnə mənbə davam edir');
  perform tests.ok((select count(*) from public.public_rate_hits where day = '2026-12-20') = 3, 'limit: hədd aşılanda sətir yaranmır');
  perform public.public_rate_take(repeat('05', 32), 10, 100, 3, t1);
  perform tests.ok((select count(*) from public.audit_events where kind = 'public_rate_capacity' and detail->>'day' = '2026-12-20') = 1
               and (select student_id is null from public.audit_events where kind = 'public_rate_capacity' and detail->>'day' = '2026-12-20'),
                   'limit: hədd aşılanda audit-ə gündə yalnız bir qeyd (admin audit jurnalında görünür)');

  -- Təmizləmə: 2 gündən köhnə sətirlər (və gündəlik sayğaclar) silinir, bugünkü qalır.
  insert into public.public_rate_hits (key, day, day_hits, min_start, min_hits)
  values (k2, (now() at time zone 'utc')::date - 3, 5, now() - interval '3 day', 1),
         (repeat('ef', 32), (now() at time zone 'utc')::date, 1, now(), 1);
  insert into public.public_rate_days (day, keys) values ((now() at time zone 'utc')::date - 3, 1) on conflict do nothing;
  r := public.maintenance_cleanup();
  perform tests.ok((r->>'rate_hits')::int >= 1
               and not exists (select 1 from public.public_rate_hits where day < (now() at time zone 'utc')::date - 2)
               and not exists (select 1 from public.public_rate_days where day < (now() at time zone 'utc')::date - 2), 'limit: maintenance_cleanup köhnə sətirləri silir');
  perform tests.ok(exists (select 1 from public.public_rate_hits where key = repeat('ef', 32)), 'limit: bugünkü sətir qalır');
  perform tests.ok(not has_function_privilege('anon', 'public.public_rate_take(text, integer, integer, integer, timestamp with time zone)', 'execute'), 'limit funksiyası klientə açıq deyil');
end $$;

-- ============ 6. onboarding/complete ============
do $$
declare s uuid := '00000000-0000-0000-0000-0000000017a1'; sk uuid := '00000000-0000-0000-0000-0000000017a2';
        h jsonb := '{"goal":"dq","dailyMinutes":20,"level":"some"}';
        ok_diag jsonb; r jsonb; r2 jsonb; p public.profiles;
begin
  ok_diag := jsonb_build_array(
    jsonb_build_object('question', md5('f17q1')::uuid, 'chosen', 1, 'ms', 4000),
    jsonb_build_object('question', md5('f17q5')::uuid, 'chosen', 3, 'ms', 2500));
  perform tests.ok(public.complete_onboarding(gen_random_uuid(), null, null)->>'error' = 'no_profile', 'onboarding: profil yoxdur');
  perform tests.ok(public.complete_onboarding('00000000-0000-0000-0000-0000000017a3', null, null)->>'error' = 'consent_required', 'onboarding: razılıq tələb olunur');
  perform tests.ok(public.complete_onboarding('00000000-0000-0000-0000-0000000017a4', null, null)->>'error' = 'suspended', 'onboarding: dayandırılmış hesab');
  perform tests.ok(public.complete_onboarding(s, '{"goal":"phd","dailyMinutes":20,"level":"some"}', null)->>'error' = 'bad_hooks', 'onboarding: naməlum hədəf');
  perform tests.ok(public.complete_onboarding(s, '{"goal":"dq","dailyMinutes":15,"level":"some"}', null)->>'error' = 'bad_hooks', 'onboarding: naməlum gündəlik vaxt');
  perform tests.ok(public.complete_onboarding(s, '"dq"', null)->>'error' = 'bad_hooks', 'onboarding: hooks obyekt olmalıdır');
  perform tests.ok(public.complete_onboarding(s, h, '{"a":1}')->>'error' = 'bad_diagnostic', 'onboarding: diagnostic massiv olmalıdır');
  perform tests.ok(public.complete_onboarding(s, h, jsonb_build_array(jsonb_build_object('question', md5('f17q6')::uuid, 'chosen', 0, 'ms', 1)))->>'error' = 'bad_diagnostic', 'onboarding: diaqnostika olmayan sual');
  perform tests.ok(public.complete_onboarding(s, h, jsonb_build_array(jsonb_build_object('question', md5('f17q4')::uuid, 'chosen', 0, 'ms', 1)))->>'error' = 'bad_diagnostic', 'onboarding: dərc olunmamış sual');
  perform tests.ok(public.complete_onboarding(s, h, jsonb_build_array(jsonb_build_object('question', md5('f17q1')::uuid, 'chosen', 0, 'ms', 1),
                                                                     jsonb_build_object('question', md5('f17q1')::uuid, 'chosen', 1, 'ms', 1)))->>'error' = 'bad_diagnostic', 'onboarding: təkrarlanan sual');
  perform tests.ok(public.complete_onboarding(s, h, (select jsonb_agg(jsonb_build_object('question', md5('f17q' || i)::uuid, 'chosen', 0, 'ms', 1)) from generate_series(7, 17) i))->>'error' = 'bad_diagnostic', 'onboarding: 10-dan çox cavab');
  perform tests.ok(public.complete_onboarding(s, h, jsonb_build_array(jsonb_build_object('question', md5('f17q1')::uuid, 'chosen', 6, 'ms', 1)))->>'error' = 'bad_diagnostic', 'onboarding: variant 0..5 olmalıdır');
  perform tests.ok(public.complete_onboarding(s, h, jsonb_build_array(jsonb_build_object('question', 'x', 'chosen', 0, 'ms', 1)))->>'error' = 'bad_diagnostic', 'onboarding: zədəli element');
  perform tests.ok(public.complete_onboarding(s, h, jsonb_build_array(jsonb_build_object('question', md5('f17q1')::uuid, 'chosen', 4, 'ms', 1)))->>'error' = 'bad_diagnostic', 'onboarding: 4 variantlı sualda variant 4 (public/diagnostic/answer kimi rədd)');
  perform tests.ok(public.complete_onboarding(s, h, jsonb_build_array(jsonb_build_object('question', md5('f17q1')::uuid, 'chosen', 0, 'ms', -1)))->>'error' = 'bad_diagnostic', 'onboarding: mənfi vaxt');
  perform tests.ok((select onboarding_done_at is null from public.profiles where id = s), 'onboarding: rədd olunan çağırış heç nə yazmır');

  r := public.complete_onboarding(s, h, ok_diag);
  perform tests.ok(r->>'error' is null and r->>'onboarding_done_at' is not null, 'onboarding: uğurlu çağırış');
  perform tests.ok((r->'diagnostic'->>'total')::int = 2 and (r->'diagnostic'->>'correct')::int = 1, 'onboarding: server özü yoxlayır (1 düz, 1 səhv)');
  perform tests.ok(r->'diagnostic'->'bySubject' = '[{"subject":"f17a","correct":true},{"subject":"f17b","correct":false}]'::jsonb, 'onboarding: fənn üzrə nəticə (göndərilən sırada)');
  select * into p from public.profiles where id = s;
  perform tests.ok(p.study_prefs = h and p.diagnostic_result = r->'diagnostic' and p.onboarding_done_at = (r->>'onboarding_done_at')::timestamptz, 'onboarding: profilə yazılır');
  perform tests.ok(not exists (select 1 from public.test_sessions where student_id = s) and not exists (select 1 from public.srs_cards where student_id = s),
                   'onboarding: test sessiyası və SRS kartı yaranmır (öyrənmə tarixçəsinə düşmür)');
  -- İdempotent: təkrar (başqa gövdə ilə də) ilk yazılanı qaytarır.
  r2 := public.complete_onboarding(s, '{"goal":"magistr","dailyMinutes":40,"level":"strong"}', null);
  perform tests.ok(r2 = r, 'onboarding: təkrar çağırış eyni cavabı qaytarır');
  perform tests.ok((select study_prefs = h from public.profiles where id = s), 'onboarding: ilk yazılan saxlanır');

  -- Atlamış istifadəçi.
  r := public.complete_onboarding(sk, null, '[]');
  perform tests.ok(r->>'onboarding_done_at' is not null and r->'diagnostic' = 'null'::jsonb, 'onboarding: atlanıbsa da tarix yazılır, nəticə null');
  perform tests.ok((select study_prefs is null and diagnostic_result is null from public.profiles where id = sk), 'onboarding: atlanıbsa sahələr boş qalır');
  perform tests.ok(not has_function_privilege('authenticated', 'public.complete_onboarding(uuid, jsonb, jsonb)', 'execute'), 'onboarding funksiyası klientə açıq deyil');
end $$;

-- ============ 7. Tur statusu ============
do $$
declare s uuid := '00000000-0000-0000-0000-0000000017a1'; r jsonb; t1 timestamptz;
begin
  r := public.set_tour_done(s, true);
  t1 := (r->>'tour_done_at')::timestamptz;
  perform tests.ok(t1 is not null and (select tour_done_at = t1 from public.profiles where id = s), 'tur: done=true tarix yazır');
  perform tests.ok((public.set_tour_done(s, true)->>'tour_done_at')::timestamptz = t1, 'tur: təkrar true ilk tarixi saxlayır');
  r := public.set_tour_done(s, false);
  perform tests.ok(r->'tour_done_at' = 'null'::jsonb and (select tour_done_at is null from public.profiles where id = s), 'tur: done=false sıfırlayır');
  perform tests.ok(public.set_tour_done(gen_random_uuid(), true)->>'error' = 'no_profile', 'tur: profil yoxdur');
  perform tests.ok(public.set_tour_done('00000000-0000-0000-0000-0000000017a4', true)->>'error' = 'suspended', 'tur: dayandırılmış hesab');
  perform tests.ok(not has_function_privilege('authenticated', 'public.set_tour_done(uuid, boolean)', 'execute'), 'tur funksiyası klientə açıq deyil');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
