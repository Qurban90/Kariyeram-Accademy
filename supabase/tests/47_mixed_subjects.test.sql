-- Çoxfənli qarışıq test (migrasiya 20261222000001_mixed_subjects): mixed_candidates, create_session (p_subject = null),
-- finish_session (gündəlik, by_topic.subject, nailiyyətin fənni), subject_ids oxuyanları və icazələr.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000047' || c)::uuid $$;
create function pg_temp.t(c text) returns uuid language sql immutable as $$ select ('47000000-0000-0000-0000-0000000000' || c)::uuid $$;
-- Mövzunun ilk p_n sualı.
create function pg_temp.qs(c text, p_n int) returns uuid[] language sql immutable as
$$ select array_agg(md5('q47-' || c || '-' || i)::uuid order by i) from generate_series(1, p_n) i $$;

insert into auth.users (id, email, raw_user_meta_data)
select pg_temp.u(c), 'u47' || c || '@test.az', '{"display_name":"Qarışıq Tələbə"}' from unnest(array['a1', 'b1', 'b2', 'b3', 'c1']) c;
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000047%';
select public.claim_device(pg_temp.u(c), 'dev47-' || c) from unnest(array['a1', 'b1', 'b2', 'b3', 'c1']) c;

insert into public.subjects (id, name) values ('az47', 'Az dili 47'), ('in47', 'İnformatika 47'), ('qa47', 'Qanun 47');
-- a1, a2: az47 (pulsuz); b1: in47 (pulsuz); b2: in47 (ödənişli); c1: qa47 (ödənişli); d1: sualsız; d2: yalnız qaralama.
insert into public.topics (id, subject_id, name, free) values
  (pg_temp.t('a1'), 'az47', 'Fonetika', true), (pg_temp.t('a2'), 'az47', 'Leksika', true),
  (pg_temp.t('b1'), 'in47', 'Excel', true), (pg_temp.t('b2'), 'in47', 'Şəbəkə', false),
  (pg_temp.t('c1'), 'qa47', 'Konstitusiya', false),
  (pg_temp.t('d1'), 'az47', 'Boş mövzu', true), (pg_temp.t('d2'), 'az47', 'Qaralama', true);
insert into public.questions (id, topic_id, stem, options, answer_index, status)
select md5('q47-' || c || '-' || i)::uuid, pg_temp.t(c), '[DEMO] ' || c || i, '["A","B","C","D"]'::jsonb, 0,
       case when c = 'd2' then 'draft' else 'published' end::public.question_status
from unnest(array['a1', 'a2', 'b1', 'b2', 'c1', 'd2']) c, generate_series(1, 10) i;

-- Sessiyanın bütün suallarına p_ok sayda düz, qalanı səhv cavab yazıb bitirir (Edge axını olmadan).
create function pg_temp.fin(p_user uuid, p_sess uuid, p_ok int) returns jsonb language plpgsql as $$
begin
  insert into public.answers (session_id, question_id, position, chosen, correct, ms)
  select s.id, u.qid, u.ord, case when u.ord <= p_ok then 0 else 1 end, u.ord <= p_ok, 5000
  from public.test_sessions s, unnest(s.question_ids) with ordinality as u (qid, ord) where s.id = p_sess;
  return public.finish_session(p_user, p_sess);
end $$;

-- ============ 1. İcazələr, sütun, imza ============
do $$
declare f text;
begin
  foreach f in array array['public.mixed_candidates(uuid,uuid[])', 'public.candidates_json(uuid,text,uuid[])', 'public.create_session(uuid,text,public.session_mode,text,uuid[],bigint,int)',
      'public.finish_session(uuid,uuid)', 'public.finished_today(uuid,text)', 'public.board_rows(uuid,text)', 'public.export_my_data(uuid)'] loop
    perform tests.ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
      and has_function_privilege('service_role', f, 'execute'), '47: yalnız service_role: ' || f);
    perform tests.ok((select prosecdef and proconfig @> array['search_path=public'] from pg_proc where oid = f::regprocedure), '47: definer + sabit search_path: ' || f);
  end loop;
  perform tests.ok((select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'create_session') = 1, '47: create_session bir imzadadır (overload yoxdur)');
  perform tests.ok(has_column_privilege('authenticated', 'public.test_sessions', 'subject_ids', 'select'), '47: subject_ids klientə oxunur');
  perform tests.ok(not has_column_privilege('anon', 'public.test_sessions', 'subject_ids', 'select')
    and not has_column_privilege('authenticated', 'public.test_sessions', 'seed', 'select')
    and not has_column_privilege('authenticated', 'public.test_sessions', 'question_ids', 'select')
    and not has_column_privilege('authenticated', 'public.test_sessions', 'subject_ids', 'update'), '47: seed/question_ids bağlı qalır, yazma yoxdur');
