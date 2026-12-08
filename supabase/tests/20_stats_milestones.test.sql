-- Dalğa 3, S2 (CONTRACTS-WAVE-3 1.2, 3, 4): server statistikası (user_stats), nailiyyətlər (feed_events), konspekt
-- oxunuşları, submit_answer / finish_session / library_open-un yeni versiyaları, geriyə doldurma, profile_view (özü).
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000020a1', 'a20@test.az', '{"display_name":"Aysel Məmmədova"}'),
  ('00000000-0000-0000-0000-0000000020a2', 'b20@test.az', '{"display_name":"İmtahançı"}'),
  ('00000000-0000-0000-0000-0000000020a3', 'c20@test.az', '{"display_name":"Köhnə tələbə"}'),
  ('00000000-0000-0000-0000-0000000020a4', 'd20@test.az', '{"display_name":""}');
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000020%';
update public.app_config set free_access = true;
insert into public.subjects (id, name, sort) values ('f20', 'Statistika fənni', 920);
-- T1: 10 sual (mövzu bitirmə), T2: 9 sual (həddən az), T3: 25 sual (imtahan), T4: 40 sual (köhnə tələbə).
insert into public.topics (id, subject_id, name, sort, free) values
  ('20000000-0000-0000-0000-000000000001', 'f20', 'On suallıq mövzu', 1, true),
  ('20000000-0000-0000-0000-000000000002', 'f20', 'Doqquz suallıq mövzu', 2, true),
  ('20000000-0000-0000-0000-000000000003', 'f20', 'İmtahan mövzusu', 3, true),
  ('20000000-0000-0000-0000-000000000004', 'f20', 'Böyük mövzu', 4, true);
insert into public.questions (id, topic_id, stem, options, answer_index, explanation, status)
select md5('f20q' || t || '-' || i)::uuid, ('20000000-0000-0000-0000-00000000000' || t)::uuid,
       '[DEMO] Sual ' || t || '-' || i, '["A","B","C","D"]'::jsonb, (i % 4)::smallint, 'İzah', 'published'
from (values (1, 10), (2, 9), (3, 25), (4, 40)) as x (t, n), generate_series(1, x.n) i;
-- Dərc olunmamış sual mövzu bitirməyə sayılmır.
insert into public.questions (topic_id, stem, options, answer_index, status)
values ('20000000-0000-0000-0000-000000000001', '[DEMO] Qaralama', '["x","y"]', 0, 'draft');

-- Bir sual: next_question → baxış vaxtı geri çəkilir (server vaxtı) → göstərilən sırada düz/səhv/boş cavab.
create function pg_temp.ans(p_user uuid, p_dev text, p_s uuid, p_correct boolean, p_view_ago interval default '30 seconds') returns jsonb
language plpgsql as $$
declare q jsonb; s public.test_sessions; v_q uuid; v_perm int[]; v_disp int; v_key int;
begin
  q := public.next_question(p_user, p_dev, p_s);
  if q ? 'error' or (q->>'done')::boolean then return q; end if;
  v_q := (q->>'question_id')::uuid;
  update public.question_views set viewed_at = now() - p_view_ago where session_id = p_s and question_id = v_q;
  select * into s from public.test_sessions where id = p_s;
  select answer_index into v_key from public.questions where id = v_q;
  v_perm := public._perm(s.seed, v_q, 4);
  v_disp := array_position(v_perm, v_key) - 1;
  return public.submit_answer(p_user, p_dev, p_s, v_q,
    case when p_correct is null then null when p_correct then v_disp else (v_disp + 1) % 4 end::smallint, 1000);
end $$;
create function pg_temp.st(p_user uuid) returns public.user_stats language sql as $$
  select * from public.user_stats where user_id = p_user
$$;
create function pg_temp.today() returns date language sql as $$ select (public._day_start() at time zone 'Asia/Baku')::date $$;

