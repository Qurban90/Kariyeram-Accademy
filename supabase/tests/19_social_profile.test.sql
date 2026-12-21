-- Dalğa 3, S1 (CONTRACTS-WAVE-3 1.1, 1.2, 1.3, 2.2, 5.3 "T9"): profil sütunları, istifadəçi adı, ad süzgəci,
-- avatar yolu, bildiriş ayarları, məxfilik, hesab təhlükəsizliyi, yeni cədvəllərin bağlılığı, RPC icazələri.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, phone, raw_user_meta_data, encrypted_password) values
  ('00000000-0000-0000-0000-0000000019a1', 'aysel19@test.az', null, '{"display_name":"Aysel Məmmədova"}', null),
  ('00000000-0000-0000-0000-0000000019a2', 'b19@test.az', null, '{"display_name":"İkinci tələbə"}', ''),
  ('00000000-0000-0000-0000-0000000019a3', 'c19@test.az', null, '{"display_name":"Dayandırılmış"}', null),
  ('00000000-0000-0000-0000-0000000019a4', 'd19@test.az', null, '{"display_name":"Razılıqsız"}', null),
  ('00000000-0000-0000-0000-0000000019a5', null, '994501234567', '{"display_name":"Parollu"}', '$2a$10$abcdefghijklmnopqrstuv'),
  ('00000000-0000-0000-0000-0000000019a6', 'f19@test.az', null, '{"display_name":"Ad testi"}', null),
  ('00000000-0000-0000-0000-0000000019c1', 't19@test.az', null, '{"display_name":"Müəllim"}', null);
update public.profiles set role = 'teacher' where id = '00000000-0000-0000-0000-0000000019c1';
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles
 where id::text like '00000000-0000-0000-0000-0000000019%' and id <> '00000000-0000-0000-0000-0000000019a4';
update public.profiles set suspended_until = now() + interval '1 hour' where id = '00000000-0000-0000-0000-0000000019a3';

-- ============ 1. Sxem: mövcud profil defoltla açıqdır; migrasiya təkrar tətbiq oluna bilir ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000019a1';
begin
  perform tests.ok((select not is_private and show_in_feed and username is null and avatar_path is null and username_changed_at is null
                      from public.profiles where id = a), 'sxem: mövcud profil açıqdır və bülletendə görünür (Q4), ad və avatar boş');
  perform tests.ok((select notify = '{"likes":true,"comments":true,"friend_requests":true,"streak_reminder":true,"reminder_hour":20}'::jsonb
                      from public.profiles where id = a), 'sxem: notify defoltu');
  perform tests.ok((select not show_on_board from public.profiles where id = a), 'sxem: şərəf lövhəsi razılığı toxunulmur (defolt false)');
  perform tests.ok(exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'profiles_username'), 'sxem: istifadəçi adının qismən unikal indeksi');
  perform tests.ok((select count(*) from pg_constraint where conrelid = 'public.profiles'::regclass and convalidated
                      and conname in ('profiles_username_format', 'profiles_avatar_path_format', 'profiles_notify_object')) = 3,
                   'sxem: üç check məhdudiyyəti doğrulanıb');
end $$;
-- Təkrar tətbiqin "already exists, skipping" bildirişləri test çıxışına düşməsin.
set client_min_messages = warning;
\ir ../migrations/20261209000001_social_profile.sql
set client_min_messages = notice;
do $$
begin
  perform tests.ok((select count(*) from pg_constraint where conrelid = 'public.profiles'::regclass
                      and conname in ('profiles_username_format', 'profiles_avatar_path_format', 'profiles_notify_object')) = 3,
                   'sxem: təkrar tətbiq məhdudiyyətləri ikiləşdirmir');
end $$;

