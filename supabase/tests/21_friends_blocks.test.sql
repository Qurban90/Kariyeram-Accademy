-- Dalğa 3, S3 "Dostluq və bildiriş" (CONTRACTS-WAVE-3 1.2, 2.2, 2.3, 5.3 "T8", 5.4, 9.1): friendships, user_blocks,
-- notifications, başqasının profili, axtarış, dostluq sorğusunun vəziyyət maşını, limitlər, bloklama, görünmə matrisi,
-- bildirişlər. Paralel sessiyalarla yarış testləri ayrıca fayldadır (22_friends_race: commit olunmuş sətir tələb edir).
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000021a1', 'a21@test.az', '{"display_name":"Aysel Məmmədova"}'),
  ('00000000-0000-0000-0000-0000000021a2', 'b21@test.az', '{"display_name":"Bəxtiyar Əliyev"}'),
  ('00000000-0000-0000-0000-0000000021a3', 'c21@test.az', '{"display_name":"Cavid Həsənov"}'),
  ('00000000-0000-0000-0000-0000000021a4', 'd21@test.az', '{"display_name":"Dayandırılmış Tələbə"}'),
  ('00000000-0000-0000-0000-0000000021a5', 'e21@test.az', '{"display_name":"Razılıqsız Tələbə"}'),
  ('00000000-0000-0000-0000-0000000021a6', 'f21@test.az', '{"display_name":"Fidan Quliyeva"}'),
  ('00000000-0000-0000-0000-0000000021a7', 'g21@test.az', '{"display_name":"Gülnar Abbasova"}'),
  ('00000000-0000-0000-0000-0000000021a8', 'h21@test.az', '{"display_name":"Həsən Bloklayan"}'),
  ('00000000-0000-0000-0000-0000000021c1', 't21@test.az', '{"display_name":"Müəllim Rəsmi"}');
-- Toplu istifadəçilər (limitlər, səhifələmə): 1100 nəfər.
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0021-' || lpad(i::text, 12, '0'))::uuid, 'bulk' || i || '@test.az', jsonb_build_object('display_name', '[DEMO] Toplu ' || i)
from generate_series(1, 1100) i;
update public.profiles set role = 'teacher' where id = '00000000-0000-0000-0000-0000000021c1';
update public.profiles set is_private = true where id = '00000000-0000-0000-0000-0000000021a3';
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles
 where (id::text like '00000000-0000-0000-0000-0000000021%' and id <> '00000000-0000-0000-0000-0000000021a5')
    or id::text like '00000000-0000-0000-0021-%';
update public.profiles set suspended_until = now() + interval '1 hour' where id = '00000000-0000-0000-0000-0000000021a4';

create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000021' || c)::uuid $$;
create function pg_temp.bulk(i int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0021-' || lpad(i::text, 12, '0'))::uuid $$;
create function pg_temp.no(p uuid) returns bigint language sql stable as $$ select student_no from public.profiles where id = p $$;
-- Bir tranzaksiyada now() sabitdir: hamısı "eyni dəqiqədir". Hər bölmə limit sayğaclarını sıfırdan başlayır.
create function pg_temp.rl() returns void language sql as $$ delete from public.public_rate_hits; delete from public.public_rate_days; $$;
-- Bütün RPC cavabları toplanır: sonda heç birində daxili UUID olmadığı yoxlanır.
create temp table outs (r jsonb) on commit drop;
create function pg_temp.o(r jsonb) returns jsonb language plpgsql as $$ begin insert into outs values (r); return r; end $$;
create function pg_temp.pv(v uuid, t uuid) returns jsonb language sql as $$ select pg_temp.o(public.profile_view(v, pg_temp.no(t))) $$;
create function pg_temp.req(v uuid, t uuid) returns jsonb language sql as $$ select pg_temp.o(public.friend_request(v, pg_temp.no(t))) $$;
create function pg_temp.pair(a uuid, b uuid) returns public.friendships language sql as $$
  select * from public.friendships where user_a = least(a, b) and user_b = greatest(a, b)
$$;
-- Toplu dostluq: v ilə toplu istifadəçilər [i1..i2] arasında, vəziyyət və "since" ilə.
create function pg_temp.mkfriends(v uuid, i1 int, i2 int, st text) returns void language sql as $$
  insert into public.friendships (user_a, user_b, requested_by, state, created_at, responded_at)
  select least(v, pg_temp.bulk(i)), greatest(v, pg_temp.bulk(i)), case when st = 'pending' then v else pg_temp.bulk(i) end, st,
         now() - make_interval(secs => i), case when st = 'accepted' then now() - make_interval(secs => i) end
  from generate_series(i1, i2) i
$$;

-- ============ 1. Sxem və bağlılıq ============
do $$
declare t text; f text;
begin
  foreach t in array array['public.friendships', 'public.user_blocks', 'public.notifications'] loop
    perform tests.ok((select relrowsecurity from pg_class where oid = t::regclass), t || ': RLS açıqdır');
    perform tests.ok(not exists (select 1 from pg_policies where schemaname || '.' || tablename = t), t || ': klient siyasəti yoxdur');
    perform tests.ok(not has_table_privilege('authenticated', t, 'select') and not has_table_privilege('anon', t, 'select')
                     and not has_table_privilege('authenticated', t, 'insert') and not has_table_privilege('authenticated', t, 'update')
                     and not has_table_privilege('authenticated', t, 'delete'), t || ': klient oxuya və yaza bilmir (bildiriş saxtası yoxdur)');
  end loop;
  foreach f in array array['public._blocked(uuid,uuid)', 'public._friends(uuid,uuid)', 'public._relation(uuid,uuid)', 'public._card(uuid,uuid)',
                           'public._user_by_no(bigint)', 'public._pair_key(uuid,uuid)', 'public._pair_lock(uuid,uuid)',
                           'public._notify(uuid,text,uuid,bigint,bigint)', 'public._friends_count(uuid)', 'public._milestones_public(uuid)',
                           'public._block_cleanup(uuid,uuid)', 'public._unread_count(uuid)', 'public.profile_view(uuid,bigint)',
                           'public.profile_search(uuid,text)', 'public.friend_request(uuid,bigint)', 'public.friend_cancel(uuid,bigint)',
                           'public.friend_respond(uuid,bigint,boolean)', 'public.friend_remove(uuid,bigint)', 'public.friends_list(uuid,text,text)',
                           'public.block_set(uuid,bigint,boolean)', 'public.blocks_list(uuid)', 'public.notifications_list(uuid,bigint)',
                           'public.notifications_read(uuid,bigint)', 'public.social_summary(uuid)'] loop
    perform tests.ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
                     and has_function_privilege('service_role', f, 'execute'), f || ': yalnız service_role');
  end loop;
  foreach t in array array['friendships_b', 'user_blocks_blocked', 'notifications_user', 'notifications_actor', 'notifications_event',
                           'notifications_comment', 'notifications_like_open', 'notifications_unread'] loop
    perform tests.ok(exists (select 1 from pg_indexes where schemaname = 'public' and indexname = t), 'indeks: ' || t);
  end loop;
