-- Son təhlükəsizlik rəyinin düzəlişləri (2026-12-08, hesab silmə ssenarisi və hücum halları lokal PG17-də icra olunub).
-- Forward-only: …01–…07 dəyişmir, funksiyalar `create or replace` ilə yenilənir (mətn ən son versiyadan köçürülüb,
-- dəyişən yerlər "Son rəy" şərhi ilədir):
--   _reserved_joined, _display_name_check                 ← 20261209000007_review_s3s4.sql
--   _username_check, _username_release, _profile_before_delete, prepare_account_deletion, export_my_data
--                                                          ← 20261209000006_moderation_lifecycle.sql
--   _text_ok                                               ← 20261209000007_review_s3s4.sql
--   live_webhook_event                                     ← 20261104000007_bugfixes.sql
-- 1 Ad: təmiz kiril yazılış ("Модератор", "админ", "карьерам") fonetik transliterasiya ilə də yoxlanır + kiril rol sözləri.
-- 2 Silmə: istifadəçi HAQQINDA audit sətirlərində sərbəst mətn (reason, context, device …) markerlə əvəz olunur, başqa
--   sətirlərdə detail.by = silinən → null; live_events.payload.identity silinir (gecikmiş webhook da yazmır); istifadəçi adı
--   sha256 yox, server sirri ilə HMAC (private.perm_secret, variant qarışdırmasının sirri) kimi 30 gün saxlanır.
-- 3 Şikayətçinin qeydi (note) silinmədə təmizlənir (telefon ola bilər).
-- 4 Son admin yarışı: adminin silinməsi məsləhətçi kilidlə ardıcıllaşır və silinən admin dərhal tələbə olur.
-- 5 İxrac: srs_cards, question_reports, live_chat, username_holds; hər bölmə ən çox 2000 sətir (ən yenidən), truncated.
-- 6 Termin süzgəci: NFKD (birləşən işarələr atılır), ayırıcısız (qısa hissələr birləşir) və fonetik skelet.
-- 7 Keçid süzgəci struktur: istənilən host.tld, nöqtə variantları, "dot"/"nöqtə" sözü, qısaldıcı hostlar.
-- 8 Ad: rol sözləri skeletin söz sərhədlərində (Sadmin, Staffordov keçir); root/system/sistem/rəsmi/resmi/official.
-- Kilid: funksiyalar (cədvəl kilidi yox) + iki ifadə indeksi (aşağıda, dəyəri şərhdə). lock_timeout 5 s.

set lock_timeout = '5s';

-- ============ İndekslər (silmə zamanı hədəfli təmizlik) ============
-- audit_events: detail->>'by' (adminin əməlləri). CREATE INDEX SHARE kilidi: qurulana qədər audit yazıları gözləyir
-- (pilotda cədvəl kiçikdir, millisaniyələr/saniyələr; CONCURRENTLY tranzaksiyada işləmir). Qismən: yalnız 'by' olan sətirlər.
create index if not exists audit_events_by on public.audit_events ((detail->>'by')) where detail ? 'by';
-- live_events: 30 günlük webhook jurnalı (kiçik). Eyni kilid qaydası.
create index if not exists live_events_identity on public.live_events ((payload->>'identity'));

reset lock_timeout;

-- ============ 1, 8. Ad: fonetik transliterasiya və söz sərhədi ============

-- Kiril → latın, FONETİK (oxşar hərf xəritəsindən fərqli: р → r, в → v, н → n). Rus və Azərbaycan kirili, ь/ъ atılır.
-- Yalnız müqayisə üçündür. Əvvəl _fold (böyük hərf → kiçik), sonra translate.
create or replace function public._name_translit(p text) returns text
language sql immutable as $$
  select translate(public._fold(coalesce(p, '')),
    'абвгдеёжзийклмнопрстуфхцчшщыэюя' || 'әғҝөүһҹј' || 'ӘҒҜӨҮҺҸЈ' || 'іїєґў' || 'ІЇЄҐЎ' || 'ьъ',
    'abvgdeejziyklmnoprstufxscssieua' || 'eggouhcy' || 'eggouhcy' || 'iiegu' || 'iiegu')
$$;

