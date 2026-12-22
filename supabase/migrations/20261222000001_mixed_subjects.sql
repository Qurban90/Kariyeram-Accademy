-- Qarışıq test bir neçə fəndən (2026-12-22, rəhbərin rəyi): tələbə mövzuları özü seçir, məs. Azərbaycan dilindən 2,
-- İnformatikadan 2 mövzu. Köhnə (bir fənli) yol və köhnə Edge kodu dəyişmədən işləyir: `create_session`-ın imzası eynidir,
-- p_subject = null yeni mənadır (fənləri baza sualların özündən tapır).
--
-- * test_sessions.subject_ids: null = tək fənn; əks halda bütün fənlər, ən çox sualı olan birinci (= subject_id).
-- * mixed_candidates: seçilmiş mövzuların namizədləri və bütün sorğunun rədd səbəbi (naməlum / bağlı / sualsız mövzu).
-- * candidates_json: bir fənnin namizədləri bir jsonb dəyəri kimi. `candidates` cədvəl qaytarır və PostgREST onu max_rows-da
--   (1000) səssiz kəsir: 2 181 suallıq fəndən yalnız 1000-i testə düşə bilərdi.
-- * create_session, finish_session, finished_today, board_rows, export_my_data: ən son versiyalarından köçürülüb
--   (20261120000001, 20261209000004, 20261219000001, 20261104000006, 20261209000008), yalnız çoxfənli hissə əlavədir.
-- * staff_item_responses sual üzrədir (fənn mövzudan gəlir), my_progress və FSRS kartları da: dəyişmir.
--
-- Kilid: defoltsuz sütun yalnız metadatadır; check `not valid` + `validate`; qismən indeks boş yaranır. Təkrar tətbiq oluna bilir.

set lock_timeout = '5s';

-- ============ 1. Sütun ============
alter table public.test_sessions add column if not exists subject_ids text[];
alter table public.test_sessions drop constraint if exists test_sessions_subject_ids_check;
alter table public.test_sessions add constraint test_sessions_subject_ids_check
  check (subject_ids is null or (cardinality(subject_ids) > 1 and subject_ids[1] = subject_id)) not valid;
alter table public.test_sessions validate constraint test_sessions_subject_ids_check;
create index if not exists test_sessions_multi_finished on public.test_sessions (finished_at) where subject_ids is not null;
-- Yalnız bu sütun: seed və question_ids klientə bağlı qalır (20261120000001).
grant select (subject_ids) on public.test_sessions to authenticated;

-- ============ 2. Namizədlər ============
-- Hər iki funksiya jsonb qaytarır ki, PostgREST-in max_rows həddi (1000) nəticəni kəsməsin. Giriş qaydası burada
-- təkrarlanmır, yalnız `candidates`-dədir. mixed_candidates: `candidates` heç nə vermədiyi mövzuda dərc olunmuş sual varsa mövzu bağlıdır
-- (forbidden), yoxdursa boşdur (no_questions).
create or replace function public.candidates_json(p_student uuid, p_subject text, p_topic_ids uuid[] default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from public.candidates(p_student, p_subject, p_topic_ids) c
$$;

create or replace function public.mixed_candidates(p_student uuid, p_topic_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_ids uuid[]; v_items jsonb; v_found uuid[]; v_missing uuid[]; n int;
begin
  select array_agg(distinct x) into v_ids from unnest(p_topic_ids) as u (x) where x is not null;
  n := coalesce(cardinality(v_ids), 0);
  if n not between 1 and 50 then return jsonb_build_object('error', 'bad_topicIds'); end if;
  if (select count(*) from public.topics where id = any (v_ids)) <> n then return jsonb_build_object('error', 'not_found'); end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'topic_id', c.topic_id, 'subject_id', sj.subject_id, 'level', c.level, 'trap', c.trap,
           'card', c.card, 'last_correct', c.last_correct, 'last_seen', c.last_seen)), '[]'::jsonb),
         coalesce(array_agg(distinct c.topic_id), '{}')
    into v_items, v_found
  from (select distinct subject_id from public.topics where id = any (v_ids)) sj
  cross join lateral public.candidates(p_student, sj.subject_id, v_ids) c;

  select array_agg(x) into v_missing from unnest(v_ids) as u (x) where x <> all (v_found);
  if v_missing is not null then
    return jsonb_build_object('error', case when exists (
      select 1 from public.questions q where q.topic_id = any (v_missing) and q.status = 'published')
      then 'forbidden' else 'no_questions' end);
  end if;
  return jsonb_build_object('items', v_items);
