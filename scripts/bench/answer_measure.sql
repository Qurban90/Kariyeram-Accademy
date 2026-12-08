-- submit_answer-in serverdə ölçülməsi: hər çağırış clock_timestamp() ilə (yalnız submit_answer, next_question yox).
-- :run — nəticə cədvəlindəki ad; :users — neçə tələbə; hər tələbə 50 suallıq bir sessiya (hamısı cavablanır).
-- Bir tranzaksiyadır (DO bloku): baxış vaxtı now()-dan 30 s geri çəkilir ki, server vaxtı realdır və sürət yoxlaması işləmir.
\set ON_ERROR_STOP 1
\set QUIET 1
create table if not exists bench_answer (run text, ms double precision);
select set_config('bench.run', :'run', false), set_config('bench.users', :'users', false), set_config('bench.offset', :'offset', false);
do $$
declare u int; j int; v_user uuid; v_dev text; v_s uuid; q jsonb; v_q uuid; v_key int; v_perm int[]; s public.test_sessions;
        t0 timestamptz; r jsonb; n int := current_setting('bench.users')::int; off int := current_setting('bench.offset')::int;
begin
  for u in 1..n loop
    v_user := md5('bench-u' || u)::uuid;
    select 'bench-device-' || student_no into v_dev from public.profiles where id = v_user;
    v_s := (public.create_session(v_user, v_dev, 'topic', 'bench',
              array(select md5('bench-q' || (1 + ((u * 53 + off + g) % 2200)))::uuid from generate_series(1, 50) g), u + off)->>'session_id')::uuid;
    if v_s is null then raise exception 'create_session uğursuz: %', u; end if;
    for j in 1..50 loop
      q := public.next_question(v_user, v_dev, v_s);
      if q ? 'error' then raise exception 'next_question: %', q; end if;
      v_q := (q->>'question_id')::uuid;
      update public.question_views set viewed_at = now() - interval '30 seconds' where session_id = v_s and question_id = v_q;
      select * into s from public.test_sessions where id = v_s;
      select answer_index into v_key from public.questions where id = v_q;
      v_perm := public._perm(s.seed, v_q, 4);
      t0 := clock_timestamp();
      r := public.submit_answer(v_user, v_dev, v_s, v_q, ((array_position(v_perm, v_key) - 1 + (j % 2)) % 4)::smallint, 20000);
      insert into bench_answer values (current_setting('bench.run'), extract(epoch from clock_timestamp() - t0) * 1000);
      if r ? 'error' then raise exception 'submit_answer: %', r; end if;
    end loop;
    perform public.finish_session(v_user, v_s);
  end loop;
end $$;
select run, count(*) as n,
       round(avg(ms)::numeric, 3) as mean_ms,
       round(percentile_cont(0.5) within group (order by ms)::numeric, 3) as p50_ms,
       round(percentile_cont(0.95) within group (order by ms)::numeric, 3) as p95_ms,
       round(percentile_cont(0.99) within group (order by ms)::numeric, 3) as p99_ms
from bench_answer where run = :'run' group by run;