-- ============ 1. Sxem, bağlılıq ============
do $$
declare t text; f text;
begin
  foreach t in array array['public.user_stats', 'public.user_library_reads', 'public.feed_events'] loop
    perform tests.ok((select relrowsecurity from pg_class where oid = t::regclass), t || ': RLS açıqdır');
    perform tests.ok(not exists (select 1 from pg_policies where schemaname || '.' || tablename = t), t || ': klient siyasəti yoxdur');
    perform tests.ok(not has_table_privilege('authenticated', t, 'select') and not has_table_privilege('anon', t, 'select'), t || ': klient oxuya bilmir');
  end loop;
  foreach f in array array['public._stats_on_answer(uuid,integer,boolean,boolean)', 'public._milestone(uuid,text,text,integer,jsonb,boolean)',
                           'public._ms_levels(text)', 'public._baku_today()', 'public._stats_json(uuid,boolean)', 'public._milestones_json(uuid)',
                           'public._card_full(uuid)', 'public.profile_view(uuid,bigint)', 'public.submit_answer(uuid,text,uuid,uuid,smallint,integer)',
                           'public.finish_session(uuid,uuid)', 'public.library_open(uuid,uuid)'] loop
    perform tests.ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
                     and has_function_privilege('service_role', f, 'execute'), f || ': yalnız service_role');
  end loop;
  perform tests.ok(exists (select 1 from pg_indexes where indexname = 'feed_events_user_id'), 'feed_events (user_id, id desc) indeksi');
  perform tests.ok(public._ms_levels('solved') = array[50, 200, 500, 1000, 2500, 5000] and public._ms_levels('streak') = array[7, 30, 100]
                   and public._ms_levels('exam') = array[80, 90, 100], 'hədlər (kontrakt 3.1)');
end $$;

-- ============ 2. Cavab: sayğaclar, vaxt, boş cavab, təkrar göndəriş ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000020a1'; d text := 'device-20-AAAA'; s uuid; r jsonb; st public.user_stats; q uuid;
begin
  perform public.claim_device(a, d);
  s := (public.create_session(a, d, 'topic', 'f20', array(select md5('f20q2-' || i)::uuid from generate_series(1, 5) i), 11)->>'session_id')::uuid;
  perform pg_temp.ans(a, d, s, true);
  st := pg_temp.st(a);
  perform tests.ok(st.answered_total = 1 and st.correct_total = 1 and st.study_ms = 30000, 'cavab: answered, correct, study_ms (server vaxtı 30 s)');
  perform tests.ok(st.active_days = 1 and st.streak_current = 1 and st.streak_longest = 1 and st.last_active_day = pg_temp.today(), 'cavab: ilk aktiv gün, seriya 1');
  perform pg_temp.ans(a, d, s, false, '10 minutes');
  st := pg_temp.st(a);
  perform tests.ok(st.answered_total = 2 and st.correct_total = 1 and st.study_ms = 30000 + 300000, 'cavab: səhv sayılır, sual başına 5 dəqiqə tavanı');
  perform tests.ok(st.active_days = 1 and st.streak_current = 1, 'cavab: eyni gün seriyanı dəyişmir');
  perform pg_temp.ans(a, d, s, null, '20 seconds');
  st := pg_temp.st(a);
  perform tests.ok(st.answered_total = 2 and st.study_ms = 350000, 'boş cavab: sayılmır, amma vaxtı daxildir');
  -- Təkrar göndəriş (şəbəkə təkrarı): out_of_order, sayğac dəyişmir.
  select question_id into q from public.answers where session_id = s and position = 3;
  r := public.submit_answer(a, d, s, q, null, 1000);
  perform tests.ok(r->>'error' = 'out_of_order' and (pg_temp.st(a)).answered_total = 2 and (pg_temp.st(a)).study_ms = 350000, 'təkrar göndəriş: sayğac iki dəfə artmır');
  -- Mövcud davranış dəyişməyib: adi rejim cavabı izah və düz variantla qaytarır.
  r := pg_temp.ans(a, d, s, true);
  perform tests.ok(r ? 'correct_display' and r ? 'explanation' and (r->>'accepted')::boolean, 'submit_answer cavabının forması dəyişməyib');
end $$;