-- Rol sözləri skeletin SÖZLƏRİNDƏ (yalançı müsbəti azaldır: "Sadmin", "Staffordov" keçir). Skelet _reserved_skeleton
-- kimidir (oxşar hərf, Azərbaycan hərfi, leet, 1 = i/l, rn = m); sözlər iki dəstdir: xam sözlər və "≤ 3 hərfli hissə
-- qonşusu ilə birləşir" qaydası ilə birləşdirilmiş sözlər (k.a.r.y.e.r.a.m, "Sys tem", "Staff Az").
--   ön söz: söz rol sözü ilə başlayır (Adminov, Administrator) və ya ≥ 2 simvoldan sonra onunla bitir (Superadmin,
--           Bestteacher); ortada olan (Sadmin = s + admin) keçir.
--   tam söz: root, system, sistem(a), rəsmi/resmi, official, staff — yalnız sözün özü (Rəsmiyyə, Rootov, Staffordov keçir).
-- Uzun sözlər (karyeram, moderator, academy, official, administrator …) əlavə olaraq ayırıcısız yoxlanır (_reserved_joined).
create or replace function public._reserved_tokens(p text) returns boolean
language plpgsql immutable as $$
declare v text; w text; raw text[]; s text; i int; tok text;
        pre constant text := '(a+d+m+i+n+|m+o+d+e+r+a+t+o+r+|s+u+p+o+r+t+|d+e+s+t+e+k+|t+e+a+c+h+e+r+|m+u+e+l+i+m+|o+f+i+[cs]+i+a+l+|k+a+r+[iy]*e+r+a+m+|a+c+a+d+e+m+y+|a+k+a+d+e+m+i+|p+o+d+e+r+j+k+|u+c+i+t+e+l+|p+r+e+p+o+d+a+v+a+t+e+l+)';
        ex constant text := '^(s+t+a+f{2,}|r+o{2,}t+|s+y+s+t+e+m+|s+i+s+t+e+m+a*|r+e+s+m+i+|o+f+i+c+i+a+l+)$';
begin
  if p is null then return false; end if;
  v := translate(p, 'аеорсхукмнтвіјѕԁАВЕКМНОРСТХІЈЅαορνΑΒΕΖΗΙΚΜΝΟΡΤΥΧ', 'aeopcxykmhtbijsdabekmhopctxijsaopvabezhikmnoptyx');
  v := lower(translate(v, 'ƏəİıÖöÜüĞğŞşÇç', 'eeiioouuggsscc'));
  v := translate(v, '0345', 'oeas');
  foreach w in array array[translate(v, '1', 'i'), translate(v, '1', 'l')] loop
    raw := regexp_split_to_array(btrim(regexp_replace(w, '[^a-z0-9]+', ' ', 'g')), ' ');
    s := coalesce(raw[1], '');
    for i in 2..coalesce(array_length(raw, 1), 1) loop
      s := s || case when length(raw[i - 1]) <= 3 or length(raw[i]) <= 3 then '' else ' ' end || raw[i];
    end loop;
    foreach tok in array raw || regexp_split_to_array(s, ' ') loop
      tok := replace(tok, 'rn', 'm');
      if tok ~ ('^' || pre) or tok ~ ('^[a-z0-9]{2,}' || pre || '$') or tok ~ ex then return true; end if;
    end loop;
  end loop;
  return false;
end $$;

-- 20261209000007-dəki _reserved_joined + fonetik yazılışlar (kareram/karieram, administrator, podderjka, prepodavatel,
-- ofisial). Bütün ayırıcılar atılmış skeletdə (uzun sözlər "Kary eram" kimi iki ≥ 4 hərfli hissəyə bölünə bilir).
create or replace function public._reserved_joined(p text) returns boolean
language plpgsql immutable as $$
declare v text; w text;
begin
  if p is null then return false; end if;
  v := translate(p, 'аеорсхукмнтвіјѕԁАВЕКМНОРСТХІЈЅαορνΑΒΕΖΗΙΚΜΝΟΡΤΥΧ', 'aeopcxykmhtbijsdabekmhopctxijsaopvabezhikmnoptyx');
  v := lower(translate(v, 'ƏəİıÖöÜüĞğŞşÇç', 'eeiioouuggsscc'));
  v := translate(v, '0345', 'oeas');
  foreach w in array array[translate(v, '1', 'i'), translate(v, '1', 'l')] loop
    -- Son rəy: k+a+r+[iy]*e+r+a+m+ (kiril "карьерам" → kareram), administrator, podderjk, prepodavatel, ofisial.
    if replace(regexp_replace(w, '[^a-z]', '', 'g'), 'rn', 'm')
       ~ '(k+a+r+[iy]*e+r+a+m+|m+o+d+e+r+a+t+o+r+|a+c+a+d+e+m+y+|o+f+i+[cs]+i+a+l+|a+d+m+i+n+i+s+t+r+a+t+o+r+|p+o+d+e+r+j+k+|p+r+e+p+o+d+a+v+a+t+e+l+)' then
      return true;
    end if;
  end loop;
  return false;
