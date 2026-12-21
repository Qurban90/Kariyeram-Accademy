-- Yayım auditi (2026-12-19), Bölmə 1 və 2: D-105, D-106, D-108, D-207. Yalnız icazə, siyasət, funksiya ayarı və indeks:
-- heç bir cədvəl yenidən yazılmır, məlumat dəyişmir. Fayl təkrar tətbiq oluna bilir (idempotent). Geri qaytarma: docs/ROLLBACK.md.
--
-- D-105  is_staff(uuid), _live_is_host(uuid,uuid), _live_is_participant(uuid,uuid), _live_can_access(uuid,live_sessions),
--        _live_is_host_own(uuid,uuid), _live_can_access_own(uuid,live_sessions) `authenticated`-ə açıq idi (RLS siyasətləri
--        onları sorğu edənin hüququ ilə çağırır), ona görə /rest/v1/rpc/... ilə BAŞQASININ ID-si verilə bilirdi.
--        Düzəliş: ID-ni həmişə auth.uid()-dən götürən `_my_*` köməkçiləri (köhnə funksiyaya ötürür, məntiq bir yerdədir),
--        bütün siyasətlər onlara keçir, köhnə altı funksiyadan icazə anon/authenticated/PUBLIC-dən götürülür.
--        Köhnələri çağıran RPC-lər SECURITY DEFINER-dir (sahib postgres), Edge service_role ilə çağırır: təsirsiz.
-- D-106  anon/authenticated-in cədvəllərdə yazma tipli icazələri (INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER,
--        PG17-də MAINTAIN) və ardıcıllıq (sequence) icazələri götürülür; gələcək cədvəllər üçün defolt da. SELECT-ə
--        toxunulmur (klientin birbaşa oxumaları və Realtime live_chat SELECT + RLS ilə işləyir). Klient heç yerdə
--        birbaşa yazmır (apps/app: .insert/.update/.upsert/.delete/.rpc yoxdur, git tarixçəsində də); yazma Edge → RPC.
-- D-108  search_path-i sabit olmayan 25 funksiyaya repo qaydası ilə `search_path = public` (kataloqdan çıxarılıb; gövdələr
--        yalnız pg_catalog funksiyalarını və `public.` ilə yazılmış adları işlədir). _mask_email/_mask_phone klientə bağlanır.
-- D-207  13 siyasətdə auth.uid() → (select auth.uid()) (initplan: sorğuda bir dəfə); question_reports-un iki icazə verən
--        siyasəti eyni mənalı bir siyasətdə birləşir; 10 xarici açara indeks. question_views-ə əsas açar ƏLAVƏ OLUNMUR
--        (cədvəlin yenidən yazılması + ən çox yazılan cədvəl; ayrıca qərar, docs/ROLLBACK.md).
--
-- Kilid: siyasət dəyişikliyi hər cədvələ qısa AccessExclusive, indeks SHARE kilidi alır. Supabase CLI faylı bir
-- tranzaksiyada işlədir: lock_timeout aşılsa hamısı geri qayıdır, sakit vaxtda təkrar edilir.

set lock_timeout = '5s';

-- =====================================================================================================================
-- D-105: yalnız öz ID-si ilə işləyən köməkçilər
-- =====================================================================================================================
create or replace function public._my_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff(auth.uid())
$$;