end $$;
-- Cüt qaydası: user_a < user_b; requested_by cütdən biridir; vəziyyət siyahıdan; özünü bloklamaq olmaz.
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); c uuid := pg_temp.u('a3'); bad boolean;
begin
  begin insert into public.friendships (user_a, user_b, requested_by, state) values (greatest(a, b), least(a, b), a, 'pending'); bad := true;
  exception when check_violation then bad := false; end;
  perform tests.ok(not bad, 'cüt: user_a > user_b sətri rədd olunur (cütə bir sətir)');
  begin insert into public.friendships (user_a, user_b, requested_by, state) values (least(a, b), greatest(a, b), c, 'pending'); bad := true;
  exception when check_violation then bad := false; end;
  perform tests.ok(not bad, 'cüt: requested_by cütdən olmalıdır');
  begin insert into public.friendships (user_a, user_b, requested_by, state) values (least(a, b), greatest(a, b), a, 'blocked'); bad := true;
  exception when check_violation then bad := false; end;
  perform tests.ok(not bad, 'cüt: naməlum vəziyyət rədd olunur');
  begin insert into public.user_blocks (blocker_id, blocked_id) values (a, a); bad := true;
  exception when check_violation then bad := false; end;
  perform tests.ok(not bad, 'blok: özünü bloklamaq sətri rədd olunur');
end $$;

-- ============ 2. Dostluq sorğusunun vəziyyət maşını ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); f uuid := pg_temp.u('a6'); g uuid := pg_temp.u('a7'); r jsonb; fr public.friendships;
begin
  perform pg_temp.rl();
  r := pg_temp.req(a, a);
  perform tests.ok(r->>'error' = 'self_target', 'sorğu: özünə → self_target');
  r := pg_temp.o(public.friend_request(a, 9999999999));
  perform tests.ok(r->>'error' = 'not_found', 'sorğu: olmayan nömrə → not_found');
  r := pg_temp.req(a, pg_temp.u('a5'));
  perform tests.ok(r->>'error' = 'not_found', 'sorğu: razılıq verməmiş istifadəçi → not_found (olmayanla eyni)');
  r := pg_temp.req(a, b);
  perform tests.ok(r = '{"relation":"outgoing"}', 'sorğu: göndərildi → outgoing');
  fr := pg_temp.pair(a, b);
  perform tests.ok(fr.state = 'pending' and fr.requested_by = a and fr.responded_at is null, 'sorğu: bir pending sətir, göndərən A');
  r := pg_temp.req(a, b);
  perform tests.ok(r = '{"relation":"outgoing"}', 'sorğu: təkrar (idempotent) → outgoing');
  perform tests.ok((select count(*) from public.friendships where a in (user_a, user_b) and b in (user_a, user_b)) = 1, 'sorğu: təkrar ikinci sətir yaratmır');
  perform tests.ok((select count(*) from public.notifications where user_id = b and actor_id = a and kind = 'friend_request') = 1,
                   'bildiriş: alana bir friend_request, aktor göndərəndir (tokendən), təkrar ikinci bildiriş yaratmır');
  perform tests.ok(pg_temp.pv(b, a)->>'relation' = 'incoming' and pg_temp.pv(a, b)->>'relation' = 'outgoing', 'sorğu: B-də incoming, A-da outgoing');
  -- Qarşılıqlı sorğu = qəbul.
  r := pg_temp.req(b, a);
  perform tests.ok(r = '{"relation":"friend"}', 'sorğu: qarşı tərəfin gözləyən sorğusu varsa qəbul edir → friend');
  fr := pg_temp.pair(a, b);
  perform tests.ok(fr.state = 'accepted' and fr.responded_at is not null, 'sorğu: qəbul: accepted, responded_at');
  perform tests.ok((select count(*) from public.notifications where user_id = a and actor_id = b and kind = 'friend_accept') = 1, 'bildiriş: göndərənə friend_accept');
  perform tests.ok(pg_temp.req(a, b) = '{"relation":"friend"}', 'sorğu: dosta sorğu → friend (dəyişiklik yoxdur)');
  perform tests.ok(public._friends(a, b) and public._friends(b, a), '_friends: iki tərəfli');
  -- Ləğv: göndərən; alanın bildirişi silinir.
  perform pg_temp.rl();
  perform tests.ok(pg_temp.req(a, f) = '{"relation":"outgoing"}', 'ləğv: hazırlıq (A → F)');
  r := pg_temp.o(public.friend_cancel(a, pg_temp.no(f)));
  perform tests.ok(r = '{"relation":"none"}' and pg_temp.pair(a, f) is null, 'ləğv: sorğu silinir → none');
  perform tests.ok(not exists (select 1 from public.notifications where user_id = f and actor_id = a and kind = 'friend_request'), 'ləğv: alanın friend_request bildirişi silinir');
  perform tests.ok(public.friend_cancel(a, pg_temp.no(f)) = '{"relation":"none"}', 'ləğv: idempotent');
  perform tests.ok(public.friend_cancel(a, 9999999999)->>'error' = 'not_found', 'ləğv: olmayan istifadəçi → not_found');
  -- Ləğv olunmuş sorğunu qəbul etmək olmaz.
  r := pg_temp.o(public.friend_respond(f, pg_temp.no(a), true));
  perform tests.ok(r->>'error' = 'not_found' and pg_temp.pair(a, f) is null, 'cavab: ləğv olunmuş sorğunun qəbulu → not_found, dostluq yaranmır');
  -- Gələn sorğu yoxdursa cavab: not_found; öz göndərdiyini "qəbul" etmək olmaz.
  perform tests.ok(pg_temp.req(a, f) = '{"relation":"outgoing"}', 'cavab: hazırlıq');
  perform tests.ok(public.friend_respond(a, pg_temp.no(f), true)->>'error' = 'not_found', 'cavab: öz göndərdiyi sorğunu qəbul etmək olmaz → not_found');
  perform tests.ok((pg_temp.pair(a, f)).state = 'pending', 'cavab: öz sorğusunu qəbul cəhdi vəziyyəti dəyişmir');
  -- Rədd: declined, göndərən 30 gün təkrar göndərə bilmir; rədd edən özü göndərə bilər.
  r := pg_temp.o(public.friend_respond(f, pg_temp.no(a), false));
  perform tests.ok(r = '{"relation":"none"}' and (pg_temp.pair(a, f)).state = 'declined', 'rədd: declined → none');
  perform tests.ok(pg_temp.pv(a, f)->>'relation' = 'none' and pg_temp.pv(f, a)->>'relation' = 'none', 'rədd: hər iki tərəfdə none');
  perform tests.ok(public.friend_respond(f, pg_temp.no(a), true)->>'error' = 'not_found', 'rədd: rədd olunmuşu sonradan qəbul etmək olmaz');
  perform tests.ok(pg_temp.req(a, f)->>'error' = 'request_cooldown', 'rədd: göndərən 30 gün ərzində → request_cooldown');
  update public.friendships set responded_at = now() - interval '31 days' where user_a = least(a, f) and user_b = greatest(a, f);
  perform tests.ok(pg_temp.req(a, f) = '{"relation":"outgoing"}', 'rədd: 30 gündən sonra yenidən göndərmək olur');
  perform tests.ok((pg_temp.pair(a, f)).state = 'pending' and (pg_temp.pair(a, f)).responded_at is null, 'rədd: köhnə sətir yeni sorğuya çevrilir');
  perform tests.ok(public.friend_respond(f, pg_temp.no(a), false) = '{"relation":"none"}', 'rədd: yenidən rədd');
  perform tests.ok(pg_temp.req(f, a) = '{"relation":"outgoing"}' and (pg_temp.pair(a, f)).requested_by = f, 'rədd: rədd edən özü sorğu göndərə bilər');
  -- Dostluğu silmək.
  perform pg_temp.rl();
  perform tests.ok(pg_temp.req(g, a) = '{"relation":"outgoing"}' and public.friend_respond(a, pg_temp.no(g), true) = '{"relation":"friend"}', 'silmə: hazırlıq (A–G dost)');
  r := pg_temp.o(public.friend_remove(g, pg_temp.no(a)));
  perform tests.ok(r = '{"relation":"none"}' and pg_temp.pair(a, g) is null, 'silmə: dostluq silinir → none');
  perform tests.ok(public.friend_remove(g, pg_temp.no(a)) = '{"relation":"none"}', 'silmə: idempotent');
  perform tests.ok(public.friend_remove(g, 9999999999)->>'error' = 'not_found', 'silmə: olmayan istifadəçi → not_found');
  perform tests.ok(public.friend_remove(g, pg_temp.no(g))->>'error' = 'self_target', 'silmə: özünə → self_target');
  perform tests.ok(pg_temp.req(g, a) = '{"relation":"outgoing"}', 'silmə: sonra yenidən sorğu göndərmək olur (cooldown yoxdur)');
  perform public.friend_cancel(g, pg_temp.no(a));