end $$;

-- Rəsmi ad yoxlaması (yalnız müqayisə): oxşar hərf skeleti VƏ fonetik transliterasiya üzrə həm söz, həm ayırıcısız
-- yoxlama; üstəlik kiril rol sözləri (kiçik hərfli kiril sözlərdə; transliterasiyası latın siyahısında olmayan "рут" üçün də).
create or replace function public._reserved_name(p text) returns boolean
language plpgsql immutable as $$
declare t text := public._name_translit(p); tok text;
begin
  if p is null then return false; end if;
  if public._reserved_joined(p) or public._reserved_joined(t) or public._reserved_tokens(p) or public._reserved_tokens(t) then
    return true;
  end if;
  foreach tok in array regexp_split_to_array(btrim(regexp_replace(public._fold(p), '[^а-яё]+', ' ', 'g')), ' ') loop
    if tok ~ '^(админ|модератор|поддержк|учител|преподавател|официальн|карьерам|кариерам|карйерам|академи)'
       or tok ~ '^(рут|систем|система|сотрудник)$' then
      return true;
    end if;
  end loop;
  return false;
end $$;

-- 20261209000007-dəki _display_name_check: rəsmi söz yoxlaması _reserved_name ilə (sərbəst alt sətir "admin" yox:
-- "Sadmin Quliyev" keçir; uzun sözlər yenə ayırıcısız). Qalan sıra eynidir. settings_profile, accept_consents və
-- qeydiyyat trigger-i bu funksiyanı çağırır (onlar dəyişmir).
create or replace function public._display_name_check(p_user uuid, p_name text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text; v_scripts int;
begin
  if p_name is null then return 'bad_displayName'; end if;
  v := btrim(normalize(p_name, NFKC));
  if length(v) not between 2 and 80 or not public._name_allowed(v) then return 'bad_displayName'; end if;
  if not coalesce(public.is_staff(p_user), false) and public._reserved_name(v) then
    return 'name_reserved';
  end if;
  v_scripts := (v ~ '[A-Za-zƏəİıÖöÜüĞğŞşÇç]')::int + (v ~ '[ЁёА-Яа-я]')::int;
  if v_scripts > 1 then return 'name_mixed_script'; end if;
  if public._text_ok(v) is not null then return 'content_blocked'; end if;
  return null;
end $$;

-- ============ 2. İstifadəçi adının HMAC-ı ============

-- Silinmiş/köhnə istifadəçi adının izi: HMAC-SHA256(ad, server sirri). Sirr private.perm_secret-dir (20261120000001,
-- bazada təsadüfi yaradılıb, repoda yoxdur, klientə heç vaxt getmir). Sirri bilməyən lüğətlə adı geri ala bilmir.
create or replace function public._name_hash(p text) returns text
language sql stable security definer set search_path = public, extensions as $$
  select encode(extensions.hmac(p, (select s.secret from private.perm_secret s where s.id), 'sha256'), 'hex')
$$;

-- 20261209000006-dəki versiya, sha256 əvəzinə _name_hash.
create or replace function public._username_release(p_user uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  insert into public.username_released (name_hash, until)
  select public._name_hash(x.name), max(x.until) from (
    select p.username as name, now() + interval '30 days' as until from public.profiles p where p.id = p_user and p.username is not null
    union all
    select h.username, h.until from public.username_holds h where h.user_id = p_user and h.until > now()) x
  group by x.name
  on conflict (name_hash) do update set until = greatest(public.username_released.until, excluded.until);
end $$;

-- 20261209000006-dəki _username_check + HMAC + fonetik yazılışlar (kareram, podderjka, ucitel, prepodavatel, sistem).
create or replace function public._username_check(p text, p_user uuid default null) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if p is null or p !~ '^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$' or p !~ '[a-z]' or p ~ '[._]{2}' then return 'bad_username'; end if;
  if p = any (array['admin', 'administrator', 'karyeram', 'accademy', 'academy', 'support', 'destek', 'moderator', 'staff',
                    'muellim', 'teacher', 'official', 'resmi', 'help', 'system', 'sistem', 'sistema', 'root', 'api', 'www', 'info', 'me',
                    'settings', 'profile', 'feed', 'null', 'undefined'])
     or p ~ '(karyeram|admin|moderator|support|kar[iy]*e+ram|podderjk|ucitel|prepodavatel)' or public._reserved_skeleton(p) then
    return 'username_reserved';
  end if;
  if exists (select 1 from public.moderation_terms t where position(public._fold(t.term) in p) > 0) then return 'username_reserved'; end if;
  if exists (select 1 from public.username_holds h where h.username = p and h.until > now() and h.user_id is distinct from p_user) then
    return 'username_reserved';
  end if;
  if exists (select 1 from public.username_released r where r.name_hash = public._name_hash(p) and r.until > now()) then
    return 'username_reserved';
  end if;
  return null;
end $$;

-- ============ 2, 3. Silinən istifadəçinin şəxsi izləri ============

-- prepare_account_deletion-da (sosial silmədən ƏVVƏL) və profilin "before delete" trigger-ində (istənilən silmə yolu).
-- İdempotentdir. Ucuzdur: audit (student_id, kind, at) və audit_events_by, live_events_identity indeksləri.
--  * İstifadəçi HAQQINDA audit sətirləri: kind və tarix qalır (təhlükəsizlik izi), sərbəst mətn sahələri (admin səbəbi,
--    klient konteksti, cihaz ID-si, ad/mətn) '[silinib]' olur. student_id sonra FK ilə null olur.
--  * Başqa sətirlərdə istifadəçi aktor kimi (detail.by: silinən adminin əməlləri): null. Bununla account_deleted
--    markerindəki sha256(uuid) bazadakı heç bir sətirlə bağlana bilmir (UUID başqa yerdə qalmır, 32 testi skan edir).
--  * live_events.payload.identity (LiveKit webhook jurnalı, 30 gün): silinir.
--  * Şikayətçi olduğu şikayətlərin qeydi (note: telefon, ad ola bilər): null. Şikayət özü anonim qalır.
create or replace function public._scrub_identity(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare k constant text[] := array['reason', 'context', 'note', 'device', 'text', 'body', 'name', 'title', 'email', 'phone', 'username'];
begin
  update public.audit_events a
     set detail = (select jsonb_object_agg(e.key, case when e.key = any (k) and jsonb_typeof(e.value) = 'string'
                                                       then to_jsonb('[silinib]'::text) else e.value end)
                     from jsonb_each(a.detail) e)
   where a.student_id = p_user and a.detail ?| k;
  update public.audit_events a set detail = jsonb_set(a.detail, '{by}', 'null'::jsonb)
   where a.detail ? 'by' and a.detail->>'by' = p_user::text;
  update public.live_events set payload = payload - 'identity' where payload->>'identity' = p_user::text;
  update public.content_reports set note = null where reporter_id = p_user and note is not null;
end $$;

-- 20261209000006-dəki trigger + _scrub_identity (idarə panelindən və ya kaskadla silinəndə də).
create or replace function public._profile_before_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._scrub_identity(old.id);
  perform public._username_release(old.id);
  delete from public.live_chat where user_id = old.id;
  delete from public.public_rate_hits where key = any (public._user_rate_keys(old.id));
  return old;
end $$;

-- ============ 4. Son admin: kilid ============
-- Bütün "admin sayı" qərarları bu tranzaksiya kilidini tutur (hazırda: adminin hesab silməsi).
create or replace function public._admin_lock() returns void
language sql volatile security definer set search_path = public as $$
  select pg_advisory_xact_lock(hashtextextended('karyeram:admins', 0))
$$;

-- 20261209000006-dəki prepare_account_deletion (v2) + son rəy:
--  4) admin üçün kilid + yoxlama + dərhal tələbə rolu: paralel ikinci admin birincinin commit-indən sonra yoxlayır və onu
--     artıq admin görmür → last_admin. GoTrue silməsi sonra uğursuz olsa hesab tələbə kimi qalır (təkrar silmə işləyir).
--  2, 3) _scrub_identity sosial silmədən əvvəl (şikayət qeydi reporter_id ilə tapılır).
create or replace function public.prepare_account_deletion(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_role public.app_role; v_hash text := encode(extensions.digest(p_user::text, 'sha256'), 'hex'); v_avatar text; v_rooms jsonb;
begin
  select role, avatar_path into v_role, v_avatar from public.profiles where id = p_user;
  if not found then return jsonb_build_object('error', 'no_profile'); end if;
  if v_role = 'admin' then
    perform public._admin_lock();
    if not exists (select 1 from public.profiles where role = 'admin' and id <> p_user) then
      return jsonb_build_object('error', 'last_admin');
    end if;
    update public.profiles set role = 'student' where id = p_user;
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

-- 20261104000007-dəki live_webhook_event + identity yalnız mövcud profil üçün saxlanır (silinmiş istifadəçini LiveKit
-- otaqdan çıxaranda gələn gecikmiş participant_left onun UUID-sini jurnala yazmasın). Qalan məntiq eynidir.
create or replace function public.live_webhook_event(p_event_id text, p_kind text, p_room text, p_identity uuid, p_at timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_session uuid; v_ident uuid;
begin
  select id into v_session from public.live_sessions where livekit_room = p_room;
  select id into v_ident from public.profiles where id = p_identity;
  insert into public.live_events (event_id, session_id, kind, payload) values (p_event_id, v_session, p_kind, jsonb_build_object('identity', v_ident, 'at', p_at))
  on conflict (event_id) do nothing;
  if not found then return jsonb_build_object('duplicate', true); end if;
  if v_session is null then return jsonb_build_object('ignored', true); end if;
  if p_kind = 'participant_left' and p_identity is not null then
    update public.live_participants
    set left_at = p_at, total_seconds = total_seconds + greatest(0, extract(epoch from p_at - joined_at)::int)
    where session_id = v_session and user_id = p_identity and left_at is null and joined_at is not null
      and joined_at <= p_at; -- gecikmiş hadisə yenidən qoşulmanı ləğv etməməlidir
    update public.live_hands set resolved_at = p_at, resolution = 'lowered' where session_id = v_session and user_id = p_identity and resolved_at is null and raised_at <= p_at;
  elsif p_kind = 'room_finished' then
    update public.live_participants
    set left_at = p_at, total_seconds = total_seconds + greatest(0, extract(epoch from p_at - joined_at)::int)
    where session_id = v_session and left_at is null and joined_at is not null;
    update public.live_sessions set state = 'ended' where id = v_session and state = 'live';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ============ 5. İxrac v3 ============
-- 20261209000006-dəki export_my_data (v2) + srs_cards (sual id-si və FSRS vəziyyəti), question_reports (öz bildirişləri,
-- həll edən işçinin UUID-si yox), live_chat (öz mesajları), username_holds (öz köhnə adları). Sual mətni, variantlar və
-- cavab açarı heç bir bölmədə yoxdur (ADR-0003; v1-dən bəri qayda). Başqa istifadəçi yalnız nömrəsi ilə (UUID yox).
-- Həcm: hər massiv bölmə ən çox 2000 sətir, ən yenidən köhnəyə; kəsilən bölmələrin adları `truncated`-dadır.
create or replace function public.export_my_data(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cap constant int := 2000; r jsonb; k text; trunc text[] := '{}';
begin
  r := jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'suspension_reason' from public.profiles p where p.id = p_user),
    'stats', (select to_jsonb(s) - 'user_id' from public.user_stats s where s.user_id = p_user),
    'consents', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select to_jsonb(c) j, row_number() over (order by c.accepted_at desc, c.doc, c.version) rn from public.consents c
         where c.user_id = p_user order by c.accepted_at desc, c.doc, c.version limit cap + 1) z),
    'enrollments', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select to_jsonb(e) j, row_number() over (order by e.access_until desc, e.subject_id) rn from public.enrollments e
         where e.student_id = p_user order by e.access_until desc, e.subject_id limit cap + 1) z),
    'devices', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('device_id', d.device_id, 'active', d.active, 'claimed_at', d.claimed_at, 'last_seen', d.last_seen) j,
               row_number() over (order by d.claimed_at desc, d.device_id) rn from public.devices d
         where d.student_id = p_user order by d.claimed_at desc, d.device_id limit cap + 1) z),
    'tests', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('id', s.id, 'mode', s.mode, 'subject', s.subject_id, 'started_at', s.started_at, 'finished_at', s.finished_at, 'result', s.result) j,
               row_number() over (order by s.started_at desc, s.id) rn from public.test_sessions s
         where s.student_id = p_user order by s.started_at desc, s.id limit cap + 1) z),
    'diary', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('title', d.title, 'kind', d.kind, 'payload', d.payload, 'created_at', d.created_at) j,
               row_number() over (order by d.created_at desc, d.id) rn from public.diary_entries d
         where d.student_id = p_user order by d.created_at desc, d.id limit cap + 1) z),
    'live', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('session_id', lp.session_id, 'role', lp.role, 'joined_at', lp.joined_at, 'total_seconds', lp.total_seconds) j,
               row_number() over (order by lp.joined_at desc nulls last, lp.session_id) rn from public.live_participants lp
         where lp.user_id = p_user order by lp.joined_at desc nulls last, lp.session_id limit cap + 1) z),
    'milestones', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('id', e.id, 'kind', e.kind, 'scope', e.scope, 'level', e.level, 'payload', e.payload,
                 'backfill', e.backfill, 'like_count', e.like_count, 'comment_count', e.comment_count, 'hidden', e.hidden_at is not null,
                 'at', e.created_at) j, row_number() over (order by e.id desc) rn from public.feed_events e
         where e.user_id = p_user order by e.id desc limit cap + 1) z),
    'friends', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('no', o.student_no, 'state', f.state, 'direction', case when f.requested_by = p_user then 'sent' else 'received' end,
                 'created_at', f.created_at, 'responded_at', f.responded_at) j,
               row_number() over (order by f.created_at desc, o.student_no) rn
          from public.friendships f join public.profiles o on o.id = case when f.user_a = p_user then f.user_b else f.user_a end
         where (f.user_a = p_user or f.user_b = p_user) and not (f.state = 'declined' and f.requested_by = p_user)
         order by f.created_at desc, o.student_no limit cap + 1) z),
    'blocks', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('no', o.student_no, 'at', b.created_at) j, row_number() over (order by b.created_at desc, o.student_no) rn
          from public.user_blocks b join public.profiles o on o.id = b.blocked_id where b.blocker_id = p_user
         order by b.created_at desc, o.student_no limit cap + 1) z),
    'likes', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('event_id', l.event_id, 'at', l.created_at) j, row_number() over (order by l.created_at desc, l.event_id) rn
          from public.feed_likes l where l.user_id = p_user order by l.created_at desc, l.event_id limit cap + 1) z),
    'comments', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('id', c.id, 'event_id', c.event_id, 'body', c.body, 'hidden', c.hidden_at is not null, 'at', c.created_at) j,
               row_number() over (order by c.id desc) rn from public.feed_comments c where c.user_id = p_user order by c.id desc limit cap + 1) z),
    'reports_made', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('kind', r.target_kind, 'reason', r.reason, 'note', r.note, 'status', r.status, 'at', r.created_at) j,
               row_number() over (order by r.id desc) rn from public.content_reports r where r.reporter_id = p_user order by r.id desc limit cap + 1) z),
    'notifications', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('kind', n.kind, 'actor_no', a.student_no, 'event_id', n.event_id, 'count', n.count,
                 'created_at', n.created_at, 'read_at', n.read_at) j, row_number() over (order by n.id desc) rn
          from public.notifications n join public.profiles a on a.id = n.actor_id
         where n.user_id = p_user and n.created_at > now() - interval '90 days' order by n.id desc limit cap + 1) z),
    'konspekt_reads', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('item_id', r.item_id, 'title', i.title, 'first_at', r.first_at) j,
               row_number() over (order by r.first_at desc, r.item_id) rn
          from public.user_library_reads r join public.library_items i on i.id = r.item_id where r.user_id = p_user
         order by r.first_at desc, r.item_id limit cap + 1) z),
    -- Son rəy (5):
    'srs_cards', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('question_id', s.question_id, 'card', s.card, 'last_correct', s.last_correct, 'last_seen', s.last_seen) j,
               row_number() over (order by s.last_seen desc, s.question_id) rn from public.srs_cards s
         where s.student_id = p_user order by s.last_seen desc, s.question_id limit cap + 1) z),
    'question_reports', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('question_id', q.question_id, 'reason', q.reason, 'note', q.note, 'status', q.status,
                 'created_at', q.created_at, 'resolved_at', q.resolved_at) j,
               row_number() over (order by q.created_at desc, q.id) rn from public.question_reports q
         where q.student_id = p_user order by q.created_at desc, q.id limit cap + 1) z),
    'live_chat', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('session_id', c.session_id, 'body', c.body, 'created_at', c.created_at, 'deleted', c.deleted_at is not null) j,
               row_number() over (order by c.created_at desc, c.id desc) rn from public.live_chat c
         where c.user_id = p_user order by c.created_at desc, c.id desc limit cap + 1) z),
    'username_holds', (select coalesce(jsonb_agg(z.j order by z.rn), '[]') from (
        select jsonb_build_object('username', h.username, 'until', h.until) j, row_number() over (order by h.until desc, h.username) rn
          from public.username_holds h where h.user_id = p_user order by h.until desc, h.username limit cap + 1) z)
  );
  for k in select x from jsonb_object_keys(r) x order by x loop
    if jsonb_typeof(r->k) = 'array' and jsonb_array_length(r->k) > cap then
      r := jsonb_set(r, array[k], (r->k) - cap);
      trunc := trunc || k;
    end if;
  end loop;
  return r || jsonb_build_object('truncated', to_jsonb(trunc));
