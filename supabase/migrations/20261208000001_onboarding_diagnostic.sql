-- Dalğa 2 (T4, T5): girişsiz diaqnostika hovuzu, IP limiti, onboarding/complete, tur statusu, mağaza bayrağı.
-- Kontrakt: docs/vault/CONTRACTS.md "Dalğa 2". Qərarlar: ADR 0010 (mağaza ödənişi), ADR 0011 (girişsiz diaqnostika hovuzu).
--
-- Canlı bazada təhlükəsizdir: yalnız əlavə (sütun silinmir, ad dəyişmir), mövcud istifadəçilər üçün backfill.
-- Hər ifadənin kilid və yenidən yazma xərci yanında yazılıb (PostgreSQL 15+, Supabase).
-- Faylı təkrar tətbiq etmək zərərsizdir (if not exists / create or replace); DB testi bunu yoxlayır.

-- ============ 1. Sxem ============

-- Kilid gözləmə həddi: uzun tranzaksiya questions/profiles-i tutubsa, ALTER növbədə gözləyib arxasındakı bütün oxuları
-- dayandırmasın, 5 saniyədən sonra xəta ilə dayansın (fayl təkrar tətbiq oluna bilir: sonra yenidən işə salınır).
-- Niyə `set local` yox: fayl iki cür tətbiq olunur. `supabase db push` hər migrasiyanı öz tranzaksiyasında icra edir
-- (CLI davranışı, rəsmi sənəddə təsdiqlənməyib); supabase/tests/run.sh isə `psql -f` ilə avtokommit rejimində, orada
-- `set local` təsirsizdir (xəbərdarlıq verir). `set` + bölmənin sonunda `reset` hər iki halda eyni işləyir: tranzaksiyada
-- xəta olsa SET də geri qaytarılır, avtokommitdə xəta psql-i dayandırır (ON_ERROR_STOP) və sessiya bağlanır.
set lock_timeout = '5s';

-- ACCESS EXCLUSIVE kilidi qısa an üçün; sabit defoltlu NOT NULL sütun PG11-dən bəri yalnız metadata dəyişikliyidir
-- (cədvəl yenidən yazılmır, sətir sayından asılı deyil).
alter table public.questions add column if not exists diagnostic boolean not null default false;

-- SHARE kilidi: indeks qurulana qədər questions-a yazı gözləyir (oxu yox). İndeks yalnız işarəli sətirləri əhatə edir;
-- migrasiya anında heç bir sual işarəli deyil, ona görə qurulma cədvəlin bir dəfə oxunmasıdır (~2 000 sətir, millisaniyələr).
-- CONCURRENTLY tranzaksiyada işləmir; bu ölçüdə ehtiyac da yoxdur.
create index if not exists questions_diagnostic on public.questions (topic_id) where diagnostic;

-- Hamısı NULL-a icazə verən, defoltsuz sütunlar: yalnız metadata (ACCESS EXCLUSIVE qısa an), yenidən yazma yoxdur.
alter table public.profiles add column if not exists onboarding_done_at timestamptz;
alter table public.profiles add column if not exists study_prefs jsonb;
alter table public.profiles add column if not exists diagnostic_result jsonb;
alter table public.profiles add column if not exists tour_done_at timestamptz;

-- Tək sətirli cədvəl; sabit defolt — yalnız metadata.
alter table public.app_config add column if not exists store_enabled boolean not null default false;

-- Backfill: razılıq vermiş mövcud istifadəçilər onboarding-i keçmiş sayılır (/welcome-ə və Paket ekranına düşmürlər).
-- ROW EXCLUSIVE kilidi, yalnız toxunulan sətirlər; profiles kiçikdir (pilot: onlarla sətir). Təkrar işə salmada 0 sətir.
update public.profiles set onboarding_done_at = onboarded_at
 where onboarded_at is not null and onboarding_done_at is null;

