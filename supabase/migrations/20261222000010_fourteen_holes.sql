-- "14 açıq" yoxlaması (2026-12-22; docs/SECURITY.md, "14 açıq"). İcazə səthi, bir sütun, bir yeni cədvəl və dörd funksiyanın
-- gövdəsi (3-6); heç bir siyasətin ifadəsi dəyişmir. Fayl təkrar tətbiq oluna bilir (idempotent).
--
-- 1. RLS köməkçiləri `private` sxeminə köçür. `_my_is_staff()`, `_my_live_*` (5) və `_staff_aal_ok()` yalnız RLS
--    siyasətlərinin içində lazımdır, amma `public` sxemində olduqları üçün `/rest/v1/rpc/_my_…` ilə də çağırıla bilirdilər
--    (Supabase məsləhətçisi: "Signed-In Users Can Execute SECURITY DEFINER Function", 7 sətir). Onlar yalnız sorğu edənin
--    ÖZÜ haqqında cavab verirdi (başqasının ID-si qəbul olunmur), yəni sızma yox idi; köçürmə səthi sıfıra endirir:
--    bundan sonra klientin `public` sxemində çağıra bildiyi HEÇ BİR funksiya yoxdur (test 45 və 50 bunu kataloqdan yoxlayır).
--    `alter function … set schema` funksiyanın OID-ini saxlayır: siyasətlər funksiyaya OID ilə bağlıdır, ona görə 14
--    siyasətin heç biri yenidən yazılmır və mənası dəyişmir (test 45: köhnə ifadə ilə sətir-sətir müqayisə).
--    `private` PostgREST-in açdığı sxemlərdə deyil (config.toml [api] schemas = public, graphql_public).
--    Geri qaytarma: hər funksiya üçün `alter function private.<ad>(<arqumentlər>) set schema public;`.
-- 2. `question_views`-ə əsas açar (`id`, identity). Cədvəlin təbii açarı yoxdur (eyni suala təkrar baxış ayrıca sətirdir),
--    ona görə surroqat açar. İndi əlavə olunur, çünki cədvəl hələ boşdur (istehsalda 35 sətir): sonra bu, ən çox yazılan
--    cədvəlin tam yenidən yazılması olardı (D-207-də buna görə təxirə salınmışdı). Yazan və oxuyan bütün sorğular sütunları
--    adla göstərir (next_question, submit_answer, report_question, maintenance_cleanup): heç biri dəyişmir.
-- 3. AÇIQ (bənd 7): `redeem_code` kodun işləndiyini yalnız `redeemed_by is not null` ilə yoxlayırdı, `redeemed_by` isə
--    `on delete set null`-dur. Kodu işlədən hesabını silirdi → `redeemed_by` null olurdu → EYNİ KOD yeni hesabda yenidən
--    işləyirdi (sonsuz). İndi `redeemed_at` da "işlənib" sayılır (o, heç vaxt sıfırlanmır); öz kodunu təkrar göndərən
--    üçün `already` cavabı qalır. `staff_list_codes` və `staff_revoke_code` onsuz da `redeemed_at`-a baxırdı.
-- 4. AÇIQ (eyni nümunə): dayandırılmış hesab (admin və ya sürət qaydası) hesabını silib eyni e-poçt/telefonla yenidən
--    qeydiyyatdan keçəndə dayandırma itirdi (`account/delete` dayandırılmış hesaba da açıqdır: məlumat hüququ).
--    İndi silinmə anında dayandırma hələ qüvvədədirsə, e-poçtun/telefonun HMAC-SHA256 heşi (server sirri ilə) və bitmə vaxtı `suspension_holds`-da
--    saxlanır; eyni ünvanla yaranan yeni hesab həmin vaxta qədər dayandırılmış başlayır. Ünvanın özü saxlanmır; sətir
--    müddət bitəndə silinir. Dayandırılmamış hesabın silinməsində heç nə saxlanmır.
-- 5. `streak_freeze_earn`: reklam serverdən söndürülübsə (`ads_enabled = false`) və ya hesab dayandırılıbsa qoruyucu vermir.
-- 6. `_user_rate_keys`: `pw_check` bucket-i (parol yoxlaması limiti) hesab silinəndə təmizlənən açarlara əlavə olunur.
--
-- Kilid: `set schema` kataloq yeniləməsidir; `add column … identity` cədvəli yenidən yazır (qısa AccessExclusive).

