# İstehsala çıxış (runbook)

Status: **heç vaxt istehsala deploy edilməyib.** Aşağıdakı addımlar Supabase və LiveKit sənədlərinə əsaslanan plandır; ilk deploy zamanı yoxlanıb düzəldilməlidir.

## Pilot (mağazasız sınaq): GitHub Actions ilə

Pilot üçün pulsuz planlar kifayətdir: Supabase Free, LiveKit Cloud pulsuz plan, GitHub Pages, GitHub Actions. Giriş yalnız e-poçtladır (SMS provayderi qoşulana qədər). Deploy sirləri GitHub-da saxlanılır (Settings → Secrets and variables → Actions), çata və repoya yazılmır.

| Sirr (Secrets) | Haradan | Məcburi |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | supabase.com/dashboard/account/tokens | bəli |
| `SUPABASE_PROJECT_REF` | Layihə ünvanındakı kod (Settings → General → Project ID) | bəli |
| `SUPABASE_DB_PASSWORD` | Layihə yaradılanda təyin olunan baza parolu | bəli |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SENDER` | E-poçt göndərən hesab (məs. Gmail: `smtp.gmail.com`, `587`, ünvan, tətbiq parolu, ünvan) | tələbələrə kod getməsi üçün bəli |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | cloud.livekit.io → Settings → Keys | canlı dərs üçün |
| `BACKUP_PASSPHRASE` | Özünüz yaradırsınız: 32+ simvollu təsadüfi parol; parol menecerində və kağızda saxlanılır (`docs/BACKUP.md`) | gecəlik yedək üçün bəli |
| `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | Cloudflare R2 (və ya başqa S3): yedəyin GitHub-dan kənar nüsxəsi | ixtiyari |

| Dəyişən (Variables) | Dəyər |
| --- | --- |
| `APP_ORIGINS` | Veb tətbiqin ünvanı, məs. `https://qurban90.github.io` (CORS) |
| `AUTH_METHODS` | Defolt `email`; SMS qoşulanda `phone,email` |
| `SUPABASE_POOLER_HOST` | Supabase → Connect → Session pooler sətrindəki host (məs. `aws-0-eu-central-1.pooler.supabase.com`). GitHub serverləri IPv6 işlətmir, birbaşa baza ünvanı isə IPv6-dır: yedək bu IPv4 ünvanla qoşulur |
| `HEALTH_WEB_URL` | İxtiyari: işləklik yoxlamasının veb ünvanı (defolt `https://qurban90.github.io/Kariyeram-Accademy/`) |

İş axınları (Actions bölməsində əl ilə işə salınır):

1. **Server deploy (Supabase)**: migrasiyalar, `supabase/prod/base.sql` (fənlər, məkanlar), Auth ayarları (`.github/scripts/auth-config.mjs`: OTP şablonları, TOTP, SMTP), funksiya sirləri, funksiyalar. `supabase config push` qəsdən işlədilmir: `config.toml` lokal mühit üçündür və test OTP nömrələri var.
2. **Veb deploy (GitHub Pages)**: veb tətbiq `https://<istifadəçi>.github.io/<repo>/` ünvanında.
3. **Android APK**: quraşdırıla bilən APK, "pilot" buraxılışına (Releases) əlavə olunur.
4. **Baza yedəyi (gecəlik, şifrəli)**: hər gecə 02:50 Bakı vaxtı (və əl ilə) bazanın AES-256 ilə şifrələnmiş yedəyi, Actions artefaktı kimi 30 gün; ixtiyari R2 nüsxəsi. Quraşdırma, aylıq bərpa sınağı və bərpa: `docs/BACKUP.md`.
5. **İşləklik yoxlaması**: hər 30 dəqiqədən bir veb, baza və Edge API; alınmasa axın qırmızı olur və GitHub e-poçt göndərir (`docs/BACKUP.md`, "İşləklik yoxlaması"). Server deploy da sonunda eyni yoxlamanı edir və API 5xx versə qırmızı olur.

İlk admin: admin tətbiqə bir dəfə daxil olandan sonra Supabase paneli → SQL Editor:
`update public.profiles set role = 'admin' where id = (select id from auth.users where email = '<e-poçt>');`

LiveKit webhook (davamiyyət üçün): LiveKit paneli → Settings → Webhooks → `https://<ref>.supabase.co/functions/v1/livekit-webhook`.

Məzmun (suallar, konspektlər) repoya yazılmır: `npm run import:questions` ilə birbaşa bazaya və ya Müəllim otağından yüklənir.

## 0. Buraxılış bloklayıcıları

- [ ] Hüquqşünasın yazdığı istifadə şərtləri və məxfilik siyasəti (`legal_documents`-ə yeni versiya kimi). Risk R-02.
- [ ] Məlumat saxlanma yeri barədə qərar → Supabase regionu. Risk R-03.
- [ ] SMS provayderi (hesab, göndərən adı, büdcə). Risk R-05.
- [ ] Native build-lər real cihazlarda yoxlanılıb (ekran qoruması, LiveKit, SecureStore). Risk R-04.

## 1. Supabase layihəsi

1. Layihə yaradın (region qərarı ilə). Plan: Pro (gündəlik backup, PITR istəyə görə). **Hazırda (2026-12) layihə pulsuz plandadır: Supabase yedək saxlamır**, plandan asılı olmayan gecəlik şifrəli yedək `docs/BACKUP.md`-dədir; Pro-ya keçəndən sonra da saxlanılır (Supabase hesabından asılı olmayan nüsxə).
2. Lokal repoda:

```bash
npx supabase link --project-ref <ref>
```

```bash
npx supabase db push
```

`seed.sql` istehsala **yüklənmir** (yalnız `db reset` zamanı).

3. Auth ayarları (panel → Authentication):
   - E-poçt: OTP uzunluğu 6, şablonlar `supabase/templates/otp.html` ilə eyni (`{{ .Token }}`), xüsusi SMTP (göndərən domeni SPF/DKIM ilə).
   - Telefon: provayder (Twilio/Vonage/MessageBird...), şablon `Karyeram Accademy giriş kodu: {{ .Code }}`. **Test OTP nömrələri istehsalda olmamalıdır.**
   - Rate limitlər: SMS və e-poçt üçün saatlıq limitləri büdcəyə görə təyin edin.
   - **MFA (TOTP)**: Authentication → Multi-Factor → TOTP: enroll və verify **aktiv** (lokalda `supabase/config.toml` `[auth.mfa.totp]`). Admin otağı MFA olmadan açılmır.
4. Realtime: `live_chat` nəşrə migrasiya ilə əlavə olunur; panelədə yoxlayın.
5. İlk admin (yalnız SQL ilə, API admin təyin etmir): panel → SQL Editor:
   `update public.profiles set role = 'admin' where id = (select id from auth.users where email = '<e-poçt>');`
   Sonra admin tətbiqdə Kabinet → İki mərhələli qoruma (hesabda e-poçt olmalıdır). Telefon itərsə: `delete from auth.mfa_factors where user_id = '<id>';` (yalnız şəxsiyyət yoxlanandan sonra, audit üçün qeyd edin).