end $$;

-- ============ 3. Aktor yoxlaması (_guard kimi): dayandırılmış, razılıqsız ============
do $$
declare a uuid := pg_temp.u('a1'); d uuid := pg_temp.u('a4'); e uuid := pg_temp.u('a5'); r jsonb;
begin
  perform pg_temp.rl();
  perform tests.ok(pg_temp.req(d, a)->>'error' = 'suspended', 'aktor: dayandırılmış hesab sorğu göndərə bilmir');
  perform tests.ok(public.block_set(d, pg_temp.no(a), true)->>'error' = 'suspended', 'aktor: dayandırılmış hesab bloklaya bilmir');
  perform tests.ok(public.friend_respond(d, pg_temp.no(a), true)->>'error' = 'suspended', 'aktor: dayandırılmış hesab cavab verə bilmir');
  perform tests.ok(pg_temp.req(e, a)->>'error' = 'consent_required', 'aktor: razılıqsız hesab sorğu göndərə bilmir');
  perform tests.ok(public.friend_cancel(e, pg_temp.no(a))->>'error' = 'consent_required', 'aktor: razılıqsız hesab ləğv edə bilmir');
  perform tests.ok(public.friend_remove(e, pg_temp.no(a))->>'error' = 'consent_required', 'aktor: razılıqsız hesab silə bilmir');
  perform tests.ok(public.block_set(e, pg_temp.no(a), true)->>'error' = 'consent_required', 'aktor: razılıqsız hesab bloklaya bilmir');
  -- Oxuma: dayandırılmış oxuya bilir (DB dayandırması yalnız yazını bağlayır), razılıqsız başqasını görə bilmir.
  perform tests.ok(pg_temp.pv(d, a)->>'relation' = 'none', 'oxuma: dayandırılmış hesab profilə baxa bilir');
  perform tests.ok(pg_temp.pv(e, a)->>'error' = 'consent_required', 'oxuma: razılıqsız hesab başqasının profilini görmür');
  perform tests.ok(pg_temp.o(public.profile_search(e, '#' || pg_temp.no(a)))->>'error' = 'consent_required', 'oxuma: razılıqsız hesab axtara bilmir');
  perform tests.ok(pg_temp.o(public.profile_view(e, null))->>'relation' = 'self', 'oxuma: razılıqsız hesab öz profilini görür');
  perform tests.ok(public.profile_view('00000000-0000-0000-0000-00000000ffff', null)->>'error' = 'not_found', 'oxuma: profili olmayan → not_found');
end $$;

