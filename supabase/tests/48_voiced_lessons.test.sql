-- Səsli dərslər və birdəfəlik bilet (migrasiya 20261222000002_voiced_lessons): siyahı, RLS, icazə, biletin yaradılması və
-- istifadəsi (təkrar, vaxt, başqa istifadəçi, dayandırılma, dərcdən çıxan dərs), klientə bağlılıq, təmizlik, hesab silmə.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000048' || c)::uuid $$;
-- Edge bileti yox, onun sha256 heşini göndərir.
create function pg_temp.h(t text) returns text language sql immutable as $$ select encode(extensions.digest(t, 'sha256'), 'hex') $$;
create function pg_temp.no(p uuid) returns bigint language sql stable as $$ select student_no from public.profiles where id = p $$;
-- Rol ilə sorğunun nəticəsi (sətir sayı) və ya 'denied'.
create function pg_temp.try(p_role text, p_user uuid, p_sql text) returns text language plpgsql as $$
declare n text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  execute format('set local role %I', p_role);
  begin
    execute 'select count(*)::text from (' || p_sql || ') x' into n;
  exception when insufficient_privilege then
    reset role; return 'denied';
  end;
  reset role;
  return n;
end $$;
create function pg_temp.denied(p_role text, p_sql text) returns boolean language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
  exception when insufficient_privilege then
    reset role; return true;
  end;
  reset role;
  return false;
end $$;

insert into auth.users (id, email, raw_user_meta_data)
select pg_temp.u(c), 'u48' || c || '@test.az', jsonb_build_object('display_name', n)
from (values ('a1', 'Aysel Tələbə'), ('a2', 'Bəhruz Tələbə'), ('a3', 'Ceyran Razılıqsız'), ('a4', 'Dilarə Silinən'), ('f1', 'Müəllim Səs')) v (c, n);
update public.profiles set role = 'teacher' where id = pg_temp.u('f1');
select public.accept_consents(pg_temp.u(c), array['terms', 'privacy', 'age18']) from unnest(array['a1', 'a2', 'a4', 'f1']) c;
insert into public.subjects (id, name) values ('v48', 'Səsli 48');
insert into public.voiced_lessons (id, subject_id, title, sub, mark, color, sort, free, published) values
  ('paid48', 'v48', '[DEMO] Ödənişli', '', 'P', '#112233', 1, false, true),
  ('hid48', 'v48', '[DEMO] Dərc olunmamış', '', 'H', '#112233', 2, true, false);

-- ============ 1. Siyahı (migrasiyadakı 15 dərs) ============
do $$
begin
  perform tests.ok((select string_agg(id, ' ' order by sort) from public.voiced_lessons where subject_id <> 'v48')
                   = 'inf hw sw os w11 kb net ed wd xl pp ac dl rz mh', '48: 15 dərs saytdakı sıra ilə');
  perform tests.ok((select count(*) from public.voiced_lessons where subject_id = 'informatika') = 12
                   and (select string_agg(id, ' ' order by sort) from public.voiced_lessons where subject_id = 'qanun') = 'dl rz mh',
                   '48: İnformatika və Ofis → informatika (12), Qanunvericilik → qanun (3)');
  perform tests.ok((select bool_and(free and published and title <> '' and sub <> '' and mark <> '') from public.voiced_lessons where subject_id <> 'v48'),
                   '48: hamısı pulsuz və dərc olunub, sahələr doludur');
  perform tests.ok((select title = 'Access 2019' and sub = 'Verilənlər bazası' and mark = 'A' and lower(color) = '#a4373a' from public.voiced_lessons where id = 'ac'), '48: ac sətri');
end $$;

