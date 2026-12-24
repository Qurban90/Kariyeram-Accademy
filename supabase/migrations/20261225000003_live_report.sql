-- Canlı dərsdən şikayət (Google Play, istifadəçi məzmunu; kod baxışı 2026-12-24). Mövcud sətir dəyişmir və silinmir.
-- 1) live_report: hədəf nömrə ilə yox, dərsin iştirakçısı kimi tapılır. Səsini eşitdiyin adam səni bloklayıbsa da şikayət olunur və cavab
--    bloku açıqlamır. Şikayətin surətində dərsin adı və vaxtı var: admin onun səs və görüntüyə aid olduğunu görür.
-- 2) block_set: şikayət etdiyim adamı, o məni bloklayıbsa da, bloklamaq olur.
-- 3) admin_moderation_act: profil şikayəti üçün 'handled' ("Tədbir görüldü", məsələn istifadəçi dayandırılıb). Əvvəl belə şikayət yalnız
--    "Pozuntu yoxdur" ilə bağlana bilirdi və düz deyən şikayətçi rədd olunmuş sayılırdı.

-- Şikayətçi və hədəf dərsə qoşulmuş olmalıdır; dərsdən çıxandan və dərs bitəndən sonra da şikayət etmək olur.
create or replace function public.live_report(p_user uuid, p_session uuid, p_target uuid, p_reason text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); v_note text := nullif(btrim(coalesce(p_note, '')), '');
        v_no bigint; v_name text; v_username text; v_title text; v_snap text;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if not exists (select 1 from public.live_participants x where x.session_id = p_session and x.user_id = p_user and x.joined_at is not null) then
    return jsonb_build_object('error', 'not_participant');
  end if;
  if p_target = p_user then return jsonb_build_object('error', 'self_target'); end if;
  if p_reason is null or p_reason not in ('spam', 'harassment', 'hate', 'sexual', 'impersonation', 'other') then
    return jsonb_build_object('error', 'bad_reason');
  end if;
  if length(coalesce(v_note, '')) > 300 then return jsonb_build_object('error', 'bad_note'); end if;
  if not public._user_rate(p_user, 'report', 5, 20) then return jsonb_build_object('error', 'rate_limited'); end if;
  select p.student_no, coalesce(nullif(p.display_name, ''), 'Tələbə ' || p.student_no), p.username, s.title
    into v_no, v_name, v_username, v_title
  from public.live_participants x join public.profiles p on p.id = x.user_id join public.live_sessions s on s.id = x.session_id
  where x.session_id = p_session and x.user_id = p_target and x.joined_at is not null;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  v_snap := left('Canlı dərs: ' || coalesce(v_title, '') || ', ' || to_char(now() at time zone 'Asia/Baku', 'DD.MM.YYYY HH24:MI')
                 || E'\n' || v_name || coalesce(' @' || v_username, ''), 600);
  -- Bu adam haqqında açıq şikayətim varsa (məsələn profildən), yenisi ona əlavə olunur: ən yeni səbəb, qeydlər birlikdə, yenisi əvvəldə.
  insert into public.content_reports as r (reporter_id, target_kind, target_user, target_id, reason, note, snapshot)
  values (p_user, 'profile', p_target, 0, p_reason, v_note, v_snap)
  on conflict (reporter_id, target_kind, target_user, target_id) where status = 'open' do update
    set reason = excluded.reason, note = left(concat_ws(E'\n', excluded.note, r.note), 300),
        snapshot = left(concat_ws(E'\n', excluded.snapshot, r.snapshot), 600);
  return jsonb_build_object('ok', true, 'no', v_no, 'name', v_name);
