-- V1 öyrənmə dövrəsi: irəliləyiş xülasəsi (my_progress) və sual xətası bildirişi (report_question).
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000015a1', 'a15@test.az', '{"display_name":"Tələbə"}'),
  ('00000000-0000-0000-0000-0000000015b1', 'b15@test.az', '{"display_name":"Başqa tələbə"}'),
  ('00000000-0000-0000-0000-0000000015c1', 't15@test.az', '{"display_name":"Müəllim"}');
update public.profiles set role = 'teacher' where id = '00000000-0000-0000-0000-0000000015c1';
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000015%';
update public.app_config set free_access = false;
insert into public.subjects (id, name) values ('f15', 'Dövrə');
insert into public.topics (id, subject_id, name, sort, free) values
  ('15000000-0000-0000-0000-000000000001', 'f15', 'Pulsuz mövzu', 1, true),
  ('15000000-0000-0000-0000-000000000002', 'f15', 'Ödənişli mövzu', 2, false),
  ('15000000-0000-0000-0000-000000000003', 'f15', 'Boş mövzu', 3, false);
insert into public.questions (id, topic_id, stem, options, answer_index, explanation, status)
select md5('f15q' || i)::uuid,
       case when i <= 4 then '15000000-0000-0000-0000-000000000001'::uuid else '15000000-0000-0000-0000-000000000002'::uuid end,
       'Sual ' || i, '["A","B","C","D"]'::jsonb, 0::smallint, 'İzah', 'published'
from generate_series(1, 6) i;
insert into public.questions (topic_id, stem, options, answer_index, status)
values ('15000000-0000-0000-0000-000000000001', 'Qaralama', '["x","y"]', 0, 'draft');

-- ============ 1. İrəliləyiş xülasəsi ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000015a1'; b uuid := '00000000-0000-0000-0000-0000000015b1';
        r jsonb; free_t jsonb; paid_t jsonb; empty_t jsonb;
begin
  -- Kartlar: 1-ci sual vaxtı çatıb və son cavab düz, 2-ci gələcəkdə və səhv, 3-cü "yeni" (state 0) vəziyyətdə.
  insert into public.srs_cards (student_id, question_id, card, last_correct) values
    (a, md5('f15q1')::uuid, jsonb_build_object('due', (now() - interval '1 day')::text, 'state', 2), true),
    (a, md5('f15q2')::uuid, jsonb_build_object('due', (now() + interval '3 day')::text, 'state', 2), false),
    (a, md5('f15q3')::uuid, jsonb_build_object('due', (now() - interval '1 day')::text, 'state', 0), true),
    (b, md5('f15q4')::uuid, jsonb_build_object('due', (now() - interval '1 day')::text, 'state', 2), true);

  r := public.my_progress(a);
  select x into free_t from jsonb_array_elements(r) x where x->>'topic_id' = '15000000-0000-0000-0000-000000000001';
  select x into paid_t from jsonb_array_elements(r) x where x->>'topic_id' = '15000000-0000-0000-0000-000000000002';
  select x into empty_t from jsonb_array_elements(r) x where x->>'topic_id' = '15000000-0000-0000-0000-000000000003';
  perform tests.ok((free_t->>'total')::int = 4, 'irəliləyiş: yalnız dərc olunmuş suallar sayılır (qaralama yox)');
  perform tests.ok((free_t->>'seen')::int = 3, 'irəliləyiş: görülmüş suallar yalnız tələbənin öz kartlarıdır');
  perform tests.ok((free_t->>'correct')::int = 2, 'irəliləyiş: son cavabı düz olanlar');
  perform tests.ok((free_t->>'due')::int = 1, 'irəliləyiş: vaxtı çatmış kart (yeni və gələcək kart sayılmır)');
  perform tests.ok((free_t->>'open')::boolean, 'irəliləyiş: pulsuz mövzu açıqdır');
  perform tests.ok(not (paid_t->>'open')::boolean and (paid_t->>'total')::int = 2, 'irəliləyiş: ödənişli mövzu bağlı görünür, sayı məlumdur');
  perform tests.ok((empty_t->>'total')::int = 0 and (empty_t->>'seen')::int = 0, 'irəliləyiş: sualsız mövzu sıfırla qayıdır');
  perform tests.ok(r::text not like '%Sual %' and r::text not like '%answer%', 'irəliləyiş: sual mətni və cavab qaytarılmır');

  insert into public.enrollments (student_id, subject_id, access_until) values (a, 'f15', now() + interval '10 day');
  select x into paid_t from jsonb_array_elements(public.my_progress(a)) x where x->>'topic_id' = '15000000-0000-0000-0000-000000000002';
  perform tests.ok((paid_t->>'open')::boolean, 'irəliləyiş: abunədən sonra ödənişli mövzu açılır');
  perform tests.ok(not has_function_privilege('authenticated', 'public.my_progress(uuid)', 'execute'), 'irəliləyiş funksiyası klientə açıq deyil');