-- ============ 4. Limitlər: cavabsız sorğu ≤ 100, dost ≤ 1000, gündə 50 sorğu, dəqiqədə 10 ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); f uuid := pg_temp.u('a6'); g uuid := pg_temp.u('a7'); r jsonb; i int; k text;
begin
  perform pg_temp.rl();
  -- 100 cavabsız göndərilmiş sorğu: 101-ci → pending_limit (sətir yaranmır).
  perform pg_temp.mkfriends(g, 1, 100, 'pending');
  r := pg_temp.req(g, f);
  perform tests.ok(r->>'error' = 'pending_limit' and pg_temp.pair(g, f) is null, 'limit: 100 cavabsız sorğudan sonra → pending_limit');
  delete from public.friendships where requested_by = g and state = 'pending';
  -- 1000 dost: yeni sorğu → friend_limit; qəbul da (hər iki tərəfin həddi).
  perform pg_temp.mkfriends(g, 1, 1000, 'accepted');
  perform tests.ok(pg_temp.req(g, f)->>'error' = 'friend_limit', 'limit: 1000 dostdan sonra sorğu → friend_limit');
  perform tests.ok(pg_temp.req(f, g) = '{"relation":"outgoing"}', 'limit: həddə çatana sorğu göndərmək olur');
  perform tests.ok(public.friend_respond(g, pg_temp.no(f), true)->>'error' = 'friend_limit' and (pg_temp.pair(f, g)).state = 'pending',
                   'limit: həddə çatan qəbul edə bilmir → friend_limit, sorğu qalır');
  perform tests.ok(pg_temp.req(g, f)->>'error' = 'friend_limit', 'limit: qarşılıqlı sorğu ilə avtomatik qəbul da friend_limit');
  perform tests.ok((pg_temp.pv(g, g)->>'friends_count')::int = 1000, 'limit: dost sayı 1000');
  delete from public.friendships where g in (user_a, user_b);
  -- Dəqiqədə 10 YENİ sorğu; təkrar (idempotent) sorğu limitə sayılmır.
  perform pg_temp.rl();
  for i in 1..10 loop
    perform tests.ok(pg_temp.req(g, pg_temp.bulk(i)) = '{"relation":"outgoing"}', 'limit: ' || i || '-ci yeni sorğu keçir');
  end loop;
  perform tests.ok(pg_temp.req(g, pg_temp.bulk(11))->>'error' = 'rate_limited' and pg_temp.pair(g, pg_temp.bulk(11)) is null,
                   'limit: dəqiqədə 11-ci yeni sorğu → rate_limited');
  perform tests.ok(pg_temp.req(g, pg_temp.bulk(1)) = '{"relation":"outgoing"}', 'limit: mövcud sorğunun təkrarı limitdən asılı deyil');
  delete from public.friendships where g in (user_a, user_b);
  -- Gündə 50: sayğac 50-dədirsə növbəti yeni sorğu rədd.
  perform pg_temp.rl();
  k := encode(extensions.digest(g::text || ':friend_request', 'sha256'), 'hex');
  perform public.public_rate_take(k, 100, 100, 100000000);
  update public.public_rate_hits set day_hits = 50, min_hits = 0 where key = k;
  perform tests.ok(pg_temp.req(g, f)->>'error' = 'rate_limited', 'limit: gündə 50 yeni sorğudan sonra → rate_limited');
  -- Hədəf həlli (profil limiti, dəqiqədə 20): sorğu, ləğv, silmə da sayılır (nömrə ilə yoxlama oracle-ı limitlidir).
  perform pg_temp.rl();
  for i in 1..20 loop perform public.friend_cancel(f, 9999999990 + (i % 9)); end loop;
  perform tests.ok(public.friend_cancel(f, 9999999990)->>'error' = 'rate_limited', 'limit: nömrə ilə 21-ci yoxlama (ləğv) → rate_limited');
  perform tests.ok(public.friend_remove(f, pg_temp.no(a))->>'error' = 'rate_limited', 'limit: silmə də eyni limitə tabedir');
  perform tests.ok(pg_temp.pv(f, a)->>'error' = 'rate_limited', 'limit: profil baxışı ilə ortaq limit');
end $$;

-- ============ 5. Bildiriş ayarları (S1) və saxtakarlıq ============
do $$
declare a uuid := pg_temp.u('a1'); f uuid := pg_temp.u('a6'); g uuid := pg_temp.u('a7'); n int;
begin
  perform pg_temp.rl();
  delete from public.friendships where g in (user_a, user_b) or f in (user_a, user_b);
  delete from public.notifications where user_id in (f, g);
  perform public.settings_notify(g, '{"friend_requests": false}');
  perform tests.ok(pg_temp.req(f, g) = '{"relation":"outgoing"}', 'ayar: hazırlıq (F → G)');
  perform tests.ok(not exists (select 1 from public.notifications where user_id = g), 'ayar: friend_requests = false → G-yə bildiriş yazılmır');
  perform tests.ok((pg_temp.o(public.social_summary(g))->>'incoming')::int = 1, 'ayar: bildiriş olmasa da gələn sorğu sayılır');
  perform tests.ok(public.friend_respond(g, pg_temp.no(f), true) = '{"relation":"friend"}', 'ayar: qəbul');
  perform tests.ok(exists (select 1 from public.notifications where user_id = f and actor_id = g and kind = 'friend_accept'), 'ayar: F-in ayarı açıqdır → friend_accept');
  perform public.settings_notify(f, '{"friend_requests": false}');
  perform public.friend_remove(f, pg_temp.no(g));
  delete from public.notifications where user_id in (f, g);
  perform public.settings_notify(g, '{"friend_requests": true}');
  perform tests.ok(pg_temp.req(g, f) = '{"relation":"outgoing"}', 'ayar: hazırlıq 2 (G → F)');
  perform tests.ok(not exists (select 1 from public.notifications where user_id = f), 'ayar: F söndürüb → friend_request yazılmır');
  perform public.friend_cancel(g, pg_temp.no(f));
  perform tests.ok(pg_temp.req(f, g) = '{"relation":"outgoing"}', 'ayar: hazırlıq 3 (F → G)');
  perform tests.ok(exists (select 1 from public.notifications where user_id = g and actor_id = f and kind = 'friend_request'), 'ayar: G-nin ayarı açıqdır → bildiriş');
  perform tests.ok(public.friend_respond(g, pg_temp.no(f), true) = '{"relation":"friend"}', 'ayar: G qəbul edir');
  perform tests.ok(not exists (select 1 from public.notifications where user_id = f), 'ayar: friend_accept də friend_requests ayarına tabedir (F-ə yazılmır)');
  perform public.settings_notify(f, '{"friend_requests": true}');
  -- _notify: özünə və bloklanmış cütə yazılmır.
  perform tests.ok(public._notify(a, 'friend_request', a, null, null) is null and not exists (select 1 from public.notifications where user_id = a and actor_id = a),
                   '_notify: özünə bildiriş yoxdur');
  insert into public.user_blocks (blocker_id, blocked_id) values (g, a);
  perform tests.ok(public._notify(a, 'friend_request', g, null, null) is null and public._notify(g, 'friend_request', a, null, null) is null,
                   '_notify: blok olan cüt bir-birinə bildiriş yarada bilmir (iki istiqamətdə)');
  delete from public.user_blocks where blocker_id = g;
  perform public.friend_remove(f, pg_temp.no(g));