-- ============ 2. Klientin hüquqları ============
do $$
declare a uuid := pg_temp.u('a1'); r text; f text;
begin
  perform tests.ok(pg_temp.try('authenticated', a, 'select * from public.voiced_lessons where subject_id <> ''v48''') = '15', '48 RLS: girişli tələbə siyahını oxuyur');
  perform tests.ok(pg_temp.try('authenticated', a, 'select * from public.voiced_lessons where id = ''paid48''') = '1', '48 RLS: ödənişli dərsin adı görünür (library_items kimi)');
  perform tests.ok(pg_temp.try('authenticated', a, 'select * from public.voiced_lessons where id = ''hid48''') = '0', '48 RLS: dərc olunmamış dərs görünmür');
  perform tests.ok(pg_temp.try('anon', null, 'select * from public.voiced_lessons') = 'denied', '48 RLS: anon siyahını oxumur');
  foreach r in array array['anon', 'authenticated'] loop
    perform tests.ok(pg_temp.try(r, a, 'select * from public.lesson_tickets') = 'denied', '48: lesson_tickets ' || r || ' üçün tam bağlıdır');
    perform tests.ok(pg_temp.denied(r, 'update public.voiced_lessons set free = true')
                     and pg_temp.denied(r, format('insert into public.lesson_tickets (hash, user_id, lesson_id, expires_at) values (%L, %L, ''hw'', now() + interval ''1 day'')', pg_temp.h('x'), a))
                     and pg_temp.denied(r, 'delete from public.lesson_tickets'), '48: ' || r || ' yaza bilmir');
    foreach f in array array['public.lesson_ticket_create(uuid,text,text)', 'public.lesson_ticket_redeem(text)', 'public._lesson_access(uuid,text)',
                             'public._lesson_tickets_cleanup(integer)'] loop
      perform tests.ok(not has_function_privilege(r, f, 'execute') and has_function_privilege('service_role', f, 'execute'), '48: ' || f || ' ' || r || ' üçün bağlı, service_role üçün açıq');
    end loop;
    perform tests.ok(pg_temp.denied(r, format('select public.lesson_ticket_create(%L, ''hw'', %L)', a, pg_temp.h('x'))), '48: ' || r || ' özü bilet yarada bilmir');
  end loop;
  perform tests.ok((select relrowsecurity from pg_class where oid = 'public.lesson_tickets'::regclass)
                   and not exists (select 1 from pg_policy where polrelid = 'public.lesson_tickets'::regclass), '48: lesson_tickets RLS açıqdır, siyasət yoxdur');
end $$;

-- ============ 3. Bilet: yaradılma, bir dəfəlik istifadə, təkrar ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); r jsonb;
begin
  r := public.lesson_ticket_create(a, 'hw', pg_temp.h('t1'));
  perform tests.ok(r = '{"lesson": "hw", "expires_in": 120}', '48: bilet yaradılır: ' || r::text);
  perform tests.ok((select user_id = a and lesson_id = 'hw' and used_at is null and expires_at = now() + interval '120 seconds' from public.lesson_tickets where hash = pg_temp.h('t1')),
                   '48: sətir: sahibi, dərs, 120 saniyə');
  -- Edge şəbəkə xətasında RPC-ni eyni parametrlərlə təkrar edir: ikinci sətir və ikinci audit yoxdur.
  -- (Yazan çağırış və onun izini oxuyan alt-sorğu ayrı əmrlərdədir: bir əmrin görüntüsü öz yazısını görmür.)
  perform tests.ok(public.lesson_ticket_create(a, 'hw', pg_temp.h('t1')) = r, '48: şəbəkə təkrarı eyni cavabı alır');
  perform tests.ok((select count(*) from public.lesson_tickets where user_id = a) = 1
                   and (select count(*) from public.audit_events where student_id = a and kind = 'lesson_ticket') = 1, '48: şəbəkə təkrarı idempotentdir');
  perform tests.ok(public.lesson_ticket_create(b, 'hw', pg_temp.h('t1'))->>'error' = 'ticket_invalid', '48: başqasının heşi ilə bilet yaradılmır');
  perform tests.ok((select user_id from public.lesson_tickets where hash = pg_temp.h('t1')) = a, '48: başqası eyni heşi mənimsəyə bilmir');

  r := public.lesson_ticket_redeem(pg_temp.h('t1'));
  perform tests.ok(r = jsonb_build_object('lesson', 'hw', 'student_no', pg_temp.no(a), 'name', 'Aysel Tələbə'), '48: istifadə dərsi, nömrəni, adı qaytarır (başqa heç nə)');
  perform tests.ok(r->>'student_no' <> pg_temp.no(b)::text, '48: bilet sahibinindir, başqa istifadəçinin yox');
  perform tests.ok(public.lesson_ticket_redeem(pg_temp.h('t1')) = '{"error": "ticket_invalid"}', '48: təkrar istifadə rədd olunur');
  perform tests.ok(public.lesson_ticket_create(a, 'hw', pg_temp.h('t1'))->>'error' = 'ticket_invalid'
                   and public.lesson_ticket_redeem(pg_temp.h('t1')) ? 'error', '48: işlənmiş bilet eyni heşlə dirilmir');
  perform tests.ok((select detail from public.audit_events where student_id = a and kind = 'lesson_ticket') = '{"lesson": "hw"}'
                   and (select detail from public.audit_events where student_id = a and kind = 'lesson_open') = '{"lesson": "hw"}', '48: audit: yalnız dərs, heş yoxdur');

  -- Naməlum və zədəli
  perform tests.ok(public.lesson_ticket_redeem(pg_temp.h('yoxdur'))->>'error' = 'ticket_invalid' and public.lesson_ticket_redeem('t1')->>'error' = 'ticket_invalid'
                   and public.lesson_ticket_redeem(null)->>'error' = 'ticket_invalid', '48: naməlum, xam və boş bilet rədd olunur');
  perform tests.ok(public.lesson_ticket_create(a, 'hw', 'xam-bilet')->>'error' = 'bad_hash' and public.lesson_ticket_create(a, 'hw', null)->>'error' = 'bad_hash', '48: xam bilet bazaya yazılmır');

  -- Vaxt: tam sərhəddə (expires_at = now()) artıq keçərsizdir.
  perform public.lesson_ticket_create(a, 'sw', pg_temp.h('t2'));
  update public.lesson_tickets set expires_at = now() where hash = pg_temp.h('t2');
  perform tests.ok(public.lesson_ticket_redeem(pg_temp.h('t2')) = '{"error": "ticket_invalid"}', '48: vaxtı keçmiş bilet rədd olunur');
