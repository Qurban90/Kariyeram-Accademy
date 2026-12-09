-- Gate 3 auditi, Important 2: girişli istifadəçinin limit açarları (`_user_rate`) qonaqların gündəlik YENİ MƏNBƏ
-- həddini (public_rate_days.keys, 20 000) yeyirdi: _user_rate → public_rate_take → hər yeni (istifadəçi, kova, gün)
-- açarı ortaq gün sayğacını artırırdı. Auditor: gündə 20 001 istifadəçi açarı → yeni qonaq `capacity` alır və saxta
-- `public_rate_capacity` audit sətri yazılır (bir neçə min aktiv sosial istifadəçi ilə çatılır).
--
-- Düzəliş: iki ayrı yol (scope).
--   * QONAQ (`public_rate_take`, IP açarı): DƏYİŞMİR. Gün sayğacı, 20 000 həddi, `capacity` audit-i yalnız buradadır.
--   * İSTİFADƏÇİ (`_user_rate_take`, açar sha256("<user>:<kova>")): gün sayğacına (`public_rate_days`) TOXUNMUR, hədd
--     yoxdur. Sətirlər eyni `public_rate_hits` cədvəlindədir (hesab silinəndə `_user_rate_keys` ilə silinmə və
--     `maintenance_cleanup`-un 2 günlük təmizliyi olduğu kimi işləyir; açar məkanları üst-üstə düşmür: qonaq açarı
--     HMAC(sirr, gün|IP), istifadəçi açarı sha256(uuid:kova)). Sərhəd: gündə ən çox (hesab sayı × 11 kova) sətir, cədvəldə
--     ≤ 3 gün × bu say; hesab girişsiz yaradıla bilmir (GoTrue qeydiyyat limiti), kovaların çoxu razılıq və aktiv hesab tələb edir.
--   * Paralellik: tək `insert … on conflict do update` (sətir kilidi altında). Eyni açarın N paralel ilk sorğusu bir sətir
--     yaradır və hamısı sayılır; dəqiqədə dəqiq p_per_minute keçir (DB testi 35). Ortaq gün sətri olmadığı üçün
--     istifadəçi yazıları qonaq sayğacının kilidini gözləmir.
-- Mətn ən son versiyadan: _user_rate ← 20261209000001_social_profile.sql (yalnız çağırılan funksiya dəyişir).

create or replace function public._user_rate_take(p_key text, p_per_minute int, p_per_day int, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_day date := (p_now at time zone 'utc')::date; v_min timestamptz := date_trunc('minute', p_now); v_d int; v_m int;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error', 'bad_key'); end if;
  insert into public.public_rate_hits as h (key, day, day_hits, min_start, min_hits) values (p_key, v_day, 1, v_min, 1)
  on conflict (key, day) do update set
    day_hits = h.day_hits + 1,
    min_hits = case when v_min > h.min_start then 1 else h.min_hits + 1 end,
    min_start = greatest(h.min_start, v_min)
  returning day_hits, min_hits into v_d, v_m;
  return jsonb_build_object('ok', coalesce(v_m <= p_per_minute and v_d <= p_per_day, false), 'minute', v_m, 'day', v_d);
end $$;

-- 20261209000001-dəki _user_rate: public_rate_take(…, 100000000) əvəzinə _user_rate_take (qonaq sayğacına toxunmur).
create or replace function public._user_rate(p_user uuid, p_bucket text, p_per_min int, p_per_day int) returns boolean
language sql volatile security definer set search_path = public, extensions as $$
  select coalesce((public._user_rate_take(encode(extensions.digest(p_user::text || ':' || p_bucket, 'sha256'), 'hex'),
                                          p_per_min, p_per_day)->>'ok')::boolean, false)
$$;

revoke execute on function public._user_rate_take(text, int, int, timestamptz) from public, anon, authenticated;
grant execute on function public._user_rate_take(text, int, int, timestamptz) to service_role;
revoke execute on function public._user_rate(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public._user_rate(uuid, text, int, int) to service_role;