end $$;

-- ============ 6. Bloklama ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); f uuid := pg_temp.u('a6'); h uuid := pg_temp.u('a8'); r jsonb; i int;
begin
  perform pg_temp.rl();
  -- Hazırlıq: A–B dostdur (bölmə 2), iki istiqamətdə bildiriş var; B-nin F-ə sorğusu; H-in A-ya sorğusu.
  perform tests.ok(public._friends(a, b), 'blok: hazırlıq: A–B dost');
  perform tests.ok(pg_temp.req(h, a) = '{"relation":"outgoing"}', 'blok: hazırlıq: H → A sorğu');
  perform tests.ok(exists (select 1 from public.notifications where user_id = a and actor_id = h) and exists (select 1 from public.notifications where user_id = a and actor_id = b),
                   'blok: hazırlıq: A-da H və B-dən bildiriş');
  -- H A-nı bloklayır: sorğu və bildirişlər silinir.
  r := pg_temp.o(public.block_set(h, pg_temp.no(a), true));
  perform tests.ok(r = '{"blocked":true}', 'blok: → blocked true');
  perform tests.ok(pg_temp.pair(a, h) is null, 'blok: gözləyən sorğu silinir');
  perform tests.ok(not exists (select 1 from public.notifications where (user_id = a and actor_id = h) or (user_id = h and actor_id = a)), 'blok: iki tərəf arasındakı bildirişlər silinir');
  perform tests.ok(public.block_set(h, pg_temp.no(a), true) = '{"blocked":true}' and (select count(*) from public.user_blocks where blocker_id = h) = 1, 'blok: idempotent');
  -- Bloklanan (A) bloklayanı (H) heç yerdə görmür; bloklayan bloklananı qısa kartla görür (5.4).
  perform tests.ok(pg_temp.pv(a, h)->>'error' = 'not_found', 'blok: bloklanan bloklayanın profilini görmür (not_found)');
  perform tests.ok(pg_temp.o(public.profile_search(a, '#' || pg_temp.no(h))) = '{"result":null}', 'blok: bloklanan axtarışda bloklayanı tapmır');
  perform tests.ok(pg_temp.req(a, h)->>'error' = 'not_found', 'blok: bloklanan bloklayana sorğu göndərə bilmir (not_found)');
  perform tests.ok(public.block_set(a, pg_temp.no(h), true)->>'error' = 'not_found', 'blok: bloklanan bloklayanı "tapa" bilmir (not_found, blok statusu sızmır)');
  r := pg_temp.pv(h, a);
  perform tests.ok(r->>'relation' = 'blocked_by_me' and not (r->>'full')::boolean and r->'stats' = 'null' and r->'milestones' = 'null'
                   and r->'friends_count' = 'null' and r->'friends_since' = 'null', 'blok: bloklayan: blocked_by_me, full false, hamısı null');
  perform tests.ok(r->'card'->>'name' = 'Aysel M.', 'blok: bloklananın kartında qısa ad (açıq profil olsa da)');
  perform tests.ok(pg_temp.req(h, a)->>'error' = 'unblock_first', 'blok: bloklayan sorğu göndərə bilmir → unblock_first');
  perform tests.ok(pg_temp.o(public.profile_search(h, '#' || pg_temp.no(a)))->'result'->>'relation' = 'blocked_by_me', 'blok: bloklayan axtarışda blocked_by_me görür');
  perform tests.ok(public._blocked(a, h) and public._blocked(h, a), '_blocked: iki istiqamətdə');
  perform tests.ok(public._relation(a, h) = 'hidden' and public._relation(h, a) = 'blocked_by_me', '_relation: hidden / blocked_by_me');
  -- Dostu bloklamaq dostluğu silir; blokdan çıxmaq bərpa etmir.
  r := pg_temp.o(public.block_set(a, pg_temp.no(b), true));
  perform tests.ok(r = '{"blocked":true}' and pg_temp.pair(a, b) is null, 'blok: dostluq silinir');
  perform tests.ok(not exists (select 1 from public.notifications where (user_id = a and actor_id = b) or (user_id = b and actor_id = a)), 'blok: dostun bildirişləri silinir');
  r := pg_temp.o(public.blocks_list(a));
  perform tests.ok(jsonb_array_length(r->'items') = 1 and (r->'items'->0->>'no')::bigint = pg_temp.no(b) and r->'items'->0->>'name' = 'Bəxtiyar Ə.',
                   'blocks/list: bloklananlar qısa kartla');
  perform tests.ok(jsonb_array_length(public.blocks_list(b)->'items') = 0, 'blocks/list: yalnız öz blokları');
  r := pg_temp.o(public.block_set(a, pg_temp.no(b), false));
  perform tests.ok(r = '{"blocked":false}' and pg_temp.pair(a, b) is null and pg_temp.pv(a, b)->>'relation' = 'none', 'blok: blokdan çıxmaq dostluğu bərpa etmir → none');
  perform tests.ok(public.block_set(a, pg_temp.no(b), false) = '{"blocked":false}', 'blok: blokdan çıxmaq idempotent');
  perform tests.ok(public.block_set(a, pg_temp.no(a), true)->>'error' = 'self_target', 'blok: özünü → self_target');
  perform tests.ok(public.block_set(a, 9999999999, true)->>'error' = 'not_found', 'blok: olmayan → not_found');
  -- Bloklayanın sorğusu: B → F gözləyən sorğu, F B-ni bloklayır → silinir.
  perform tests.ok(pg_temp.req(b, f) = '{"relation":"outgoing"}' and public.block_set(f, pg_temp.no(b), true) = '{"blocked":true}' and pg_temp.pair(b, f) is null,
                   'blok: alanın bloku gələn sorğunu silir');
  perform public.block_set(f, pg_temp.no(b), false);
  -- Limit: dəqiqədə 10.
  perform pg_temp.rl();
  for i in 1..10 loop perform public.block_set(f, pg_temp.no(pg_temp.bulk(i)), i % 2 = 0); end loop;
  perform tests.ok(public.block_set(f, pg_temp.no(pg_temp.bulk(11)), true)->>'error' = 'rate_limited', 'blok: dəqiqədə 11-ci → rate_limited');
  delete from public.user_blocks where blocker_id = f;
end $$;

