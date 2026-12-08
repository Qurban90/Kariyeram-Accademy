-- Dalğa 3, S1 "Profil və ayarlar" (docs/vault/CONTRACTS-WAVE-3.md, bölmə 1.1, 1.2, 1.3, 2.2, 5.3 "T9").
-- Profil sütunları (istifadəçi adı, avatar, məxfilik, bildiriş ayarları), username_holds, moderation_terms, avatars bucket-i,
-- ortaq köməkçilər və ayar RPC-ləri. Qərarlar: Q4 (defolt açıq), H4 (ixtiyari parol, ADR 0012), D-08 (ID və ad).
--
-- Canlı bazada təhlükəsizdir: yalnız əlavə (sütun silinmir, ad və tip dəyişmir; mövcud funksiya dəyişmir).
-- Hər ifadənin kilid və yenidən yazma xərci yanında yazılıb (PostgreSQL 15+, Supabase). Faylı təkrar tətbiq etmək
-- zərərsizdir (if not exists / create or replace / məhdudiyyət adı ilə yoxlama); DB testi 19 bunu yoxlayır.
--
-- Bu dilimdə YOX (S3-də, öz cədvəlləri ilə birlikdə): _blocked, _friends, _relation, _card. Onlar friendships və
-- user_blocks cədvəllərinə istinad edir; həmin cədvəllər S3 migrasiyasında yaranır.

-- ============ 1. Sxem ============
-- lock_timeout: uzun tranzaksiya profiles-i tutubsa ALTER növbədə gözləyib arxasındakı oxuları dayandırmasın; 5 s sonra
-- xəta ilə dayanır və fayl təkrar işə salına bilir (səbəb və `set`/`reset` seçimi: 20261208000001-in şərhi).
set lock_timeout = '5s';

