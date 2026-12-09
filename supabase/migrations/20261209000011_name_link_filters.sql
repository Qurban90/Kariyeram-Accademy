-- Gate 3 auditi, Minor 3–5: ad və keçid süzgəclərinin boşluqları. Forward-only: funksiyalar `create or replace` ilə
-- yenilənir (mətn ən son versiyadan köçürülüb, dəyişən yerlər "Gate 3" şərhi ilədir):
--   _reserved_tokens, _reserved_joined, _reserved_name, _display_name_check, _username_check, _text_ok ← 20261209000008_final_review.sql
--   _name_allowed                                                                       ← 20261209000007_review_s3s4.sql
-- 3 Rol sözü yoxlaması (YALNIZ müqayisə; saxlanan ad və istifadəçi adının unikallığı dəyişmir): kiçik L böyük I yerinə
--   ("ADMlN", "OFFlClAL") — rol sözlərinin nümunələrində i yerinə [il]; yeni sözlər: sapport/saport/сапорт, helpdesk,
--   help (tam söz), offishl/оффишл; istifadəçi adında root/system/sistem/rəsmi/official/staff/help/support … rəqəm/leet
--   şəkilçisi ilə ("root1", "r00t", "sistem1"): sondakı rəqəm və ._ atılır, 0/1/3/4/5 → o/i(l)/e/a/s, sonra dəqiq söz.
-- 4 Azərbaycan kiril hərfləri (ә ғ ҝ ө ү һ ҹ ј) təmiz kiril adda İCAZƏLİDİR ("Әли Мәммәдов"); transliterasiya və rol
--   sözü yoxlaması onlara da tətbiq olunur ("Мүәллим Әли", "Рәсми" rədd). Onlar kiril sayılır (latınla qarışıq rədd:
--   kiril ә latın ə ilə eyni görünür); oxşar hərf skeletində һ → h, ү → y, ә → e, ө → o, ҝ → k (Ҝ K-yə bənzəyir).
-- 5 Keçid süzgəci: tanış TLD-dən əvvəl boşluqlu nöqtə ("evil .com", "evil . c0m"), nöqtədən sonra boşluq + kiçik hərfli
--   TLD ("evil. com"), TLD daxilində boşluq/leet ("evil.c om", "evil.c0m"), vergül ("evil,com"); yalançı müsbət azaldı:
--   nöqtədən sonra BÖYÜK hərflə başlayan adi söz (tanış TLD deyilsə) cümlə/inisial sayılır ("Mr.Ali", "Dr.Ali",
--   "Ok.Sabah"). Tam hərf-hərf boşluqlu keçid ("e v i l . c o m") tutulmur: R-30.
-- Kilid: yalnız funksiyalar (cədvəl kilidi yox).

-- ============ 4. Ad: icazə siyahısı + Azərbaycan kirili ============
create or replace function public._name_allowed(p text) returns boolean
language sql immutable as $$
  select coalesce(p ~ '^[A-Za-zƏəİıÖöÜüĞğŞşÇçЁёА-Яа-яӘәҒғҜҝӨөҮүҺһҸҹЈј][A-Za-zƏəİıÖöÜüĞğŞşÇçЁёА-Яа-яӘәҒғҜҝӨөҮүҺһҸҹЈј0-9 ''’.-]*$'
                  and length(regexp_replace(p, '[^A-Za-zƏəİıÖöÜüĞğŞşÇçЁёА-Яа-яӘәҒғҜҝӨөҮүҺһҸҹЈј]', '', 'g')) >= 2, false)
$$;

