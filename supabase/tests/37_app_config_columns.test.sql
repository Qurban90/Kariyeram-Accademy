-- Gate 3 auditi, Minor 6 (migrasiya 20261209000012_app_config_columns): app_config yalnız sütun səviyyəsində oxunur.
-- anon/authenticated klientin oxuduğu sütunları oxuyur (appStatus, queries, diag süzgəci), updated_by/updated_at/`*` yox.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;
update public.app_config set updated_by = null, updated_at = now(), message = 'Gate 3', support_email = 'help@example.az';

-- Sorğu verilən rolla icra olunur; icazə xətası (42501) → 'denied', əks halda sətir sayı.
create function pg_temp.try(p_role text, p_sql text) returns text language plpgsql as $$
declare n int;
begin
  execute format('set local role %I', p_role);
  begin
    execute 'select count(*) from (' || p_sql || ') x' into n;
  exception when insufficient_privilege then
    reset role; return 'denied';
  end;
  reset role;
  return n::text;
end $$;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    perform tests.ok(pg_temp.try(r, 'select min_version, maintenance, message from public.app_config limit 1') = '1', r || ': appStatus sütunları oxunur');
    perform tests.ok(pg_temp.try(r, 'select free_access from public.app_config limit 1') = '1', r || ': free_access oxunur');
    perform tests.ok(pg_temp.try(r, 'select support_email from public.app_config limit 1') = '1', r || ': support_email oxunur');
    perform tests.ok(pg_temp.try(r, 'select store_enabled from public.app_config limit 1') = '1', r || ': store_enabled oxunur');
    -- diag.ts: ?select=min_version&limit=1&message=eq.<iz> → boş nəticə, xəta yox.
    perform tests.ok(pg_temp.try(r, $q$select min_version from public.app_config where message = 'diag|1|abc|1|app_start|' limit 1$q$) = '0',
                     r || ': diag izi (message süzgəci) işləyir');
    perform tests.ok(pg_temp.try(r, 'select 1 from public.app_config') = '1', r || ': sətir sayı (test 11) oxunur');
    perform tests.ok(pg_temp.try(r, 'select updated_by from public.app_config') = 'denied', r || ': updated_by oxunmur');
    perform tests.ok(pg_temp.try(r, 'select updated_at from public.app_config') = 'denied', r || ': updated_at oxunmur');
    perform tests.ok(pg_temp.try(r, 'select * from public.app_config') = 'denied', r || ': select * rədd (gələcək sütun avtomatik açılmır)');
    perform tests.ok(pg_temp.try(r, 'select 1 from public.app_config where updated_by is null') = 'denied', r || ': updated_by ilə süzgəc də rədd');
    perform tests.ok(not has_table_privilege(r, 'public.app_config', 'insert') and not has_table_privilege(r, 'public.app_config', 'update')
                     and not has_table_privilege(r, 'public.app_config', 'delete') and not has_table_privilege(r, 'public.app_config', 'truncate'),
                     r || ': yazı icazəsi yoxdur');
  end loop;
  perform tests.ok(pg_temp.try('authenticated', 'select staff_mfa_required from public.app_config') = '1', 'authenticated: staff_mfa_required oxunur (admin.tsx)');
  perform tests.ok(pg_temp.try('authenticated', 'select min_version, maintenance, message, staff_mfa_required from public.app_config limit 1') = '1',
                   'authenticated: admin.tsx sorğusu tam keçir');
  perform tests.ok(pg_temp.try('anon', 'select staff_mfa_required from public.app_config') = 'denied', 'anon: staff_mfa_required oxunmur');
  perform tests.ok(pg_temp.try('service_role', 'select * from public.app_config') = '1', 'service_role (Edge) hamısını oxuyur');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
