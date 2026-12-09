-- S3–S4 müstəqil rəyinin düzəlişləri (2026-12-08). Forward-only: …03/…04/…05/…06 faylları dəyişmir, funksiyalar burada
-- `create or replace` ilə yenilənir (mətn ən son versiyadan köçürülüb, dəyişən yerlər "Rəy S3–S4" şərhi ilədir):
--   _block_cleanup                                        ← 20261209000005_feed.sql
--   _display_name_check, settings_profile, accept_consents, _on_auth_user_created ← 20261209000004_review_s1s2.sql
--   _text_ok                                              ← 20261209000001_social_profile.sql
--   feed_like, feed_comment_add, feed_list                ← 20261209000006_moderation_lifecycle.sql
--   profile_search, friend_request, _friends_count, friends_list ← 20261209000003_friends.sql
--   _user_rate_keys                                       ← 20261209000006_moderation_lifecycle.sql
-- I1 rədd edilmiş sorğu blok/blokdan çıxma ilə silinmir (30 günlük cooldown sıfırlanmır).
-- I2 ad: NFKC + İCAZƏ SİYAHISI (latın/Azərbaycan və əsas kiril hərfləri, boşluq, defis, apostrof, nöqtə); uzun rəsmi
--    sözlər bütün ayırıcılar atılmış skeletdə yoxlanır.
-- I3 şərh: idarə/format/bidi/sıfır enli simvollar rədd (bad_chars; sətir sonu olar, emoji ZWJ və VS16 yalnız emoji
--    yanında); keçid və termin süzgəci NFKC + oxşar hərf skeleti üzərində. Saxlanan mətn istifadəçinin yazdığıdır.
-- M1 eyni clientId başqa hadisə ilə → bad_clientId. M2 like/şərh ilə blok arasında yarış: cüt kilidi (_pair_lock).
-- M3 dayandırılmış istifadəçi axtarışda yoxdur (dost və özü istisna), yeni dostluq sorğusu ala bilmir (not_found).
-- M4 ad yoxlaması cəhdləri limitlidir (name_try: dəqiqədə 10, gündə 50). M5 razılıq yoxlaması dəstlə (_consented_ids).
-- Kilid: yalnız `create or replace function` (cədvəl kilidi və yenidən yazma yoxdur).

