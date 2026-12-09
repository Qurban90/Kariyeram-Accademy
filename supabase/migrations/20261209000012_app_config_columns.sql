-- Gate 3 auditi, Minor 6: app_config bütöv cədvəl kimi anon üçün oxunurdu (`using (true)` + cədvəl icazəsi): hər sütun,
-- o cümlədən `updated_by` (adminin UUID-si) və gələcəkdə əlavə olunan hər sütun ictimai idi.
-- Düzəliş: cədvəl icazəsi götürülür, yalnız klientin oxuduğu SÜTUNLARA icazə verilir (RLS siyasəti `app_config_read`
-- dəyişmir). Yeni sütun avtomatik ictimai olmur: ona ayrıca `grant select (…)` lazımdır.
--   anon + authenticated: min_version, maintenance, message (appStatus.ts; diag.ts `message=eq.…` süzgəci min_version
--     seçir və message ilə süzür), free_access (queries.ts), support_email (queries.ts, girişsiz də), store_enabled
--     (qonaq axınında Paket addımı, guest.ts; həssas deyil).
--   yalnız authenticated: staff_mfa_required (admin.tsx Tətbiq bölməsi; girişsiz klientə lazım deyil).
--   heç kim (klient): id, updated_at, updated_by. Edge (service_role) hamısını oxuyur.

revoke all on public.app_config from anon, authenticated;
grant select (min_version, maintenance, message, free_access, support_email, store_enabled) on public.app_config to anon, authenticated;
grant select (staff_mfa_required) on public.app_config to authenticated;