-- IP limiti üçün sayğaclar. Xam IP heç vaxt saxlanmır: açar Edge funksiyada HMAC-SHA256(RATE_LIMIT_SALT, "YYYY-MM-DD|mənbə")-dır
-- (64 hex; mənbə = IPv4 və ya IPv6 /64; bax supabase/functions/_shared/public.ts). Sirr sabitdir, mesajdakı tarix
-- dəyişir: açar hər UTC günü yenidir. Mənbə başına gündə BİR sətir: dəqiqə sayğacı eyni sətirdə yerində yenilənir
-- (ayrıca dəqiqə sətirləri yoxdur, ona görə onları tez silməyə də ehtiyac yoxdur).
create table if not exists public.public_rate_hits (
  key text not null check (key ~ '^[0-9a-f]{64}$'),
  day date not null,
  day_hits int not null default 0,
  min_start timestamptz not null,
  min_hits int not null default 0,
  primary key (key, day)
);
create index if not exists public_rate_hits_day on public.public_rate_hits (day);
-- Gündə neçə YENİ mənbə görülüb: cədvəlin böyüməsi üçün sərt hədd (public_rate_take, p_max_keys).
create table if not exists public.public_rate_days (
  day date primary key,
  keys int not null default 0
);
alter table public.public_rate_hits enable row level security;
alter table public.public_rate_days enable row level security;
-- Siyasət yoxdur: klient (anon, authenticated) nə oxuya, nə yaza bilər; yalnız service_role (RPC).
revoke all on public.public_rate_hits from anon, authenticated;
revoke all on public.public_rate_days from anon, authenticated;

reset lock_timeout;