-- ============ 3. Seriya: dünən, boşluq, həd keçidi, təkrarsızlıq ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000020a1'; d text := 'device-20-AAAA'; s uuid; st public.user_stats; n int;
begin
  s := (public.create_session(a, d, 'topic', 'f20', array(select md5('f20q4-' || i)::uuid from generate_series(1, 12) i), 12)->>'session_id')::uuid;
  -- Dünən aktiv idi, seriya 6: bu günün ilk cavabı 7 edir → bir "streak 7" nailiyyəti.
  update public.user_stats set last_active_day = pg_temp.today() - 1, streak_current = 6, streak_longest = 6, active_days = 6 where user_id = a;
  perform pg_temp.ans(a, d, s, true);
  st := pg_temp.st(a);
  perform tests.ok(st.streak_current = 7 and st.streak_longest = 7 and st.active_days = 7 and st.last_active_day = pg_temp.today(), 'seriya: dünən → +1');
  perform tests.ok((select count(*) from public.feed_events where user_id = a and kind = 'streak' and level = 7 and payload = '{"days": 7}'
                      and not backfill) = 1, 'seriya: 7 günlük həd bir nailiyyət yazır');
  perform pg_temp.ans(a, d, s, true);
  perform tests.ok((select count(*) from public.feed_events where user_id = a and kind = 'streak') = 1, 'seriya: eyni gün ikinci cavab yeni hadisə yazmır');
  -- Boşluq: seriya 1-ə düşür, ən uzun qalır; yenidən 7-yə çatanda nailiyyət təkrarlanmır.
  update public.user_stats set last_active_day = pg_temp.today() - 3 where user_id = a;
  perform pg_temp.ans(a, d, s, true);
  st := pg_temp.st(a);
  perform tests.ok(st.streak_current = 1 and st.streak_longest = 7 and st.active_days = 8, 'seriya: boşluqdan sonra 1, ən uzun qalır');
  update public.user_stats set last_active_day = pg_temp.today() - 1, streak_current = 6 where user_id = a;
  perform pg_temp.ans(a, d, s, true);
  perform tests.ok((select count(*) from public.feed_events where user_id = a and kind = 'streak' and level = 7) = 1, 'seriya: yenidən 7 → ikinci hadisə yoxdur (unikal açar)');

  -- solved: 50 həddi keçidində bir hadisə; təkrar yoxdur.
  update public.user_stats set answered_total = 48 where user_id = a;
  perform pg_temp.ans(a, d, s, false);
  perform tests.ok(not exists (select 1 from public.feed_events where user_id = a and kind = 'solved'), 'solved: 49-da hadisə yoxdur');
  perform pg_temp.ans(a, d, s, null);
  perform tests.ok(not exists (select 1 from public.feed_events where user_id = a and kind = 'solved'), 'solved: boş cavab həddi keçirmir');
  perform pg_temp.ans(a, d, s, false);
  perform tests.ok((select count(*) from public.feed_events where user_id = a and kind = 'solved' and level = 50 and payload = '{"total": 50}') = 1, 'solved: 50-ci cavabda bir hadisə');
  perform pg_temp.ans(a, d, s, true);
  select count(*) into n from public.feed_events where user_id = a and kind = 'solved';
  perform tests.ok(n = 1, 'solved: 51-də yeni hadisə yoxdur');
  -- Birbaşa ikinci yazı da unikal açarla bloklanır.
  perform public._milestone(a, 'solved', '', 50, '{"total": 50}');
  perform tests.ok((select count(*) from public.feed_events where user_id = a and kind = 'solved') = 1, '_milestone: təkrar çağırış ikinci sətir yaratmır');
end $$;

-- ============ 4. İmtahan: correct_total yalnız bitəndə; exam nailiyyəti monoton ============
do $$
declare b uuid := '00000000-0000-0000-0000-0000000020a2'; d text := 'device-20-BBBB'; s uuid; r jsonb; k int; c0 int; st public.user_stats;
        ids uuid[] := array(select md5('f20q3-' || i)::uuid from generate_series(1, 20) i);