6. pg_cron: migrasiya `karyeram-cleanup` işini planlayır (`select * from cron.job;` ilə yoxlayın). Panelda Integrations → Cron aktiv olmalıdır.
7. Hər yeni mağaza buraxılışında: köhnə versiyalar artıq işləməməlidirsə, Admin otağı → Tətbiq → minimum versiya. `APP_CONFIG_TTL_MS` istehsalda **təyin etməyin** (defolt 30 s).

## 2. Sirlər və funksiyalar

```bash
npx supabase secrets set LIVEKIT_URL=https://<layihə>.livekit.cloud LIVEKIT_PUBLIC_URL=wss://<layihə>.livekit.cloud LIVEKIT_API_KEY=<key> LIVEKIT_API_SECRET=<secret> APP_ORIGINS=https://app.<domen>
```

```bash
npx supabase functions deploy api
```

```bash
npx supabase functions deploy livekit-webhook --no-verify-jwt
```

`APP_ORIGINS` boş qalarsa `Access-Control-Allow-Origin` başlığı **ümumiyyətlə göndərilmir** (R-08, 2026-11-20-dən): native tətbiq işləyir, amma **brauzer veb tətbiqin bütün Edge API sorğularını bloklayır** (giriş və PostgREST işləyir, testlər, irəliləyiş, mini test işləmir). Veb üçün məcburidir: GitHub → Settings → Secrets and variables → Actions → Variables → `APP_ORIGINS` = veb tətbiqin mənbəyi (yolsuz, məs. `https://qurban90.github.io`; bir neçəsi vergüllə), sonra `deploy-backend`. Yoxlama: `curl -s -D - -o /dev/null -X OPTIONS "$URL/functions/v1/api/health" -H 'origin: <veb mənbəyi>' -H 'access-control-request-method: POST'` cavabında `access-control-allow-origin` olmalıdır.
İlk deploy-da yoxlanmalı: funksiyaların `packages/core` və `_vendor/ts-fsrs`-i düzgün paketləməsi (`deno.json` importları).

## 3. LiveKit

1. LiveKit Cloud layihəsi (və ya öz server: TURN/TLS ilə).
2. Webhook: `https://<ref>.supabase.co/functions/v1/livekit-webhook`, imza açarı = API key.
3. Otaqların boş qalma vaxtı (empty timeout) və maksimum iştirakçı limitləri.

## 4. Tətbiq

```bash
cd apps/app && npx eas build --profile production --platform all
```

- `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` EAS mühit dəyişənləri kimi.
- iOS: kamera və mikrofon izah mətnləri `app.json`-dadır. Ekran paylaşma native-də yoxdur.
- Veb: `npx expo export --platform web`, sonra `node ../../scripts/web/finalize.mjs dist` → statik hostinq, domen `APP_ORIGINS`-də. Təfərrüat aşağıda, "Veb səhifənin qabığı".

### Veb səhifənin qabığı: şablon, CSP, açıq ünvanlar (2026-12-20)

- **Şablon:** `apps/app/public/index.html`. `web.output: "single"`-də Expo məhz bu faylı götürür (`@expo/cli` → `webTemplate.js`: `public/index.html` varsa o, yoxsa standart şablon; `app/+html.tsx` yalnız `output: "static"`-də işləyir). İçində: `lang="az"`, başlıq, təsvir, `theme-color` (`#F8F1E3`, `theme.ts`-dəki krem fon), canonical, Open Graph və Twitter kartı (`og-image.png`, 1200×630), `apple-touch-icon.png` (180×180), `manifest.webmanifest` (ikonlar 192 və 512), `referrer` siyasəti. `public/` qovluğundakı fayllar yığıma olduğu kimi köçürülür. Şəkillər mövcud loqodan `node scripts/web/brand-images.mjs` ilə yığılır (kompüterdəki Chrome; yeni paket yoxdur). Təsvir mətni və paylaşım şəkli sahibin təsdiqi ilə dəyişir.
- **Yığımdan sonra (`scripts/web/finalize.mjs`, `deploy-web.yml` çağırır):**
  1. CSP `<meta>` (`scripts/web/csp.mjs`, vahid test `tests/util/web-csp.test.mjs`). `connect-src` və `img-src`-dəki Supabase ünvanı `EXPO_PUBLIC_SUPABASE_URL`-dən gəlir: istehsalda `https://<ref>.supabase.co` + `wss://`, lokal sınaqda `http://127.0.0.1:<port>` + `ws://`. Canlı dərs: `CSP_LIVEKIT_HOST` (GitHub Variables; boşdursa `*.livekit.cloud`). Öz LiveKit serverinə keçəndə bu dəyişən mütləq yazılmalıdır, yoxsa vebdə canlı dərs qoşulmaz. Yığımda inline skript peyda olsa, onun `sha256` hash-ı avtomatik əlavə olunur və jurnalda xəbərdarlıq çıxır.
  2. Şablondakı öz fayllarımızın ünvanlarına alt qovluq (`EXPO_BASE_URL`) əlavə olunur; mütləq ünvanlar (`og:url`, canonical, `og:image`) `SITE_URL`-dən (`configure-pages`-in `base_url`-u).
  3. **Birbaşa açılışda 200 verən ünvanlar** (öz başlığı və canonical-ı ilə): `/`, `/legal/terms/`, `/legal/privacy/`, `/account-delete/` (Google Play: məxfilik siyasəti və hesab silmə ünvanı), `/sign-in/` (sayt və Instagram keçidi). Siyahı: `finalize.mjs` → `PUBLIC_ROUTES`. Sonda `/` olmadan açılanda Pages 301 ilə `/`-li ünvana yönləndirir.
  4. **Qalan bütün ünvanlar** (girişli ekranlar) `404.html` ilə açılır: tətbiq yüklənir və işləyir, amma HTTP statusu 404-dür və səhifədə `noindex` var, axtarışa düşmür. Bu qəsdəndir: girişli ekranın axtarışda yeri yoxdur.
  5. `robots.txt`, `sitemap.xml` (yalnız 4 açıq səhifə), `.nojekyll`.
- **GitHub Pages-in həddi:** sayt `github.io`-nun alt qovluğundadır; botlar `robots.txt`-i yalnız domenin kökündən oxuyur, yəni bizim `robots.txt` öz domenə keçənə qədər işləmir (qoruma `noindex` ilə olur). `sitemap.xml`-i Google Search Console-da `https://qurban90.github.io/Kariyeram-Accademy/` ünvan prefiksi kimi əlavə edib göndərmək olar. HTTP başlıqları (`frame-ancestors`, `X-Frame-Options`, `nosniff`, `Permissions-Policy`) Pages-də qoyula bilmir: `docs/SECURITY.md` R-12.
- **Lokal və E2E:** `npx expo export` tək başına CSP yazmır (E2E `tests/e2e/run.sh` dəyişməyib). CSP ilə yoxlamaq üçün eksportdan sonra eyni əmr: `EXPO_PUBLIC_SUPABASE_URL=<lokal ünvan> node scripts/web/finalize.mjs apps/app/dist`.
- **Deploydan sonra yoxlama:** `curl -sS -o /dev/null -w '%{http_code}' <veb ünvanı>/legal/privacy/` → 200 (eyni: `/legal/terms/`, `/account-delete/`, `/sign-in/`, `/robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`, `/og-image.png`); `curl -s <veb ünvanı>/ | grep Content-Security-Policy` → bir sətir, içində `https://<ref>.supabase.co`; brauzerdə giriş, Əsas ekran, konspekt (mətn və PDF), QR skan, canlı dərs açılır və konsolda `Content Security Policy` xətası yoxdur; linki Telegram/WhatsApp-a yapışdıranda başlıq, təsvir və şəkil görünür.
- Mağaza: hesab silmə tətbiq daxilindədir (Apple tələbi), məxfilik anketləri (toplanan məlumat: ad, telefon/e-poçt, test nəticələri).