end $$;

-- ============ 2. mixed_candidates: namizədlər və rədd səbəbləri; giriş hər fənn üçün ayrıca ============
do $$
declare a uuid := pg_temp.u('a1'); r jsonb;
begin
  insert into public.srs_cards (student_id, question_id, card, last_correct) values (a, (pg_temp.qs('b1', 1))[1], '{"reps":3}', false);
  r := public.mixed_candidates(a, array[pg_temp.t('a1'), pg_temp.t('b1'), pg_temp.t('b1')]);
  perform tests.ok(jsonb_array_length(r->'items') = 20, '47: iki fənnin seçilmiş mövzularının sualları (təkrar mövzu sayılmır)');
  perform tests.ok((select count(*) from jsonb_array_elements(r->'items') x where x->>'subject_id' = 'in47' and x->>'topic_id' = pg_temp.t('b1')::text) = 10, '47: hər sualın öz fənni');
  perform tests.ok((select x->'card'->>'reps' = '3' and (x->>'last_correct')::boolean = false and x->>'last_seen' is not null
    from jsonb_array_elements(r->'items') x where x->>'id' = (pg_temp.qs('b1', 1))[1]::text), '47: FSRS kartı sualla gəlir');
  perform tests.ok(r::text not like '%answer_index%' and r::text not like '%[DEMO]%', '47: sual mətni və açar yoxdur');

  perform tests.ok(public.mixed_candidates(a, array[pg_temp.t('a1'), pg_temp.t('ff')])->>'error' = 'not_found', '47: naməlum mövzu bütün sorğunu dayandırır');
  perform tests.ok(public.mixed_candidates(a, array[pg_temp.t('a1'), pg_temp.t('b2')]) = '{"error":"forbidden"}'::jsonb, '47: bağlı mövzu bütün sorğunu dayandırır');
  perform tests.ok(public.mixed_candidates(a, array[pg_temp.t('a1'), pg_temp.t('d1')])->>'error' = 'no_questions', '47: sualsız mövzu');
  perform tests.ok(public.mixed_candidates(a, array[pg_temp.t('a1'), pg_temp.t('d2')])->>'error' = 'no_questions', '47: dərc olunmamış mövzu');
  perform tests.ok(public.mixed_candidates(a, '{}')->>'error' = 'bad_topicIds' and public.mixed_candidates(a, null)->>'error' = 'bad_topicIds'
    and public.mixed_candidates(a, array(select gen_random_uuid() from generate_series(1, 51)))->>'error' = 'bad_topicIds', '47: 1..50 mövzu');

  insert into public.enrollments (student_id, subject_id, access_until) values (a, 'in47', now() + interval '1 day');
  perform tests.ok(jsonb_array_length(public.mixed_candidates(a, array[pg_temp.t('a1'), pg_temp.t('b2')])->'items') = 20, '47: abunə öz fənnini açır');
  perform tests.ok(public.mixed_candidates(a, array[pg_temp.t('b2'), pg_temp.t('c1')])->>'error' = 'forbidden', '47: bir fənnin abunəsi başqa fənni açmır');
  update public.app_config set free_access = true;
  perform tests.ok(jsonb_array_length(public.mixed_candidates(a, array[pg_temp.t('b2'), pg_temp.t('c1')])->'items') = 20, '47: pulsuz mərhələdə hamısı açıqdır');
  update public.app_config set free_access = false;
  update public.enrollments set access_until = now() - interval '1 second' where student_id = a;
  perform tests.ok(public.mixed_candidates(a, array[pg_temp.t('b2')])->>'error' = 'forbidden', '47: vaxtı keçmiş abunə bağlıdır');
end $$;