end $$;

-- ============ 6, 7. Mətn süzgəci ============

-- Termin müqayisəsi üçün NFKD skeleti: NFKC → görünməz birləşdiricilər atılır → NFKD → BÜTÜN birləşən işarələr atılır
-- (ö → o, "b" + U+0301 → b). Nəticə: "göt" termini "got" yazılışını da tutur (diakritiksiz yazılış bilərəkdən tutulur).
create or replace function public._text_nfkd(p text) returns text
language sql immutable as $$
  select regexp_replace(normalize(regexp_replace(normalize(coalesce(p, ''), NFKC), '[\u00AD\u034F\u180B-\u180F\u200B-\u200F\u2060-\u2064\uFE00-\uFE0F\uFEFF]', '', 'g'), NFKD),
                        '[\u0300-\u036F\u0483-\u0489\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]', '', 'g')
$$;

-- Ayırıcısız forma: hərf/rəqəm olmayan hər şey ayırıcıdır; qonşu hissələrdən biri ≤ 3 simvol olanda birləşir
-- ("q ə b d e m o", "q.ə.b", "qəb demo"), iki uzun söz ayrı qalır ("qəbul demokratiya": sərhəddən keçən termin yoxdur).
create or replace function public._text_compact(p text) returns text
language plpgsql immutable as $$
declare toks text[]; s text; i int;
begin
  toks := regexp_split_to_array(btrim(regexp_replace(coalesce(p, ''), '[^a-z0-9À-ʯͰ-ϿЀ-ԯ]+', ' ', 'g')), ' ');
  s := coalesce(toks[1], '');
  for i in 2..coalesce(array_length(toks, 1), 1) loop
    s := s || case when length(toks[i - 1]) <= 3 or length(toks[i]) <= 3 then '' else ' ' end || toks[i];
  end loop;
  return s;