-- ============ 3. Rol sözləri: [il], yeni sözlər, Azərbaycan kiril oxşar hərfləri ============
create or replace function public._reserved_tokens(p text) returns boolean
language plpgsql immutable as $$
declare v text; w text; raw text[]; s text; i int; tok text;
        -- Gate 3: i → [il] (ADMlN, OFFlClAL), s+[ua]+port (sapport), helpdesk, ofis(h)l (offishl/оффишл).
        pre constant text := '(a+d+m+[il]+n+|m+o+d+e+r+a+t+o+r+|s+[ua]+p+o+r+t+|d+e+s+t+e+k+|t+e+a+c+h+e+r+|m+u+e+l+[il]+m+|o+f+[il]+[cs]+[il]+a+l+|o+f+[il]+s+h*l+|k+a+r+[iyl]*e+r+a+m+|a+c+a+d+e+m+y+|a+k+a+d+e+m+[il]+|p+o+d+e+r+j+k+|u+c+[il]+t+e+l+|p+r+e+p+o+d+a+v+a+t+e+l+|[hx]+e+l+p+d+e+s+k+)';
        ex constant text := '^(s+t+a+f{2,}|r+o{2,}t+|s+y+s+t+e+m+|s+[il]+s+t+e+m+a*|r+e+s+m+[il]+|o+f+[il]+c+[il]+a+l+|[hx]+e+l+p+)$';
begin
  if p is null then return false; end if;
  -- Gate 3: Azərbaycan kiril oxşar hərfləri (һ ү ә ө ҝ) əvvəlcə.
  v := translate(p, 'һҺүҮәӘөӨҝҜ', 'hhyyeeookk');
  v := translate(v, 'аеорсхукмнтвіјѕԁАВЕКМНОРСТХІЈЅαορνΑΒΕΖΗΙΚΜΝΟΡΤΥΧ', 'aeopcxykmhtbijsdabekmhopctxijsaopvabezhikmnoptyx');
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

create or replace function public._reserved_joined(p text) returns boolean
language plpgsql immutable as $$
declare v text; w text;
begin
  if p is null then return false; end if;
  v := translate(p, 'һҺүҮәӘөӨҝҜ', 'hhyyeeookk');
  v := translate(v, 'аеорсхукмнтвіјѕԁАВЕКМНОРСТХІЈЅαορνΑΒΕΖΗΙΚΜΝΟΡΤΥΧ', 'aeopcxykmhtbijsdabekmhopctxijsaopvabezhikmnoptyx');
  v := lower(translate(v, 'ƏəİıÖöÜüĞğŞşÇç', 'eeiioouuggsscc'));
  v := translate(v, '0345', 'oeas');
  foreach w in array array[translate(v, '1', 'i'), translate(v, '1', 'l')] loop
    -- Gate 3: i → [il] (kiçik L), karyeram-da l.
    if replace(regexp_replace(w, '[^a-z]', '', 'g'), 'rn', 'm')
       ~ '(k+a+r+[iyl]*e+r+a+m+|m+o+d+e+r+a+t+o+r+|a+c+a+d+e+m+y+|o+f+[il]+[cs]+[il]+a+l+|a+d+m+[il]+n+[il]+s+t+r+a+t+o+r+|p+o+d+e+r+j+k+|p+r+e+p+o+d+a+v+a+t+e+l+)' then
      return true;
    end if;
  end loop;
  return false;
end $$;

-- 20261209000008-dəki _reserved_name + Gate 3: fonetik transliterasiyada ҝ = g-dir, amma Ҝ görünüşcə K-dır
-- ("Ҝаријерам" ≈ "Каријерам"): ikinci transliterasiya ҝ → к ilə də yoxlanır.
create or replace function public._reserved_name(p text) returns boolean
language plpgsql immutable as $$
declare t text := public._name_translit(p); t2 text := public._name_translit(translate(p, 'ҝҜ', 'кК')); tok text;
begin
  if p is null then return false; end if;
  if public._reserved_joined(p) or public._reserved_joined(t) or public._reserved_tokens(p) or public._reserved_tokens(t)
     or (t2 <> t and (public._reserved_joined(t2) or public._reserved_tokens(t2))) then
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

