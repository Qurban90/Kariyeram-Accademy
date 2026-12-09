-- Gate 3 rəyi (migrasiya 20261209000013_link_strict): …11-dəki "böyük hərfli söz" istisnası hər böyük hərfli domeni
-- buraxırdı ("evil.Dev", "Evil.Tech"). Struktur qayda yenə hərf qeydiyyatından asılı deyil; istisna yalnız qısaltma
-- siyahısı (mr, mrs, ms, dr, prof, ok, məs), inisial, rəqəm və Azərbaycan hərfli söz (TLD deyil). Azərbaycan hərfli host +
-- tanış TLD ("Bəli.com") keçiddir. Testlər 19/24/29/30/31/36 dəyişmədən keçir.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;

do $$
declare v text;
begin
  foreach v in array array['evil.Dev', 'evil.Ws', 'evil.Cn', 'evil.Gov', 'Evil.Tech', 'evil.Fr', 'EVIL.COM', 'Evil.Com', 'Bəli.com',
                           'təhlükə.com', 'evil .com', 'evil,com', 'evil[.]com', U&'evil\3002com', 'evil dot com', 'bit.ly/x', 't.me/x',
                           'wa.me/994501234567', 'evil.dev', 'Sagol.Tebrikler', 'Evil.Photography', 'Mr.Com', 'Dr.Dev', 'Mr.C0m',
                           'Ok.evil.com', 'x.ok.photography', 'Mr.Ali.com', U&'evil.\0131nfo', U&'evil.\0130o', 'Привет.com',
                           'Şəhər.az', 'Əla.Shop', 'ÇOX.NET'] loop
    perform tests.ok(public._text_ok(v) = 'link_not_allowed', '38: keçid rədd: ' || v);
  end loop;
  foreach v in array array['Mr.Ali', 'Dr.Əliyev', 'Prof.Həsənov', 'və s.', 'məs. belə', 'saat 10.30', '100.5 bal', 'A.B. Əliyev',
                           'A.Əliyev', 'Sağ ol.Təbriklər', 'Bəli.Sağ ol', 'Əla.Çox sağ ol', 'ok.', 'Sağ ol...', '1.Sual 2.Cavab',
                           'Mrs.Smith', 'Ms.Leyla', 'Prof.Ali', 'Ok.Sabah', 'MR.ALI', 'b.e. 300-cü il', 'e.ə. 300-cü il', 'Məs.Bakı',
                           'Sağ ol.Qızlar', 'Sağ ol.İmtahan', 'Azərbaycan.azadlıq', 'Əla.Sabah görüşək', 'Bəli.Sabah'] loop
    perform tests.ok(public._text_ok(v) is null, '38: adi mətn keçir: ' || v);
  end loop;
  -- Şərh marşrutu eyni süzgəci işlədir.
  perform tests.ok(public._text_ok('Salam! Bax: evil.Dev') = 'link_not_allowed', '38: cümlə içində evil.Dev');
  -- Funksiya atributları və icazələr dəyişməyib.
  perform tests.ok((select prosecdef and proconfig = array['search_path=public'] from pg_proc where oid = 'public._text_ok(text)'::regprocedure),
                   '_text_ok: security definer + search_path=public');
  perform tests.ok((select not prosecdef from pg_proc where oid = 'public._link_pre(text)'::regprocedure), '_link_pre: invoker (əvvəlki kimi)');
  perform tests.ok(not has_function_privilege('authenticated', 'public._text_ok(text)', 'execute')
                   and not has_function_privilege('anon', 'public._link_pre(text)', 'execute')
                   and has_function_privilege('service_role', 'public._text_ok(text)', 'execute')
                   and has_function_privilege('service_role', 'public._link_pre(text)', 'execute'), '_text_ok/_link_pre: yalnız service_role');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