-- ============ 2. IP limiti ============
-- Sabit pəncərələr: UTC dəqiqəsi və UTC günü. Rədd olunan sorğu da sayılır (sui-istifadədə fail-closed).
-- Sərt hədd: gündə ən çox p_max_keys yeni mənbə (defolt 20 000). Aşılanda yeni mənbə sətir yaratmadan rədd olunur
-- (`reason: capacity`), artıq görülmüş mənbələr davam edir. Beləcə cədvəl ≈ 3 gün × p_max_keys sətirlə məhdudlanır.
-- Hədd ilk dəfə aşılanda audit_events-ə gündə bir qeyd (`public_rate_capacity`): admin otağındakı audit jurnalında görünür.
-- p_now yalnız testlər üçündür; funksiya yalnız service_role-a açıqdır.
--
-- Paralellik: mənbənin günlük sətri ƏVVƏL `on conflict do nothing` ilə yaradılır. Eyni açarla paralel ilk sorğulardan
-- yalnız biri sətri həqiqətən yaradır (row_count = 1; digərləri onun commit-ini gözləyib 0 alır), sayğacı da yalnız o
-- artırır: N paralel ilk sorğu sayğacı dəqiq 1 artırır (DB testi 18, real paralel sessiyalar).
-- Hədd dolandan sonra (gün sayğacı > p_max_keys) yeni mənbə HEÇ NƏ yazmadan rədd olunur: sətir yaradıb silmək və
-- sayğacı artırmaq yoxdur. Bu ön yoxlama yalnız sürət üçündür; həddin özünü kilid altında artan sayğac təmin edir
-- (sayğac gün ərzində yalnız artır, ona görə "> p_max_keys" görən sorğu köhnə yolla da rədd olunardı).
-- `public_rate_days.keys`-in mənası: ≤ p_max_keys → bu gün qəbul olunmuş yeni mənbələrin sayı; > p_max_keys → hədd
-- dolub (artıq dəqiq say deyil: ilk rədd və həddin sərhədində paralel gələn rəddlər onu bir neçə vahid qaldırır).
create or replace function public.public_rate_take(p_key text, p_per_minute int default 10, p_per_day int default 100,
                                                   p_max_keys int default 20000, p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_day date := (p_now at time zone 'utc')::date; v_min timestamptz := date_trunc('minute', p_now);
        v_new int; v_keys int; v_d int; v_m int;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error', 'bad_key'); end if;
  -- Hədd artıq dolub və bu mənbə bu gün görünməyib: yazısız rədd (sətir və sayğac churn-u yoxdur).
  if not exists (select 1 from public.public_rate_hits where key = p_key and day = v_day)
     and (select keys from public.public_rate_days where day = v_day) > p_max_keys then
    return jsonb_build_object('ok', false, 'reason', 'capacity');
  end if;
  insert into public.public_rate_hits (key, day, day_hits, min_start, min_hits) values (p_key, v_day, 0, v_min, 0)
  on conflict (key, day) do nothing;
  get diagnostics v_new = row_count;
  if v_new = 1 then
    insert into public.public_rate_days as d (day, keys) values (v_day, 1)
    on conflict (day) do update set keys = d.keys + 1 returning keys into v_keys;
    if v_keys > p_max_keys then
      -- Rədd olunan mənbəyə sətir qalmır (cədvəl həddi aşmır). Sayğac (gün sətrinin kilidi altında) monoton artır,
      -- ona görə "ilk aşma" (p_max_keys + 1) gündə dəqiq bir dəfə olur.
      delete from public.public_rate_hits where key = p_key and day = v_day;
      if v_keys = p_max_keys + 1 then
        insert into public.audit_events (student_id, kind, detail)
        values (null, 'public_rate_capacity', jsonb_build_object('day', v_day, 'max_keys', p_max_keys));
      end if;
      return jsonb_build_object('ok', false, 'reason', 'capacity');
    end if;
  end if;
  -- Sətir kilidi paralel sorğuları sıraya qoyur: dəqiqədə dəqiq p_per_minute sorğu keçir.
  update public.public_rate_hits set
    day_hits = day_hits + 1,
    min_hits = case when v_min > min_start then 1 else min_hits + 1 end,
    min_start = greatest(min_start, v_min)
  where key = p_key and day = v_day
  returning day_hits, min_hits into v_d, v_m;
  -- Sətir yoxdursa (eyni anda təmizləmə və s.): fail-closed.
  return jsonb_build_object('ok', coalesce(v_m <= p_per_minute and v_d <= p_per_day, false), 'minute', v_m, 'day', v_d);
end $$;

-- ============ 3. Girişsiz diaqnostika (ADR 0011) ============
-- Variantlar SAXLANMIŞ (kanonik) sırada verilir və correct_index = answer_index. Sessiya axınındakı gizli permutasiya
-- burada lazım deyil: hovuz bilərəkdən açıqdır, iki marşrut arasında vəziyyət saxlanmır, onboarding/complete də eyni
-- indeksləri yoxlayır.
create or replace function public.diagnostic_items() returns jsonb
language sql volatile security definer set search_path = public as $$
  select jsonb_build_object('items', coalesce(jsonb_agg(jsonb_build_object(
           'question', q.id, 'subject', s.id, 'subject_name', s.name, 'stem', q.stem, 'options', q.options) order by s.sort, s.id), '[]'::jsonb))
  from public.subjects s
  cross join lateral (
    select x.id, x.stem, x.options from public.questions x join public.topics t on t.id = x.topic_id
     where t.subject_id = s.id and x.diagnostic and x.status = 'published'
     order by random() limit 1) q
$$;

-- Yalnız işarəli və dərc olunmuş sual; qalan hər şey (olmayan ID daxil) eyni not_found. Heç nə yazılmır.
create or replace function public.diagnostic_check(p_question uuid, p_chosen int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q public.questions;
begin
  select * into q from public.questions where id = p_question and diagnostic and status = 'published';
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if p_chosen is not null and (p_chosen < 0 or p_chosen >= jsonb_array_length(q.options)) then
    return jsonb_build_object('error', 'bad_chosen');
  end if;
  return jsonb_build_object('correct', p_chosen is not distinct from q.answer_index::int,
                            'correct_index', q.answer_index, 'explanation', nullif(q.explanation, ''));
end $$;

-- ============ 4. onboarding/complete ============
-- Bir tranzaksiya, idempotent: onboarding_done_at artıq varsa saxlanmış nəticə olduğu kimi qaytarılır (ilk yazılan qalır).
-- Server hər cavabı özü yoxlayır. Test sessiyası, cavab və SRS kartı YARADILMIR: diaqnostika öyrənmə tarixçəsi deyil.
create or replace function public.complete_onboarding(p_user uuid, p_hooks jsonb, p_diagnostic jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pr public.profiles; v_n int; v_ok int; v_prefs jsonb; v_result jsonb; v_at timestamptz := now();
        -- Hook dəyərlərinin siyahısı. Digər iki qat eyni siyahını saxlayır: Edge `supabase/functions/_shared/onboarding.ts`,
        -- klient `apps/app/src/lib/api.ts` (tiplər) və `guest.ts` (GOALS, MINUTES, LEVELS). Dəyişəndə üçünü də dəyiş.
        c_goals constant text[] := array['dq', 'magistr', 'both'];
        c_minutes constant text[] := array['10', '20', '40'];
        c_levels constant text[] := array['new', 'some', 'strong'];
begin
  select * into pr from public.profiles where id = p_user for update;
  if not found then return jsonb_build_object('error', 'no_profile'); end if;
  if pr.suspended_until is not null and pr.suspended_until > now() then return jsonb_build_object('error', 'suspended'); end if;
  if not public._consented(p_user) then return jsonb_build_object('error', 'consent_required'); end if;
  if pr.onboarding_done_at is not null then
    return jsonb_build_object('onboarding_done_at', pr.onboarding_done_at, 'diagnostic', pr.diagnostic_result);
  end if;

  -- Hook cavabları: null (atlanıb) və ya { goal, dailyMinutes, level }; artıq sahələr saxlanmır.
  if p_hooks is not null and jsonb_typeof(p_hooks) <> 'null' then
    if jsonb_typeof(p_hooks) <> 'object'
       or not coalesce((p_hooks->>'goal') = any (c_goals), false)
       or jsonb_typeof(p_hooks->'dailyMinutes') is distinct from 'number' or not coalesce((p_hooks->>'dailyMinutes') = any (c_minutes), false)
       or not coalesce((p_hooks->>'level') = any (c_levels), false) then
      return jsonb_build_object('error', 'bad_hooks');
    end if;
    v_prefs := jsonb_build_object('goal', p_hooks->>'goal', 'dailyMinutes', (p_hooks->>'dailyMinutes')::int, 'level', p_hooks->>'level');
  end if;

  -- Test cavabları: null və ya ən çox 10 elementli massiv; hər sual işarəli və dərc olunmuş, təkrar yoxdur.
  if p_diagnostic is not null and jsonb_typeof(p_diagnostic) <> 'null' then
    if jsonb_typeof(p_diagnostic) <> 'array' or jsonb_array_length(p_diagnostic) > 10 then
      return jsonb_build_object('error', 'bad_diagnostic');
    end if;
    v_n := jsonb_array_length(p_diagnostic);
    if exists (
      select 1 from jsonb_array_elements(p_diagnostic) e
       -- NULL-dan qorunma: çatışmayan açar (NULL) etibarsız sayılır.
       where not coalesce(
               jsonb_typeof(e) = 'object'
               and jsonb_typeof(e->'question') = 'string'
               and (e->>'question') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
               and (jsonb_typeof(e->'chosen') = 'null' or (jsonb_typeof(e->'chosen') = 'number' and (e->>'chosen') ~ '^[0-5]$'))
               and jsonb_typeof(e->'ms') = 'number' and (e->>'ms') ~ '^\d{1,7}$', false)) then
      return jsonb_build_object('error', 'bad_diagnostic');
    end if;
    if (select count(distinct lower(e->>'question')) from jsonb_array_elements(p_diagnostic) e) <> v_n then
      return jsonb_build_object('error', 'bad_diagnostic');
    end if;
    -- Variant sualın variant sayından kiçik olmalıdır (public/diagnostic/answer-dəki bad_chosen ilə eyni qayda).
    select count(*) into v_ok from jsonb_array_elements(p_diagnostic) e
      join public.questions q on q.id = (e->>'question')::uuid and q.diagnostic and q.status = 'published'
     where jsonb_typeof(e->'chosen') = 'null' or (e->>'chosen')::int < jsonb_array_length(q.options);
    if v_ok <> v_n then return jsonb_build_object('error', 'bad_diagnostic'); end if;
    if v_n > 0 then
      select jsonb_build_object(
               'total', count(*),
               'correct', count(*) filter (where g.correct),
               'bySubject', jsonb_agg(jsonb_build_object('subject', g.subject, 'correct', g.correct) order by g.ord))
        into v_result
        from (select e.ord, t.subject_id as subject,
                     (jsonb_typeof(e.v->'chosen') = 'number' and (e.v->>'chosen')::int = q.answer_index) as correct
                from jsonb_array_elements(p_diagnostic) with ordinality as e (v, ord)
                join public.questions q on q.id = (e.v->>'question')::uuid
                join public.topics t on t.id = q.topic_id) g;
    end if;
  end if;

  update public.profiles set onboarding_done_at = v_at, study_prefs = v_prefs, diagnostic_result = v_result where id = p_user;
  return jsonb_build_object('onboarding_done_at', v_at, 'diagnostic', v_result);
end $$;

-- ============ 5. Tur statusu ============
create or replace function public.set_tour_done(p_user uuid, p_done boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pr public.profiles;
begin
  select * into pr from public.profiles where id = p_user for update;
  if not found then return jsonb_build_object('error', 'no_profile'); end if;
  if pr.suspended_until is not null and pr.suspended_until > now() then return jsonb_build_object('error', 'suspended'); end if;
  update public.profiles set tour_done_at = case when coalesce(p_done, false) then coalesce(tour_done_at, now()) end
   where id = p_user returning * into pr;
  return jsonb_build_object('tour_done_at', pr.tour_done_at);
end $$;

-- ============ 6. Hovuzun idarəsi (staff/question/diagnostic) ============
-- Yalnız müəllim/admin, yalnız dərc olunmuş sual işarələnir, fənn başına ən çox 20. İşarəni götürmək həmişə mümkündür.
-- Fənn sətri kilidlənir ki, iki paralel işarələmə limiti aşmasın. Hər dəyişiklik audit jurnalına yazılır.
create or replace function public.staff_set_question_diagnostic(p_staff uuid, p_question uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.questions; v_subject text; v_on boolean := coalesce(p_on, false);
begin
  if not public.is_staff(p_staff) then return jsonb_build_object('error', 'forbidden'); end if;
  select t.subject_id into v_subject from public.questions x join public.topics t on t.id = x.topic_id where x.id = p_question;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  perform 1 from public.subjects where id = v_subject for update;
  select * into q from public.questions where id = p_question for update;
  if q.diagnostic = v_on then return jsonb_build_object('id', q.id, 'diagnostic', v_on, 'changed', false); end if;
  if v_on then
    if q.status <> 'published' then return jsonb_build_object('error', 'not_published'); end if;
    if (select count(*) from public.questions x join public.topics t on t.id = x.topic_id
         where t.subject_id = v_subject and x.diagnostic) >= 20 then
      return jsonb_build_object('error', 'diagnostic_pool_full');
    end if;
  end if;
  update public.questions set diagnostic = v_on where id = p_question;
  insert into public.audit_events (student_id, kind, detail)
  values (p_staff, 'question_diagnostic', jsonb_build_object('question', p_question, 'subject', v_subject, 'on', v_on));
  return jsonb_build_object('id', q.id, 'diagnostic', v_on, 'changed', true);
end $$;

-- ============ 7. Saxlama: limit sayğacları 2 gün (UTC) ============
-- 20261104000013_scale.sql-dəki funksiya olduğu kimi + public_rate_hits dövrü.
create or replace function public.maintenance_cleanup(p_batch int default 20000) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_views int := 0; v_events int := 0; v_chat int := 0; v_audit int := 0; v_abandoned int := 0; v_rate int := 0; n int;
begin
  update public.test_sessions set state = 'abandoned'
   where state = 'active' and started_at < now() - interval '7 days';
  get diagnostics v_abandoned = row_count;

  loop
    delete from public.question_views where ctid = any (array(
      select ctid from public.question_views where viewed_at < now() - interval '35 days' limit p_batch));
    get diagnostics n = row_count; v_views := v_views + n; exit when n < p_batch;
  end loop;

  loop
    delete from public.live_events where ctid = any (array(
      select ctid from public.live_events where received_at < now() - interval '30 days' limit p_batch));
    get diagnostics n = row_count; v_events := v_events + n; exit when n < p_batch;
  end loop;

  loop
    delete from public.live_chat where ctid = any (array(
      select c.ctid from public.live_chat c join public.live_sessions s on s.id = c.session_id
       where s.state in ('ended', 'cancelled') and s.ends_at < now() - interval '90 days' limit p_batch));
    get diagnostics n = row_count; v_chat := v_chat + n; exit when n < p_batch;
  end loop;

  loop
    delete from public.audit_events where ctid = any (array(
      select ctid from public.audit_events
       where (kind like 'client\_%' and at < now() - interval '180 days') or at < now() - interval '400 days'
       limit p_batch));
    get diagnostics n = row_count; v_audit := v_audit + n; exit when n < p_batch;
  end loop;

  -- Limit sayğacları: bu gün və dünən lazımdır, 2 gündən köhnəsi silinir (UTC günü).
  loop
    delete from public.public_rate_hits where ctid = any (array(
      select ctid from public.public_rate_hits where day < (now() at time zone 'utc')::date - 2 limit p_batch));
    get diagnostics n = row_count; v_rate := v_rate + n; exit when n < p_batch;
  end loop;
  delete from public.public_rate_days where day < (now() at time zone 'utc')::date - 2;

  return jsonb_build_object('abandoned', v_abandoned, 'question_views', v_views, 'live_events', v_events, 'live_chat', v_chat,
                            'audit_events', v_audit, 'rate_hits', v_rate);
end $$;

-- ============ 8. İcazələr: hamısı yalnız service_role (Edge funksiya) ============
revoke execute on function public.public_rate_take(text, int, int, int, timestamptz) from public, anon, authenticated;
revoke execute on function public.diagnostic_items() from public, anon, authenticated;
revoke execute on function public.diagnostic_check(uuid, int) from public, anon, authenticated;
revoke execute on function public.complete_onboarding(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.set_tour_done(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.staff_set_question_diagnostic(uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.maintenance_cleanup(int) from public, anon, authenticated;
grant execute on function public.public_rate_take(text, int, int, int, timestamptz) to service_role;
grant execute on function public.diagnostic_items() to service_role;
grant execute on function public.diagnostic_check(uuid, int) to service_role;
grant execute on function public.complete_onboarding(uuid, jsonb, jsonb) to service_role;
grant execute on function public.set_tour_done(uuid, boolean) to service_role;
grant execute on function public.staff_set_question_diagnostic(uuid, uuid, boolean) to service_role;
grant execute on function public.maintenance_cleanup(int) to service_role;
grant select, insert, update, delete on public.public_rate_hits, public.public_rate_days to service_role;