## 5. Deploydan sonra yoxlama

- [ ] Telefon və e-poçt ilə qeydiyyat, razılıq, test, nəticə.
- [ ] `questions` cədvəli anon/authenticated REST ilə `[]` qaytarır.
- [ ] Canlı dərs: müəllim + 2 tələbə, əl qaldırma, söz vermə, bitirmə; webhook davamiyyəti yazır.
- [ ] Funksiya loglarında `api_crash` yoxdur.
- [ ] `select * from cron.job` → `karyeram-cleanup` var; ertəsi gün `cron.job_run_details`-də uğurlu.
- [ ] Admin otağı açılır (admin hesabı ilə), texniki iş rejimi aç/bağla işləyir.
- [ ] Server deploy-un sonundakı "Yoxlama" addımı yaşıldır (baza və API cavab verir); **İşləklik yoxlaması** əl ilə bir dəfə işə salınıb, yaşıldır.
- [ ] **Baza yedəyi** əl ilə bir dəfə işə salınıb, artefakt yaranıb və `restore-check.sh` ilə açılıb (`docs/BACKUP.md`).

## Dalğa 2: onboarding və diaqnostika hovuzu (migrasiya `20261208000001`)

1. **Sıra: əvvəl backend, sonra veb və APK.** `deploy-backend` (migrasiya + `api` funksiyası) bitməmiş yeni klient yayılmamalıdır. Səhvən əvvəl klient yayılsa da giriş pozulmur: klient profil oxumasında olmayan sütunu (42703) tanıyır, köhnə sütunlarla təkrar oxuyur və `legacy_schema = true` qəbul edir (`onboarding_done_at = onboarded_at`, qonaq məlumatına toxunmur); köhnə serverdə yeni girişli marşrutlar `404 not_found`, girişsiz `public/*` isə `401 unauthorized` qaytarır (köhnə funksiya anon açarı istifadəçi kimi yoxlayır); klient bunlarda testi ötürməlidir və çıxış etmir.
2. **Açar formatını yoxlayın (deploydan əvvəl).** Girişsiz marşrutlarda klient `Authorization: Bearer <EXPO_PUBLIC_SUPABASE_ANON_KEY>` göndərir və `[functions.api] verify_jwt = true` qalır; bu, açarın köhnə formatlı (JWT, `eyJ...`) olmasına əsaslanır. Layihə yeni formatlı açar (`sb_publishable_...`) işlədirsə, şlüz onu JWT kimi qəbul etməyə bilər: onda `verify_jwt` davranışı yenidən baxılmalıdır (konfiqurasiya hələlik dəyişdirilməyib).
3. **Deploydan əvvəl/dərhal sonra yoxlama siyahısı (yalnız deploy olunmuş funksiyada yoxlana bilər, bu mühitdə yoxlanmayıb):**
   - [ ] **Sirr:** `RATE_LIMIT_SALT` təyin olunub: `npx supabase secrets set RATE_LIMIT_SALT=$(openssl rand -hex 32)` (64 simvol; ən azı 32 tələb olunur). Yoxdursa `public/*` `503 diagnostic_not_configured` verir və jurnalda `rate_limit_salt_missing` görünür. Dəyəri heç yerə yazmayın; dəyişdirmək yalnız cari günün sayğaclarını sıfırlayır. `deploy-backend.yml` bu sirri hələ ötürmür (`.github` orkestratorundur): ya əl ilə bir dəfə `secrets set`, ya da workflow-a əlavə.
   - [ ] **Açar formatı:** `EXPO_PUBLIC_SUPABASE_ANON_KEY` köhnə formatlı JWT-dir (`eyJ...`). `sb_publishable_...` olarsa `verify_jwt` davranışı yenidən baxılmalıdır (yuxarıda, addım 2).
   - [ ] **IP mənbəyi: konfiqurasiya ilə seçilən TƏK başlıq, başlıqlar arasında keçid (kaskad) yoxdur.** Üç rejim:
     1. `CLIENT_IP_HEADER` təyin olunub → yalnız o başlıq oxunur (siyahıdırsa sağdan `TRUSTED_PROXY_HOPS`-cu element, defolt 1); `cf-connecting-ip` və `x-forwarded-for` nəzərə alınmır.
     2. `CLIENT_IP_HEADER` yoxdur, `TRUSTED_PROXY_HOPS` = N > 0 → yalnız `x-forwarded-for`-un sağdan N-ci elementi; `cf-connecting-ip` **tamamilə nəzərə alınmır** (bu rejim məhz platforma o başlığı qoymayanda seçilir: onda o başlığı klient özü yaza bilər).
     3. **Defolt** (hər ikisi boş) → yalnız `cf-connecting-ip` (tək dəyər); `x-forwarded-for` oxunmur.
     Hər rejimdə seçilmiş başlıq yoxdursa və ya dəyəri zədəli/qlobal olmayan ünvandırsa sorğu `503 ip_unavailable` alır və jurnalda gündə bir dəfə `client_ip_missing` (`source` = hansı başlığa baxıldı) görünür.
   - [ ] **Defolt konfiqurasiya haqqında xəbərdarlıq:** platforma və ya şlüz funksiyaya `cf-connecting-ip` ötürmürsə, defolt rejimdə **HƏR** qonaq sorğusu `503` alır və qeydiyyatdan əvvəlki mini test faktiki olaraq sönür (tətbiq onu səssizcə ötürür, xəta görünmür). Ona görə deploydan sonra **ilk yoxlama**: bir real telefondan mobil şəbəkə ilə və bir dəfə Wi-Fi ilə `public/diagnostic` çağırın (tətbiqdə qeydiyyatdan əvvəlki testi açın və ya `curl`), hər ikisində `200` gözlənilir. `503` gəlirsə jurnaldakı `client_ip_missing`-in `source` sahəsinə baxın, gələn başlıqları müvəqqəti test funksiyası ilə görün və rejim 1 və ya 2-yə keçin: `x-forwarded-for` üçün zəncirdə müştəri ünvanından SAĞDA neçə proksi ünvanı olduğunu sayın və `npx supabase secrets set TRUSTED_PROXY_HOPS=<N>` (N = 1: sonuncu element). Rejim 2-də jurnalda gündə bir dəfə `client_ip_source` görünür.
   - [ ] **Xəbərdarlıq:** `CLIENT_IP_HEADER`-i klientin özü göndərə bildiyi başlığa (platformanın üzərinə yazmadığı) yönəltmək limiti **tamamilə söndürür**: hər sorğu yeni açar olur. Yalnız platformanın hər sorğuda özü qoyduğu (klient dəyərini əvəz edən) başlığı seçin.
   - [ ] **Saxtalaşdırma testi (məcburi, deploydan sonra):** eyni kompüterdən ardıcıl 3 sorğu göndərin, hər birində namizəd başlıqlara fərqli saxta dəyər yazın, məs. `curl -X POST "$URL/functions/v1/api/public/diagnostic" -H "apikey: $ANON" -H "authorization: Bearer $ANON" -H "x-app-version: <versiya>" -H "cf-connecting-ip: 1.1.1.$i" -H "x-forwarded-for: 1.1.1.$i" -d '{}'` (`i` = 1, 2, 3). Sonra SQL Editor: `select key, day_hits from public.public_rate_hits where day = (now() at time zone 'utc')::date order by day_hits desc limit 5;` — sizin sorğular **bir** açarda toplanmalıdır (`day_hits` 3). Üç ayrı açar görünürsə platforma klientin başlığını ötürür: `CLIENT_IP_HEADER` / `TRUSTED_PROXY_HOPS` düzəlməyincə marşrutları açmayın (məs. hovuzu boşaldın).
   - [ ] **İlk real 429:** bir telefondan bir dəqiqədə 11 dəfə `public/diagnostic` → 11-ci `429 rate_limited`; başqa şəbəkədən eyni anda sorğu keçməlidir (açarlar ayrıdır).
   - [ ] **Hədd dolması (`rate_capacity` / `public_rate_capacity`):** server jurnalında `rate_capacity` və ya admin otağı → Audit jurnalında `public_rate_capacity` görünərsə, həmin gün yeni qonaqlar səviyyə testinə girə bilmir (qeydiyyat işləyir). Nə etmək: (1) `select count(*), max(day_hits) from public.public_rate_hits where day = (now() at time zone 'utc')::date;` ilə real trafik, yoxsa hücum olduğunu ayırın (çox sayda 1–2 sorğulu açar = paylanmış hücum); (2) hücumdursa hovuzu müvəqqəti boşaldın (`staff/question/diagnostic` `on: false`) və ya texniki iş rejimini qısa müddətə açın; (3) real trafikdirsə `p_max_keys` defoltunu yeni migrasiya ilə qaldırın. Sayğac UTC gecə yarısı sıfırlanır.
   - [ ] Lokal: `supabase/functions/.env.local`-a `RATE_LIMIT_SALT=<32+ simvol>` əlavə edin (inteqrasiya testi bunsuz `503` alır; `docs/TESTING.md`-dəki nümunə orkestrator tərəfindən yenilənməlidir).
