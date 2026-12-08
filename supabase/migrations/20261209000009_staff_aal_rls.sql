-- Buraxılış təhlükəsizlik auditi (Gate 3), Important 1: müəllim/admin aal1 (yalnız OTP və ya parol) sessiyası ilə
-- PostgREST-dən BAŞQA istifadəçilərin sətirlərini oxuya bilirdi (profiles: dayandırma səbəbi, diaqnostika nəticəsi,
-- öyrənmə seçimləri, məxfilik; diary_entries: qiymət və qeydlər; canlı dərs cədvəllərində admin qolu). Sual bankındakı
-- qayda (20261104000015_staff_mfa.sql, `questions_staff_mfa`) bu cədvəllərə də tətbiq olunur: MƏHDUDLAŞDIRICI
-- (restrictive) siyasət icazə verən siyasətlərlə AND olunur.
--   * Öz sətri (id / student_id / user_id = auth.uid()) aal1-də də olduğu kimi oxunur.
--   * Başqasının sətri yalnız `_staff_aal_ok()` olanda: aal2, və ya MFA məcburi deyil və faktor yoxdur (sual bankı ilə eyni).
--   * Tələbənin icazə verən siyasəti onsuz da yalnız öz sətridir: davranışı dəyişmir.
--   * Canlı dərs: admin qolu (`_live_is_host`/`_live_can_access` daxilindəki role = 'admin') aal tələb edir; əsl host,
--     köməkçi host, iştirakçı, dəvətli, abunəçi və ictimai sessiya yolu aal1-də dəyişmir (`*_own` köməkçiləri).
-- Edge marşrutları service_role ilə işləyir (BYPASSRLS): təsirlənmir. Bu fayl yalnız siyasət və iki köməkçi əlavə edir
-- (cədvəl yenidən yazılmır). `auth.uid()` və `_staff_aal_ok()` `(select …)` ilə: sorğuda bir dəfə hesablanır (initplan).

set lock_timeout = '5s';

-- Host və ya köməkçi host (admin qolu YOXDUR): 20261104000001-dəki `_live_is_host`-un admin sətri olmadan.
create or replace function public._live_is_host_own(p_user uuid, p_session uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.live_sessions s where s.id = p_session and s.host_id = p_user)
      or exists (select 1 from public.live_participants p where p.session_id = p_session and p.user_id = p_user and p.role = 'cohost' and not p.banned)
$$;

-- Sessiyaya giriş (admin qolu YOXDUR): 20261104000001-dəki `_live_can_access`-in admin sətri olmadan.
create or replace function public._live_can_access_own(p_user uuid, s public.live_sessions) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(s.host_id = p_user, false)
      or (s.access = 'public')
      or (s.access = 'invite' and exists (select 1 from public.live_invites i where i.session_id = s.id and i.user_id = p_user))
      or (s.access = 'enrolled' and exists (select 1 from public.enrollments e where e.student_id = p_user and e.subject_id = s.subject_id and e.access_until > now()))
$$;

revoke execute on function public._live_is_host_own(uuid, uuid) from public, anon;
revoke execute on function public._live_can_access_own(uuid, public.live_sessions) from public, anon;
grant execute on function public._live_is_host_own(uuid, uuid) to authenticated, service_role;
grant execute on function public._live_can_access_own(uuid, public.live_sessions) to authenticated, service_role;

drop policy if exists profiles_staff_mfa on public.profiles;
create policy profiles_staff_mfa on public.profiles as restrictive for select to authenticated
  using (id = (select auth.uid()) or (select public._staff_aal_ok()));

drop policy if exists diary_staff_mfa on public.diary_entries;
create policy diary_staff_mfa on public.diary_entries as restrictive for select to authenticated
  using (student_id = (select auth.uid()) or (select public._staff_aal_ok()));

drop policy if exists live_sessions_staff_mfa on public.live_sessions;
create policy live_sessions_staff_mfa on public.live_sessions as restrictive for select to authenticated
  using (public._live_can_access_own((select auth.uid()), live_sessions) or (select public._staff_aal_ok()));

drop policy if exists live_participants_staff_mfa on public.live_participants;
create policy live_participants_staff_mfa on public.live_participants as restrictive for select to authenticated
  using (public._live_is_participant((select auth.uid()), session_id) or public._live_is_host_own((select auth.uid()), session_id)
         or (select public._staff_aal_ok()));

drop policy if exists live_chat_staff_mfa on public.live_chat;
create policy live_chat_staff_mfa on public.live_chat as restrictive for select to authenticated
  using (public._live_is_participant((select auth.uid()), session_id) or public._live_is_host_own((select auth.uid()), session_id)
         or (select public._staff_aal_ok()));

drop policy if exists live_hands_staff_mfa on public.live_hands;
create policy live_hands_staff_mfa on public.live_hands as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or public._live_is_host_own((select auth.uid()), session_id) or (select public._staff_aal_ok()));

reset lock_timeout;