create or replace function public._my_live_is_host(p_session uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public._live_is_host(auth.uid(), p_session)
$$;

create or replace function public._my_live_is_host_own(p_session uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public._live_is_host_own(auth.uid(), p_session)
$$;

create or replace function public._my_live_is_participant(p_session uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public._live_is_participant(auth.uid(), p_session)
$$;

create or replace function public._my_live_can_access(s public.live_sessions) returns boolean
language sql stable security definer set search_path = public as $$
  select public._live_can_access(auth.uid(), s)
$$;

create or replace function public._my_live_can_access_own(s public.live_sessions) returns boolean
language sql stable security definer set search_path = public as $$
  select public._live_can_access_own(auth.uid(), s)
$$;

revoke execute on function public._my_is_staff() from public, anon;
revoke execute on function public._my_live_is_host(uuid) from public, anon;
revoke execute on function public._my_live_is_host_own(uuid) from public, anon;
revoke execute on function public._my_live_is_participant(uuid) from public, anon;
revoke execute on function public._my_live_can_access(public.live_sessions) from public, anon;
revoke execute on function public._my_live_can_access_own(public.live_sessions) from public, anon;
grant execute on function public._my_is_staff() to authenticated, service_role;
grant execute on function public._my_live_is_host(uuid) to authenticated, service_role;
grant execute on function public._my_live_is_host_own(uuid) to authenticated, service_role;
grant execute on function public._my_live_is_participant(uuid) to authenticated, service_role;
grant execute on function public._my_live_can_access(public.live_sessions) to authenticated, service_role;
grant execute on function public._my_live_can_access_own(public.live_sessions) to authenticated, service_role;

-- =====================================================================================================================
-- D-105 + D-207: siyasətlər eyni məna ilə yenidən yaradılır. Köhnə ifadə şərhdə; X(auth.uid(), …) ≡ _my_X(…).
-- =====================================================================================================================

-- profiles: (id = auth.uid()) OR is_staff(auth.uid())
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public._my_is_staff()));

-- diary_entries: (student_id = auth.uid()) OR is_staff(auth.uid())
drop policy if exists diary_read on public.diary_entries;
create policy diary_read on public.diary_entries for select to authenticated
  using (student_id = (select auth.uid()) or (select public._my_is_staff()));

-- questions: is_staff(auth.uid())  (məhdudlaşdırıcı questions_staff_mfa dəyişmir)
drop policy if exists questions_staff_read on public.questions;
create policy questions_staff_read on public.questions for select to authenticated
  using ((select public._my_is_staff()));

-- question_reports: iki icazə verən siyasət (OR ilə birləşirdi) bir siyasətdə:
--   question_reports_self:  student_id = auth.uid()
--   question_reports_staff: is_staff(auth.uid()) AND _staff_aal_ok()
drop policy if exists question_reports_self on public.question_reports;
drop policy if exists question_reports_staff on public.question_reports;
drop policy if exists question_reports_read on public.question_reports;
create policy question_reports_read on public.question_reports for select to authenticated
  using (student_id = (select auth.uid()) or ((select public._my_is_staff()) and (select public._staff_aal_ok())));

-- Yalnız öz sətri: x = auth.uid()
drop policy if exists enrollments_self on public.enrollments;
create policy enrollments_self on public.enrollments for select to authenticated
  using (student_id = (select auth.uid()));

drop policy if exists sessions_self on public.test_sessions;
create policy sessions_self on public.test_sessions for select to authenticated
  using (student_id = (select auth.uid()));

drop policy if exists cards_self on public.srs_cards;
create policy cards_self on public.srs_cards for select to authenticated
  using (student_id = (select auth.uid()));

drop policy if exists consents_self on public.consents;
create policy consents_self on public.consents for select to authenticated
  using (user_id = (select auth.uid()));

-- live_sessions: _live_can_access(auth.uid(), live_sessions.*)
drop policy if exists live_sessions_read on public.live_sessions;
create policy live_sessions_read on public.live_sessions for select to authenticated
  using (public._my_live_can_access(live_sessions));

-- live_participants: _live_is_participant(auth.uid(), session_id) OR _live_is_host(auth.uid(), session_id)
drop policy if exists live_participants_read on public.live_participants;
create policy live_participants_read on public.live_participants for select to authenticated
  using (public._my_live_is_participant(session_id) or public._my_live_is_host(session_id));

-- live_chat: deleted_at IS NULL AND (_live_is_participant(auth.uid(), session_id) OR _live_is_host(auth.uid(), session_id))
drop policy if exists live_chat_read on public.live_chat;
create policy live_chat_read on public.live_chat for select to authenticated
  using (deleted_at is null and (public._my_live_is_participant(session_id) or public._my_live_is_host(session_id)));

-- live_hands: (user_id = auth.uid()) OR _live_is_host(auth.uid(), session_id)
drop policy if exists live_hands_read on public.live_hands;
create policy live_hands_read on public.live_hands for select to authenticated
  using (user_id = (select auth.uid()) or public._my_live_is_host(session_id));

-- Məhdudlaşdırıcı aal siyasətləri (20261209000009): X((select auth.uid()), …) → _my_X(…). Məna eynidir.
drop policy if exists live_sessions_staff_mfa on public.live_sessions;
create policy live_sessions_staff_mfa on public.live_sessions as restrictive for select to authenticated
  using (public._my_live_can_access_own(live_sessions) or (select public._staff_aal_ok()));

drop policy if exists live_participants_staff_mfa on public.live_participants;
create policy live_participants_staff_mfa on public.live_participants as restrictive for select to authenticated
  using (public._my_live_is_participant(session_id) or public._my_live_is_host_own(session_id) or (select public._staff_aal_ok()));

drop policy if exists live_chat_staff_mfa on public.live_chat;
create policy live_chat_staff_mfa on public.live_chat as restrictive for select to authenticated
  using (public._my_live_is_participant(session_id) or public._my_live_is_host_own(session_id) or (select public._staff_aal_ok()));

drop policy if exists live_hands_staff_mfa on public.live_hands;
create policy live_hands_staff_mfa on public.live_hands as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or public._my_live_is_host_own(session_id) or (select public._staff_aal_ok()));

