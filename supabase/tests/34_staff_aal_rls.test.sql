-- Gate 3 auditi, Important 1 (migrasiya 20261209000009_staff_aal_rls): müəllim/admin aal1 sessiyası ilə PostgREST-dən
-- BAŞQASININ sətirlərini oxumur (profiles, diary_entries, live_sessions, live_participants, live_chat, live_hands);
-- öz sətri aal1-də dəyişmir; aal2-də əvvəlki kimi hamısını görür; tələbənin davranışı dəyişmir; service_role (Edge) təsirsizdir.
-- Struktur yoxlaması: is_staff / is_admin / admin qollu live köməkçisi olan HƏR icazə verən SELECT siyasəti aal ilə bağlıdır
-- (gələcəkdə yeni cədvəl qaydanı unutsa test düşür).
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000034' || c)::uuid, 'u34' || c || '@test.az', jsonb_build_object('display_name', n)
from (values ('c1', 'Müəllim Bir'), ('c2', 'Müəllim İki'), ('a1', 'Admin Bir'), ('b1', 'Tələbə Bir'), ('b2', 'Tələbə İki')) v (c, n);
create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000034' || c)::uuid $$;
update public.profiles set role = 'teacher' where id in (pg_temp.u('c1'), pg_temp.u('c2'));
update public.profiles set role = 'admin' where id = pg_temp.u('a1');
update public.profiles set suspension_reason = 'gizli səbəb', diagnostic_result = '{"level":2}' where id = pg_temp.u('b2');
insert into public.diary_entries (student_id, kind, title, payload) values
  (pg_temp.u('b1'), 'grade', 'S1 qiymət', '{"grade":5}'), (pg_temp.u('b2'), 'note', 'S2 qeyd', '{"text":"şəxsi"}'),
  (pg_temp.u('c1'), 'note', 'T1 öz qeydi', '{}');
-- Canlı dərs: t2-nin dəvətli sessiyası, s1 dəvətli və iştirakçı, çat və əl; t2-nin ictimai sessiyası.
insert into public.venues (id, kind, name, owner_id) values ('34000000-0000-0000-0000-0000000000f1', 'classroom', 'Otaq 34', pg_temp.u('c2'));
insert into public.live_sessions (id, venue_id, host_id, title, starts_at, ends_at, access) values
  ('34000000-0000-0000-0000-0000000000e1', '34000000-0000-0000-0000-0000000000f1', pg_temp.u('c2'), 'Dəvətli 34', now(), now() + interval '1 hour', 'invite'),
  ('34000000-0000-0000-0000-0000000000e2', '34000000-0000-0000-0000-0000000000f1', pg_temp.u('c2'), 'İctimai 34', now(), now() + interval '1 hour', 'public');
insert into public.live_invites (session_id, user_id) values ('34000000-0000-0000-0000-0000000000e1', pg_temp.u('b1'));
insert into public.live_participants (session_id, user_id, role, joined_at) values ('34000000-0000-0000-0000-0000000000e1', pg_temp.u('b1'), 'audience', now());
insert into public.live_chat (session_id, user_id, body) values ('34000000-0000-0000-0000-0000000000e1', pg_temp.u('b1'), 'S1 mesajı');
insert into public.live_hands (session_id, user_id) values ('34000000-0000-0000-0000-0000000000e1', pg_temp.u('b1'));

-- p_user adından, p_aal claim-i ilə (PostgREST-in qoyduğu kimi) sorğunun sətir sayı.
create function pg_temp.cnt(p_user uuid, p_aal text, p_sql text) returns int language plpgsql as $$
declare n int;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
  set local role authenticated;
  execute 'select count(*) from (' || p_sql || ') x' into n;
  reset role;
  return n;
end $$;
-- Superuser (RLS yoxdur) gözlənilən saylar üçün.
create function pg_temp.all_n(p_sql text) returns int language plpgsql as $$
declare n int; begin execute 'select count(*) from (' || p_sql || ') x' into n; return n; end $$;

