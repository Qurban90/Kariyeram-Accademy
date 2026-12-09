-- S3–S4 rəyinin düzəlişləri (migrasiya 20261209000007_review_s3s4): I1 cooldown blok/blokdan çıxma ilə sıfırlanmır,
-- I2 ad icazə siyahısı + NFKC + ayırıcısız skelet, I3 şərh simvolları və skelet süzgəci, M1 clientId başqa hadisə ilə,
-- M3 dayandırılmış hədəf, M4 ad cəhdi limiti, M5 razılığın dəstlə yoxlanması (nəticə eynidir). Paralel blok: 30.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000029' || c)::uuid, 'u29' || c || '@test.az', jsonb_build_object('display_name', n)
from (values ('a1', 'Aysel Məmmədova'), ('b1', 'Bəxtiyar Əliyev'), ('c1', 'Cavid Həsənov'), ('d1', 'Dilarə Quliyeva'),
             ('e1', 'Elvin Rzayev'), ('f1', 'Fidan Kərimova')) v (c, n);
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000029%';
create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000029' || c)::uuid $$;
create function pg_temp.no(c text) returns bigint language sql stable as $$ select student_no from public.profiles where id = pg_temp.u(c) $$;
create function pg_temp.rl() returns void language sql as $$ delete from public.public_rate_hits; delete from public.public_rate_days; $$;
create function pg_temp.name(p_user uuid, p text) returns text language plpgsql as $$
begin
  perform pg_temp.rl();
  return coalesce(public.settings_profile(p_user, p, false, null)->>'error', 'ok');
end $$;

-- ============ I1. Cooldown blok/blokdan çıxma, ləğv, silmə ilə sıfırlanmır ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('b1'); nb bigint := pg_temp.no('b1'); na bigint := pg_temp.no('a1'); n0 int;
begin
  perform pg_temp.rl();
  perform tests.ok(public.friend_request(a, nb)->>'relation' = 'outgoing', 'I1: A → B sorğu');
  perform tests.ok(public.friend_respond(b, na, false)->>'relation' = 'none', 'I1: B rədd edir');
  perform tests.ok(public.friend_request(a, nb)->>'error' = 'request_cooldown', 'I1: A dərhal → request_cooldown');
  -- Rəydə təkrarlanan ardıcıllıq: A bloklayır, blokdan çıxarır, yenidən sorğu.
  perform tests.ok((public.block_set(a, nb, true)->>'blocked')::boolean and not (public.block_set(a, nb, false)->>'blocked')::boolean, 'I1: A blok + blokdan çıxma');
  n0 := (select count(*) from public.notifications where user_id = b and actor_id = a);
  perform tests.ok((select state = 'declined' and responded_at is not null from public.friendships where user_a = least(a, b) and user_b = greatest(a, b)),
                   'I1: rədd sətri (responded_at) blokdan sonra qalır');
  perform tests.ok(public.friend_request(a, nb)->>'error' = 'request_cooldown', 'I1: blok/blokdan çıxmadan sonra da request_cooldown');
  perform tests.ok((select count(*) from public.notifications where user_id = b and actor_id = a) = n0, 'I1: B yeni bildiriş almır');
  -- Güzgü: B (rədd edən) bloklayır və çıxarır.
  perform public.block_set(b, na, true); perform public.block_set(b, na, false);
  perform tests.ok(public.friend_request(a, nb)->>'error' = 'request_cooldown', 'I1 güzgü: B blok/blokdan çıxma da cooldown-u sıfırlamır');
  -- Göndərənin ləğv və silmə çağırışları da sıfırlamır.
  perform public.friend_cancel(a, nb); perform public.friend_remove(a, nb);
  perform tests.ok(public.friend_request(a, nb)->>'error' = 'request_cooldown', 'I1: cancel/remove sonra da cooldown');
  -- 30 gün keçəndən sonra yenidən mümkündür.
  update public.friendships set responded_at = now() - interval '31 days' where user_a = least(a, b) and user_b = greatest(a, b);
  perform tests.ok(public.friend_request(a, nb)->>'relation' = 'outgoing', 'I1: 30 gündən sonra sorğu mümkündür');
