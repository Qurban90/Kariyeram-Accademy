# Testlər

Nəticələr uydurulmur: hər sətirdəki rəqəm həmin qatın son işə salınmasının çıxışıdır, tarixi sətirdə yazılıb (yük testi 2026-11-04).

| Qat | Əmr | Nəyi yoxlayır | Son nəticə |
| --- | --- | --- | --- |
| Vahid (Vitest) | `npm test` | Alqoritmlər, API handler-ləri, router validasiyası, JWT/LiveKit/webhook, IDOR, telefon, canlı zal modeli, sual idxalı (CSV), medallar | 150/150 keçdi (23 fayl, 2026-12-01) |
| Tip yoxlaması | `npm run typecheck` | `packages/core` və `apps/app` (native fayllar daxil) | Xətasız |
| Lint (ESLint 9) | `npm run lint` | Xəta tutan qaydalar (üslub yox), təfərrüat "Lint" bölməsində | 0 xəta, 108 xəbərdarlıq (2026-12-20) |
| DB (psql) | `npm run db:test` | Sxem, RLS, bütün RPC-lər, limitlər, canlı dərs qaydaları, silinmə | 15 fayl, hamısı keçdi (359 yoxlama, 2026-12-01; yeni: pulsuz mərhələ və öyrənmə dövrəsi) |
| İnteqrasiya | `npm run test:int` | Real Supabase (GoTrue, PostgREST, Edge Runtime), real LiveKit, Mailpit | 12/12 keçdi (2026-12-01; pulsuz mərhələ, `progress` marşrutu və məcburi MFA defoltu əlavə olunub) |
| Veb E2E, mock backend (Playwright) | `npm run test:e2e:mock` | Build olunmuş veb tətbiqi brauzerdə; Supabase və Edge API saxta backend-dədir (Docker lazım deyil). Dörd ssenari (əsas axın, xəta yolu, qapı ekranları, e-poçt/parol + hesab silmə), telefon (390×844) və masaüstü (1280×800). Təfərrüat aşağıda | 62/62 addım keçdi, ardıcıl iki qaçış (2026-12-21 14:48 və 14:50 Bakı vaxtı, bu worktree, hər biri təzə veb build ilə; Windows, quraşdırılmış Google Chrome `E2E_CHROMIUM` ilə; 8 ssenari × ölçü, ~137 s). Yeni yoxlamaların düşə bildiyi mutasiya ilə yoxlanıb. CI-də (`ci.yml`, `e2e-smoke` işi) keçir: 2026-12-22, `8895785`, qaçış 51049559362 |
| Veb E2E, real stek (Playwright) | `npm run test:e2e` | Build olunmuş tətbiq brauzerdə, real stekə qarşı: telefon OTP, razılıq, beş tab, fənn otağı, mövzu testi (izah, sual xətası bildirişi), gündəlik, şərəf lövhəsi, yarımçıq testə qayıtma, Paket, kabinet, konspekt şkafı (mətn + PDF, imzalı URL), ikinci giriş üsulu, müəllim və admin otağı, MFA, canlı dərs (LiveKit, əl qaldırma, chat, Realtime), Dalğa 3 (dostlar, Bülleten Profildən, bildirişlər, blok, şikayət), hesab silmə | **Yoxlanmayıb.** 2026-12-20-də 3D addımları və köhnə tab yoxlamaları çıxarıldı, axın beş taba uyğunlaşdırıldı; bundan sonra işə salınmayıb (Docker yoxdur). Əvvəlki nəticə: 34/34 (2026-12-01, köhnə axın). Əl ilə işə salmaq: `.github/workflows/e2e-full.yml` |
| Native (iOS/Android) | — | — | **İşə salınmayıb** (bu mühitdə SDK yoxdur) |
| Yük testi (lokal) | `node tests/load/load.mjs` | Real axın, 20–150 virtual tələbə | 100 tələbə: 100/100; 150 eyni anda: 100/150 (bax PERFORMANCE.md) |

