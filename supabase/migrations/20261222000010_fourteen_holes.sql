-- "14 açıq" yoxlaması (2026-12-22; docs/SECURITY.md, "14 açıq"). Yalnız icazə səthi və bir sütun: məlumat dəyişmir,
-- heç bir funksiyanın gövdəsi və heç bir siyasətin ifadəsi dəyişmir. Fayl təkrar tətbiq oluna bilir (idempotent).
--
-- 1. RLS köməkçiləri `private` sxeminə köçür. `_my_is_staff()`, `_my_live_*` (5) və `_staff_aal_ok()` yalnız RLS
--    siyasətlərinin içində lazımdır, amma `public` sxemində olduqları üçün `/rest/v1/rpc/_my_…` ilə də çağırıla bilirdilər
--    (Supabase məsləhətçisi: "Signed-In Users Can Execute SECURITY DEFINER Function", 7 sətir). Onlar yalnız sorğu edənin
--    ÖZÜ haqqında cavab verirdi (başqasının ID-si qəbul olunmur), yəni sızma yox idi; köçürmə səthi sıfıra endirir:
--    bundan sonra klientin `public` sxemində çağıra bildiyi HEÇ BİR funksiya yoxdur (test 45 və 50 bunu kataloqdan yoxlayır).
--    `alter function … set schema` funksiyanın OID-ini saxlayır: siyasətlər funksiyaya OID ilə bağlıdır, ona görə 14
--    siyasətin heç biri yenidən yazılmır və mənası dəyişmir (test 45: köhnə ifadə ilə sətir-sətir müqayisə).
--    `private` PostgREST-in açdığı sxemlərdə deyil (config.toml [api] schemas = public, graphql_public).
--    Geri qaytarma: hər funksiya üçün `alter function private.<ad>(<arqumentlər>) set schema public;`.
-- 2. `question_views`-ə əsas açar (`id`, identity). Cədvəlin təbii açarı yoxdur (eyni suala təkrar baxış ayrıca sətirdir),
--    ona görə surroqat açar. İndi əlavə olunur, çünki cədvəl hələ boşdur (istehsalda 35 sətir): sonra bu, ən çox yazılan
--    cədvəlin tam yenidən yazılması olardı (D-207-də buna görə təxirə salınmışdı). Yazan və oxuyan bütün sorğular sütunları
--    adla göstərir (next_question, submit_answer, report_question, maintenance_cleanup): heç biri dəyişmir.
--
-- Kilid: `set schema` kataloq yeniləməsidir; `add column … identity` cədvəli yenidən yazır (qısa AccessExclusive).

set lock_timeout = '5s';

-- =====================================================================================================================
-- 1. RLS köməkçiləri: public → private
-- =====================================================================================================================
create schema if not exists private;
revoke all on schema private from public, anon;
-- Siyasət ifadəsi funksiyanı OID ilə çağırır (ad axtarışı yoxdur), amma sxem icazəsi açıq verilir ki, davranış
-- Postgres versiyasından asılı olmasın. Sxemdə klientə açıq cədvəl yoxdur.
grant usage on schema private to authenticated, service_role;

do $$
declare f text;
begin
  foreach f in array array['_my_is_staff()', '_my_live_is_host(uuid)', '_my_live_is_host_own(uuid)', '_my_live_is_participant(uuid)',
                           '_my_live_can_access(public.live_sessions)', '_my_live_can_access_own(public.live_sessions)', '_staff_aal_ok()'] loop
    if to_regprocedure('public.' || f) is not null then
      if to_regprocedure('private.' || f) is not null then
        raise exception '14 açıq: % həm public, həm private sxemindədir', f;
      end if;
      execute 'alter function public.' || f || ' set schema private';
    end if;
    if to_regprocedure('private.' || f) is null then raise exception '14 açıq: private.% tapılmadı', f; end if;
    -- İcazə funksiya ilə birlikdə köçür; təkrar yazılır ki, vəziyyət açıq görünsün: yalnız RLS (authenticated) və Edge.
    execute 'revoke execute on function private.' || f || ' from public, anon';
    execute 'grant execute on function private.' || f || ' to authenticated, service_role';
  end loop;
end $$;

-- =====================================================================================================================
-- 2. question_views: əsas açar
-- =====================================================================================================================
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.question_views'::regclass and contype = 'p') then
    alter table public.question_views add column id bigint generated always as identity primary key;
  end if;
end $$;
-- Yeni ardıcıllıq (identity) klientə bağlıdır (D-106 defoltu ilə eyni; açıq yazılır).
revoke all on all sequences in schema public from anon, authenticated;

-- Son yoxlama (xəbərdarlıq, dayandırmır): public sxemində klientin çağıra bildiyi funksiya qalıbsa jurnalda görünsün.
do $$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
  if v is not null then raise warning '14 açıq: public sxemində klientə açıq funksiya qalıb: %', v; end if;
end $$;

-- PostgREST sxem keşi: köçən funksiyalar /rpc siyahısından dərhal çıxsın.
notify pgrst, 'reload schema';

reset lock_timeout;