4. **Hovuzu doldurun.** Migrasiyadan sonra hovuz boşdur: `public/diagnostic` boş siyahı qaytarır (klient testi ötürür). Müəllim/admin (MFA ilə) `staff/question/diagnostic` `{question, on: true}` çağırır (müəllim otağında UI yoxdur), və ya sahibin icazəsi ilə panel → SQL Editor: `select public.staff_set_question_diagnostic('<admin id>', '<sual id>', true);` (audit-ə yazılır; birbaşa `update` yazmayın). Fənn başına 10–20 sual, bankın ən dəyərli sualları yox (R-15).
5. `app_config.store_enabled` `false` qalır (mağaza hesabları açılana qədər; ADR 0010).
6. Migrasiya kilid gözləməsində 5 saniyədən sonra dayanır (`lock_timeout`); belə olsa uzun tranzaksiya bitəndən sonra təkrar işə salın: fayl təkrar tətbiq oluna bilir (DB testi bunu yoxlayır). DB testi 18 `dblink` genişlənməsini işlədir (yalnız test tranzaksiyasında yaradılır, istehsala aid deyil).
7. Yoxlama: mövcud istifadəçi girəndə `/welcome`-ə düşmür (`select count(*) from profiles where onboarded_at is not null and onboarding_done_at is null` → 0); `public/diagnostic` hər fəndən 1 sual qaytarır və cavab açarı yoxdur; 11-ci sorğu bir dəqiqədə `429`.

## Dalğa 3, S1: profil və ayarlar (migrasiya `20261209000001`)

1. **Sıra:** əvvəl backend (migrasiya + `api` funksiyası), sonra klient. Köhnə serverdə `settings/*` `404 not_found` qaytarır; klient profil oxumasında yeni sütunlar yoxdursa köhnə sütunlarla oxuyur (`social_schema = false`).
2. **Migrasiya:** yalnız əlavə; `lock_timeout = 5s` (aşılsa uzun tranzaksiya bitəndən sonra təkrar işə salın, fayl təkrar tətbiq oluna bilir). Mövcud istifadəçilər dərhal açıq profillə qalır (Q4): məxfilik siyasəti mətni bunu deməlidir (R-02).
3. **Storage:** migrasiya ictimai `avatars` bucket-ini yaradır (256 KB, `image/jpeg`). Yoxlama (SQL Editor): `select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars';`. `storage.objects` üçün `avatars`-a aid siyasət **yazmayın** (siyahı və yazı yalnız server).
4. **Auth ayarları (ixtiyari parol, H4, ADR 0012).** Lokal `supabase/config.toml` dəyişib (`minimum_password_length = 10`, `password_requirements = "letters_digits"`, `[auth.email] secure_password_change = true`). İstehsal üçün `.github/scripts/auth-config.mjs` bu açarları yazır (2026-12-08, commit `b7ce546`; növbəti `deploy-backend` qaçışında tətbiq olunur) — adları Management API arayışından (`v1-update-auth-service-config`, 2026-12-08) götürülüb, **real layihədə hələ yoxlanmayıb** (deploydan sonra GET müqayisəsi, aşağıda "S3–S4 rəyi", addım 3):
   - `password_min_length: 10` (ADR 0018; 2026-12-22-yə qədər 8 idi)
   - `password_required_characters: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789"` (hərf + rəqəm; sənəddəki enum dəyəri hərfi-hərfinə)
   - `security_update_password_require_reauthentication: true`
   Deploydan sonra panel → Authentication → Providers/Passwords-da dəyərlərin göründüyünü yoxlayın. **Yoxlanmayıb (deploydan əvvəl yoxlanmalı):** (a) `secure_password_change` / `security_update_password_require_reauthentication` telefonla (SMS) qeydiyyatlı istifadəçiyə də tətbiq olunurmu və `reauthenticate()` ona SMS göndərirmi; (b) rəsmi sənədə görə nonce yalnız **sessiyası 24 saatdan köhnə** istifadəçidən tələb olunur (R-20): təzə sessiyada `updateUser({ password })` nonce-suz keçir; (c) Auth xəta kodlarının adları (`weak_password`, `same_password`, `reauthentication_not_valid`, `invalid_credentials`) real GoTrue ilə inteqrasiya testində təsdiqlənməyib. Supabase-in öz HIBP yoxlaması Pro plandadır; əvəzində `account/password-check` marşrutu işləyir (ADR 0018).