-- ============ 7. Görünmə matrisi (5.4) və qapalı profil ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); c uuid := pg_temp.u('a3'); g uuid := pg_temp.u('a7'); t uuid := pg_temp.u('c1');
        r jsonb; e1 bigint; e2 bigint;
begin
  perform pg_temp.rl();
  insert into public.user_stats (user_id, answered_total, correct_total, study_ms, tests_finished) values (c, 120, 90, 600000, 4)
  on conflict (user_id) do update set answered_total = 120, correct_total = 90, study_ms = 600000, tests_finished = 4;
  insert into public.feed_events (user_id, kind, scope, level, payload) values (c, 'solved', '', 50, '{"total":50}') returning id into e1;
  insert into public.feed_events (user_id, kind, scope, level, payload, hidden_at) values (c, 'solved', '', 200, '{"total":200}', now()) returning id into e2;
  -- Özü.
  r := pg_temp.pv(c, c);
  perform tests.ok(r->>'relation' = 'self' and (r->>'full')::boolean and (r->'stats'->>'correct_total')::int = 90 and r->'card'->>'name' = 'Cavid Həsənov'
                   and (r->'card'->>'private')::boolean and jsonb_array_length(r->'milestones') = 2 and (r->>'friends_count')::int = 0,
                   'matris: özü: tam ad, correct_total, bütün nailiyyətlər (gizli daxil), dost sayı');
  -- Dost deyil, qapalı profil: qısa ad, statistika yox.
  r := pg_temp.pv(a, c);
  perform tests.ok(r->>'relation' = 'none' and not (r->>'full')::boolean and r->'card'->>'name' = 'Cavid H.' and (r->'card'->>'private')::boolean
                   and r->'stats' = 'null' and r->'milestones' = 'null' and r->'friends_count' = 'null' and r->'friends_since' = 'null',
                   'matris: qapalı, dost deyil: qısa ad, private, stats/milestones/friends_count null');
  perform tests.ok(r::text not like '%answered_total%' and r::text not like '%Həsənov%', 'matris: qapalı profil saydan və tam addan heç nə sızdırmır');
  perform tests.ok(pg_temp.o(public.profile_search(a, '#' || pg_temp.no(c)))->'result'->>'name' = 'Cavid H.', 'matris: qapalı profil axtarışda qısa adla');
  -- Qapalının sənə sorğusu varsa: tam ad, amma statistika yenə yox.
  perform tests.ok(pg_temp.req(c, a) = '{"relation":"outgoing"}', 'matris: hazırlıq (C → A)');
  r := pg_temp.pv(a, c);
  perform tests.ok(r->>'relation' = 'incoming' and r->'card'->>'name' = 'Cavid Həsənov' and not (r->>'full')::boolean and r->'stats' = 'null',
                   'matris: qapalının gözləyən sorğusu: tam ad, full false');
  perform tests.ok((public.friends_list(a, 'incoming', null)->'items'->0->'card'->>'name') = 'Cavid Həsənov', 'matris: gələn sorğu siyahısında tam ad');
  -- A-nın C-yə göndərilən sorğusu C-yə tam ad vermir (sorğu C-dən gəlməyib): A açıq olduğu üçün tam; qapalı G yoxlanır.
  update public.profiles set is_private = true where id = g;
  perform tests.ok(pg_temp.req(g, b) = '{"relation":"outgoing"}', 'matris: hazırlıq (qapalı G → B)');
  perform tests.ok(public.friends_list(g, 'outgoing', null)->'items'->0->'card'->>'name' = 'Bəxtiyar Əliyev', 'matris: açıq B-nin adı tam');
  perform tests.ok(pg_temp.pv(c, g)->'card'->>'name' = 'Gülnar A.', 'matris: qapalı G üçüncü şəxsə qısa adla');
  perform tests.ok(pg_temp.pv(b, g)->'card'->>'name' = 'Gülnar Abbasova', 'matris: G-nin sorğusunu alan B tam adı görür');
  perform public.friend_cancel(g, pg_temp.no(b));
  update public.profiles set is_private = false where id = g;
  -- Dost: tam, correct_total null, dost sayı, friends_since.
  perform tests.ok(public.friend_respond(a, pg_temp.no(c), true) = '{"relation":"friend"}', 'matris: hazırlıq (A–C dost)');
  r := pg_temp.pv(a, c);
  perform tests.ok(r->>'relation' = 'friend' and (r->>'full')::boolean and r->'card'->>'name' = 'Cavid Həsənov' and (r->'stats'->>'answered_total')::int = 120
                   and r->'stats'->'correct_total' = 'null' and (r->'stats'->>'study_minutes')::int = 10 and (r->>'friends_count')::int = 1
                   and r->>'friends_since' is not null, 'matris: dost: tam, correct_total null, dost sayı, friends_since');
  perform tests.ok(jsonb_array_length(r->'milestones') = 1 and (r->'milestones'->0->>'id')::bigint = e1, 'matris: gizlədilmiş (moderasiya) nailiyyət başqasına görünmür');
  -- Dost deyil, açıq profil: tam, statistika var, correct_total null.
  r := pg_temp.pv(a, g);
  perform tests.ok(r->>'relation' = 'none' and (r->>'full')::boolean and r->'card'->>'name' = 'Gülnar Abbasova' and r->'stats'->'correct_total' = 'null'
                   and r->>'friends_count' = '0' and r->'friends_since' = 'null', 'matris: açıq profil, dost deyil: tam, stats, correct_total null');
  -- Rəsmi nişan: müəllim kartında role, tələbədə null.
  perform tests.ok(pg_temp.pv(a, t)->'card'->>'role' = 'teacher' and pg_temp.pv(a, g)->'card'->'role' = 'null', 'kart: role yalnız müəllim/admin üçün');
  -- Görünməyənlər: razılıqsız, olmayan → eyni not_found.
  perform tests.ok(pg_temp.pv(a, pg_temp.u('a5'))->>'error' = 'not_found' and pg_temp.o(public.profile_view(a, 9999999999))->>'error' = 'not_found',
                   'matris: razılıqsız və olmayan → eyni not_found');
  -- Razılığını geri götürən dost: siyahıdan və saydan düşür.
  perform tests.ok((pg_temp.pv(c, c)->>'friends_count')::int = 1, 'matris: C-nin 1 dostu var');
  update public.consents set revoked_at = now() where user_id = a and doc = 'terms';
  perform tests.ok((pg_temp.pv(c, c)->>'friends_count')::int = 0 and (public.friends_list(c, 'friends', null)->>'total')::int = 0,
                   'matris: razılığı olmayan dost sayda və siyahıda görünmür');
  perform tests.ok(pg_temp.pv(c, a)->>'error' = 'not_found', 'matris: razılığı olmayan dostun profili görünmür');
  update public.consents set revoked_at = null where user_id = a and doc = 'terms';
  perform public.friend_remove(a, pg_temp.no(c));