-- ============ 2. Bağlılıq: yeni cədvəllər klientə, RPC-lər anon/authenticated-ə bağlıdır ============
do $$
declare t text; f text;
begin
  foreach t in array array['public.username_holds', 'public.moderation_terms'] loop
    perform tests.ok((select relrowsecurity from pg_class where oid = t::regclass), t || ': RLS açıqdır');
    perform tests.ok(not exists (select 1 from pg_policies where schemaname || '.' || tablename = t), t || ': klient siyasəti yoxdur');
    perform tests.ok(not has_table_privilege('authenticated', t, 'select') and not has_table_privilege('anon', t, 'select')
                     and not has_table_privilege('authenticated', t, 'insert'), t || ': authenticated/anon oxuya və yaza bilmir');
  end loop;
  foreach f in array array['public.settings_get(uuid)', 'public.settings_profile(uuid,text,boolean,text)',
                           'public.settings_privacy(uuid,boolean,boolean)', 'public.settings_notify(uuid,jsonb)',
                           'public.set_avatar(uuid,text)', 'public.clear_avatar(uuid)', 'public.account_security(uuid)',
                           'public._actor_ok(uuid)', 'public._user_rate(uuid,text,integer,integer)', 'public._premium(uuid)',
                           'public._text_ok(text)', 'public._username_check(text,uuid)', 'public._settings_json(uuid)',
                           'public._fold(text)'] loop
    perform tests.ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'),
                     f || ': authenticated/anon çağıra bilmir');
    perform tests.ok(has_function_privilege('service_role', f, 'execute'), f || ': service_role çağırır');
  end loop;
end $$;
-- Klient öz profil sətrində yeni sütunları oxuya bilər (auth.tsx), amma yaza bilməz (UPDATE siyasəti yoxdur).
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000019a1', true);
do $$
begin
  perform tests.ok((select show_in_feed from public.profiles where id = '00000000-0000-0000-0000-0000000019a1'), 'klient: öz sətrinin yeni sütunlarını oxuyur');
  -- 20261220000010 (D-106)-dan bəri UPDATE icazəsi də yoxdur: cəhd 0 sətir (RLS) əvəzinə 42501 verir. İkisi də "dəyişə bilmir".
  begin
    update public.profiles set username = 'oğurlanmış', is_private = true where id = '00000000-0000-0000-0000-0000000019a1';
    perform tests.ok(not found, 'klient: profili birbaşa dəyişə bilmir (RLS)');
  exception when insufficient_privilege then
    perform tests.ok(true, 'klient: profili birbaşa dəyişə bilmir (icazə yoxdur)');
  end;
end $$;
reset role;

-- ============ 3. Avatar bucket-i ============
do $$
begin
  perform tests.ok((select public and file_size_limit = 262144 and allowed_mime_types = array['image/jpeg']
                      from storage.buckets where id = 'avatars'), 'storage: avatars ictimaidir, 256 KB, yalnız JPEG');
  perform tests.ok((select not public from storage.buckets where id = 'library'), 'storage: library bucket-i qapalı qalır');
end $$;

