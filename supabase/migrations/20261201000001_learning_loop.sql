-- V1 öyrənmə dövrəsi (2026-12-01): irəliləyiş xülasəsi (Əsas, Fənlər, Təkrar ekranları) və sual xətası bildirişi.
-- Hər iki funksiya yalnız Edge API-dən (service_role) çağırılır: tələbənin ID-si tokendən gəlir.

-- ============ FR-058: irəliləyiş xülasəsi ============
-- Mövzu üzrə: dərc olunmuş sual sayı, tələbənin gördüyü, son cavabı düz olan və təkrar vaxtı çatmış suallar.
-- Sualın mətni və cavabı qaytarılmır (yalnız saylar). `open`: mövzu bu tələbəyə açıqdır (candidates() ilə eyni qayda).
-- "Vaxtı çatıb" @karyeram/core `isDue` ilə eynidir: kart yeni deyil (state <> 0) və due keçmişdədir.
create or replace function public.my_progress(p_student uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'topic_id', x.topic_id, 'subject_id', x.subject_id, 'open', x.open,
      'total', x.total, 'seen', x.seen, 'correct', x.correct, 'due', x.due)
    order by x.subject_id, x.sort, x.topic_id), '[]'::jsonb)
  from (
    select t.id as topic_id, t.subject_id, t.sort,
      (t.free or public._free_access() or exists (
        select 1 from public.enrollments e
        where e.student_id = p_student and e.subject_id = t.subject_id and e.access_until > now())) as open,
      count(q.id) as total,
      count(c.question_id) as seen,
      count(*) filter (where c.last_correct) as correct,
      count(*) filter (where c.question_id is not null
        and coalesce((c.card->>'state')::int, 0) <> 0
        and (c.card->>'due')::timestamptz <= now()) as due
    from public.topics t
    left join public.questions q on q.topic_id = t.id and q.status = 'published'
    left join public.srs_cards c on c.student_id = p_student and c.question_id = q.id
    group by t.id, t.subject_id, t.sort, t.free
  ) x
$$;
revoke execute on function public.my_progress(uuid) from public, anon, authenticated;
grant execute on function public.my_progress(uuid) to service_role;

-- ============ FR-059: sual xətası bildirişi ============
-- Tələbə test zamanı gördüyü sualda səhv (yanlış açar, yazı xətası, anlaşılmaz mətn, köhnəlmiş qanun) bildirir.
-- Bir tələbə bir sual üçün bir bildiriş saxlayır (təkrar göndəriş əvvəlkini yeniləyir).
create table public.question_reports (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('wrong_answer', 'typo', 'unclear', 'outdated', 'other')),
  note text check (note is null or length(note) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'fixed', 'rejected')),
  created_at timestamptz not null default now(),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  unique (question_id, student_id)
);
create index question_reports_open on public.question_reports (created_at desc) where status = 'open';
create index question_reports_student_day on public.question_reports (student_id, created_at desc);

alter table public.question_reports enable row level security;
-- Tələbə öz bildirişlərini, müəllim/admin (MFA ilə) hamısını oxuyur. Yazı yalnız RPC ilə.
create policy question_reports_self on public.question_reports for select to authenticated using (student_id = auth.uid());
create policy question_reports_staff on public.question_reports for select to authenticated
  using (public.is_staff(auth.uid()) and public._staff_aal_ok());
revoke insert, update, delete on public.question_reports from anon, authenticated;

create or replace function public.report_question(p_student uuid, p_question uuid, p_reason text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pr public.profiles; v_note text := nullif(trim(coalesce(p_note, '')), ''); v_today int;
begin
  select * into pr from public.profiles where id = p_student;
  if not found then return jsonb_build_object('error', 'no_profile'); end if;
  if pr.suspended_until is not null and pr.suspended_until > now() then return jsonb_build_object('error', 'suspended'); end if;
  if p_reason is null or p_reason not in ('wrong_answer', 'typo', 'unclear', 'outdated', 'other') then
    return jsonb_build_object('error', 'bad_reason');
  end if;
  if v_note is not null and length(v_note) > 500 then return jsonb_build_object('error', 'bad_note'); end if;
  -- Yalnız tələbəyə həqiqətən göstərilmiş sual: ID-ni təxmin edib bankı yoxlamaq olmur.
  if not exists (select 1 from public.question_views v where v.student_id = p_student and v.question_id = p_question) then
    return jsonb_build_object('error', 'not_found');
  end if;
  select count(*) into v_today from public.question_reports
   where student_id = p_student and created_at >= public._day_start() and question_id <> p_question;
  if v_today >= 30 then return jsonb_build_object('error', 'daily_limit'); end if;

  insert into public.question_reports (question_id, student_id, reason, note)
  values (p_question, p_student, p_reason, v_note)
  on conflict (question_id, student_id) do update
    set reason = excluded.reason, note = excluded.note, status = 'open', created_at = now(), resolved_by = null, resolved_at = null;
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.report_question(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.report_question(uuid, uuid, text, text) to service_role;

-- Müəllim otağı: açıq bildirişlər sual üzrə qruplaşdırılır (ən çox bildirilən öndə).
create or replace function public.staff_question_reports(p_staff uuid, p_subject text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff(p_staff) then return jsonb_build_object('error', 'forbidden'); end if;
  return jsonb_build_object('reports', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.count desc, x.last_at desc)
    from (
      select r.question_id, t.subject_id, t.name as topic, left(q.stem, 200) as stem,
             count(*) as count, max(r.created_at) as last_at,
             jsonb_agg(distinct r.reason) as reasons,
             coalesce(jsonb_agg(r.note order by r.created_at desc) filter (where r.note is not null), '[]'::jsonb) as notes
      from public.question_reports r
      join public.questions q on q.id = r.question_id
      join public.topics t on t.id = q.topic_id
      where r.status = 'open' and (p_subject is null or t.subject_id = p_subject)
      group by r.question_id, t.subject_id, t.name, q.stem
      limit 200
    ) x), '[]'::jsonb));
end $$;
revoke execute on function public.staff_question_reports(uuid, text) from public, anon, authenticated;
grant execute on function public.staff_question_reports(uuid, text) to service_role;

-- Müəllim bildirişləri bağlayır: sual düzəldilib (fixed) və ya bildiriş əsassızdır (rejected).
create or replace function public.staff_resolve_reports(p_staff uuid, p_question uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_staff(p_staff) then return jsonb_build_object('error', 'forbidden'); end if;
  if p_status is null or p_status not in ('fixed', 'rejected') then return jsonb_build_object('error', 'bad_status'); end if;
  update public.question_reports set status = p_status, resolved_by = p_staff, resolved_at = now()
   where question_id = p_question and status = 'open';
  get diagnostics n = row_count;
  insert into public.audit_events (student_id, kind, detail)
  values (p_staff, 'question_reports_resolved', jsonb_build_object('question', p_question, 'status', p_status, 'count', n));
  return jsonb_build_object('resolved', n);
end $$;
revoke execute on function public.staff_resolve_reports(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.staff_resolve_reports(uuid, uuid, text) to service_role;
