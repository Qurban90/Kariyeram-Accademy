-- Yayım auditi D-1005 (4), migrasiya 20261220000020_ads_kill_switch: app_config.ads_enabled defolt true-dur,
-- anon və authenticated onu oxuyur (adsRuntime.native.ts), yaza bilmir; sütun icazəsi digər qaydaları açmır.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;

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
  perform tests.ok((select ads_enabled from public.app_config where id) is true, 'ads_enabled defolt true (davranış dəyişmir)');
  foreach r in array array['anon', 'authenticated'] loop
    perform tests.ok(pg_temp.try(r, 'select ads_enabled from public.app_config limit 1') = '1', r || ': ads_enabled oxunur');
    perform tests.ok(pg_temp.try(r, 'select ads_enabled from public.app_config where ads_enabled') = '1', r || ': açıq dəyər görünür');
    perform tests.ok(not has_column_privilege(r, 'public.app_config', 'ads_enabled', 'update'), r || ': ads_enabled yazılmır');
    perform tests.ok(pg_temp.try(r, 'select * from public.app_config') = 'denied', r || ': select * hələ də rədd');
  end loop;
  update public.app_config set ads_enabled = false where id;
  perform tests.ok(pg_temp.try('anon', 'select 1 from public.app_config where ads_enabled = false') = '1', 'söndürülmüş açar anon-a görünür');
end $$;

rollback;
\echo 'BÜTÜN DB TESTLƏRİ KEÇDİ'