-- ============ 4. Köməkçilər ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000019a1'; i int; n int := 0;
begin
  perform tests.ok(public._actor_ok(a) is null, '_actor_ok: aktiv və razılıqlı → null');
  perform tests.ok(public._actor_ok('00000000-0000-0000-0000-0000000019a3') = 'suspended', '_actor_ok: dayandırılmış');
  perform tests.ok(public._actor_ok('00000000-0000-0000-0000-0000000019a4') = 'consent_required', '_actor_ok: razılıq yoxdur');
  perform tests.ok(public._actor_ok(gen_random_uuid()) = 'no_profile', '_actor_ok: profil yoxdur');

  perform tests.ok(public._text_ok('Salam, necəsən?') is null, '_text_ok: adi mətn');
  perform tests.ok(public._text_ok('bax https://x.io') = 'link_not_allowed', '_text_ok: https://');
  perform tests.ok(public._text_ok('WWW.site') = 'link_not_allowed', '_text_ok: www. (böyük hərf)');
  perform tests.ok(public._text_ok('t.me/kanal') = 'link_not_allowed', '_text_ok: t.me/');
  perform tests.ok(public._text_ok('karyeram.az saytı') = 'link_not_allowed', '_text_ok: .az söz sərhədi ilə');
  perform tests.ok(public._text_ok('Azərbaycan.azadlıq') is null, '_text_ok: .az sözün ortasında keçid deyil (\y)');
  insert into public.moderation_terms (term) values ('pissöz');
  -- Kiçik hərfə çevirmə lokaldan asılı deyil (C lokalında lower() Azərbaycan və kiril hərflərinə toxunmur): _fold.
  perform tests.ok(public._text_ok('Bu PİSSÖZ deyil') = 'content_blocked', '_text_ok: termin böyük Azərbaycan hərfləri ilə (İ, Ö)');
  perform tests.ok(public._text_ok('bu pıssöz') = 'content_blocked', '_text_ok: ı və i eyni sayılır');
  insert into public.moderation_terms (term) values ('плохо');
  perform tests.ok(public._text_ok('ОЧЕНЬ ПЛОХО') = 'content_blocked', '_text_ok: kiril böyük hərfləri');
  perform tests.ok(public._fold('ƏLİ IŞIQ Çay Ğ Ü') = 'əli işiq çay ğ ü', '_fold: Azərbaycan böyük hərfləri, I/ı → i');
  perform tests.ok(public._text_ok('bu pissözdür') = 'content_blocked', '_text_ok: termin sözün içində də tutulur');

  -- _user_rate: dəqiqədə 2 → üçüncü false; başqa "bucket" ayrıca sayılır.
  for i in 1..3 loop
    if public._user_rate(a, 'test19', 2, 10) then n := n + 1; end if;
  end loop;
  perform tests.ok(n = 2, '_user_rate: dəqiqədə 2 keçir, 3-cü rədd');
  perform tests.ok(public._user_rate(a, 'test19b', 2, 10), '_user_rate: başqa bucket ayrıca sayılır');
  perform tests.ok(exists (select 1 from public.public_rate_hits
                            where key = encode(extensions.digest(a::text || ':test19', 'sha256'), 'hex')), '_user_rate: açar sha256(user:bucket), xam ID yoxdur');

  perform tests.ok(not public._premium(a), '_premium: paket yoxdur');
  insert into public.subjects (id, name, sort) values ('s19', 'Fənn 19', 919);
  insert into public.enrollments (student_id, subject_id, access_until, source) values (a, 's19', now() - interval '1 day', 'code');
  perform tests.ok(not public._premium(a), '_premium: vaxtı keçmiş paket nişan vermir');
  update public.enrollments set access_until = now() + interval '30 day' where student_id = a and subject_id = 's19';
  perform tests.ok(public._premium(a), '_premium: aktiv paket');
  update public.app_config set free_access = true;
  perform tests.ok(not public._premium('00000000-0000-0000-0000-0000000019a2'), '_premium: free_access nişan vermir');
  update public.app_config set free_access = false;
end $$;