end $$;

-- Keçid axtarışı üçün forma: NFKC, görünməz simvollar və birləşən işarələr atılır, kiçik hərf; nöqtə variantları
-- (。 ・ · • ‧ ∙ ⋅) → "."; mötərizəli nöqtə ([.] (.) {dot} [nöqtə]) → "."; "dot/nöqtə/noqte/nokta/точка" sözü yalnız
-- arxasınca tanış TLD gələndə (adi cümlədə "nöqtə" sözü keçid sayılmasın); iki tərəfi boşluqlu " . " → "."; sonda oxşar
-- kiril/yunan hərflər latına.
create or replace function public._link_form(p text) returns text
language sql immutable as $$
  select translate(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          translate(public._fold(regexp_replace(regexp_replace(normalize(coalesce(p, ''), NFKC), '[\u00AD\u034F\u180B-\u180F\u200B-\u200F\u2060-\u2064\uFE00-\uFE0F\uFEFF]', '', 'g'),
                                                '[\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]', '', 'g')),
                    '。・·•‧∙⋅', '.......'),
          '\s*[\[\(\{<]\s*(\.|dot|nöqtə|noqte|nokta|точка)\s*[\]\)\}>]\s*', '.', 'g'),
        '\s+(dot|nöqtə|noqte|nokta|точка)\s+(?=(com|net|org|az|ru|io|me|ly|info|xyz|biz|co|tk|us|uk|de|tr|ua|kz|online|site|store|app|gg|tv|cc|link|top|pro|club|live|shop|ml|ga|cf)([^a-z]|$))',
        '.', 'g'),
      '\s+\.\s+', '.', 'g'),
    'аеорсхукмнтвіјѕԁαορν', 'aeopcxykmhtbijsdaopv')