end $$;

-- ============ I2. Ad: icazə siyahısı, NFKC, ayırıcısız skelet ============
do $$
declare a uuid := pg_temp.u('c1'); v text;
begin
  -- Rəydə qəbul olunmuş bütün yan keçidlər rədd olunur.
  perform tests.ok(pg_temp.name(a, U&'Kary\180Beram') = 'bad_displayName', 'I2: Monqol variant seçicisi (U+180B)');
  perform tests.ok(pg_temp.name(a, U&'Kary\+0E0100eram') = 'bad_displayName', 'I2: variant seçicisi VS17 (U+E0100)');
  perform tests.ok(pg_temp.name(a, U&'Kary\17B4eram') = 'bad_displayName', 'I2: Khmer U+17B4');
  perform tests.ok(pg_temp.name(a, U&'Moder\180Bator') = 'bad_displayName', 'I2: Moder+U+180B+ator');
  perform tests.ok(pg_temp.name(a, U&'\FF2B\FF41\FF52\FF59\FF45\FF52\FF41\FF4D') = 'name_reserved', 'I2: tam enli Ｋａｒｙｅｒａｍ (NFKC → Karyeram)');
  perform tests.ok(pg_temp.name(a, U&'\+01D40A\+01D41A\+01D42B\+01D432\+01D41E\+01D42B\+01D41A\+01D426') = 'name_reserved', 'I2: riyazi qalın 𝐊𝐚𝐫𝐲𝐞𝐫𝐚𝐦');
  perform tests.ok(pg_temp.name(a, U&'\1D00\1D05\1D0D\026A\0274') = 'bad_displayName', 'I2: kiçik böyük hərflər ᴀᴅᴍɪɴ');
  perform tests.ok(pg_temp.name(a, U&'K\0561ryeram') = 'bad_displayName', 'I2: erməni ա');
  perform tests.ok(pg_temp.name(a, U&'Kary\00A0eram') = 'name_reserved', 'I2: NBSP ilə bölünmüş (NFKC → boşluq, ayırıcısız skelet)');
  perform tests.ok(pg_temp.name(a, 'Kary eram') = 'name_reserved' and pg_temp.name(a, 'Kary.eram') = 'name_reserved'
                   and pg_temp.name(a, 'Kary-eram') = 'name_reserved', 'I2: boşluq/nöqtə/defislə iki ≥ 4 hərfli hissə');
  perform tests.ok(pg_temp.name(a, 'Mode rator') = 'name_reserved' and pg_temp.name(a, 'Offi cial') = 'name_reserved'
                   and pg_temp.name(a, 'Acca demy') = 'name_reserved', 'I2: digər uzun rəsmi sözlər ayırıcısız tutulur');
  perform tests.ok(pg_temp.name(a, 'Aysel 😀') = 'bad_displayName' and pg_temp.name(a, 'Aysel_M') = 'bad_displayName'
                   and pg_temp.name(a, '-Aysel') = 'bad_displayName' and pg_temp.name(a, 'A1') = 'bad_displayName', 'I2: emoji, alt xətt, ayırıcı ilə başlama, < 2 hərf');
  -- Qərar: "Adminov" tipli soyadlar rədd qalır (name_reserved, aydın mətn); "Accademy" olan istənilən ad rədd.
  perform tests.ok(pg_temp.name(a, 'Elçin Adminov') = 'name_reserved', 'I2 qərar: Adminov → name_reserved');
  perform tests.ok(pg_temp.name(a, 'Aysel Accademy') = 'name_reserved', 'I2: "Accademy" olan ad rədd');
  -- 20 adi Azərbaycan adı keçir və olduğu kimi saxlanır; qısa sözlər ayırıcısız yoxlanmadığı üçün "Murad Minayev" keçir.
  foreach v in array array['Aysel Məmmədova', 'Leyla Əliyeva', 'Günay Hüseynova', 'Rəşad Quliyev', 'Səbinə İsmayılova', 'Elçin Kərimov',
                           'Nərmin Həsənova', 'Tural Babayev', 'Orxan Cəfərov', 'Xədicə Rzayeva', 'Kamran Nəsirov', 'Fərid Əhmədov',
                           'Mədinə Sadıqova', 'İlkin Abbasov', 'Şahin Mustafayev', 'Çingiz Qasımov', 'Ülvi Bağırov', 'Murad Minayev',
                           'Əli-Heydər Məmmədov', 'M. Əliyev', 'Günel O''Neyl', 'Zəhra Mirzəyeva', 'Tələbə 8'] loop
    perform tests.ok(pg_temp.name(a, v) = 'ok', 'I2: adi ad keçir: ' || v);
    perform tests.ok((select display_name from public.profiles where id = a) = v, 'I2: olduğu kimi saxlanır: ' || v);
  end loop;
  perform tests.ok(pg_temp.name(a, U&'\FF21\FF59\FF53\FF45\FF4C Məmmədova') = 'ok', 'I2: tam enli adi ad keçir');
  perform tests.ok((select display_name from public.profiles where id = a) = 'Aysel Məmmədova', 'I2: tam enli ad NFKC ilə saxlanır');
  perform tests.ok(pg_temp.name(a, 'Айсель Мамедова') = 'ok' and pg_temp.name(a, U&'Ays\0435l Məmmədova') = 'name_mixed_script', 'I2: təmiz kiril olar, qarışıq yox');
  -- Razılıq ekranı və qeydiyyat eyni yoxlamadan keçir.
  perform pg_temp.rl();
  perform tests.ok(public.accept_consents(a, array['terms'], U&'\FF2B\FF41\FF52\FF59\FF45\FF52\FF41\FF4D')->>'error' = 'name_reserved', 'I2: razılıq: tam enli rəsmi söz');
  perform tests.ok(public.accept_consents(a, array['terms'], U&'Kary\180Beram')->>'error' = 'bad_name', 'I2: razılıq: görünməz variant seçicisi');