5. **Moderasiya siyahısı (`moderation_terms`):** repoya yazılmır. Sahib 30–100 sözlük siyahı verəndə SQL Editor ilə: `insert into public.moderation_terms (term) values ('<söz>') on conflict do nothing;` (kiçik hərflə, 2..40 simvol). O vaxta qədər yalnız keçid süzgəci və qadağan istifadəçi adları işləyir.
6. **Deploydan sonra yoxlama:** (a) bir hesabla `settings/get` → `200`, `is_private: false`, `show_in_feed: true`; (b) telefondan avatar yükləyin → cavabdakı `avatar_url` brauzerdə açılır, faylı endirib metadata yoxlayın (məs. `exiftool`: EXIF/GPS yoxdur); (c) `curl "$URL/storage/v1/object/list/avatars" -H "apikey: $ANON" -H "authorization: Bearer $ANON" -d '{"prefix":"a/"}'` boş siyahı və ya xəta qaytarmalıdır (siyahı bağlıdır); (d) eyni istifadəçi adını iki hesabla təyin edin → ikinci `409 username_taken`.

## Dalğa 3, S2: statistika və nailiyyətlər (migrasiya `20261209000002`)

1. **Sıra:** S1 migrasiyasından sonra (`_premium` ondadır), eyni `deploy-backend` qaçışında ola bilər. Migrasiya `submit_answer`, `finish_session`, `library_open`-u əvəz edir; köhnə klient üçün cavab forması eynidir (yalnız `session/finish`-ə `milestones` əlavə olunur).
2. **Geriyə doldurma** migrasiyanın içindədir (bir tranzaksiya). Lokal ölçüm: 300 tələbə / 150 000 cavab ≈ 0.3 s; pilot bazası daha kiçikdir. Mövcud cədvəllər yalnız oxunur; yeni cədvəllərə FK yaradılarkən `profiles` və `library_items` qısa SHARE ROW EXCLUSIVE alır (`lock_timeout 5s`). Deploy anında köhnə funksiya ilə yazılan bir neçə cavab sayğaca düşməyə bilər (qəbul olunmuş qalıq).
3. **Yoxlama (SQL Editor):** `select count(*) from public.profiles p left join public.user_stats s on s.user_id = p.id where s.user_id is null;` → 0; `select kind, count(*) from public.feed_events group by kind;` (hamısı `backfill = true` olmalıdır: `select count(*) from public.feed_events where not backfill;` deploydan dərhal sonra 0). Bir test bitirin → `session/finish` cavabında `milestones` massivi; `profile/get` → `stats.answered_total` artıb.
4. **Rəqəmlər dəyişə bilər:** köhnə telefon hesablaması (test bitən günlər) ilə yeni server seriyası (cavab verilən günlər) fərqlidir; mənbə serverdir, uzlaşdırma yoxdur (kontrakt 4).

## Dalğa 3: S1–S2 rəyinin düzəlişləri (migrasiya `20261209000004`)

1. **Sıra:** S3-dən sonra, eyni qaçışda ola bilər. Yalnız `create or replace function` (cədvəl kilidi yoxdur).
2. **S1 migrasiyasının kilidi (dəqiqləşmə):** `20261209000001` bir tranzaksiyada işləyir; `add column` `profiles`-ə ACCESS EXCLUSIVE alır və bu kilid **commit-ə qədər** qalır. Ona görə faylın şərhindəki "`validate` oxu və yazını bloklamır" ifadəsi bu faylda doğru deyil: `validate`-in özü SHARE UPDATE EXCLUSIVE istəyir, amma əvvəlki ACCESS EXCLUSIVE artıq tutulub. Pilot bazasında (onlarla profil) bütün fayl millisaniyələrdir; yenə də sakit vaxtda (gecə) işə salın. Böyük bazada `validate`-i ayrıca tranzaksiyaya çıxarmaq lazım olardı (fayl dəyişdirilmir: forward-only).
3. **Auth "parol dəyişdi" bildiriş məktubu (deploydan əvvəl yoxlanmalı, iddia deyil):** Supabase-in təhlükəsizlik bildiriş məktubları (parol dəyişəndə istifadəçiyə e-poçt) planda varsa açın. Ayarın adı rəsmi sənəddə **yoxlanmayıb**: panel → Authentication → Emails/Notifications bölməsinə baxın; Management API-də adı sənəddən götürüb `auth-config.mjs`-ə yalnız yoxlandıqdan sonra əlavə edin. Yoxdursa R-20 qalıq risk olaraq qalır.
4. **Yoxlama:** `settings/profile {displayName: "K<kiril а>ryeram"}` → `400 name_reserved`; görünməz simvollu ad → `400 bad_displayName`; eyni istifadəçi adı ilə 11 cəhd → `429 rate_limited`.

## Buraxılışdan əvvəl qapı: `answer` gecikməsi (kontrakt 3.4, ölçülməyib)

S2 isti yolu (`_stats_on_answer`) DB səviyyəsində ölçülüb (DATABASE.md: RPC-nin öz vaxtına ≈ +0.045 ms). Kontraktın qəbul meyarı — `tests/load` ilə `answer` p95 dəyişikliyi uçdan-uca ≤ 5 % — **heç vaxt işə salınmayıb** (Docker yox idi). Buraxılışdan əvvəl: Docker ilə lokal stek (`docs/TESTING.md`), `tests/load` `answer` ssenarisi S2-dən əvvəlki commit-də (`1bcb29a`-dan əvvəl) və sonrakı budaqda eyni məlumatla, p50/p95/p99 rəqəmləri buraya yazılır. Meyar ödənmədikcə "ödənir" deyilmir.

## Dalğa 3, S3: dostluq, blok, bildiriş (migrasiya `20261209000003`)

1. **Sıra:** S2-dən sonra (`feed_events`, `_card_full`, `_stats_json` ondadır). Üç yeni boş cədvəl; mövcud cədvəllərə yalnız FK yaradılarkən qısa SHARE ROW EXCLUSIVE (`profiles`, `feed_events`), `lock_timeout 5s`. `profile_view` yeni versiyası köhnə klientin özü üçün çağırışını dəyişmir.
2. **Funksiyalar:** `api` funksiyası yenidən yerləşdirilir (yeni marşrutlar `_shared/router.ts`-dədir); yeni sirr yoxdur.
3. **Yoxlama:** iki test hesabı ilə: A `profile/search {q:"#<B nömrəsi>"}` → kart; `friend/request {no}` → `outgoing`; B `social/summary` → `incoming: 1`; B `friend/respond {no, accept:true}` → `friend`; A `profile/get {no}` → `relation: friend`. SQL Editor: `select count(*) from public.friendships;` və `select count(*) from public.notifications;` artır. Klientin birbaşa oxuması bağlıdır: anon/authenticated açarla `/rest/v1/friendships` boş və ya 401/403.

## Dalğa 3, S4: bülleten (migrasiya `20261209000005`)

