-- Dalğa 3, S5 "Moderasiya və həyat dövrü" (docs/vault/CONTRACTS-WAVE-3.md, bölmə 1.2 content_reports, 5.3 report və
-- admin/moderation/*, 9.2 saxlama, 9.3 ixrac və silmə, 13). Fayl adı …06: rəy düzəlişi migrasiyası (…04) S3-dən sonra
-- gəldiyi üçün S4 = …05, S5 = …06 (kontraktda …05).
--
-- Əsas qərarlar:
-- * content_reports: kontraktın sütunları + target_id (şərh/hadisə id-si, profil üçün 0). Kontraktın unikal indeksi
--   coalesce(comment_id, event_id, 0) üzərindədir, amma comment_id/event_id "on delete set null"-dır: eyni şikayətçinin
--   eyni müəllifin iki şərhinə açıq şikayəti varkən müəllif şərhləri silsə (və ya hesabını silsə) iki sətir eyni açara
--   düşür və silmə unikal pozuntu ilə QIRILIR. target_id heç vaxt null olmur, ona görə dedup açarı sabitdir.
-- * Avtomatik gizlətmə (şərh, hadisə): 3 fərqli "hesaba alınan" şikayətçinin açıq şikayəti. Sui-istifadəyə qarşı
--   (bir neçə razılaşmış hesab istifadəçini susdura bilməsin): (1) yalnız şərh/hadisə, profil və hesab heç vaxt
--   avtomatik deyil; (2) şikayətçi hesabı ≥ 72 saatlıqdır və son 90 gündə ≥ 3 şikayəti rədd edilməyib; (3) admin bu
--   hədəfi əvvəl bərpa edibsə/şikayətləri rədd edibsə, yenidən avtomatik gizlədilmir; (4) bir istifadəçinin 24 saatda ən
--   çox 3 məzmunu avtomatik gizlədilir (qalanı yalnız admin növbəsinə düşür); (5) limit dəqiqədə 5, gündə 20; (6) hədəfi
--   görə bilməyən şikayət edə bilmir. Paralel şikayətlər hədəf sətrinin kilidi ilə sıraya düzülür: hədd tam bir dəfə keçilir.
-- * Hesab silmə: prepare_account_deletion v2 əvvəlcə hesabı GİZLƏDİR (razılıqlar geri çəkilir → _relation 'hidden',
--   _actor_ok consent_required), sonra bütün sosial sətirləri öz tranzaksiyasında silir (sayğaclar trigger ilə), şikayətçini
--   anonimləşdirir, istifadəçi adını hash ilə 30 gün saxlayır, avatar yolunu təmizləyir və köhnə yolu qaytarır (Edge faylı
--   silir). GoTrue silməsinin kaskadı qalanını silir. Profil silinəndə (istənilən yoldan: Edge, idarə paneli) "before
--   delete" trigger-i kaskadın etmədiklərini edir: istifadəçi adının hash-i, canlı dərs çatı, limit sayğacları.
--
-- Canlı bazada təhlükəsizdir (kilid/yenidən yazma dəyəri hər addımda şərhdə): yeni cədvəllər boşdur; profiles-ə indeks
-- və trigger, app_config-ə nullable sütun (metadata). lock_timeout 5 s.

set lock_timeout = '5s';

-- ============ 1. Cədvəllər ============
-- Yeni boş cədvəl. FK-lar (profiles, feed_comments, feed_events) qısa SHARE ROW EXCLUSIVE alır, skan yoxdur.
create table if not exists public.content_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid references public.profiles (id) on delete set null,
  target_kind text not null check (target_kind in ('comment', 'event', 'profile')),
  target_user uuid not null references public.profiles (id) on delete cascade,
  target_id bigint not null check (target_id >= 0),
  comment_id bigint references public.feed_comments (id) on delete set null,
  event_id bigint references public.feed_events (id) on delete set null,
  reason text not null check (reason in ('spam', 'harassment', 'hate', 'sexual', 'impersonation', 'other')),
  note text check (note is null or length(note) between 1 and 300),
  snapshot text check (snapshot is null or length(snapshot) <= 600),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  action text check (action is null or action in ('hide', 'unhide', 'dismiss', 'clear_avatar', 'reset_username', 'reset_name')),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  constraint content_reports_resolved check ((status = 'open') = (resolved_at is null))
);
-- Şikayətçinin öz görünüşü (süzgəc) və təkrar yoxlaması; reporter_id FK indeksi (aparıcı sütun).
create index if not exists content_reports_reporter on public.content_reports (reporter_id, target_kind, target_id);
-- Hədəf üzrə açıq say, avtomatik gizlətmə, admin qərarı; target_user FK indeksi (aparıcı sütun).
create index if not exists content_reports_target on public.content_reports (target_user, target_kind, target_id, status);
create index if not exists content_reports_comment on public.content_reports (comment_id);
create index if not exists content_reports_event on public.content_reports (event_id);
create index if not exists content_reports_resolved_by on public.content_reports (resolved_by);
create index if not exists content_reports_open on public.content_reports (id desc) where status = 'open';
create index if not exists content_reports_closed on public.content_reports (resolved_at) where status <> 'open';
create unique index if not exists content_reports_once on public.content_reports (reporter_id, target_kind, target_user, target_id)
  where status = 'open';

-- Silinmiş hesabın istifadəçi adı 30 gün başqasına verilmir (təqlid). Adın özü yox, sha256-sı saxlanır.
create table if not exists public.username_released (
  name_hash text primary key check (name_hash ~ '^[0-9a-f]{64}$'),
  until timestamptz not null
);
create index if not exists username_released_until on public.username_released (until);

alter table public.content_reports enable row level security;
alter table public.username_released enable row level security;
-- Siyasət yoxdur: klient oxumur və yazmır; yalnız Edge → RPC (service_role).
revoke all on public.content_reports, public.username_released from anon, authenticated;
grant select, insert, update, delete on public.content_reports, public.username_released to service_role;

-- Saxlama sorğuları üçün qismən indekslər. Cədvəllər Dalğa 3-də yaranıb (pilotda kiçik): create index SHARE kilidi
-- (yazılar indeks qurulana qədər gözləyir, millisaniyələr); CONCURRENTLY tranzaksiyada işləmir.
create index if not exists friendships_declined on public.friendships (responded_at) where state = 'declined';
create index if not exists friendships_pending on public.friendships (created_at) where state = 'pending';
create index if not exists notifications_created on public.notifications (created_at);
create index if not exists feed_comments_hidden on public.feed_comments (hidden_at) where hidden_at is not null;
-- Yetim avatar axtarışı (storage.objects ⟕ profiles.avatar_path). profiles: SHARE kilidi indeks qurulana qədər.
create index if not exists profiles_avatar_path on public.profiles (avatar_path) where avatar_path is not null;

-- Dəstək e-poçtu (açıq məsələ 4): konfiqurasiya dəyəri, kodda ünvan yoxdur. app_config_read siyasəti ilə girişsiz
-- oxunur (veb /account-delete səhifəsi). Nullable sütun: yalnız metadata. Yoxlama NOT VALID + VALIDATE (tək sətir).
alter table public.app_config add column if not exists support_email text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_config_support_email') then
    alter table public.app_config add constraint app_config_support_email
      check (support_email is null or (length(support_email) <= 254 and support_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')) not valid;
  end if;
end $$;
alter table public.app_config validate constraint app_config_support_email;

-- ============ 2. İstifadəçi adının buraxılması və limit açarları ============

-- _user_rate-in bütün kovaları (açar sha256("<user>:<kova>")): hesab silinəndə sayğaclar dərhal silinir (yoxsa 2 gün).
-- Yeni kova əlavə olunanda bu siyahı da yenilənir.
create or replace function public._user_rate_keys(p_user uuid) returns text[]
language sql stable security definer set search_path = public, extensions as $$
  select array(select encode(extensions.digest(p_user::text || ':' || b, 'sha256'), 'hex')
                 from unnest(array['avatar', 'block', 'comment', 'friend_request', 'like', 'name', 'profile', 'uname', 'search',
                                   'report']) b)
$$;

-- İstifadəçinin cari adı və aktiv saxlamaları → username_released (hash, 30 gün və ya saxlamanın qalan müddəti).
create or replace function public._username_release(p_user uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  insert into public.username_released (name_hash, until)
  select encode(extensions.digest(x.name, 'sha256'), 'hex'), max(x.until) from (
    select p.username as name, now() + interval '30 days' as until from public.profiles p where p.id = p_user and p.username is not null
    union all
    select h.username, h.until from public.username_holds h where h.user_id = p_user and h.until > now()) x
  group by x.name
  on conflict (name_hash) do update set until = greatest(public.username_released.until, excluded.until);
end $$;

-- 20261209000004-dəki versiya olduğu kimi + silinmiş hesabın adı (username_released).
create or replace function public._username_check(p text, p_user uuid default null) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if p is null or p !~ '^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$' or p !~ '[a-z]' or p ~ '[._]{2}' then return 'bad_username'; end if;
  if p = any (array['admin', 'administrator', 'karyeram', 'accademy', 'academy', 'support', 'destek', 'moderator', 'staff',
                    'muellim', 'teacher', 'official', 'resmi', 'help', 'system', 'root', 'api', 'www', 'info', 'me', 'settings',
                    'profile', 'feed', 'null', 'undefined'])
     or p ~ '(karyeram|admin|moderator|support)' or public._reserved_skeleton(p) then
    return 'username_reserved';
  end if;
  if exists (select 1 from public.moderation_terms t where position(public._fold(t.term) in p) > 0) then return 'username_reserved'; end if;
  if exists (select 1 from public.username_holds h where h.username = p and h.until > now() and h.user_id is distinct from p_user) then
    return 'username_reserved';
  end if;
  if exists (select 1 from public.username_released r
              where r.name_hash = encode(extensions.digest(p, 'sha256'), 'hex') and r.until > now()) then
    return 'username_reserved';
  end if;
  return null;
end $$;

-- Profil hansı yolla silinirsə silinsin (Edge, idarə paneli, kaskad): kaskadın ETMƏDİKLƏRİ. Ucuzdur (indeksli).
-- canlı dərs çatı: FK "set null" mətni 90 gün saxlayardı; silinən istifadəçinin mesajları silinir.
create or replace function public._profile_before_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._username_release(old.id);
  delete from public.live_chat where user_id = old.id;
  delete from public.public_rate_hits where key = any (public._user_rate_keys(old.id));
  return old;
end $$;
-- Trigger yaradılması: profiles-də qısa SHARE ROW EXCLUSIVE (lock_timeout altında), sətirlər yenidən yazılmır.
drop trigger if exists profiles_before_delete on public.profiles;
create trigger profiles_before_delete before delete on public.profiles for each row execute function public._profile_before_delete();

reset lock_timeout;

-- ============ 3. Şikayət (report) ============

-- Şikayətçi avtomatik gizlətmədə sayılırmı: hesab ≥ 72 saat və son 90 gündə rədd edilmiş şikayəti < 3.
create or replace function public._report_counts(p_reporter uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = p_reporter and p.created_at <= now() - interval '72 hours')
     and (select count(*) from public.content_reports r
           where r.reporter_id = p_reporter and r.status = 'dismissed' and r.resolved_at > now() - interval '90 days') < 3
$$;

-- Avtomatik gizlətmə (yalnız şərh və hadisə). Çağıran hədəf sətrini kilidləyib (paralel şikayətlər sıraya düzülür).
-- Qaydalar faylın başındadır. Gizlədilibsə true; audit 'moderation' (by: null, action: auto_hide).
create or replace function public._auto_hide(p_kind text, p_target_user uuid, p_target_id bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if p_kind = 'comment' then
    if not exists (select 1 from public.feed_comments where id = p_target_id and hidden_at is null) then return false; end if;
  elsif p_kind = 'event' then
    if not exists (select 1 from public.feed_events where id = p_target_id and hidden_at is null) then return false; end if;
  else
    return false;
  end if;
  -- Admin bu hədəf barədə qərar verib (bərpa və ya rədd): avtomatik yenidən gizlədilmir.
  if exists (select 1 from public.content_reports r where r.target_user = p_target_user and r.target_kind = p_kind
               and r.target_id = p_target_id and r.action in ('unhide', 'dismiss')) then
    return false;
  end if;
  select count(distinct r.reporter_id) into v_n from public.content_reports r
   where r.target_user = p_target_user and r.target_kind = p_kind and r.target_id = p_target_id and r.status = 'open'
     and r.reporter_id is not null and public._report_counts(r.reporter_id);
  if v_n < 3 then return false; end if;
  -- İstifadəçi başına 24 saatda ən çox 3 avtomatik gizlətmə (sonra bərpa olunanlar da sayılır: gizlət/bərpa dövrü yoxdur).
  if (select count(*) from public.audit_events a where a.student_id = p_target_user and a.kind = 'moderation'
        and a.at > now() - interval '24 hours' and a.detail->>'action' = 'auto_hide') >= 3 then
    return false;
  end if;
  if p_kind = 'comment' then
    update public.feed_comments set hidden_at = now(), hidden_by = null where id = p_target_id;
  else
    update public.feed_events set hidden_at = now(), hidden_by = null where id = p_target_id;
  end if;
  insert into public.audit_events (student_id, kind, detail)
  values (p_target_user, 'moderation', jsonb_build_object('by', null, 'action', 'auto_hide', 'target_kind', p_kind,
                                                          'target_id', p_target_id, 'reporters', v_n));
  return true;
end $$;

-- report (5.3). Cavab həmişə {ok: true} (təkrar, avtomatik gizlətmə nəticəsi sızmır). Sıra: aktor → sahələr →
-- limit (dəqiqədə 5, gündə 20; görünməyən hədəf cəhdləri də sayılır) → öz təkrarım (istənilən statusda: {ok}) →
-- hədəfin kilidi → görünmə (not_found: olmayan, gizli, blok, razılıqsız eyni cavab) → özünə (self_target) → yazı.
create or replace function public.content_report(p_user uuid, p_kind text, p_target bigint, p_reason text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); v_note text := nullif(btrim(coalesce(p_note, '')), '');
        v_tuser uuid; v_tid bigint; v_cid bigint; v_eid bigint; v_snap text; c public.feed_comments; e public.feed_events; rel text;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if p_kind is null or p_kind not in ('comment', 'event', 'profile') then return jsonb_build_object('error', 'bad_kind'); end if;
  if p_target is null or p_target < 1 then return jsonb_build_object('error', 'bad_target'); end if;
  if p_reason is null or p_reason not in ('spam', 'harassment', 'hate', 'sexual', 'impersonation', 'other') then
    return jsonb_build_object('error', 'bad_reason');
  end if;
  if length(coalesce(v_note, '')) > 300 then return jsonb_build_object('error', 'bad_note'); end if;
  if not public._user_rate(p_user, 'report', 5, 20) then return jsonb_build_object('error', 'rate_limited'); end if;

  if p_kind = 'profile' then
    v_tuser := public._user_by_no(p_target);
    v_tid := 0;
    if v_tuser is not null and exists (select 1 from public.content_reports r where r.reporter_id = p_user
         and r.target_kind = 'profile' and r.target_id = 0 and r.target_user = v_tuser) then
      return jsonb_build_object('ok', true);
    end if;
    rel := public._relation(p_user, v_tuser);
    if rel = 'hidden' then return jsonb_build_object('error', 'not_found'); end if;
    if rel = 'self' then return jsonb_build_object('error', 'self_target'); end if;
    select left(coalesce(nullif(p.display_name, ''), 'Tələbə ' || p.student_no) || coalesce(' @' || p.username, ''), 600)
      into v_snap from public.profiles p where p.id = v_tuser;
  else
    if exists (select 1 from public.content_reports r where r.reporter_id = p_user and r.target_kind = p_kind and r.target_id = p_target) then
      return jsonb_build_object('ok', true);
    end if;
    v_tid := p_target;
    if p_kind = 'comment' then
      -- Kilid: eyni şərhə paralel şikayətlər ardıcıl (hədd bir dəfə keçilir). NO KEY UPDATE FK yoxlamalarını bloklamır.
      select * into c from public.feed_comments where id = p_target for no key update;
      if not found or c.hidden_at is not null or not public._can_see_event(p_user, c.event_id)
         or (c.user_id <> p_user and (public._blocked(p_user, c.user_id) or not public._consented(c.user_id))) then
        return jsonb_build_object('error', 'not_found');
      end if;
      if c.user_id = p_user then return jsonb_build_object('error', 'self_target'); end if;
      v_tuser := c.user_id; v_cid := c.id; v_eid := c.event_id; v_snap := c.body;
    else
      select * into e from public.feed_events where id = p_target for no key update;
      if not found or not public._can_see_event(p_user, p_target) then return jsonb_build_object('error', 'not_found'); end if;
      if e.user_id = p_user then return jsonb_build_object('error', 'self_target'); end if;
      v_tuser := e.user_id; v_eid := e.id; v_snap := left(e.kind || ' ' || e.level || ' ' || e.payload::text, 600);
    end if;
  end if;

  insert into public.content_reports (reporter_id, target_kind, target_user, target_id, comment_id, event_id, reason, note, snapshot)
  values (p_user, p_kind, v_tuser, v_tid, v_cid, case when p_kind = 'event' then v_eid end, p_reason, v_note, v_snap)
  on conflict (reporter_id, target_kind, target_user, target_id) where status = 'open' do nothing;
  if p_kind in ('comment', 'event') then perform public._auto_hide(p_kind, v_tuser, v_tid); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ============ 4. Admin moderasiyası (admin + aal2 Edge-də; UI bu dalğada yoxdur) ============

-- admin/moderation/list: open (defolt) və ya closed (actioned/dismissed); 50-lik, id desc; before = son id.
-- target.user_id yalnız admin üçün (admin/users/suspend UUID qəbul edir). hidden: hədəf hazırda gizlidirmi (profil: null).
create or replace function public.admin_moderation_list(p_admin uuid, p_status text default 'open', p_before bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_closed boolean; v jsonb;
begin
  if not public.is_admin(p_admin) then return jsonb_build_object('error', 'forbidden'); end if;
  if coalesce(p_status, 'open') not in ('open', 'closed') then return jsonb_build_object('error', 'bad_status'); end if;
  v_closed := coalesce(p_status, 'open') = 'closed';
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'created_at', r.created_at, 'kind', r.target_kind, 'reason', r.reason, 'note', r.note, 'snapshot', r.snapshot,
           'status', r.status, 'action', r.action,
           'target', jsonb_build_object('user_id', p.id, 'no', p.student_no, 'name', coalesce(nullif(p.display_name, ''), 'Tələbə ' || p.student_no),
                                        'username', p.username, 'avatar_path', p.avatar_path),
           'comment_id', r.comment_id, 'event_id', r.event_id,
           'reporter_no', (select q.student_no from public.profiles q where q.id = r.reporter_id),
           'open_count', (select count(*) from public.content_reports o where o.target_user = r.target_user and o.target_kind = r.target_kind
                            and o.target_id = r.target_id and o.status = 'open'),
           'hidden', case r.target_kind
                       when 'comment' then (select c.hidden_at is not null from public.feed_comments c where c.id = r.target_id)
                       when 'event' then (select x.hidden_at is not null from public.feed_events x where x.id = r.target_id) end)
         order by r.id desc), '[]'::jsonb)
    into v
  from (select * from public.content_reports x
         where (case when v_closed then x.status <> 'open' else x.status = 'open' end) and (p_before is null or x.id < p_before)
         order by x.id desc limit 50) r
  join public.profiles p on p.id = r.target_user;
  return jsonb_build_object('reports', v);
end $$;

-- admin/moderation/act: əməl hədəfə tətbiq olunur və eyni hədəfin (növ, istifadəçi, id) bütün açıq şikayətləri bağlanır.
-- hide/unhide yalnız şərh/hadisə; dismiss avtomatik gizlədilmiş (hidden_by null) məzmunu bərpa edir, admin gizlətdiyinə
-- toxunmur. clear_avatar/reset_username/reset_name: başqa adminin profilinə → forbidden. clear_avatar köhnə yolu qaytarır
-- (Edge faylı silir). Audit: kind 'moderation', student_id = hədəf, detail.by = admin.
create or replace function public.admin_moderation_act(p_admin uuid, p_report bigint, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.content_reports; v_role public.app_role; v_old text; v_n int; v_status text;
begin
  if not public.is_admin(p_admin) then return jsonb_build_object('error', 'forbidden'); end if;
  if p_action is null or p_action not in ('hide', 'unhide', 'dismiss', 'clear_avatar', 'reset_username', 'reset_name') then
    return jsonb_build_object('error', 'bad_action');
  end if;
  select * into r from public.content_reports where id = p_report;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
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

-- ============ 5. Görünüş süzgəcləri (S4 versiyaları + şikayətçinin öz görünüşü + gizli şərhin önizləməsi) ============

-- 20261209000005-dəki feed_list olduğu kimi + baxanın şikayət etdiyi hadisələr onun bülletenində görünmür.
create or replace function public.feed_list(p_viewer uuid, p_before bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_items jsonb; v_n int; v_last bigint;
begin
  if not exists (select 1 from public.profiles where id = p_viewer) then return jsonb_build_object('error', 'no_profile'); end if;
  if not public._consented(p_viewer) then return jsonb_build_object('error', 'consent_required'); end if;
  with src as (
    select p_viewer as uid
    union all
    select case when f.user_a = p_viewer then f.user_b else f.user_a end
      from public.friendships f
      join public.profiles p on p.id = case when f.user_a = p_viewer then f.user_b else f.user_a end
     where (f.user_a = p_viewer or f.user_b = p_viewer) and f.state = 'accepted' and p.show_in_feed and public._consented(p.id)),
  ev as (
    select e.* from src cross join lateral (
      select * from public.feed_events x
       where x.user_id = src.uid and not x.backfill and x.hidden_at is null and (p_before is null or x.id < p_before)
         and not exists (select 1 from public.content_reports r where r.reporter_id = p_viewer and r.target_kind = 'event' and r.target_id = x.id)
       order by x.id desc limit 21) e
    order by e.id desc limit 21),
  pg as (select ev.*, row_number() over (order by ev.id desc) as rn from ev)
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', pg.id, 'kind', pg.kind, 'level', pg.level, 'payload', pg.payload, 'created_at', pg.created_at,
           'actor', public._card(p_viewer, pg.user_id) || jsonb_build_object('me', pg.user_id = p_viewer),
           'like_count', pg.like_count,
           'liked_by_me', exists (select 1 from public.feed_likes l where l.event_id = pg.id and l.user_id = p_viewer),
           'comment_count', pg.comment_count) order by pg.rn) filter (where pg.rn <= 20), '[]'::jsonb),
         count(*), min(pg.id) filter (where pg.rn = 20)
    into v_items, v_n, v_last
  from pg;
  return jsonb_build_object('items', v_items, 'next', case when v_n > 20 then v_last end);
end $$;

-- 20261209000005-dəki feed_comments olduğu kimi + baxanın şikayət etdiyi şərhlər ona göstərilmir.
create or replace function public.feed_comments(p_viewer uuid, p_event bigint, p_before bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_items jsonb; v_n int; v_last bigint;
begin
  if not exists (select 1 from public.profiles where id = p_viewer) then return jsonb_build_object('error', 'no_profile'); end if;
  if not public._consented(p_viewer) then return jsonb_build_object('error', 'consent_required'); end if;
  if not public._can_see_event(p_viewer, p_event) then return jsonb_build_object('error', 'not_found'); end if;
  with pg as (
    select c.id, row_number() over (order by c.id desc) as rn from (
      select x.id from public.feed_comments x
       where x.event_id = p_event and x.hidden_at is null and (p_before is null or x.id < p_before)
         and (x.user_id = p_viewer or (not public._blocked(p_viewer, x.user_id) and public._consented(x.user_id)))
         and not exists (select 1 from public.content_reports r where r.reporter_id = p_viewer and r.target_kind = 'comment' and r.target_id = x.id)
       order by x.id desc limit 31) c)
  select coalesce(jsonb_agg(public._comment_json(p_viewer, pg.id) order by pg.rn) filter (where pg.rn <= 30), '[]'::jsonb),
         count(*), min(pg.id) filter (where pg.rn = 30)
    into v_items, v_n, v_last
  from pg;
  return jsonb_build_object('items', v_items, 'next', case when v_n > 30 then v_last end);
end $$;

-- 20261209000005-dəki notifications_list olduğu kimi + gizlədilmiş və ya baxanın şikayət etdiyi şərhin önizləməsi null.
create or replace function public.notifications_list(p_user uuid, p_before bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_items jsonb; v_n int; v_last bigint;
begin
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('error', 'no_profile'); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', n.id, 'kind', n.kind, 'actor', public._card(p_user, n.actor_id), 'count', n.count,
           'event', (select jsonb_build_object('id', e.id, 'kind', e.kind, 'level', e.level) from public.feed_events e where e.id = n.event_id),
           'preview', case when n.kind = 'comment' then (select left(c.body, 80) from public.feed_comments c where c.id = n.comment_id
                             and c.hidden_at is null and not exists (select 1 from public.content_reports r where r.reporter_id = p_user
                             and r.target_kind = 'comment' and r.target_id = c.id)) end,
           'created_at', n.created_at, 'read', n.read_at is not null) order by n.id desc), '[]'::jsonb),
         count(*), min(n.id)
    into v_items, v_n, v_last
  from (select * from public.notifications x
         where x.user_id = p_user and (p_before is null or x.id < p_before) and public._consented(x.actor_id)
         order by x.id desc limit 30) n;
  return jsonb_build_object('items', v_items,
    'next', case when v_n = 30 and exists (select 1 from public.notifications x where x.user_id = p_user and x.id < v_last
                                                 and public._consented(x.actor_id)) then v_last end,
    'unread', public._unread_count(p_user));
end $$;

-- ============ 6. Silmə ilə yarış: like/şərh (S4 versiyaları + FK xətası → not_found) ============
-- Hadisənin sahibi hesabını silir, başqası eyni anda like/şərh yazır: görünmə yoxlamasından sonra hadisə silinibsə insert
-- FK xətası verir. 500 əvəzinə not_found (görünməyən hadisə ilə eyni cavab). Alt tranzaksiya: yalnız bu iki çağırışda.

create or replace function public.feed_like(p_user uuid, p_event bigint, p_liked boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); v_owner uuid; v_n int;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if not public._user_rate(p_user, 'like', 60, 1000) then return jsonb_build_object('error', 'rate_limited'); end if;
  if not public._can_see_event(p_user, p_event) then return jsonb_build_object('error', 'not_found'); end if;
  select user_id into v_owner from public.feed_events where id = p_event;
  if v_owner = p_user then return jsonb_build_object('error', 'self_target'); end if;
  begin
    if coalesce(p_liked, false) then
      insert into public.feed_likes (event_id, user_id) values (p_event, p_user) on conflict do nothing;
      get diagnostics v_n = row_count;
      if v_n > 0 then perform public._notify(v_owner, 'like', p_user, p_event); end if;
    else
      delete from public.feed_likes where event_id = p_event and user_id = p_user;
    end if;
  exception when foreign_key_violation then
    return jsonb_build_object('error', 'not_found');
  end;
  if not exists (select 1 from public.feed_events where id = p_event) then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('event', p_event, 'liked', coalesce(p_liked, false),
                            'like_count', (select like_count from public.feed_events where id = p_event));
end $$;

create or replace function public.feed_comment_add(p_user uuid, p_event bigint, p_body text, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); v_body text := btrim(coalesce(p_body, '')); v_id bigint; v_owner uuid;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if p_client_id is null then return jsonb_build_object('error', 'bad_clientId'); end if;
  select id into v_id from public.feed_comments where user_id = p_user and client_id = p_client_id;
  if found then return public._comment_json(p_user, v_id); end if;
  if length(v_body) not between 1 and 300 then return jsonb_build_object('error', 'bad_body'); end if;
  v_err := public._text_ok(v_body);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if not public._user_rate(p_user, 'comment', 5, 200) then return jsonb_build_object('error', 'rate_limited'); end if;
  if not public._can_see_event(p_user, p_event) then return jsonb_build_object('error', 'not_found'); end if;
  begin
    insert into public.feed_comments (event_id, user_id, body, client_id) values (p_event, p_user, v_body, p_client_id)
    on conflict (user_id, client_id) do nothing returning id into v_id;
    if v_id is null then
      select id into v_id from public.feed_comments where user_id = p_user and client_id = p_client_id;
      return public._comment_json(p_user, v_id);
    end if;
    select user_id into v_owner from public.feed_events where id = p_event;
    perform public._notify(v_owner, 'comment', p_user, p_event, v_id);
  exception when foreign_key_violation then
    return jsonb_build_object('error', 'not_found');
  end;
  return public._comment_json(p_user, v_id);
end $$;

-- ============ 7. Hesab silmə və ixrac (9.3) ============

-- Silinən istifadəçinin bütün sosial izləri (prepare_account_deletion içində, GoTrue silməsindən ƏVVƏL, öz tranzaksiyasında).
-- Sıra kilid baxımından: profil sətri burada FOR UPDATE ilə kilidlənmir (başqasının bildiriş/FK yoxlaması KEY SHARE alır);
-- hadisə sətirləri silinərkən onlara yazan paralel like/şərh bitənə qədər gözlənilir.
create or replace function public._delete_social(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Birləşmiş oxunmamış like bildirişi: aktor bu istifadəçidirsə və başqa bəyənən varsa, aktor ona keçir, say − 1.
  -- (Aktor başqasıdırsa, bu istifadəçinin like-ının həmin bildirişdə olub-olmadığı bilinmir: say dəyişmir, R-24.)
  update public.notifications n
     set actor_id = (select l.user_id from public.feed_likes l where l.event_id = n.event_id and l.user_id <> p_user
                       and l.user_id <> n.user_id order by l.created_at desc limit 1),
         count = n.count - 1
   where n.actor_id = p_user and n.kind = 'like' and n.read_at is null and n.count > 1
     and exists (select 1 from public.feed_likes l where l.event_id = n.event_id and l.user_id <> p_user and l.user_id <> n.user_id);
  -- Hədəfi olduğu şikayətlər silinir; şikayətçisi olduğu şikayətlər anonim qalır (kontrakt 9.3).
  delete from public.content_reports where target_user = p_user;
  update public.content_reports set reporter_id = null where reporter_id = p_user;
  -- Başqalarının hadisələrinə like və şərhlər (sayğaclar trigger ilə azalır), öz hadisələri (onlara like/şərh kaskadla).
  delete from public.feed_likes where user_id = p_user;
  delete from public.feed_comments where user_id = p_user;
  delete from public.feed_events where user_id = p_user;
  delete from public.notifications where user_id = p_user or actor_id = p_user;
  delete from public.friendships where user_a = p_user or user_b = p_user;
  delete from public.user_blocks where blocker_id = p_user or blocked_id = p_user;
  delete from public.user_library_reads where user_id = p_user;
  delete from public.user_stats where user_id = p_user;
  perform public._username_release(p_user);
  delete from public.username_holds where user_id = p_user;
  delete from public.live_chat where user_id = p_user;
  delete from public.public_rate_hits where key = any (public._user_rate_keys(p_user));
end $$;

-- account/delete addım 1 (v2). Qaytarır: {ok, avatar_path (Edge faylı silir), rooms (Edge LiveKit-dən çıxarır)}.
-- Təkrar çağırışa dözümlüdür (GoTrue silməsi uğursuz olub klient yenidən cəhd edəndə): hər addım idempotentdir, audit
-- sətri gündə bir dəfə. Yeganə admin hesabını silə bilməz (last_admin): moderasiya sahibsiz qalmasın.
-- Dayandırılmış hesab silə bilər (məlumat hüququ; suspendedGate account/delete-i buraxır).
create or replace function public.prepare_account_deletion(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_role public.app_role; v_hash text := encode(extensions.digest(p_user::text, 'sha256'), 'hex'); v_avatar text; v_rooms jsonb;
begin
  select role, avatar_path into v_role, v_avatar from public.profiles where id = p_user;
  if not found then return jsonb_build_object('error', 'no_profile'); end if;
  if v_role = 'admin' and not exists (select 1 from public.profiles where role = 'admin' and id <> p_user) then
    return jsonb_build_object('error', 'last_admin');
  end if;
  if not exists (select 1 from public.audit_events where kind = 'account_deleted' and at > now() - interval '1 day'
                   and detail->>'user_hash' = v_hash) then
    insert into public.audit_events (student_id, kind, detail) values (null, 'account_deleted', jsonb_build_object('user_hash', v_hash));
  end if;
  -- 1) Gizlətmə: razılıqlar geri çəkilir → hamı üçün 'hidden' (yeni like/şərh/sorğu not_found), öz yazıları consent_required.
  update public.consents set revoked_at = now() where user_id = p_user and revoked_at is null;
  -- 2) Sosial izlər.
  perform public._delete_social(p_user);
  -- 3) Canlı dərs: otaqlar Edge-ə (LiveKit-dən çıxarılır), iştirak bağlanır.
  select coalesce(jsonb_agg(distinct s.livekit_room), '[]'::jsonb) into v_rooms
    from public.live_participants lp join public.live_sessions s on s.id = lp.session_id
   where lp.user_id = p_user and lp.left_at is null and s.livekit_room is not null;
  update public.live_participants set left_at = now() where user_id = p_user and left_at is null;
  -- 4) Avatar yolu əvvəl bazadan (sətir birinci), sonra fayl Edge-də: fayl silinməsə yetimdir, maintenance süpürür.
  update public.profiles set avatar_path = null, username = null where id = p_user and (avatar_path is not null or username is not null);
  return jsonb_build_object('ok', true, 'avatar_path', v_avatar, 'rooms', v_rooms);
end $$;

-- Məlumat ixracı v2 (20261104000001 + 9.3). Başqalarının şəxsi məlumatı yoxdur: başqasının mənim hadisəmə yazdığı şərh,
-- kimin bəyəndiyi, kimin məni blokladığı, mənim sorğumu kimin rədd etdiyi, şikayət snapshot-u və mənə qarşı şikayətlər
-- daxil deyil. Başqa istifadəçi yalnız ictimai nömrəsi (no) ilə göstərilir, UUID-si yox.
create or replace function public.export_my_data(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'suspension_reason' from public.profiles p where p.id = p_user),
    'consents', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.consents c where c.user_id = p_user),
    'enrollments', (select coalesce(jsonb_agg(to_jsonb(e)), '[]') from public.enrollments e where e.student_id = p_user),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('device_id', d.device_id, 'active', d.active, 'claimed_at', d.claimed_at, 'last_seen', d.last_seen)), '[]') from public.devices d where d.student_id = p_user),
    'tests', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'mode', s.mode, 'subject', s.subject_id, 'started_at', s.started_at, 'finished_at', s.finished_at, 'result', s.result) order by s.started_at), '[]') from public.test_sessions s where s.student_id = p_user),
    'diary', (select coalesce(jsonb_agg(jsonb_build_object('title', d.title, 'kind', d.kind, 'payload', d.payload, 'created_at', d.created_at) order by d.created_at), '[]') from public.diary_entries d where d.student_id = p_user),
    'live', (select coalesce(jsonb_agg(jsonb_build_object('session_id', lp.session_id, 'role', lp.role, 'joined_at', lp.joined_at, 'total_seconds', lp.total_seconds)), '[]') from public.live_participants lp where lp.user_id = p_user),
    -- Dalğa 3
    'stats', (select to_jsonb(s) - 'user_id' from public.user_stats s where s.user_id = p_user),
    'milestones', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'scope', e.scope, 'level', e.level, 'payload', e.payload,
                     'backfill', e.backfill, 'like_count', e.like_count, 'comment_count', e.comment_count, 'hidden', e.hidden_at is not null,
                     'at', e.created_at) order by e.id), '[]') from public.feed_events e where e.user_id = p_user),
    'friends', (select coalesce(jsonb_agg(jsonb_build_object('no', o.student_no, 'state', f.state,
                  'direction', case when f.requested_by = p_user then 'sent' else 'received' end,
                  'created_at', f.created_at, 'responded_at', f.responded_at) order by f.created_at), '[]')
                from public.friendships f join public.profiles o on o.id = case when f.user_a = p_user then f.user_b else f.user_a end
               where (f.user_a = p_user or f.user_b = p_user) and not (f.state = 'declined' and f.requested_by = p_user)),
    'blocks', (select coalesce(jsonb_agg(jsonb_build_object('no', o.student_no, 'at', b.created_at) order by b.created_at), '[]')
               from public.user_blocks b join public.profiles o on o.id = b.blocked_id where b.blocker_id = p_user),
    'likes', (select coalesce(jsonb_agg(jsonb_build_object('event_id', l.event_id, 'at', l.created_at) order by l.created_at), '[]')
              from public.feed_likes l where l.user_id = p_user),
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'event_id', c.event_id, 'body', c.body, 'hidden', c.hidden_at is not null,
                   'at', c.created_at) order by c.id), '[]') from public.feed_comments c where c.user_id = p_user),
    'reports_made', (select coalesce(jsonb_agg(jsonb_build_object('kind', r.target_kind, 'reason', r.reason, 'note', r.note, 'status', r.status,
                       'at', r.created_at) order by r.id), '[]') from public.content_reports r where r.reporter_id = p_user),
    'notifications', (select coalesce(jsonb_agg(jsonb_build_object('kind', n.kind, 'actor_no', a.student_no, 'event_id', n.event_id, 'count', n.count,
                        'created_at', n.created_at, 'read_at', n.read_at) order by n.id), '[]')
                      from public.notifications n join public.profiles a on a.id = n.actor_id
                     where n.user_id = p_user and n.created_at > now() - interval '90 days'),
    'konspekt_reads', (select coalesce(jsonb_agg(jsonb_build_object('item_id', r.item_id, 'title', i.title, 'first_at', r.first_at) order by r.first_at), '[]')
                       from public.user_library_reads r join public.library_items i on i.id = r.item_id where r.user_id = p_user)
  )
$$;

-- ============ 8. Yetim avatarlar və saxlama (maintenance_cleanup v3) ============

-- avatars bucket-ində heç bir profilə bağlı olmayan, 1 gündən köhnə, bizim formatda fayllar. Silmə Storage API ilə
-- (Edge: account/delete sonunda və admin/maintenance/avatars); cədvəldən birbaşa delete faylı silmir.
create or replace function public.avatar_orphans(p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if to_regclass('storage.objects') is null then return jsonb_build_object('paths', '[]'::jsonb); end if;
  select coalesce(jsonb_agg(o.name order by o.created_at), '[]'::jsonb) into v from (
    select x.name, x.created_at from storage.objects x
     where x.bucket_id = 'avatars' and x.created_at < now() - interval '1 day'
       and x.name ~ '^a/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
       and not exists (select 1 from public.profiles p where p.avatar_path = x.name)
     order by x.created_at limit least(greatest(coalesce(p_limit, 100), 1), 1000)) o;
  return jsonb_build_object('paths', v);
end $$;

-- 20261208000001-dəki versiya olduğu kimi + Dalğa 3 saxlaması (9.2). Hər dövr ən çox p_batch sətir (uzun kilid yox).
create or replace function public.maintenance_cleanup(p_batch int default 20000) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_views int := 0; v_events int := 0; v_chat int := 0; v_audit int := 0; v_abandoned int := 0; v_rate int := 0; n int;
        v_declined int := 0; v_pending int := 0; v_notif int := 0; v_reports int := 0; v_holds int := 0; v_released int := 0;
        v_hidden int := 0; v_orphans int := 0;
begin
  update public.test_sessions set state = 'abandoned'
   where state = 'active' and started_at < now() - interval '7 days';
  get diagnostics v_abandoned = row_count;

  loop
    delete from public.question_views where ctid = any (array(
      select ctid from public.question_views where viewed_at < now() - interval '35 days' limit p_batch));
    get diagnostics n = row_count; v_views := v_views + n; exit when n < p_batch;
  end loop;

  loop
    delete from public.live_events where ctid = any (array(
      select ctid from public.live_events where received_at < now() - interval '30 days' limit p_batch));
    get diagnostics n = row_count; v_events := v_events + n; exit when n < p_batch;
  end loop;

  loop
    delete from public.live_chat where ctid = any (array(
      select c.ctid from public.live_chat c join public.live_sessions s on s.id = c.session_id
       where s.state in ('ended', 'cancelled') and s.ends_at < now() - interval '90 days' limit p_batch));
    get diagnostics n = row_count; v_chat := v_chat + n; exit when n < p_batch;
  end loop;

  loop
    delete from public.audit_events where ctid = any (array(
      select ctid from public.audit_events
       where (kind like 'client\_%' and at < now() - interval '180 days') or at < now() - interval '400 days'
       limit p_batch));
    get diagnostics n = row_count; v_audit := v_audit + n; exit when n < p_batch;
  end loop;

  -- Limit sayğacları: bu gün və dünən lazımdır, 2 gündən köhnəsi silinir (UTC günü).
  loop
    delete from public.public_rate_hits where ctid = any (array(
      select ctid from public.public_rate_hits where day < (now() at time zone 'utc')::date - 2 limit p_batch));
    get diagnostics n = row_count; v_rate := v_rate + n; exit when n < p_batch;
  end loop;
  delete from public.public_rate_days where day < (now() at time zone 'utc')::date - 2;

  -- Dalğa 3. Rədd edilmiş dostluq sorğusu 30 gün (request_cooldown ilə eyni müddət).
  loop
    delete from public.friendships where ctid = any (array(
      select ctid from public.friendships where state = 'declined' and responded_at < now() - interval '30 days' limit p_batch));
    get diagnostics n = row_count; v_declined := v_declined + n; exit when n < p_batch;
  end loop;
  -- 90 gün cavabsız sorğu: sətir və alanın həmin sorğu bildirişi.
  loop
    with d as (
      delete from public.friendships where ctid = any (array(
        select ctid from public.friendships where state = 'pending' and created_at < now() - interval '90 days' limit p_batch))
      returning requested_by, user_a, user_b),
    x as (
      delete from public.notifications nt using d
       where nt.kind = 'friend_request' and nt.actor_id = d.requested_by
         and nt.user_id = case when d.requested_by = d.user_a then d.user_b else d.user_a end)
    select count(*) into n from d;
    v_pending := v_pending + n; exit when n < p_batch;
  end loop;
  -- Bildirişlər: oxunmuş 90 gün, oxunmamış 180 gün (read_at ≥ created_at: created_at indeksi hər ikisini daraldır).
  loop
    delete from public.notifications where ctid = any (array(
      select ctid from public.notifications
       where created_at < now() - interval '90 days'
         and ((read_at is not null and read_at < now() - interval '90 days') or created_at < now() - interval '180 days')
       limit p_batch));
    get diagnostics n = row_count; v_notif := v_notif + n; exit when n < p_batch;
  end loop;
  -- Bağlanmış şikayətlər 180 gün (snapshot ilə birlikdə); açıqlar bağlanana qədər.
  loop
    delete from public.content_reports where ctid = any (array(
      select ctid from public.content_reports where status <> 'open' and resolved_at < now() - interval '180 days' limit p_batch));
    get diagnostics n = row_count; v_reports := v_reports + n; exit when n < p_batch;
  end loop;
  -- Moderasiya ilə gizlədilmiş şərh 180 gün sonra silinir (sayğac dəyişmir: gizli şərh sayılmır).
  loop
    delete from public.feed_comments where ctid = any (array(
      select ctid from public.feed_comments where hidden_at is not null and hidden_at < now() - interval '180 days' limit p_batch));
    get diagnostics n = row_count; v_hidden := v_hidden + n; exit when n < p_batch;
  end loop;
  delete from public.username_holds where until <= now();
  get diagnostics v_holds = row_count;
  delete from public.username_released where until <= now();
  get diagnostics v_released = row_count;
  -- Yetim avatarlar yalnız sayılır (fayl Storage API ilə silinir: Edge).
  v_orphans := jsonb_array_length(public.avatar_orphans(1000)->'paths');

  return jsonb_build_object('abandoned', v_abandoned, 'question_views', v_views, 'live_events', v_events, 'live_chat', v_chat,
                            'audit_events', v_audit, 'rate_hits', v_rate,
                            'friendships_declined', v_declined, 'friendships_pending', v_pending, 'notifications', v_notif,
                            'content_reports', v_reports, 'hidden_comments', v_hidden, 'username_holds', v_holds,
                            'username_released', v_released, 'avatar_orphans', v_orphans);
end $$;

-- ============ 9. İcazələr ============
do $$
declare f text;
begin
  foreach f in array array[
    'public._user_rate_keys(uuid)', 'public._username_release(uuid)', 'public._username_check(text,uuid)', 'public._profile_before_delete()',
    'public._report_counts(uuid)', 'public._auto_hide(text,uuid,bigint)', 'public.content_report(uuid,text,bigint,text,text)',
    'public.admin_moderation_list(uuid,text,bigint)', 'public.admin_moderation_act(uuid,bigint,text)',
    'public.feed_list(uuid,bigint)', 'public.feed_comments(uuid,bigint,bigint)', 'public.notifications_list(uuid,bigint)',
    'public.feed_like(uuid,bigint,boolean)', 'public.feed_comment_add(uuid,bigint,text,uuid)',
    'public._delete_social(uuid)', 'public.prepare_account_deletion(uuid)', 'public.export_my_data(uuid)',
    'public.avatar_orphans(int)', 'public.maintenance_cleanup(int)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