end $$;

-- ============ 2. Sual xətası bildirişi ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000015a1'; b uuid := '00000000-0000-0000-0000-0000000015b1';
        t uuid := '00000000-0000-0000-0000-0000000015c1'; q1 uuid := md5('f15q1')::uuid; q2 uuid := md5('f15q2')::uuid;
        s uuid; r jsonb;
begin
  perform public.claim_device(a, 'device-15-AAAA');
  r := public.report_question(a, q1, 'typo', 'Hərf səhvi');
  perform tests.ok(r->>'error' = 'not_found', 'bildiriş: tələbəyə göstərilməmiş sual bildirilə bilmir');

  s := (public.create_session(a, 'device-15-AAAA', 'topic', 'f15', array[q1, q2], 1)->>'session_id')::uuid;
  perform public.next_question(a, 'device-15-AAAA', s);
  perform tests.ok(public.report_question(a, q1, 'bad', null)->>'error' = 'bad_reason', 'bildiriş: naməlum səbəb rədd edilir');
  perform tests.ok(public.report_question(a, q1, 'typo', repeat('x', 501))->>'error' = 'bad_note', 'bildiriş: uzun qeyd rədd edilir');
  r := public.report_question(a, q1, 'typo', '  Hərf səhvi  ');
  perform tests.ok((r->>'ok')::boolean, 'bildiriş: görülmüş sual üçün qəbul olunur');
  perform tests.ok((select note from public.question_reports where question_id = q1 and student_id = a) = 'Hərf səhvi', 'bildiriş: qeyd kənar boşluqsuz saxlanır');
  perform public.report_question(a, q1, 'wrong_answer', null);
  perform tests.ok((select count(*) from public.question_reports where question_id = q1 and student_id = a) = 1
    and (select reason from public.question_reports where question_id = q1 and student_id = a) = 'wrong_answer',
    'bildiriş: təkrar göndəriş əvvəlkini yeniləyir (bir tələbə, bir sual, bir bildiriş)');
  perform tests.ok(public.report_question(b, q1, 'typo', null)->>'error' = 'not_found', 'bildiriş: başqa tələbə görmədiyi sualı bildirə bilmir');

  perform tests.ok(public.staff_question_reports(a)->>'error' = 'forbidden', 'bildiriş siyahısı: tələbəyə bağlıdır');
  r := public.staff_question_reports(t, 'f15');
  perform tests.ok(jsonb_array_length(r->'reports') = 1 and (r->'reports'->0->>'count')::int = 1
    and r->'reports'->0->>'topic' = 'Pulsuz mövzu', 'bildiriş siyahısı: müəllim açıq bildirişləri sual üzrə görür');
  perform tests.ok(public.staff_resolve_reports(a, q1, 'fixed')->>'error' = 'forbidden', 'bildirişi bağlamaq: tələbəyə bağlıdır');
  perform tests.ok(public.staff_resolve_reports(t, q1, 'done')->>'error' = 'bad_status', 'bildirişi bağlamaq: naməlum status rədd edilir');
  perform tests.ok((public.staff_resolve_reports(t, q1, 'fixed')->>'resolved')::int = 1, 'bildirişi bağlamaq: müəllim düzəldildi kimi qeyd edir');
  perform tests.ok(jsonb_array_length(public.staff_question_reports(t, 'f15')->'reports') = 0, 'bildiriş siyahısı: bağlanmış bildiriş siyahıdan çıxır');
  perform tests.ok(not has_function_privilege('authenticated', 'public.report_question(uuid, uuid, text, text)', 'execute'), 'bildiriş funksiyası klientə açıq deyil');
  perform tests.ok(not has_table_privilege('authenticated', 'public.question_reports', 'insert'), 'bildiriş cədvəlinə klient birbaşa yaza bilmir');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