1. **Sıra:** `…03` (S3) və `…04` (rəy düzəlişi) sonra. İki yeni boş cədvəl, iki trigger (yalnız yeni cədvəllərdə), `notifications`-a FK (`not valid` + `validate`; cədvəl yenidir). `lock_timeout 5s`. **Fayl adı kontraktdakından fərqlidir (`…05`)**: S5 migrasiyası `…06` adlanmalıdır.
2. **Funksiyalar:** `api` yenidən yerləşdirilir (`feed/*` marşrutları); yeni sirr yoxdur.
3. **Yoxlama:** iki dost hesabla: biri test bitirib nailiyyət qazanır (və ya SQL Editor-da `feed_events`-ə `[DEMO]` hadisə) → digəri `feed/list` → hadisə görünür; `feed/like {event, liked:true}` iki dəfə → `like_count: 1`; `feed/comment` eyni `clientId` ilə iki dəfə → eyni `id`; sahib `notifications/list` → `like` və `comment` (`preview`). `select id, like_count, comment_count from public.feed_events order by id desc limit 5;` sətir saylarına bərabər.

## Dalğa 3, S5: moderasiya və həyat dövrü (migrasiya `20261209000006`)

1. **Sıra:** `…05` (S4) sonra, `…07` (S3–S4 rəyi) ondan sonra; ikisi eyni `deploy-backend` qaçışında ola bilər. **Fayl adı kontraktdakından fərqlidir (`…06`, kontraktda `…05`).** İki yeni boş cədvəl (`content_reports`, `username_released`); `profiles`-ə qismən indeks (`avatar_path`) və "before delete" trigger-i (qısa kilid); `app_config.support_email` (nullable); Dalğa 3 cədvəllərinə saxlama indeksləri. `lock_timeout 5s`; aşılsa sakit vaxtda təkrar (fayl təkrar tətbiq oluna bilir: `if not exists` / `create or replace`).
2. **Funksiyalar:** `api` yenidən yerləşdirilir (`report`, `admin/moderation/list`, `admin/moderation/act`, `admin/maintenance/avatars`, yeni `account/delete`/`account/export`). Yeni sirr yoxdur. Gecəlik `maintenance_cleanup` (pg_cron, 04:17 Bakı) eyni addır, v3 avtomatik işləyir; yetim avatarları yalnız **sayır** (`avatar_orphans`), faylı Edge silir (cədvəldən birbaşa `delete` Supabase-də Storage faylını silmir).
3. **Dəstək e-poçtu (açıq məsələ 4; kodda ünvan yoxdur):** sahib ayrıca dəstək qutusu açandan sonra SQL Editor: `update public.app_config set support_email = '<dəstək ünvanı>' where id;`. Girişsiz oxunur (`app_config_read`), Ayarlar və `/account-delete` ekranı göstərir. Boş (`null`) qalsa ekran ünvansız qalır: Google Play üçün **buraxılışdan əvvəl məcburidir**.
4. **Qadağan sözlər (`moderation_terms`, açıq məsələ 3):** siyahı repoya və bu sənədə **yazılmır**. Sahib siyahını verəndə SQL Editor-da (repo və çat xaricində): `insert into public.moderation_terms (term) values ('<söz1>'), ('<söz2>') on conflict do nothing;` — kiçik hərflə, 2..40 simvol; ≥ 4 hərfli sözlər tövsiyə olunur (süzgəc alt sətir axtarır: qısa söz adi sözlərin içində də tapılar). Yoxlama: `select public._text_ok('<nümunə cümlə>');` (`content_blocked` və ya `null`). Süzgəc S3–S4 rəyindən sonra NFKC və oxşar hərf skeletində işləyir (kiril/yunan oxşar hərflə yazılış da tutulur); son rəydən (`…08`) sonra əlavə olaraq diakritiksiz (NFKD: "göt" termini "got" yazılışını da tutur — qısa terminlərdə yalançı müsbətə diqqət), ayırıcısız ("q ə b", "q.ə.b"; qonşu hissələrdən biri ≤ 3 simvol olanda) və fonetik kiril (rus dilində yazılmış termin latın yazılışı ilə də tutulur) formalarda. Siyahı ad, istifadəçi adı və şərhlərə tətbiq olunur.
5. **Moderasiya əməliyyat qaydası (açıq məsələ 5: sahib, admin, TOTP ilə, gündə bir dəfə; admin UI bu dalğada yoxdur):**
   - Açıq şikayətlər (SQL Editor): `select r.id, r.created_at, r.target_kind, r.reason, r.note, r.snapshot, p.student_no, p.display_name, (select count(*) from public.content_reports o where o.target_user = r.target_user and o.target_kind = r.target_kind and o.target_id = r.target_id and o.status = 'open') as open_count from public.content_reports r join public.profiles p on p.id = r.target_user where r.status = 'open' order by r.id desc limit 50;` (eyni məlumat API-də `admin/moderation/list`, `aal2` ilə).
   - Avtomatik gizlədilənlər: `select at, detail from public.audit_events where kind = 'moderation' and detail->>'action' = 'auto_hide' order by id desc limit 50;`
   - Qərar (SQL Editor-da adminin öz UUID-si ilə; funksiya `is_admin`-i yoxlayır və audit yazır): `select public.admin_moderation_act('<admin uuid>', <şikayət id>, 'hide');` — əməllər `hide`, `unhide`, `dismiss` (rədd; avtomatik gizlətməni bərpa edir), `clear_avatar`, `reset_username`, `reset_name`. SQL ilə `clear_avatar` faylı Storage-dan silmir (yetim qalır, növbəti süpürgə silir); API (`admin/moderation/act`) dərhal silir.
   - Ağır və ya təkrar pozuntu: Admin otağı → İstifadəçilər → Dayandır (mövcud `admin/users/suspend`, audit). Dayandırılmış istifadəçi axtarışda tapılmır və yeni dostluq sorğusu almır.
   - Reaksiya hədəfi: açıq şikayət 24 saat ərzində baxılır (App Store 1.2). Növbə böyüyürsə admin UI növbəti dalğada.
