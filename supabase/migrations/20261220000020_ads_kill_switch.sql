-- Yayım auditi D-1005 (4): reklamı yeni APK-sız söndürmək üçün server açarı.
-- Klient (`apps/app/src/lib/adsRuntime.native.ts`) `app_config.ads_enabled`-i anon/authenticated kimi oxuyur; `false` olanda
-- reklam SDK-sı işə salınmır, tam ekran və mükafatlı video göstərilmir. Defolt `true`: mövcud davranış dəyişmir.
-- Söndürmək (Supabase SQL redaktoru və ya Table editor): update public.app_config set ads_enabled = false;
-- Sütun səviyyəsində icazə (20261209000012): yeni sütun avtomatik ictimai olmur, ona görə ayrıca grant.
-- Admin paneli (`admin_set_config`) bu sütunu hələ dəyişmir: ayrıca iş.

alter table public.app_config add column if not exists ads_enabled boolean not null default true;
comment on column public.app_config.ads_enabled is 'false: telefonda reklam (tam ekran, mükafatlı video) göstərilmir; yeni yığım lazım deyil';
grant select (ads_enabled) on public.app_config to anon, authenticated;