## Lint

`npm run lint` (`eslint .`, konfiqurasiya `eslint.config.mjs`, ~20 s) üslubu yox, real xətaları yoxlayır: React hook qaydaları (`rules-of-hooks` xəta, `exhaustive-deps` xəbərdarlıq), gözlənilməyən/səhv yerə ötürülən promise-lər (`no-floating-promises`, `no-misused-promises`; tip məlumatı ilə, `apps/app`, `packages/core`, `supabase/functions`) və ucuz JS xəta tutucuları (`no-unreachable`, `no-dupe-keys`, `no-unsafe-finally` və s.). CI-də (`ci.yml`, `test` işi) yalnız "error" səviyyəli qaydalar işi dayandırır: hazırda pozuntusu olmayan qaydalar "error"-dur, mövcud kodda pozuntusu olanlar "warn"-dır və jurnalda görünür (2026-12-20: 0 xəta, 108 xəbərdarlıq). Yeni pozuntunu `eslint-disable` ilə gizlətmə; `--fix` işlətmə, kodu əl ilə düzəlt. Lazımsız `eslint-disable` şərhi də xəbərdarlıq verir. Yoxlanmır: `_vendor`, build çıxışı, `node_modules`, `docs/`.

## Lokal stek

Tələblər: Docker, Node 22, `psql`.

```bash
npm install
```

```bash
npx supabase start -x studio,logflare,vector,imgproxy,supavisor,postgres-meta
```

Bəzi şəbəkələrdə Supabase obrazları ECR-dən yüklənmir; onda `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` əlavə edin. Lokal Twilio konfiqurasiyası üçün `SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN=local-dummy` təyin edin (SMS göndərilmir; test nömrələri `config.toml`-dakı `test_otp`-dədir: `+994500000001..3`, kod `123456`).

LiveKit dev serveri:

```bash
docker run -d --name lk --network supabase_network_karyeram -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server:v1.9.11 --dev --bind 0.0.0.0
```

7880 siqnaldır, 7881/tcp və 7882/udp media portlarıdır (`--dev`): brauzer videonu bu portlardan alır.

Funksiyalar (`supabase/functions/.env.local` faylı gitignore-dadır, nümunə aşağıda):

```bash
npx supabase functions serve --env-file supabase/functions/.env.local
```

```
LIVEKIT_URL=http://lk:7880
LIVEKIT_PUBLIC_URL=ws://127.0.0.1:7880
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret
# Brauzerdən gələn sorğular üçün icazəli origin-lər (vergüllə). Boşdursa ACAO göndərilmir və brauzer Edge sorğularını
# bloklayır: veb E2E 127.0.0.1:8099-da, `expo start --web` localhost:8081-də açılır.
APP_ORIGINS=http://127.0.0.1:8099,http://localhost:8081
# Məcburi (girişsiz public/* marşrutlarının IP limiti), ən azı 32 simvol; yoxdursa public/* 503 verir.
# Bu yalnız lokal nümunədir; istehsalda: openssl rand -hex 32 (docs/DEPLOYMENT.md)
RATE_LIMIT_SALT=local-dev-rate-limit-salt-0123456789abcdef
# Lokal testlər üçün: app_config keşi 1 saniyə (istehsalda təyin etməyin, defolt 30 s)
APP_CONFIG_TTL_MS=1000
```

İnteqrasiya və E2E testləri `app_config`-dəki iki bayrağı (`free_access`, `staff_mfa_required`) özləri qoyur və sonda əvvəlki dəyərinə qaytarır: migrasiyaların defoltu (pulsuz mərhələ açıq, MFA məcburi) ilə kodla abunə və MFA-sız müəllim axınları yoxlanmır. Yeni defoltların özü inteqrasiya testlərində ayrıca yoxlanır.

Playwright-in öz brauzeri yüklənməyən mühitdə (bulud sessiyası) hazır Chromium göstərilir:

```bash
E2E_CHROMIUM=/opt/pw-browsers/chromium npm run test:e2e
```

Demo məzmun (`[DEMO]` etiketli, real bank deyil) `supabase db reset` zamanı `supabase/seed.sql`-dən yüklənir.

## Tətbiqi lokal açmaq

`apps/app/.env` (gitignore-dadır):

```
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
EXPO_PUBLIC_SUPABASE_ANON_KEY=<supabase status çıxışındakı anon açar>
```

```bash
cd apps/app && npx expo start --web
```

Proksi `api.expo.dev`-i bloklayırsa: `EXPO_OFFLINE=1`.

## Veb E2E, mock backend (Docker-siz)

Fayllar: `tests/e2e/mock/` (`mock.e2e.mjs` ssenarilər, `fake-backend.mjs` saxta backend, `demo-data.mjs` `[DEMO]` məzmun, `static-server.mjs`).

Necə işləyir: tətbiq saxta ünvan və saxta anon açarla (`https://demo-e2e.supabase.invalid`, sir deyil) veb üçün yığılır (`tests/e2e/mock/.dist`), kiçik statik serverdə açılır (port defolt 0: sistem boş port verir). Brauzerin Supabase-ə (Auth/OTP/parol, REST, Realtime, Storage) və Edge API-yə (`functions/v1/api/*`) getdiyi hər sorğu Playwright marşrutu ilə yaddaşdakı saxta backend-ə gedir. O, vəziyyət saxlayır: istifadəçi, profil, razılıq (sənəd versiyası ilə), aktiv cihaz, test sessiyası, sualların sırası, cavablar, nəticə, gündəlik, `app_config`. Cavab açarı klientə yalnız cavabdan sonra gedir, sınaqda heç getmir.

Saxta backend klientin göndərdiyinə qarşı ən azı real server qədər sərtdir: Edge API yalnız POST qəbul edir (405), JSON və gövdə yoxlanır, texniki iş (503) və minimum versiya (426) auth-dan əvvəl, marşrut validasiyası və xəta kodları/statusları `router.ts`, `validate.ts`, `errors.ts`, `onboarding.ts` ilə eynidir; razılıq və aktiv cihaz yoxlaması real yerdədir (`_guard`: `session/start`, `question/next`, `answer`; `onboarding/complete`; `profile/get`). REST `select` sütunlarını cədvəlin sxeminə qarşı yoxlayır və yalnız seçilən sütunları qaytarır; süzgəclər (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `is`) tətbiq olunur. GoTrue: OTP (sms/e-poçt), parol, refresh token rotasiyası, `logout` access və refresh tokenləri ləğv edir. Klientin 400 alan (kontraktı pozan) hər sorğusu testi düşürür. CORS: Playwright-in əvəz etdiyi cavablara brauzer CORS yoxlaması tətbiq etmir (yoxlanıb: ACAO başlığı olmayan cavab da qəbul olunurdu), ona görə Edge sorğusunun origin-ini və başlıqlarını `http.ts`-in siyahısına qarşı saxta backend özü yoxlayır.

Seçicilər `testID`-dir (vebdə `data-testid`). testID-i olmayan yerlər rol ilə, məlum konteynerin içində seçilir: `ErrorBox`-un "yenidən cəhd" düyməsi (`role=alert` içində `role=button`; statik testID eyni anda açıq ekranlarda təkrarlanardı), sınaq paletinin xanaları (`palette-sheet` içində `aria-label`), taymer (`aria-label`) və test ekranının "bu cihazda davam et" düyməsi (testID yoxdur, ad ilə). Gözlənilən mətnlər əl ilə yazılmır: `apps/app/src/i18n/az.ts` birbaşa idxal olunur (Node 22.18+).

Nəyi yoxlayır (yeddi ssenari, hər biri telefon 390×844 və masaüstü 1280×800 ölçüsündə; `E2E_SCENARIOS` ilə seçilir):