begin
  perform public.claim_device(b, d);
  s := (public.create_session(b, d, 'exam', 'f20', ids, 21, 3600)->>'session_id')::uuid;
  for k in 1..20 loop
    r := pg_temp.ans(b, d, s, k <= 18);
    perform tests.ok(not (r ? 'correct'), 'imtahan: cavab düzlüyü qaytarılmır (' || k || ')');
  end loop;
  st := pg_temp.st(b);
  perform tests.ok(st.answered_total = 20 and st.correct_total = 0, 'imtahan: test ortasında (və sonuncu cavabdan sonra) correct_total dəyişmir');
  perform tests.ok(st.tests_finished = 0, 'imtahan: bitənə qədər tests_finished dəyişmir');
  r := public.finish_session(b, s);
  st := pg_temp.st(b);
  perform tests.ok(st.correct_total = 18 and st.tests_finished = 1, 'imtahan: bitəndə correct_total 18 artır');
  perform tests.ok((r->>'percent')::numeric = 90 and r->>'mode' = 'exam' and not r ? 'already', 'finish: nəticənin forması dəyişməyib');
  perform tests.ok((select count(*) from public.feed_events where user_id = b and kind = 'exam' and scope = 'f20' and level = 90
                      and payload->>'subject' = 'f20' and payload->>'subject_name' = 'Statistika fənni'
                      and (payload->>'percent')::numeric = 90 and (payload->>'total')::int = 20) = 1, 'exam: 90% → səviyyə 90');
  perform tests.ok(jsonb_array_length(r->'milestones') >= 1 and exists (select 1 from jsonb_array_elements(r->'milestones') m
                      where m->>'kind' = 'exam' and (m->>'level')::int = 90 and m ? 'id' and m ? 'at' and m->>'scope' = 'f20'), 'finish: milestones cavabdadır');
  perform tests.ok(not ((select payload from public.diary_entries where student_id = b order by created_at desc limit 1) ? 'milestones')
                   and not ((select result from public.test_sessions where id = s) ? 'milestones'), 'milestones gündəliyə və nəticəyə yazılmır');
  -- Təkrar finish: already, sayğac yenidən artmır, milestones yenə qaytarılır.
  r := public.finish_session(b, s);
  perform tests.ok((r->>'already')::boolean and (pg_temp.st(b)).correct_total = 18 and (pg_temp.st(b)).tests_finished = 1, 'təkrar finish: sayğac iki dəfə artmır');
  perform tests.ok(jsonb_typeof(r->'milestones') = 'array', 'təkrar finish: milestones massivi');

  -- 80%-lik sonrakı imtahan aşağı səviyyə yazmır; 100% yazır.
  s := (public.create_session(b, d, 'exam', 'f20', ids, 22, 3600)->>'session_id')::uuid;
  for k in 1..20 loop perform pg_temp.ans(b, d, s, k <= 16); end loop;
  r := public.finish_session(b, s);
  perform tests.ok((select count(*) from public.feed_events where user_id = b and kind = 'exam') = 1, 'exam: 80% sonra 90% varsa yazılmır (monoton)');
  perform tests.ok((pg_temp.st(b)).correct_total = 34, 'imtahan: ikinci imtahan +16');
  s := (public.create_session(b, d, 'exam', 'f20', ids, 23, 3600)->>'session_id')::uuid;
  for k in 1..20 loop perform pg_temp.ans(b, d, s, true); end loop;
  r := public.finish_session(b, s);
  perform tests.ok(exists (select 1 from public.feed_events where user_id = b and kind = 'exam' and level = 100), 'exam: 100% yazılır');
  -- 20-dən az suallı imtahan nailiyyət vermir; bitməmiş imtahanın düz cavabları sayılmır.
  c0 := (pg_temp.st(b)).correct_total;
  s := (public.create_session(b, d, 'exam', 'f20', ids[1:10], 24, 3600)->>'session_id')::uuid;
  for k in 1..10 loop perform pg_temp.ans(b, d, s, true); end loop;
  r := public.finish_session(b, s);
  perform tests.ok((pg_temp.st(b)).correct_total = c0 + 10 and (select count(*) from public.feed_events where user_id = b and kind = 'exam') = 2,
                   'exam: 10 suallıq imtahan nailiyyət vermir (total < 20), düzlər sayılır');
  s := (public.create_session(b, d, 'exam', 'f20', ids[1:5], 25, 3600)->>'session_id')::uuid;
  for k in 1..3 loop perform pg_temp.ans(b, d, s, true); end loop;
  perform public.create_session(b, d, 'topic', 'f20', ids[6:7], 26);  -- əvvəlki aktiv imtahan "abandoned" olur
  perform tests.ok((pg_temp.st(b)).correct_total = c0 + 10, 'bitməmiş (atılmış) imtahanın düz cavabları sayılmır');
end $$;

