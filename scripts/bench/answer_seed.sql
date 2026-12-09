-- Benchmark məlumatı (yalnız lokal klaster, [DEMO]): 300 tələbə, 2 200 sual, hər tələbəyə 10 bitmiş sessiya × 50 cavab
-- (150 000 cavab, 150 000 baxış), 500 FSRS kartı (150 000), 30 günə yayılmış. Real məzmun yoxdur.
\set ON_ERROR_STOP 1
\set QUIET 1
insert into auth.users (id, email, raw_user_meta_data)
select md5('bench-u' || i)::uuid, 'bench' || i || '@bench.local', jsonb_build_object('display_name', '[DEMO] Tələbə ' || i)
from generate_series(1, 300) i;
select count(*) from (select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles) x;
select count(*) from (select public.claim_device(id, 'bench-device-' || student_no) from public.profiles) x;
update public.app_config set free_access = true;
insert into public.subjects (id, name, sort) values ('bench', '[DEMO] Bench fənni', 999);
insert into public.topics (id, subject_id, name, sort, free)
select md5('bench-t' || t)::uuid, 'bench', '[DEMO] Mövzu ' || t, t, true from generate_series(1, 20) t;
insert into public.questions (id, topic_id, stem, options, answer_index, explanation, status)
select md5('bench-q' || i)::uuid, md5('bench-t' || (1 + i % 20))::uuid, '[DEMO] Sual ' || i, '["A","B","C","D"]'::jsonb,
       (i % 4)::smallint, '[DEMO] İzah', 'published'
from generate_series(1, 2200) i;
-- Tarixçə: istifadəçi u, sessiya k (1..10), sual j (1..50).
insert into public.test_sessions (id, student_id, mode, subject_id, question_ids, seed, state, started_at, finished_at, cursor, result)
select md5('bench-s' || u || '-' || k)::uuid, md5('bench-u' || u)::uuid, 'topic', 'bench',
       array(select md5('bench-q' || (1 + ((u * 37 + k * 50 + j) % 2200)))::uuid from generate_series(1, 50) j),
       u * 100 + k, 'finished', now() - make_interval(days => k * 3), now() - make_interval(days => k * 3), 50,
       '{"total": 50, "correct": 30, "percent": 60.0, "mode": "topic"}'::jsonb
from generate_series(1, 300) u, generate_series(1, 10) k;
insert into public.answers (session_id, question_id, position, chosen, correct, ms, server_ms, answered_at)
select md5('bench-s' || u || '-' || k)::uuid, md5('bench-q' || (1 + ((u * 37 + k * 50 + j) % 2200)))::uuid, j,
       (j % 4)::smallint, j % 3 <> 0, 20000, 20000, now() - make_interval(days => k * 3) + make_interval(secs => j * 20)
from generate_series(1, 300) u, generate_series(1, 10) k, generate_series(1, 50) j;
insert into public.question_views (student_id, question_id, session_id, device_id, viewed_at)
select md5('bench-u' || u)::uuid, md5('bench-q' || (1 + ((u * 37 + k * 50 + j) % 2200)))::uuid, md5('bench-s' || u || '-' || k)::uuid,
       'bench', now() - make_interval(days => k * 3) + make_interval(secs => j * 20)
from generate_series(1, 300) u, generate_series(1, 10) k, generate_series(1, 50) j;
insert into public.srs_cards (student_id, question_id, card, last_correct, last_seen)
select md5('bench-u' || u)::uuid, md5('bench-q' || (1 + ((u * 37 + k * 50 + j) % 2200)))::uuid, '{"state": 2}'::jsonb, true, now()
from generate_series(1, 300) u, generate_series(1, 10) k, generate_series(1, 50) j
on conflict do nothing;
analyze;