end $$;
revoke execute on function public.live_report(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.live_report(uuid, uuid, uuid, text, text) to service_role;

create or replace function public.block_set(p_user uuid, p_no bigint, p_blocked boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); t uuid; v_n int;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  t := public._user_by_no(p_no);
  if t = p_user then return jsonb_build_object('error', 'self_target'); end if;
  if not public._user_rate(p_user, 'block', 10, 50) then return jsonb_build_object('error', 'rate_limited'); end if;
  if t is null then return jsonb_build_object('error', 'not_found'); end if;
  perform public._pair_lock(p_user, t);
  if coalesce(p_blocked, false) then
    -- Şikayət etdiyim adamı bloklamaq həmişə olur: "tapılmadı" cavabı onun məni blokladığını açıqlayardı.
    if public._relation(p_user, t) = 'hidden'
       and not exists (select 1 from public.content_reports r where r.reporter_id = p_user and r.target_kind = 'profile' and r.target_user = t) then
      return jsonb_build_object('error', 'not_found');
    end if;
    insert into public.user_blocks (blocker_id, blocked_id) values (p_user, t) on conflict do nothing;
    perform public._block_cleanup(p_user, t);
    return jsonb_build_object('blocked', true);
  end if;
  delete from public.user_blocks where blocker_id = p_user and blocked_id = t;
  get diagnostics v_n = row_count;
  if v_n = 0 and public._relation(p_user, t) = 'hidden' then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('blocked', false);
end $$;
revoke execute on function public.block_set(uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.block_set(uuid, bigint, boolean) to service_role;

alter table public.content_reports drop constraint if exists content_reports_action_check;
alter table public.content_reports add constraint content_reports_action_check
  check (action is null or action in ('hide', 'unhide', 'dismiss', 'clear_avatar', 'reset_username', 'reset_name', 'handled'));

create or replace function public.admin_moderation_act(p_admin uuid, p_report bigint, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.content_reports; v_role public.app_role; v_old text; v_n int; v_status text;
begin
  if not public.is_admin(p_admin) then return jsonb_build_object('error', 'forbidden'); end if;
  if p_action is null or p_action not in ('hide', 'unhide', 'dismiss', 'clear_avatar', 'reset_username', 'reset_name', 'handled') then
    return jsonb_build_object('error', 'bad_action');
  end if;
  select * into r from public.content_reports where id = p_report;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if p_action = 'handled' and r.target_kind <> 'profile' then return jsonb_build_object('error', 'bad_action'); end if;
  if p_action in ('hide', 'unhide') and r.target_kind = 'profile' then return jsonb_build_object('error', 'bad_action'); end if;
  if p_action in ('clear_avatar', 'reset_username', 'reset_name') then
    select role into v_role from public.profiles where id = r.target_user;
    if v_role = 'admin' and r.target_user <> p_admin then return jsonb_build_object('error', 'forbidden'); end if;
  end if;

  if p_action = 'hide' then
    if r.target_kind = 'comment' then
      update public.feed_comments set hidden_at = coalesce(hidden_at, now()), hidden_by = p_admin where id = r.target_id;
    else
      update public.feed_events set hidden_at = coalesce(hidden_at, now()), hidden_by = p_admin where id = r.target_id;
    end if;
  elsif p_action = 'unhide' then
    if r.target_kind = 'comment' then
      update public.feed_comments set hidden_at = null, hidden_by = null where id = r.target_id and hidden_at is not null;
    else
      update public.feed_events set hidden_at = null, hidden_by = null where id = r.target_id and hidden_at is not null;
    end if;
  elsif p_action = 'dismiss' then
    if r.target_kind = 'comment' then
      update public.feed_comments set hidden_at = null where id = r.target_id and hidden_at is not null and hidden_by is null;
    elsif r.target_kind = 'event' then
      update public.feed_events set hidden_at = null where id = r.target_id and hidden_at is not null and hidden_by is null;
    end if;
  elsif p_action = 'clear_avatar' then
    select avatar_path into v_old from public.profiles where id = r.target_user for no key update;
    update public.profiles set avatar_path = null where id = r.target_user and avatar_path is not null;
  elsif p_action = 'reset_username' then
    -- Köhnə ad 30 gün başqasına verilmir; sahibinə 14 günlük dəyişmə fasiləsi (username_changed_at). Söz təhqiramizdirsə
    -- admin onu moderation_terms-ə əlavə edir (sahib də geri ala bilməsin).
    insert into public.username_holds (username, user_id, until)
    select p.username, p.id, now() + interval '30 days' from public.profiles p where p.id = r.target_user and p.username is not null
    on conflict (username) do update set user_id = excluded.user_id, until = excluded.until;
    update public.profiles set username = null, username_changed_at = now() where id = r.target_user and username is not null;
  elsif p_action = 'reset_name' then
    update public.profiles set display_name = '' where id = r.target_user;
  end if;

  v_status := case when p_action in ('unhide', 'dismiss') then 'dismissed' else 'actioned' end;
  update public.content_reports set status = v_status, action = p_action, resolved_by = p_admin, resolved_at = now()
   where target_user = r.target_user and target_kind = r.target_kind and target_id = r.target_id and status = 'open';
  get diagnostics v_n = row_count;
  insert into public.audit_events (student_id, kind, detail)
  values (r.target_user, 'moderation', jsonb_build_object('by', p_admin, 'action', p_action, 'report', r.id,
                                                          'target_kind', r.target_kind, 'target_id', r.target_id, 'resolved', v_n));
  return jsonb_build_object('resolved', v_n, 'old_path', v_old);
end $$;
revoke execute on function public.admin_moderation_act(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.admin_moderation_act(uuid, bigint, text) to service_role;