end $$;

-- ============ 8. Axtarış (anti-enumerasiya) ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); r jsonb; i int; q text;
begin
  perform pg_temp.rl();
  update public.profiles set username = 'bextiyar.ali' where id = b;
  r := pg_temp.o(public.profile_search(a, '#' || pg_temp.no(b)));
  perform tests.ok((r->'result'->>'no')::bigint = pg_temp.no(b) and r->'result'->>'relation' = 'none' and r->'result'->>'name' = 'Bəxtiyar Əliyev'
                   and r->'result'->>'username' = 'bextiyar.ali', 'axtarış: #nömrə → bir kart + relation');
  perform tests.ok((pg_temp.o(public.profile_search(a, pg_temp.no(b)::text))->'result'->>'no')::bigint = pg_temp.no(b), 'axtarış: # olmadan nömrə');
  perform tests.ok((pg_temp.o(public.profile_search(a, '@bextiyar.ali'))->'result'->>'no')::bigint = pg_temp.no(b), 'axtarış: @ad');
  perform tests.ok((pg_temp.o(public.profile_search(a, '  @BEXTIYAR.ALI '))->'result'->>'no')::bigint = pg_temp.no(b), 'axtarış: kiçik hərfə çevrilir, boşluq atılır');
  perform tests.ok(public.profile_search(a, '#' || pg_temp.no(a))->'result'->>'relation' = 'self', 'axtarış: özü → self');
  perform tests.ok(public.profile_search(a, 'bextiyar') = '{"result":null}', 'axtarış: prefiks uyğunluğu yoxdur (dəqiq ad)');
  perform tests.ok(public.profile_search(a, '#' || pg_temp.no(pg_temp.u('a5'))) = '{"result":null}', 'axtarış: razılıqsız → null');
  perform tests.ok(public.profile_search(a, '#9999999999') = '{"result":null}', 'axtarış: olmayan → null (eyni cavab)');
  perform pg_temp.rl();
  foreach q in array array['Bəxtiyar', 'Aysel Məmmədova', '0123', '12345678901', '', '#', '@', 'ab', 'a..b', '%', 'b%', '#12 34', '@_x_'] loop
    perform tests.ok(public.profile_search(a, q)->>'error' = 'bad_q', 'axtarış: "' || q || '" → bad_q');
  end loop;
  -- Limit: dəqiqədə 10 (bad_q sayılmır).
  for i in 1..10 loop
    perform tests.ok(public.profile_search(a, '#' || (9000000000 + i))->>'error' is null, 'axtarış: ' || i || '-ci sorğu keçir');
  end loop;
  perform tests.ok(public.profile_search(a, '#' || pg_temp.no(b))->>'error' = 'rate_limited', 'axtarış: dəqiqədə 11-ci → rate_limited');
  -- Profil baxışı limiti: başqası üçün dəqiqədə 20, özünə limit yoxdur.
  perform pg_temp.rl();
  for i in 1..20 loop perform public.profile_view(a, 9000000000 + i); end loop;
  perform tests.ok(pg_temp.pv(a, b)->>'error' = 'rate_limited', 'profil: dəqiqədə 21-ci (olmayan nömrələr də sayılır) → rate_limited');
  perform tests.ok(pg_temp.pv(a, a)->>'relation' = 'self', 'profil: özünə baxış limitsizdir');
  update public.profiles set username = null where id = b;
end $$;

