-- Səsli dərslər (karyeram-ders saytındakı 15 dərs) tətbiqin içində. Faylların özü saytdadır (Cloudflare); burada yalnız
-- siyahı və birdəfəlik bilet var. Ortaq sirr yoxdur:
--   1. Tətbiq Edge `lesson/ticket` çağırır: Edge 256 bitlik bilet yaradır, bura yalnız SHA-256 heşini yazır (120 saniyə).
--   2. Saytın Worker-i Edge `public/lesson/redeem` çağırır: bilet atomik olaraq bir dəfə istifadə olunur.
-- Yalnız yeni obyektlər; mövcud funksiyalardan təkcə `_user_rate_keys` (20261209000007) yenilənir: + 'lesson_ticket'.
-- Geri qaytarma: Edge-in əvvəlki versiyası kifayətdir; cədvəllərə başqa heç nə istinad etmir.
set lock_timeout = '5s';

-- ============ 1. Siyahı ============
create table public.voiced_lessons (
  id text primary key check (id ~ '^[a-z0-9]{1,16}$'),
  subject_id text not null references public.subjects (id) on delete cascade,
  title text not null check (length(title) between 1 and 140),
  sub text not null default '' check (length(sub) <= 200),
  mark text not null check (length(mark) between 1 and 8),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort int not null default 0,
  free boolean not null default true,
  published boolean not null default true
);
create index voiced_lessons_subject on public.voiced_lessons (subject_id, sort);
alter table public.voiced_lessons enable row level security;
-- library_items_read kimi: başlıq hər girişli istifadəçiyə görünür, açmaq icazəsi biletdədir. Dərc olunmayan görünmür.
create policy voiced_lessons_read on public.voiced_lessons for select to authenticated using (published);
revoke all on public.voiced_lessons from anon, authenticated;
grant select on public.voiced_lessons to authenticated;
grant select, insert, update, delete on public.voiced_lessons to service_role;

-- Təzə bazada migrasiyalar prod/base.sql və seed.sql-dən əvvəl işləyir: iki fənn eyni dəyərlərlə (onlar da on conflict do nothing).
insert into public.subjects (id, name, sort) values ('qanun', 'Qanunvericilik', 2), ('informatika', 'İnformatika', 3)
on conflict (id) do nothing;

-- Saytın siyahısı ilə eyni (Karyeram_Sayt/public/s/app.js, LESSONS). İnformatika və Ofis proqramları → informatika.
insert into public.voiced_lessons (id, subject_id, title, sub, mark, color, sort) values
  ('inf', 'informatika', 'İnformatikanın əsasları', 'İnformasiya, kodlaşdırma, ölçü vahidləri', 'İ', '#9a6208', 1),
  ('hw', 'informatika', 'Hardware', 'Kompüterin texniki (aparat) təminatı', 'HW', '#2a4a86', 2),
  ('sw', 'informatika', 'Software', 'Kompüterin proqram təminatı', 'SW', '#3f6fa8', 3),
  ('os', 'informatika', 'Əməliyyat və fayl sistemləri', 'Windows, FAT, NTFS, disklər', 'OS', '#4a66b8', 4),
  ('w11', 'informatika', 'Windows 11', 'Əməliyyat sistemi ilə iş', '11', '#2F7F9E', 5),
  ('kb', 'informatika', 'Kompüter şəbəkələri', 'LAN, topologiyalar, avadanlıq', 'LAN', '#16706f', 6),
  ('net', 'informatika', 'Qlobal şəbəkələr. İnternet', 'IP, DNS, protokollar, brauzerlər', 'WWW', '#1d7a52', 7),
  ('ed', 'informatika', 'Elektron dövlət', 'E-hökumət, EHİS, elektron imza', 'e-dv', '#b5483f', 8),
  ('wd', 'informatika', 'Word 2019', 'Mətn redaktoru', 'W', '#2b579a', 9),
  ('xl', 'informatika', 'Excel 2019', 'Elektron cədvəllər', 'X', '#217346', 10),
  ('pp', 'informatika', 'PowerPoint 2019', 'Təqdimatlar', 'P', '#b7472a', 11),
  ('ac', 'informatika', 'Access 2019', 'Verilənlər bazası', 'A', '#A4373A', 12),
  ('dl', 'qanun', 'Dövlət dili haqqında Qanun', 'Maddə 1–20: status, tətbiq sahələri, məsuliyyət', 'DD', '#1b2b44', 13),
  ('rz', 'qanun', 'Dövlət rəmzləri', 'Bayraq, Gerb və Himndən istifadə qaydaları', 'DR', '#2f7f9e', 14),
  ('mh', 'qanun', 'Məhkəmələr və hakimlər haqqında Qanun', 'Yaddaş kitabçası: məhkəmə sistemi və prinsiplər', 'MH', '#c9973a', 15);