- **main:** ilk giriş birbaşa mini testə düşür → girişsiz səviyyə testi (serverin izahı, nəticə 1/1) → giriş; səhv OTP rədd olunur; razılıq məcburi bəndsiz keçmir; qarşılama seçimləri və test cavabı `onboarding/complete` ilə serverə çatır; yeni hesabda tur MÜTLƏQ açılır, "Keç" bağlayır və `tour_done_at` serverə yazılır; beş tab; imtahan tarixi Əsasda; mövzu testi (düz/səhv cavab, izah; boş cavab serverə `chosen: null` kimi, nəticə 1/1/1); səhvlərə baxış və su nişanı; vaxtlı sınaq (taymer serverin limitinə uyğun, işarə paletdə və bitirmə pəncərəsində, izah yoxdur, qısa basış bitirmir, son cavab serverdə); Təkrar → "səhvlərim"; Profil statistikası dəqiq 9; çıxış (access və refresh tokenlər ləğv) → yenidən giriş, səhifə yenilənəndə tur açılmır; hesab silmə (`SİL` yazılmadan və qısa basışla silinmir; saxlamaqla silinir, serverdə istifadəçi, profil, sessiya, razılıq, token qalmır; eyni nömrə təzə hesab açır).
- **failure:** `question/next` 500 → Azərbaycanca xəta, "yenidən cəhd", bərpa; yarımçıq test Əsasdan eyni sessiya və eyni sualla davam edir; sual xətası bildirişi (`question/report`) serverə yazılır; `progress` şəbəkədə qırılanda dəqiq "internet yoxdur" mətni; REST `subjects` 500 → fənnə bağlı yol yoxdur, "yenidən cəhd" yolu qaytarır; oflayn (`setOffline`) → `offline-banner`, internet qayıdanda zolaq gedir və düşmüş sorğu düyməsiz özü yenilənir.
- **gates:** texniki iş (açılışda `app_config`, işləyən tətbiqdə API 503) və köhnə versiya ekranı (`app-status-retry`); yeni şərt versiyası (`consent_required`) razılıq ekranına yönləndirir; access token serverdə etibarsız olanda 401 → token yeniləmə → təkrar; başqa cihaz aktivdirsə (`device_not_active`) xəta və "bu cihazda davam et"; bütün sessiyalar ləğv olunanda lokal çıxış.
- **email:** ictimai `/account-delete` girişsiz açılır (yönləndirmə və API sorğusu yoxdur) və girişli halda Hesab ekranına aparır; e-poçt OTP ilə yeni hesab; parolla giriş (səhv parol rədd olunur, düzgün parol birbaşa Əsasa). İstehsal yalnız `AUTH_METHODS=email` ilə yığılır, mock build isə `phone,email` ilədir: fərq yalnız giriş ekranındakı üsul seçicisidir (ikinci build ~25 s əlavə edərdi, edilməyib).
- **mix:** Təkrardan `/mix`: seçimsiz başlamır; iki fəndən iki mövzu, suallar növbələşir; yarıda çıxış və "davam et"; nəticədə mövzuların fənni, gündəlik başlığı; son seçim yadda qalır; fənn otağında səsli dərslər siyahısı (dərsin özü saytdadır, burada açılmır)
- **slow:** motivasiya pəncərəsi (gündə bir dəfə, söndürmə); yavaş şəbəkədə (hər sorğu gecikir) giriş, test və nəticə; adsız sayğaclarda şəxsi məlumat yoxdur.
- Hər addımdan sonra: tutulmayan səhifə xətası (`pageerror`), gözlənilməz konsol xətası, saxta backend-in tanımadığı sorğu (yeni marşrut, kənar ünvan, naməlum sütun, CORS pozuntusu) və kontrakt pozuntusu (400) testi düşürür. Bilərəkdən sındırılan sorğunun brauzer qeydi ("Failed to load resource") yalnız həmin addımın içində, sındırılandan bərpaya qədər gözlənilən sayılır.