do $$
declare
  t1 uuid := pg_temp.u('c1'); a1 uuid := pg_temp.u('a1'); s1 uuid := pg_temp.u('b1'); s2 uuid := pg_temp.u('b2');
  q_prof text := 'select 1 from public.profiles';
  q_diary text := 'select 1 from public.diary_entries';
  q_ls text := $q$select 1 from public.live_sessions where title like '%34'$q$;
  q_lp text := 'select 1 from public.live_participants';
  q_lc text := 'select 1 from public.live_chat';
  q_lh text := 'select 1 from public.live_hands';
  n_prof int; n_diary int; q text;
begin
  -- Defolt (və testin işə salınma vəziyyəti): staff MFA məcburidir.
  perform tests.ok((select staff_mfa_required from public.app_config where id), 'ilkin: staff_mfa_required açıqdır');
  n_prof := pg_temp.all_n(q_prof); n_diary := pg_temp.all_n(q_diary);

  -- ===== profiles =====
  perform tests.ok(pg_temp.cnt(t1, 'aal1', q_prof) = 1, 'profiles: müəllim aal1 yalnız öz sətrini görür');
  perform tests.ok(pg_temp.cnt(t1, 'aal1', 'select 1 from public.profiles where id = ''' || t1 || '''') = 1, 'profiles: müəllim aal1 öz profilini oxuyur (auth.tsx sorğusu)');
  perform tests.ok(pg_temp.cnt(t1, 'aal1', 'select 1 from public.profiles where suspension_reason is not null or diagnostic_result is not null') = 0,
                   'profiles: müəllim aal1 tələbənin dayandırma səbəbini/diaqnostikasını görmür');
  perform tests.ok(pg_temp.cnt(t1, 'aal2', q_prof) = n_prof, 'profiles: müəllim aal2 əvvəlki kimi hamısını görür (' || n_prof || ')');
  perform tests.ok(pg_temp.cnt(a1, 'aal1', q_prof) = 1, 'profiles: admin aal1 yalnız özünü görür');
  perform tests.ok(pg_temp.cnt(a1, 'aal2', q_prof) = n_prof, 'profiles: admin aal2 hamısını görür');
  perform tests.ok(pg_temp.cnt(s1, 'aal1', q_prof) = 1 and pg_temp.cnt(s1, 'aal2', q_prof) = 1, 'profiles: tələbə (aal1/aal2) yalnız özünü görür (dəyişməyib)');

  -- ===== diary_entries =====
  perform tests.ok(pg_temp.cnt(t1, 'aal1', q_diary) = 1, 'diary: müəllim aal1 yalnız öz qeydini görür');
  perform tests.ok(pg_temp.cnt(t1, 'aal2', q_diary) = n_diary, 'diary: müəllim aal2 hamısını görür (' || n_diary || ')');
  perform tests.ok(pg_temp.cnt(a1, 'aal1', q_diary) = 0, 'diary: admin aal1 başqasının qeydini görmür');
  perform tests.ok(pg_temp.cnt(a1, 'aal2', q_diary) = n_diary, 'diary: admin aal2 hamısını görür');
  perform tests.ok(pg_temp.cnt(s1, 'aal1', q_diary) = 1 and pg_temp.cnt(s2, 'aal1', q_diary) = 1, 'diary: tələbə yalnız öz qeydini görür (dəyişməyib)');

  -- ===== canlı dərs (admin qolu) =====
  perform tests.ok(pg_temp.cnt(a1, 'aal1', q_ls) = 1, 'live_sessions: admin aal1 yalnız ictimai sessiyanı görür');
  perform tests.ok(pg_temp.cnt(a1, 'aal2', q_ls) = 2, 'live_sessions: admin aal2 dəvətli sessiyanı da görür');
  perform tests.ok(pg_temp.cnt(s1, 'aal1', q_ls) = 2, 'live_sessions: dəvətli tələbə aal1 ilə hər ikisini görür (dəyişməyib)');
  perform tests.ok(pg_temp.cnt(s2, 'aal1', q_ls) = 1, 'live_sessions: dəvətsiz tələbə yalnız ictimaini görür (dəyişməyib)');
  perform tests.ok(pg_temp.cnt(pg_temp.u('c2'), 'aal1', q_ls) = 2, 'live_sessions: əsl host aal1 ilə öz sessiyalarını görür');
  foreach q in array array[q_lp, q_lc, q_lh] loop
    perform tests.ok(pg_temp.cnt(a1, 'aal1', q) = 0, 'live: admin aal1 başqasının sessiyasında görmür: ' || q);
    perform tests.ok(pg_temp.cnt(a1, 'aal2', q) = 1, 'live: admin aal2 görür: ' || q);
    perform tests.ok(pg_temp.cnt(s1, 'aal1', q) = 1, 'live: iştirakçı tələbə aal1 ilə görür (dəyişməyib): ' || q);
    perform tests.ok(pg_temp.cnt(s2, 'aal1', q) = 0, 'live: kənar tələbə görmür (dəyişməyib): ' || q);
    perform tests.ok(pg_temp.cnt(pg_temp.u('c2'), 'aal1', q) = 1, 'live: əsl host aal1 ilə görür: ' || q);
    perform tests.ok(pg_temp.cnt(t1, 'aal2', q) = 0, 'live: başqa müəllim (admin deyil) aal2-də də görmür (dəyişməyib): ' || q);
  end loop;

  -- ===== service_role (Edge marşrutları) təsirsizdir =====
  set local role service_role;
  perform tests.ok((select count(*) from public.profiles) = n_prof and (select count(*) from public.diary_entries) = n_diary,
                   'service_role (Edge) hamısını oxuyur');
  reset role;

  -- ===== Məcburiyyət söndürüləndə (faktorsuz) köhnə davranış: sual bankı qaydası ilə eyni =====
  update public.app_config set staff_mfa_required = false;
  perform tests.ok(pg_temp.cnt(t1, 'aal1', q_prof) = n_prof and pg_temp.cnt(t1, 'aal1', q_diary) = n_diary,
                   'məcburi deyil, faktor yoxdur: müəllim aal1 ilə oxuyur (questions ilə eyni qayda)');
  perform tests.ok(pg_temp.cnt(s1, 'aal1', q_prof) = 1, 'məcburi deyil: tələbə yenə yalnız özünü görür');
  update public.app_config set staff_mfa_required = true;
end $$;

-- ===== Struktur: staff/admin qollu hər icazə verən SELECT siyasəti aal ilə bağlıdır =====
do $$
declare r record;
begin
  for r in
    select c.oid, c.relname, p.polname from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and p.polpermissive and p.polcmd in ('r', '*')
       and pg_get_expr(p.polqual, p.polrelid) ~ '(is_staff|is_admin|_live_is_host\(|_live_can_access\()'
       and pg_get_expr(p.polqual, p.polrelid) !~ '_staff_aal_ok'
  loop
    perform tests.ok(exists (select 1 from pg_policy x where x.polrelid = r.oid and not x.polpermissive and x.polcmd in ('r', '*')
                              and pg_get_expr(x.polqual, x.polrelid) ~ '_staff_aal_ok'),
                     'struktur: ' || r.relname || '.' || r.polname || ' məhdudlaşdırıcı aal siyasəti ilə bağlıdır');
  end loop;
  -- 20261220000010 (D-105): siyasətlər ID-ni auth.uid()-dən götürən `_my_live_is_host_own(session)`-ı işlədir;
  -- başqasının ID-si ilə çağırılan `_live_is_host_own(uuid,uuid)` klientə bağlıdır (test 45).
  perform tests.ok(not has_function_privilege('anon', 'private._my_live_is_host_own(uuid)', 'execute')
                   and has_function_privilege('authenticated', 'private._my_live_is_host_own(uuid)', 'execute')
                   and not has_function_privilege('authenticated', 'public._live_is_host_own(uuid,uuid)', 'execute'),
                   '_my_live_is_host_own: anon yox, authenticated (RLS) var; _live_is_host_own klientə bağlı');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
