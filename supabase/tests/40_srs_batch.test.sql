-- D-205 (migrasiya 20261220000002_srs_batch): FSRS kartlarının toplu oxunması (cards_of) və toplu CAS yazısı
-- (srs_apply_batch). Yalnız service_role; yeni kart yaranır, köhnə dəyər uyğun gəlməyəndə yazılmır və ID qaytarılır.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000040a1', 'a40@test.az', '{"display_name":"Toplu Tələbə"}');
insert into public.subjects (id, name) values ('s40', 'Fənn 40') on conflict do nothing;
insert into public.topics (id, subject_id, name, free) values ('40000000-0000-0000-0000-000000000001', 's40', 'Mövzu 40', true);
insert into public.questions (id, topic_id, stem, options, answer_index, status)
select md5('q40-' || i)::uuid, '40000000-0000-0000-0000-000000000001', 'Sual ' || i, '["A","B","C","D"]'::jsonb, 0, 'published'
from generate_series(1, 3) i;

-- ============ 1. İcazələr ============
do $$
begin
  perform tests.ok(not has_function_privilege('authenticated', 'public.cards_of(uuid,uuid[])', 'execute')
                   and not has_function_privilege('anon', 'public.cards_of(uuid,uuid[])', 'execute')
                   and has_function_privilege('service_role', 'public.cards_of(uuid,uuid[])', 'execute'), '40: cards_of yalnız service_role');
  perform tests.ok(not has_function_privilege('authenticated', 'public.srs_apply_batch(uuid,jsonb)', 'execute')
                   and not has_function_privilege('anon', 'public.srs_apply_batch(uuid,jsonb)', 'execute')
                   and has_function_privilege('service_role', 'public.srs_apply_batch(uuid,jsonb)', 'execute'), '40: srs_apply_batch yalnız service_role');
end $$;

-- ============ 2. Yeni kartlar bir çağırışda; toplu oxu ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000040a1';
  q1 uuid := md5('q40-1')::uuid; q2 uuid := md5('q40-2')::uuid; q3 uuid := md5('q40-3')::uuid; f uuid[];
begin
  f := public.srs_apply_batch(a, jsonb_build_array(
    jsonb_build_object('question', q1, 'card', '{"reps":1}'::jsonb, 'last_correct', true, 'prev', null),
    jsonb_build_object('question', q2, 'card', '{"reps":1}'::jsonb, 'last_correct', false)));
  perform tests.ok(f = '{}'::uuid[], '40: iki yeni kart yazıldı (toqquşma yoxdur)');
  perform tests.ok((select count(*) from public.srs_cards where student_id = a) = 2, '40: bazada 2 kart');
  perform tests.ok((select count(*) from public.cards_of(a, array[q1, q2, q3])) = 2, '40: cards_of yalnız mövcud kartları qaytarır');
  perform tests.ok((select last_correct from public.srs_cards where student_id = a and question_id = q2) = false, '40: last_correct yazılır');
end $$;

-- ============ 3. CAS: köhnə dəyər uyğun gəlməsə yazılmır, ID qaytarılır; qalanı yazılır ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000040a1';
  q1 uuid := md5('q40-1')::uuid; q2 uuid := md5('q40-2')::uuid; q3 uuid := md5('q40-3')::uuid; f uuid[];
begin
  f := public.srs_apply_batch(a, jsonb_build_array(
    jsonb_build_object('question', q1, 'card', '{"reps":2}'::jsonb, 'last_correct', true, 'prev', '{"reps":1}'::jsonb),
    jsonb_build_object('question', q2, 'card', '{"reps":9}'::jsonb, 'last_correct', true, 'prev', '{"reps":7}'::jsonb),
    jsonb_build_object('question', q3, 'card', '{"reps":1}'::jsonb, 'last_correct', true, 'prev', null),
    jsonb_build_object('question', q1, 'card', '{"reps":5}'::jsonb, 'last_correct', true, 'prev', null)));
  perform tests.ok(f = array[q2, q1], '40: toqquşan suallar qaytarılır (köhnə dəyər fərqli; artıq olan kart üçün "yeni")');
  perform tests.ok((select card->>'reps' from public.srs_cards where student_id = a and question_id = q1) = '2', '40: uyğun köhnə dəyərlə yeniləndi');
  perform tests.ok((select card->>'reps' from public.srs_cards where student_id = a and question_id = q2) = '1', '40: toqquşan kart dəyişmədi');
  perform tests.ok((select count(*) from public.srs_cards where student_id = a) = 3, '40: üçüncü kart yarandı');
end $$;

-- ============ 4. Pozuq giriş ============
do $$
declare ok boolean := false;
begin
  begin
    perform public.srs_apply_batch('00000000-0000-0000-0000-0000000040a1', '{"x":1}'::jsonb);
  exception when others then ok := sqlerrm = 'bad_items';
  end;
  perform tests.ok(ok, '40: massiv olmayan giriş rədd edilir');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