-- Hamısı: ACCESS EXCLUSIVE qısa an, yalnız metadata. NULL-lu sütunlar və sabit defoltlu NOT NULL sütunlar (PG11+ "fast
-- default") cədvəli yenidən yazmır, sətir sayından asılı deyil. Mövcud profillər: is_private = false, show_in_feed = true,
-- notify = defolt obyekt (Q4: pilot hesabları dərhal görünəndir). show_on_board (lövhə razılığı) toxunulmur.
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists username_changed_at timestamptz;
alter table public.profiles add column if not exists avatar_path text;
alter table public.profiles add column if not exists is_private boolean not null default false;
alter table public.profiles add column if not exists show_in_feed boolean not null default true;
alter table public.profiles add column if not exists notify jsonb not null
  default '{"likes":true,"comments":true,"friend_requests":true,"streak_reminder":true,"reminder_hour":20}'::jsonb;

-- Check məhdudiyyətləri iki addımda: `not valid` (ACCESS EXCLUSIVE qısa an, cədvəl oxunmur), sonra `validate`
-- (SHARE UPDATE EXCLUSIVE: oxu və yazını bloklamır; cədvəli bir dəfə oxuyur, pilotda onlarla sətir). Postgres-də
-- `add constraint if not exists` yoxdur: ad ilə yoxlanır (təkrar tətbiq).
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_username_format') then
    alter table public.profiles add constraint profiles_username_format check (
      username ~ '^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$' and username ~ '[a-z]' and username !~ '[._]{2}') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_avatar_path_format') then
    alter table public.profiles add constraint profiles_avatar_path_format check (
      avatar_path ~ '^a/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_notify_object') then
    alter table public.profiles add constraint profiles_notify_object check (jsonb_typeof(notify) = 'object') not valid;
  end if;
end $$;
alter table public.profiles validate constraint profiles_username_format;
alter table public.profiles validate constraint profiles_avatar_path_format;
alter table public.profiles validate constraint profiles_notify_object;

-- SHARE kilidi: indeks qurulana qədər profiles-ə yazı gözləyir (oxu yox). Migrasiya anında bütün username-lər NULL-dur,
-- qismən indeks boşdur; qurulma cədvəlin bir dəfə oxunmasıdır (millisaniyələr). CONCURRENTLY tranzaksiyada işləmir.
-- citext yoxdur (kontrakt 0.6): ad kiçik hərflə saxlanır (check), unikallıq adi indekslə.
create unique index if not exists profiles_username on public.profiles (username) where username is not null;

-- Yeni cədvəllər: boş yaranır, mövcud cədvələ kilid yoxdur (yalnız profiles-ə FK: SHARE ROW EXCLUSIVE qısa an).
-- Köhnə ad 30 gün başqasına verilmir (təqlidin qarşısı).
create table if not exists public.username_holds (
  username text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  until timestamptz not null
);
create index if not exists username_holds_user on public.username_holds (user_id);
create index if not exists username_holds_until on public.username_holds (until);

-- Şərh, ad və istifadəçi adı süzgəci. Məzmun repoya yazılmır: sahib SQL ilə doldurur (kontrakt 13.3).
create table if not exists public.moderation_terms (
  term text primary key check (term = lower(term) and length(term) between 2 and 40),
  added_by uuid null references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists moderation_terms_added_by on public.moderation_terms (added_by);

alter table public.username_holds enable row level security;
alter table public.moderation_terms enable row level security;
-- Siyasət yoxdur: klient (anon, authenticated) nə oxuya, nə yaza bilər; yalnız service_role (RPC).
revoke all on public.username_holds from anon, authenticated;
revoke all on public.moderation_terms from anon, authenticated;
grant select, insert, update, delete on public.username_holds, public.moderation_terms to service_role;

reset lock_timeout;

-- ============ 2. Storage: ictimai "avatars" bucket-i (kontrakt 1.3) ============
-- Ünvan ictimaidir (avatar ictimai kartın hissəsidir, Q4); storage.objects üçün klient siyasəti YOXDUR: siyahı və yazı
-- yalnız service_role (Edge `settings/avatar`). Yol `a/<uuid v4>.jpg` (istifadəçi ID-si yoxdur). Ölçü və tip həddi
-- Storage-in özündə də (256 KB, yalnız image/jpeg). DB testləri adi Postgres-dədir: storage sxemi yoxdursa atlanır.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatars', 'avatars', true, 262144, array['image/jpeg'])
    on conflict (id) do nothing;
  end if;
end $$;

-- ============ 3. Ortaq köməkçilər (kontrakt 2.2) ============

-- Lokaldan asılı olmayan kiçik hərf: C lokalında lower() yalnız ASCII-yə toxunur (Azərbaycan və kiril hərfləri qalır),
-- ICU isə İ-ni "i + nöqtə" edir. Əvvəl böyük hərflər əl ilə çevrilir, I/ı → i (süzgəc üçün eyni sayılır), sonra lower().
create or replace function public._fold(p text) returns text
language sql immutable as $$
  select lower(translate(p,
    'ƏÜÖĞİŞÇIıАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ',
    'əüöğişçiiабвгдеёжзийклмнопрстуфхцчшщъыьэюя'))
$$;

-- Sosial yazılarda aktor yoxlaması: no_profile / suspended / consent_required / null.
-- Cihaz yoxlaması (_guard) burada YOXDUR: tək cihaz qaydası sual bankını qoruyur, sosialı yox.
create or replace function public._actor_ok(p_user uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare pr public.profiles;
begin
  select * into pr from public.profiles where id = p_user;
  if not found then return 'no_profile'; end if;
  if pr.suspended_until is not null and pr.suspended_until > now() then return 'suspended'; end if;
  if not public._consented(p_user) then return 'consent_required'; end if;
  return null;
end $$;

-- İstifadəçi limiti: Dalğa 2-nin sayğacı (public_rate_take), açar sha256("<user>:<bucket>") (xam ID cədvələ düşmür).
-- Sayğaclar maintenance_cleanup ilə 2 gündən sonra silinir. p_max_keys böyük verilir: istifadəçi açarlarının sayı real
-- hesablarla məhduddur (girişsiz yaradıla bilmir); girişsiz IP seli istifadəçi yazılarını "capacity" ilə bağlamasın.
-- Rədd olunan cəhd də sayılır (public_rate_take qaydası). Limit funksiyası xəta versə: istisna (RPC uğursuz olur).
create or replace function public._user_rate(p_user uuid, p_bucket text, p_per_min int, p_per_day int) returns boolean
language sql volatile security definer set search_path = public, extensions as $$
  select coalesce((public.public_rate_take(encode(extensions.digest(p_user::text || ':' || p_bucket, 'sha256'), 'hex'),
                                           p_per_min, p_per_day, 100000000)->>'ok')::boolean, false)
$$;

-- Paket nişanı: aktiv abunə. free_access (pulsuz mərhələ) nişan vermir (CONTRACTS Dalğa 2).
create or replace function public._premium(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.enrollments where student_id = p_user and access_until > now())
$$;

-- Mətn süzgəci: keçid və ya moderation_terms. Postgres-də söz sərhədi \y-dir (\b deyil).
create or replace function public._text_ok(p_text text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text := public._fold(coalesce(p_text, ''));
begin
  if p_text ~* '(https?://|www\.|t\.me/|\.(com|az|ru|net|org)\y)' then return 'link_not_allowed'; end if;
  if exists (select 1 from public.moderation_terms t where position(public._fold(t.term) in v) > 0) then return 'content_blocked'; end if;
  return null;
end $$;

-- İstifadəçi adı: format (profiles_username_format ilə eyni), qadağan siyahı və alt sətirlər, moderation_terms,
-- başqasının 30 günlük saxlaması. p_user: öz saxlanılan adını geri almaq olar. Klientdəki siyahı: apps/app/src/lib/username.ts.
create or replace function public._username_check(p text, p_user uuid default null) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if p is null or p !~ '^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$' or p !~ '[a-z]' or p ~ '[._]{2}' then return 'bad_username'; end if;
  if p = any (array['admin', 'administrator', 'karyeram', 'accademy', 'academy', 'support', 'destek', 'moderator', 'staff',
                    'muellim', 'teacher', 'official', 'resmi', 'help', 'system', 'root', 'api', 'www', 'info', 'me', 'settings',
                    'profile', 'feed', 'null', 'undefined'])
     or p ~ '(karyeram|admin|moderator|support)' then
    return 'username_reserved';
  end if;
  if exists (select 1 from public.moderation_terms t where position(public._fold(t.term) in p) > 0) then return 'username_reserved'; end if;
  if exists (select 1 from public.username_holds h where h.username = p and h.until > now() and h.user_id is distinct from p_user) then
    return 'username_reserved';
  end if;
  return null;
end $$;

-- ============ 4. Ayar RPC-ləri (kontrakt 2.3, 5.3 "T9") ============

-- Settings (avatar_path Edge-də avatar_url-a çevrilir, klient yolu görmür).
create or replace function public._settings_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'no', pr.student_no, 'display_name', pr.display_name, 'username', pr.username,
    'username_next_change_at', case when pr.username_changed_at > now() - interval '14 days' then pr.username_changed_at + interval '14 days' end,
    'avatar_path', pr.avatar_path, 'is_private', pr.is_private, 'show_in_feed', pr.show_in_feed, 'show_on_board', pr.show_on_board,
    'notify', pr.notify, 'premium', public._premium(pr.id), 'role', pr.role)
  from public.profiles pr where pr.id = p_user
$$;

create or replace function public.settings_get(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('error', 'no_profile'); end if;
  return public._settings_json(p_user);
end $$;

-- Ad və istifadəçi adı. Yalnız verilən sahə dəyişir; eyni dəyər dəyişiklik deyil (limit sayılmır).
-- İstifadəçi adı: ilk təyin limitsizdir; sonra hər təyin 14 gündə bir (username_changed_at). Silmə həmişə mümkündür,
-- amma tarixi yeniləyir: "sil + yenisini qoy" 14 günlük limitdən yan keçə bilmir. Köhnə ad 30 gün username_holds-dadır.
-- Atomiklik: hər iki sahə əvvəlcə yoxlanır, sonra bir blokda yazılır; unikal pozuntu (paralel eyni ad) bütün bloku geri
-- qaytarır → username_taken.
create or replace function public.settings_profile(p_user uuid, p_display_name text, p_set_username boolean, p_username text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pr public.profiles; v_err text; v_name text; v_u text; v_name_change boolean := false; v_u_change boolean := false;
begin
  v_err := public._actor_ok(p_user);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into pr from public.profiles where id = p_user for update;

  if p_display_name is not null then
    v_name := trim(p_display_name);
    if length(v_name) not between 2 and 80 then return jsonb_build_object('error', 'bad_displayName'); end if;
    v_name_change := v_name is distinct from pr.display_name;
    if v_name_change then
      -- Rəsmi hesabı xatırladan söz yalnız müəllim və adminə icazəlidir (server role nişanı ilə birlikdə təqlidə qarşı).
      if not public.is_staff(p_user) and public._fold(v_name) ~ '(karyeram|admin|moderator)' then
        return jsonb_build_object('error', 'name_reserved');
      end if;
      -- Ad sahəsində keçid də "qaydalara uyğun olmayan ifadə" sayılır (link_not_allowed mətni şərhə aiddir).
      if public._text_ok(v_name) is not null then return jsonb_build_object('error', 'content_blocked'); end if;
    end if;
  end if;

  if coalesce(p_set_username, false) then
    v_u := nullif(lower(trim(coalesce(p_username, ''))), '');
    v_u_change := v_u is distinct from pr.username;
    if v_u_change and v_u is not null then
      v_err := public._username_check(v_u, p_user);
      if v_err is not null then return jsonb_build_object('error', v_err); end if;
      if pr.username_changed_at is not null and pr.username_changed_at > now() - interval '14 days' then
        return jsonb_build_object('error', 'username_cooldown');
      end if;
      if exists (select 1 from public.profiles where username = v_u and id <> p_user) then
        return jsonb_build_object('error', 'username_taken');
      end if;
    end if;
  end if;

  -- Ad dəyişməsi limiti: dəqiqədə 3, gündə 5 (yalnız həqiqi dəyişmə; validasiya rəddi sayılmır).
  if v_name_change and not public._user_rate(p_user, 'name', 3, 5) then return jsonb_build_object('error', 'rate_limited'); end if;

  begin
    if v_u_change then
      if pr.username is not null then
        insert into public.username_holds (username, user_id, until) values (pr.username, p_user, now() + interval '30 days')
        on conflict (username) do update set user_id = excluded.user_id, until = excluded.until;
      end if;
      if v_u is not null then delete from public.username_holds where username = v_u and user_id = p_user; end if;
      update public.profiles set username = v_u, username_changed_at = now() where id = p_user;
    end if;
    if v_name_change then update public.profiles set display_name = v_name where id = p_user; end if;
  exception when unique_violation then
    return jsonb_build_object('error', 'username_taken');
  end;
  return public._settings_json(p_user);
end $$;

-- Məxfilik: null = dəyişmə.
create or replace function public.settings_privacy(p_user uuid, p_is_private boolean, p_show_in_feed boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user);
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  update public.profiles set is_private = coalesce(p_is_private, is_private), show_in_feed = coalesce(p_show_in_feed, show_in_feed)
   where id = p_user;
  return public._settings_json(p_user);
end $$;

-- Bildiriş ayarları: yalnız məlum açarlar, tiplər yoxlanır, mövcud obyektlə birləşdirilir. null dəyər = dəyişmə.
-- Naməlum açar atılır (səssiz); məlum açarda yanlış tip → bad_notify (heç nə yazılmır).
create or replace function public.settings_notify(p_user uuid, p_notify jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb := '{}'::jsonb; k text; h jsonb;
begin
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('error', 'no_profile'); end if;
  if p_notify is null or jsonb_typeof(p_notify) <> 'object' then return jsonb_build_object('error', 'bad_notify'); end if;
  foreach k in array array['likes', 'comments', 'friend_requests', 'streak_reminder'] loop
    if p_notify ? k and jsonb_typeof(p_notify->k) <> 'null' then
      if jsonb_typeof(p_notify->k) <> 'boolean' then return jsonb_build_object('error', 'bad_notify'); end if;
      v := v || jsonb_build_object(k, p_notify->k);
    end if;
  end loop;
  h := p_notify->'reminder_hour';
  if h is not null and jsonb_typeof(h) <> 'null' then
    if jsonb_typeof(h) <> 'number' or (h::text)::numeric <> trunc((h::text)::numeric) or (h::text)::numeric not between 0 and 23 then
      return jsonb_build_object('error', 'bad_notify');
    end if;
    v := v || jsonb_build_object('reminder_hour', (h::text)::int);
  end if;
  update public.profiles set notify = notify || v where id = p_user;
  return public._settings_json(p_user);
end $$;

-- Avatar: Edge faylı serverdə yoxlayıb (EXIF atılır) a/<uuid>.jpg kimi yükləyəndən SONRA çağırılır.
-- Köhnə yolu qaytarır: Edge köhnə faylı silir. Rədd olunsa (limit, dayandırma) Edge yeni yüklənmiş faylı silir.
-- Limit: dəqiqədə 2, gündə 10.
create or replace function public.set_avatar(p_user uuid, p_path text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); v_old text;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if p_path is null or p_path !~ '^a/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
    return jsonb_build_object('error', 'bad_path');
  end if;
  if not public._user_rate(p_user, 'avatar', 2, 10) then return jsonb_build_object('error', 'rate_limited'); end if;
  select avatar_path into v_old from public.profiles where id = p_user for update;
  update public.profiles set avatar_path = p_path where id = p_user;
  return jsonb_build_object('avatar_path', p_path, 'old_path', v_old);
end $$;

-- Avatarı silmək: idempotent (limit yoxdur: klient onu təkrar edə bilər). Köhnə yolu qaytarır (Edge faylı silir).
create or replace function public.clear_avatar(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); v_old text;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select avatar_path into v_old from public.profiles where id = p_user for update;
  if v_old is not null then update public.profiles set avatar_path = null where id = p_user; end if;
  return jsonb_build_object('old_path', v_old);
end $$;

-- Hesab təhlükəsizliyi: parol var/yox (heşin özü heç vaxt qaytarılmır), e-poçt və telefon maskalı.
-- OTP ilə yaranmış istifadəçidə encrypted_password boş sətir və ya NULL-dur.
create or replace function public.account_security(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare v jsonb;
begin
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('error', 'no_profile'); end if;
  select jsonb_build_object('has_password', coalesce(u.encrypted_password, '') <> '',
                            'email', public._mask_email(u.email), 'phone', public._mask_phone(u.phone))
    into v from auth.users u where u.id = p_user;
  return coalesce(v, jsonb_build_object('has_password', false, 'email', null, 'phone', null));
end $$;

-- ============ 5. İcazələr: hamısı yalnız service_role (Edge funksiya) ============
do $$
declare f text;
begin
  foreach f in array array[
    'public._fold(text)', 'public._actor_ok(uuid)', 'public._user_rate(uuid,text,integer,integer)', 'public._premium(uuid)',
    'public._text_ok(text)', 'public._username_check(text,uuid)', 'public._settings_json(uuid)', 'public.settings_get(uuid)',
    'public.settings_profile(uuid,text,boolean,text)', 'public.settings_privacy(uuid,boolean,boolean)',
    'public.settings_notify(uuid,jsonb)', 'public.set_avatar(uuid,text)', 'public.clear_avatar(uuid)', 'public.account_security(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