end $$;

-- ============ 4. İcazə ============
do $$
declare a uuid := pg_temp.u('a1'); b uuid := pg_temp.u('a2'); c uuid := pg_temp.u('a3'); t uuid := pg_temp.u('f1');
begin
  perform tests.ok(public.lesson_ticket_create(gen_random_uuid(), 'hw', pg_temp.h('n0'))->>'error' = 'no_profile', '48: profil yoxdursa bilet yoxdur');
  perform tests.ok(public.lesson_ticket_create(c, 'hw', pg_temp.h('n1'))->>'error' = 'consent_required', '48: razılıqsız bilet yoxdur');
  perform tests.ok(public.lesson_ticket_create(a, 'yoxdur', pg_temp.h('n2'))->>'error' = 'lesson_not_found'
                   and public.lesson_ticket_create(a, 'hid48', pg_temp.h('n3'))->>'error' = 'lesson_not_found'
                   and public.lesson_ticket_create(t, 'hid48', pg_temp.h('n3'))->>'error' = 'lesson_not_found', '48: olmayan və dərc olunmamış dərs: lesson_not_found');
  perform tests.ok(public.lesson_ticket_create(a, 'paid48', pg_temp.h('n4'))->>'error' = 'forbidden', '48: abunəsiz tələbə ödənişli dərsi aça bilmir');
  perform tests.ok(not exists (select 1 from public.lesson_tickets where hash in (pg_temp.h('n0'), pg_temp.h('n1'), pg_temp.h('n2'), pg_temp.h('n3'), pg_temp.h('n4'))), '48: rədd olunanda sətir yazılmır');
  perform tests.ok(public.lesson_ticket_create(t, 'paid48', pg_temp.h('p1')) ? 'lesson', '48: müəllim ödənişli dərsi açır');
  insert into public.enrollments (student_id, subject_id, access_until) values (b, 'v48', now() + interval '1 day');
  perform tests.ok(public.lesson_ticket_create(b, 'paid48', pg_temp.h('p2')) ? 'lesson', '48: abunəli tələbə açır');
  update public.enrollments set access_until = now() - interval '1 second' where student_id = b and subject_id = 'v48';
  perform tests.ok(public.lesson_ticket_create(b, 'paid48', pg_temp.h('p3'))->>'error' = 'forbidden', '48: bitmiş abunə açmır');
  -- Bilet verildikdən sonra giriş itdi: istifadə anında yenidən yoxlanır, bilet yanır.
  perform tests.ok(public.lesson_ticket_redeem(pg_temp.h('p2')) = '{"error": "ticket_invalid"}', '48: istifadədə giriş yenidən yoxlanır');
  perform tests.ok((select used_at is not null from public.lesson_tickets where hash = pg_temp.h('p2')),
                   '48: girişi itmiş bilet yanır');
  update public.app_config set free_access = true;
  perform tests.ok(public.lesson_ticket_create(a, 'paid48', pg_temp.h('p4')) ? 'lesson', '48: pulsuz mərhələdə (free_access) ödənişli dərs də açılır');
  update public.app_config set free_access = false;

  -- Dayandırılma: bilet almaq olmur; əvvəl alınmış bilet də keçmir və dayandırılma bitəndə dirilmir.
  perform public.lesson_ticket_create(a, 'hw', pg_temp.h('s1'));
  update public.profiles set suspended_until = now() + interval '1 hour' where id = a;
  perform tests.ok(public.lesson_ticket_create(a, 'hw', pg_temp.h('s2'))->>'error' = 'suspended', '48: dayandırılmış hesab bilet almır');
  perform tests.ok(public.lesson_ticket_redeem(pg_temp.h('s1')) = '{"error": "ticket_invalid"}', '48: dayandırılmış hesabın əvvəlki bileti keçmir (səbəb deyilmir)');
  update public.profiles set suspended_until = null where id = a;
  perform tests.ok(public.lesson_ticket_redeem(pg_temp.h('s1'))->>'error' = 'ticket_invalid', '48: həmin bilet sonra da keçmir');

  -- Dərs bilet verildikdən sonra dərcdən çıxdı.
  perform public.lesson_ticket_create(a, 'xl', pg_temp.h('s3'));
  update public.voiced_lessons set published = false where id = 'xl';
  perform tests.ok(public.lesson_ticket_redeem(pg_temp.h('s3'))->>'error' = 'ticket_invalid', '48: dərcdən çıxan dərsin bileti keçmir');
  perform tests.ok((select count(*) from public.audit_events where student_id = a and kind = 'lesson_open') = 1, '48: rədd olunan istifadə "açıldı" kimi yazılmır');
