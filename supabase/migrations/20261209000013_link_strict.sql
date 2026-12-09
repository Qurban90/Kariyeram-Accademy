-- Gate 3 rəyi: keçid süzgəcinin reqressiyası. …11-də "Mr.Ali" yalançı müsbətini aradan qaldırmaq üçün nöqtədən sonra
-- böyük hərflə başlayan hər söz (33 TLD-dən başqa) cümlə sayılırdı: "evil.Dev", "evil.Ws", "Evil.Tech", "evil.Fr" keçirdi.
-- Forward-only: funksiyalar `create or replace` ilə yenilənir (mətn ən son versiyadan köçürülüb, dəyişən yerlər "Gate 3r"):
--   _link_pre, _text_ok ← 20261209000011_name_link_filters.sql
-- Qayda:
--   1 …08-in struktur qaydası geri qayıdır və hərf qeydiyyatından asılı deyil: `host.tld` (host-da latın hərfi, TLD 2–24
--     latın hərfi, arxasınca hərf yox) keçiddir. "Böyük hərfli söz" istisnası silinib.
--   2 İstisnalar: (a) qısaltma siyahısı nöqtədən dərhal əvvəl, tam söz kimi: mr, mrs, ms, dr, prof, ok, məs ("Mr.Ali",
--     "Ok.Sabah") — arxasınca tanış TLD gəlmirsə ("Mr.Com" keçiddir); (b) bir hərfli inisial ("A.B. Əliyev"), rəqəm
--     ("saat 10.30") — struktur qayda onları onsuz da tutmur; (c) nöqtədən sonrakı söz Azərbaycan hərfi (ə ı ö ü ğ ş ç,
--     İ daxil) və ya başqa qeyri-latın hərf daşıyırsa və ya 24 hərfdən uzundursa TLD deyil ("Sağ ol.Təbriklər",
--     "Sağ ol.Qızlar"). ı/İ adi qatlamada i olur, ona görə struktur yoxlama onları qeyri-latın işarə (ɪ) ilə saxlayan
--     formada aparılır; tanış TLD yoxlaması isə qatlanmış formadadır ("evil.ınfo", "evil.İo" keçiddir).
--   3 Azərbaycan (və ya kiril) hərfli host + TANIŞ TLD keçiddir ("Bəli.com", "təhlükə.com"); "Bəli.Sağ ol" keçir.
-- Qalıq (SECURITY.md R-30): boşluqsuz təmiz latın "Söz.Söz" ("Sagol.Tebrikler") keçid sayılır — nöqtədən sonra boşluq.
-- Kilid: yalnız funksiyalar (cədvəl kilidi yox).

-- ============ _link_pre ============
-- 20261209000011-dəki _link_pre; Gate 3r: (1) "böyük hərfli söz → '. '" addımı silinib; sonda (3) qısaltma istisnası.
create or replace function public._link_pre(p text) returns text
language plpgsql immutable as $$
declare v text; t text; tp text; c text; i int;
        l1 constant text[] := array['com', 'net', 'org', 'ru', 'io', 'info', 'xyz', 'biz', 'me', 'ly', 'online', 'site', 'store', 'app',
                                    'link', 'club', 'shop', 'ml', 'ga', 'cf', 'gg', 'tv', 'cc', 'uk', 'ua', 'kz', 'tk', 'us', 'co', 'pro', 'live'];
        l2 constant text[] := array['az', 'de', 'tr', 'top'];
        b constant text := '(?=[^A-Za-z0-9À-￿]|$)';
