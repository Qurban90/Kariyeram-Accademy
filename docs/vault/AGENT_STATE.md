---
status: active
phase: 1
owner: orchestrator
updated: 2026-12-07
---

# İşçi vəziyyəti

Əlaqəli: [[00-INDEX]], [[CONTRACTS]], [[DECISIONS]], [[PLAN-WAVE-1]], [[BUGS-ROOT-CAUSE]].

## Rollar

| Rol | Model | Nə edir |
| --- | --- | --- |
| Orkestrator | Fable 5.2 | Plan, kontrakt, brief, review, qapılar, birləşdirmə, `docs/vault/`, `docs/adr/`. Məhsul kodu yazmır |
| Worker A | Opus 5.5 (high) | Server, məlumat qatı, domen məntiqi, təhlükəsizlik, server testləri |
| Worker B | Antigravity Gemini 4 Neon (xhigh) | Ekranlar, komponentlər, dizayn sistemi, mətnlər, UI testləri. Yalnız öz worktree-sində yazır (`agy --mode accept-edits`); commit və yoxlamanı orkestrator edir ([[DECISIONS#Q1]]) |

## Fayl sahibliyi

Paralel işçilər eyni fayla toxunmur. Siyahıda olmayan fayl üçün işçi orkestratordan soruşur.

| Sahə | Sahib |
| --- | --- |
| `supabase/**` (migrasiya, funksiya, SQL testi, `config.toml`, `prod/`, `seed.sql`) | A |
| `packages/core/**` | A |
| `scripts/**`, `tests/integration/**`, `tests/load/**`, `tests/util/**` | A |
| `apps/app/src/lib/api.ts`, `queries.ts`, `auth.tsx`, `storage*.ts`, `supabase.ts`, yeni məlumat modulları (`guest.ts`, `social.ts`, `settings.ts`) | A |
| `docs/API.md`, `docs/DATABASE.md`, `docs/SECURITY.md`, `docs/REQUIREMENTS.md` | A |
| `apps/app/app/**` (bütün ekranlar və layoutlar) | B |
| `apps/app/src/components/**`, `src/room/**`, `src/theme.ts`, `src/i18n/az.ts` | B |
| `apps/app/src/lib/learning.ts`, `nav.ts`, `haptics.ts`, yeni UI məntiqi (`tour.ts`, `onboardingFlow.ts`) | B |
| `apps/app/app.json`, `apps/app/package.json`, `package-lock.json` | B (A yeni asılılığı orkestrator vasitəsilə istəyir) |
| `tests/e2e/**` | B |
| `docs/vault/**`, `docs/adr/**`, `CLAUDE.md`, `docs/AI_HANDOFF.md` | Orkestrator |

Kəsişmə qaydaları:
- A yeni xəta kodu əlavə edəndə mətnini özü yazmır: kodların siyahısını hesabatda verir, `az.ts`-ə B əlavə edir.
- Hər dalğada A əvvəlcə "kontrakt commit"-i verir (`api.ts`-də tipli funksiya imzaları, hələ server olmadan da tip yoxlamasından keçir). Bu commit hər iki worktree-yə birləşdirildikdən sonra paralel iş başlayır.
- Toxunulmayan sahələr (hər iki işçi üçün): `apps/app/src/school3d/**`, `app/live/**`, `app/teacher.tsx`, `app/admin.tsx`, `supabase/functions/_shared/live.ts`, `.github/**`.

## Worktree və budaqlar ([[DECISIONS#D-09]])

| Budaq | Worktree | Kim |
| --- | --- | --- |
| `karyeram/roadmap-9` (inteqrasiya; cari iş budağının ucundan) | `repo-review/` | Orkestrator |
| `karyeram/roadmap-9-backend` | `../kariyeram-wt/backend` | A |
| `karyeram/roadmap-9-ui` | `../kariyeram-wt/ui` | B |

2026-12-07-də yaradılıb. Hər qapıdan sonra işçi budaqları inteqrasiya budağına birləşdirilir və yenidən ondan başlayır.

## Yoxlama əmrləri (hər qapıda təzə çıxış)

| Əmr | Nəyi sübut edir | Bu kompüterdə |
| --- | --- | --- |
| `npm run typecheck` | Üç layihədə tip xətası yoxdur | işləyir (2026-12-07: keçdi) |
| `npm test` | Vahid testlər | işləyir (Faza 0: 151/151; Dalğa 1 birləşmiş kod: 178/178) |
| `npm run db:test` | SQL testləri (RLS, RPC) | `PATH="/c/Program Files/PostgreSQL/17/bin:$PATH"` ilə işləyir (2026-12-07: hamısı keçdi) |
| `npm run test:int`, `npm run test:e2e` | İnteqrasiya, veb E2E | Docker yoxdur: işə salınmır ([[DECISIONS#Q8]]) |
| `npm run export:web -w apps/app` + daxili brauzer 390×844 | Veb yığımı açılır | işləyir; girişdən sonrakı ekranlar real OTP tələb edir |
| Sahibin telefonu | Klaviatura, kamera, bildiriş, native çökmə | yalnız sahib |

Lint əmri repoda yoxdur (`package.json`): qapılarda "lint" əvəzinə tip yoxlaması sayılır.

## Tapşırıqlar

| ID | Tapşırıq | Sahib | Status |
| --- | --- | --- | --- |
| T1 | Qeydiyyatda klaviatura inputları örtür | B | `#done` (kod və rəy); telefonda yoxlama gözlənir |
| T2 | Aktiv testdə su nişanı gizlənir | B (+ A: `SECURITY.md`) | `#done`; E2E işə salınmayıb; vebdə risk R-09 (sahibin seçimi gözlənir) |
| T3 | İnformatika dərsləri | A (yükləmə aləti) + B (boş vəziyyət) + orkestrator (real konspektlərin yüklənməsi, Q7) | `#done`: 16 PDF istehsalda; tətbiqdə açılması sahibin hesabı ilə yoxlanmayıb; səsli dərslər T10 |
| T4 | Hook sualları → girişsiz mini test → giriş | A + B | `#done` (kod və rəy); server deploy olunmayıb; alış hissəsi `#blocked` (mağaza hesabları) |
| T5 | Sadələşdirmə, profil şəkli, Paket tabı, 3 addımlı tur | B + A | `#done` (kod və rəy); girişli ekranlar brauzerdə və telefonda yoxlanmayıb |
| T6 | Ümumi sual sayının çıxarılması | B | `#done`: `apps/` altında `2220` axtarışı 0 |
| T7 | Sosial bülleten (dostların nailiyyətləri, like, yorum, şikayət, bloklama) | A + B | `#done` (kod və rəy); deploy olunmayıb, telefonda yoxlanmayıb |
| T8 | Profil (yuxarı sol künc), dostluq sorğusu, QR, paket nişanı | A + B | `#done` (kod və rəy); kamera və kopyalama yeni APK tələb edir |
| T9 | Ayarlar (redaktə, bildiriş, məxfilik, parol, çıxış, hesab silmə, tur) | A + B | `#done` (kod və rəy); şəkil seçimi və xatırlatma yeni APK tələb edir; uzaq push və biometrik giriş sonraya |
| T10 | Səsli dərslərin (dərs saytı) tətbiqə gətirilməsi | A + B | yeni (A2); kəşf gedir |

## Qapılar

| Qapı | Şərt | Status |
| --- | --- | --- |
| Gate 0 | Sahib planı və Q1–Q8-i təsdiqləyir | keçdi (2026-12-07; açıq qalan: A1b qiymət və hədlər) |
| Gate 1 | Kod review, sadələşdirmə, təzə yoxlama çıxışı, T1 üçün telefon yoxlaması siyahısı | keçdi (2026-12-07, `19b5391`): typecheck 0, vahid 189/189, DB testləri 16 fayl, veb yığımı; yekun rəy və təkrar rəy "birləşdirməyə hazır". Açıq: telefon yoxlaması, E2E (Docker), push/deploy (sahibin icazəsi) |
| Gate 2 | Dizayn tənqidi, əlçatanlıq, kod review, yoxlama | keçdi (2026-12-08); təfərrüat Dalğa 2 ledger-ində. Açıq: telefon və girişli ekranların yoxlanması, tam E2E, deploy (sahibin icazəsi, əvvəl server) |
| Gate 3 | Təhlükəsizlik auditi, əlçatanlıq, QA, tam yoxlama, budaqların birləşdirilməsi | keçdi (2026-12-09, `dc0be70`), yoxlanmayanlar Dalğa 3 ledger-ində; push/PR/deploy sahibin icazəsini gözləyir |

## Jurnal

- 2026-12-07 · Faza 0 kəşfi: backend (Opus 5.5), mobil UI (Gemini 4 Neon XHigh, `agy --mode plan`), SDK sənədləri (Expo SDK 58 səhifələri). T3-ün səbəbi istehsal bazasından təsdiqləndi. Vault yaradıldı. Kod dəyişikliyi yoxdur.
- 2026-12-07 · Gate 0: sahib cavab verdi ([[DECISIONS]]). Mağaza ödənişi, hook-dan sonra giriş, iki tərəfli dostluq, profil yuxarı sol küncdə, sosial defolt açıq. Dalğa 1 başladı.
- 2026-12-07 · Dalğa 1 icra: T2 (`989ec95`, `45b5664`), T1 (`c5463fc`), T3 UI (UI budağı) Gemini tərəfindən; T3 yükləmə aləti (`3fb95f8`, `8a39dd4`, `2d2cc86`) Opus tərəfindən. Rəylər: T3 backend lokal PostgreSQL 17-də icra olundu (təsdiq, 7 xırda tapıntı düzəlişə qaytarıldı); T1/T2 təsdiq, xırda düzəlişlər Gemini-yə qaytarıldı. SQL testləri ilk dəfə bu kompüterdə: 15/15 fayl, 359 yoxlama (rəyçinin müvəqqəti klasteri ilə).
- 2026-12-07 · Sahibin ikinci cavabı: A1 (freemium, mağaza hesabları yoxdur), A2 (dərs saytı → T10), A3 (səviyyə testi qeydiyyatdan əvvəl → açıq diaqnostika hovuzu).
- 2026-12-07 · İstehsal: İnformatikanın 16 konspekt PDF-i yükləndi (sahibin icazəsi, Q7). İlk cəhddə skript `C:/...` mənbəyinə görə 16/16 uğursuz oldu (heç nə yazılmadı); nisbi yolla yükləndi, alət düzəldildi və istehsalda təkrar yoxlandı (16 "artıq var", say dəyişmədi).
- 2026-12-07 · Gate 1 (davam edir): iki budaq münaqişəsiz birləşdirildi (`7c85eb0`, backend worktree-də). Birləşmiş kod: typecheck 0, vahid 178/178, DB testləri keçdi, veb yığımı quruldu; giriş ekranı vebdə 390×844 və 360×640-da yoxlandı. Yekun budaq rəyi: kritik yoxdur, "düzəlişlərlə hazır" (SECURITY R-09 və STRIDE sətri, ScreenGuard şərhi, AI_HANDOFF); düzəlişlər işçilərə qaytarıldı. Rəy raundları: T1 3, T3 UI 2, T3 backend 3.
- 2026-12-07 · T10 kəşfi (səsli dərslər): [[DECISIONS#A2]]. Sahibin seçimi gözlənir (A: saytda qalır, B: tətbiqin içinə köçür).
- 2026-12-07 · Gate 1 bağlandı. Üç budaq `19b5391`-dədir (`karyeram/roadmap-9`, `-backend`, `-ui`); `main`-dən 33 commit irəlidə, push olunmayıb. Yekun düzəliş dalğası: SECURITY R-09 Orta → Kritik (vebdə test ekranı qorumasız), `%PDF-` yoxlaması, `16_library_import.test.sql` (17 yoxlama), `roomState.ts` + 7 test, `Sheet` konteksti. Növbəti: Dalğa 2-nin dizayn təklifi (hook sualları, tur, tablar, profil şəkli) və kontraktın dondurulması.
- 2026-12-08 · Sahibin icazəsi ilə `karyeram/roadmap-9` GitHub-a göndərildi (`18bf837`); sahib PR #2-ni açdı (`main` ← `karyeram/roadmap-9`). CI: 6/6 yoxlama keçdi (`test`, `secrets`, `e2e-smoke`, push və pull_request üçün). Qeyd: `e2e-smoke` yalnız E2E skriptinin sintaksisini və Chromium-un açılmasını yoxlayır; tam veb E2E (su nişanı yoxlaması daxil) hələ heç yerdə işə salınmayıb (Docker lazımdır). Göndərməzdən əvvəl lokal tarixçə yenidən yazıldı (açıq repoda üçüncü şəxsin adı qalmasın), ona görə bu jurnalda əvvəl yazılmış commit nömrələri (`989ec95`, `c5463fc`, `19b5391` və s.) artıq mövcud deyil: məzmun eynidir, cari uc `18bf837`-dir. Birləşdirməni sahib edir; sonra `deploy-web` və `android-apk` (`main`-dən, sahibin icazəsi ilə). Server deploy-u lazım deyil (migrasiya və funksiya dəyişikliyi yoxdur).
- 2026-12-08 · PR #2 `main`-ə birləşdirildi (`50cc87f`); budaqlar onunla sinxronlaşdırıldı. Sahib: "gözləmə, Dalğa 2 və 3-ü tamamla". Hökmlər [[DECISIONS]] H1–H7. Dalğa 2 kontraktı donduruldu ([[CONTRACTS#Dalğa 2]]).

## Dalğa 2 icra ardıcıllığı (ledger)

Hər addım bitəndə commit nömrəsi ilə işarələnir; sessiya yaddaşı itərsə buradan və `git log`-dan davam et.

- [x] W2-0 Klient kontraktı (A): `380a277`..`da65cc3` (backend budağı; UI budağına birləşdirilib). 235/235 vahid test. Təhvil qeydi: scratchpad `w2-contract-api.md`
- [x] W2-D Dizayn sənədi: [[DESIGN-WAVE-2]] (`8df4212`)
- [x] W2-A Server (A): backend budağı `dbc867d..e26d91c`; 260/260 vahid, DB 17 fayl / 484 yoxlama. Rəy: "düzəlişlərlə hazır" (S1 IP başlığı, S2 IPv6 /64 + saxlama, S3 duz, S4 təkrar cəhd, M1 lock_timeout, Q1) → düzəliş raundu 1 A-dadır
- [x] W2-B1 T6 mətnlər (B): `95f37ed`
- [x] W2-B2 T4 qarşılama və hook sualları (B): `37d220c`
- [x] W2-B3 T4 girişsiz mini test və nəticə, sinxronizasiya (B): `c4db639`, `cbb324a`; 246/246. Rəy gedir (paket: scratchpad `review-w2-ui-batch1.diff`)
- [x] W2-B4 Profil şəkli, Paket tabı, Əsas ekran (B): `8ec46a6`, `658b915`, `868cc48`
- [x] W2-B5 Tur (B): `6e8872b`
- [x] W2-B6 Sinxronizasiyanın təkrar cəhdi (B): `4ae3329`; W2-B7 dəst 1 rəy düzəlişləri: `6e37702`, `c568744`; 273/273. Dəst 2 rəyi gedir (paket: scratchpad `review-w2-ui-batch2.diff`)
- [x] W2-R Rəylər: server 1 rəy + 3 təkrar rəy (limit), UI dəst 1 və dəst 2 rəyləri + 1 təkrar rəy; açıq qalan yalnız xırda qeydlərdir
- [x] Gate 2 (2026-12-08): birləşmiş vəziyyət (`karyeram/roadmap-9-gate`, backend `1bcb29a` + ui `b589ecf`): typecheck 0, vahid 462/462, DB testləri keçdi, E2E skripti sintaksis ok, veb yığımı; brauzerdə 390×844 və 360×640: `/welcome` → suallar → `/welcome/test` (server yoxdur: qonaq xəta mətni, "Testsiz davam et") → `/welcome/result` → `/sign-in?intent=save`; təkrar açılışda `/sign-in`. Yoxlanmayıb: girişli ekranlar (profil şəkli, Paket, tur), tam E2E, telefon. `karyeram/roadmap-9` bu vəziyyətə keçirildi (Dalğa 3-ün bitmiş hissələri ilə birlikdə)

İcrada (2026-12-08): W2-A server (Opus, backend worktree; hesabat scratchpad `w2-server-report.md`), W2-B1..B3 (UI sürücüsü + Gemini, ui worktree; hesabat scratchpad `w2-ui-batch1-report.md`), Dalğa 3 kontraktı (`docs/vault/CONTRACTS-WAVE-3.md`, Opus memar). Sürücü təlimatı: scratchpad `b-driver.md`. Scratchpad qovluğu: `AppData/Local/Temp/claude/s/906379914939/scratchpad/`. Qeyd: əsas qovluqda commit yalnız yol göstərilməklə edilir və `git status` çıxışı həmişə süzülür.

Dalğa 3 hazırlığı (2026-12-08): kontrakt [[CONTRACTS-WAVE-3]] donduruldu (`9388a26`); dizayn sənədi `DESIGN-WAVE-3.md` yazılır.

## Dalğa 3 icra ardıcıllığı (ledger)

Kontrakt [[CONTRACTS-WAVE-3]] (bölmə 12: server dilimləri S0–S5), dizayn [[DESIGN-WAVE-3]] (iş paketləri P0–P7). UI paketləri uyğun server dilimindən asılı deyil: klient kontraktına (S0) qarşı yazılır.

- [x] W3-S0 Klient kontraktı (A): backend budağı `3b038e9..c09536b`; 368 vahid test; təhvil qeydi scratchpad `w3-contract-api.md`
- [x] W3-S1 Profil və ayarlar (A): backend `637cb6c..be8bf4f`
- [x] W3-S2 Statistika və nailiyyət (A): backend `..b2381ef`; 411 vahid, DB 20 fayl / 776 yoxlama. Hesabat: scratchpad `w3-server-s1s2-report.md`. Rəy gedir (paket `review-w3-s1s2.diff`). Açıq: `answer` baza səviyyəsində +0,045 ms (≈ +15 %), HTTP ölçümü aparılmayıb; parol üçün kod yalnız 24 saatdan köhnə sessiyada tələb olunur
- [x] W3-S3 Dostluq və bildiriş (A): backend `b1b43ef`, `7c901ce`, `a4c8dea`; S1–S2 rəy düzəlişləri `b7ce546`, `b605563`, `01e89ea`, `ddc685c` (migrasiya `…04_review_s1s2`)
- [x] W3-S4 Bülleten (A): backend `d90d35b`, `7757547`, `b6b627d` (migrasiya `…05_feed`); 426 vahid, DB 25 fayl / 1260 yoxlama. Hesabat: scratchpad `w3-server-s3s4-report.md`; rəy gedir (paket `review-w3-s3s4.diff`)
- [x] W3-S5 Moderasiya və həyat dövrü, hesab silmə (A): backend `2b67a86`, `fe44a14`; S3–S4 rəy düzəlişləri `ad21be8` (migrasiya `…07`), sənədlər `341810e`, `1be8a21`; 445 vahid, DB 30 fayl / 1565 yoxlama. Hesabat: scratchpad `w3-server-s5-report.md`; təhlükəsizlik rəyi gedir (paket `review-w3-s5.diff`)
- [x] W3-P0 Təməl komponentlər, `native.ts` (B): `31e0b40`, `b589ecf`, `216a585`
- [x] W3-P1 Ayarlar qabığı, profilin bölünməsi (B): `61418bc`, `7290de4`
- [x] W3-P2 Ad, istifadəçi adı, şəkil, parol (B): `104803c`, `857d419`, `0478195`; 425 vahid. Hesabat: scratchpad `w3-ui-batchA-report.md`; rəy gedir (paket `review-w3-ui-batchA.diff`)
- [x] W3-P3 Öz profil və statistika (B): `942dc93`, `f061a9f`, `c24b646`; qonaq testi `resetDiag` `8cae798`; W3-PA-fix (14 bənd) `2e7ad65`
- [x] W3-P4 Başqasının profili, axtarış, sorğular, dostlar, bloklama (B): `ba5720f`, `a015802`, `e895e07`, `16d1651`; 476 vahid. Hesabat: scratchpad `w3-ui-batchB-report.md`; rəy gedir (paket `review-w3-ui-batchB.diff`)
- [x] W3-P5 QR (B): asılılıqlar `31fa6d0`, `86b983f`; `af63c5b`, `8042c99`. W3-PB-fix (14 bənd): `4fc69eb`, `61051eb`
- [x] W3-P6 Bülleten (B): `0fa0ef0`, `8197e81`, `d5489b5`, `a5991ba`
- [x] W3-P7 Şikayət, `/account-delete` (B): `fe791a1`, `7f411fc`, E2E və xəta mətnləri `9e044b7`; 483 vahid, veb yığımı qurulur. Hesabat: scratchpad `w3-ui-batchC-report.md`; rəy gedir (paket `review-w3-ui-batchC.diff`). YENİ ANDROID YIĞIMI TƏLƏB OLUNUR (expo-camera, expo-clipboard, expo-image-picker, expo-image-manipulator, expo-notifications, qrcode); yığılmayıb və yoxlanmayıb
- [x] W3-R Rəylər: server 3 dilim rəyi + yekun audit + 3 təkrar rəy; UI 3 dəst rəyi + 2 təkrar rəy; bütün vacib tapıntılar bağlanıb
- [x] Gate 3 (2026-12-09, `dc0be70`): typecheck 0; vahid 55 fayl / 582 test; DB testləri 38 fayl; E2E skripti sintaksis ok; veb yığımı; Android JS paketi (`qrcode` → `lib/browser.js`); `apps/` altında `2220` = 0; test ekranında `Watermark` = 0; native modulların statik importu = 0; brauzerdə `/welcome` və `/account-delete/` (deploy surət addımı lokal təkrarlandı). Yoxlanmayıb: girişli ekranlar, tam E2E və inteqrasiya (Docker), telefon və yeni APK, real Supabase (GoTrue, Storage, Edge)

Dalğa 2 açıq qalan (2026-12-08): W2-A düzəliş raundu 2 gözləyir (təkrar rəy: gündəlik hədd sayğacında yarış, `capacity` jurnalsız, XFF son elementi və qeyri-qlobal ünvanlar, inteqrasiya testində duz) — W3-S0 bitən kimi A-ya verilir. UI dəst 1 rəyi: 3 vacib + 5 xırda → dəst 2 sürücüsünə W2-B7 kimi göndərilib.
- 2026-12-08 · W2-A düzəliş raundu 2: backend `3c586f9..476fd31` (373 vahid, DB 18 fayl / 502 yoxlama); təkrar rəy gedir (paket: scratchpad `review-w2-backend-fix2.diff`).
- 2026-12-08 · UI budağına backend birləşdirildi (`3753cf9`: typecheck 0, 412 vahid test). W2-A limit: təkrar rəy 2 bir bloklayan tapdı (IP mənbəyi kaskadı) → düzəliş raundu 3 W3-S1 sessiyasına əlavə olundu. Açıq: `guest.ts`-ə `resetDiag` ixracı lazımdır (UI indi müvəqqəti həll işlədir). İcrada: W3 server S1+S2 (A), W3 UI dəst A = P0–P2 (sürücü + Gemini; hesabat scratchpad `w3-ui-batchA-report.md`), W2 UI dəst 2 rəyi.
- 2026-12-08 · Dalğa 2 son düzəlişlər: UI W2-B8 `c4b73f9`, `a7e77db`; limit raund 3 `2147357`, `c23bed2`. Təkrar rəy: limit "birləşdirməyə hazır"; UI-da 8 bənddən 7-si düzəlib, biri hökmlə qəbul olundu ([[DECISIONS]] H8), qalanı xırda. Gate 2 yoxlaması ayrıca worktree-də gedir (`kariyeram-wt/gate`, budaq `karyeram/roadmap-9-gate` = backend + ui + vault). Dalğa 3: server S1 `637cb6c..be8bf4f` commit olunub (S2 gedir), UI P0a `31e0b40`.
- 2026-12-08 · UI budağına backend yenidən birləşdirildi (`3c3ab47`: typecheck 0, 470 vahid). W3 server S1–S2 rəyi: S2 kod üzrə hazır, S1 üçün 3 vacib düzəliş (adda admin təqlidi, istifadəçi adı yoxlamasına limit, parol siyasətinin deploy skripti) → S3–S4 sessiyasına əlavə olundu. Quraşdırılmalı native paketlər (P5-də): `expo-image-picker`, `expo-image-manipulator`, `expo-notifications`, `expo-clipboard`, `expo-camera`.
- 2026-12-08 · W3 UI dəst A rəyi: kritik yoxdur, 5 vacib + 9 xırda → dəst B sürücüsünə W3-PA-fix kimi göndərildi. Yeni xəta kodu `name_mixed_script` (mətn UI-ya verilməlidir).
- 2026-12-08 · W3 server S3–S4 rəyi: 3 vacib (bloklama ilə sorğu gözləməsinin sıfırlanması, ad yoxlamasının hələ keçilməsi → icazə siyahısı, şərhlərdə gizli simvollar) + xırdalar → S5 sessiyasına əlavə olundu. Hökm: dayandırılmış hesab axtarışda görünmür və yeni sorğu almır.
- 2026-12-08 · W3 UI dəst B rəyi: kritik yoxdur, 4 vacib (profil serversiz boş qalır, 30 san köhnə məlumat, yüklənərkən "0", gündəlik mətni) + 10 xırda → dəst C sürücüsünə W3-PB-fix kimi göndərildi. Server S5 sapmaları: silinmiş istifadəçi adının sha256 heşi 30 gün saxlanır (rəyçi qiymətləndirir), canlı çat mesajları da silinir, `content_reports` açarı dəyişib.
- 2026-12-08 · W3 server S5 təhlükəsizlik rəyi: kritik yoxdur; 2 bloklayan (kirillə rol adları, silinmədən sonra açıqlanmamış izlər) + 7 əlavə → yekun düzəliş raundu bitdi: backend `3e5a1b8` (migrasiya `…08`), `bb035ed` (`deploy-web.yml`: `/account-delete` 200), `ea682d5` (sənədlər; saxlama cədvəli SECURITY.md 4a). 445 vahid, DB 33 fayl / 1787 yoxlama. Hesabat: scratchpad `w3-server-final-fixes-report.md`. Bu raundun təkrar rəyi Gate 3-ün yekun təhlükəsizlik rəyinə daxil ediləcək. Sahibdən lazım: dəstək e-poçtu, qadağan sözlər siyahısı, `RATE_LIMIT_SALT`.
- 2026-12-08 · Bütün UI paketləri (P0–P7) və bütün server dilimləri (S0–S5) yazılıb. İcrada: UI dəst C rəyi; klient qatına kiçik əlavələr (A: `useSupportEmail`, silmədə 401, `useSocialSummary` geri çəkilmə, bildiriş oxundu, hesaba bağlı tur bayrağı, `resetTourStrict`, `passwordRules`). Sonra: birləşdirmə, Gate 3.

## DAYANMA NÖQTƏSİ (2026-12-08 axşam; sahibin istəyi ilə işçilər dayandırıldı, limitlər yenilənsin)

Davam edəndə bu bölmədən başla. Heç nə itməyib; bütün iş lokal commit-lərdədir, push/deploy olunmayıb.

**Budaqlar:** `karyeram/roadmap-9` (inteqrasiya, Gate 2 vəziyyəti + vault) · `karyeram/roadmap-9-backend` HEAD `f60d9b0` · `karyeram/roadmap-9-ui` HEAD `155121e` (backend `46ab81b` daxildir) · `karyeram/roadmap-9-gate` (Gate 2 snapshot-u, `kariyeram-wt/gate`, node_modules köhnədir: yeni paketlər üçün `npm ci` lazımdır).

**Yazılıb və rəydən keçib:** Dalğa 2 tam (Gate 2 keçib). Dalğa 3: server S0–S5 + bütün rəy düzəlişləri (`46ab81b`-ə qədər), UI P0–P7 + PA/PB düzəlişləri.

**Yarımçıq qalan iki iş:**
1. **Backend, Gate 3 təhlükəsizlik düzəlişləri** (brief: yekun audit; hesabat faylı hələ yazılmayıb: scratchpad `gate3-backend-fixes-report.md`). Bitib: bənd 1 (işçi aal1 ilə başqasının profil/gündəlik/canlı dərs sətirlərini oxuya bilmir) = `f60d9b0`. Yarımçıq, COMMIT OLUNMAYIB (backend worktree-də izlənməyən fayllar): `supabase/migrations/20261209000010_user_rate_scope.sql`, `supabase/tests/35_user_rate_scope.test.sql` (bənd 2: qonaq və istifadəçi limit sayğaclarının ayrılması; test qaçışı yarıda kəsilib, yoxlanmayıb). Qalan: bənd 3 (l→i, siyahılar), 4 (Azərbaycan kirili hərfləri), 5 (aralı keçidlər), 6 (`app_config` sütun icazələri), 7 (`retry.ts` yanlış "silindi"), 8 (sənədlər R-17, R-30, deploy siyahısı). Sonra kiçik təkrar rəy.
2. **UI, yekun düzəlişlər W3-PC-fix** (15 bənd; brief sürücüyə verilmişdi, hesabat: scratchpad `w3-ui-final-fixes-report.md`, yarımçıq ola bilər). Bitib və commit olunub: 1–2 (`0e26cbf`), 8 və 15 (`73e08d5`), 3 və 5 (`e2b5fb5`), 4 və 6 (`155121e`). Qalan: 7 (istifadəsiz tur açarları), 9 (`resetTourStrict`), 10 (`passwordRules`), 11 (`mfa_required` mətni), 12 (xəta mətnləri), 13 (ad xətası sahənin altında), 14 (statistika xətası mətni) + sonda `npx expo export --platform android` ilə `qrcode` paketinin Android paketində yığılmasının yoxlanması. Gemini-nin limiti təxminən 22:31-də yenilənir.

**Sonra Gate 3:** backend → ui birləşdirmə; gate worktree-də `npm ci`, typecheck, vahid, DB testləri, veb yığımı, Android JS paketi; brauzerdə `/welcome`, `/account-delete`; yekun UI rəyi (PC-fix); `karyeram/roadmap-9`-a keçid; yekun hesabat (missiyanın 6 bölməli formatı); sahibdən push/PR/deploy icazəsi.

**Sahibdən gözlənən:** dəstək e-poçtu; qadağan sözlər siyahısı; diaqnostika hovuzu üçün suallar; GitHub-da `RATE_LIMIT_SALT`; paket qiyməti və müddəti; mağaza hesabları; T10 üçün A/B; Docker (E2E); yeni APK-nın telefonda yoxlanması.
- 2026-12-09 · Davam: backend Gate 3 düzəlişləri (A, sessiya bərpa olundu). UI W3-PC-fix: 1–6, 8, 15 Gemini tərəfindən commit olunub (`0e26cbf`..`155121e`); Android JS paketi yığıldı, `qrcode` brauzer girişinə düşür (`lib/browser.js`). `agy` "Authentication required" verdi → qalan 7 bənd Claude Sonnet işçisinə verildi ([[DECISIONS]] H9). Sahib `agy`-yə yenidən daxil olmalıdır (gələcək UI işləri üçün).
- 2026-12-09 · Backend Gate 3 düzəlişləri bitdi: `f60d9b0` (…09 işçi aal2), `227113d` (…10 limit sayğacları), `51d56fb` (…11 ad və keçid süzgəcləri), `4a5829f` (…12 `app_config` sütun icazələri), `668ae6e` (silmə təsdiqi `delete_unconfirmed`), `7538c8b` (sənədlər); 502 vahid, DB 37 fayl / 2087 yoxlama (iki qaçış). Hesabat: scratchpad `gate3-backend-fixes-report.md`; təkrar rəy gedir (paket `review-gate3-backend-fixes.diff`). UI: PC-fix tamamlandı (`0a5837b`, `8522219`, `1611d35`; 568 vahid), təkrar rəy 15/15; backend UI-ya birləşdirildi (`f7f2c63`); son iki bənd (`delete_unconfirmed` mətni, `useDiary` sahib süzgəci) Claude işçisindədir.

## YEKUN VƏZİYYƏT (2026-12-09)

Bütün 9 tapşırığın kodu yazılıb, rəydən keçib və `karyeram/roadmap-9`-da birləşdirilib (`dc0be70`; `main`-dən 162 commit irəlidə; push olunmayıb). "DAYANMA NÖQTƏSİ" bölməsi köhnəlib: orada yarımçıq göstərilən iki iş bitib.

Son commit-lər: backend Gate 3 düzəlişləri `f60d9b0`..`7538c8b` (migrasiyalar …09–…12), keçid süzgəci `eeea5e4`, `0748582` (…13); UI yekun düzəlişlər `0e26cbf`..`1dcb2c7` (son 7 xırda bənd və 2 əlavə Claude Sonnet işçisi tərəfindən, [[DECISIONS]] H9).

Deploy sırası (hər addım sahibin icazəsi ilə): 1) GitHub-da `RATE_LIMIT_SALT`; 2) PR → `main`; 3) `deploy-backend` (14 yeni migrasiya, quiet window); 4) deploydan sonra yoxlama siyahısı (`docs/DEPLOYMENT.md`): IP başlığı, açar formatı, parol ayarları, avatar qovluğu; 5) dəstək e-poçtu, qadağan sözlər, diaqnostika hovuzu sualları (SQL ilə, repoya yox); 6) `deploy-web`; 7) `android-apk` (yeni native modullar) və telefonda yoxlama.

Növbəti işlər (bu yol xəritəsindən kənar və ya bloklanmış): mağaza alışı (hesablar açılandan sonra), T10 səsli dərslər (A/B seçimi), uzaq push (Firebase), biometrik giriş, admin moderasiya ekranı, Docker ilə tam E2E və `answer` p95 ölçümü.
- 2026-12-09 · Sahibin icazəsi ilə `karyeram/roadmap-9` GitHub-a göndərildi (`276cfe7`). CI (push): `test`, `secrets`, `e2e-smoke` keçdi; 14 yeni migrasiya və paralel bağlantılı (dblink) DB testləri GitHub-un postgres:16 mühitində ilk dəfə işlədi. PR-ı sahib açır (daxili brauzer GitHub-a daxil deyil). Deploy olunmayıb.
- 2026-12-09 · Sahibin göstərişi ilə ("sən yarat və birləşdir") PR #3 yaradıldı və `main`-ə birləşdirildi: `61ea48e` (164 commit, 195 fayl; PR üzərində 6/6 yoxlama keçdi). Dalğa 2 və 3 indi `main`-dədir. Birləşdirmə deploy etmir: `deploy-backend`, `deploy-web`, `android-apk` əl ilə işə salınır və hər biri sahibin ayrıca icazəsini gözləyir. Server deploy-undan əvvəl: GitHub-da `RATE_LIMIT_SALT`.
- 2026-12-09 · `deploy-backend` №6 (`61ea48e`) **dayandı, istehsala heç nə yazılmadı** (`deploy` işi `skipped`). Səbəb: `checks / secrets` (gitleaks) 2 yanlış həyəcan tapdı: `tests/integration/api.int.test.ts` sətir 395 və 399 (commit `8202d81`), `teacher.token`-dən sonra gələn marşrut adı `'staff/question/diagnostic'` `generic-api-key` qaydasına düşür. Real sirr deyil. Niyə əvvəl görünmədi: push və PR qaçışlarında gitleaks yalnız hadisədəki commit aralığını skan edir (böyük göndərişdə hamısını yox), `workflow_dispatch` isə bütün tarixçəni (258 commit). Düzəliş: iki barmaq izi `.gitleaksignore`-a əlavə olundu (yoxlama zəiflədilmir). Dərs: böyük budağı birləşdirməzdən əvvəl tam tarixçə skanını ayrıca işə salmaq lazımdır. Deploy-dan əvvəlki yoxlamalar: `RATE_LIMIT_SALT` var; istehsalda 19 migrasiya (14-ü gözləyir); anon açar JWT formatındadır; `APP_ORIGINS` dəyişəni yoxdur (R-08, xəbərdarlıq).
- 2026-12-09 · PR #4 (`.gitleaksignore` düzəlişi) `main`-ə birləşdirildi (`e38ccb1`). **`deploy-backend` №7 uğurlu** (19:06–19:12 Bakı): 14 migrasiya tətbiq olundu (istehsalda 33, sonuncu `20261209000013`), Auth ayarları yazıldı (parol açarları siyahıdadır), funksiya sirləri və `api` yerləşdirildi. Deploydan sonra yoxlananlar (canlı): 6 profil yerindədir, `/welcome`-ə səhvən düşəcək mövcud istifadəçi 0, statistikasız profil 0, `feed_events` 0; `avatars` bucket-i (ictimai, 256 KB, jpeg), `storage.objects`-də ona aid siyasət 0, anon siyahı boş; `karyeram-cleanup` cron var; `public/diagnostic` anon JWT ilə 200 `{items: []}` (hovuz boşdur); girişli marşrut anon açarla 401; `questions` REST `[]`; `app_config`: `updated_by` anon üçün rədd, icazəli sütunlar 200, köhnə klientin oxuduğu sütunlar (min_version, maintenance, message, free_access; admin üçün staff_mfa_required) əlçatandır. **IP mənbəyi:** defolt rejim işləyir (platforma `cf-connecting-ip` qoyur); saxta `cf-connecting-ip` sorğusunu Cloudflare özü rədd edir (403, error 1000); saxta `x-forwarded-for`/`x-real-ip` ilə 3 sorğu eyni açarda toplandı (1 açar). Dəqiqəlik limit: 11-ci sorğu `429 rate_limited`. Funksiya jurnalında `api_crash`, `rate_limit_salt_missing`, `client_ip_missing` = 0. **Yoxlanmayıb:** Auth parol ayarlarının GET müqayisəsi (token yalnız sahibdədir; yazma sorğusu qəbul olunub), mobil şəbəkədən çağırış, girişli marşrutların canlı axını, avatar yükləmə, hesab silmə. Boş qalanlar: diaqnostika hovuzu, `moderation_terms`, `app_config.support_email`, `APP_ORIGINS`. Veb və APK hələ köhnə klientdir.
- 2026-12-09 · Sahibin göstərişi ilə `deploy-web` №7 (uğurlu) və `android-apk` №13 (`e38ccb1`) işə salındı. Canlı vebdə yoxlandı: `/welcome` 3 sual işləyir, `/sign-in` ("Parolla daxil ol" var), `/account-delete/` 200 və girişsiz açılır. **Tapıldı (köhnə konfiqurasiya boşluğu, bu buraxılışın reqressiyası deyil):** `APP_ORIGINS` dəyişəni yoxdur, ona görə Edge funksiyası `Access-Control-Allow-Origin` göndərmir və brauzer veb tətbiqin BÜTÜN Edge API sorğularını bloklayır (sübut: səhifədən `fetch` → `Failed to fetch`, PostgREST 401 qayıdır; curl-da ACAO yoxdur). Təsir: vebdə mini test "aça bilmədik" ("Testsiz davam et" var), girişdən sonra Edge-dən gələn hər şey işləmir; 2026-11-20 sərtləşdirməsi istehsala 12-02-də düşəndən bəri belədir. Native (APK) təsirlənmir. Sənədlər və workflow xəbərdarlığı yanlış idi ("CORS açıqdır"); orkestrator da deploy-dan əvvəl bu xəbərdarlığa inanıb sahibə "onsuz işləyir" dedi — səhv. Düzəliş: sənəd/xəbərdarlıq mətni (lokal commit); `APP_ORIGINS = https://qurban90.github.io` və `deploy-backend` təkrarı sahibin icazəsini gözləyir. Dərs: deploy-dan sonra veb yoxlaması brauzerdən edilməlidir (curl CORS-u görmür).
- 2026-12-09 · `android-apk` №13 uğurlu (`e38ccb1`, pilot növü): `karyeram-accademy-pilot.apk` 89.7 MB, "pilot" buraxılışında (19:39 Bakı). Telefonda yoxlanmayıb (yalnız sahib). Yeni native modullar (kamera, mübadilə buferi, şəkil seçici, bildiriş) ilk dəfə bu APK-dadır.
