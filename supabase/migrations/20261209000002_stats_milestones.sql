-- Dalğa 3, S2 "Statistika və nailiyyət" (docs/vault/CONTRACTS-WAVE-3.md, bölmə 1.2, 3, 4, 5.3 "profile/get").
-- Server statistikası (user_stats) artımla saxlanır; nailiyyətlər (feed_events) bir reyestrdədir; telefonun progress.ts
-- hesablamasını əvəz edir. submit_answer, finish_session, library_open ƏN SON versiyalarından köçürülüb:
--   submit_answer  ← 20261120000001_security_hardening.sql (sonrakı migrasiyalarda dəyişməyib)
--   finish_session ← 20261104000003_finish_idempotent.sql (sonrakı migrasiyalarda dəyişməyib)
--   library_open   ← 20261120000001_security_hardening.sql (sonrakı migrasiyalarda dəyişməyib)
-- Hər birinə yalnız sayğac/nailiyyət çağırışı əlavə olunub (aşağıda "Dalğa 3" şərhi ilə); qalan mətn eynidir.
--
-- Canlı bazada təhlükəsizdir: yalnız əlavə. Yeni cədvəllər boş yaranır; mövcud cədvəllərə yalnız FK yaradılarkən qısa
-- SHARE ROW EXCLUSIVE (profiles, library_items) düşür; geriyə doldurma mövcud cədvəlləri yalnız OXUYUR (ACCESS SHARE).
-- `create or replace function` cədvəl kilidi tutmur. Fayl təkrar tətbiq oluna bilir (DB testi 20: ikinci işə salma 0 dəyişiklik).

set lock_timeout = '5s';

-- ============ 1. Cədvəllər ============
-- Bir istifadəçi, bir sətir. Hamısı artımla: submit_answer, finish_session, library_open.
create table if not exists public.user_stats (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  answered_total int not null default 0 check (answered_total >= 0),
  correct_total int not null default 0 check (correct_total >= 0),
  tests_finished int not null default 0 check (tests_finished >= 0),
  konspekt_opened int not null default 0 check (konspekt_opened >= 0),
  active_days int not null default 0 check (active_days >= 0),
  streak_current int not null default 0 check (streak_current >= 0),
  streak_longest int not null default 0 check (streak_longest >= 0),
  study_ms bigint not null default 0 check (study_ms >= 0),
  last_active_day date,
  updated_at timestamptz not null default now()
);

-- Açılmış konspektlər (fərqli say üçün).
create table if not exists public.user_library_reads (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id uuid not null references public.library_items (id) on delete cascade,
  first_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
create index if not exists user_library_reads_item on public.user_library_reads (item_id);

-- Nailiyyət reyestri və bülleten mənbəyi. Unikal açar təkrarı DB səviyyəsində bağlayır (şəbəkə təkrarı, paralel sessiya).
create table if not exists public.feed_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('solved', 'streak', 'exam', 'topic_done')),
  scope text not null default '' check (length(scope) <= 64),
  level int not null check (level > 0),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 1000),
  backfill boolean not null default false,
  like_count int not null default 0 check (like_count >= 0),
  comment_count int not null default 0 check (comment_count >= 0),
  hidden_at timestamptz,
  hidden_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, kind, scope, level)
);
create index if not exists feed_events_user_id on public.feed_events (user_id, id desc);
create index if not exists feed_events_hidden_by on public.feed_events (hidden_by);

alter table public.user_stats enable row level security;
alter table public.user_library_reads enable row level security;
alter table public.feed_events enable row level security;
-- Siyasət yoxdur: klient oxumur və yazmır; yalnız Edge → RPC (service_role). Realtime-a verilmir.
revoke all on public.user_stats, public.user_library_reads, public.feed_events from anon, authenticated;
grant select, insert, update, delete on public.user_stats, public.user_library_reads, public.feed_events to service_role;

reset lock_timeout;

-- ============ 2. Köməkçilər ============