6. **Veb silmə ünvanı (Google Play, açıq məsələ 8).** Ekran `apps/app/app/account-delete.tsx` (B) girişsiz açılmalıdır. Veb `"output": "single"` ilə yığılır: yalnız `dist/index.html` var; `404.html` nüsxəsi ilə `/account-delete` birbaşa açılanda səhifə görünürdü, amma **HTTP statusu 404** idi (Google Play yoxlaması uğursuz ola bilər). **Edilib (son rəy, 2026-12-08):** `deploy-web.yml`-in "Veb build" addımında `cp dist/index.html dist/404.html` sətrindən sonra:
   ```bash
   mkdir -p dist/account-delete && cp dist/index.html dist/account-delete/index.html   # Google Play: /account-delete birbaşa açılış 200
   ```
   (2026-12-20-dən bu nüsxələri `scripts/web/finalize.mjs` yazır: "Veb səhifənin qabığı", §4.) Baza yolu (`EXPO_BASE_URL` = `configure-pages`-in `base_path`-ı, məs. `/<repo>`) faylın yerini dəyişmir: `dist` Pages saytının kökü kimi yüklənir və saytın özü baza yolunda açılır, yəni `dist/account-delete/index.html` → `<veb ünvanı>/account-delete/`. Nəticə: GitHub Pages `<veb ünvanı>/account-delete/` üçün 200 qaytarır; `/account-delete` (sonda `/` olmadan) Pages tərəfindən 301 ilə `/account-delete/`-ə yönləndirilir, sonra 200. Statik fayllar `EXPO_BASE_URL` ilə mütləq yoldadır, alt qovluqdan da yüklənir. Yoxlama (deploydan sonra): `curl -s -o /dev/null -w '%{http_code}' -L <veb ünvanı>/account-delete` → `200`; brauzerdə girişsiz açılır, tətbiq adı, addımlar və dəstək e-poçtu görünür. **Yoxlanmayıb:** expo-router-in `/account-delete/` (sonda `/`) ünvanını eyni ekrana uyğunlaşdırması (vebdə bir dəfə açıb baxın). Play Console-da ünvan: `<veb ünvanı>/account-delete` (öz domen sonra). Server tərəfi əlavə iş tələb etmir: ekran mövcud OTP girişi və `account/delete` marşrutunu çağırır; dəstək e-poçtu `app_config.support_email`-dən girişsiz oxunur.
7. **Deploydan sonra yoxlama:** (a) iki dost test hesabı (`[DEMO]`): B-nin şərhinə A `report` → `{ok:true}`; A `feed/comments` → şərh A-ya görünmür, B-yə görünür; (b) admin `aal2` ilə `admin/moderation/list` → şikayət; `admin/moderation/act {report, action:"dismiss"}` → `{resolved:1}`; `select * from public.audit_events where kind = 'moderation' order by id desc limit 3;`; (c) test hesabı avatar yükləyib `account/delete {confirm:"SİL"}` → `{deleted:true}`; SQL: `select count(*) from storage.objects where bucket_id = 'avatars' and name = '<yol>';` → 0, `select count(*) from public.profiles where id = '<uuid>';` → 0; köhnə token ilə `settings/get` → 401; (d) `select public.maintenance_cleanup();` → cavabda `avatar_orphans` (0 gözlənilir; > 0 olarsa `admin/maintenance/avatars` çağırın və səbəbi jurnalda `avatar_remove_failed` ilə axtarın).

## Dalğa 3: S3–S4 rəyinin düzəlişləri (migrasiya `20261209000007`)

1. **Sıra:** `…06`-dan sonra. Yalnız `create or replace function` (cədvəl kilidi yoxdur). Yeni sirr yoxdur; `api` funksiyası dəyişmir (yeni xəta kodu `bad_chars` DB-dən gəlir).
2. **Davranış dəyişiklikləri (pilotçulara):** adda emoji, alt xətt, yunan/erməni hərfləri və görünməz simvollar artıq qəbul olunmur (`bad_displayName`); "Adminov" kimi soyad və "Accademy" sözü olan ad rədd olunur (`name_reserved`); mövcud saxlanmış adlar dəyişdirilmir (yalnız yeni dəyişiklik yoxlanır). Şərhdə idarə/bidi/sıfır enli simvol `bad_chars`. Dayandırılmış istifadəçi axtarışda yoxdur.
3. **Auth parol ayarlarının yoxlanması (açar adları real layihədə yoxlanmayıb):** `deploy-backend`-dən sonra Management API ilə cari konfiqurasiyanı oxuyun və üç dəyəri müqayisə edin: `curl -s "https://api.supabase.com/v1/projects/$SUPABASE_PROJECT_REF/config/auth" -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" | jq '{password_min_length, password_required_characters, security_update_password_require_reauthentication}'` → `10`, `"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789"`, `true`. Fərqlidirsə və ya açar yoxdursa ad səhvdir: `auth-config.mjs`-i düzəldib təkrar deploy, R-20 yenidən qiymətləndirilir. (Token yalnız sahibin mühitində; çata və repoya yazılmır.)
4. **Yoxlama:** `settings/profile {displayName: "Ｋａｒｙｅｒａｍ"}` (tam enli) → `400 name_reserved`; `{displayName: "Kary eram"}` → `400 name_reserved`; şərh `"salam\u202Emalas"` → `400 bad_chars`; A B-yə sorğu → B rədd → A bloklayır, blokdan çıxarır → A sorğu → `429 request_cooldown`.

## Dalğa 3: son təhlükəsizlik rəyinin düzəlişləri (migrasiya `20261209000008`)

1. **Sıra:** `…07`-dən sonra (eyni `deploy-backend` qaçışında ola bilər). İki ifadə indeksi (`audit_events ((detail->>'by')) where detail ? 'by'`, `live_events ((payload->>'identity'))`): `CREATE INDEX` qurulana qədər həmin cədvəllərə yazı gözləyir (pilotda kiçikdir; `lock_timeout 5s`, aşılsa sakit vaxtda təkrar). Qalanı `create or replace function`. **Yeni sirr yoxdur:** istifadəçi adının HMAC-ı mövcud `private.perm_secret` sirrini işlədir (bazada yaradılıb, repoda yoxdur). `api` funksiyası dəyişmir (yeni xəta kodu yoxdur).
2. **Davranış dəyişiklikləri (pilotçulara):** kiril yazılışlı rəsmi ad ("Модератор", "админ", "карьерам") və "Root", "System", "Rəsmi" adları `name_reserved`; "Sadmin", "Staffordov" kimi adlar artıq keçir. Şərhdə istənilən `ad.tld` formalı mətn (`evil.io`, `bit.ly`, `evil[.]com`, `evil dot com`, e-poçt) `link_not_allowed`; nöqtədən sonra boşluqsuz iki latın sözü ("Ok.Sabah") da keçid sayılır (boşluqla yazmaq lazımdır). Qadağan söz diakritiksiz və bölünmüş yazılışda da tutulur. Admin öz hesabını silən kimi admin hüququnu itirir (GoTrue silməsi alınmasa da). `account/export` cavabında yeni bölmələr və `truncated` massivi.
3. **Yoxlama (SQL Editor):** `select public._display_name_check(null, 'Модератор');` → `name_reserved`; `select public._text_ok('evil[.]com');` → `link_not_allowed`; `select public._text_ok('Sağ ol.Təbriklər, saat 10.30');` → `null`; `select count(*) from public.username_released;` dəyişmir (köhnə sətir yoxdur: …06 istehsala bu migrasiya ilə birlikdə gedir).
4. **Veb:** `deploy-web` (yuxarıdakı S5 bəndi 6) `/account-delete` üçün 200.

## Buraxılış qapısı (Gate 3) düzəlişləri (migrasiyalar `20261209000009`–`20261209000012`)

