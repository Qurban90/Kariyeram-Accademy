-- Motivasiya sayı və tətbiq sayğacları (migrasiya 20261223000001_motivation_metrics).
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
create function pg_temp.u(c text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000052' || c)::uuid $$;
insert into auth.users (id, email, raw_user_meta_data)
select pg_temp.u(c), 'u52' || c || '@test.az', '{"display_name":"Ad Soyad"}' from unnest(array['a1', 'b1', 'c1']) c;
select public.accept_consents(id, array['terms', 'privacy', 'age18']) from public.profiles where id::text like '00000000-0000-0000-0000-0000000052%';
insert into public.subjects (id, name) values ('az52', 'Az dili 52');
insert into public.topics (id, subject_id, name, free) values ('52000000-0000-0000-0000-0000000000a1', 'az52', 'Fonetika', true);
insert into public.questions (id, topic_id, stem, options, answer_index, status)
select md5('q52-' || i)::uuid, '52000000-0000-0000-0000-0000000000a1', '[DEMO] ' || i, '["A","B","C","D"]'::jsonb, 0, 'published' from generate_series(1, 12) i;

create function pg_temp.work(p_user uuid, p_n int) returns void language plpgsql as $$
declare v uuid;
begin
  insert into public.test_sessions (student_id, subject_id, mode, question_ids, seed, state, finished_at)
  values (p_user, 'az52', 'mixed', (select array_agg(md5('q52-' || i)::uuid order by i) from generate_series(1, p_n) i), 1, 'finished', now()) returning id into v;
  insert into public.answers (session_id, question_id, position, chosen, correct, ms)
  select v, md5('q52-' || i)::uuid, i, 0, true, 5000 from generate_series(1, p_n) i;
end $$;

do $$
declare f text; r jsonb;
begin
  foreach f in array array['public.motivation_today(uuid)', 'public.record_app_metrics(text,text,jsonb)', 'public._app_metrics_cleanup()', 'public.admin_app_metrics(uuid,int)'] loop
    perform tests.ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
      and has_function_privilege('service_role', f, 'execute'), '52: yalnız service_role: ' || f);
  end loop;
  perform tests.ok(not has_table_privilege('authenticated', 'public.app_metrics', 'select') and not has_table_privilege('anon', 'public.app_metrics', 'insert'), '52: app_metrics klientə bağlıdır');
  perform tests.ok(not exists (select 1 from information_schema.columns where table_name = 'app_metrics' and column_name ~ 'user|student|ip|device'), '52: app_metrics-də şəxsi sütun yoxdur');

  -- Az say və öz sayı göstərilmir
  perform pg_temp.work(pg_temp.u('b1'), 9);
  perform pg_temp.work(pg_temp.u('a1'), 12);
  perform tests.ok((public.motivation_today(pg_temp.u('a1')) ->> 'solved')::int = 0, '52: 10-dan az say verilmir, öz sayı sayılmır');
  -- Razılıqsız ad yoxdur, say var
  r := public.motivation_today(pg_temp.u('c1'));
  perform tests.ok((r ->> 'solved')::int = 12 and r ->> 'name' is null, '52: razılıqsız ad qaytarılmır');
  update public.profiles set show_on_board = true where id = pg_temp.u('a1');
  perform tests.ok(public.motivation_today(pg_temp.u('c1')) ->> 'name' is not null, '52: razılıq verənin qısa adı gəlir');
  insert into public.user_blocks (blocker_id, blocked_id) values (pg_temp.u('a1'), pg_temp.u('c1'));
  perform tests.ok(public.motivation_today(pg_temp.u('c1')) ->> 'name' is null, '52: blok varsa ad yoxdur');
  delete from public.user_blocks where blocker_id = pg_temp.u('a1');
  update public.profiles set is_private = true where id = pg_temp.u('a1');
  perform tests.ok(public.motivation_today(pg_temp.u('c1')) ->> 'name' is null, '52: qapalı profilin adı yoxdur');

  -- Sayğac: toplama, yararsız elementlər, xəta mətni
  r := public.record_app_metrics('web', '0.1.0', '[{"kind":"screen","name":"(tabs)/index","n":2},{"kind":"screen","name":"(tabs)/index","n":3},{"kind":"error","name":"js:TypeError","n":1,"detail":"x"},{"kind":"start","name":"home","n":1,"ms":1500,"max":1500},{"kind":"yad","name":"x","n":1},{"kind":"screen","name":"a b@c.az","n":1},{"kind":"screen","name":"ok","n":-4},7]');
  perform tests.ok((r ->> 'recorded')::int = 3, '52: yararsız elementlər atılır: ' || r::text);
  perform public.record_app_metrics('web', '0.1.0', '[{"kind":"screen","name":"(tabs)/index","n":1},{"kind":"start","name":"home","n":1,"ms":500,"max":500}]');
  perform tests.ok((select n from public.app_metrics where kind = 'screen' and name = '(tabs)/index') = 6, '52: saylar toplanır');
  perform tests.ok((select ms_total = 2000 and ms_max = 1500 from public.app_metrics where kind = 'start'), '52: vaxt toplanır, ən böyük qalır');
  perform tests.ok(public.record_app_metrics('pc', '0.1.0', '[]') ->> 'error' = 'bad_request' and public.record_app_metrics('web', '0.1.0', '{}') ->> 'error' = 'bad_items', '52: səhv giriş');

  perform tests.ok(public.admin_app_metrics(pg_temp.u('a1'), 7) ->> 'error' = 'forbidden', '52: yalnız admin');
  update public.profiles set role = 'admin' where id = pg_temp.u('b1');
  r := public.admin_app_metrics(pg_temp.u('b1'), 7);
  perform tests.ok(jsonb_array_length(r -> 'days') = 7 and (r -> 'days' -> 0 ->> 'students')::int >= 2 and r -> 'errors' -> 0 ->> 'name' = 'js:TypeError'
    and (r -> 'starts' -> 0 ->> 'avg')::int = 1000, '52: admin yekunu: ' || r::text);

  insert into public.app_metrics (day, kind, name, platform, version, n) values (current_date - 200, 'screen', 'old', 'web', '0.1.0', 1);
  perform tests.ok(public._app_metrics_cleanup() = 1, '52: 90 gündən köhnəsi silinir');
end $$;
rollback;
