-- UI 2027 P1 (Instagram analizi 2, §2 "Sosial sübut"): səhvlərə baxışda "Bu suala verilən cavabların X%-i düzdür".
-- Rəqəm yalnız bazadan gəlir: digər tələbələrin bu suala verdiyi cavablar (boş buraxılanlar sayılmır, tələbənin öz
-- cavabları çıxarılır). Az cavabda faiz yanıltıcıdır, ona görə 20-dən az cavab olanda `others` null qalır.
-- Forward-only: session_review `create or replace` ilə yenilənir (mətn 20261103000001_core.sql-dən köçürülüb,
-- dəyişən yer yalnız 'others' sahəsi və onun lateral sorğusudur). Düzgün variant və statistika yalnız bitmiş sessiyada
-- qayıdır, ADR-0003 dəyişmir.

create or replace function public.session_review(p_student uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.test_sessions;
begin
  select * into s from public.test_sessions where id = p_session;
  if not found or s.student_id <> p_student then return jsonb_build_object('error', 'not_found'); end if;
  if s.state <> 'finished' then return jsonb_build_object('error', 'not_finished'); end if;
  return jsonb_build_object('watermark', (select student_no from public.profiles where id = p_student), 'items', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'position', u.ord, 'question_id', q.id, 'topic', t.name, 'stem', q.stem,
      'options', public._reorder(q.options, pm.perm),
      'chosen_display', case when a.chosen is null then null else array_position(pm.perm, a.chosen::int) - 1 end,
      'correct_display', array_position(pm.perm, q.answer_index::int) - 1,
      'correct', coalesce(a.correct, false),
      'explanation', q.explanation,
      'option_explanations', public._reorder(q.option_explanations, pm.perm),
      'trap', q.trap, 'law_ref', q.law_ref,
      'others', case when ot.n >= 20 then jsonb_build_object('n', ot.n, 'pct', round(100.0 * ot.ok / ot.n)::int) end
    ) order by u.ord), '[]'::jsonb)
    from unnest(s.question_ids) with ordinality as u (qid, ord)
    join public.questions q on q.id = u.qid
    join public.topics t on t.id = q.topic_id
    left join public.answers a on a.session_id = s.id and a.question_id = q.id
    cross join lateral (select public._perm(s.seed, q.id, jsonb_array_length(q.options)) as perm) pm
    cross join lateral (
      select count(*)::int as n, count(*) filter (where oa.correct)::int as ok
      from public.answers oa join public.test_sessions os on os.id = oa.session_id
      where oa.question_id = q.id and oa.chosen is not null and os.student_id <> p_student) ot
    where u.ord <= greatest(s.cursor, 0) or a.question_id is not null));
end $$;

-- Testdən yarıda çıxma pəncərəsi (sahibin istəyi, 2026-12-19): "Bu gün N tələbə bu fəndən test bitirib".
-- Real say: bu gün (Bakı günü, _day_start) bu fəndə ən azı bir testi bitirən digər tələbələrin sayı. Tək-tək adamı
-- tanımaq olmasın deyə 3-dən az olanda 0 qaytarılır (klient 0-da cümləni göstərmir). Yalnız Edge (service_role) çağırır.
create or replace function public.finished_today(p_student uuid, p_subject text) returns int
language sql stable security definer set search_path = public as $$
  select case when n >= 3 then n else 0 end from (
    select count(distinct student_id)::int as n from public.test_sessions
     where subject_id = p_subject and state = 'finished' and finished_at >= public._day_start() and student_id <> p_student) x
$$;
revoke execute on function public.finished_today(uuid, text) from public, anon, authenticated;