-- Hədlər bir yerdə (dəyişmək = yeni migrasiyada create or replace). Kontrakt 3.1.
create or replace function public._ms_levels(p_kind text) returns int[]
language sql immutable as $$
  select case p_kind
    when 'solved' then array[50, 200, 500, 1000, 2500, 5000]
    when 'streak' then array[7, 30, 100]
    when 'exam' then array[80, 90, 100]
    when 'topic_done' then array[1]
  end
$$;

-- Bakı günü (aktiv gün, seriya).
create or replace function public._baku_today() returns date
language sql stable as $$
  select (public._day_start() at time zone 'Asia/Baku')::date
$$;

-- Nailiyyət: təkrar çağırış ikinci sətir yaratmır. Yeni sətrin id-si, təkrardırsa null.
create or replace function public._milestone(p_user uuid, p_kind text, p_scope text, p_level int, p_payload jsonb, p_backfill boolean default false)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  insert into public.feed_events (user_id, kind, scope, level, payload, backfill)
  values (p_user, p_kind, coalesce(p_scope, ''), p_level, coalesce(p_payload, '{}'::jsonb), coalesce(p_backfill, false))
  on conflict (user_id, kind, scope, level) do nothing
  returning id into v_id;
  return v_id;
end $$;

-- İsti yol (hər cavab): PK ilə BİR UPDATE (sətir kilidi onun içində); feed_events-ə yazı yalnız həd keçiləndə.
-- p_answered: boş olmayan cavab. p_correct: düz cavab; imtahanda NULL verilir (düz sayı finish_session-da artır:
-- test ortasında profil sayğacından cavabın düzlüyü bilinməsin). p_ms: server vaxtı, sual başına 5 dəqiqə tavan.
-- Konspekt açmaq seriyaya sayılmır (yalnız cavab). Yalnız bir aktiv sessiya olduğu üçün sətir kilidində yarış yoxdur.
-- Ölçüm (scripts/bench-answer.sh): əvvəlki "select … for update + update" variantından ucuzdur; rəqəmlər DATABASE.md-də.
create or replace function public._stats_on_answer(p_user uuid, p_ms int, p_answered boolean, p_correct boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_today date := public._baku_today(); v_inc int := case when coalesce(p_answered, false) then 1 else 0 end;
        v_ans int; v_streak int; v_new_day boolean;
begin
  -- Yeni gün = boş olmayan cavab və last_active_day bu gün deyil. Eyni gün: seriya dəyişmir; dünən: +1; köhnə/heç vaxt: 1.
  update public.user_stats u set
    answered_total = u.answered_total + v_inc,
    correct_total = u.correct_total + case when v_inc = 1 and coalesce(p_correct, false) then 1 else 0 end,
    study_ms = u.study_ms + least(greatest(coalesce(p_ms, 0), 0), 300000),
    streak_current = case when v_inc = 0 or u.last_active_day is not distinct from v_today then u.streak_current
                          when u.last_active_day = v_today - 1 then u.streak_current + 1 else 1 end,
    streak_longest = greatest(u.streak_longest,
                       case when v_inc = 0 or u.last_active_day is not distinct from v_today then u.streak_current
                            when u.last_active_day = v_today - 1 then u.streak_current + 1 else 1 end),
    active_days = u.active_days + case when v_inc = 1 and u.last_active_day is distinct from v_today then 1 else 0 end,
    last_active_day = case when v_inc = 1 then v_today else u.last_active_day end,
    updated_at = now()
  from (select last_active_day as day0 from public.user_stats where user_id = p_user) o
  where u.user_id = p_user
  returning u.answered_total, u.streak_current, o.day0 is distinct from v_today into v_ans, v_streak, v_new_day;
  if not found then
    -- İlk cavab (geriyə doldurmadan sonra yaranmış hesab): sətir yaradılır və yeniləmə təkrarlanır.
    insert into public.user_stats (user_id) values (p_user) on conflict (user_id) do nothing;
    perform public._stats_on_answer(p_user, p_ms, p_answered, p_correct);
    return;
  end if;
  if v_inc = 0 then return; end if;
  -- Sayğac 1 artır: həd yalnız yeni dəyər hədə bərabər olanda keçilir (unikal açar təkrarı onsuz da bloklayır).
  if v_ans = any (public._ms_levels('solved')) then
    perform public._milestone(p_user, 'solved', '', v_ans, jsonb_build_object('total', v_ans));
  end if;
  -- Seriya yalnız günün ilk cavabında dəyişir (o: yeniləmədən əvvəlki gün; tək aktiv sessiya, yarış yoxdur).
  if v_new_day and v_streak = any (public._ms_levels('streak')) then
    perform public._milestone(p_user, 'streak', '', v_streak, jsonb_build_object('days', v_streak));
  end if;
end $$;

-- Milestone JSON (kontrakt 5.2).
create or replace function public._milestones_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'scope', e.scope, 'level', e.level,
                                               'payload', e.payload, 'at', e.created_at) order by e.created_at desc, e.id desc), '[]'::jsonb)
  from public.feed_events e where e.user_id = p_user