begin
  v := regexp_replace(regexp_replace(normalize(coalesce(p, ''), NFKC), '[­͏᠋-᠏​-‏⁠-⁤︀-️﻿]', '', 'g'),
                      '[̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯]', '', 'g');
  v := translate(v, '。・·•‧∙⋅', '.......');
  -- (2) Tanış TLD-yə yapışdırma.
  foreach t in array l1 || l2 loop
    tp := substr(t, 1, 1);
    for i in 2..length(t) loop
      c := substr(t, i, 1);
      tp := tp || '\s*' || case c when 'o' then '[o0]' when 'i' then '[i1]' when 'e' then '[e3]' when 'a' then '[a4]' else c end;
    end loop;
    v := regexp_replace(v, '\s+\.\s*' || tp || b, '.' || t, 'gi');
    v := regexp_replace(v, '\.' || tp || b, '.' || t, 'gi');
    if t = any (l1) then
      v := regexp_replace(v, '\.\s+' || tp || b, '.' || t, 'g');
      -- Vergül: boşluqsuz ("evil,com") və ya iki tərəfi boşluqlu ("evil , com"); "Yox, net" (yalnız sonra boşluq) keçir.
      v := regexp_replace(v, '\s*,' || tp || b, '.' || t, 'gi');
      v := regexp_replace(v, '\s+,\s+' || tp || b, '.' || t, 'gi');
    end if;
  end loop;
  -- (3) Gate 3r: qısaltma + nöqtə → ". " (Mr.Ali, Dr.Ali, Ok.Sabah). Yalnız tam söz (əvvəlində hərf/rəqəm/nöqtə yox:
  --     "x.ok.photography" istisna deyil) və arxasınca tanış TLD yoxdursa ("Mr.Com", "Dr.Dev" keçid qalır). Yapışdırmadan
  --     SONRA: leet TLD ("Mr.C0m") artıq ".com" formasındadır.
  v := regexp_replace(v,
    '(^|[^A-Za-z0-9À-￿.])(mrs|mr|ms|dr|prof|ok|m[əƏ]s)\.(?!(com|net|org|info|biz|io|co|me|ly|app|dev|xyz|site|online|top|shop|club|link|live|pro|tv|cc|ws|cn|ru|az|tr|uk|de|fr|us|eu|ir|ge|gov|edu|tech|store|ml|ga|cf|gg|ua|kz|tk)([^A-Za-z0-9À-￿]|$))(?=[A-Za-z0-9À-￿])',
    '\1\2. ', 'gi');
  return v;
end $$;

-- 20261209000011-dəki _text_ok; Gate 3r: struktur qayda ı/İ-ni qeyri-latın saxlayan formada (l3), tanış TLD qaydası
-- (istənilən hərfli host) qatlanmış formada (l2). http/www, qısaldıcı və termin hissəsi dəyişməyib.
create or replace function public._text_ok(p_text text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text := public._text_skeleton(p_text); l text := public._link_form(p_text); lp text := public._link_pre(p_text);
        l2 text := public._link_form(lp); l3 text := public._link_form(translate(lp, 'ıİ', 'ɪɪ'));
        sep constant text := '[^a-z0-9À-ʯͰ-ϿЀ-ԯ]+';
        lk_from constant text := 'аеорсхукмнтвіјѕԁАВЕКМНОРСТХІЈЅαορνΑΒΕΖΗΙΚΜΝΟΡΤΥΧ';
        lk_to constant text := 'aeopcxykmhtbijsdabekmhopctxijsaopvabezhikmnoptyx';
        short constant text := '(^|[^a-z0-9])(t\s*\.\s*(me|co)|wa\s*\.\s*(me|link)|x\s*\.\s*com|g\s*\.\s*co|j\s*\.\s*mp|bit\s*\.\s*ly|goo\s*\.\s*gl|cutt\s*\.\s*ly|is\s*\.\s*gd|ow\s*\.\s*ly|vk\s*\.\s*(cc|me|com)|clck\s*\.\s*ru|rb\s*\.\s*gy|discord\s*\.\s*gg|tinyurl|shorturl)([^a-z0-9]|$)';
        known constant text := '(^|[^a-z0-9À-ʯͰ-ϿЀ-ԯ-])[a-z0-9À-ʯͰ-ϿЀ-ԯ-]*[a-zÀ-ʯͰ-ϿЀ-ԯ][a-z0-9À-ʯͰ-ϿЀ-ԯ-]*\.(com|net|org|info|biz|io|co|me|ly|app|dev|xyz|site|online|top|shop|club|link|live|pro|tv|cc|ws|cn|ru|az|tr|uk|de|fr|us|eu|ir|ge|gov|edu|tech|store|ml|ga|cf|gg|ua|kz|tk)([^a-z0-9À-￿]|$)';
        b text; c text;
begin
  if p_text ~* '(https?://|www\.|t\.me/)' or v ~* '(https?://|www\.|t\.me/)'
     or l ~ '(h\s*t\s*t\s*p\s*s?\s*:\s*/\s*/|www\s*\.)' or l2 ~ '(h\s*t\s*t\s*p\s*s?\s*:\s*/\s*/|www\s*\.)'
     or l ~ short or l2 ~ short
     or l3 ~ '(^|[^a-z0-9À-￿-])([a-z0-9-]+[a-z][a-z0-9-]*|[a-z][a-z0-9-]+)\.[a-z]{2,24}([^a-z0-9À-￿]|$)'
     or l2 ~ known then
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
  foreach f in array array['public._link_pre(text)', 'public._text_ok(text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