1. **Sıra:** `…08`-dən sonra, eyni `deploy-backend` qaçışında: `…09` (müəllim/admin aal1 ilə başqasının sətrini oxumur: 6 məhdudlaşdırıcı RLS siyasəti + 2 köməkçi), `…10` (istifadəçi limit açarları qonaq həddini yemir: `_user_rate_take`), `…11` (ad və keçid süzgəci), `…12` (`app_config` sütun icazələri). Yalnız siyasət, funksiya və icazə (cədvəl yenidən yazılmır; `…09` siyasət yaradarkən hər cədvələ qısa kilid, `lock_timeout 5s`; aşılsa sakit vaxtda təkrar, fayl təkrar tətbiq oluna bilir). `api` funksiyası yenidən yerləşdirilir (401 cavabında `reason: user_not_found`, kod dəyişmir). Yeni sirr yoxdur. **Kilid gözləməsi:** `…10`–`…12` (və `…13`) `lock_timeout` qoymur; yalnız funksiya/icazə dəyişir, amma `create or replace function` və `grant` həmin funksiyanı işlədən uzun tranzaksiyanı gözləyə bilər: sakit vaxtda tətbiq edin. `…13` (keçid süzgəci: böyük hərfli TLD reqressiyası, "Bəli.com") `…12`-dən sonra, eyni qaçışda.
2. **Davranış dəyişiklikləri:** (a) müəllim/admin TOTP qoşmadan (aal1, `staff_mfa_required` açıq) PostgREST-dən yalnız öz profilini, öz gündəliyini və canlı dərsdə öz/iştirak etdiyi sessiyanı görür; müəllim/admin otağı Edge-dən işləyir (təsirsiz). (b) "ADMlN", "Сапорт", "Helpdesk", "root1", "r00t" kimi adlar rədd; Azərbaycan kiril hərfli adlar ("Әли Мәммәдов") artıq qəbul olunur. (c) şərhdə "evil .com", "evil. com", "evil,com", "evil.c0m" keçid sayılır; "Mr.Ali", "Ok.Sabah" kimi yazılış artıq keçid sayılmır; `…13`-dən sonra "evil.Dev", "Evil.Tech", "Bəli.com" keçiddir, boşluqsuz təmiz latın "Söz.Söz" ("Sagol.Tebrikler") də rədd olunur (R-30). (d) `app_config`-dən klient yalnız lazım olan sütunları oxuyur (`select *` anon üçün rədd).
3. **Deploy anında DOĞRU olmalı olanlar (auditorun siyahısı; hər biri deploydan əvvəl və ya dərhal sonra yoxlanır, bu mühitdə yoxlanmayıb):**
   - [ ] `RATE_LIMIT_SALT` təyin olunub və **≥ 32 simvoldur** (Dalğa 2, addım 3). Yoxdursa `public/*` 503.
   - [ ] Platforma `cf-connecting-ip`-ni **özü qoyur** (klientin dəyərini əvəz edir); əks halda `CLIENT_IP_HEADER` / `TRUSTED_PROXY_HOPS` qurulub. Saxtalaşdırma testi (Dalğa 2, addım 3) keçib.
   - [ ] Anon açar JWT-dir (`eyJ...`), ona görə `[functions.api] verify_jwt = true` `public/*` sorğularını buraxır. Yeni formatlı publishable açar (`sb_publishable_...`) JWT DEYİL: onunla girişsiz marşrutlar şlüzdə 401 ala bilər (yoxlanmayıb; Dalğa 2, addım 2).
   - [ ] Üç Auth parol ayarı qüvvəyə minib (S3–S4 rəyi, addım 3: GET müqayisəsi) və **anonim girişlər (anonymous sign-ins) söndürülüb** qalır.
   - [ ] `APP_ORIGINS` təyin olunub (veb ünvanı; R-08).
   - [ ] `avatars` bucket-i üçün `storage.objects`-də **heç bir siyasət yoxdur** (siyahı bağlıdır): `select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects';` — `avatars`-a aid sətir olmamalıdır.
   - [ ] `app_config.support_email` təyin olunub (R-32).
   - [ ] Yoxlama (`…12`): anon açarla `curl "$URL/rest/v1/app_config?select=updated_by" -H "apikey: $ANON"` → `401/403` (permission denied); `?select=min_version,maintenance,message` → `200`.
   - [ ] Yoxlama (`…09`): TOTP qoşulmamış müəllim test hesabı ilə (`staff_mfa_required` açıq) `/rest/v1/profiles?select=id` → yalnız bir sətir (özü).
4. **İxtiyari sərtləşdirmə (sənədləşdirilib, edilməyib):** `private.perm_secret` iki işə bağlıdır: variant sırası (`_perm`) və silinmiş istifadəçi adlarının HMAC-ı (`_name_hash`). Sirri dəyişmək (rotasiya) eyni anda (a) aktiv sessiyaların variant sırasını dəyişir və (b) 30 günlük ad saxlamalarını qüvvədən salır (köhnə HMAC-lar artıq uyğun gəlmir: silinmiş adı dərhal tutmaq olar). Növbəti iş: hər iş üçün törəmə alt açar (məs. `hmac(secret, 'name-hold')`) — indi tətbiq olunmur. Rotasiya lazım olsa: sakit vaxtda, aktiv testlər bitəndən sonra, və `username_released` cədvəlini yeni HMAC ilə yenidən doldurmaq mümkün olmadığını (ad saxlanmır) qəbul edərək.

## 6. Geri qaytarma

- Funksiyalar: əvvəlki commit-dən yenidən deploy.
- DB: migrasiyalar irəli yazılır; geri qaytarmaq üçün yeni düzəliş migrasiyası (eyni obyekti əvvəlki vəziyyətinə qaytaran `create or replace` / `alter`; tətbiq olunmuş faylı dəyişmək olmaz). Pulsuz planda PITR yoxdur.
- **Riskli migrasiyadan əvvəl (D-405):** Actions → **Baza yedəyi** → Run workflow; yaşıl olandan sonra Server deploy. Məlumat itərsə bu yedəkdən cədvəl-cədvəl bərpa: `docs/BACKUP.md`, "Bərpa".
- Hər riskli migrasiyanın geri qaytarma SQL-i: `docs/ROLLBACK.md` (ilk: `20261220000010`, D-105/106/108/207).

## Sınaq mühiti (staging), domen və poçt: hələ yoxdur (2026-12-23)

- **Sınaq mühiti:** indi dəyişiklik lokal testlərdən və mock E2E-dən sonra birbaşa canlı bazaya gedir. Təklif: ayrıca ikinci Supabase layihəsi, `deploy-backend` və `deploy-web` axınlarına mühit seçimi. Yeni layihə və sirlər sahibin işidir; mağaza yayımından əvvəl edilməlidir.
- **Domen (.az və ya .com):** sahiblə birlikdə alınacaq. Sonra dəyişən yerlər: `SITE_URL` (veb yığımı canonical, sitemap və llms.txt-ni bundan yazır), Supabase Auth "Site URL" və icazəli ünvanlar, `public/index.html` şablonu.
- **SPF, DKIM, DMARC:** yalnız öz domeni olanda mümkündür. Domen alınandan sonra poçt xidmətinin verdiyi üç DNS yazısı əlavə olunur, `DMARC` əvvəl `p=none` ilə başlayır.
