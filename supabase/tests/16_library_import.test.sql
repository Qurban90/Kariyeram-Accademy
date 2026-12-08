-- Konspekt idxalı: scripts/import-library.mts-in yazdığı SQL real sxemdə. SQL fiksturdur (fixtures/library_import.sql);
-- generatorun çıxışının fiksturla eyni olduğunu packages/core/src/importLibrary.fixture.test.ts yoxlayır.
-- Fikstur psql ilə oxunur (\copy, klient tərəfi): run.sh testləri supabase/tests qovluğundan işə salır.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create temp table _fx (n bigint generated always as identity, line text);
\copy _fx (line) from 'fixtures/library_import.sql' with (format csv, delimiter E'\x01', quote E'\x02')
-- Yalnız DO bloku (sonrakı "-- Yoxlama:" say sorğusu nəticə çap edir, test üçün lazım deyil).
do $$ begin
  perform set_config('tests.lib_do', (select split_part(string_agg(coalesce(line, ''), E'\n' order by n), E'\n-- Yoxlama:', 1) from _fx), true);
end $$;

-- Generatorun SQL-ini işə salır; xəta mesajını qaytarır (uğurda null). Xəta olanda DO bloku tam geri qaytarılır.
create function pg_temp.lib_run() returns text language plpgsql as $f$
begin
  execute current_setting('tests.lib_do');
  return null;
exception when others then
  return sqlerrm;
end $f$;

insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-000000001601', 'k16@test.az', '{"display_name":"Müəllim K"}');
-- Fikstur "yaradan" kimi student_no = 900016 gözləyir: profil həmin nömrə ilə yenidən yaradılır.
delete from public.profiles where id = '00000000-0000-0000-0000-000000001601';
insert into public.profiles (id, display_name, student_no, role) overriding system value
  values ('00000000-0000-0000-0000-000000001601', 'Müəllim K', 900016, 'admin');
insert into public.subjects (id, name) values ('lib16', '[DEMO] İdxal'), ('lib16b', '[DEMO] İdxal 2');
insert into public.topics (subject_id, name) values ('lib16', '[DEMO] Mövzu');

-- Blok teqi $t$: gövdə yoxlamasındakı $$ blokun sonu sayılmasın.
do $t$
declare
  t uuid := '00000000-0000-0000-0000-000000001601';
  p text := 'lib16/9d9ffcd0-efd8-4641-b102-f4b74720a662.pdf';
  v_do text := current_setting('tests.lib_do');
  e text; n int; v_topic uuid; titles text[];
  cnt int;
begin
  perform tests.ok(v_do like '%do $fx_d$%' and v_do like '%end $fx_d$;', 'fikstur oxundu (generatorun DO bloku)');
  select id into v_topic from public.topics where subject_id = 'lib16' and name = '[DEMO] Mövzu';

  -- PDF storage-də yoxdur: heç nə yazılmır (mətn sətri də geri qaytarılır).
  e := pg_temp.lib_run();
  select count(*) into n from public.library_items where subject_id in ('lib16', 'lib16b');
  perform tests.ok(e like '%sətir 3: PDF storage-də yoxdur%' and n = 0, 'PDF storage-də yoxdursa hamısı geri qaytarılır');

  insert into storage.objects (bucket_id, name, metadata) values ('library', p, '{"size": 999, "mimetype": "application/pdf"}');
  e := pg_temp.lib_run();
  select count(*) into n from public.library_items where subject_id in ('lib16', 'lib16b');
  perform tests.ok(e like '%sətir 3: PDF-in ölçüsü fərqlidir%' and n = 0, 'ölçü fərqlidirsə heç nə yazılmır');

  update storage.objects set metadata = '{}' where name = p;
  e := pg_temp.lib_run();
  select count(*) into n from public.library_items where subject_id in ('lib16', 'lib16b');
  perform tests.ok(e like '%sətir 3: PDF-in ölçüsü məlum deyil%' and n = 0, 'metadata-da ölçü yoxdursa heç nə yazılmır');

  -- Ölçü uyğundur: üç sətir staff_library_add ilə yazılır.
  update storage.objects set metadata = '{"size": 1234, "mimetype": "application/pdf"}' where name = p;
  e := pg_temp.lib_run();
  perform tests.ok(e is null, 'ölçü uyğun olanda SQL xətasız işləyir');
  select count(*) into n from public.library_items where subject_id in ('lib16', 'lib16b');
  perform tests.ok(n = 3, 'üç konspekt yazıldı');
  perform tests.ok(exists (
    select 1 from public.library_items i join public.library_bodies b on b.item_id = i.id
    where i.subject_id = 'lib16' and i.title = '[DEMO] Mətn konspekti' and i.kind = 'text' and i.free and i.topic_id is null
      and b.body = '[DEMO] gövdə ''dırnaq'' $$ və ; drop table x; --'), 'mətn konspekti gövdəsi ilə (dırnaq və $$ zədəsiz)');
  perform tests.ok(exists (
    select 1 from public.library_items where subject_id = 'lib16' and title = '[DEMO] PDF konspekt' and kind = 'pdf' and free
      and storage_path = p and bytes = 1234 and topic_id = v_topic), 'PDF sətri: yol, ölçü, mövzu, pulsuz');
  perform tests.ok(exists (select 1 from public.library_items where subject_id = 'lib16b' and not free), 'Pulsuz=xeyr saxlanır');
  select count(*) into n from public.library_items where subject_id in ('lib16', 'lib16b') and created_by = t;
  perform tests.ok(n = 3, 'created_by = --staff nömrəli müəllim/admin');
  select count(*) into cnt from public.audit_events where student_id = t and kind = 'library_add';
  perform tests.ok(cnt = 3, 'hər sətir üçün audit library_add (müəllim otağı ilə eyni yol)');
  select array_agg(title order by created_at desc) into titles from public.library_items where subject_id in ('lib16', 'lib16b');
  perform tests.ok(titles = array['[DEMO] Mətn konspekti', '[DEMO] PDF konspekt', '[DEMO] İkinci fənn'], 'siyahı (created_at desc) manifest sırasındadır');

  -- İkinci işə salma: təkrar yazılmır.
  e := pg_temp.lib_run();
  select count(*) into n from public.library_items where subject_id in ('lib16', 'lib16b');
  perform tests.ok(e is null and n = 3, 'ikinci işə salma təkrar yaratmır');
  perform tests.ok((select count(*) from public.audit_events where student_id = t and kind = 'library_add') = 3, 'ikinci işə salmada audit də artmır');

  -- Naməlum mövzu: SQL dayanır.
  delete from public.topics where id = v_topic;
  e := pg_temp.lib_run();
  perform tests.ok(e like '%sətir 3: mövzu tapılmadı: [DEMO] Mövzu%', 'naməlum mövzu SQL-i dayandırır');
  insert into public.topics (subject_id, name) values ('lib16', '[DEMO] Mövzu');

  -- Naməlum fənn: SQL dayanır, heç nə yazılmır.
  delete from public.subjects where id = 'lib16b';
  e := pg_temp.lib_run();
  select count(*) into n from public.library_items where subject_id = 'lib16';
  perform tests.ok(e like '%sətir 4: naməlum fənn: lib16b%' and n = 2, 'naməlum fənn SQL-i dayandırır');

  -- "Yaradan" müəllim/admin deyilsə: heç nə yazılmır.
  update public.profiles set role = 'student' where id = t;
  e := pg_temp.lib_run();
  perform tests.ok(e like '%900016 yoxdur və ya müəllim/admin deyil%', 'tələbə adından idxal olmur');
end $t$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