-- ============ 5. topic_done: dərc olunmuş ≥ 10, hamısı görülüb (srs_cards ∪ sessiyanın cavabları) ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000020a1'; d text := 'device-20-AAAA'; s uuid; r jsonb; k int;
begin
  -- T1-in 6 sualı əvvəlki təkrardan (kart var), qalan 4-ü bu imtahan sessiyasında (kart hələ yazılmayıb).
  insert into public.srs_cards (student_id, question_id, card, last_correct, last_seen)
  select a, md5('f20q1-' || i)::uuid, '{"state": 2}'::jsonb, true, now() from generate_series(1, 6) i;
  s := (public.create_session(a, d, 'exam', 'f20', array(select md5('f20q1-' || i)::uuid from generate_series(7, 10) i), 31, 3600)->>'session_id')::uuid;
  for k in 1..4 loop perform pg_temp.ans(a, d, s, k <= 2); end loop;
  r := public.finish_session(a, s);
  perform tests.ok((select count(*) from public.feed_events where user_id = a and kind = 'topic_done' and scope = '20000000-0000-0000-0000-000000000001'
                      and level = 1 and payload->>'topic_name' = 'On suallıq mövzu' and (payload->>'total')::int = 10) = 1,
                   'topic_done: imtahan cavabları + kartlar mövzunu bitirir (qaralama sayılmır)');
  perform tests.ok(exists (select 1 from jsonb_array_elements(r->'milestones') m where m->>'kind' = 'topic_done'), 'topic_done finish cavabındadır');
  -- 9 suallıq mövzu tam görülsə də nailiyyət yoxdur.
  s := (public.create_session(a, d, 'topic', 'f20', array(select md5('f20q2-' || i)::uuid from generate_series(1, 9) i), 32)->>'session_id')::uuid;
  for k in 1..9 loop perform pg_temp.ans(a, d, s, true); end loop;
  perform public.finish_session(a, s);
  perform tests.ok(not exists (select 1 from public.feed_events where user_id = a and kind = 'topic_done' and scope = '20000000-0000-0000-0000-000000000002'),
                   'topic_done: 10-dan az dərc olunmuş sual');
end $$;

-- ============ 6. library_open: fərqli konspekt sayı ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000020a1'; i1 uuid; i2 uuid; c int; r jsonb; st0 public.user_stats;
begin
  st0 := pg_temp.st(a);
  insert into public.library_items (subject_id, title, kind, free) values ('f20', '[DEMO] Konspekt 1', 'text', true) returning id into i1;
  insert into public.library_items (subject_id, title, kind, free) values ('f20', '[DEMO] Konspekt 2', 'text', true) returning id into i2;
  insert into public.library_bodies (item_id, body) values (i1, '[DEMO] mətn'), (i2, '[DEMO] mətn');
  c := (pg_temp.st(a)).konspekt_opened;
  r := public.library_open(a, i1);
  perform tests.ok(r->>'kind' = 'text' and r->>'body' = '[DEMO] mətn' and r ? 'watermark', 'library_open: cavabın forması dəyişməyib');
  perform public.library_open(a, i1);
  perform tests.ok((pg_temp.st(a)).konspekt_opened = c + 1, 'library_open: eyni konspekt bir dəfə sayılır');
  perform public.library_open(a, i2);
  perform tests.ok((pg_temp.st(a)).konspekt_opened = c + 2 and (select count(*) from public.user_library_reads where user_id = a) = 2, 'library_open: fərqli konspektlər');
  perform tests.ok((pg_temp.st(a)).streak_current = st0.streak_current and (pg_temp.st(a)).active_days = st0.active_days
                   and (pg_temp.st(a)).answered_total = st0.answered_total, 'konspekt seriyaya və cavab sayına sayılmır');
  perform tests.ok(public.library_open(a, gen_random_uuid())->>'error' = 'not_found' and (pg_temp.st(a)).konspekt_opened = c + 2, 'library_open: olmayan konspekt sayılmır');
end $$;