-- ============ 2. Bilet ============
create table public.lesson_tickets (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id text not null references public.voiced_lessons (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);
comment on table public.lesson_tickets is 'Səsli dərs üçün birdəfəlik bilet: yalnız SHA-256 heşi. Klientə bağlıdır; vaxtı keçən sətirlər silinir.';
create index lesson_tickets_user on public.lesson_tickets (user_id);
create index lesson_tickets_lesson on public.lesson_tickets (lesson_id);
create index lesson_tickets_expires on public.lesson_tickets (expires_at);
alter table public.lesson_tickets enable row level security;
-- Siyasət yoxdur: klient (anon, authenticated) nə oxuya, nə yaza bilər.
revoke all on public.lesson_tickets from anon, authenticated;
grant select, insert, update, delete on public.lesson_tickets to service_role;

reset lock_timeout;

-- Dərs dərc olunub və istifadəçinin girişi var (library_items qaydası: pulsuz, pulsuz mərhələ, müəllim/admin, aktiv abunə).
create or replace function public._lesson_access(p_user uuid, p_lesson text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.voiced_lessons l
    where l.id = p_lesson and l.published and (
      l.free
      or public._free_access()
      or public.is_staff(p_user)
      or exists (select 1 from public.enrollments e where e.student_id = p_user and e.subject_id = l.subject_id and e.access_until > now())))
$$;

-- Vaxtı keçmiş biletlər (işlənmiş bilet də ən çox 120 saniyədən sonra bura düşür). Kilidli sətir gözlənilmir.
create or replace function public._lesson_tickets_cleanup(p_batch int default 20000) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.lesson_tickets where hash = any (array(
    select hash from public.lesson_tickets where expires_at < now() limit p_batch for update skip locked));
  get diagnostics n = row_count;
  return n;
end $$;

-- Edge `lesson/ticket`. Rədd: no_profile | suspended | consent_required | rate_limited | lesson_not_found | forbidden.
-- Limit: dəqiqədə 10, gündə 200 (library_open ilə eyni gündəlik hədd); rədd olunan cəhd də sayılır.
create or replace function public.lesson_ticket_create(p_user uuid, p_lesson text, p_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error', 'bad_hash'); end if;
  v_err := public._actor_ok(p_user);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if not public._user_rate(p_user, 'lesson_ticket', 10, 200) then return jsonb_build_object('error', 'rate_limited'); end if;
  if not exists (select 1 from public.voiced_lessons where id = p_lesson and published) then return jsonb_build_object('error', 'lesson_not_found'); end if;
  if not public._lesson_access(p_user, p_lesson) then return jsonb_build_object('error', 'forbidden'); end if;

  perform public._lesson_tickets_cleanup(500);
  insert into public.lesson_tickets (hash, user_id, lesson_id, expires_at) values (p_hash, p_user, p_lesson, now() + interval '120 seconds')
  on conflict (hash) do nothing;
  if found then
    insert into public.audit_events (student_id, kind, detail) values (p_user, 'lesson_ticket', jsonb_build_object('lesson', p_lesson));
  elsif not exists (select 1 from public.lesson_tickets
                     where hash = p_hash and user_id = p_user and lesson_id = p_lesson and used_at is null and expires_at > now()) then
    -- Eyni heş yalnız Edge-in şəbəkə təkrarında gəlir (restDb): həmin bilet hələ etibarlıdırsa uğur, əks halda rədd.
    return jsonb_build_object('error', 'ticket_invalid');
  end if;
  return jsonb_build_object('lesson', p_lesson, 'expires_in', 120);
end $$;

-- Edge `public/lesson/redeem`. Atomik: paralel iki çağırışdan ikincisi sətir kilidini gözləyir və used_at-ı dolu görür.
-- Bilet verildikdən sonra hesab dayandırılıb, razılıq/giriş itib və ya dərs dərcdən çıxıbsa, bilet yanır və eyni xəta qayıdır.
create or replace function public.lesson_ticket_redeem(p_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_lesson text; pr public.profiles;
begin
  update public.lesson_tickets set used_at = now()
   where hash = p_hash and used_at is null and expires_at > now()
  returning user_id, lesson_id into v_user, v_lesson;
  if not found or public._actor_ok(v_user) is not null or not public._lesson_access(v_user, v_lesson) then
    return jsonb_build_object('error', 'ticket_invalid');
  end if;
  select * into pr from public.profiles where id = v_user;
  insert into public.audit_events (student_id, kind, detail) values (v_user, 'lesson_open', jsonb_build_object('lesson', v_lesson));
  return jsonb_build_object('lesson', v_lesson, 'student_no', pr.student_no, 'name', pr.display_name);
end $$;

-- Limit açarları (hesab silinəndə): 20261209000007-dəki siyahı + lesson_ticket.
create or replace function public._user_rate_keys(p_user uuid) returns text[]
language sql stable security definer set search_path = public, extensions as $$
  select array(select encode(extensions.digest(p_user::text || ':' || b, 'sha256'), 'hex')
                 from unnest(array['avatar', 'block', 'comment', 'friend_request', 'like', 'name', 'name_try', 'profile', 'uname',
                                   'search', 'report', 'lesson_ticket']) b)
$$;

-- ============ 3. İcazələr: yalnız service_role ============
do $$
declare f text;
begin
  foreach f in array array['public._lesson_access(uuid,text)', 'public._lesson_tickets_cleanup(int)', 'public.lesson_ticket_create(uuid,text,text)',
                           'public.lesson_ticket_redeem(text)', 'public._user_rate_keys(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ============ 4. Gecə təmizliyi ============
-- Hər yeni bilet köhnələri silir; bu, trafik olmayan günlər üçündür. maintenance_cleanup-a toxunulmur (ayrıca iş).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname = 'karyeram-lesson-tickets';
    perform cron.schedule('karyeram-lesson-tickets', '27 0 * * *', 'select public._lesson_tickets_cleanup()');
  end if;
end $$;