end $$;

-- ============ 3. create_session ============
create or replace function public.create_session(
  p_student uuid, p_device text, p_mode public.session_mode, p_subject text,
  p_question_ids uuid[], p_seed bigint, p_time_limit_s int default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text; v_ok int; v_id uuid; n int := coalesce(cardinality(p_question_ids), 0);
        v_subjects text[] := array[p_subject]; v_topics uuid[];
begin
  v_err := public._guard(p_student, p_device);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if p_subject is null and p_mode is distinct from 'mixed' then return jsonb_build_object('error', 'bad_request'); end if;
  if n = 0 or n > 200 then return jsonb_build_object('error', 'bad_size'); end if;
  -- Spam qarşısı: saatda ən çox 60 test sessiyası (normal istifadə bunun çox altındadır).
  if (select count(*) from public.test_sessions where student_id = p_student and started_at > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('error', 'rate_limited');
  end if;
  if (select count(distinct x) from unnest(p_question_ids) as u (x)) <> n then return jsonb_build_object('error', 'duplicate_questions'); end if;
  if p_subject is null then
    -- Çoxfənli: fənlər sualların özündən tapılır, ən çox sualı olan birinci (bərabərlikdə testdə əvvəl gələn).
    select array_agg(x.subject_id order by x.cnt desc, x.first_ord) into v_subjects
    from (select t.subject_id, count(*) as cnt, min(u.ord) as first_ord
          from unnest(p_question_ids) with ordinality as u (qid, ord)
          join public.questions q on q.id = u.qid
          join public.topics t on t.id = q.topic_id
          group by t.subject_id) x;
    select array_agg(distinct q.topic_id) into v_topics from public.questions q where q.id = any (p_question_ids);
  end if;
  -- Hər fənnin sualları həmin fənnin `candidates` qaydası (dərc, pulsuz mövzu, abunə) ilə yoxlanır.
  select count(*) into v_ok
  from unnest(v_subjects) as sj (id)
  cross join lateral public.candidates(p_student, sj.id, v_topics) c
  where c.id = any (p_question_ids);
  if v_ok <> n then return jsonb_build_object('error', 'invalid_questions'); end if;
  -- Eyni anda bir aktiv sessiya: paralel köçürməni çətinləşdirir.
  update public.test_sessions set state = 'abandoned' where student_id = p_student and state = 'active';
  insert into public.test_sessions (student_id, mode, subject_id, subject_ids, question_ids, seed, time_limit_s, total)
  values (p_student, p_mode, v_subjects[1], case when cardinality(v_subjects) > 1 then v_subjects end,
          p_question_ids, p_seed, p_time_limit_s, n)
  returning id into v_id;
  return jsonb_build_object('session_id', v_id, 'total', n, 'subjects', to_jsonb(v_subjects));
end $$;

-- ============ 4. finish_session: gündəlik başlığı, by_topic.subject, nailiyyətdə mövzunun öz fənni ============
create or replace function public.finish_session(p_student uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.test_sessions; v_total int; v_correct int; v_wrong int; v_by jsonb; v_res jsonb; v_subject text; v_names text;
        v_pct numeric; v_lvl int; r record;
begin
  select * into s from public.test_sessions where id = p_session for update;
  if not found or s.student_id <> p_student then return jsonb_build_object('error', 'not_found'); end if;
  if s.state = 'finished' then
    return s.result || jsonb_build_object('already', true)
                    || jsonb_build_object('milestones', public._finish_milestones(p_student, p_session, s.finished_at));
  end if;
  v_total := cardinality(s.question_ids);
  select count(*) filter (where a.correct), count(*) filter (where a.chosen is not null and not a.correct)
    into v_correct, v_wrong
  from public.answers a where a.session_id = p_session;
  select coalesce(jsonb_object_agg(x.topic_id, jsonb_build_object(
           'name', x.name, 'subject', x.subject_id, 'total', x.total, 'correct', x.correct, 'wrong', x.wrong, 'blank', x.total - x.correct - x.wrong)), '{}'::jsonb)
    into v_by
  from (
    select t.id::text as topic_id, t.name, t.subject_id, count(*) as total,
           count(*) filter (where a.correct) as correct,
           count(*) filter (where a.chosen is not null and not a.correct) as wrong
    from unnest(s.question_ids) as u (qid)
    join public.questions q on q.id = u.qid
    join public.topics t on t.id = q.topic_id
    left join public.answers a on a.session_id = p_session and a.question_id = u.qid
    group by t.id, t.name, t.subject_id
  ) x;
  v_res := jsonb_build_object(
    'total', v_total, 'correct', v_correct, 'wrong', v_wrong, 'blank', v_total - v_correct - v_wrong,
    'percent', round(100.0 * v_correct / v_total, 1), 'by_topic', v_by, 'mode', s.mode);
  update public.test_sessions set state = 'finished', finished_at = now(), result = v_res where id = p_session;
  select name into v_subject from public.subjects where id = s.subject_id;
  -- Çoxfənli test: gündəlikdə bütün fənlərin adı (sual sayı sırası ilə, subject_ids kimi).
  if s.subject_ids is not null then
    select string_agg(sj.name, ', ' order by u.ord) into v_names
    from unnest(s.subject_ids) with ordinality as u (sid, ord) join public.subjects sj on sj.id = u.sid;
  end if;
  insert into public.diary_entries (student_id, kind, title, payload)
  values (p_student, 'test',
          case when v_names is not null then 'Qarışıq test · ' || v_names
               else v_subject || ' · ' || case s.mode when 'exam' then 'Sınaq' when 'mistakes' then 'Səhvlərim' when 'mixed' then 'Qarışıq test' else 'Mövzu testi' end end,
          v_res || jsonb_build_object('session_id', p_session));

  -- Dalğa 3: bitmiş test sayı (rəy düzəlişi: yalnız ən az bir cavablanmış sual varsa; boş/atılmış sessiya sayılmır);
  -- imtahanın düz cavabları yalnız indi (cavab anında yox).
  insert into public.user_stats (user_id, tests_finished, correct_total)
  values (p_student, case when v_correct + v_wrong > 0 then 1 else 0 end, case when s.mode = 'exam' then v_correct else 0 end)
  on conflict (user_id) do update set tests_finished = public.user_stats.tests_finished + excluded.tests_finished,
    correct_total = public.user_stats.correct_total + excluded.correct_total, updated_at = now();
  -- Dalğa 3: imtahan nailiyyəti (≥ 20 sual, ≥ 80 %); eyni fənndə bərabər və ya yüksək səviyyə varsa yazılmır.
  if s.mode = 'exam' and v_total >= 20 then
    v_pct := round(100.0 * v_correct / v_total, 1);
    v_lvl := case when v_pct >= 100 then 100 when v_pct >= 90 then 90 when v_pct >= 80 then 80 end;
    if v_lvl is not null and not exists (select 1 from public.feed_events
         where user_id = p_student and kind = 'exam' and scope = s.subject_id and level >= v_lvl) then
      perform public._milestone(p_student, 'exam', s.subject_id, v_lvl,
        jsonb_build_object('subject', s.subject_id, 'subject_name', v_subject, 'percent', v_pct, 'total', v_total));
    end if;
  end if;
  -- Dalğa 3: mövzu bitdi — sessiyadakı hər mövzu üçün dərc olunmuş sual ≥ 10 və hamısı görülüb
  -- (srs_cards ∪ bu sessiyanın cavabları; my_progress-in "seen = total" tərifi + hələ kartı yazılmamış imtahan cavabları).
  for r in
    select t.id, t.name, sj.name as subject_name, count(*) as total
    from public.topics t
    join public.subjects sj on sj.id = t.subject_id
    join public.questions q on q.topic_id = t.id and q.status = 'published'
    where t.id in (select q2.topic_id from unnest(s.question_ids) as u (qid) join public.questions q2 on q2.id = u.qid)
    group by t.id, t.name, sj.name
    having count(*) >= 10
       and count(*) = count(*) filter (where
             exists (select 1 from public.srs_cards c where c.student_id = p_student and c.question_id = q.id)
             or exists (select 1 from public.answers a where a.session_id = p_session and a.question_id = q.id))
  loop
    perform public._milestone(p_student, 'topic_done', r.id::text, 1,
      jsonb_build_object('topic_name', r.name, 'subject_name', r.subject_name, 'total', r.total));
  end loop;
  return v_res || jsonb_build_object('milestones', public._finish_milestones(p_student, p_session, now()));
end $$;

-- ============ 5. Fənn üzrə oxuyanlar ============
create or replace function public.finished_today(p_student uuid, p_subject text) returns int
language sql stable security definer set search_path = public as $$
  select case when n >= 3 then n else 0 end from (
    select count(distinct y.student_id)::int as n from (
      select s.student_id from public.test_sessions s
       where s.subject_id = p_subject and s.state = 'finished' and s.finished_at >= public._day_start()
      union all
      select s.student_id from public.test_sessions s
       where s.subject_ids is not null and p_subject = any (s.subject_ids)
         and s.state = 'finished' and s.finished_at >= public._day_start()) y
     where y.student_id <> p_student) x
$$;

create or replace function public.board_rows(p_user uuid, p_subject text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_since timestamptz := date_trunc('week', now() at time zone 'Asia/Baku') at time zone 'Asia/Baku';
begin
  return jsonb_build_object('since', v_since, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object('name', public._short_name(p.display_name, p.student_no), 'correct', x.correct, 'total', x.total, 'me', p.id = p_user))
    from (
      select s.student_id, count(*) filter (where a.correct) as correct, count(*) as total
      from public.answers a join public.test_sessions s on s.id = a.session_id
      where a.answered_at >= v_since and (p_subject is null
             or (s.subject_ids is null and s.subject_id = p_subject)
             -- Çoxfənli testdə hər cavab sualın öz fənninə yazılır.
             or (s.subject_ids is not null and exists (
                  select 1 from public.questions q join public.topics t on t.id = q.topic_id
                  where q.id = a.question_id and t.subject_id = p_subject)))
      group by s.student_id
    ) x join public.profiles p on p.id = x.student_id
    where p.show_on_board or p.id = p_user), '[]'::jsonb));
end $$;

create or replace function public.export_my_data(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cap constant int := 2000; r jsonb; k text; trunc text[] := '{}';
begin
  r := jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'suspension_reason' from public.profiles p where p.id = p_user),
    'stats', (select to_jsonb(s) - 'user_id' from public.user_stats s where s.user_id = p_user),
    'consents', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select to_jsonb(c) j, row_number() over (order by c.accepted_at desc, c.doc, c.version) rn from public.consents c
         where c.user_id = p_user order by c.accepted_at desc, c.doc, c.version limit cap + 1) z),
    'enrollments', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select to_jsonb(e) j, row_number() over (order by e.access_until desc, e.subject_id) rn from public.enrollments e
         where e.student_id = p_user order by e.access_until desc, e.subject_id limit cap + 1) z),
    'devices', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('device_id', d.device_id, 'active', d.active, 'claimed_at', d.claimed_at, 'last_seen', d.last_seen) j,
               row_number() over (order by d.claimed_at desc, d.device_id) rn from public.devices d
         where d.student_id = p_user order by d.claimed_at desc, d.device_id limit cap + 1) z),
    'tests', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('id', s.id, 'mode', s.mode, 'subject', s.subject_id,
                 'subjects', to_jsonb(coalesce(s.subject_ids, array[s.subject_id])), 'started_at', s.started_at, 'finished_at', s.finished_at, 'result', s.result) j,
               row_number() over (order by s.started_at desc, s.id) rn from public.test_sessions s
         where s.student_id = p_user order by s.started_at desc, s.id limit cap + 1) z),
    'diary', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('title', d.title, 'kind', d.kind, 'payload', d.payload, 'created_at', d.created_at) j,
               row_number() over (order by d.created_at desc, d.id) rn from public.diary_entries d
         where d.student_id = p_user order by d.created_at desc, d.id limit cap + 1) z),
    'live', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('session_id', lp.session_id, 'role', lp.role, 'joined_at', lp.joined_at, 'total_seconds', lp.total_seconds) j,
               row_number() over (order by lp.joined_at desc nulls last, lp.session_id) rn from public.live_participants lp
         where lp.user_id = p_user order by lp.joined_at desc nulls last, lp.session_id limit cap + 1) z),
    'milestones', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('id', e.id, 'kind', e.kind, 'scope', e.scope, 'level', e.level, 'payload', e.payload,
                 'backfill', e.backfill, 'like_count', e.like_count, 'comment_count', e.comment_count, 'hidden', e.hidden_at is not null,
                 'at', e.created_at) j, row_number() over (order by e.id desc) rn from public.feed_events e
         where e.user_id = p_user order by e.id desc limit cap + 1) z),
    'friends', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('no', o.student_no, 'state', f.state, 'direction', case when f.requested_by = p_user then 'sent' else 'received' end,
                 'created_at', f.created_at, 'responded_at', f.responded_at) j,
               row_number() over (order by f.created_at desc, o.student_no) rn
          from public.friendships f join public.profiles o on o.id = case when f.user_a = p_user then f.user_b else f.user_a end
         where (f.user_a = p_user or f.user_b = p_user) and not (f.state = 'declined' and f.requested_by = p_user)
         order by f.created_at desc, o.student_no limit cap + 1) z),
    'blocks', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('no', o.student_no, 'at', b.created_at) j, row_number() over (order by b.created_at desc, o.student_no) rn
          from public.user_blocks b join public.profiles o on o.id = b.blocked_id where b.blocker_id = p_user
         order by b.created_at desc, o.student_no limit cap + 1) z),
    'likes', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('event_id', l.event_id, 'at', l.created_at) j, row_number() over (order by l.created_at desc, l.event_id) rn
          from public.feed_likes l where l.user_id = p_user order by l.created_at desc, l.event_id limit cap + 1) z),
    'comments', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('id', c.id, 'event_id', c.event_id, 'body', c.body, 'hidden', c.hidden_at is not null, 'at', c.created_at) j,
               row_number() over (order by c.id desc) rn from public.feed_comments c where c.user_id = p_user order by c.id desc limit cap + 1) z),
    'reports_made', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('kind', r.target_kind, 'reason', r.reason, 'note', r.note, 'status', r.status, 'at', r.created_at) j,
               row_number() over (order by r.id desc) rn from public.content_reports r where r.reporter_id = p_user order by r.id desc limit cap + 1) z),
    'notifications', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('kind', n.kind, 'actor_no', a.student_no, 'event_id', n.event_id, 'count', n.count,
                 'created_at', n.created_at, 'read_at', n.read_at) j, row_number() over (order by n.id desc) rn
          from public.notifications n join public.profiles a on a.id = n.actor_id
         where n.user_id = p_user and n.created_at > now() - interval '90 days' order by n.id desc limit cap + 1) z),
    'konspekt_reads', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('item_id', r.item_id, 'title', i.title, 'first_at', r.first_at) j,
               row_number() over (order by r.first_at desc, r.item_id) rn
          from public.user_library_reads r join public.library_items i on i.id = r.item_id where r.user_id = p_user
         order by r.first_at desc, r.item_id limit cap + 1) z),
    -- Son rəy (5):
    'srs_cards', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('question_id', s.question_id, 'card', s.card, 'last_correct', s.last_correct, 'last_seen', s.last_seen) j,
               row_number() over (order by s.last_seen desc, s.question_id) rn from public.srs_cards s
         where s.student_id = p_user order by s.last_seen desc, s.question_id limit cap + 1) z),
    'question_reports', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('question_id', q.question_id, 'reason', q.reason, 'note', q.note, 'status', q.status,
                 'created_at', q.created_at, 'resolved_at', q.resolved_at) j,
               row_number() over (order by q.created_at desc, q.id) rn from public.question_reports q
         where q.student_id = p_user order by q.created_at desc, q.id limit cap + 1) z),
    'live_chat', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('session_id', c.session_id, 'body', c.body, 'created_at', c.created_at, 'deleted', c.deleted_at is not null) j,
               row_number() over (order by c.created_at desc, c.id desc) rn from public.live_chat c
         where c.user_id = p_user order by c.created_at desc, c.id desc limit cap + 1) z),
    'username_holds', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('username', h.username, 'until', h.until) j, row_number() over (order by h.until desc, h.username) rn
          from public.username_holds h where h.user_id = p_user order by h.until desc, h.username limit cap + 1) z)
  );
  for k in select x from jsonb_object_keys(r) x order by x loop
    if jsonb_typeof(r->k) = 'array' and jsonb_array_length(r->k) > cap then
      r := jsonb_set(r, array[k], (r->k) - cap);
      trunc := trunc || k;
    end if;
  end loop;
  return r || jsonb_build_object('truncated', to_jsonb(trunc));
end $$;

-- ============ 6. İcazələr ============
do $$
declare f text;
begin
  foreach f in array array[
    'public.candidates_json(uuid,text,uuid[])', 'public.mixed_candidates(uuid,uuid[])',
    'public.create_session(uuid,text,public.session_mode,text,uuid[],bigint,int)',
    'public.finish_session(uuid,uuid)', 'public.finished_today(uuid,text)', 'public.board_rows(uuid,text)',
    'public.export_my_data(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