-- ============ 3. create_session: fənlər suallardan tapılır, giriş yenidən yoxlanır; köhnə çağırış dəyişmir ============
do $$
declare a uuid := pg_temp.u('a1'); r jsonb; s public.test_sessions; v_old uuid;
begin
  -- Köhnə Edge kodu: 7 adlı parametr, bir fənn.
  r := public.create_session(p_student => a, p_device => 'dev47-a1', p_mode => 'mixed', p_subject => 'az47',
    p_question_ids => pg_temp.qs('a1', 2) || pg_temp.qs('a2', 2), p_seed => 1, p_time_limit_s => null);
  select * into s from public.test_sessions where id = (r->>'session_id')::uuid; v_old := s.id;
  perform tests.ok(r->'subjects' = '["az47"]' and s.subject_id = 'az47' and s.subject_ids is null and s.total = 4, '47: köhnə çağırış: tək fənn, subject_ids null');
  perform tests.ok(public.create_session(a, 'dev47-a1', 'mixed', 'az47', pg_temp.qs('a1', 1) || pg_temp.qs('b1', 1), 1)->>'error' = 'invalid_questions', '47: köhnə çağırışda başqa fənnin sualı yenə rədd olunur');

  r := public.create_session(a, 'dev47-a1', 'mixed', null, pg_temp.qs('a1', 1) || pg_temp.qs('b1', 3) || pg_temp.qs('a2', 1), 7);
  select * into s from public.test_sessions where id = (r->>'session_id')::uuid;
  perform tests.ok((r->>'total')::int = 5 and r->'subjects' = '["in47","az47"]', '47: cavabda fənlər, ən çox sualı olan birinci');
  perform tests.ok(s.subject_id = 'in47' and s.subject_ids = array['in47', 'az47'] and s.mode = 'mixed' and s.time_limit_s is null, '47: subject_id və subject_ids yazıldı');
  perform tests.ok((select state from public.test_sessions where id = v_old) = 'abandoned', '47: əvvəlki aktiv sessiya bağlandı');
  perform tests.ok(public.create_session(a, 'dev47-a1', 'mixed', null, pg_temp.qs('b1', 2) || pg_temp.qs('a1', 2), 7)->'subjects' = '["in47","az47"]', '47: bərabərlikdə testdə əvvəl gələn fənn');

  r := public.create_session(a, 'dev47-a1', 'mixed', null, pg_temp.qs('a1', 2), 7);
  perform tests.ok(r->'subjects' = '["az47"]' and (select subject_ids is null and subject_id = 'az47' from public.test_sessions where id = (r->>'session_id')::uuid), '47: hamısı bir fəndəndirsə subject_ids null');

  perform tests.ok(public.create_session(a, 'dev47-a1', 'mixed', null, pg_temp.qs('a1', 1) || pg_temp.qs('b2', 1), 7)->>'error' = 'invalid_questions', '47: girişi olmayan sual rədd olunur');
  perform tests.ok(public.create_session(a, 'dev47-a1', 'mixed', null, pg_temp.qs('a1', 1) || pg_temp.qs('d2', 1), 7)->>'error' = 'invalid_questions', '47: qaralama sual rədd olunur');
  perform tests.ok(public.create_session(a, 'dev47-a1', 'mixed', null, array[gen_random_uuid()], 7)->>'error' = 'invalid_questions', '47: naməlum sual rədd olunur');
  perform tests.ok(public.create_session(a, 'dev47-a1', 'topic', null, pg_temp.qs('a1', 1), 7)->>'error' = 'bad_request'
    and public.create_session(a, 'dev47-a1', 'exam', null, pg_temp.qs('a1', 1), 7)->>'error' = 'bad_request', '47: fənsiz yalnız mixed');
  perform tests.ok(public.create_session(a, 'başqa-cihaz', 'mixed', null, pg_temp.qs('a1', 1), 7)->>'error' = 'device_not_active', '47: cihaz yoxlaması qalır');
end $$;

