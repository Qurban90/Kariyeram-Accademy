# ADR 0020: Xəta, sürət və istifadə üçün adsız sayğaclar öz bazamızda

Status: Qəbul edildi · 2026-12-23 (sahibin qərarı: "ilk vaxtlarda öz bazamız", hazır xidmətlər sonra)

## Kontekst
Yayımdan sonra tətbiqin harada sındığı, hansı ekranın yavaş açıldığı və nəyin işlədildiyi görünmürdü. Sentry, Firebase və PostHog məlumatı üçüncü tərəfə göndərir, məxfilik mətninin dəyişməsini və hesab açmağı tələb edir.

## Qərar
- Klient (`src/lib/metrics.ts`) dörd növ sayğacı yaddaşda toplayır: `screen` (ekran şablonu, `test/[session]`), `start` (açılış vaxtı), `api` (marşrut və vaxt), `error` (xəta növü). 5 dəqiqədən bir, tətbiq arxa plana keçəndə və xətadan 5 saniyə sonra `client/metrics` marşrutuna gedir.
- **Kim olduğu yazılmır.** Hesab, cihaz, IP və ünvan parametri cədvəldə yoxdur; marşrut istifadəçi ID-sini bazaya ötürmür. Xəta mətnindən e-poçt, rəqəm, ID və token həm klientdə, həm serverdə silinir. Buna görə `record_app_metrics` RPC-sində qəsdən `p_actor` yoxdur (`fourteen.test.ts`-də istisna).
- `app_metrics`: gün, növ və ad üzrə cəm; gündə ən çox 2000 sətir, 90 gün saxlanır (pg_cron `karyeram-app-metrics`). Yalnız `service_role` yazır, admin `aal2` ilə oxuyur (Admin → Statistika).
- **Xəbərdarlıq:** `errors-watch.yml` gündə bir dəfə dünənki xətaları sayır. 20-dən çoxdursa (`vars.MAX_ERRORS`) axın qırmızı olur və GitHub e-poçt göndərir. Açıq jurnala yalnız xəta növü və say düşür.

## Məhdudiyyətlər
- Neçə *nəfərin* işlətdiyi bilinmir, yalnız neçə dəfə. Bu, məxfiliyin qiymətidir.
- Hesaba girməmiş qonağın sayğacları göndərilmir. Native çökmə (JS-dən kənar) görünmür: Play Console "Android vitals" onu yayımdan sonra göstərəcək.
- Saylar klientdən gəlir və saxtalaşdırıla bilər: statistikadır, sübut deyil.

## Sonra
Tələbə sayı artanda Sentry və ya PostHog. O zaman məxfilik mətni və mağaza formaları (Data safety) yenilənməlidir.
