-- Gate 3 auditi, Minor 3–5 (migrasiya 20261209000011_name_link_filters): kiçik L ilə rol sözü, transliterasiya
-- yazılışları, rəqəm şəkilçili rəsmi istifadəçi adları, Azərbaycan kiril hərfləri (icazəli + rol sözü yoxlaması),
-- boşluqlu/vergüllü/leet TLD-li keçidlər və "Mr.Ali" tipli yalançı müsbət. Testlər 19/23/29/30/31 dəyişmədən keçir
-- (əvvəlki yan keçidlər və adi ad siyahıları); burada yeni hallar.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000036' || c)::uuid, 'u36' || c || '@test.az', jsonb_build_object('display_name', n)
from (values ('a1', 'Aysel Məmmədova'), ('c1', 'Müəllim Otuzaltı')) v (c, n);
update public.profiles set role = 'teacher' where id = '00000000-0000-0000-0000-0000000036c1';
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000036%';
create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000036' || c)::uuid $$;
create function pg_temp.name(p_user uuid, p text) returns text language plpgsql as $$
begin
  delete from public.public_rate_hits; delete from public.public_rate_days;
  return coalesce(public.settings_profile(p_user, p, false, null)->>'error', 'ok');
end $$;

-- ============ 3. Rol sözü: kiçik L, transliterasiya, help ============
do $$
declare a uuid := pg_temp.u('a1'); v text;
begin
  foreach v in array array['ADMlN', 'OFFlClAL', 'Admln Bəy', 'Super ADMlN', 'Сапорт', 'Сапорт Бек', 'Оффишл', 'Helpdesk', 'Help', 'Help Desk',
                           'Sapport', 'Saport Az', 'Offishl', 'MUELLlM', 'KARlYERAM', 'Ofisial', 'Хелп'] loop
    perform tests.ok(pg_temp.name(a, v) = 'name_reserved', '3: rədd: ' || v);
  end loop;
  -- Adi adlar (l, i, help/port/ofis kimi hərf birləşmələri) keçir.
  foreach v in array array['Leyla Əliyeva', 'Almaz Quliyeva', 'Elmira Həsənova', 'Adil Məmmədov', 'İlham Əliyev', 'Elmin Hüseynli',
                           'Səlim Sistemov', 'Admiral Nəsibov', 'Helen Petrova', 'Sapporo Tanaka', 'Ofelya Rzayeva', 'Kamil Lətifov',
                           'Ülvi Muradlı', 'Xəlil Paşayev', 'Nofəl Səlimli', 'Elnur Allahverdiyev'] loop
    perform tests.ok(pg_temp.name(a, v) = 'ok', '3: adi ad keçir: ' || v);
  end loop;
  perform tests.ok(pg_temp.name(pg_temp.u('c1'), 'Helpdesk Müəllim') = 'ok', '3: müəllimə rol sözü icazəlidir');
end $$;

-- ============ 3. İstifadəçi adı: rəqəm/leet şəkilçili rəsmi sözlər ============
do $$
declare v text;
begin
  foreach v in array array['root1', 'r00t', 'r00t1', 'root_1', 'root.22', 'sistem1', 'system2', '5ystem', 'resmi1', 'helpdesk', 'help1',
                           'sapport', 'saport', 'offishl', 'staff7', 'destek1', 'teacher1', 'he1p'] loop
    perform tests.ok(public._username_check(v) = 'username_reserved', 'istifadəçi adı: ' || v || ' → username_reserved');
  end loop;
  foreach v in array array['aysel', 'leyla', 'rootov', 'root.ali', 'helpful', 'sapporo', 'sistemli.ali', 'ali2000', 'elmin1', 'leyla.07',
                           'systemov', 'helper', 'kamran99'] loop
    perform tests.ok(public._username_check(v) is null, 'istifadəçi adı: adi ad keçir: ' || v);
  end loop;
  -- Unikallıq/saxlama dəyişmir: müqayisə yalnız rol sözü üçündür (l → i saxlanan ada tətbiq olunmur).
  perform tests.ok(public._username_check('aiyel') is null and public._username_check('alyel') is null, 'istifadəçi adı: l/i fərqli adlardır');