-- 20261209000008-dəki _display_name_check; Gate 3: Azərbaycan kiril hərfləri kiril sayılır (qarışıq yazılış yoxlaması).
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
  v_scripts := (v ~ '[A-Za-zƏəİıÖöÜüĞğŞşÇç]')::int + (v ~ '[ЁёА-Яа-яӘәҒғҜҝӨөҮүҺһҸҹЈј]')::int;
  if v_scripts > 1 then return 'name_mixed_script'; end if;
  if public._text_ok(v) is not null then return 'content_blocked'; end if;
  return null;
end $$;

-- 20261209000008-dəki _username_check + Gate 3: helpdesk/sapport/offishl və rəqəm/leet şəkilçili rəsmi sözlər.
create or replace function public._username_check(p text, p_user uuid default null) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text; w text;
begin
  if p is null or p !~ '^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$' or p !~ '[a-z]' or p ~ '[._]{2}' then return 'bad_username'; end if;
  if p = any (array['admin', 'administrator', 'karyeram', 'accademy', 'academy', 'support', 'destek', 'moderator', 'staff',
                    'muellim', 'teacher', 'official', 'resmi', 'help', 'system', 'sistem', 'sistema', 'root', 'api', 'www', 'info', 'me',
                    'settings', 'profile', 'feed', 'null', 'undefined', 'helpdesk', 'sapport', 'saport', 'offishl', 'ofisial'])
     or p ~ '(karyeram|admin|moderator|support|kar[iy]*e+ram|podderjk|ucitel|prepodavatel|helpdesk|sap+ort|of+ishl)' or public._reserved_skeleton(p) then
    return 'username_reserved';
  end if;
  -- Gate 3: "root1", "r00t", "sistem1", "5ystem": sondakı rəqəm və ._ atılır, leet → hərf, sonra rəsmi sözlə dəqiq müqayisə.
  v := regexp_replace(p, '[._0-9]+$', '');
  foreach w in array array[translate(v, '01345', 'oieas'), translate(v, '01345', 'oleas')] loop
    if w = any (array['root', 'system', 'sistem', 'sistema', 'resmi', 'official', 'staff', 'help', 'helpdesk', 'support', 'sapport',
                      'destek', 'admin', 'administrator', 'moderator', 'karyeram', 'teacher', 'muellim']) then
      return 'username_reserved';
    end if;
  end loop;
  if exists (select 1 from public.moderation_terms t where position(public._fold(t.term) in p) > 0) then return 'username_reserved'; end if;
  if exists (select 1 from public.username_holds h where h.username = p and h.until > now() and h.user_id is distinct from p_user) then
    return 'username_reserved';
  end if;
  if exists (select 1 from public.username_released r where r.name_hash = public._name_hash(p) and r.until > now()) then
    return 'username_reserved';
  end if;
  return null;
end $$;

-- ============ 5. Keçid: hərf qeydiyyatı saxlanan ilkin forma ============
-- _link_form-dan ƏVVƏL (kiçik hərfə salınmadan): NFKC, görünməzlər və birləşən işarələr atılır, nöqtə variantları → ".";
-- (1) nöqtədən sonra böyük hərflə başlayan adi söz (tanış TLD deyil) → ". " (cümlə sonu/inisial: Mr.Ali, Ok.Sabah);
-- (2) tanış TLD-yə yapışdırma: boşluq + nöqtə ("evil .com", "evil . c0m"), nöqtə + boşluq + KİÇİK hərfli TLD ("evil. com";
--     böyük hərf cümlə başlanğıcıdır: "Salam. Net"), TLD daxilində boşluq/leet ("evil.c om", "evil.c0m"; TLD-nin ilk hərfi
--     hərf olmalıdır: "Q1.10" keçid deyil), vergül ("evil,com", "evil , com"). "az", "de", "tr", "top" Azərbaycan sözləridir
--     ("Sağ ol. Az qaldı", "Bəli,az"): onlar üçün yalnız nöqtədən ƏVVƏL boşluqlu forma və TLD daxili boşluq/leet.
create or replace function public._link_pre(p text) returns text
language plpgsql immutable as $$
declare v text; t text; tp text; c text; i int;
        l1 constant text[] := array['com', 'net', 'org', 'ru', 'io', 'info', 'xyz', 'biz', 'me', 'ly', 'online', 'site', 'store', 'app',
                                    'link', 'club', 'shop', 'ml', 'ga', 'cf', 'gg', 'tv', 'cc', 'uk', 'ua', 'kz', 'tk', 'us', 'co', 'pro', 'live'];
        l2 constant text[] := array['az', 'de', 'tr', 'top'];
        b constant text := '(?=[^A-Za-z0-9À-\uFFFF]|$)';
