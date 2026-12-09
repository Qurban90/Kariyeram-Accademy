-- Son təhlükəsizlik rəyinin düzəlişləri (migrasiya 20261209000008_final_review), adlar və mətn süzgəcləri:
-- 1  təmiz kiril yazılışla rəsmi söz (Модератор, админ, карьерам …): fonetik transliterasiya + kiril siyahısı;
--    adi kiril və Azərbaycan adları keçir; eyni yoxlama ayarlarda, razılıqda (account/consent) və qeydiyyatda.
-- 8  söz sərhədi: "Sadmin Quliyev", "Teymur Staffordov" keçir; Root, System, Sistem, Rəsmi, Resmi, Official rədd.
-- 6  qadağan söz süzgəci: birləşən diakritik işarə, boşluq/nöqtə ilə bölünmüş hərflər, kiril б (yalnız uydurma terminlər).
-- 7  keçid süzgəci struktur: istənilən host.tld (2–24 hərf), tam enli/ideoqrafik/mötərizəli nöqtə, "dot"/"nöqtə" sözü,
--    qısaldıcı və messencer hostları; adi cümlələr ("Sağ ol.Təbriklər", "saat 10.30", "100.5 bal") keçir.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000031' || c)::uuid, 'u31' || c || '@test.az', jsonb_build_object('display_name', n)
from (values ('a1', 'Aysel Məmmədova'), ('b1', 'Bəxtiyar Əliyev'), ('c1', 'Müəllim Otuzbir')) v (c, n);
update public.profiles set role = 'teacher' where id = '00000000-0000-0000-0000-0000000031c1';
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000031%';
create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000031' || c)::uuid $$;
create function pg_temp.rl() returns void language sql as $$ delete from public.public_rate_hits; delete from public.public_rate_days; $$;
create function pg_temp.name(p_user uuid, p text) returns text language plpgsql as $$
begin
  perform pg_temp.rl();
  return coalesce(public.settings_profile(p_user, p, false, null)->>'error', 'ok');
end $$;

-- ============ 1. Kiril rəsmi sözlər ============
do $$
declare a uuid := pg_temp.u('a1'); v text;
begin
  -- Rəyçinin tapdığı beş ad və digər kiril rol sözləri.
  foreach v in array array['Модератор', 'модератор', 'админ', 'Админ', 'Админ Бек', 'карьерам', 'Карьерам', 'Кариерам', 'Карйерам',
                           'Администратор', 'Поддержка', 'Служба поддержки', 'Учитель', 'Учитель Алиев', 'Преподаватель',
                           'Официальный', 'Официальный аккаунт', 'Мод ератор', 'Кар ьерам', 'Академия Карьерам', 'Рут', 'Система'] loop
    perform tests.ok(pg_temp.name(a, v) = 'name_reserved', '1: kiril rəsmi söz rədd: ' || v);
  end loop;
  -- Azərbaycan kiril hərfləri (ә, ҝ, ј …) icazə siyahısında deyil: hər halda rədd (bad_displayName).
  perform tests.ok(pg_temp.name(a, 'Ҝаријерам') <> 'ok' and pg_temp.name(a, 'Мүәллим') <> 'ok', '1: Azərbaycan kiril hərfli rəsmi söz də keçmir');
  -- 15 adi kiril adı keçir və olduğu kimi saxlanır.
  foreach v in array array['Алиев', 'Мамедова', 'Гусейнов', 'Рашад', 'Айтен', 'Нигяр', 'Эльчин', 'Севиндж', 'Камран', 'Лейла',
                           'Тимур', 'Фарид', 'Самира', 'Орхан', 'Наргиз', 'Рашад Алиев', 'Самира Гусейнова', 'Эльчин Мамедов'] loop
    perform tests.ok(pg_temp.name(a, v) = 'ok', '1: adi kiril adı keçir: ' || v);
    perform tests.ok((select display_name from public.profiles where id = a) = v, '1: olduğu kimi saxlanır: ' || v);
  end loop;
  -- Razılıq ekranı (account/consent) eyni yoxlamadan keçir.
  perform pg_temp.rl();
  perform tests.ok(public.accept_consents(a, array['terms'], 'Модератор')->>'error' = 'name_reserved', '1: razılıq: Модератор rədd');
  perform pg_temp.rl();
  perform tests.ok(public.accept_consents(a, array['terms'], 'Админ Бек')->>'error' = 'name_reserved', '1: razılıq: Админ Бек rədd');
  perform pg_temp.rl();
  perform tests.ok(public.accept_consents(a, array['terms'], 'Нигяр')->>'error' is null, '1: razılıq: adi kiril adı keçir');
  -- Müəllim rol sözünü işlədə bilər (server rol nişanı).
  perform tests.ok(pg_temp.name(pg_temp.u('c1'), 'Учитель Фарид') = 'ok', '1: müəllimə kiril rol sözü icazəlidir');