-- ============ 9. friends/list: səhifələmə, sıra, kursor ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); f uuid := pg_temp.u('a6'); r1 jsonb; r2 jsonb; r3 jsonb; nos bigint[]; i int;
begin
  perform pg_temp.rl();
  delete from public.friendships where a in (user_a, user_b);
  -- 53 dost (bulk 201..253), "since" fərqli; 3-nün since-i eynidir (sıra no desc ilə).
  perform pg_temp.mkfriends(a, 201, 253, 'accepted');
  update public.friendships set responded_at = now() - interval '1 hour'
   where a in (user_a, user_b) and (pg_temp.bulk(210) in (user_a, user_b) or pg_temp.bulk(211) in (user_a, user_b) or pg_temp.bulk(212) in (user_a, user_b));
  -- Razılığı olmayan dost (254) sayılmır.
  perform pg_temp.mkfriends(a, 254, 254, 'accepted');
  update public.consents set revoked_at = now() where user_id = pg_temp.bulk(254);
  r1 := pg_temp.o(public.friends_list(a, 'friends', null));
  perform tests.ok(jsonb_array_length(r1->'items') = 50 and (r1->>'total')::int = 53 and r1->>'next' is not null, 'dostlar: 50-lik səhifə, total 53, next');
  perform tests.ok(r1->>'next' ~ '^[0-9]{1,17}_[1-9][0-9]{0,9}$' and length(r1->>'next') <= 40, 'dostlar: kursor formatı (≤ 40)');
  perform tests.ok((r1->'items'->0->'card'->>'no')::bigint = pg_temp.no(pg_temp.bulk(201)), 'dostlar: ən yeni since birinci');
  -- Səhifələr arasında yeni dost gəlir: ikinci səhifə dəyişmir (kursor sabit).
  perform pg_temp.mkfriends(a, 300, 300, 'accepted');
  update public.friendships set responded_at = now() where pg_temp.bulk(300) in (user_a, user_b);
  r2 := pg_temp.o(public.friends_list(a, 'friends', r1->>'next'));
  perform tests.ok(jsonb_array_length(r2->'items') = 3 and r2->'next' = 'null', 'dostlar: ikinci səhifə 3, next null');
  select array_agg((x->'card'->>'no')::bigint) into nos from (select jsonb_array_elements(r1->'items') x union all select jsonb_array_elements(r2->'items')) s;
  perform tests.ok(cardinality(nos) = 53 and (select count(distinct v) from unnest(nos) v) = 53 and not (pg_temp.no(pg_temp.bulk(254)) = any (nos)),
                   'dostlar: iki səhifə = 53 fərqli dost, təkrar və buraxılma yoxdur, razılıqsız yoxdur');
  perform tests.ok(not exists (
      select 1 from (select x, ord from jsonb_array_elements(r1->'items' || r2->'items') with ordinality t (x, ord)) p
      join (select x, ord from jsonb_array_elements(r1->'items' || r2->'items') with ordinality t (x, ord)) q on q.ord = p.ord + 1
      where ((p.x->>'since')::timestamptz, (p.x->'card'->>'no')::bigint) <= ((q.x->>'since')::timestamptz, (q.x->'card'->>'no')::bigint)),
    'dostlar: sıra since desc, no desc (eyni since-də no azalır)');
  r3 := public.friends_list(a, 'friends', null);
  perform tests.ok((r3->>'total')::int = 54 and (r3->'items'->0->'card'->>'no')::bigint = pg_temp.no(pg_temp.bulk(300)), 'dostlar: yenilənəndə yeni dost başda');
  perform tests.ok(public.friends_list(a, 'friends', 'abc')->>'error' = 'bad_cursor' and public.friends_list(a, 'friends', '1_0')->>'error' = 'bad_cursor'
                   and public.friends_list(a, 'friends', repeat('9', 41))->>'error' = 'bad_cursor', 'dostlar: pozuq kursor → bad_cursor');
  perform tests.ok(public.friends_list(a, 'enemies', null)->>'error' = 'bad_kind', 'dostlar: naməlum növ → bad_kind');
  -- Gələn və göndərilən: yalnız öz siyahım.
  perform tests.ok(pg_temp.req(b, a) = '{"relation":"outgoing"}' and pg_temp.req(a, f) = '{"relation":"outgoing"}', 'siyahı: hazırlıq');
  r1 := pg_temp.o(public.friends_list(a, 'incoming', null));
  perform tests.ok((r1->>'total')::int = 1 and (r1->'items'->0->'card'->>'no')::bigint = pg_temp.no(b) and r1->'next' = 'null', 'siyahı: gələn sorğu');
  r1 := pg_temp.o(public.friends_list(a, 'outgoing', null));
  perform tests.ok((r1->>'total')::int = 1 and (r1->'items'->0->'card'->>'no')::bigint = pg_temp.no(f), 'siyahı: göndərilən sorğu');
  perform tests.ok((public.friends_list(b, 'friends', null)->>'total')::int = 0 and (public.friends_list(b, 'outgoing', null)->>'total')::int = 1,
                   'siyahı: B öz siyahısını görür (A-nın dostları yox)');
  perform tests.ok((pg_temp.o(public.social_summary(a))->>'incoming')::int = 1, 'summary: incoming = gələn sorğu sayı');
  perform public.friend_cancel(b, pg_temp.no(a));
  perform public.friend_cancel(a, pg_temp.no(f));
  delete from public.friendships where a in (user_a, user_b);
  update public.consents set revoked_at = null where user_id = pg_temp.bulk(254);
end $$;

-- ============ 10. Bildirişlər: siyahı, səhifələmə, oxunma, xülasə ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); r1 jsonb; r2 jsonb; v_mid bigint;
begin
  delete from public.notifications where user_id in (a, b);
  insert into public.notifications (user_id, kind, actor_id) select a, 'friend_request', pg_temp.bulk(i) from generate_series(401, 435) i;
  insert into public.notifications (user_id, kind, actor_id) values (b, 'friend_request', a);
  -- Razılığı olmayan aktorun bildirişi görünmür və sayılmır.
  insert into public.notifications (user_id, kind, actor_id) values (a, 'friend_request', pg_temp.u('a5'));
  r1 := pg_temp.o(public.notifications_list(a, null));
  perform tests.ok(jsonb_array_length(r1->'items') = 30 and (r1->>'unread')::int = 35 and r1->>'next' is not null, 'bildiriş: 30-luq səhifə, unread 35, next');
  perform tests.ok(r1->'items'->0->>'kind' = 'friend_request' and (r1->'items'->0->'actor'->>'no')::bigint = pg_temp.no(pg_temp.bulk(435))
                   and r1->'items'->0->'event' = 'null' and r1->'items'->0->'preview' = 'null' and (r1->'items'->0->>'count')::int = 1
                   and not (r1->'items'->0->>'read')::boolean and r1->'items'->0->>'created_at' is not null, 'bildiriş: forma (aktor kartı, event null)');
  r2 := pg_temp.o(public.notifications_list(a, (r1->>'next')::bigint));
  perform tests.ok(jsonb_array_length(r2->'items') = 5 and r2->'next' = 'null', 'bildiriş: ikinci səhifə 5, razılıqsız aktorunku yoxdur');
  perform tests.ok(jsonb_array_length(public.notifications_list(b, null)->'items') = 1, 'bildiriş: B yalnız özününkünü görür');
  v_mid := (r1->'items'->9->>'id')::bigint;
  perform tests.ok((pg_temp.o(public.notifications_read(a, v_mid))->>'unread')::int = 9, 'bildiriş: upTo-ya qədər oxundu, 9 qalır');
  perform tests.ok((pg_temp.o(public.social_summary(a))->>'unread')::int = 9, 'summary: unread 9');
  perform tests.ok(pg_temp.o(public.notifications_read(a, null)) = '{"unread":0}', 'bildiriş: hamısı oxundu → unread 0');
  perform tests.ok(public.notifications_read(a, null) = '{"unread":0}', 'bildiriş: oxunma idempotent');
  perform tests.ok((public.notifications_list(a, null)->'items'->0->>'read')::boolean, 'bildiriş: read true');
  perform tests.ok((public.social_summary(b)->>'unread')::int = 1, 'summary: B-nin bildirişinə A-nın oxuması toxunmur');
  perform tests.ok(public.social_summary(a) = '{"unread":0,"incoming":0}', 'summary: forma');
end $$;

-- ============ 11. UUID sızması yoxdur ============
do $$
begin
  perform tests.ok((select count(*) from outs) > 90, 'uuid: kifayət qədər cavab toplanıb (' || (select count(*) from outs) || ')');
  perform tests.ok(not exists (select 1 from outs o join public.profiles p on position(p.id::text in o.r::text) > 0),
                   'uuid: heç bir RPC cavabında istifadəçinin daxili ID-si yoxdur');
  perform tests.ok(not exists (select 1 from outs o where o.r::text ~ '"(user_id|actor_id|user_a|user_b|requested_by|blocker_id|blocked_id|id)": *"[0-9a-f]{8}-'),
                   'uuid: cavablarda UUID dəyərli ID sahəsi yoxdur');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