begin
  v := regexp_replace(regexp_replace(normalize(coalesce(p, ''), NFKC), '[\u00AD\u034F\u180B-\u180F\u200B-\u200F\u2060-\u2064\uFE00-\uFE0F\uFEFF]', '', 'g'),
                      '[\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]', '', 'g');
  v := translate(v, '。・·•‧∙⋅', '.......');
  -- (1) Mr.Ali → Mr. Ali (tanış TLD istisna: Evil.Com keçid qalır).
  v := regexp_replace(v,
    '\.(?!(Com|Net|Org|Az|Ru|Io|Me|Ly|Info|Xyz|Biz|Co|Tk|Us|Uk|De|Tr|Ua|Kz|Online|Site|Store|App|Gg|Tv|Cc|Link|Top|Pro|Club|Live|Shop|Ml|Ga|Cf)([^A-Za-z0-9]|$))(?=[A-ZƏÖÜĞİŞÇ][a-zəöüğışç]+([^A-Za-zƏəÖöÜüĞğİıŞşÇç0-9]|$))',
    '. ', 'g');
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
  return v;
end $$;

-- 20261209000008-dəki _text_ok + Gate 3: struktur qayda _link_form(_link_pre(mətn)) üzərində; köhnə forma (l) http/www və
-- qısaldıcılar üçün qalır (ikisindən biri tutursa keçiddir). Termin hissəsi dəyişməyib.
create or replace function public._text_ok(p_text text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text := public._text_skeleton(p_text); l text := public._link_form(p_text); l2 text := public._link_form(public._link_pre(p_text));
        sep constant text := '[^a-z0-9À-ʯͰ-ϿЀ-ԯ]+';
        lk_from constant text := 'аеорсхукмнтвіјѕԁАВЕКМНОРСТХІЈЅαορνΑΒΕΖΗΙΚΜΝΟΡΤΥΧ';
        lk_to constant text := 'aeopcxykmhtbijsdabekmhopctxijsaopvabezhikmnoptyx';
        short constant text := '(^|[^a-z0-9])(t\s*\.\s*(me|co)|wa\s*\.\s*(me|link)|x\s*\.\s*com|g\s*\.\s*co|j\s*\.\s*mp|bit\s*\.\s*ly|goo\s*\.\s*gl|cutt\s*\.\s*ly|is\s*\.\s*gd|ow\s*\.\s*ly|vk\s*\.\s*(cc|me|com)|clck\s*\.\s*ru|rb\s*\.\s*gy|discord\s*\.\s*gg|tinyurl|shorturl)([^a-z0-9]|$)';
        b text; c text;
begin
  if p_text ~* '(https?://|www\.|t\.me/)' or v ~* '(https?://|www\.|t\.me/)'
     or l ~ '(h\s*t\s*t\s*p\s*s?\s*:\s*/\s*/|www\s*\.)' or l2 ~ '(h\s*t\s*t\s*p\s*s?\s*:\s*/\s*/|www\s*\.)'
     or l ~ short or l2 ~ short
     or l2 ~ '(^|[^a-z0-9À-\uFFFF-])([a-z0-9-]+[a-z][a-z0-9-]*|[a-z][a-z0-9-]+)\.[a-z]{2,24}([^a-z0-9À-\uFFFF]|$)' then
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
    'public._name_allowed(text)', 'public._reserved_tokens(text)', 'public._reserved_joined(text)', 'public._reserved_name(text)',
    'public._display_name_check(uuid,text)',
    'public._username_check(text,uuid)', 'public._link_pre(text)', 'public._text_ok(text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