set lock_timeout = '5s';

-- =====================================================================================================================
-- 1. RLS köməkçiləri: public → private
-- =====================================================================================================================
create schema if not exists private;
revoke all on schema private from public, anon;
-- Siyasət ifadəsi funksiyanı OID ilə çağırır (ad axtarışı yoxdur), amma sxem icazəsi açıq verilir ki, davranış
-- Postgres versiyasından asılı olmasın. Sxemdə klientə açıq cədvəl yoxdur.
grant usage on schema private to authenticated, service_role;

do $$
declare f text;
begin
  foreach f in array array['_my_is_staff()', '_my_live_is_host(uuid)', '_my_live_is_host_own(uuid)', '_my_live_is_participant(uuid)',
                           '_my_live_can_access(public.live_sessions)', '_my_live_can_access_own(public.live_sessions)', '_staff_aal_ok()'] loop
    if to_regprocedure('public.' || f) is not null then
      if to_regprocedure('private.' || f) is not null then
        raise exception '14 açıq: % həm public, həm private sxemindədir', f;
      end if;
      execute 'alter function public.' || f || ' set schema private';
    end if;
    if to_regprocedure('private.' || f) is null then raise exception '14 açıq: private.% tapılmadı', f; end if;
    -- İcazə funksiya ilə birlikdə köçür; təkrar yazılır ki, vəziyyət açıq görünsün: yalnız RLS (authenticated) və Edge.
    execute 'revoke execute on function private.' || f || ' from public, anon';
    execute 'grant execute on function private.' || f || ' to authenticated, service_role';
  end loop;
end $$;

-- =====================================================================================================================
-- 2. question_views: əsas açar
-- =====================================================================================================================
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.question_views'::regclass and contype = 'p') then
    alter table public.question_views add column id bigint generated always as identity primary key;
  end if;
end $$;
-- Yeni ardıcıllıq (identity) klientə bağlıdır (D-106 defoltu ilə eyni; açıq yazılır).
revoke all on all sequences in schema public from anon, authenticated;