-- ============ 4. finish_session: gündəlik, by_topic.subject, mövzu nailiyyətinin öz fənni, idempotentlik ============
do $$
declare a uuid := pg_temp.u('c1'); v_id uuid; r jsonb; r2 jsonb; d record;
begin
  -- Hər iki mövzunun bütün 10 sualı (mövzu nailiyyəti şərti); say bərabərdir, birinci gələn in47 əsas fəndir.
  v_id := (public.create_session(a, 'dev47-c1', 'mixed', null, pg_temp.qs('b1', 10) || pg_temp.qs('a1', 10), 3)->>'session_id')::uuid;
  perform tests.ok((select subject_id from public.test_sessions where id = v_id) = 'in47', '47: əsas fənn in47');
  r := pg_temp.fin(a, v_id, 12);
  perform tests.ok(r->'by_topic'->(pg_temp.t('a1')::text) @> '{"name":"Fonetika","subject":"az47","total":10,"correct":2,"wrong":8,"blank":0}', '47: by_topic: mövzunun öz fənni (az47)');
  perform tests.ok(r->'by_topic'->(pg_temp.t('b1')::text)->>'subject' = 'in47', '47: by_topic: mövzunun öz fənni (in47)');
  select title, payload into d from public.diary_entries where student_id = a and kind = 'test';
  perform tests.ok(d.title = 'Qarışıq test · İnformatika 47, Az dili 47', '47: gündəlik başlığı bütün fənləri yazır');
  perform tests.ok(d.payload->>'session_id' = v_id::text and d.payload->'by_topic'->(pg_temp.t('a1')::text)->>'subject' = 'az47', '47: gündəlik məlumatı');
  perform tests.ok((select count(*) from jsonb_array_elements(r->'milestones') m where m->>'kind' = 'topic_done') = 2
    and exists (select 1 from jsonb_array_elements(r->'milestones') m where m->'payload' @> '{"topic_name":"Fonetika","subject_name":"Az dili 47"}')
    and exists (select 1 from jsonb_array_elements(r->'milestones') m where m->'payload' @> '{"topic_name":"Excel","subject_name":"İnformatika 47"}'), '47: mövzu nailiyyətində mövzunun öz fənni');
  r2 := public.finish_session(a, v_id);
  perform tests.ok((r2->>'already')::boolean and (select count(*) from public.diary_entries where student_id = a) = 1, '47: təkrar bitirmə idempotentdir');
  perform tests.ok(jsonb_array_length(public.session_review(a, v_id)->'items') = 20, '47: icmal bütün fənlərin suallarını verir');

  -- Tək fənli başlıq əvvəlki kimidir.
  v_id := (public.create_session(a, 'dev47-c1', 'mixed', 'az47', pg_temp.qs('a2', 2), 3)->>'session_id')::uuid;
  perform pg_temp.fin(a, v_id, 1);
  perform tests.ok(exists (select 1 from public.diary_entries where student_id = a and title = 'Az dili 47 · Qarışıq test'), '47: tək fənli başlıq dəyişmir');
end $$;

-- ============ 5. Fənn üzrə oxuyanlar ============
do $$
declare a uuid := pg_temp.u('c1'); x text; v_id uuid; r jsonb;
begin
  -- Üç başqa tələbə: çoxfənli testdə əsas fənn az47, ikinci in47.
  foreach x in array array['b1', 'b2', 'b3'] loop
    v_id := (public.create_session(pg_temp.u(x), 'dev47-' || x, 'mixed', null, pg_temp.qs('a1', 3) || pg_temp.qs('b1', 2), 5)->>'session_id')::uuid;
    perform pg_temp.fin(pg_temp.u(x), v_id, 4);
  end loop;
  perform tests.ok(public.finished_today(a, 'az47') = 3 and public.finished_today(a, 'in47') = 3, '47: bu gün: test hər iki fəndə sayılır (tələbə bir dəfə)');
  perform tests.ok(public.finished_today(pg_temp.u('b1'), 'in47') = 3, '47: bu gün: özü sayılmır (b2, b3, c1)');
  perform tests.ok(public.finished_today(a, 'qa47') = 0, '47: bu gün: başqa fənn sayılmır');

  r := public.board_rows(pg_temp.u('b1'), 'in47')->'rows'->0;
  perform tests.ok((r->>'total')::int = 2 and (r->>'correct')::int = 1, '47: lövhə: in47-də yalnız öz sualları');
  r := public.board_rows(pg_temp.u('b1'), 'az47')->'rows'->0;
  perform tests.ok((r->>'total')::int = 3 and (r->>'correct')::int = 3, '47: lövhə: az47-də yalnız öz sualları');
  perform tests.ok((public.board_rows(pg_temp.u('b1'))->'rows'->0->>'total')::int = 5, '47: lövhə: ümumi bütün suallar');

  r := public.export_my_data(pg_temp.u('b1'))->'tests'->0;
  perform tests.ok(r->>'subject' = 'az47' and r->'subjects' = '["az47","in47"]', '47: ixrac: bütün fənlər');
  perform tests.ok(exists (select 1 from jsonb_array_elements(public.export_my_data(a)->'tests') t where t->'subjects' = '["az47"]'), '47: ixrac: tək fənn');

  -- İrəliləyiş sual üzrədir: my_progress hər mövzunu öz fənnində göstərir.
  perform public.srs_apply_batch(pg_temp.u('b1'), jsonb_build_array(
    jsonb_build_object('question', (pg_temp.qs('a1', 1))[1], 'card', '{"reps":1}'::jsonb, 'last_correct', true),
    jsonb_build_object('question', (pg_temp.qs('b1', 1))[1], 'card', '{"reps":1}'::jsonb, 'last_correct', true)));
  perform tests.ok((select count(*) from jsonb_array_elements(public.my_progress(pg_temp.u('b1'))) p
    where p->>'subject_id' in ('az47', 'in47') and (p->>'seen')::int = 1) = 2, '47: irəliləyiş hər fəndə ayrıca');