-- ============ 5. İstifadəçi adı ============
do $$
declare a uuid := '00000000-0000-0000-0000-0000000019a1'; b uuid := '00000000-0000-0000-0000-0000000019a2'; r jsonb; bad text;
begin
  foreach bad in array array['ab', 'abcdefghijklmnopqrstu', '_abc', 'abc_', '.abc', 'a..b', 'a_.b', '1234', 'əli', 'ali bey', 'ali-bey'] loop
    perform tests.ok(public._username_check(bad, a) = 'bad_username', 'ad formatı: "' || bad || '" rədd');
  end loop;
  foreach bad in array array['admin', 'karyeram', 'accademy', 'support', 'www', 'null', 'karyeram_x', 'superadmin', 'my.moderator', 'support1'] loop
    perform tests.ok(public._username_check(bad, a) = 'username_reserved', 'qadağan ad: "' || bad || '"');
  end loop;
  perform tests.ok(public._username_check('kariyeram', a) is null, 'qadağan alt sətir yalnız dəqiq "karyeram"dır (kontrakt 9.1 qalan risk)');
  insert into public.moderation_terms (term) values ('xyzq');
  perform tests.ok(public._username_check('abxyzq1', a) = 'username_reserved', 'moderation_terms termini istifadəçi adında');
  perform tests.ok(public._username_check('a1b', a) is null and public._username_check('ali.veli_99', a) is null, 'düzgün adlar');

  -- İlk təyin: böyük hərf kiçilir.
  r := public.settings_profile(a, null, true, '  Ali  ');
  perform tests.ok(r->>'username' = 'ali' and r->>'error' is null, 'ilk təyin: "Ali" → "ali"');
  perform tests.ok((r->>'username_next_change_at')::timestamptz > now() + interval '13 day', 'ilk təyindən sonra növbəti dəyişmə tarixi 14 gün sonradır');
  perform tests.ok(public.settings_profile(b, null, true, 'ALI')->>'error' = 'username_taken', 'unikallıq: "ALI" başqasınındır');
  perform tests.ok(public.settings_profile(a, null, true, 'ali')->>'error' is null, 'eyni dəyər: dəyişiklik yoxdur, limit tətbiq olunmur');
  perform tests.ok(public.settings_profile(a, null, true, 'ali2')->>'error' = 'username_cooldown', '14 gün: ikinci dəyişmə rədd');
  perform tests.ok((select username from public.profiles where id = a) = 'ali', 'rədddən sonra ad dəyişmir');

  -- 15 gün sonra dəyişmə: köhnə ad 30 gün başqasına verilmir.
  update public.profiles set username_changed_at = now() - interval '15 day' where id = a;
  r := public.settings_profile(a, null, true, 'ali2');
  perform tests.ok(r->>'username' = 'ali2', '14 gündən sonra dəyişmək olur');
  perform tests.ok((select user_id = a and until > now() + interval '29 day' from public.username_holds where username = 'ali'), 'köhnə ad 30 günlük saxlanır');
  perform tests.ok(public.settings_profile(b, null, true, 'ali')->>'error' = 'username_reserved', 'saxlanılan ad başqasına verilmir');
  update public.username_holds set until = now() - interval '1 second' where username = 'ali';
  perform tests.ok(public._username_check('ali', b) is null, 'saxlama müddəti keçəndən sonra ad azaddır');
  update public.username_holds set until = now() + interval '10 day' where username = 'ali';
  perform tests.ok(public._username_check('ali', a) is null, 'öz saxlanılan adını sahibi geri ala bilər');

  -- Silmə: limitsizdir, amma köhnə ad saxlanır və yenidən təyin 14 günlük limitə düşür (sil + təyin = dəyişmə).
  r := public.settings_profile(a, null, true, null);
  perform tests.ok(r->>'error' is null and r->'username' = 'null'::jsonb, 'silmə: cooldown-da da işləyir');
  perform tests.ok(exists (select 1 from public.username_holds where username = 'ali2' and user_id = a), 'silinən ad da saxlanır');
  perform tests.ok(public.settings_profile(a, null, true, 'ali3')->>'error' = 'username_cooldown', 'silmədən sonra dərhal yeni ad: cooldown');
  perform tests.ok(public.settings_profile(a, null, true, '')->>'error' is null, 'boş sətir = silmə (idempotent)');
  perform tests.ok(public.settings_profile(a, null, true, 'a!')->>'error' = 'bad_username', 'zədəli format: bad_username');
  perform tests.ok(public.settings_profile(a, null, false, 'ignored')->>'error' is null and
                   (select username is null from public.profiles where id = a), 'p_set_username = false: ad toxunulmur');

  -- Birbaşa yazıda da check işləyir (DB səviyyəsində son müdafiə).
  begin
    update public.profiles set username = 'Böyük' where id = b;
    perform tests.ok(false, 'check: böyük hərfli ad yazılmamalı idi');
  exception when check_violation then perform tests.ok(true, 'check: format pozuntusu DB-də rədd');
  end;
  begin
    update public.profiles set avatar_path = 'a/../../x.jpg' where id = b;
    perform tests.ok(false, 'check: avatar yolu yazılmamalı idi');
  exception when check_violation then perform tests.ok(true, 'check: avatar yolu formatı DB-də');
  end;
  begin
    update public.profiles set notify = '[1]'::jsonb where id = b;
    perform tests.ok(false, 'check: notify massiv ola bilməz');
  exception when check_violation then perform tests.ok(true, 'check: notify obyekt olmalıdır');
  end;
end $$;