Nəyi YOXLAMIR: real serveri (Edge funksiyalarının kodu, SQL/RPC, qiymətləndirmə, FSRS), RLS və icazələri, real SMS/e-poçt, LiveKit və Realtime hadisələrini, telefonu (Android/iOS native kodu). Saxta backend yalnız klientin gözlədiyi cavab formalarını təqlid edir; server formanı dəyişsə və saxta backend yenilənməsə, bu test bunu görməz (real stek testi və telefon yoxlaması lazımdır).

İşə salma (build daxil, ~3 dəq):

```bash
npm run test:e2e:mock
```

Seçimlər: `SKIP_BUILD=1` (hazır build), `E2E_VIEWPORTS=phone` (yalnız bir ölçü), `E2E_CHROMIUM=<yol>` (Playwright-in öz brauzeri yoxdursa, məs. Windows-da `C:/Program Files/Google/Chrome/Application/chrome.exe`), `E2E_HEADED=1`, `E2E_PORT`, `E2E_SCENARIOS=main,failure,gates,email,mix`, `E2E_CPU_THROTTLE=6` (Chromium-un CPU-sunu N dəfə yavaşladır: yavaş CI maşınını təqlid edir). Playwright brauzeri: `npx playwright install chromium`. Xəta olanda ekran şəkli, `trace.zip` (`npx playwright show-trace <fayl>`) və brauzer jurnalı `tests/e2e/mock/artifacts/`-ə yazılır (gitignore-dadır). GitHub-da (`GITHUB_ACTIONS=true`) düşən hər addım, build xətası və çökmə `::error` annotasiyası kimi də yazılır: başlıq, xətanın ilk sətirləri və səhifənin ünvanı jurnala girişsiz `check-runs/<id>/annotations`-da görünür; skript annotasiyasız ölsə, `ci.yml` jurnalın son sətirlərini annotasiya edir.

Yeni addım yazanda (2026-12-21-də CI-nin arabir düşməsinin səbəbi):

- Elementi yalnız `ctx.tid` ilə seç. Aktiv olmayan tab ekranı DOM-da qalır (`z-index: -1`, `aria-hidden="true"`) və Playwright onu "görünən" sayır; `ctx.tid` gizli ekranı atır. Süzgəcsiz "tab bas → ekranı gözlə" heç nə gözləmirdi: `gates` ssenarisinin 401 addımı keçid bitməmiş `reload` edib Əsas əvəzinə Profili açırdı.
- Səhifəni `reloadAt(ctx, /ünvan/)` ilə yenilə (`page.reload()` brauzerin o andakı ünvanını açır).
- `hold(ctx, düymə, () => nəticə)` düyməni nəticə görünənə qədər saxlayır; rəqəm (ms) yalnız "heç nə olmamalıdır" yoxlaması üçündür.
- Saxta GoTrue refresh token təkrarını real server kimi qəbul edir (10 s, `supabase/config.toml` → `refresh_token_reuse_interval`, və ya aktiv tokenin valideyni): səhifə yenilənmənin ortasında bağlananda klient yeni tokeni saxlaya bilmir və köhnəsi ilə gəlir.

## Veb E2E, real stek

