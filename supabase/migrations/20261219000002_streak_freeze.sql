-- Seriya qoruyucusu (ADR 0015, sahibin qərarı 2026-12-19): tələbə mükafatlı videoya baxanda bir qoruyucu qazanır
-- (gündə ən çox 1, əldə ən çox 2). Bir və ya bir neçə gün buraxılanda, buraxılan gün sayı qədər qoruyucu varsa,
-- növbəti cavabda seriya qırılmır və qoruyucular işlənir. Qoruyucu çatmırsa seriya 1-dən başlayır, qoruyucular qalır.
-- Sətir kilidi yoxdur: yalnız ADD COLUMN (defolt sabit, cədvəl yenidən yazılmır) və create or replace function.

alter table public.user_stats
  add column if not exists freeze_left int not null default 0 check (freeze_left between 0 and 2),
  add column if not exists freeze_earned_on date;

-- _stats_on_answer (20261209000002) + qoruyucu. Dəyişən hissə yalnız streak_current / streak_longest / freeze_left.
-- v_gap: buraxılan gün sayı (dünən aktiv idisə 0). Qoruyucu yalnız gap >= 1 və gap <= freeze_left olanda işlənir.
create or replace function public._stats_on_answer(p_user uuid, p_ms int, p_answered boolean, p_correct boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_today date := public._baku_today(); v_inc int := case when coalesce(p_answered, false) then 1 else 0 end;
        v_ans int; v_streak int; v_new_day boolean;
begin
  update public.user_stats u set
    answered_total = u.answered_total + v_inc,
    correct_total = u.correct_total + case when v_inc = 1 and coalesce(p_correct, false) then 1 else 0 end,
    study_ms = u.study_ms + least(greatest(coalesce(p_ms, 0), 0), 300000),
    streak_current = case when v_inc = 0 or u.last_active_day is not distinct from v_today then u.streak_current
                          when u.last_active_day = v_today - 1 then u.streak_current + 1
                          when u.last_active_day is not null and u.streak_current > 0
                               and (v_today - u.last_active_day - 1) <= u.freeze_left then u.streak_current + 1
                          else 1 end,
    streak_longest = greatest(u.streak_longest,
                       case when v_inc = 0 or u.last_active_day is not distinct from v_today then u.streak_current
                            when u.last_active_day = v_today - 1 then u.streak_current + 1
                            when u.last_active_day is not null and u.streak_current > 0
                                 and (v_today - u.last_active_day - 1) <= u.freeze_left then u.streak_current + 1
                            else 1 end),
    freeze_left = case when v_inc = 1 and u.last_active_day is not null and u.last_active_day < v_today - 1 and u.streak_current > 0
                            and (v_today - u.last_active_day - 1) <= u.freeze_left
                       then u.freeze_left - (v_today - u.last_active_day - 1)
                       else u.freeze_left end,
    active_days = u.active_days + case when v_inc = 1 and u.last_active_day is distinct from v_today then 1 else 0 end,
    last_active_day = case when v_inc = 1 then v_today else u.last_active_day end,
    updated_at = now()
  from (select last_active_day as day0 from public.user_stats where user_id = p_user) o
  where u.user_id = p_user
  returning u.answered_total, u.streak_current, o.day0 is distinct from v_today into v_ans, v_streak, v_new_day;
  if not found then
    insert into public.user_stats (user_id) values (p_user) on conflict (user_id) do nothing;
    perform public._stats_on_answer(p_user, p_ms, p_answered, p_correct);
    return;
  end if;
  if v_inc = 0 then return; end if;
  if v_ans = any (public._ms_levels('solved')) then
    perform public._milestone(p_user, 'solved', '', v_ans, jsonb_build_object('total', v_ans));
  end if;
  if v_new_day and v_streak = any (public._ms_levels('streak')) then
    perform public._milestone(p_user, 'streak', '', v_streak, jsonb_build_object('days', v_streak));
  end if;
end $$;

-- Stats JSON (20261209000002) + qoruyucu: buraxılan günlər qoruyucu ilə örtülürsə seriya göstərilməyə davam edir.
-- freeze_left və freeze_today yalnız özünə (p_self).
create or replace function public._stats_json(p_user uuid, p_self boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'answered_total', coalesce(s.answered_total, 0),
    'correct_total', case when p_self then coalesce(s.correct_total, 0) end,
    'study_minutes', coalesce(s.study_ms, 0) / 60000,
    'konspekt_opened', coalesce(s.konspekt_opened, 0),
    'tests_finished', coalesce(s.tests_finished, 0),
    'active_days', coalesce(s.active_days, 0),
    'streak_current', case when s.last_active_day >= public._baku_today() - 1
                                or (public._baku_today() - s.last_active_day - 1) <= s.freeze_left
                           then s.streak_current else 0 end,
    'streak_longest', coalesce(s.streak_longest, 0),
    'last_active_day', s.last_active_day,
    'freeze_left', case when p_self then coalesce(s.freeze_left, 0) end,
    'freeze_today', case when p_self then s.freeze_earned_on is not distinct from public._baku_today() end)
  from (select 1) one left join public.user_stats s on s.user_id = p_user
$$;

-- Mükafatlı video bitəndə (Edge `streak/freeze`): gündə 1, əldə ən çox 2.
-- Qeyd: videonun həqiqətən izləndiyini server yoxlamır (AdMob SSV sonraya); limit sui-istifadəni gündə 1 qoruyucuya endirir.
create or replace function public.streak_freeze_earn(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_today date := public._baku_today(); v_left int; v_on date;
begin
  insert into public.user_stats (user_id) values (p_user) on conflict (user_id) do nothing;
  select freeze_left, freeze_earned_on into v_left, v_on from public.user_stats where user_id = p_user for update;
  if v_on is not distinct from v_today then return jsonb_build_object('error', 'freeze_today'); end if;
  if v_left >= 2 then return jsonb_build_object('error', 'freeze_full'); end if;
  update public.user_stats set freeze_left = freeze_left + 1, freeze_earned_on = v_today, updated_at = now()
  where user_id = p_user returning freeze_left into v_left;
  return jsonb_build_object('freeze_left', v_left);
end $$;

revoke execute on function public.streak_freeze_earn(uuid) from public, anon, authenticated;
grant execute on function public.streak_freeze_earn(uuid) to service_role;