end $$;

-- ============ 6. candidates_json: 1000-dən çox sual kəsilmir (bir jsonb dəyəri), giriş qaydası candidates ilə eynidir ============
insert into public.subjects (id, name) values ('bg47', 'Böyük fənn 47');
insert into public.topics (id, subject_id, name, free) values (pg_temp.t('e1'), 'bg47', 'Böyük 1', true), (pg_temp.t('e2'), 'bg47', 'Böyük 2', true), (pg_temp.t('e3'), 'bg47', 'Bağlı', false);
insert into public.questions (id, topic_id, stem, options, answer_index, status)
select md5('q47big-' || i)::uuid, pg_temp.t(case when i <= 1200 then 'e1' when i <= 2400 then 'e2' else 'e3' end), '[DEMO] b' || i, '["A","B","C","D"]'::jsonb, 0, 'published'
from generate_series(1, 2410) i;
do $$
declare a uuid := pg_temp.u('a1'); r jsonb;
begin
  insert into public.srs_cards (student_id, question_id, card, last_correct) values (a, md5('q47big-2400')::uuid, '{"reps":2}', true);
  r := public.candidates_json(a, 'bg47');
  perform tests.ok(jsonb_typeof(r) = 'array' and jsonb_array_length(r) = 2400, '47: bir fənnin 2400 açıq sualının hamısı gəlir, bağlı mövzu düşmür');
  perform tests.ok((select count(distinct x->>'id') from jsonb_array_elements(r) x) = 2400, '47: suallar təkrarsızdır');
  perform tests.ok(not exists (select to_jsonb(c) from public.candidates(a, 'bg47') c except select x from jsonb_array_elements(r) x), '47: sətirlər candidates ilə eynidir (sahələr də)');
  perform tests.ok((select x->'card'->>'reps' = '2' and (x->>'last_correct')::boolean from jsonb_array_elements(r) x where x->>'id' = md5('q47big-2400')::uuid::text), '47: FSRS kartı sualla gəlir');
  perform tests.ok(jsonb_array_length(public.candidates_json(a, 'bg47', array[pg_temp.t('e2')])) = 1200, '47: mövzu süzgəci işləyir');
  perform tests.ok(public.candidates_json(a, 'bg47', array[pg_temp.t('e3')]) = '[]' and public.candidates_json(a, 'yoxdur') = '[]', '47: bağlı mövzu və naməlum fənn boş massivdir (null yox)');
  perform tests.ok(jsonb_array_length(public.mixed_candidates(a, array[pg_temp.t('e1'), pg_temp.t('e2'), pg_temp.t('a1')])->'items') = 2410, '47: çoxfənli seçimdə də 1000-dən çox sual kəsilmir');
end $$;

-- ============ 7. Klient aktiv sessiyanın fənlərini oxuyur, başqasınınkını yox ============
select public.create_session(pg_temp.u('a1'), 'dev47-a1', 'mixed', null, pg_temp.qs('a1', 2) || pg_temp.qs('b1', 1), 9);
select set_config('request.jwt.claim.sub', pg_temp.u('a1')::text, true);
set local role authenticated;
do $$
begin
  perform tests.ok((select subject_ids from public.test_sessions where state = 'active') = array['az47', 'in47'], '47: RLS: öz aktiv sessiyasının fənləri');
  perform tests.ok((select count(*) from public.test_sessions where student_id <> auth.uid()) = 0, '47: RLS: başqasının sessiyası görünmür');
end $$;
reset role;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