end $$;

-- ============ 4. Azərbaycan kirili ============
do $$
declare a uuid := pg_temp.u('a1'); v text;
begin
  foreach v in array array['Әли Мәммәдов', 'Ҝүнел Әлијева', 'Һүсејн', 'Фәрһад', 'Ширин Һәсәнова', 'Тоғрул', 'Ҹаваншир', 'Јусиф', 'Өмәр',
                           'Үлвијјә'] loop
    perform tests.ok(pg_temp.name(a, v) = 'ok', '4: Azərbaycan kiril adı keçir: ' || v);
    perform tests.ok((select display_name from public.profiles where id = a) = v, '4: olduğu kimi saxlanır: ' || v);
  end loop;
  foreach v in array array['Мүәллим Әли', 'Мүәллим', 'Рәсми', 'Дәстәк', 'Ҝаријерам', 'Каријерам Академија', 'Админ Әли', 'Модератор Һәсән'] loop
    perform tests.ok(pg_temp.name(a, v) = 'name_reserved', '4: Azərbaycan kiril rol sözü rədd: ' || v);
  end loop;
  -- Kiril ә latın ə ilə eyni görünür: latınla qarışıq rədd.
  perform tests.ok(pg_temp.name(a, 'Әli Məmmədov') = 'name_mixed_script', '4: kiril Ә + latın: name_mixed_script');
  perform tests.ok(pg_temp.name(a, 'Һasan') = 'name_mixed_script', '4: kiril Һ + latın: name_mixed_script');
  perform tests.ok(public.accept_consents(a, array['terms'], 'Рәсми')->>'error' = 'name_reserved', '4: razılıq: Рәсми rədd');
end $$;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000036d1', 'd36@test.az', '{"display_name":"Мүәллим Әли"}'),
  ('00000000-0000-0000-0000-0000000036d2', 'e36@test.az', '{"display_name":"Әли Мәммәдов"}');
do $$
begin
  perform tests.ok((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000036d1') = '', '4: qeydiyyat: Мүәллим Әли saxlanmır');
  perform tests.ok((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000036d2') = 'Әли Мәммәдов', '4: qeydiyyat: Әли Мәммәдов saxlanır');
end $$;

-- ============ 5. Keçid süzgəci ============
do $$
declare v text;
begin
  foreach v in array array['evil .com', 'evil.c om', 'evil . c0m', 'evil,com', 'evil. com', 'evil.c0m', 'Evil .Com', 'evil.Com', 'evil .az',
                           'evil . a z', 'baxın evil. net', 'site .io', 'evil , com', 'evil ,ru', 'Mr.Ali evil.com', 'Mr.Ali.com', 'EVIL.COM',
                           'evil.c o m', 'yaz: evil .online', 'Goo.Gl/x', 'T.Me/kanal'] loop
    perform tests.ok(public._text_ok(v) = 'link_not_allowed', '5: keçid rədd: ' || v);
  end loop;
  foreach v in array array['Mr.Ali', 'Dr.Ali', 'Ok.Sabah', 'Sağ ol.Təbriklər', 'saat 10.30', '100.5 bal', 'A.B. Əliyev', 'və s.', 'məs. belə',
                           'Sağ ol. Az qaldı', 'Bəli,az qalıb', 'Salam. Net danışaq', 'Q1.10 sualı', '1,5 bal', 'Salam, necəsən?',
                           'Bu gün. Top oynadıq', 'Mr. Əliyev', 'e.g. belə', 'Ok. Sabah görüşərik', 'Təşəkkürlər,Müəllim', 'Bal: 95,5',
                           'Dərs 2.Mövzu', 'Sual 3.Cavab B', 'Yox, net', 'Bəli, me'] loop
    perform tests.ok(public._text_ok(v) is null, '5: adi mətn keçir: ' || v);
  end loop;
  perform tests.ok(not has_function_privilege('authenticated', 'public._link_pre(text)', 'execute')
                   and has_function_privilege('service_role', 'public._link_pre(text)', 'execute'), '_link_pre: yalnız service_role');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