-- Qoruyucu: icazəsi götürüləcək funksiyalardan HEÇ BİR siyasət/görünüş (istənilən sxemdə, məs. istehsalda paneldən
-- yaradılmış storage siyasəti) və anon/authenticated-in çağıra bildiyi SECURITY INVOKER funksiya asılı olmamalıdır:
-- əks halda REVOKE həmin oxumanı sındırardı. Varsa migrasiya REVOKE-dan ƏVVƏL dayanır (tranzaksiya geri qayıdır).
do $$
declare v_dep text;
begin
  select string_agg(d.classid::regclass::text || ':' || d.objid, ', ') into v_dep
    from pg_depend d
   where d.refclassid = 'pg_proc'::regclass
     and d.refobjid in ('public.is_staff(uuid)'::regprocedure, 'public._live_is_host(uuid,uuid)'::regprocedure,
                        'public._live_is_host_own(uuid,uuid)'::regprocedure, 'public._live_is_participant(uuid,uuid)'::regprocedure,
                        'public._live_can_access(uuid,public.live_sessions)'::regprocedure,
                        'public._live_can_access_own(uuid,public.live_sessions)'::regprocedure)
     and d.classid in ('pg_policy'::regclass, 'pg_rewrite'::regclass);
  if v_dep is not null then
    raise exception 'D-105: köhnə köməkçidən asılı siyasət/görünüş qalıb (%), REVOKE oxumanı sındırardı', v_dep;
  end if;
  select string_agg(p.oid::regprocedure::text, ', ') into v_dep
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname not in ('pg_catalog', 'information_schema') and not p.prosecdef
     and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))
     and p.prosrc ~ '\m(is_staff|_live_is_host|_live_is_host_own|_live_is_participant|_live_can_access|_live_can_access_own)\M';
  if v_dep is not null then
    raise exception 'D-105: klientin çağırdığı SECURITY INVOKER funksiya köhnə köməkçini işlədir (%)', v_dep;
  end if;
end $$;

revoke execute on function public.is_staff(uuid) from public, anon, authenticated;
revoke execute on function public._live_is_host(uuid, uuid) from public, anon, authenticated;
revoke execute on function public._live_is_host_own(uuid, uuid) from public, anon, authenticated;
revoke execute on function public._live_is_participant(uuid, uuid) from public, anon, authenticated;
revoke execute on function public._live_can_access(uuid, public.live_sessions) from public, anon, authenticated;
revoke execute on function public._live_can_access_own(uuid, public.live_sessions) from public, anon, authenticated;
-- Edge (library.ts uploadUrl) is_staff-i service_role ilə RPC kimi çağırır: açıq qalır (təkrar grant zərərsizdir).
grant execute on function public.is_staff(uuid) to service_role;
grant execute on function public._live_is_host(uuid, uuid) to service_role;
grant execute on function public._live_is_host_own(uuid, uuid) to service_role;
grant execute on function public._live_is_participant(uuid, uuid) to service_role;
grant execute on function public._live_can_access(uuid, public.live_sessions) to service_role;
grant execute on function public._live_can_access_own(uuid, public.live_sessions) to service_role;