`tests/e2e/web.e2e.mjs` (`npm run test:e2e`, `tests/e2e/run.sh`). 2026-12-20-də 3D məktəb addımları (dəhliz, sinif, oxu zalı, canlı 3D sinif) və köhnə tab yoxlamaları (dörd tab, Bülleten tabı) çıxarıldı, axın beş taba (ADR 0013) uyğunlaşdırıldı. **Bu dəyişiklikdən sonra işə salınmayıb**: bu kompüterdə Docker yoxdur. Əl ilə işə salmaq üçün GitHub Actions-da `.github/workflows/e2e-full.yml` ("E2E (tam, real stek)" → Run workflow): runner-də lokal Supabase, Edge Functions və LiveKit dev serveri qalxır, sonra `npm run test:e2e`. Bu workflow da hələ heç vaxt işə salınmayıb (yoxlanmayıb). 2026-12-21-də rəyçinin tapdığı uyğunsuzluqlar düzəldildi (5 addımlı qarşılama, `HoldButton` ilə hesab silmə, kod ləğvinin təsdiq pəncərəsi, su nişanı nəticədə yox suallara baxışda, `social/summary` gözləməsi naviqasiyadan əvvəl, `APP_ORIGINS`), amma işə salınmayıb. Ssenaridə UI mətninə bağlı bir neçə yoxlama (`getByText`) qalır: mətn dəyişsə həmin addım düşür. Lokal stekdə `public/diagnostic` həmişə 503 `ip_unavailable` verir (müştəri IP başlığı yoxdur, 127.0.0.1 qlobal ünvan deyil): ssenari `diag-without-test` yolunu seçir, girişsiz mini test real stekdə yoxlanmır (mock E2E-də saxta backend-ə qarşı yoxlanır).

## Telefonda əl ilə yoxlama (sahib üçün)

Mock test real serveri və telefonu yoxlamır. Hər yeni APK-dan sonra telefonda bu sıra ilə yoxlayın və nəticəni yazın (alındı / alınmadı + ekran şəkli):

1. Nömrəni yazın: SMS kodu gəlir (1 dəqiqə ərzində).
2. Kodu yazın: razılıq ekranı açılır; ad yazın, üç məcburi bəndi qeyd edin.
3. Əsas ekran açılır: altda beş tab var (Əsas, Fənlər, Sınaq, Təkrar, Profil).
4. Əsasda mövzunu seçin, test başlayır; bir suala düz, birinə səhv cavab verin.
5. Hər cavabdan sonra altda izah çıxır (səhvdə düzgün cavab da yazılır).
6. Testi bitirin: nəticə ekranında düz sayı görünür; "səhvlərə bax" işləyir.
7. Təkrar tabı: səhvləriniz orada görünür.
8. Sınaq tabı: sınağı başladın, saat gedir; bitirmək üçün düyməni basıb saxlayın, nəticə açılır.
9. Profil tabı: statistika görünür.
10. Profil → Ayarlar: bölmələr açılır.
11. Ayarlar → Hesab → "Çıxış": giriş ekranına qayıdır.
12. Yenidən daxil olun (yeni SMS kodu): birbaşa Əsas ekran açılır, razılıq yenidən soruşulmur.
13. Ayarlar → Hesab → "Hesabı sil": xanaya `SİL` yazın, düyməni basıb saxlayın; hesab silinir və giriş ekranı açılır. Bunu yalnız sınaq hesabı ilə edin.

## CI

`.github/workflows/ci.yml`: `npm ci`, tip yoxlaması, vahid testlər, DB testləri (Postgres 16 servisi), veb build, gitleaks və `e2e-smoke` işi: Playwright Chromium quraşdırılır, real-stek skriptinin sintaksisi yoxlanır və mock E2E (`npm run test:e2e:mock`) telefon və masaüstü ölçüsündə işə düşür (Playwright brauzeri `actions/cache` ilə Playwright versiyasına görə keşlənir; keş yoxdursa adi quraşdırma); xəta olanda materiallar artefakt kimi yüklənir. Bu iş GitHub-da işləyir (2026-12-22, `8895785`: üç işin üçü də yaşıl). İnteqrasiya testləri və real-stek E2E Docker stek tələb edir: hər push-da yoxdur, real-stek E2E üçün əl ilə `e2e-full.yml`.

## Qeyd: dəyişkən nəticə

Lokal Supabase yenidən başladılandan dərhal sonra bir dəfə canlı zal addımı Realtime abunəsi gecikdiyi üçün uğursuz oldu; konteyner tam qalxandan sonra ardıcıl işə salmalarda keçdi. İstehsalda Realtime soyuq başlanğıcı ayrıca izlənməlidir.