-- ============ 7. profile_view (özü) ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000020a1'; z uuid := '00000000-0000-0000-0000-0000000020a4'; r jsonb; no bigint;
begin
  select student_no into no from public.profiles where id = a;
  r := public.profile_view(a, null);
  perform tests.ok(r->>'relation' = 'self' and (r->>'full')::boolean and r->'card'->>'name' = 'Aysel Məmmədova' and (r->'card'->>'no')::bigint = no
                   and r->'card' ? 'avatar_path' and r->'card'->'role' = 'null'::jsonb and not (r->'card'->>'private')::boolean, 'profile_view: öz kartı');
  perform tests.ok((r->'stats'->>'correct_total') is not null and (r->'stats'->>'study_minutes')::int = ((pg_temp.st(a)).study_ms / 60000)
                   and r->'stats' ?& array['answered_total', 'konspekt_opened', 'tests_finished', 'active_days', 'streak_current', 'streak_longest', 'last_active_day'],
                   'profile_view: stats (correct_total özünə görünür, study_minutes)');
  perform tests.ok(jsonb_array_length(r->'milestones') = (select count(*) from public.feed_events where user_id = a), 'profile_view: bütün öz nailiyyətləri');
  perform tests.ok(public.profile_view(a, no)->>'relation' = 'self', 'profile_view: öz nömrəsi ilə');
  -- S3-dən başqasının profili 5.4 matrisi ilə açılır (DB testi 21); burada yalnız "özü deyil" olduğu və correct_total-ın gizləndiyi.
  r := public.profile_view(a, (select student_no from public.profiles where id = z));
  perform tests.ok(r->>'relation' is distinct from 'self' and (r ? 'error' or r->'stats'->'correct_total' = 'null'), 'profile_view: başqası özü deyil, correct_total görünmür');
  perform tests.ok(public.profile_view(gen_random_uuid(), null)->>'error' = 'not_found', 'profile_view: profil yoxdur');
  -- Yenilənməyən sətir köhnə seriyanı göstərmir; adsız profil "Tələbə <no>".
  update public.user_stats set last_active_day = pg_temp.today() - 2, streak_current = 5 where user_id = a;
  perform tests.ok((public.profile_view(a, null)->'stats'->>'streak_current')::int = 0, 'streak_shown: 2 gün əvvəl → 0');
  update public.user_stats set last_active_day = pg_temp.today() - 1 where user_id = a;
  perform tests.ok((public.profile_view(a, null)->'stats'->>'streak_current')::int = 5, 'streak_shown: dünən → seriya görünür');
  r := public.profile_view(z, null);
  perform tests.ok(r->'card'->>'name' = 'Tələbə ' || (select student_no from public.profiles where id = z) and (r->'stats'->>'answered_total')::int = 0,
                   'profile_view: adsız profil, statistikasız istifadəçi sıfırlarla');
end $$;

-- ============ 8. Geriyə doldurma (migrasiyanın təkrar tətbiqi) ============
do $$
declare c uuid := '00000000-0000-0000-0000-0000000020a3'; t date := pg_temp.today(); s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid();
        s3 uuid := gen_random_uuid(); i1 uuid;
begin
  -- Köhnə tələbə: migrasiyadan əvvəlki məlumat (birbaşa yazılır, sayğac yoxdur).
  delete from public.user_stats where user_id = c;
  insert into public.test_sessions (id, student_id, mode, subject_id, question_ids, seed, state, started_at, finished_at, cursor)
  values (s1, c, 'topic', 'f20', array(select md5('f20q4-' || i)::uuid from generate_series(1, 40) i), 1, 'finished', now() - interval '5 day', now() - interval '5 day', 40),
         (s2, c, 'exam', 'f20', array(select md5('f20q3-' || i)::uuid from generate_series(1, 20) i), 2, 'finished', now() - interval '4 day', now() - interval '4 day', 20),
         (s3, c, 'exam', 'f20', array(select md5('f20q3-' || i)::uuid from generate_series(21, 25) i), 3, 'active', now() - interval '3 day', null, 5);
  update public.test_sessions set result = jsonb_build_object('total', 20, 'correct', 17, 'percent', 85.0, 'mode', 'exam') where id = s2;
  insert into public.answers (session_id, question_id, position, chosen, correct, ms, server_ms, answered_at)
  select s1, md5('f20q4-' || i)::uuid, i, case when i = 40 then null else 0 end, i <= 35, 5000,
         case when i = 1 then 600000 else 10000 end, ((t - 5)::timestamp + time '12:00') at time zone 'Asia/Baku'
  from generate_series(1, 40) i
  union all
  select s2, md5('f20q3-' || i)::uuid, i, 0, i <= 17, 5000, 10000, ((t - 4)::timestamp + time '12:00') at time zone 'Asia/Baku' from generate_series(1, 20) i
  union all
  select s3, md5('f20q3-' || (20 + i))::uuid, i, 0, true, 5000, 10000, ((t - 3)::timestamp + time '12:00') at time zone 'Asia/Baku' from generate_series(1, 5) i;
  insert into public.srs_cards (student_id, question_id, card, last_correct, last_seen)
  select c, md5('f20q1-' || i)::uuid, '{"state": 2}'::jsonb, true, now() from generate_series(1, 10) i;
  select id into i1 from public.library_items where title = '[DEMO] Konspekt 1';
  insert into public.audit_events (student_id, kind, detail, at) values
    (c, 'library_open', jsonb_build_object('item', i1), now() - interval '2 day'),
    (c, 'library_open', jsonb_build_object('item', i1), now() - interval '1 day'),
    (c, 'library_open', jsonb_build_object('item', gen_random_uuid()), now() - interval '1 day');
  create temp table snap_before on commit drop as
    select user_id, answered_total, correct_total, study_ms, streak_current from public.user_stats where user_id <> c;