$$;

-- Sessiya ərzində qazanılan (geriyə doldurulmamış) nailiyyətlər: session/finish cavabı üçün.
create or replace function public._session_milestones(p_user uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'scope', e.scope, 'level', e.level,
                                               'payload', e.payload, 'at', e.created_at) order by e.id), '[]'::jsonb)
  from public.feed_events e
  where e.user_id = p_user and not e.backfill and e.created_at >= p_from and e.created_at <= coalesce(p_to, now())
$$;

-- Stats (kontrakt 5.2). correct_total yalnız özünə. Yenilənməyən sətir köhnə seriyanı göstərmir (streak_shown).
create or replace function public._stats_json(p_user uuid, p_self boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'answered_total', coalesce(s.answered_total, 0),
    'correct_total', case when p_self then coalesce(s.correct_total, 0) end,
    'study_minutes', coalesce(s.study_ms, 0) / 60000,
    'konspekt_opened', coalesce(s.konspekt_opened, 0),
    'tests_finished', coalesce(s.tests_finished, 0),
    'active_days', coalesce(s.active_days, 0),
    'streak_current', case when s.last_active_day >= public._baku_today() - 1 then s.streak_current else 0 end,
    'streak_longest', coalesce(s.streak_longest, 0),
    'last_active_day', s.last_active_day)
  from (select 1) one left join public.user_stats s on s.user_id = p_user
$$;

-- Tam adlı kart (özü üçün; S3-də _card(v, t) görünmə qaydaları ilə bunu işlədəcək). avatar_path Edge-də avatar_url olur.
create or replace function public._card_full(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'no', p.student_no,
    'name', coalesce(nullif(trim(p.display_name), ''), 'Tələbə ' || p.student_no),
    'username', p.username, 'avatar_path', p.avatar_path, 'premium', public._premium(p.id),
    'role', case when p.role in ('teacher', 'admin') then p.role::text end,
    'private', p.is_private)
  from public.profiles p where p.id = p_user
$$;