$$;

-- 20261209000007-dəki _text_ok + son rəy:
--  keçid: köhnə nümunələr (http, www, t.me/) + tanış qısaldıcı/messencer hostları + STRUKTUR qayda: ≥ 2 simvollu, ən az bir
--   latın hərfli host hissəsi, nöqtə, 2–24 latın hərfli TLD, arxasınca hərf/rəqəm yox (istənilən TLD: .io, .xyz,
--   .photography; e-poçt da tutulur). Host hissəsindən əvvəl hərf (istənilən əlifba) olmamalıdır: "Əla.Sabah" keçir.
--   "Sağ ol.Təbriklər", "saat 10.30", "100.5 bal", "A.Babayev" keçir; "Ok.Sabah" (nöqtədən sonra boşluq yoxdur) rədd olunur.
--  termin: (A) köhnə skelet; (B) NFKD + oxşar hərf + ayırıcısız forma; (C) fonetik transliterasiya (NFKD-dən əvvəl: й → y,
--   и + breve deyil) + NFKD + ayırıcısız.
create or replace function public._text_ok(p_text text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text := public._text_skeleton(p_text); l text := public._link_form(p_text);
        sep constant text := '[^a-z0-9À-ʯͰ-ϿЀ-ԯ]+';
        lk_from constant text := 'аеорсхукмнтвіјѕԁАВЕКМНОРСТХІЈЅαορνΑΒΕΖΗΙΚΜΝΟΡΤΥΧ';
        lk_to constant text := 'aeopcxykmhtbijsdabekmhopctxijsaopvabezhikmnoptyx';
        b text; c text;
begin
  if p_text ~* '(https?://|www\.|t\.me/)' or v ~* '(https?://|www\.|t\.me/)' or l ~ '(h\s*t\s*t\s*p\s*s?\s*:\s*/\s*/|www\s*\.)'
     or l ~ '(^|[^a-z0-9])(t\s*\.\s*(me|co)|wa\s*\.\s*(me|link)|x\s*\.\s*com|g\s*\.\s*co|j\s*\.\s*mp|bit\s*\.\s*ly|goo\s*\.\s*gl|cutt\s*\.\s*ly|is\s*\.\s*gd|ow\s*\.\s*ly|vk\s*\.\s*(cc|me|com)|clck\s*\.\s*ru|rb\s*\.\s*gy|discord\s*\.\s*gg|tinyurl|shorturl)([^a-z0-9]|$)'
     or l ~ '(^|[^a-z0-9À-\uFFFF-])([a-z0-9-]+[a-z][a-z0-9-]*|[a-z][a-z0-9-]+)\.[a-z]{2,24}([^a-z0-9À-\uFFFF]|$)' then
    return 'link_not_allowed';
  end if;
  b := public._text_compact(public._fold(translate(public._text_nfkd(p_text), lk_from, lk_to)));
  c := public._text_compact(public._text_nfkd(public._name_translit(normalize(coalesce(p_text, ''), NFKC))));
  if exists (select 1 from public.moderation_terms t
              where (length(public._text_skeleton(t.term)) > 0 and position(public._text_skeleton(t.term) in v) > 0)
                 or (length(regexp_replace(public._fold(translate(public._text_nfkd(t.term), lk_from, lk_to)), sep, '', 'g')) > 0
                     and position(regexp_replace(public._fold(translate(public._text_nfkd(t.term), lk_from, lk_to)), sep, '', 'g') in b) > 0)
                 or (length(regexp_replace(public._text_nfkd(public._name_translit(normalize(t.term, NFKC))), sep, '', 'g')) > 0
                     and position(regexp_replace(public._text_nfkd(public._name_translit(normalize(t.term, NFKC))), sep, '', 'g') in c) > 0)) then
    return 'content_blocked';
  end if;
  return null;
end $$;

-- ============ İcazələr ============
do $$
declare f text;
begin
  foreach f in array array[
    'public._name_translit(text)', 'public._reserved_tokens(text)', 'public._reserved_joined(text)', 'public._reserved_name(text)',
    'public._display_name_check(uuid,text)', 'public._name_hash(text)', 'public._username_release(uuid)', 'public._username_check(text,uuid)',
    'public._scrub_identity(uuid)', 'public._profile_before_delete()', 'public._admin_lock()', 'public.prepare_account_deletion(uuid)',
    'public.live_webhook_event(text,text,text,uuid,timestamptz)', 'public.export_my_data(uuid)',
    'public._text_nfkd(text)', 'public._text_compact(text)', 'public._link_form(text)', 'public._text_ok(text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
