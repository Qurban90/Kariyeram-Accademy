-- Motivasiya pəncərəsi və tətbiqin öz sayğacları (ADR 0019, ADR 0020).
--
-- 1. motivation_today: bu gün ən çox sual işləyən BAŞQA tələbənin real sayı. Ad yalnız şərəf lövhəsində görünməyə razılıq
--    verən (show_on_board), profili açıq və bloklanmamış tələbə üçün qaytarılır; qalanda yalnız say gedir. 10-dan az say
--    göstərilmir (tək tələbənin kiçik fəaliyyəti nə motivasiyadır, nə də açıqlanmalıdır).
-- 2. app_metrics: gün/ekran/xəta üzrə YEKUN saylar. İstifadəçi ID-si, IP, cihaz ID-si yoxdur və yazıla bilmir (sütun yoxdur).
--    Bir gündə sətir sayı məhduddur (2000), 90 gündən köhnəsi silinir.
--
-- Yalnız yeni obyektlərdir, mövcud cədvələ toxunmur. Təkrar tətbiq oluna bilir.

set lock_timeout = '5s';

-- ============ 1. Motivasiya ============
create or replace function public.motivation_today(p_student uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with top as (
    select s.student_id, count(*)::int as n
      from public.answers a join public.test_sessions s on s.id = a.session_id
     where a.answered_at >= public._day_start() and a.chosen is not null and s.student_id <> p_student
     group by s.student_id
     order by n desc, s.student_id
     limit 1)
  select coalesce((
    select jsonb_build_object('solved', top.n, 'name', case
             when p.show_on_board and not p.is_private and coalesce(p.suspended_until, '-infinity') <= now()
              and not exists (select 1 from public.user_blocks b
                               where (b.blocker_id = p_student and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = p_student))
             then public._short_name(p.display_name, p.student_no) end)
      from top join public.profiles p on p.id = top.student_id
     where top.n >= 10), jsonb_build_object('solved', 0, 'name', null))
$$;

-- ============ 2. Sayğaclar ============
create table if not exists public.app_metrics (
  day date not null default (now() at time zone 'Asia/Baku')::date,
  -- screen: ekran açılışı; start: açılışdan ilk məzmuna qədər vaxt; api: marşrutun cavab vaxtı; error: xəta.
  kind text not null check (kind in ('screen', 'start', 'api', 'error')),
  name text not null check (length(name) between 1 and 80),
  platform text not null check (platform in ('web', 'android', 'ios')),
  version text not null check (length(version) between 1 and 11),
  n int not null default 0 check (n >= 0),
  ms_total bigint not null default 0,
  ms_max int not null default 0,
  -- Yalnız xətada: sonuncu təmizlənmiş mətn.
  detail text check (length(detail) <= 300),
  primary key (day, kind, name, platform, version)
);
alter table public.app_metrics enable row level security;
revoke all on public.app_metrics from public, anon, authenticated;
grant select, insert, update, delete on public.app_metrics to service_role;

/* p_items: [{kind, name, n, ms, max, detail}], ən çox 60. Uyğun olmayan element atılır, qalanı yazılır. */
create or replace function public.record_app_metrics(p_platform text, p_version text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Asia/Baku')::date; v_room int; v_done int;
begin
  if p_platform not in ('web', 'android', 'ios') or p_version !~ '^\d{1,3}\.\d{1,3}\.\d{1,3}$' then return jsonb_build_object('error', 'bad_request'); end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 60 then return jsonb_build_object('error', 'bad_items'); end if;
  select greatest(0, 2000 - count(*)) into v_room from public.app_metrics where day = v_day;
  with raw as (
    select x ->> 'kind' as kind, x ->> 'name' as name, left(x ->> 'detail', 300) as detail,
           case when x ->> 'n' ~ '^\d{1,4}$' then least((x ->> 'n')::int, 500) end as n,
           case when x ->> 'ms' ~ '^\d{1,9}$' then (x ->> 'ms')::bigint else 0 end as ms,
           case when x ->> 'max' ~ '^\d{1,7}$' then (x ->> 'max')::int else 0 end as mx
      from jsonb_array_elements(p_items) x where jsonb_typeof(x) = 'object'),
  ok as (
    select kind, name, sum(n)::int as n, sum(ms) as ms, max(mx) as mx, max(detail) as detail
      from raw where kind in ('screen', 'start', 'api', 'error') and name ~ '^[A-Za-z0-9_()\[\]/:.+-]{1,80}$' and n > 0
     group by kind, name),
  known as (
    select o.*, exists (select 1 from public.app_metrics m
      where m.day = v_day and m.kind = o.kind and m.name = o.name and m.platform = p_platform and m.version = p_version) as old from ok o),
  allowed as (select * from (select k.*, row_number() over (partition by old order by kind, name) as rn from known k) z where old or rn <= v_room)
  insert into public.app_metrics as m (day, kind, name, platform, version, n, ms_total, ms_max, detail)
  select v_day, kind, name, p_platform, p_version, n, ms, mx, case when kind = 'error' then detail end from allowed
  on conflict (day, kind, name, platform, version) do update
     set n = least(m.n::bigint + excluded.n, 2000000000)::int, ms_total = m.ms_total + excluded.ms_total,
         ms_max = greatest(m.ms_max, excluded.ms_max), detail = coalesce(excluded.detail, m.detail);
  get diagnostics v_done = row_count;
  return jsonb_build_object('ok', true, 'recorded', v_done);
end $$;

create or replace function public._app_metrics_cleanup() returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  delete from public.app_metrics where day < (now() at time zone 'Asia/Baku')::date - 90;
  get diagnostics v = row_count;
  return v;
end $$;

/* Admin otağı: son p_days günün yekunu. Fəal tələbə və bitən test sayı test_sessions-dandır. */
create or replace function public.admin_app_metrics(p_admin uuid, p_days int default 7) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_days int := least(greatest(coalesce(p_days, 7), 1), 90); v_from date := (now() at time zone 'Asia/Baku')::date - (v_days - 1);
begin
  if not public.is_admin(p_admin) then return jsonb_build_object('error', 'forbidden'); end if;
  return jsonb_build_object(
    'days', (select jsonb_agg(jsonb_build_object('day', d::date,
        'students', (select count(distinct student_id) from public.test_sessions where started_at >= d::date::timestamp at time zone 'Asia/Baku' and started_at < (d::date + 1)::timestamp at time zone 'Asia/Baku'),
        'finished', (select count(*) from public.test_sessions where state = 'finished' and finished_at >= d::date::timestamp at time zone 'Asia/Baku' and finished_at < (d::date + 1)::timestamp at time zone 'Asia/Baku'),
        'errors', (select coalesce(sum(n), 0) from public.app_metrics where day = d::date and kind = 'error')) order by d desc)
      from generate_series(v_from, v_from + (v_days - 1), interval '1 day') d),
    'screens', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc, name), '[]'::jsonb)
      from (select name, sum(n) as n from public.app_metrics where day >= v_from and kind = 'screen' group by name order by 2 desc, 1 limit 12) x),
    'errors', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n, 'detail', detail, 'last', last) order by n desc, name), '[]'::jsonb)
      from (select name, sum(n) as n, (array_agg(detail order by day desc))[1] as detail, max(day) as last
              from public.app_metrics where day >= v_from and kind = 'error' group by name order by 2 desc, 1 limit 12) x),
    'starts', (select coalesce(jsonb_agg(jsonb_build_object('platform', platform, 'n', n, 'avg', round(ms / n)::int, 'max', mx) order by platform), '[]'::jsonb)
      from (select platform, sum(n) as n, sum(ms_total) as ms, max(ms_max) as mx from public.app_metrics where day >= v_from and kind = 'start' group by platform) x),
    'slow', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n, 'avg', round(ms / n)::int, 'max', mx) order by ms / n desc, name), '[]'::jsonb)
      from (select name, sum(n) as n, sum(ms_total) as ms, max(ms_max) as mx from public.app_metrics where day >= v_from and kind = 'api' group by name order by sum(ms_total) / sum(n) desc, 1 limit 8) x));
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.motivation_today(uuid)', 'public.record_app_metrics(text,text,jsonb)', 'public._app_metrics_cleanup()', 'public.admin_app_metrics(uuid,int)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ============ 3. Gecə təmizliyi ============
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname = 'karyeram-app-metrics';
    perform cron.schedule('karyeram-app-metrics', '37 0 * * *', 'select public._app_metrics_cleanup()');
  end if;
end $$;