end $$;
-- Qeydiyyat trigger-i: uyğunsuz ad saxlanmır ("Tələbə N").
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000031d1', 'd31@test.az', '{"display_name":"Модератор"}'),
  ('00000000-0000-0000-0000-0000000031d2', 'e31@test.az', '{"display_name":"карьерам"}'),
  ('00000000-0000-0000-0000-0000000031d3', 'f31@test.az', '{"display_name":"Лейла"}');
do $$
begin
  perform tests.ok((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000031d1') = '', '1: qeydiyyat: Модератор saxlanmır');
  perform tests.ok((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000031d2') = '', '1: qeydiyyat: карьерам saxlanmır');
  perform tests.ok((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000031d3') = 'Лейла', '1: qeydiyyat: Лейла saxlanır');
end $$;

-- ============ 8. Söz sərhədi: yalançı müsbət və yeni qadağan sözlər ============
do $$
declare a uuid := pg_temp.u('b1'); v text;
begin
  foreach v in array array['Sadmin Quliyev', 'Teymur Staffordov', 'Rəsmiyyə Əliyeva', 'Mustafa İsmayılov', 'Murad Minayev', 'Dəstəgül Rzayeva',
                           'Rustam Rootov'] loop
    perform tests.ok(pg_temp.name(a, v) = 'ok', '8: adi ad keçir: ' || v);
  end loop;
  foreach v in array array['Root', 'System', 'Sistem', 'Rəsmi', 'Resmi', 'Official', 'Rəsmi Hesab', 'Staff', 'Staff Az', 'Ali Admin',
                           'Superadmin', 'Admin', 'Adminov', 'S.t.a.f.f', 'R00t', 'Sys tem', 'Kareram', 'Karieram', 'Mysupport',
                           'Bestteacher', 'Moderatorka'] loop
    perform tests.ok(pg_temp.name(a, v) = 'name_reserved', '8: rədd: ' || v);
  end loop;
end $$;

-- ============ İstifadəçi adı: fonetik yazılışlar ============
do $$
declare v text;
begin
  foreach v in array array['kareram', 'karieram', 'kareram.az', 'podderjka', 'ucitel', 'prepodavatel', 'sistem', 'administrator'] loop
    perform tests.ok(public._username_check(v) = 'username_reserved', 'istifadəçi adı: ' || v || ' → username_reserved');
  end loop;
  foreach v in array array['aysel', 'leyla', 'karim', 'kamran', 'erasmus', 'sistemli.ali'] loop
    perform tests.ok(public._username_check(v) is null, 'istifadəçi adı: adi ad keçir: ' || v);
  end loop;
end $$;

-- ============ 6. Qadağan söz süzgəci (uydurma terminlər) ============
do $$
declare v text;
begin
  insert into public.moderation_terms (term) values ('qəbdemo'), ('demosoyus');
  perform tests.ok(public._text_ok(U&'q\0259b\0301demo') = 'content_blocked', '6: birləşən işarə (U+0301) söz içində');
  perform tests.ok(public._text_ok(U&'q\0259bdem\0308o') = 'content_blocked', '6: birləşən umlaut (U+0308) söz içində');
  perform tests.ok(public._text_ok('q ə b d e m o') = 'content_blocked', '6: boşluqla bölünmüş hərflər');
  perform tests.ok(public._text_ok('q.ə.b.d.e.m.o') = 'content_blocked', '6: nöqtə ilə bölünmüş hərflər');
  perform tests.ok(public._text_ok('q-ə-b_d*e*m*o') = 'content_blocked', '6: başqa ayırıcılar');
  perform tests.ok(public._text_ok('qəb demo') = 'content_blocked', '6: qısa hissəyə bölünmüş söz');
  perform tests.ok(public._text_ok(U&'q\0259\0431demo') = 'content_blocked', '6: kiril б (b əvəzinə)');
  perform tests.ok(public._text_ok(U&'\0434\0435\043C\043E\0441\043E\0439\0443\0441') = 'content_blocked', '6: tam kiril yazılış (демосойус)');
  perform tests.ok(public._text_ok(U&'Q\0259B DEMO') = 'content_blocked', '6: böyük hərf + bölünmə');
  -- Yalançı müsbət yoxdur: termin iki uzun sözün sərhədindən keçəndə və adi sözlərdə.
  foreach v in array array['qəbul demokratiya', 'Qəbul imtahanı demo variantı', 'Demo soyuq idi', 'Sağ ol, təbriklər!', 'göz qabağında demək olar'] loop
    perform tests.ok(public._text_ok(v) is null, '6: adi mətn keçir: ' || v);
  end loop;
end $$;

-- ============ 7. Keçid süzgəci (struktur) ============
do $$
declare v text;
begin
  foreach v in array array['baxın evil.io', 'bit.ly/abc', 'wa.me/994501234567', 't. me/kanal', 't .me/kanal', 'evil[.]com', 'evil(.)com',
                           'evil [dot] com', U&'evil\3002com', U&'evil\FF61com', U&'evil\FF65com', U&'evil\30FBcom', U&'evil\00B7com',
                           U&'evil\FF0Ecom', 'evil dot com', 'evil DOT com', 'evil nöqtə com', 'evil noqte az', 'yaz ali@mail.ru',
                           'site.xyz', '1xbet.com', 'EVIL.COM', 'sub.evil.online', 'evil . com', 'evil.photography', 'goo.gl/x',
                           'x.com/ad', 'kanal: t.me', 'cutt.ly/z', 'Mənə yaz: ali.veli@gmail.com', U&'\FF45\FF56\FF49\FF4C.com',
                           U&'evil.c\043Em', 'http://x', 'www.example'] loop
    perform tests.ok(public._text_ok(v) = 'link_not_allowed', '7: keçid rədd: ' || v);
  end loop;
  foreach v in array array['Sağ ol.Təbriklər', 'saat 10.30', '100.5 bal', 'Təbriklər! Sağ ol.', 'M. Əliyev', '2.ci yer', '10.cu sual',
                           'A.Babayev çox sağ ol', 'Bu nöqtə vacibdir', 'Ən vacib nöqtə budur', 'Ok. Sabah görüşərik', 'Əla.Sabah görüşək',
                           '3.5 saat oxudum', 'Q.1-də səhv var', 'Bravo!!! 95.5%', 'Salam. Necəsən?', 'Привет. Как дела?', 'e.g. belə'] loop
    perform tests.ok(public._text_ok(v) is null, '7: adi mətn keçir: ' || v);
  end loop;
end $$;

-- ============ Şərh marşrutu: yeni süzgəclər tətbiq olunur ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('b1'); ev bigint;
begin
  perform pg_temp.rl();
  insert into public.friendships (user_a, user_b, requested_by, state, responded_at) values (least(a, b), greatest(a, b), a, 'accepted', now());
  insert into public.feed_events (user_id, kind, scope, level, payload) values (a, 'solved', '', 50, '{"total":50}') returning id into ev;
  perform tests.ok(public.feed_comment_add(b, ev, 'yaz evil[.]com', gen_random_uuid())->>'error' = 'link_not_allowed', 'şərh: mötərizəli nöqtə → link_not_allowed');
  perform tests.ok(public.feed_comment_add(b, ev, 'q ə b d e m o', gen_random_uuid())->>'error' = 'content_blocked', 'şərh: bölünmüş termin → content_blocked');
  perform tests.ok(not (public.feed_comment_add(b, ev, 'Sağ ol.Təbriklər, saat 10.30-da', gen_random_uuid()) ? 'error'), 'şərh: adi mətn qəbul olunur');
end $$;

-- ============ İcazələr ============
do $$
declare f text;
begin
  foreach f in array array['public._name_translit(text)', 'public._reserved_tokens(text)', 'public._reserved_name(text)',
                           'public._text_compact(text)', 'public._link_form(text)', 'public._name_hash(text)', 'public._scrub_identity(uuid)'] loop
    perform tests.ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
                     and has_function_privilege('service_role', f, 'execute'), f || ': yalnız service_role');
  end loop;
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