-- ============ I1. Blok təmizliyi rədd edilmiş sorğunu saxlayır ============
create or replace function public._block_cleanup(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Rəy S3–S4 (I1): 'declined' sətri (və responded_at) qalır, yoxsa blok + blokdan çıxma 30 günlük cooldown-u sıfırlayırdı.
  delete from public.friendships where user_a = least(p_a, p_b) and user_b = greatest(p_a, p_b) and state <> 'declined';
  delete from public.feed_likes l using public.feed_events e
   where e.id = l.event_id and ((l.user_id = p_a and e.user_id = p_b) or (l.user_id = p_b and e.user_id = p_a));
  delete from public.feed_comments c using public.feed_events e
   where e.id = c.event_id and ((c.user_id = p_a and e.user_id = p_b) or (c.user_id = p_b and e.user_id = p_a));
  delete from public.notifications where (user_id = p_a and actor_id = p_b) or (user_id = p_b and actor_id = p_a);
end $$;

-- ============ I2. Ad: NFKC + icazə siyahısı ============

-- İcazə verilən simvollar (NFKC-dən sonra): latın hərfləri və Azərbaycan hərfləri, əsas kiril hərfləri (А–я, Ё, ё),
-- rəqəmlər, boşluq, defis, apostrof (' və ’), nöqtə. Emoji, digər əlifbalar, görünməz/idarə simvolları yoxdur.
-- Hərflə başlayır, ən az 2 hərf. Rəqəmlər qalır (mövcud adlar, "Tələbə 8"): leet formaları (adm1n, k4ryeram) skelet
-- yoxlaması 0/1/3/4/5 → o/i,l/e/a/s ilə tutur.
create or replace function public._name_allowed(p text) returns boolean
language sql immutable as $$
  select coalesce(p ~ '^[A-Za-zƏəİıÖöÜüĞğŞşÇçЁёА-Яа-я][A-Za-zƏəİıÖöÜüĞğŞşÇçЁёА-Яа-я0-9 ''’.-]*$'
                  and length(regexp_replace(p, '[^A-Za-zƏəİıÖöÜüĞğŞşÇçЁёА-Яа-я]', '', 'g')) >= 2, false)
$$;

-- Uzun (≥ 8 hərf) rəsmi sözlər iki ≥ 4 hərfli hissəyə bölünə bilir ("Kary eram"): onlar bütün ayırıcılar atılmış
-- skeletdə yoxlanır. Qısa sözlər (admin, support, teacher …) üçün _reserved_skeleton-un "≤ 3 hərfli hissə birləşir"
-- qaydası hər bölünməni tutur; onları ayırıcısız skeletdə yoxlamaq "Murad Minayev" kimi adları rədd edərdi.
create or replace function public._reserved_joined(p text) returns boolean
language plpgsql immutable as $$
declare v text; w text;
begin
  if p is null then return false; end if;
  v := translate(p, 'аеорсхукмнтвіјѕԁАВЕКМНОРСТХІЈЅαορνΑΒΕΖΗΙΚΜΝΟΡΤΥΧ', 'aeopcxykmhtbijsdabekmhopctxijsaopvabezhikmnoptyx');
  v := lower(translate(v, 'ƏəİıÖöÜüĞğŞşÇç', 'eeiioouuggsscc'));
  v := translate(v, '0345', 'oeas');
  foreach w in array array[translate(v, '1', 'i'), translate(v, '1', 'l')] loop
    if replace(regexp_replace(w, '[^a-z]', '', 'g'), 'rn', 'm') ~ '(k+a+r+i*y+e+r+a+m+|m+o+d+e+r+a+t+o+r+|a+c+a+d+e+m+y+|o+f+i+c+i+a+l+)' then
      return true;
    end if;
  end loop;
  return false;
end $$;

-- Adın yoxlanması (20261209000004 əsasında). Giriş NFKC ilə normallaşdırılır (tam enli və riyazi qalın hərflər adi
-- hərfə çevrilir, sonra yoxlanır); çağıran normallaşdırılmış adı saxlayır. Kodlar: bad_displayName (uzunluq və ya icazə
-- siyahısından kənar simvol), name_reserved, name_mixed_script, content_blocked.
create or replace function public._display_name_check(p_user uuid, p_name text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text; v_scripts int;
begin
  if p_name is null then return 'bad_displayName'; end if;
  v := btrim(normalize(p_name, NFKC));
  if length(v) not between 2 and 80 or not public._name_allowed(v) then return 'bad_displayName'; end if;
  if not coalesce(public.is_staff(p_user), false)
     and (public._fold(v) ~ '(karyeram|admin|moderator)' or public._reserved_skeleton(v) or public._reserved_joined(v)) then
    return 'name_reserved';
  end if;
  v_scripts := (v ~ '[A-Za-zƏəİıÖöÜüĞğŞşÇç]')::int + (v ~ '[ЁёА-Яа-я]')::int;
  if v_scripts > 1 then return 'name_mixed_script'; end if;
  if public._text_ok(v) is not null then return 'content_blocked'; end if;
  return null;
end $$;

-- 20261209000004-dəki settings_profile + NFKC (saxlanan ad normallaşdırılmışdır) + ad yoxlaması cəhd limiti (M4).
create or replace function public.settings_profile(p_user uuid, p_display_name text, p_set_username boolean, p_username text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pr public.profiles; v_err text; v_name text; v_u text; v_name_change boolean := false; v_u_change boolean := false;
begin
  v_err := public._actor_ok(p_user);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into pr from public.profiles where id = p_user for update;

  if p_display_name is not null then
    -- Rəy S3–S4 (I2): NFKC normallaşdırma; saxlanan ad normallaşdırılmış formadır.
    v_name := btrim(normalize(p_display_name, NFKC));
    if length(v_name) not between 2 and 80 then return jsonb_build_object('error', 'bad_displayName'); end if;
    v_name_change := v_name is distinct from pr.display_name;
    if v_name_change then
      -- Rəy S3–S4 (M4): hər yoxlama cəhdi limitlidir (gizli moderation_terms siyahısı sınaqla açılmasın).
      if not public._user_rate(p_user, 'name_try', 10, 50) then return jsonb_build_object('error', 'rate_limited'); end if;
      v_err := public._display_name_check(p_user, v_name);
      if v_err is not null then return jsonb_build_object('error', v_err); end if;
    end if;
  end if;

  if coalesce(p_set_username, false) then
    v_u := nullif(lower(trim(coalesce(p_username, ''))), '');
    v_u_change := v_u is distinct from pr.username;
    if v_u_change and v_u is not null then
      if not public._user_rate(p_user, 'uname', 10, 50) then return jsonb_build_object('error', 'rate_limited'); end if;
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

  -- Ad dəyişməsi limiti: dəqiqədə 3, gündə 5 (yalnız həqiqi dəyişmə).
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

-- 20261209000004-dəki accept_consents + NFKC + cəhd limiti (M4; yalnız ad dəyişəndə).
create or replace function public.accept_consents(p_user uuid, p_docs text[], p_display_name text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d text; v_err text; v_name text;
begin
  if p_display_name is not null then
    v_name := btrim(normalize(p_display_name, NFKC));
    if v_name is distinct from (select display_name from public.profiles where id = p_user) then
      if not public._user_rate(p_user, 'name_try', 10, 50) then return jsonb_build_object('error', 'rate_limited'); end if;
      v_err := public._display_name_check(p_user, v_name);
      if v_err = 'bad_displayName' then return jsonb_build_object('error', 'bad_name'); end if;
      if v_err is not null then return jsonb_build_object('error', v_err); end if;
      update public.profiles set display_name = v_name where id = p_user;
    end if;
  end if;
  foreach d in array p_docs loop
    if public._current_version(d) is null then return jsonb_build_object('error', 'unknown_doc'); end if;
    insert into public.consents (user_id, doc, version) values (p_user, d, public._current_version(d))
    on conflict (user_id, doc, version) do update set revoked_at = null, accepted_at = now();
  end loop;
  if public._consented(p_user) then
    update public.profiles set onboarded_at = coalesce(onboarded_at, now()) where id = p_user;
  end if;
  return jsonb_build_object('onboarded', public._consented(p_user));
end $$;

-- 20261209000004-dəki qeydiyyat trigger-i + NFKC (uyğunsuz ad saxlanmır: "Tələbə N").
create or replace function public._on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text := left(btrim(normalize(coalesce(new.raw_user_meta_data ->> 'display_name', ''), NFKC)), 80);
begin
  if v <> '' and public._display_name_check(null, v) is not null then v := ''; end if;
  insert into public.profiles (id, display_name)
  values (new.id, v)
  on conflict (id) do nothing;
  return new;
end $$;

-- ============ I3. Şərh mətni: simvollar və skelet üzərində süzgəc ============

-- Şərhdə qadağan simvollar: Cc (sətir sonu \n, \r istisna), Cf (soft hyphen, ərəb format, ZWSP, ZWNJ, LRM/RLM, bidi
-- embed/override/isolate, word joiner, BOM), sətir/abzas ayırıcıları, variant seçiciləri (VS1–15, Monqol FVS, Khmer
-- inherent, VS17–256), CGJ, Hangul doldurucuları, şəxsi istifadə, teq simvolları, qeyri-simvollar. ZWJ (U+200D) yalnız
-- iki emoji arasında, VS16 (U+FE0F) yalnız emoji/simvol və ya klaviş (#, *, rəqəm) arxasında.
create or replace function public._comment_bad_chars(p text) returns boolean
language sql immutable as $$
  select coalesce(
    p ~ '[\u0001-\u0009\u000B\u000C\u000E-\u001F\u007F-\u009F­͏؀-؅؜۝܏ᅟᅠ឴឵᠋-᠏​‌‎‏ -‮⁠-⁤⁦-⁯ㅤ︀-︎﻿ﾠ￹-￻-﷐-﷯￾￿\U000E0000-\U000E007F\U000E0100-\U000E01EF\U000F0000-\U0010FFFF]'
    or p ~ '(^|[^©®‼-⯿〰〽㊗㊙\U0001F000-\U0001FAFF️])‍'
    or p ~ '‍($|[^©®‼-⯿〰〽㊗㊙\U0001F000-\U0001FAFF])'
    or p ~ '(^|[^#*0-9©®‼-⯿〰〽㊗㊙\U0001F000-\U0001FAFF])️', false)
$$;

-- Süzgəc skeleti (yalnız müqayisə üçün): NFKC → görünməz birləşdiricilər atılır → kiril/yunan oxşar hərflər latına →
-- kiçik hərf (_fold). Azərbaycan hərfləri dəyişmir (termin "göt" mətndəki "got"-a uyğun gəlməsin).
create or replace function public._text_skeleton(p text) returns text
language sql immutable as $$
  select public._fold(translate(regexp_replace(normalize(coalesce(p, ''), NFKC), '[­͏᠋-᠏​-‏⁠-⁤︀-️﻿]', '', 'g'),
    'аеорсхукмнтвіјѕԁАВЕКМНОРСТХІЈЅαορνΑΒΕΖΗΙΚΜΝΟΡΤΥΧ', 'aeopcxykmhtbijsdabekmhopctxijsaopvabezhikmnoptyx'))
$$;

-- 20261209000001-dəki _text_ok + skelet: keçid (hтtps://x.cоm) və termin (oxşar hərf, NFKC) skeletdə yoxlanır.
create or replace function public._text_ok(p_text text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text := public._text_skeleton(p_text);
begin
  if p_text ~* '(https?://|www\.|t\.me/|\.(com|az|ru|net|org)\y)' or v ~* '(https?://|www\.|t\.me/|\.(com|az|ru|net|org)\y)' then
    return 'link_not_allowed';
  end if;
  if exists (select 1 from public.moderation_terms t where position(public._text_skeleton(t.term) in v) > 0) then return 'content_blocked'; end if;
  return null;
end $$;

-- 20261209000006-dəki feed_comment_add + I3 (bad_chars), M1 (eyni clientId başqa hadisə → bad_clientId),
-- M2 (hadisə sahibi ilə cüt kilidi: blokla eyni vaxtda yazı ya blokdan əvvəl bitir, ya da görünməz olur).
create or replace function public.feed_comment_add(p_user uuid, p_event bigint, p_body text, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); v_body text := btrim(coalesce(p_body, '')); v_id bigint; v_owner uuid; v_ev bigint;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if p_client_id is null then return jsonb_build_object('error', 'bad_clientId'); end if;
  select id, event_id into v_id, v_ev from public.feed_comments where user_id = p_user and client_id = p_client_id;
  if found then
    if v_ev <> p_event then return jsonb_build_object('error', 'bad_clientId'); end if;
    return public._comment_json(p_user, v_id);
  end if;
  if length(v_body) not between 1 and 300 then return jsonb_build_object('error', 'bad_body'); end if;
  if public._comment_bad_chars(v_body) then return jsonb_build_object('error', 'bad_chars'); end if;
  v_err := public._text_ok(v_body);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if not public._user_rate(p_user, 'comment', 5, 200) then return jsonb_build_object('error', 'rate_limited'); end if;
  select user_id into v_owner from public.feed_events where id = p_event;
  if v_owner is null then return jsonb_build_object('error', 'not_found'); end if;
  if v_owner <> p_user then perform public._pair_lock(p_user, v_owner); end if;
  if not public._can_see_event(p_user, p_event) then return jsonb_build_object('error', 'not_found'); end if;
  begin
    insert into public.feed_comments (event_id, user_id, body, client_id) values (p_event, p_user, v_body, p_client_id)
    on conflict (user_id, client_id) do nothing returning id into v_id;
    if v_id is null then
      select id, event_id into v_id, v_ev from public.feed_comments where user_id = p_user and client_id = p_client_id;
      if v_ev <> p_event then return jsonb_build_object('error', 'bad_clientId'); end if;
      return public._comment_json(p_user, v_id);
    end if;
    perform public._notify(v_owner, 'comment', p_user, p_event, v_id);
  exception when foreign_key_violation then
    return jsonb_build_object('error', 'not_found');
  end;
  return public._comment_json(p_user, v_id);
end $$;

-- 20261209000006-dəki feed_like + M2 (cüt kilidi görünmə yoxlamasından əvvəl).
create or replace function public.feed_like(p_user uuid, p_event bigint, p_liked boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); v_owner uuid; v_n int;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if not public._user_rate(p_user, 'like', 60, 1000) then return jsonb_build_object('error', 'rate_limited'); end if;
  select user_id into v_owner from public.feed_events where id = p_event;
  if v_owner is null then return jsonb_build_object('error', 'not_found'); end if;
  if v_owner <> p_user then perform public._pair_lock(p_user, v_owner); end if;
  if not public._can_see_event(p_user, p_event) then return jsonb_build_object('error', 'not_found'); end if;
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

-- ============ M3. Dayandırılmış hədəf: axtarışda yoxdur, yeni sorğu almır ============

-- 20261209000003-dəki profile_search + dayandırılmış hədəf (özü və dostu istisna) → { result: null }.
create or replace function public.profile_search(p_viewer uuid, p_q text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v text := lower(btrim(coalesce(p_q, ''))); t uuid; rel text;
begin
  if not exists (select 1 from public.profiles where id = p_viewer) then return jsonb_build_object('error', 'no_profile'); end if;
  if not public._consented(p_viewer) then return jsonb_build_object('error', 'consent_required'); end if;
  if left(v, 1) in ('#', '@') then v := substr(v, 2); end if;
  if v ~ '^[1-9][0-9]{0,9}$' then
    if not public._user_rate(p_viewer, 'search', 10, 200) then return jsonb_build_object('error', 'rate_limited'); end if;
    t := public._user_by_no(v::bigint);
  elsif v ~ '^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$' and v ~ '[a-z]' and v !~ '[._]{2}' then
    if not public._user_rate(p_viewer, 'search', 10, 200) then return jsonb_build_object('error', 'rate_limited'); end if;
    select id into t from public.profiles where username = v;
  else
    return jsonb_build_object('error', 'bad_q');
  end if;
  rel := public._relation(p_viewer, t);
  if rel = 'hidden' then return jsonb_build_object('result', null); end if;
  -- Rəy S3–S4 (M3): dayandırılmış istifadəçi axtarışda tapılmır (özü və mövcud dostları istisna).
  if rel not in ('self', 'friend') and exists (select 1 from public.profiles where id = t and suspended_until > now()) then
    return jsonb_build_object('result', null);
  end if;
  return jsonb_build_object('result', public._card(p_viewer, t) || jsonb_build_object('relation', rel));
end $$;

-- 20261209000003-dəki friend_request + dayandırılmış hədəfə yeni sorğu → not_found (olmayan istifadəçi ilə eyni).
create or replace function public.friend_request(p_user uuid, p_no bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_err text := public._actor_ok(p_user); t uuid; rel text; f public.friendships;
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  t := public._user_by_no(p_no);
  if t = p_user then return jsonb_build_object('error', 'self_target'); end if;
  if not public._user_rate(p_user, 'profile', 20, 500) then return jsonb_build_object('error', 'rate_limited'); end if;
  if t is null then return jsonb_build_object('error', 'not_found'); end if;
  perform public._pair_lock(p_user, t);
  rel := public._relation(p_user, t);
  if rel = 'hidden' then return jsonb_build_object('error', 'not_found'); end if;
  if rel = 'blocked_by_me' then return jsonb_build_object('error', 'unblock_first'); end if;
  if rel in ('friend', 'outgoing') then return jsonb_build_object('relation', rel); end if;
  -- Rəy S3–S4 (M3): dayandırılmış istifadəçi yeni dostluq qazanmır (yeni sorğu və avtomatik qəbul yoxdur).
  if exists (select 1 from public.profiles where id = t and suspended_until > now()) then return jsonb_build_object('error', 'not_found'); end if;
  if rel = 'incoming' then return public._friend_accept(p_user, t); end if;
  select * into f from public.friendships where user_a = least(p_user, t) and user_b = greatest(p_user, t);
  if found and f.state = 'declined' and f.requested_by = p_user and f.responded_at > now() - interval '30 days' then
    return jsonb_build_object('error', 'request_cooldown');
  end if;
  if public._friends_raw(p_user) >= 1000 then return jsonb_build_object('error', 'friend_limit'); end if;
  if (select count(*) from public.friendships
       where (user_a = p_user or user_b = p_user) and state = 'pending' and requested_by = p_user) >= 100 then
    return jsonb_build_object('error', 'pending_limit');
  end if;
  if not public._user_rate(p_user, 'friend_request', 10, 50) then return jsonb_build_object('error', 'rate_limited'); end if;
  insert into public.friendships (user_a, user_b, requested_by, state, created_at, responded_at)
  values (least(p_user, t), greatest(p_user, t), p_user, 'pending', now(), null)
  on conflict (user_a, user_b) do update set requested_by = excluded.requested_by, state = 'pending', created_at = now(), responded_at = null;
  perform public._notify(t, 'friend_request', p_user);
  return jsonb_build_object('relation', 'outgoing');
end $$;

-- ============ M5. Razılıq yoxlaması dəstlə ============

-- Verilən istifadəçilərdən cari tələb olunan sənədlərin hamısını qəbul edənlər. Sənəd versiyası bir dəfə hesablanır,
-- consents pk (user_id, doc, version) ilə indeksli birləşmə (istifadəçi başına funksiya çağırışı yox).
create or replace function public._consented_ids(p_ids uuid[]) returns setof uuid
language sql stable security definer set search_path = public as $$
  with req as (select d.doc, public._current_version(d.doc) as v from (select distinct doc from public.legal_documents where required) d),
       n as (select count(*) as k from req)
  select u from unnest(p_ids) u where (select k from n) = 0
  union all
  select c.user_id from public.consents c join req on req.doc = c.doc and req.v = c.version
   where c.user_id = any (p_ids) and c.revoked_at is null and (select k from n) > 0
   group by c.user_id having count(*) = (select k from n)
$$;

create or replace function public._friends_count(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public._consented_ids(array(
    select case when f.user_a = p_user then f.user_b else f.user_a end from public.friendships f
     where (f.user_a = p_user or f.user_b = p_user) and f.state = 'accepted'))
$$;

-- 20261209000006-dəki feed_list + dostların razılığı dəstlə.
create or replace function public.feed_list(p_viewer uuid, p_before bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_items jsonb; v_n int; v_last bigint;
begin
  if not exists (select 1 from public.profiles where id = p_viewer) then return jsonb_build_object('error', 'no_profile'); end if;
  if not public._consented(p_viewer) then return jsonb_build_object('error', 'consent_required'); end if;
  with fr as (
    select case when f.user_a = p_viewer then f.user_b else f.user_a end as uid
      from public.friendships f where (f.user_a = p_viewer or f.user_b = p_viewer) and f.state = 'accepted'),
  src as (
    select p_viewer as uid
    union all
    select p.id from public.profiles p
     where p.id in (select public._consented_ids(array(select uid from fr))) and p.show_in_feed),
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

-- 20261209000003-dəki friends_list + qarşı tərəfin razılığı dəstlə.
create or replace function public.friends_list(p_user uuid, p_kind text, p_cursor text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c_us bigint; c_no bigint; r jsonb;
begin
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('error', 'no_profile'); end if;
  if p_kind is null or p_kind not in ('friends', 'incoming', 'outgoing') then return jsonb_build_object('error', 'bad_kind'); end if;
  if p_cursor is not null then
    if p_cursor !~ '^[0-9]{1,17}_[1-9][0-9]{0,9}$' then return jsonb_build_object('error', 'bad_cursor'); end if;
    c_us := split_part(p_cursor, '_', 1)::bigint;
    c_no := split_part(p_cursor, '_', 2)::bigint;
  end if;
  with o as (
    select case when f.user_a = p_user then f.user_b else f.user_a end as other,
           case when p_kind = 'friends' then coalesce(f.responded_at, f.created_at) else f.created_at end as since
      from public.friendships f
     where (f.user_a = p_user or f.user_b = p_user)
       and case p_kind when 'friends' then f.state = 'accepted'
                       when 'incoming' then f.state = 'pending' and f.requested_by <> p_user
                       else f.state = 'pending' and f.requested_by = p_user end),
  ok as (select public._consented_ids(array(select other from o)) as id),
  v as (
    select o.other, p.student_no as no, o.since, (extract(epoch from o.since) * 1000000)::bigint as us
      from o join public.profiles p on p.id = o.other
     where o.other in (select id from ok)),
  pg as (
    select v.*, row_number() over (order by us desc, no desc) as rn
      from v where c_us is null or (us, no) < (c_us, c_no) order by us desc, no desc limit 51)
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('card', public._card(p_user, pg.other), 'since', pg.since) order by pg.rn)
                         from pg where pg.rn <= 50), '[]'::jsonb),
    'next', (select pg.us || '_' || pg.no from pg where pg.rn = 50 and exists (select 1 from pg p2 where p2.rn = 51)),
    'total', (select count(*) from v))
    into r;
  return r;
end $$;

-- ============ Limit açarları (hesab silinəndə): + name_try ============
create or replace function public._user_rate_keys(p_user uuid) returns text[]
language sql stable security definer set search_path = public, extensions as $$
  select array(select encode(extensions.digest(p_user::text || ':' || b, 'sha256'), 'hex')
                 from unnest(array['avatar', 'block', 'comment', 'friend_request', 'like', 'name', 'name_try', 'profile', 'uname',
                                   'search', 'report']) b)
$$;

-- ============ İcazələr ============
do $$
declare f text;
begin
  foreach f in array array[
    'public._block_cleanup(uuid,uuid)', 'public._name_allowed(text)', 'public._reserved_joined(text)', 'public._display_name_check(uuid,text)',
    'public.settings_profile(uuid,text,boolean,text)', 'public.accept_consents(uuid,text[],text)', 'public._on_auth_user_created()',
    'public._comment_bad_chars(text)', 'public._text_skeleton(text)', 'public._text_ok(text)',
    'public.feed_comment_add(uuid,bigint,text,uuid)', 'public.feed_like(uuid,bigint,boolean)', 'public.profile_search(uuid,text)',
    'public.friend_request(uuid,bigint)', 'public._consented_ids(uuid[])', 'public._friends_count(uuid)', 'public.feed_list(uuid,bigint)',
    'public.friends_list(uuid,text,text)', 'public._user_rate_keys(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