end $$;
set client_min_messages = warning;
\ir ../migrations/20261209000002_stats_milestones.sql
set client_min_messages = notice;
do $$
declare c uuid := '00000000-0000-0000-0000-0000000020a3'; t date := pg_temp.today(); st public.user_stats;
begin
  st := pg_temp.st(c);
  perform tests.ok(st.answered_total = 64, 'backfill: answered_total (boş cavab sayılmır, bitməmiş imtahan daxil): ' || st.answered_total);
  perform tests.ok(st.correct_total = 35 + 17, 'backfill: correct_total bitməmiş imtahanın düzlərini saymır: ' || st.correct_total);
  perform tests.ok(st.study_ms = 300000 + 39 * 10000 + 20 * 10000 + 5 * 10000, 'backfill: study_ms 5 dəq tavanı ilə: ' || st.study_ms);
  perform tests.ok(st.tests_finished = 2, 'backfill: tests_finished');
  perform tests.ok(st.active_days = 3 and st.streak_longest = 3 and st.streak_current = 3 and st.last_active_day = t - 3, 'backfill: günlər və seriya (ada üsulu)');
  perform tests.ok((public.profile_view(c, null)->'stats'->>'streak_current')::int = 0, 'backfill: köhnə seriya göstərilmir');
  perform tests.ok(st.konspekt_opened = 1 and (select count(*) from public.user_library_reads where user_id = c) = 1, 'backfill: fərqli mövcud konspekt (silinmiş sayılmır)');
  perform tests.ok((select array_agg(kind || ':' || scope || ':' || level order by kind, level) from public.feed_events where user_id = c)
                   = array['exam:f20:80', 'solved::50', 'topic_done:20000000-0000-0000-0000-000000000001:1'], 'backfill: solved 50, ən yaxşı imtahan, tam mövzu (seriya 3 < 7)');
  perform tests.ok(not exists (select 1 from public.feed_events where user_id = c and not backfill), 'backfill: hamısı backfill = true');
  perform tests.ok(not exists (select 1 from snap_before b join public.user_stats u using (user_id)
                                where (u.answered_total, u.correct_total, u.study_ms, u.streak_current) is distinct from
                                      (b.answered_total, b.correct_total, b.study_ms, b.streak_current)), 'backfill: mövcud user_stats sətirlərinə toxunmur');
  create temp table snap1 on commit drop as select * from public.feed_events where user_id::text like '00000000-0000-0000-0000-0000000020%';
end $$;
set client_min_messages = warning;
\ir ../migrations/20261209000002_stats_milestones.sql
set client_min_messages = notice;
do $$
begin
  perform tests.ok((select count(*) from public.feed_events where user_id::text like '00000000-0000-0000-0000-0000000020%') = (select count(*) from snap1)
                   and not exists (select id from public.feed_events where user_id::text like '00000000-0000-0000-0000-0000000020%' except select id from snap1),
                   'backfill: ikinci işə salmada 0 dəyişiklik');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