-- ============ 6. Ad (display_name) ============
do $$
declare f uuid := '00000000-0000-0000-0000-0000000019a6'; t uuid := '00000000-0000-0000-0000-0000000019c1'; r jsonb;
begin
  perform tests.ok(public.settings_profile(f, 'A', false, null)->>'error' = 'bad_displayName', 'ad: 2 simvoldan qısa');
  perform tests.ok(public.settings_profile(f, repeat('a', 81), false, null)->>'error' = 'bad_displayName', 'ad: 80 simvoldan uzun');
  perform tests.ok(public.settings_profile(f, 'Karyeram Rəsmi', false, null)->>'error' = 'name_reserved', 'ad: tələbədə "karyeram" rəsmi hesabı xatırladır');
  perform tests.ok(public.settings_profile(f, 'Super ADMIN', false, null)->>'error' = 'name_reserved', 'ad: "admin" (böyük hərf)');
  perform tests.ok(public.settings_profile(t, 'Karyeram Müəllimi', false, null)->>'display_name' = 'Karyeram Müəllimi', 'ad: müəllimə rəsmi söz icazəlidir');
  perform tests.ok(public.settings_profile(f, 'Ali pissöz', false, null)->>'error' = 'content_blocked', 'ad: termin süzgəci');
  perform tests.ok(public.settings_profile(f, 'Ali www.x', false, null)->>'error' = 'content_blocked', 'ad: keçid ad sahəsində content_blocked');
  -- Limit: dəqiqədə 3 dəyişmə (rədd olunan validasiya sayılmır, çünki limitdən əvvəldir).
  r := public.settings_profile(f, '  Aysel Məmmədova ', false, null);
  perform tests.ok(r->>'display_name' = 'Aysel Məmmədova', 'ad: trim edilir və yazılır');
  perform tests.ok(public.settings_profile(f, 'Aysel Məmmədova', false, null)->>'error' is null, 'ad: eyni dəyər limitə sayılmır');
  perform tests.ok(public.settings_profile(f, 'Aysel M', false, null)->>'error' is null, 'ad: 2-ci dəyişmə');
  perform tests.ok(public.settings_profile(f, 'Aysel Mə', false, null)->>'error' is null, 'ad: 3-cü dəyişmə');
  perform tests.ok(public.settings_profile(f, 'Aysel Məm', false, null)->>'error' = 'rate_limited', 'ad: dəqiqədə 4-cü dəyişmə rate_limited');
  perform tests.ok((select display_name from public.profiles where id = f) = 'Aysel Mə', 'ad: rədddən sonra dəyişmir');
  -- Bir çağırışda ad və istifadəçi adı: biri rədd olunsa heç biri yazılmır.
  perform tests.ok(public.settings_profile(t, 'Yeni ad', true, 'admin1')->>'error' = 'username_reserved', 'birgə: istifadəçi adı rədd');
  perform tests.ok((select display_name from public.profiles where id = t) = 'Karyeram Müəllimi', 'birgə: ad da yazılmır (atomik)');

  perform tests.ok(public.settings_profile('00000000-0000-0000-0000-0000000019a3', 'Yeni ad', false, null)->>'error' = 'suspended', 'dayandırılmış: yazı bağlıdır');
  perform tests.ok(public.settings_profile('00000000-0000-0000-0000-0000000019a4', 'Yeni ad', false, null)->>'error' = 'consent_required', 'razılıqsız: yazı bağlıdır');
end $$;

-- ============ 7. settings_get, məxfilik, bildirişlər ============
do $$
declare b uuid := '00000000-0000-0000-0000-0000000019a2'; r jsonb;
begin
  r := public.settings_get(b);
  perform tests.ok(r ?& array['no', 'display_name', 'username', 'username_next_change_at', 'avatar_path', 'is_private', 'show_in_feed',
                              'show_on_board', 'notify', 'premium', 'role'], 'settings_get: bütün sahələr');
  perform tests.ok(r->>'role' = 'student' and not (r->>'premium')::boolean and (r->>'no')::bigint > 0, 'settings_get: rol, paket, nömrə');
  perform tests.ok(r->'username_next_change_at' = 'null'::jsonb, 'settings_get: heç vaxt dəyişməyibsə növbəti tarix null');
  perform tests.ok(public.settings_get(gen_random_uuid())->>'error' = 'no_profile', 'settings_get: profil yoxdur');
  perform tests.ok(public.settings_get('00000000-0000-0000-0000-0000000019a3')->>'error' is null, 'settings_get: dayandırılmış da oxuyur');

  r := public.settings_privacy(b, true, null);
  perform tests.ok((r->>'is_private')::boolean and (r->>'show_in_feed')::boolean, 'məxfilik: null = dəyişmə');
  r := public.settings_privacy(b, null, false);
  perform tests.ok((r->>'is_private')::boolean and not (r->>'show_in_feed')::boolean, 'məxfilik: ikinci sahə');
  perform tests.ok(public.settings_privacy(b, null, false)->>'error' is null, 'məxfilik: idempotent');
  perform tests.ok(public.settings_privacy('00000000-0000-0000-0000-0000000019a3', true, null)->>'error' = 'suspended', 'məxfilik: dayandırılmış');

  r := public.settings_notify(b, '{"likes": false, "reminder_hour": 7, "naməlum": true, "comments": null}');
  perform tests.ok(r->'notify' = '{"likes":false,"comments":true,"friend_requests":true,"streak_reminder":true,"reminder_hour":7}'::jsonb,
                   'bildiriş: birləşdirmə, naməlum açar və null atılır');
  perform tests.ok(public.settings_notify(b, '{"reminder_hour": 24}')->>'error' = 'bad_notify', 'bildiriş: saat 0..23');
  perform tests.ok(public.settings_notify(b, '{"reminder_hour": 7.5}')->>'error' = 'bad_notify', 'bildiriş: saat tam ədəd');
  perform tests.ok(public.settings_notify(b, '{"likes": "yes"}')->>'error' = 'bad_notify', 'bildiriş: boolean olmalıdır');
  perform tests.ok(public.settings_notify(b, '[1]')->>'error' = 'bad_notify', 'bildiriş: obyekt olmalıdır');
  perform tests.ok((select notify->>'reminder_hour' from public.profiles where id = b) = '7', 'bildiriş: rədd yazmır');