-- profile/get. Bu dilimdə yalnız özü (p_no null və ya öz nömrəsi); başqası S3-ə qədər not_found.
create or replace function public.profile_view(p_viewer uuid, p_no bigint default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_no bigint;
begin
  select student_no into v_no from public.profiles where id = p_viewer;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if p_no is not null and p_no <> v_no then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('relation', 'self', 'card', public._card_full(p_viewer), 'full', true,
    'stats', public._stats_json(p_viewer, true), 'milestones', public._milestones_json(p_viewer),
    'friends_count', 0, 'friends_since', null);
end $$;

-- ============ 3. submit_answer (20261120000001 + Dalğa 3 sayğacı) ============
create or replace function public.submit_answer(
  p_student uuid, p_device text, p_session uuid, p_question uuid, p_chosen smallint, p_ms int
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.test_sessions; q public.questions; v_err text; v_perm int[]; v_orig smallint; v_ok boolean; v_done boolean;
  v_viewed timestamptz; v_server_ms int;
begin
  v_err := public._guard(p_student, p_device);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into s from public.test_sessions where id = p_session for update;
  if not found or s.student_id <> p_student then return jsonb_build_object('error', 'not_found'); end if;
  if s.state <> 'active' then return jsonb_build_object('error', 'session_closed'); end if;
  -- Vaxt bitibsə cavab qəbul edilmir (5 san. şəbəkə güzəşti); sessiya bağlanır.
  if s.time_limit_s is not null and now() > s.started_at + make_interval(secs => s.time_limit_s + 5) then
    perform public.finish_session(p_student, p_session);
    return jsonb_build_object('error', 'time_up');
  end if;
  if s.cursor >= cardinality(s.question_ids) or s.question_ids[s.cursor + 1] <> p_question then
    return jsonb_build_object('error', 'out_of_order');
  end if;
  select viewed_at into v_viewed from public.question_views
   where session_id = p_session and question_id = p_question order by viewed_at desc limit 1;
  if not found then return jsonb_build_object('error', 'not_viewed'); end if;
  v_server_ms := greatest(0, least(3600000, round(extract(epoch from now() - v_viewed) * 1000)::int));
  select * into q from public.questions where id = p_question;
  v_perm := public._perm(s.seed, p_question, jsonb_array_length(q.options));
  if p_chosen is not null and (p_chosen < 0 or p_chosen >= array_length(v_perm, 1)) then
    return jsonb_build_object('error', 'bad_choice');
  end if;
  v_orig := case when p_chosen is null then null else v_perm[p_chosen + 1] end;
  v_ok := v_orig is not null and v_orig = q.answer_index;
  insert into public.answers (session_id, question_id, position, chosen, correct, ms, server_ms)
  values (p_session, p_question, s.cursor + 1, v_orig, v_ok, greatest(0, least(coalesce(p_ms, 0), 3600000)), v_server_ms);
  update public.test_sessions set cursor = cursor + 1 where id = p_session;
  -- Dalğa 3: statistika və nailiyyət. İmtahanda düz sayı burada artmır (finish_session-da).
  perform public._stats_on_answer(p_student, v_server_ms, p_chosen is not null, case when s.mode = 'exam' then null else v_ok end);
  v_done := s.cursor + 1 >= cardinality(s.question_ids);
  if s.mode = 'exam' then
    -- İmtahanda nəticə yalnız sonda.
    return jsonb_build_object('accepted', true, 'done', v_done);
  end if;
  return jsonb_build_object(
    'accepted', true, 'done', v_done, 'correct', v_ok,
    'correct_display', array_position(v_perm, q.answer_index::int) - 1,
    'explanation', q.explanation,
    'option_explanations', public._reorder(q.option_explanations, v_perm),
    'law_ref', q.law_ref,
    'trap', q.trap);
end $$;

-- ============ 4. finish_session (20261104000003 + Dalğa 3 sayğacı və nailiyyətləri) ============
-- Cavaba `milestones` əlavə olunur (geriyə uyğun): bu sessiya ərzində qazanılanlar. test_sessions.result və gündəliyin
-- payload-u əvvəlki kimidir (milestones yazılmır). Təkrar çağırış (already) sayğaca toxunmur.
create or replace function public.finish_session(p_student uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.test_sessions; v_total int; v_correct int; v_wrong int; v_by jsonb; v_res jsonb; v_subject text;
        v_pct numeric; v_lvl int; r record;
begin
  select * into s from public.test_sessions where id = p_session for update;
  if not found or s.student_id <> p_student then return jsonb_build_object('error', 'not_found'); end if;
  if s.state = 'finished' then
    return s.result || jsonb_build_object('already', true)
                    || jsonb_build_object('milestones', public._session_milestones(p_student, s.started_at, s.finished_at));
  end if;
  v_total := cardinality(s.question_ids);
  select count(*) filter (where a.correct), count(*) filter (where a.chosen is not null and not a.correct)
    into v_correct, v_wrong
  from public.answers a where a.session_id = p_session;
  select coalesce(jsonb_object_agg(x.topic_id, jsonb_build_object(
           'name', x.name, 'total', x.total, 'correct', x.correct, 'wrong', x.wrong, 'blank', x.total - x.correct - x.wrong)), '{}'::jsonb)
    into v_by
  from (
    select t.id::text as topic_id, t.name, count(*) as total,
           count(*) filter (where a.correct) as correct,
           count(*) filter (where a.chosen is not null and not a.correct) as wrong
    from unnest(s.question_ids) as u (qid)
    join public.questions q on q.id = u.qid
    join public.topics t on t.id = q.topic_id
    left join public.answers a on a.session_id = p_session and a.question_id = u.qid
    group by t.id, t.name
  ) x;
  v_res := jsonb_build_object(
    'total', v_total, 'correct', v_correct, 'wrong', v_wrong, 'blank', v_total - v_correct - v_wrong,
    'percent', round(100.0 * v_correct / v_total, 1), 'by_topic', v_by, 'mode', s.mode);
  update public.test_sessions set state = 'finished', finished_at = now(), result = v_res where id = p_session;
  select name into v_subject from public.subjects where id = s.subject_id;
  insert into public.diary_entries (student_id, kind, title, payload)
  values (p_student, 'test',
          v_subject || ' · ' || case s.mode when 'exam' then 'Sınaq' when 'mistakes' then 'Səhvlərim' when 'mixed' then 'Qarışıq test' else 'Mövzu testi' end,
          v_res || jsonb_build_object('session_id', p_session));

  -- Dalğa 3: bitmiş test sayı; imtahanın düz cavabları yalnız indi (cavab anında yox).
  insert into public.user_stats (user_id, tests_finished, correct_total)
  values (p_student, 1, case when s.mode = 'exam' then v_correct else 0 end)
  on conflict (user_id) do update set tests_finished = public.user_stats.tests_finished + 1,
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
    select t.id, t.name, count(*) as total
    from public.topics t
    join public.questions q on q.topic_id = t.id and q.status = 'published'
    where t.id in (select q2.topic_id from unnest(s.question_ids) as u (qid) join public.questions q2 on q2.id = u.qid)
    group by t.id, t.name
    having count(*) >= 10
       and count(*) = count(*) filter (where
             exists (select 1 from public.srs_cards c where c.student_id = p_student and c.question_id = q.id)
             or exists (select 1 from public.answers a where a.session_id = p_session and a.question_id = q.id))
  loop
    perform public._milestone(p_student, 'topic_done', r.id::text, 1,
      jsonb_build_object('topic_name', r.name, 'subject_name', v_subject, 'total', r.total));
  end loop;
  return v_res || jsonb_build_object('milestones', public._session_milestones(p_student, s.started_at, now()));
end $$;

-- ============ 5. library_open (20261120000001 + Dalğa 3 fərqli konspekt sayı) ============
create or replace function public.library_open(p_user uuid, p_item uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i public.library_items; pr public.profiles; v_today int;
begin
  select * into pr from public.profiles where id = p_user;
  if not found then return jsonb_build_object('error', 'no_profile'); end if;
  if pr.suspended_until is not null and pr.suspended_until > now() then return jsonb_build_object('error', 'suspended'); end if;
  if not public._consented(p_user) then return jsonb_build_object('error', 'consent_required'); end if;
  select * into i from public.library_items where id = p_item;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if not public._library_access(p_user, p_item) then return jsonb_build_object('error', 'forbidden'); end if;
  if not public.is_staff(p_user) then
    select count(*) into v_today from public.audit_events
     where student_id = p_user and kind = 'library_open' and at >= public._day_start();
    if v_today >= 200 then return jsonb_build_object('error', 'daily_limit'); end if;
  end if;
  insert into public.audit_events (student_id, kind, detail) values (p_user, 'library_open', jsonb_build_object('item', p_item));
  -- Dalğa 3: fərqli konspekt sayı (ilk açılışda +1). Vaxt ölçülmür, seriyaya sayılmır.
  insert into public.user_library_reads (user_id, item_id) values (p_user, p_item) on conflict do nothing;
  if found then
    insert into public.user_stats (user_id, konspekt_opened) values (p_user, 1)
    on conflict (user_id) do update set konspekt_opened = public.user_stats.konspekt_opened + 1, updated_at = now();
  end if;
  return jsonb_build_object('kind', i.kind, 'title', i.title, 'watermark', pr.student_no, 'storage_path', i.storage_path,
    'body', case when i.kind = 'text' then (select body from public.library_bodies where item_id = p_item) end);
end $$;

-- ============ 6. Geriyə doldurma (bir dəfə; təkrar işə salmada 0 dəyişiklik) ============
-- Mövcud cədvəllər yalnız oxunur. Mövcud user_stats sətrinə toxunulmur (on conflict do nothing): təkrar tətbiq canlı
-- sayğacları sıfırlamır. Qeyd: migrasiya tranzaksiyası açıq ikən köhnə submit_answer ilə yazılan cavablar (deploy anı)
-- sayılmaya bilər; pilotda bir neçə cavab, nailiyyətə təsiri yalnız həd sərhədində.

-- 6.1 Açılmış konspektlər: audit_events library_open (400 gün saxlanır), yalnız hələ mövcud konspektlər.
insert into public.user_library_reads (user_id, item_id, first_at)
select e.student_id, i.id, min(e.at)
from public.audit_events e
join public.library_items i on i.id::text = e.detail->>'item'
join public.profiles p on p.id = e.student_id
where e.kind = 'library_open'
group by e.student_id, i.id
on conflict do nothing;

-- 6.2 Sayğaclar hər profil üçün. Aktiv günlər Bakı tarixi ilə; seriya boşluq-ada üsulu (ardıcıl günlər bir "ada").
insert into public.user_stats (user_id, answered_total, correct_total, study_ms, tests_finished, konspekt_opened,
                               active_days, streak_current, streak_longest, last_active_day)
with ans as (
  select s.student_id,
         count(*) filter (where a.chosen is not null) as answered,
         count(*) filter (where a.correct and (s.state = 'finished' or s.mode <> 'exam')) as correct,
         sum(least(coalesce(a.server_ms, a.ms), 300000)) as study
  from public.answers a join public.test_sessions s on s.id = a.session_id
  group by s.student_id
), fin as (
  select student_id, count(*) as n from public.test_sessions where state = 'finished' group by student_id
), days as (
  select distinct s.student_id, (a.answered_at at time zone 'Asia/Baku')::date as d
  from public.answers a join public.test_sessions s on s.id = a.session_id
  where a.chosen is not null
), isl as (
  select student_id, d, d - (row_number() over (partition by student_id order by d))::int as grp from days
), grp as (
  select student_id, grp, count(*) as len, max(d) as last_d from isl group by student_id, grp
), streak as (
  select student_id, sum(len) as days, max(last_d) as last_day, max(len) as longest,
         (array_agg(len order by last_d desc))[1] as cur
  from grp group by student_id
), reads as (
  select user_id, count(*) as n from public.user_library_reads group by user_id
)
select p.id, coalesce(ans.answered, 0), coalesce(ans.correct, 0), coalesce(ans.study, 0), coalesce(fin.n, 0), coalesce(reads.n, 0),
       coalesce(streak.days, 0), coalesce(streak.cur, 0), coalesce(streak.longest, 0), streak.last_day
from public.profiles p
left join ans on ans.student_id = p.id
left join fin on fin.student_id = p.id
left join streak on streak.student_id = p.id
left join reads on reads.user_id = p.id
on conflict (user_id) do nothing;

-- 6.3 Nailiyyətlər backfill = true: bülletendə heç vaxt görünmür, profildə nişandır; unikal açar təkrarı bloklayır.
insert into public.feed_events (user_id, kind, scope, level, payload, backfill)
select us.user_id, 'solved', '', lvl, jsonb_build_object('total', lvl), true
from public.user_stats us cross join unnest(public._ms_levels('solved')) as lvl
where lvl <= us.answered_total
on conflict (user_id, kind, scope, level) do nothing;

insert into public.feed_events (user_id, kind, scope, level, payload, backfill)
select us.user_id, 'streak', '', lvl, jsonb_build_object('days', lvl), true
from public.user_stats us cross join unnest(public._ms_levels('streak')) as lvl
where lvl <= us.streak_longest
on conflict (user_id, kind, scope, level) do nothing;

-- Bitmiş imtahanlardan fənn üzrə ən yaxşı səviyyə (≥ 20 sual, ≥ 80 %); bərabər və ya yüksək səviyyə varsa yazılmır.
insert into public.feed_events (user_id, kind, scope, level, payload, backfill)
select b.student_id, 'exam', b.subject_id, b.lvl,
       jsonb_build_object('subject', b.subject_id, 'subject_name', sj.name, 'percent', b.pct, 'total', b.total), true
from (
  select distinct on (s.student_id, s.subject_id) s.student_id, s.subject_id,
         (s.result->>'percent')::numeric as pct, (s.result->>'total')::int as total,
         case when (s.result->>'percent')::numeric >= 100 then 100 when (s.result->>'percent')::numeric >= 90 then 90 else 80 end as lvl
  from public.test_sessions s
  where s.state = 'finished' and s.mode = 'exam'
    and (s.result->>'total')::int >= 20 and (s.result->>'percent')::numeric >= 80
  order by s.student_id, s.subject_id, (s.result->>'percent')::numeric desc
) b
join public.subjects sj on sj.id = b.subject_id
where not exists (select 1 from public.feed_events e
                  where e.user_id = b.student_id and e.kind = 'exam' and e.scope = b.subject_id and e.level >= b.lvl)
on conflict (user_id, kind, scope, level) do nothing;

-- Tam görülmüş mövzular (my_progress: dərc olunmuş sualların hamısının kartı var), dərc olunmuş ≥ 10.
insert into public.feed_events (user_id, kind, scope, level, payload, backfill)
select c.student_id, 'topic_done', t.id::text, 1,
       jsonb_build_object('topic_name', t.name, 'subject_name', sj.name, 'total', x.total), true
from (select topic_id, count(*) as total from public.questions where status = 'published' group by topic_id having count(*) >= 10) x
join (select c.student_id, q.topic_id, count(*) as seen
      from public.srs_cards c join public.questions q on q.id = c.question_id and q.status = 'published'
      group by c.student_id, q.topic_id) c on c.topic_id = x.topic_id and c.seen = x.total
join public.topics t on t.id = x.topic_id
join public.subjects sj on sj.id = t.subject_id
join public.profiles p on p.id = c.student_id
on conflict (user_id, kind, scope, level) do nothing;

-- ============ 7. İcazələr: hamısı yalnız service_role ============
do $$
declare f text;
begin
  foreach f in array array[
    'public._ms_levels(text)', 'public._baku_today()', 'public._milestone(uuid,text,text,integer,jsonb,boolean)',
    'public._stats_on_answer(uuid,integer,boolean,boolean)', 'public._milestones_json(uuid)',
    'public._session_milestones(uuid,timestamptz,timestamptz)', 'public._stats_json(uuid,boolean)', 'public._card_full(uuid)',
    'public.profile_view(uuid,bigint)', 'public.submit_answer(uuid,text,uuid,uuid,smallint,integer)',
    'public.finish_session(uuid,uuid)', 'public.library_open(uuid,uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
