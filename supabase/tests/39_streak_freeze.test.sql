-- Seriya qoruyucusu (migrasiya 20261219000002_streak_freeze, ADR 0015): qazanma limiti (gündə 1, əldə 2),
-- buraxılan günün qoruyucu ilə örtülməsi, çatmayanda seriyanın 1-dən başlaması, statistikada göstərilmə.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000039a1', 'a39@test.az', '{"display_name":"Qoruyucu Tələbə"}'),
  ('00000000-0000-0000-0000-0000000039a2', 'b39@test.az', '{"display_name":"Baxan Tələbə"}');

create function pg_temp.st(p_user uuid) returns public.user_stats language sql as $$
  select * from public.user_stats where user_id = p_user
$$;
create function pg_temp.today() returns date language sql as $$ select public._baku_today() $$;

-- ============ 1. İcazələr ============
do $$
begin
  perform tests.ok(not has_function_privilege('authenticated', 'public.streak_freeze_earn(uuid)', 'execute')
                   and not has_function_privilege('anon', 'public.streak_freeze_earn(uuid)', 'execute')
                   and has_function_privilege('service_role', 'public.streak_freeze_earn(uuid)', 'execute'), '39: streak_freeze_earn yalnız service_role');
  perform tests.ok(not has_function_privilege('authenticated', 'public._stats_on_answer(uuid,integer,boolean,boolean)', 'execute')
                   and not has_function_privilege('authenticated', 'public._stats_json(uuid,boolean)', 'execute'), '39: dəyişən funksiyalar klientə açılmayıb');
end $$;

-- ============ 2. Qazanma: gündə 1, əldə ən çox 2 ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000039a1'; r jsonb;
begin
  r := public.streak_freeze_earn(a);
  perform tests.ok((r->>'freeze_left')::int = 1 and (pg_temp.st(a)).freeze_earned_on = pg_temp.today(), '39: ilk qoruyucu (sətir yoxdursa yaranır)');
  r := public.streak_freeze_earn(a);
  perform tests.ok(r->>'error' = 'freeze_today' and (pg_temp.st(a)).freeze_left = 1, '39: eyni gün ikinci qoruyucu yoxdur');
  update public.user_stats set freeze_earned_on = pg_temp.today() - 1 where user_id = a;
  r := public.streak_freeze_earn(a);
  perform tests.ok((r->>'freeze_left')::int = 2, '39: ertəsi gün ikinci qoruyucu');
  update public.user_stats set freeze_earned_on = pg_temp.today() - 1 where user_id = a;
  r := public.streak_freeze_earn(a);
  perform tests.ok(r->>'error' = 'freeze_full' and (pg_temp.st(a)).freeze_left = 2, '39: əldə 2-dən çox olmur');
end $$;

-- ============ 3. Cavab: qoruyucu buraxılan günü örtür ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000039a1'; st public.user_stats;
begin
  -- Bir gün buraxılıb (sonuncu aktiv gün srağagün), qoruyucu 1: seriya 5 → 6, qoruyucu 0.
  update public.user_stats set last_active_day = pg_temp.today() - 2, streak_current = 5, streak_longest = 5, freeze_left = 1 where user_id = a;
  perform tests.ok((public._stats_json(a, true)->>'streak_current')::int = 5, '39: buraxılan gün qoruyucu ilə örtülürsə seriya göstərilir');
  perform public._stats_on_answer(a, 1000, null, null);
  perform tests.ok((pg_temp.st(a)).freeze_left = 1 and (pg_temp.st(a)).streak_current = 5, '39: boş cavab qoruyucunu işlətmir');
  perform public._stats_on_answer(a, 1000, true, true);
  st := pg_temp.st(a);
  perform tests.ok(st.streak_current = 6 and st.streak_longest = 6 and st.freeze_left = 0 and st.last_active_day = pg_temp.today(), '39: bir gün boşluq + 1 qoruyucu → seriya davam edir, qoruyucu işlənir');
  perform public._stats_on_answer(a, 1000, true, false);
  perform tests.ok((pg_temp.st(a)).streak_current = 6 and (pg_temp.st(a)).freeze_left = 0, '39: eyni gün ikinci cavab dəyişmir');

  -- İki gün buraxılıb, qoruyucu 2: seriya davam edir, hər iki qoruyucu işlənir.
  update public.user_stats set last_active_day = pg_temp.today() - 3, streak_current = 10, freeze_left = 2 where user_id = a;
  perform public._stats_on_answer(a, 1000, true, true);
  st := pg_temp.st(a);
  perform tests.ok(st.streak_current = 11 and st.freeze_left = 0, '39: iki gün boşluq + 2 qoruyucu → davam edir, ikisi də işlənir');

  -- İki gün buraxılıb, qoruyucu 1: çatmır → seriya 1, qoruyucu qalır.
  update public.user_stats set last_active_day = pg_temp.today() - 3, streak_current = 10, freeze_left = 1 where user_id = a;
  perform tests.ok((public._stats_json(a, true)->>'streak_current')::int = 0, '39: qoruyucu çatmırsa köhnə seriya göstərilmir');
  perform public._stats_on_answer(a, 1000, true, true);
  st := pg_temp.st(a);
  perform tests.ok(st.streak_current = 1 and st.freeze_left = 1, '39: qoruyucu çatmır → seriya 1-dən, qoruyucu saxlanır');

  -- Dünən aktiv idi: qoruyucuya toxunulmur.
  update public.user_stats set last_active_day = pg_temp.today() - 1, streak_current = 3, freeze_left = 2 where user_id = a;
  perform public._stats_on_answer(a, 1000, true, true);
  perform tests.ok((pg_temp.st(a)).streak_current = 4 and (pg_temp.st(a)).freeze_left = 2, '39: dünən aktiv → +1, qoruyucu qalır');
end $$;

-- ============ 4. Statistika JSON: qoruyucu yalnız özünə ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000039a1'; b uuid := '00000000-0000-0000-0000-0000000039a2'; j jsonb;
begin
  update public.user_stats set freeze_earned_on = pg_temp.today() where user_id = a;
  j := public._stats_json(a, true);
  perform tests.ok((j->>'freeze_left')::int = 2 and (j->>'freeze_today')::boolean, '39: özü qoruyucu sayını və bu günkü qazancı görür');
  j := public._stats_json(a, false);
  perform tests.ok(j->'freeze_left' = 'null'::jsonb and j->'freeze_today' = 'null'::jsonb, '39: başqası qoruyucunu görmür');
  j := public._stats_json(b, true);
  perform tests.ok((j->>'streak_current')::int = 0 and (j->>'freeze_left')::int = 0, '39: statistikası olmayan tələbə: 0');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