end $$;

-- ============ 5. Limit, təmizlik, hesab silmə ============
do $$
declare b uuid := pg_temp.u('a2'); d uuid := pg_temp.u('a4'); n int := 0; r jsonb;
begin
  delete from public.public_rate_hits;
  for i in 1..12 loop
    r := public.lesson_ticket_create(b, 'hw', pg_temp.h('l' || i));
    if r ? 'lesson' then n := n + 1; end if;
  end loop;
  perform tests.ok(n = 10 and r->>'error' = 'rate_limited', '48: dəqiqədə 10 bilet, sonra rate_limited');
  delete from public.public_rate_hits;
  perform public._user_rate(b, 'lesson_ticket', 1000, 1000) from generate_series(1, 200);
  update public.public_rate_hits set min_start = min_start - interval '5 minutes', min_hits = 0;
  perform tests.ok(public.lesson_ticket_create(b, 'hw', pg_temp.h('gun'))->>'error' = 'rate_limited', '48: gündə 200 bilet');
  delete from public.public_rate_hits;

  -- Növbəti bilet hamının köhnə sətirlərini silir, etibarlısına toxunmur.
  update public.lesson_tickets set expires_at = now() - interval '1 second' where hash <> pg_temp.h('l1');
  perform tests.ok(public.lesson_ticket_create(d, 'hw', pg_temp.h('c1')) ? 'lesson', '48: D bilet alır');
  perform tests.ok((select array_agg(hash order by hash) from public.lesson_tickets) = (select array_agg(x order by x) from unnest(array[pg_temp.h('l1'), pg_temp.h('c1')]) x),
                   '48: yeni bilet yaradılanda köhnələr təmizlənir');
  update public.lesson_tickets set expires_at = now() - interval '1 second' where hash = pg_temp.h('l1');
  perform tests.ok(public._lesson_tickets_cleanup() = 1 and public._lesson_tickets_cleanup() = 0, '48: gecə təmizliyi sayı qaytarır');

  perform tests.ok(encode(extensions.digest(d::text || ':lesson_ticket', 'sha256'), 'hex') = any (public._user_rate_keys(d)), '48: limit açarı hesab silmə siyahısındadır');
  perform public.prepare_account_deletion(d);
  delete from auth.users where id = d;
  perform tests.ok(not exists (select 1 from public.lesson_tickets where user_id = d) and public.lesson_ticket_redeem(pg_temp.h('c1'))->>'error' = 'ticket_invalid',
                   '48: hesab silinəndə biletlər də silinir');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