-- =====================================================================================================================
-- 3. redeem_code: işlənmiş kod sahibi silinəndən sonra da işlənmiş qalır
-- =====================================================================================================================
create or replace function public.redeem_code(p_student uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.access_codes; v_until timestamptz; v_fails int;
begin
  select count(*) into v_fails from public.audit_events where student_id = p_student and kind = 'code_fail' and at > now() - interval '1 hour';
  if v_fails >= 10 then return jsonb_build_object('error', 'too_many_attempts'); end if;
  -- Qlobal limit: çox hesablı paralel brute-force da bloklanır.
  if (select count(*) from public.audit_events where kind = 'code_fail' and at > now() - interval '1 hour') >= 200 then
    return jsonb_build_object('error', 'too_many_attempts');
  end if;
  select * into v from public.access_codes where code_hash = public._hash_code(p_code) for update;
  if not found or v.revoked or (v.expires_at is not null and v.expires_at < now()) then
    insert into public.audit_events (student_id, kind) values (p_student, 'code_fail');
    return jsonb_build_object('error', 'invalid_code');
  end if;
  -- `redeemed_by` sahibin hesabı silinəndə null olur (on delete set null); `redeemed_at` qalır.
  if v.redeemed_by is not null or v.redeemed_at is not null then
    if v.redeemed_by = p_student then
      return jsonb_build_object('subject_id', v.subject_id, 'already', true);
    end if;
    insert into public.audit_events (student_id, kind, detail) values (p_student, 'code_fail', jsonb_build_object('reason', 'used'));
    return jsonb_build_object('error', 'code_used');
  end if;
  update public.access_codes set redeemed_by = p_student, redeemed_at = now() where id = v.id;
  insert into public.enrollments (student_id, subject_id, access_until, source)
  values (p_student, v.subject_id, now() + make_interval(days => v.days), 'code')
  on conflict (student_id, subject_id)
  do update set access_until = greatest(public.enrollments.access_until, now()) + make_interval(days => v.days)
  returning access_until into v_until;
  return jsonb_build_object('subject_id', v.subject_id, 'access_until', v_until);
end $$;
revoke execute on function public.redeem_code(uuid, text) from public, anon, authenticated;
grant execute on function public.redeem_code(uuid, text) to service_role;

-- Köhnə sətirlər: sahibi var, vaxtı yoxdur (gözlənilmir) → vaxt yazılır ki, qayda hər sətirdə eyni işləsin.
update public.access_codes set redeemed_at = coalesce(created_at, now()) where redeemed_by is not null and redeemed_at is null;

-- =====================================================================================================================
-- 4. Dayandırma hesab silinib yenidən yaradılanda itmir
-- =====================================================================================================================
create table if not exists public.suspension_holds (
  identity_hash text primary key check (identity_hash ~ '^[0-9a-f]{64}$'),
  until timestamptz not null,
  reason text
);
comment on table public.suspension_holds is 'Dayandırılmış halda silinən hesabın e-poçt/telefon HMAC-SHA256 heşi və dayandırmanın bitmə vaxtı. Ünvanın özü saxlanmır; klientə bağlıdır.';
create index if not exists suspension_holds_until on public.suspension_holds (until);
alter table public.suspension_holds enable row level security;
-- Siyasət yoxdur: klient oxumur və yazmır.
revoke all on public.suspension_holds from public, anon, authenticated;
grant select, insert, update, delete on public.suspension_holds to service_role;

-- E-poçt (kiçik hərflə) və ya telefon (yalnız rəqəmlər) → HMAC-SHA256 (server sirri ilə, `_username_hash` kimi): nömrələrin sayı azdır, açarsız
-- heş bütün nömrələri sınamaqla açılardı. Boş dəyər üçün null.
create or replace function public._identity_hash(p text) returns text
language sql stable security definer set search_path = public, extensions as $$
  select case when nullif(btrim(coalesce(p, '')), '') is null then null
              else encode(extensions.hmac(case when position('@' in p) > 0 then lower(btrim(p)) else regexp_replace(p, '[^0-9]', '', 'g') end,
                                          (select s.secret from private.perm_secret s where s.id), 'sha256'), 'hex') end
$$;
revoke execute on function public._identity_hash(text) from public, anon, authenticated;
grant execute on function public._identity_hash(text) to service_role;

-- Gövdə 20261209000008-dəki ilə eynidir; yeganə əlavə "14 açıq" bloku (dayandırmanın saxlanması).
create or replace function public.prepare_account_deletion(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_role public.app_role; v_hash text := encode(extensions.digest(p_user::text, 'sha256'), 'hex'); v_avatar text; v_rooms jsonb;
        v_until timestamptz; v_reason text;
begin
  select role, avatar_path, suspended_until, suspension_reason into v_role, v_avatar, v_until, v_reason from public.profiles where id = p_user;
  if not found then return jsonb_build_object('error', 'no_profile'); end if;
  if v_role = 'admin' then
    perform public._admin_lock();
    if not exists (select 1 from public.profiles where role = 'admin' and id <> p_user) then
      return jsonb_build_object('error', 'last_admin');
    end if;
    update public.profiles set role = 'student' where id = p_user;
  end if;
  -- 14 açıq: dayandırma hələ qüvvədədirsə, e-poçt/telefon heşi ilə saxlanır (təkrar çağırış: ən uzun müddət qalır).
  delete from public.suspension_holds where until <= now();
  if v_until is not null and v_until > now() then
    insert into public.suspension_holds (identity_hash, until, reason)
    select h, v_until, case when v_reason = 'pace' then 'pace' else 'admin' end
      from (select public._identity_hash(u.email) as h from auth.users u where u.id = p_user
            union select public._identity_hash(u.phone) from auth.users u where u.id = p_user) x
     where h is not null
    on conflict (identity_hash) do update set until = greatest(public.suspension_holds.until, excluded.until), reason = excluded.reason;
  end if;
  if not exists (select 1 from public.audit_events where kind = 'account_deleted' and at > now() - interval '1 day'
                   and detail->>'user_hash' = v_hash) then
    insert into public.audit_events (student_id, kind, detail) values (null, 'account_deleted', jsonb_build_object('user_hash', v_hash));
  end if;
  update public.consents set revoked_at = now() where user_id = p_user and revoked_at is null;
  perform public._scrub_identity(p_user);
  perform public._delete_social(p_user);
  select coalesce(jsonb_agg(distinct s.livekit_room), '[]'::jsonb) into v_rooms
    from public.live_participants lp join public.live_sessions s on s.id = lp.session_id
   where lp.user_id = p_user and lp.left_at is null and s.livekit_room is not null;
  update public.live_participants set left_at = now() where user_id = p_user and left_at is null;
  update public.profiles set avatar_path = null, username = null where id = p_user and (avatar_path is not null or username is not null);
  return jsonb_build_object('ok', true, 'avatar_path', v_avatar, 'rooms', v_rooms);
end $$;
revoke execute on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;

-- Qeydiyyat triggeri: gövdə 20261209000007-dəki ilə eynidir; yeganə əlavə saxlanmış dayandırmanın yeni profilə yazılması.
create or replace function public._on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text := left(btrim(normalize(coalesce(new.raw_user_meta_data ->> 'display_name', ''), NFKC)), 80);
        v_until timestamptz; v_reason text;
begin
  if v <> '' and public._display_name_check(null, v) is not null then v := ''; end if;
  insert into public.profiles (id, display_name)
  values (new.id, v)
  on conflict (id) do nothing;
  -- 14 açıq: eyni e-poçt/telefonla silinmiş hesabın bitməmiş dayandırması yeni hesaba keçir.
  select h.until, h.reason into v_until, v_reason from public.suspension_holds h
   where h.identity_hash in (public._identity_hash(new.email), public._identity_hash(new.phone)) and h.until > now()
   order by h.until desc limit 1;
  if v_until is not null then
    update public.profiles set suspended_until = v_until, suspension_reason = case when v_reason = 'pace' then 'pace' else 'admin: [əvvəlki hesabdan]' end
     where id = new.id and (suspended_until is null or suspended_until < v_until);
    insert into public.audit_events (student_id, kind, detail) values (new.id, 'suspension_carried', jsonb_build_object('until', v_until));
  end if;
  return new;
end $$;
revoke execute on function public._on_auth_user_created() from public, anon, authenticated;

-- =====================================================================================================================
-- 5. Seriya qoruyucusu: reklam serverdən söndürülübsə qazanılmır
-- =====================================================================================================================
-- Qoruyucu mükafatlı videoya baxmağın əvəzidir (ADR 0015). Server baxışı yoxlaya bilmir (reklam şəbəkəsinin imzalı
-- təsdiqi, SSV, hələ qurulmayıb: SECURITY.md R-34), ona görə hədd qalır: gündə 1, əldə ən çox 2. Amma reklam
-- `app_config.ads_enabled = false` ilə söndürülübsə video ümumiyyətlə göstərilmir: marşrut da qoruyucu vermir.
-- Gövdənin qalanı 20261219000002-dəki ilə eynidir.
create or replace function public.streak_freeze_earn(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_today date := public._baku_today(); v_left int; v_on date;
begin
  if not coalesce((select ads_enabled from public.app_config where id), true) then return jsonb_build_object('error', 'ads_disabled'); end if;
  if not exists (select 1 from public.profiles where id = p_user and (suspended_until is null or suspended_until <= now())) then
    return jsonb_build_object('error', 'forbidden');
  end if;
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

-- =====================================================================================================================
-- 6. İstifadəçi limit açarları: `pw_check` (account/password-check, parol yoxlaması) siyahıya düşür
-- =====================================================================================================================
-- Hesab silinəndə `_profile_before_delete` və `_delete_social` bu siyahıdakı açarların sayğaclarını silir. Siyahıda olmayan
-- bucket-in sətri silinmiş istifadəçidən sonra (gün bitənə qədər) qalardı. Gövdə 20261222000002-dəki ilə eynidir + `pw_check`.
create or replace function public._user_rate_keys(p_user uuid) returns text[]
language sql stable security definer set search_path = public, extensions as $$
  select array(select encode(extensions.digest(p_user::text || ':' || b, 'sha256'), 'hex')
                 from unnest(array['avatar', 'block', 'comment', 'friend_request', 'like', 'name', 'name_try', 'profile', 'uname',
                                   'search', 'report', 'lesson_ticket', 'pw_check']) b)
$$;
revoke execute on function public._user_rate_keys(uuid) from public, anon, authenticated;
grant execute on function public._user_rate_keys(uuid) to service_role;

-- Son yoxlama (xəbərdarlıq, dayandırmır): public sxemində klientin çağıra bildiyi funksiya qalıbsa jurnalda görünsün.
do $$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
  if v is not null then raise warning '14 açıq: public sxemində klientə açıq funksiya qalıb: %', v; end if;
end $$;

-- PostgREST sxem keşi: köçən funksiyalar /rpc siyahısından dərhal çıxsın.
notify pgrst, 'reload schema';

reset lock_timeout;
