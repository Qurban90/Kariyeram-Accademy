-- Google Play uyğunluğu (istifadəçi məzmunu), 2026-12-24. Yalnız əlavə: mövcud sətir dəyişmir və silinmir.
-- Canlı dərsin çatı serverdə də bağlıdır (sahibin qərarı: birinci versiyada çat yoxdur). Əvvəl yalnız ekranda gizli idi və köhnə
--    quraşdırılmış tətbiq mesaj yaza bilərdi. Açmaq: `update public.app_config set live_chat_enabled = true`, amma əvvəl çat mesajından
--    şikayət yazılmalıdır.

alter table public.app_config add column if not exists live_chat_enabled boolean not null default false;
comment on column public.app_config.live_chat_enabled is 'false: canlı dərsdə heç kim (aparıcı da) çata yaza bilmir';

create or replace function public.live_chat_post(p_user uuid, p_session uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.live_sessions; v_recent int; v_id bigint; v_body text := trim(p_body);
begin
  if not public._live_is_participant(p_user, p_session) then return jsonb_build_object('error', 'not_participant'); end if;
  if not coalesce((select c.live_chat_enabled from public.app_config c limit 1), false) then return jsonb_build_object('error', 'chat_disabled'); end if;
  select * into s from public.live_sessions where id = p_session;
  if not s.chat_enabled and not public._live_is_host(p_user, p_session) then return jsonb_build_object('error', 'chat_disabled'); end if;
  if v_body is null or length(v_body) = 0 or length(v_body) > 500 then return jsonb_build_object('error', 'bad_body'); end if;
  select count(*) into v_recent from public.live_chat where session_id = p_session and user_id = p_user and created_at > now() - interval '10 seconds';
  if v_recent >= 5 then return jsonb_build_object('error', 'rate_limited'); end if;
  insert into public.live_chat (session_id, user_id, body) values (p_session, p_user, v_body) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

revoke execute on function public.live_chat_post(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.live_chat_post(uuid, uuid, text) to service_role;