end $$;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000029d9', 'z29@test.az', jsonb_build_object('display_name', U&'\+01D40A\+01D41A\+01D42B\+01D432\+01D41E\+01D42B\+01D41A\+01D426')),
  ('00000000-0000-0000-0000-0000000029d8', 'y29@test.az', jsonb_build_object('display_name', U&'\FF21\FF59\FF53\FF45\FF4C'));
do $$
begin
  perform tests.ok((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000029d9') = '', 'I2: qeydiyyat: riyazi qalın rəsmi söz saxlanmır');
  perform tests.ok((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000029d8') = 'Aysel', 'I2: qeydiyyat: NFKC ilə saxlanır');
end $$;

-- ============ M4. Ad yoxlaması cəhdləri limitlidir ============
do $$
declare a uuid := pg_temp.u('d1'); i int;
begin
  perform pg_temp.rl();
  for i in 1..10 loop
    perform tests.ok(public.settings_profile(a, 'Admin Sınaq ' || i, false, null)->>'error' = 'name_reserved', 'M4: cəhd ' || i || ' cavablanır');
  end loop;
  perform tests.ok(public.settings_profile(a, 'Admin Sınaq 11', false, null)->>'error' = 'rate_limited', 'M4: 11-ci cəhd dəqiqədə → rate_limited');
  perform tests.ok(public.settings_profile(a, 'Dilarə Yeni', false, null)->>'error' = 'rate_limited', 'M4: limit doğru adı da bağlayır (sınaq üsulu bağlanır)');
  perform pg_temp.rl();
  perform tests.ok(public.settings_profile(a, 'Dilarə Quliyeva', false, null)->>'error' is null, 'M4: eyni ad (dəyişiklik yox) cəhd sayılmır');
end $$;

-- ============ I3. Şərh: simvollar və skelet süzgəci ============
do $$
declare a uuid := pg_temp.u('a1'); e uuid := pg_temp.u('e1'); ev bigint; r jsonb; body text;
begin
  perform pg_temp.rl();
  insert into public.friendships (user_a, user_b, requested_by, state, responded_at) values (least(a, e), greatest(a, e), a, 'accepted', now());
  insert into public.feed_events (user_id, kind, scope, level, payload) values (a, 'solved', '', 50, '{"total":50}') returning id into ev;
  insert into public.moderation_terms (term) values ('demosoyus');
  perform tests.ok(public.feed_comment_add(e, ev, U&'salam \202Emalas', gen_random_uuid())->>'error' = 'bad_chars', 'I3: RLO (U+202E) rədd');
  perform tests.ok(public.feed_comment_add(e, ev, U&'evil.c\200Bom', gen_random_uuid())->>'error' = 'bad_chars', 'I3: evil.c + ZWSP + om rədd');
  perform tests.ok(public.feed_comment_add(e, ev, U&'demo\200Bsoyus', gen_random_uuid())->>'error' = 'bad_chars', 'I3: termin içində ZWSP rədd');
  perform tests.ok(public.feed_comment_add(e, ev, U&'a\0007b', gen_random_uuid())->>'error' = 'bad_chars'
                   and public.feed_comment_add(e, ev, U&'a\FE00b', gen_random_uuid())->>'error' = 'bad_chars'
                   and public.feed_comment_add(e, ev, U&'a\180Bb', gen_random_uuid())->>'error' = 'bad_chars'
                   and public.feed_comment_add(e, ev, U&'a\200Db', gen_random_uuid())->>'error' = 'bad_chars'
                   and public.feed_comment_add(e, ev, U&'a\2066b\2069', gen_random_uuid())->>'error' = 'bad_chars', 'I3: Cc, VS1, Monqol FVS, hərflər arası ZWJ, bidi izolə');
  perform pg_temp.rl();
  perform tests.ok(public.feed_comment_add(e, ev, U&'h\0442tps://x.c\043Em', gen_random_uuid())->>'error' = 'link_not_allowed', 'I3: kiril oxşar hərfli keçid (hтtps://x.cоm)');
  perform tests.ok(public.feed_comment_add(e, ev, U&'\FF57\FF57\FF57.example', gen_random_uuid())->>'error' = 'link_not_allowed', 'I3: tam enli www');
  perform tests.ok(public.feed_comment_add(e, ev, U&'d\0435m\043Esoyus', gen_random_uuid())->>'error' = 'content_blocked', 'I3: kiril oxşar hərfli termin');
  perform tests.ok(public.feed_comment_add(e, ev, U&'\FF44\FF45\FF4D\FF4F\FF53\FF4F\FF59\FF55\FF53', gen_random_uuid())->>'error' = 'content_blocked', 'I3: tam enli termin');
  perform pg_temp.rl();
  body := U&'Təbriklər!\000Aİkinci sətir ❤\FE0F \+01F468\200D\+01F469\200D\+01F467 1\FE0F\20E3';
  r := public.feed_comment_add(e, ev, body, gen_random_uuid());
  perform tests.ok(r ? 'id' and (select c.body from public.feed_comments c where c.id = (r->>'id')::bigint) = body,
                   'I3: sətir sonu, ❤️, ailə emojisi (ZWJ), klaviş qəbul olunur və mətn olduğu kimi saxlanır');
  perform tests.ok(not (public.feed_comment_add(e, ev, U&'Salam\000D\000Adost', gen_random_uuid()) ? 'error'), 'I3: \r\n qəbul olunur');
  -- M1: eyni clientId başqa hadisə ilə.
  insert into public.feed_events (user_id, kind, scope, level, payload) values (a, 'solved', '', 200, '{"total":200}');
  perform pg_temp.rl();
  perform tests.ok(public.feed_comment_add(e, (select max(id) from public.feed_events where user_id = a), 'başqa', (select client_id from public.feed_comments where id = (r->>'id')::bigint))->>'error' = 'bad_clientId',
                   'M1: eyni clientId başqa hadisəyə → bad_clientId (köhnə şərh qaytarılmır)');
  perform tests.ok(public.feed_comment_add(e, ev, 'fərqli mətn', (select client_id from public.feed_comments where id = (r->>'id')::bigint))->>'id' = r->>'id',
                   'M1: eyni hadisə ilə təkrar → eyni şərh');
end $$;

-- ============ M3. Dayandırılmış hədəf ============
do $$
declare a uuid := pg_temp.u('a1'); e uuid := pg_temp.u('e1'); f uuid := pg_temp.u('f1'); nf bigint := pg_temp.no('f1'); ne bigint := pg_temp.no('e1');
begin
  perform pg_temp.rl();
  update public.profiles set suspended_until = now() + interval '1 day', username = 'elvin29' where id = e;
  perform tests.ok(public.profile_search(f, '#' || ne)->'result' = 'null'::jsonb and public.profile_search(f, '@elvin29')->'result' = 'null'::jsonb,
                   'M3: dost olmayan dayandırılmış istifadəçini tapmır (nömrə və ad)');
  perform tests.ok(public.profile_search(a, '#' || ne)->'result'->>'relation' = 'friend', 'M3: mövcud dost tapır');
  perform tests.ok(public.friend_request(f, ne)->>'error' = 'not_found', 'M3: dayandırılmışa yeni sorğu → not_found (olmayan kimi)');
  perform tests.ok(public.friend_request(a, ne)->>'relation' = 'friend' and public.profile_view(a, ne)->>'relation' = 'friend', 'M3: dostluq dəyişmir');
  update public.profiles set suspended_until = null where id = e;
  perform tests.ok(public.profile_search(f, '#' || ne)->'result' is not null and public.profile_search(f, '#' || ne)->'result' <> 'null'::jsonb
                   and public.friend_request(f, ne)->>'relation' = 'outgoing', 'M3: bərpadan sonra tapılır və sorğu alır');
end $$;

-- ============ M5. Razılıq dəstlə: nəticə tək yoxlama ilə eynidir ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('b1'); c uuid := pg_temp.u('c1'); d uuid := pg_temp.u('d1');
begin
  perform pg_temp.rl();
  insert into public.friendships (user_a, user_b, requested_by, state, responded_at)
  select least(a, x), greatest(a, x), x, 'accepted', now() from unnest(array[c, d]) x
  on conflict (user_a, user_b) do update set state = 'accepted', responded_at = now();
  update public.consents set revoked_at = now() where user_id = d;
  perform tests.ok((select array_agg(x order by x) from public._consented_ids(array[a, b, c, d]) t (x)) = (select array_agg(x order by x) from unnest(array[a, b, c, d]) x where public._consented(x)),
                   'M5: _consented_ids = _consented süzgəci');
  perform tests.ok(public._friends_count(a) = (select count(*) from public.friendships f where (f.user_a = a or f.user_b = a) and f.state = 'accepted'
                                                and public._consented(case when f.user_a = a then f.user_b else f.user_a end)), 'M5: _friends_count razılıqsız dostu saymır');
  perform tests.ok((public.friends_list(a, 'friends', null)->>'total')::int = public._friends_count(a), 'M5: friends_list total = _friends_count');
  insert into public.feed_events (user_id, kind, scope, level, payload) values (d, 'solved', '', 50, '{"total":50}'), (c, 'solved', '', 50, '{"total":50}');
  perform tests.ok(not exists (select 1 from jsonb_array_elements(public.feed_list(a, null)->'items') x where (x->'actor'->>'no')::bigint = pg_temp.no('d1'))
                   and exists (select 1 from jsonb_array_elements(public.feed_list(a, null)->'items') x where (x->'actor'->>'no')::bigint = pg_temp.no('c1')),
                   'M5: bülletendə razılıqsız dostun hadisəsi yoxdur, razılıqlınınkı var');
  -- Tələb olunan sənəd yoxdursa hamı razılıqlı sayılır (_consented ilə eyni).
  update public.legal_documents set required = false;
  perform tests.ok((select count(*) from public._consented_ids(array[a, b, c, d])) = 4 and public._consented(d), 'M5: tələb olunan sənəd yoxdursa hamı');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