end $$;

-- ============ 8. Avatar ============
do $$
declare b uuid := '00000000-0000-0000-0000-0000000019a2'; r jsonb;
  p1 text := 'a/' || gen_random_uuid() || '.jpg'; p2 text := 'a/' || gen_random_uuid() || '.jpg';
begin
  perform tests.ok(public.set_avatar(b, 'a/x.jpg')->>'error' = 'bad_path', 'avatar: yol formatı');
  perform tests.ok(public.set_avatar(b, 'b/' || gen_random_uuid() || '.jpg')->>'error' = 'bad_path', 'avatar: yalnız a/ prefiksi');
  perform tests.ok(public.set_avatar(b, upper(p1))->>'error' = 'bad_path', 'avatar: böyük hərfli UUID rədd');
  r := public.set_avatar(b, p1);
  perform tests.ok(r->>'avatar_path' = p1 and r->'old_path' = 'null'::jsonb, 'avatar: ilk yükləmə, köhnə yol yoxdur');
  r := public.set_avatar(b, p2);
  perform tests.ok(r->>'old_path' = p1, 'avatar: dəyişəndə köhnə yol qaytarılır (Edge faylı silir)');
  perform tests.ok(public.set_avatar(b, 'a/' || gen_random_uuid() || '.jpg')->>'error' = 'rate_limited', 'avatar: dəqiqədə 2-dən çox rate_limited');
  perform tests.ok((select avatar_path from public.profiles where id = b) = p2, 'avatar: rədd yolu dəyişmir');
  r := public.clear_avatar(b);
  perform tests.ok(r->>'old_path' = p2 and (select avatar_path is null from public.profiles where id = b), 'avatar: silmə köhnə yolu qaytarır');
  perform tests.ok(public.clear_avatar(b)->'old_path' = 'null'::jsonb, 'avatar: təkrar silmə idempotent');
  perform tests.ok(public.set_avatar('00000000-0000-0000-0000-0000000019a3', p1)->>'error' = 'suspended', 'avatar: dayandırılmış');
end $$;

-- ============ 9. Hesab təhlükəsizliyi ============
do $$
declare r jsonb;
begin
  r := public.account_security('00000000-0000-0000-0000-0000000019a1');
  perform tests.ok(not (r->>'has_password')::boolean and r->>'email' = 'ay***@test.az' and r->'phone' = 'null'::jsonb,
                   'təhlükəsizlik: OTP istifadəçisi (NULL parol), e-poçt maskalı');
  perform tests.ok(not (public.account_security('00000000-0000-0000-0000-0000000019a2')->>'has_password')::boolean, 'təhlükəsizlik: boş sətir parol deyil');
  r := public.account_security('00000000-0000-0000-0000-0000000019a5');
  perform tests.ok((r->>'has_password')::boolean and r->>'phone' = '+99450*****67' and r->'email' = 'null'::jsonb, 'təhlükəsizlik: parollu, telefon maskalı');
  perform tests.ok(position('abcdefghij' in r::text) = 0, 'təhlükəsizlik: parol heşi cavabda yoxdur');
  perform tests.ok(public.account_security(gen_random_uuid())->>'error' = 'no_profile', 'təhlükəsizlik: profil yoxdur');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