-- =====================================================================================================================
-- D-106: yazma tipli cədvəl və ardıcıllıq icazələri (mövcud + gələcək obyektlər)
-- =====================================================================================================================
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
-- MAINTAIN (VACUUM/ANALYZE/REINDEX/CLUSTER/REFRESH/LOCK) yalnız PostgreSQL 17-də var: köhnə versiyada açar söz xətadır.
do $$
begin
  if current_setting('server_version_num')::int >= 170000 then
    execute 'revoke maintain on all tables in schema public from anon, authenticated';
    execute 'alter default privileges in schema public revoke maintain on tables from anon, authenticated';
  end if;
end $$;

-- =====================================================================================================================
-- D-108: sabit search_path (repo qaydası: public). Siyahı lokal miqrasiya olunmuş bazanın kataloqundan:
--   select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace
--     and not exists (select 1 from unnest(coalesce(proconfig, '{}')) c where c like 'search_path=%');
-- Hamısı SECURITY INVOKER-dir; heç biri indeks ifadəsində, CHECK-də və ya görünüşdə işlənmir (iki trigger funksiyası var).
-- =====================================================================================================================
alter function public._bad_chars(text) set search_path = public;
alter function public._baku_today() set search_path = public;
alter function public._comment_bad_chars(text) set search_path = public;
alter function public._current_version(text) set search_path = public;
alter function public._day_start() set search_path = public;
alter function public._fold(text) set search_path = public;
alter function public._link_form(text) set search_path = public;
alter function public._link_pre(text) set search_path = public;
alter function public._mask_email(text) set search_path = public;
alter function public._mask_phone(text) set search_path = public;
alter function public._ms_levels(text) set search_path = public;
alter function public._name_allowed(text) set search_path = public;
alter function public._name_translit(text) set search_path = public;
alter function public._pair_key(uuid, uuid) set search_path = public;
alter function public._questions_touch() set search_path = public;
alter function public._reorder(jsonb, integer[]) set search_path = public;
alter function public._reserved_joined(text) set search_path = public;
alter function public._reserved_name(text) set search_path = public;
alter function public._reserved_skeleton(text) set search_path = public;
alter function public._reserved_tokens(text) set search_path = public;
alter function public._short_name(text, bigint) set search_path = public;
alter function public._test_sessions_total() set search_path = public;
alter function public._text_compact(text) set search_path = public;
alter function public._text_nfkd(text) set search_path = public;
alter function public._text_skeleton(text) set search_path = public;

-- Maskalama köməkçilərini klient çağırmır (yalnız SECURITY DEFINER RPC-lərin içində): PUBLIC/anon/authenticated-dən götürülür.
revoke execute on function public._mask_email(text) from public, anon, authenticated;
revoke execute on function public._mask_phone(text) from public, anon, authenticated;
grant execute on function public._mask_email(text) to service_role;
grant execute on function public._mask_phone(text) to service_role;

-- =====================================================================================================================
-- D-207: xarici açar indeksləri (advisor "unindexed_foreign_keys"). Supabase CLI faylı tranzaksiyada işlədir, ona görə
-- CONCURRENTLY mümkün deyil; cədvəllər kiçikdir (istehsal bazası ~18 MB), kilid lock_timeout ilə məhduddur.
-- =====================================================================================================================
create index if not exists test_sessions_subject_fk on public.test_sessions (subject_id);
create index if not exists enrollments_subject_fk on public.enrollments (subject_id);
create index if not exists live_sessions_subject_fk on public.live_sessions (subject_id);
create index if not exists live_sessions_venue_fk on public.live_sessions (venue_id);
create index if not exists venues_owner_fk on public.venues (owner_id);
create index if not exists venues_subject_fk on public.venues (subject_id);
create index if not exists access_codes_subject_fk on public.access_codes (subject_id);
create index if not exists consents_doc_version_fk on public.consents (doc, version);
create index if not exists question_reports_resolved_by_fk on public.question_reports (resolved_by);
create index if not exists app_config_updated_by_fk on public.app_config (updated_by);

-- Son yoxlama (xəbərdarlıq, dayandırmır): istehsalda repoda olmayan search_path-siz funksiya qalıbsa jurnalda görünsün.
do $$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  if v is not null then raise warning 'D-108: search_path-siz funksiya qalıb: %', v; end if;
end $$;

reset lock_timeout;
