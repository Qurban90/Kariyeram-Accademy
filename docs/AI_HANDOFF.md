# AI təhvil sənədi

Son yeniləmə: 2026-12-23. Dəyişməyən qaydalar `CLAUDE.md`-dədir; burada yalnız vəziyyət, qərarlar və növbəti işlər var. İşi bitirəndə bu faylı yenilə, köhnəlmiş sətirləri sil.

## Sadə Əsas, qeydiyyat, 40 bəndlik siyahı (2026-12-23, yalnız lokal)

Budaq `karyeram/mixed-topics`. **Push və deploy olunmayıb**, sahibin ayrıca icazəsi lazımdır. Qərarlar: ADR 0019 (Əsas, nəticələr, qeydiyyat, motivasiya), ADR 0020 (adsız sayğaclar).
- **Deploy sırası:** server (migrasiya `20261223000001`, yeni marşrutlar) → veb → APK (versionCode 23). Yeni klient köhnə serverlə də işləyir: motivasiya ümumi mətnə düşür, sayğaclar göndərilmir.
- **Yoxlanıb:** typecheck, vahid testlər (1115), mock E2E (7 ssenari, telefon və masaüstü), DB testi 52 PGlite-da.
- **Yoxlanmayıb:** real telefon; real e-poçtla qeydiyyat; `test:int`; `test:e2e` (yeni axına uyğunlaşdırılıb, Docker olmadığı üçün işə salınmayıb).
- **PGlite məhdudiyyəti:** 13 DB testi orada işləmir (9-u `dblink` istəyir, 16, 17, 19, 20 isə mühitə görə düşür və bu migrasiyasız da düşür). Tam yoxlama CI-dədir.
- **Sahiblə birlikdə sona saxlanıb:** domen və poçt yazıları (SPF, DKIM, DMARC); yedəyin parolu (`BACKUP_PASSPHRASE` sirri; `SUPABASE_POOLER_HOST` dəyişəni də yoxdur, **gecəlik yedək hələ heç vaxt işləməyib**); kənar yoxlayıcı (UptimeRobot, `docs/BACKUP.md`); sınaq mühiti (`docs/DEPLOYMENT.md`).
- **Mağazadan əvvəl:** Google və Apple girişi ya qoşulmalı, ya `EXPO_PUBLIC_SOCIAL_LOGIN=off`.

## Parol, 14 açıq, yeni Əsas səhifə, sürət (2026-12-22, yayımlanıb)

**Yayım (2026-12-22):** server `6eb73f9` (`deploy-backend` #14, migrasiya `20261222000010`), veb `0d17bbc` (`deploy-web` #12), hər ikisi uğurlu. APK versionCode 22 lokal yığılıb, `59e30d2`-dən: `59e30d2` (həftə sayında boş suallar, səhv/boş ayrı, telefonda kiçilən başlığın yeri, reklam bağlı mətni) vebdə də var.
**Canlı yoxlanıb:** qorunan marşrutlar hesabsız 401, `public/diagnostic`, `library/pdf` 200, Edge-də 5xx və bazada xəta yoxdur, `public` sxemində açıq `security definer` funksiya qalmayıb; APK virtual telefonda (Əsas, beş tab, pəncərə, PDF, səsli dərsin açılması).

Budaq `karyeram/mixed-topics`. Sahibin 6 tapşırığı; dörd iş budağı (`karyeram/v3-parol`, `v3-esas`, `v3-server`, `v3-suret`) buraya birləşdirilib.
- **Parol (ADR 0018):** qeydiyyatda razılıqdan sonra parol məcburidir (`app/set-password.tsx`, qərar `src/lib/passwordGate.ts`); köhnə hesabda "Sonra" (7 gün). Ən azı 10 simvol, hərf və rəqəm, şəxsi məlumat və məşhur parol yox; sızmış parol yoxlaması `account/password-check` (yalnız heşin 5 simvolu gedir). "Parolu unutmusan?" kodla giriş → yeni parol.
- **14 açıq** (`docs/SECURITY.md`): migrasiya `20261222000010`. Tapılan və düzələn: silinmiş hesabın kodu yenidən işləyirdi; dayandırma hesabı silib-yaratmaqla itirdi; klient sınaq vaxtını 4 saata uzada bilirdi.
- **Palitra və Əsas (ADR 0017):** ağa yaxın krem fon, loqonun tünd göyü (`btn`), sarı vurğu; Əsas `src/components/home/`.
- **Sürət (ADR 0014, "Vaxt büdcəsi"):** pəncərə 304 → 145 ms (masaüstü Chrome), bağlanma dərhal; tab keçidində sorğu yalnız məlumat 30 saniyədən köhnədirsə (`useFocusRefresh`); test ekranı saniyədə bir çəkilmir; Android-də səhifə keçidi `fade`.
- **Yayımdan sonra hələ yoxlanmayıb:** canlı çat (Realtime RLS köməkçiləri `private` sxemindədir), yeni hesabla qeydiyyat → parol → Əsas, parol dəyişəndə gedən məktub.
- **Yoxlanmayıb:** real telefon, iOS, real GoTrue (parol, `reauthenticate()` SMS hesabında), `test:int`, `test:e2e` (Docker yoxdur).
- **Sahibin qərarı gözlənilir:** məxfilik mətninə "dayandırılmış hesab silinəndə e-poçt/telefonun oxunmaz izi dayandırma bitənə qədər qalır" cümləsi (mətn dəyişsə yeni versiya və yenidən razılıq lazımdır); APK-nı kiçiltmək (yalnız arm64 −26 MB, pilotda R8).
- **Dərs saytı (`Karyeram_Sayt/`, repoda deyil):** `TOKEN_SECRET`, sorğu həddi və ləğv olunmuş tələbə yoxlaması yazılıb, deploy olunmayıb; əvvəl `npx wrangler secret put TOKEN_SECRET` (`DEPLOY.md`).

## Müdirin rəyi: qarışıq test və səsli dərslər (2026-12-22)

Budaq `karyeram/mixed-topics` (yayım auditinin düzəlişləri `karyeram/audit-fix-e` üstündə). Palitra sahibin qərarı ilə sonraya saxlanıb.
- **Çoxfənli qarışıq test:** `/mix` (Təkrar və fənn otağından). `session/start` `subject`-siz və `mode: mixed` ilə; migrasiya `20261222000001`. Eyni migrasiya PostgREST-in 1000 sətir həddini də aradan qaldırır: bütöv Qanunvericilik (2181) və İnformatika (1199) testində sualların bir hissəsi heç vaxt düşmürdü (`candidates_json`).
- **Səsli dərslər:** 15 dərs (`voiced_lessons`) karyeram-ders saytından WebView-da açılır; birdəfəlik bilet `lesson/ticket` → sayt `public/lesson/redeem`; migrasiya `20261222000002`. Saytın kodu repoda deyil: `KARYERAM ACC/Karyeram_Sayt/` (`worker.js`, `/api/app-enter`), `npx wrangler deploy` ilə.
- **Deploy sırası:** server (`deploy-backend`) → dərs saytı → veb → APK. Əks sırada dərs "server xətası" verir.
- **Şərtlərin 2026-12-24 versiyası 2026-12-24-də yayımlanıb** (server #15, veb #13). **2026-12-25 versiyası yazılıb, yayımlanmayıb** (migrasiya `20261225000001`): server və veb birlikdə deploy olunmalıdır. `SENTRY_DSN` yalnız bundan sonra təyin edilir. PostHog, Honeybadger və Google/Apple girişi mətndə yoxdur: qoşulsa, yeni versiya lazımdır.
- **İngiliscə hüquqi mətn (2026-12-24-də yayımlanıb):** `/legal/privacy-en` və `/legal/terms-en`, mənbə `apps/app/src/i18n/legal.en.ts`, surət `docs/legal/*.en.md`. Əsas mətn azərbaycancadır: orada cümlə dəyişəndə ingiliscəni də dəyiş (`legal.test.ts` rəqəmləri, ünvanları və xidmət adlarını tutuşdurur). Google Play-ə məxfilik ünvanı kimi ingiliscə səhifə verilə bilər. `/account-delete`-də qısa ingiliscə izah var. Açıq qalan: AdMob razılığını sonradan dəyişmək üçün düymə yoxdur (Google UMP "privacy options"; razılıq tələb olunan ölkələr üçün).
- **Şərtlər 2026-12-20-də yenilənib:** köhnə hesab ilk testdə və ya dərsdə razılıq ekranına düşür. Bu, gözlənilən davranışdır.
- Yoxlanmayıb: `test:int` (Docker yoxdur). ElevenLabs səslərinin kommersiya hüququ və dərslərdəki 3 GPL/GFDL şəkil sahibdən cavab gözləyir.

### Açılış videosu (2026-12-22, `8895785`)

Telefonda hər soyuq açılışda 4 saniyəlik loqo videosu və yeni göy-qızılı tətbiq ikonu (ADR 0016, FR-115): qaydalar `apps/app/src/lib/intro.ts`, pleyer `src/components/IntroPlayer.tsx`.
Yoxlanıb: vahid testlər; brauzerdə müvəqqəti yığımla oynama, birinci girişdə toxunuşun kəsməməsi, ikinci girişdə sona keçid, video açılmayanda davam.
Yoxlanmayıb: telefon və emulyator (yeni native modul var, yeni APK lazımdır). Loqo tətbiqdə yalnız adı ilə birlikdə çəkilir (`Logo`, `src/components/Brand.tsx`; sahibin qaydası 2026-12-22). **Yayım (2026-12-22):** `main` = `2c84733`; server `deploy-backend` #13 (4 yeni migrasiya), dərs saytı (Worker `40d7874b`), veb `deploy-web` #10, hamısı uğurlu. APK (versionCode 21, lokal yığım) bu budaqdandır: videonun sonundakı qara kadr düzəldi (Android video səthini şəffaflaşdırmır, qaraldır; sonda son kadrın şəkli durur) və video 864×1920 oldu; bu commit-lər hələ `main`-də deyil. Virtual telefonda yoxlanıb: açılış, toxunub keçmə, ikon, dərs siyahısı. Yoxlanmayıb: canlı serverlə dərsin açılması və qarışıq test (hesab yeni şərtləri təsdiqləməlidir), real telefon. Lokal yığımda yalnız fayl (video, şəkil) dəyişəndə Gradle köhnəsini götürür: əvvəl `android/app/build/generated/{res,assets}/react/release` silinir. Tətbiq açıq ikən üstündən quraşdıranda virtual telefonda ilk video donur, sonrakı açılışlar normaldır.

## UI 2027, 2-ci mərhələ (2026-12-19)

Budaq `karyeram/ui-2027` (push edilməyib, `main`-də deyil). Təfərrüat: `docs/vault/UI-2027/00-UI-2027-INDEX.md`, "Kodda 2-ci mərhələ". Yeni test/nəticə/səhvlər axını, sınaq paleti, konspekt oxu, imtahan tarixi və söz, basıb saxla təsdiqi, Şərtlər/Məxfilik səhifələri, 3D məktəb və `three`/`expo-gl` çıxarıldı. Lokal APK bu kompüterdə yığılır (`docs/vault/Android/`). Veb E2E (`tests/e2e/web.e2e.mjs`) köhnə UI-ya (3D, dörd tab) bağlıdır və yenilənməlidir; veb isə yenidən qurulacaq (sahibin qərarı).

### UI 2027, P1 (Instagram analizi 2) və yarıda çıxma pəncərəsi (2026-12-19, commit olunmayıb)

Sahib özü commit və push edəcək. Edilənlər:
- Testdən/sınaqdan yarıda çıxanda təsdiq pəncərəsi (`leave-sheet`): neçə sual həll olunub və neçəsi qalıb, real "bu gün N tələbə bu fəndən test bitirib" (`stats/today`, 3-dən az olanda göstərilmir), çıxanda nə olur (məşq saxlanır; sınaqda taymer dayanmır). Android geri düyməsi və geri sürüşdürmə `beforeRemove` ilə tutulur; vebdə brauzerin "geri" düyməsini tutmaq olmur.
- Səhvlərə baxışda "Bu suala verilən N cavabın X%-i düzdür" (`session/review` → `others`, 20-dən az cavabda null).
- Nəticədə story kartı (1080×1920 PNG, `StoryCard`, react-native-svg `toDataURL`; vebdə yalnız önizləmə) və təxminən iki testdən birində "Bonus: yadda saxla" kartı (düz cavablanan sualın öz izahı).
- "Sınaq" və "Təkrar" tabına uzun basanda qısayollar (`src/lib/shortcuts.ts`); Fənlər, Təkrar və Profildə sürüşdürəndə kiçilən başlıq (`Screen collapse`); Fənlərin altında axtarış → `/search` (cihazda süzmə, `src/lib/search.ts`).
- Girişdə son üsula "Son dəfə" nişanı (`src/lib/lastAuth.ts`), profildə hədəf kimliyi ("Gələcək dövlət qulluqçusu").
- Animasiyalar: pəncərə aşağıdan qalxır, açarda "squash", təsdiq nəbzi (`Pulse`). Hamısı "Hərəkəti azalt" ayarına baxır.
- Hadisə planı: `docs/SECURITY.md` 6a.

**Server dəyişikliyi deploy olunmayıb:** yeni migrasiya `20261219000001_review_others.sql` (session_review + finished_today) və Edge marşrutu `stats/today`. Deploy olunana qədər tətbiq bu iki cümləni sadəcə göstərmir (köhnə server sahəni qaytarmır). Deploy `deploy-backend` axını ilə, `main`-dən, sahibin icazəsi ilə. DB testi (`01_rpc`) yeniləndi, amma bu kompüterdə işə salınmayıb.

P1-dən edilməyənlər (səbəb): Google/Apple girişi (Google Cloud və Supabase-də provayder ayarı lazımdır, hesab işləri sahibindir); paket ekranı, qiymət, alışın serverdə yoxlanması (sahib sonraya saxladı, məhsul qaydası 10); mini-test → ilk mövzuya irəliləyiş və "ən çox səhv edilən sual" teaseri (server dizaynı lazımdır); kartın genişlənməsi (shared element), bulanıq ikon keçidi, əlfəcin animasiyası (əlfəcin funksiyası yoxdur), yükləmə düyməsi → zolaq (PDF yükləmə düyməsi yoxdur). `ilike` escape artıq var (`admin_find_users`).

### UI 2027, P2 və animasiya blokları (2026-12-19, commit olunmayıb)

- Solan bilik xəritəsi: xana FSRS təkrarı gözləyən sualların payı qədər solur, ¼-dən çoxdursa kəsik çərçivə (`fadeOf`, `MapCell fade`), kartda "N mövzu solur: təkrar et".
- Bülletendə aşağı sürüşəndə tab bar yığcamlaşır (`src/lib/tabBarMode.ts`).
- Nəticədə bal `ZoomIn`, göstəricilər və sətirlər süzülərək gəlir (maska əvəzinə; MaskedView yeni native paket istəyirdi).
- `theme.ts`-də qatlar (`layers`: base, raised, overlay), qaranlıq rejim gələrsə eyni sıra.
- Animasiyalar Reanimated 4 bloklarına keçdi (ADR 0014, `Motion.tsx`). **Yeni native modul: APK yığılıb telefonda yoxlanmayıb.**
- Tapılan köhnə xəta düzəldi: `Screen scroll={false}` ekranlarında (Bülleten, Dostlar, Sorğular, Bildirişlər) siyahı sürüşmürdü (məzmun hündürlüyə bağlanmırdı).
- P2-dən qalan: həftəlik canlı sınaq (sahibin qərarı + server), AI izahı üçün prompt injection qorunması (AI funksiyası yoxdur).

### Play-ə hazırlıq və reklam (2026-12-19, commit olunmayıb)

UI 2027 `main`-dədir (PR #5, `15bfa63`); `deploy-backend` №9 uğurlu (migrasiya `20261219000001` istehsalda). Bu blokda:
- **AdMob** (ADR 0015): banner yoxdur (sahibin rəyi). Hər 3 testdən bir nəticədən çıxanda tam ekran video (8 dəq ara) və mükafatlı video → seriya qoruyucusu (Əsas → seriya nişanı; `streak/freeze`, migrasiya `20261219000002`, DB testi 39). Emulyatorda mükafatlı test videosu işləyib; qoruyucu marşrutu deploy olunmayıb.
- **Store yığımı (AAB, R8):** lokal yoxlandı. İki R8 qaydası əlavə olundu: LiveKit (`livekit.org.**`, yığım dayanırdı) və Room/WorkManager (açılışda çökürdü).
  `versionCode` CI-də `github.run_number`-dan (`app.config.js`, `ANDROID_VERSION_CODE`).
- **Veb:** `/legal/privacy/` və `/legal/terms/` birbaşa 200 (Play məxfilik ünvanı); `deploy-web` hələ işə salınmayıb.
- Play materialları (repoda deyil): `KARYERAM ACC/UI_Yenilenme/Play_Store/` (8 ekran şəkli, feature graphic, ikon, Console mətnləri və formalar).
- Sahibdən gözləyən: yükləmə açarı + 4 `ANDROID_KEYSTORE_*` sirri, AdMob hesabı və 3 dəyişən, dəstək e-poçtu, yoxlayıcı üçün parollu test hesabı. `APP_ORIGINS` əlavə olunub (2026-12-19), backend təkrar deploy olunmalıdır.
- Açıq qərar: OTA yeniləmə (`expo-updates`) qoşulmayıb; kiçik düzəliş də mağaza yeniləməsi tələb edir.

## Yol xəritəsi: 9 tapşırıq (2026-12-07-dən)

Sahibin missiya sənədi ilə üç dalğalı iş gedir: plan, kontraktlar, qərarlar və vəziyyət `docs/vault/`-dadır (Obsidian qovluğu; əvvəl `AGENT_STATE.md` və `DECISIONS.md`-i oxu). İş bölümü: orkestrator (plan, rəy, qapılar), backend işçisi, UI işçisi (Antigravity/Gemini; yalnız öz worktree-sində yazır).

**Vəziyyət 2026-12-09:** Dalğa 1 `main`-dədir (PR #2, `50cc87f`). Dalğa 2 (motivasiya sualları, girişsiz mini test, profil şəkli, Paket tabı, 3 addımlı tur, sual sayı mətnləri) və Dalğa 3 (bülleten, dostluq, profil, QR, ayarlar, parol, hesab silmə, şikayət və moderasiya) `karyeram/roadmap-9`-dadır (`dc0be70`): push və deploy olunmayıb, telefonda yoxlanmayıb. Yoxlama: typecheck, vahid 582/582, DB testləri 38 fayl, veb yığımı, Android JS paketi; inteqrasiya və tam E2E işə salınmayıb. Dalğa 3 beş yeni native modul gətirir (kamera, mübadilə buferi, şəkil seçici, şəkil emalı, bildiriş): yeni APK lazımdır. Deploy sırası və açıq qalanlar: `docs/vault/AGENT_STATE.md`, "YEKUN VƏZİYYƏT"; deploydan əvvəl yoxlama siyahısı: `docs/DEPLOYMENT.md`; silinmədən sonra saxlanan məlumat: `docs/SECURITY.md` 4a.

**Dalğa 1 (2026-12-07; `main`-ə birləşdirilib):**
- T1: giriş və qeydiyyatda klaviatura sahələri örtmür (`Screen keyboard`, `src/components/KeyboardScroll.tsx`, `src/lib/keyboard.ts`). Yeni native kitabxana yoxdur.
- T2: aktiv test ekranında su nişanı göstərilmir (sahibin qərarı, `docs/vault/DECISIONS.md` D-02); nəticə baxışında və konspektdə qalır. Vebdə test ekranının indi nə ekran qoruması, nə su nişanı var (`docs/SECURITY.md` R-09).
- T3: "İnformatikada dərslər görünmür" kod xətası deyildi, konspekt şkafı boş idi (`docs/vault/BUGS-ROOT-CAUSE.md`). Fənn otağında boş və xəta vəziyyətləri düzəldi; toplu konspekt idxalı `npm run import:library` (`docs/DATABASE.md`, "Konspekt idxalı").
- Yoxlama (2026-12-07, sahibin kompüteri): tip yoxlaması xətasız, vahid testlər 178/178, DB testləri keçir (bu kompüterdə ilk dəfə: PostgreSQL 17 PATH-a əlavə olunmaqla), veb yığımı qurulur və giriş ekranı 390×844, 360×640-da açılır. İnteqrasiya və veb E2E işə salınmayıb (Docker yoxdur).

**Qərarlar (sahib, 2026-12-07; təfərrüat `docs/vault/DECISIONS.md`):** ödəniş mağaza vasitəsilə olacaq və kodla aktivləşdirmə ekranı çıxarılacaq (mağaza hesabları hələ açılmayıb); pulsuz istifadə qalır, paket tam giriş verir; motivasiya sualları və mini səviyyə testi qeydiyyatdan əvvəl (girişsiz kiçik diaqnostika hovuzu); sosial hissə defolt açıq, iki tərəfli dostluq; profil yuxarı sol küncdə; uzaq push sonraya. Bu qərarlar `CLAUDE.md`-dəki məhsul qaydası 7 və 10-u və ADR 0009-u dəyişir: icra olunan dalğada ADR yazılır.

## Budaqlar

- `main`: buraxılış budağı. V1 işləri (dörd tab, yeni server marşrutları) 2026-12-01-də pull request #1 ilə birləşdirilib (`16a8ffe`, sahib özü birləşdirib). `karyeram/foundation`: əvvəlki iş budağı (çökmə düzəlişi; `main`-dədir). `claude/optimistic-keller-f0ke0o`: AI iş budağı; birləşdirmədən sonrakı commit-lər (test düzəlişləri, idxal qaydası, sənədlər) `main`-də deyil, yeni pull request ilə gedir (sahibin icazəsi ilə). AI `main`-ə birbaşa push etmir: birləşdirməni sahib təsdiqləyir. Deploy axınları 2026-12-02-də sahibin icazəsi ilə sıra ilə işə salındı (`main`, `16a8ffe`): `deploy-backend` #5 uğurlu, `deploy-web` #5 uğurlu, `android-apk` #10 uğurlu (APK "pilot" buraxılışında). Sahibin kompüterində repo `KARYERAM ACC/repo-review/` qovluğundadır; orada `gh` yoxdur, axınlar daxili brauzerdə (sahib GitHub-a girib) "Run workflow" ilə başladılır, vəziyyət GitHub-un açıq API-si ilə izlənir.
- `claude/blissful-goldberg-116p9n`: 2.5D səhnə təklifi. ADR 0009 ilə əvəz olunub; ondan yalnız pulsuz mərhələ migrasiyası (`6d005f8`) götürülüb. Sahib silinməsinə icazə verib (2026-12-01), amma bulud sessiyası budaq silə bilmir (git və API 403 qaytarır): sahib GitHub-da özü silməlidir. Son commit: `39c0c656a32625c1921c120020c19fbea0c83ec3` (lazım olsa bu nömrədən bərpa olunur).
- "Pillə" adlı budaq GitHub-da yoxdur (köhnə tətbiq yalnız git tarixçəsindədir). `main`-ə push üçün sahibdən icazə al.

## Hazır olanlar (testlə təsdiqlənib)

2026-12-02, sahibin kompüteri: tip yoxlaması xətasız, vahid testlər 151/151 (idxal qaydası testi əlavə olundu); DB, inteqrasiya və E2E burada işə salınmayıb (deploy axınlarının CI yoxlamaları — test, e2e-smoke, secrets — yaşıl keçib). Ondan əvvəlki tam yoxlama 2026-12-01, lokal mühit: tip yoxlaması xətasız; vahid testlər 150/150 (23 fayl); DB testləri 15 fayl, 359 yoxlama, hamısı keçdi (yeni: `15_learning_loop`, 25 yoxlama). İnteqrasiya testləri 12/12 və veb E2E 34/34 (lokal Supabase + LiveKit, Docker ilə; E2E iki ardıcıl qaçışda). Yeni ekranlar əlavə olaraq saxta serverlə brauzerdə (390×844, telefon rejimi) açılıb. İnteqrasiya testləri ilk qaçışda 3 yerdə düşdü: səbəb məhsul xətası yox, köhnə test şərtləri idi (testlər `free_access = false` və `staff_mfa_required = false` defoltuna güvənirdi, migrasiyalar isə ikisini də `true` edir); testlər indi bayraqları özləri qoyur və yeni defoltları ayrıca yoxlayır. Native kod yolu heç bir testlə yoxlanmır.

- Dörd tab (ADR 0009): Əsas (hazırlıq, seriya, fənlər, altda tək "növbəti addım"), Fənlər, Təkrar (FSRS növbəsi, səhvlərim, zəif mövzular, gündəlik, şərəf lövhəsi), Paket (kodla aktivləşdirmə, hesab, vebdə 3D tur).
- Test ekranı: nəticə işarə və yazı ilə ("Düzgün cavab", "Sənin cavabın"), 56 px variantlar, toxunuş titrəməsi (yalnız telefonda), altda sabit düymələr, "Xəta bildir" pəncərəsi. Müəllim otağında "Sual bildirişləri" tabı.
- Fənn otağı: "Öyrən" (konspekt şkafı geri qayıtdı, boşdursa testə yönləndirir; Dalğa 1-dən: mövzusu da olmayan fəndə digər fənlərə yönləndirir) və "Özünü yoxla"; "Başla" düyməsi altda sabitdir; mövzu sətrində "N sualdan M-i düz".
- Giriş: telefon və e-poçt OTP (parolsuz), razılıqlar, hesab silmə və ixrac, ikinci giriş üsulu bağlama.
- 3D məktəb turu (yalnız veb, Paket tabından; defolt deyil: ADR 0009): tam ekran dəhlizdə joystiklə gəzinti, qapının yanında "Daxil ol", fənn sinfində 12 partadan istədiyinə oturma (yaxınlaşıb və ya üstünə toxunub), partada açılan pəncərə (mövzular, test, konspekt), ayağa qalxma, dəhlizə çıxış; testdən sonra tələbə oturduğu partaya qayıdır. Menyuda sadə (2D) görünüş və yüngül rejim.
- Qapıdan keçid (2026-11-16, sahibin rəyi ilə): qapı açılanda arxasında sinfin/zalın özü görünür, tələbə qapıdan yeriyib keçir, çıxanda dəhliz görünür və dəhlizdə həmin qapıdan çıxır.
- Oxu zalı pilləli auditoriyadır (126 yer): yuxarıdan giriş, keçidlə eniş, istədiyin yerə oturma, pəncərədə dərslərin siyahısı. Zaldakı canlı dərsin 3D görünüşü də bu auditoriyadır.
- Özünü öyrənmə: fənn otaqları, mövzu / qarışıq / səhvlər / sınaq imtahanı, izahlar, FSRS təkrar, gündəlik, seriya və medallar, şərəf lövhəsi, konspekt şkafı (mətn və serverdə möhürlənən PDF).
- Canlı dərs: LiveKit, yer nömrəsi, əl qaldırma, söz vermə, "yalnız host danışır", chat, davamiyyət, 2D və 3D sinif.
- Müəllim otağı (sual dərci, sual analizi, abunə kodları, qiymət, konspekt), admin otağı (dayandırma, rol, audit, texniki iş rejimi), müəllim/admin üçün TOTP.
- Dizayn: loqoya uyğun gecə palitrası, fənn otağında işıqlı sinif palitrası və `RoomScene`.

## Heç vaxt yoxlanmayıb

- Native Android/iOS: tətbiq real cihazda heç vaxt işə salınmayıb (ekran qoruması, SecureStore, LiveKit native, 3D performansı).
- Real SMS, real e-poçt çatdırılması, LiveKit Cloud.
- Yük: yalnız lokal ölçmə (2026-11-04, `docs/PERFORMANCE.md`).

## Pilot (2026-11-15-də yerləşdirildi)

Mağazasız sınaq, 10-a yaxın tələbə. Giriş yalnız e-poçtla. Addımlar və sirlər: `docs/DEPLOYMENT.md`, "Pilot" bölməsi.

| Hissə | Vəziyyət |
| --- | --- |
| Server (Supabase, pulsuz plan, Frankfurt) | **Yenidir (2026-12-02, `deploy-backend` #5, `16a8ffe`).** Bazadan yoxlanıb: 19/19 migrasiya (son `20261201000001`), `test_sessions.total` sütunu və `question_reports` cədvəli var, `api` funksiyası cavab verir (girişsiz 401). Qanunvericilik 20 mövzu, 2 181 sual deploydan sonra yerindədir. `staff_mfa_required = true`: sahib TOTP qoşmayınca müəllim otağı açılmır |
| Veb | **Yenidir (2026-12-02, `deploy-web` #5).** https://qurban90.github.io/Kariyeram-Accademy/ daxili brauzerdə açıldı (telefon ölçüsü): e-poçtla giriş ekranı, konsolda xəta yoxdur; yüklənən JS-də yeni kod var (`question/report`, `staffTitle`), köhnə `SafeHall` yoxdur. Girişdən sonrakı ekranlar AI tərəfindən açılmayıb (sahibin e-poçt kodu lazımdır). İlk açılışda şriftlər yüklənənə qədər 2–4 saniyə ağ ekran görünür |
| E-poçt kodu | SMTP (Gmail) işləyir: sahibin qeydiyyatı real kodla keçdi |
| Android APK | **Yeni yığım (2026-12-02, `android-apk` #10, `main` `16a8ffe`, `pilot`, 13 dəq.)**: "pilot" buraxılışındakı `karyeram-accademy-pilot.apk` (79 MB) 2026-12-01 22:27 UTC-də əvəz olunub. Debug imza ilə (release açar sirləri yoxdur): yalnız sınaq üçün, mağazaya yararsız. Bu yığımda telefonda 3D söndürülüb və 3D kodu tənbəl yüklənir. **Telefonda hələ yoxlanmayıb**: sahib quraşdırıb yoxlamalıdır (köhnə tətbiqin üstünə yazılmasa, əvvəlcə köhnəni silmək). Əvvəlki fayl (`7d0351e`) 3D düyməsində çökürdü |
| İlk admin | Sahibin hesabı (tələbə № 1) SQL ilə admin edilib. Admin otağı TOTP tələb edir: sahib Kabinetdən iki mərhələli qorumanı qoşmalıdır |
| LiveKit | Sirlər funksiyalara yazılıb; real dərs sınanmayıb. Webhook LiveKit panelində hələ təyin olunmayıb (davamiyyət üçün) |
| `APP_ORIGINS` | Dəyişən təyin olunmayıbsa CORS başlığı göndərilmir: brauzerdə veb tətbiqin Edge API sorğuları bloklanır (native işləyir). Veb üçün məcburidir: `https://qurban90.github.io` (2026-12-09-da canlıda tapıldı) |

İlk deployda çıxan və düzəldilən xətalar: `adaptive-icon.png` yox idi; Supabase tokeninin formatı (`sbp_` ilə başlamalıdır); Supabase CLI 3-də `db push` üçün `--remote` lazımdır.

## Məzmun (repoya yazılmır)

Sahibin ayrıca saytı (Cloudflare, `karyeram-ders.karyeram.workers.dev`): Qanunvericilik üzrə 20 mövzu, 2 186 izahlı sual və 14 interaktiv səsli dərs. Mənbə fayllar sahibin kompüterindədir (`Karyeram_Sayt/public/_q/*.json`, `index.json`; dərslər `public/_p/*/lesson.bin`); bulud sessiyası oraya çata bilmir, yalnız sahibin kompüterindəki sessiya.

**2026-12-02: saytın sualları bazaya köçürüldü** (sahibin kompüterindən, sahibin icazəsi ilə; müəllif hüququ məsələsi sahibin sözünə görə həll olunub). Bazada Qanunvericilik: 20 mövzu, **2 181 sual**, hamısı dərc olunub və pulsuz (`free = true`), mövzular saytdakı sırada (`sort` 10…200: qanunlar, Konstitusiya 1–23 … 142–158, Dövlət qulluğu, Kateqoriya və təsnifat). Saytdakı 2 186-dan 5-i atılıb: eynisi (mətn və variantlar) bazadakı Konstitusiya mövzularında var (Bayraq 3, Himn 1, Məlumat azadlığı 1). Köhnə iki Konstitusiya mövzusunun 208 sualı saytdakı ilə tutuşduruldu: 183-ü eyni idi, 25-nin mətni (sətir keçidləri itmişdi, 4-də "(maddə 16)" kimi qalıq, 1-də görünməyən simvol) saytdakı mətnlə əvəz olundu (eyni `id`, variant və cavab dəyişmədi). Üsul: JSON → CSV çevirmə skripti repoda deyil (məzmunla birlikdə sahibin kompüterində qalır); CSV `scripts/import-questions-api.mts --sql <fayl>` ilə yoxlanıb SQL-ə çevrildi və `npx supabase db query --remote=<ref> --yes -f <fayl>` ilə yazıldı (sahibin kompüterində `npx supabase login` edilib). İdxal qaydası dəyişdi: təkrar = eyni mətn **və** eyni variantlar (bankda "Hansı fikir doğrudur?" kimi ümumi mətnli 56 sual var idi; köhnə qayda onları atardı). Səsli dərslər köçürülməyib (sxem yoxdur). İnformatika 1 mövzu, 39 sual; qalan fənlər boşdur. **2026-12-07: İnformatikanın 16 konspekt PDF-i (13 mövzu + 3 əlavə, 17,5 MB) konspekt şkafına yükləndi** (`import:library` ilə, sahibin icazəsi ilə; hamısı `free = true`; bazadan yoxlanıb: 16 sətir, fayl ölçüləri uyğundur; tətbiqdə açılması sahibin hesabı ilə yoxlanmayıb). Digər fənlərin şkafı boşdur. Siyahı faylı və yaradılan SQL sahibin kompüterində, repodan kənardadır (`KARYERAM ACC/Informatika_Movzu_PDFleri/_idxal-manifest.csv`, `KARYERAM ACC/konspekt-idxal/`).

Mənbə sahibin Google Drive qovluğudur (fənlər üzrə alt qovluqlar). 2026-11-15-də baxılıb:

- İnformatika: 16 mövzu üzrə test PDF-ləri və ayrıca "test izah" PDF-ləri (hər mövzuda təxminən 50 sual; izah faylında `nömrə → hərf ona görə ki ...` formatı), konspektlər (PDF və Word).
- Qanunvericilik: 20 test PDF-i, test izahları, konspektlər. Azərbaycan dili: test, test izahı, konspekt. Dünyagörüşü: müsahibə materialları. Məntiq: boşdur.
- Test PDF-lərinin mətn çıxarışı keyfiyyətsizdir (skan): üst indekslər itir (2³⁶ → "236"), bəzi variantlar və sual mətnləri düşür, sıra qarışır. Avtomatik çevirmə etibarlı deyil. Üsul: yalnız mətni və dörd variantı tam oxunan sualı götür, cavabı izah faylı ilə (hesablama suallarında özün hesablayaraq) təsdiqlə, şübhəli sualı kənarda saxla, heç nə uydurma.
- Bazada (dərc olunub, mövzular pulsuzdur): İnformatika "İnformatikanın əsasları" 39 sual (50-dən; skan PDF, əl ilə təmizlənib); Qanunvericilik "Konstitusiya: maddə 1–23" 106 sual və "Konstitusiya: maddə 24–51" 102 sual (hamısı; cavab açarı izah faylı ilə üst-üstə düşür). Variant üzrə izah yoxdur, yalnız ümumi izah.
- Qanunvericilik PDF-ləri təmiz mətnlidir və `scripts/content/law_parse.py` ilə avtomatik çevrilir (etalon cavabı izah faylı ilə tutuşdurur, uyğun gəlməyəni atır). Qanunvericiliyin 20 mövzusu artıq saytdan köçürülüb (yuxarıda), PDF-lərdən yenidən yükləməyə ehtiyac yoxdur.
- İnformatikanın qalan 15 mövzusu skandır: hər biri əl ilə təmizlənməlidir.
- Müəllif hüququ: sahib 2026-12-02-də "müəllif hüququ həll olub" dedi (yazılı sənəd repoda yoxdur; `docs/MANAGER.md`).

## Qərarlar (sahib təsdiqləyib)

- Ad hər yerdə "Karyeram Accademy"; mağaza identifikatoru `az.karyeram.accademy`.
- Sahibin istəmədən əlavə olunmuş funksiyalar (admin otağı, TOTP, PDF möhürü, şərəf lövhəsi, medallar, FSRS) qalır.
- Giriş: həm telefon, həm e-poçt; pilotda yalnız e-poçt (`EXPO_PUBLIC_AUTH_METHODS=email`).
- Dizayn: sadə görünüşdə dəhliz gecə, otağın içi işıqlı sinif. Canlı dərs ekranı tünd qalır.
- V1 planı (2026-12-01, sahibin "publish master plan" sənədi): niş dövlət qulluğu və magistratura özünü öyrənmə; dörd tab defoltdur, 3D tur yalnız vebdə ayrıca qalır (ADR 0009). Tətbiqdə qiymət və satış keçidi yoxdur, giriş kodla açılır (plandakı A seçimi; sahib yekun təsdiq verməyib). Giriş e-poçt OTP ilədir, SMS sonraya qalır (sahib yekun təsdiq verməyib).
- Əvvəlki qərar (ADR 0008, 2026-11-15): 3D gəzinti vebdə defolt idi; native-də donma düzələnə qədər defolt sadə görünüş idi (2026-11-16). Səbəb: sahibin prototipi (claude.ai artefaktı "Karyeram Academy") və müdirin tələbi: tələbə özü gəzsin, istədiyi otağa girsin, istədiyi partaya otursun, pəncərə açılsın. Prototipdən götürülən məntiq: sol joystik / sağ baxış, toxunuşla əşya seçimi, özü yeriyən keçidlər, oturanda məhdud baxış, yüngül rejim, WebGL-siz ehtiyat. Prototipdən fərq: bir ümumi sinif yox, hər fənnin öz sinfi; suallar yalnız serverdən gəlir.
- Mağazalara çıxış 2027 yanvara planlaşdırılır; Apple Developer və Google Play ödənişləri ondan əvvəl.

## Bilinən problemlər və borclar

- **Android-də 3D çökür (səbəb sübutlarla tapılıb, düzəliş telefonda yoxlanmayıb).** Cihaz izləri (yığım `7d0351e`, 2026-11-16): sadə ekran normal açılır və sabit qalır; 3D düyməsinə basılanda `js_fatal: undefined is not a function` (stek `loadModuleImplementation` içində), yəni 3D modulu (`@react-three/fiber` native girişi, `expo-gl`, `three` və ya asılılıqları) yüklənəndə xəta atılır. Düzəliş: telefonda 3D söndürülüb (`view3dSupported`), 3D kodu ekranlara yalnız tənbəl yüklənir. 2026-12-01-də əlavə tapıldı: `main`-dəki (`3e11346`) otaq ekranı `Cinema` → `Exterior3D` vasitəsilə `three`-ni statik yükləyirdi; o commit-dən yığılan APK açılışda çökə bilərdi. İndi `Cinema` tənbəl yüklənir. **Native 3D-ni geri qaytarmaq üçün:** xətanın dəqiq yerini tap (`expo export --platform android --no-bytecode` ilə düz JS paketi, ya da cihazdan `adb logcat`; RN 0.88 + expo-gl 58 + r3f 9.8.2 uyğunluğu), development build-də sına, sonra `view3dSupported`-i dəyiş.
- **Diaqnostika (`src/lib/diag.ts`).** Native tətbiq mərhələ izi buraxır: `app_config`-ə `message=eq.diag|<yığım>|<işə salma>|<sıra>|<mərhələ>|<təfərrüat>` süzgəcli oxuma sorğusu; iz Supabase giriş jurnalında qalır (şəxsi məlumat, kod, token yoxdur). Oxumaq: `CLAUDE.md`-dəki əmr. Tutulmayan JS xətası tətbiqi bağlamır: xəta ekranı göstərilir və `js_fatal` izi gedir. Mərhələli açılış və ən sadə ekran (`SafeHall`) 2026-12-01-də silinib.
- **Yeni native kitabxana: `expo-haptics`.** Çağırış anında və qorunaraq yüklənir (`src/lib/haptics.ts`); telefonda yoxlanmayıb.
- **Səsli dərs yoxdur.** Sxem, imzalı ünvan və pleyer yazılmayıb. 2026-12-07-də mənbələr kəşf olundu (14 dərs, təxminən 140 MB, üç pleyer növü; `docs/vault/DECISIONS.md` A2): sahib iki variantdan birini seçməlidir (dərslər saytda qalır və tətbiq bilet verir, yoxsa tətbiqin içinə köçür).
- **Müəllim və admin otaqları indi TOTP tələb edir** (2026-12-02 deploydan sonra). `20261120000001` `staff_mfa_required`-i `true` edir. İstehsal bazasında 1 işçi hesabı var (sahib, admin) və 2026-12-01-də onun təsdiqlənmiş TOTP faktoru yox idi: sahib Kabinetdən iki mərhələli qorumanı qoşmayınca müəllim otağı (`staff/*`, `live/create`) `mfa_required` qaytarır. Tələbə axınına təsiri yoxdur. İstehsalda 9 test sessiyasından 8-i yarımçıqdır: variant sırası server sirri ilə yenidən hesablandığı üçün onların davamında variantların yeri dəyişə bilər.
- **Su nişanı qatı** əvvəl telefon brauzerində səhifəni üfüqi sürüşdürürdü və modal pəncərələr ekrandan kənara düşürdü; qat indi kəsilir (`Watermark.tsx`).

- 3D-də prototipdəki bəzi əşyalar yoxdur: fəxri məzunlar, müsahibə otağı (105), sinifdə digər tələbələrin avatarları. Qapı lövhəciyində yalnız nömrə var (3D şrifti yalnız rəqəm çəkir); fənnin adı "Daxil ol" düyməsində yazılır.
- Canlı dərsdə yeri server verir; tələbə orada yeri özü seçmir (zalın girişində isə sərbəst oturur). Canlı dərs ekranı defolt 2D-dir, 3D düymə ilə açılır.
- Auditoriyanın yan divarları sadədir (pəncərə, panel yoxdur); zalda digər tələbələrin fiqurları yalnız canlı dərsdə görünür.

- Loqo: tətbiqdəki nişan (`Brand.tsx`) və ikonlar loqonun əl ilə çəkilmiş vektor surətidir. Rəsmi fayl (SVG və ya şəffaf PNG) gələndə əvəz olunmalıdır.
- Hüquqi mətnlər yazılmayıb, amma razılıq toplanır (R-02, kritik). Mağazalar işlək məxfilik siyasəti ünvanı olmadan tətbiqi qəbul etmir.
- Buraxılış təqvimi: yeni fərdi Google Play hesabında istehsala çıxmaq üçün 12 testerlə 14 günlük qapalı test tələb olunur, yəni ilk Android beta dekabrın ortasına qədər yüklənməlidir. Mağaza hesabları hələ açılmayıb.
- Sual bankının ekrandan çəkilməsinin tam qarşısı alınmır (R-01); su nişanı və ekran qoruması azaldır.
- Müəllim və admin otaqlarının quruluşu köhnədir (yalnız yeni rəng, şrift, ikon).
- `tests/e2e` telefon OTP ilə işləyir; yalnız e-poçt rejimi üçün ayrıca E2E yoxdur.
- Gitleaks: tarixçədəki yeganə tapıntı RFC 6238 test açarıdır (`.gitleaksignore`); istisna tam tarixçə üzərində lokal yoxlanmayıb.
- `.claude/skills/`-də üçüncü tərəf skill-ləri var (təxminən 10 MB); tətbiq koduna aid deyil.

## Figma faylı (2026-12-01)

"Karyeram Accademy · V1 mobil": https://www.figma.com/design/yYqhE7E9U71nZkohbbV0Wn . Koddan sonra qurulub; mənbə həmişə `theme.ts` və `ui.tsx`-dir, fərq olsa Figma düzəldilir.

- Səhifələr: Tokenlər, Komponentlər, Ekranlar. Dəyişənlər: `Rəng` (gecə, `colors`), `Rəng · Sinif` (işıqlı, `roomColors`), `Ölçü` (boşluq və künc). İki palitra bir kolleksiyanın iki rejimi deyil, iki ayrı kolleksiyadır: sahibin Figma planı (Starter) kolleksiyada bir rejimə icazə verir.
- Komponentlər: Button, Badge, Meter, ListRow, Group, StepDock, TabBar, Empty, AnswerOption və 15 ikon. Ekranlar (390×844): Əsas, Əsas · yeni tələbə, Fənlər, Təkrar, Paket, Test · cavabdan sonra.
- **Yoxlanmayıb:** altı ekranın şəkillə müqayisəsi aparılmayıb. Figma-nın Starter planındakı alət çağırışı limiti quruluş zamanı bitdi ("You've reached the Figma MCP tool call limit"), ondan sonra oxuma çağırışı da rədd olunur. Yalnız iki komponent lövhəsinə şəkillə baxılıb. Limit açılanda ilk iş: ekranları `use_figma` daxilində `node.screenshot()` ilə çəkib veb yığımının ekran şəkilləri ilə tutuşdurmaq (`get_screenshot`-un verdiyi `www.figma.com` ünvanı bulud sessiyasından açılmır). İlk baxılası yerlər: test ekranında su nişanı və başlığın mərkəzlənməsi, "İzah:" sözünün qalınlığı, Paket ekranında kod sahəsi, tabdakı say nişanı.
- Fraunces Medium Figma-da ayrıca üslub deyil: Regular + dəyişən ox `wght 500`.

## Əsas fayllar

- 3D məktəb: `apps/app/src/school3d/` (`walk.ts` məntiq və test, `Corridor3D.tsx`, `SchoolCorridor.tsx`, `Room3D.tsx`, `StudyRoom.tsx`, `Auditorium.tsx`, `walls.tsx`, `WalkPad.tsx`, `Rig.tsx`, `Hud.tsx`), `src/lib/view3d.ts`, `src/room/RoomPanel.tsx`, `src/live/LiveListPanel.tsx`.
- Dizayn: `apps/app/src/theme.ts`, `src/components/ui.tsx`, `Theme.tsx`, `Text.tsx`, `Icon.tsx`, `Brand.tsx`, `TabBar.tsx`, `RoomScene.tsx`.
- Ekranlar: `apps/app/app/` (`(tabs)/index` Əsas, `(tabs)/subjects`, `(tabs)/review`, `(tabs)/pack`, `school` 3D tur, `sign-in`, `room/[subject]`, `test/[session]`, `result/[session]`, `live/[id]`, `teacher`, `admin`, `profile`).
- Öyrənmə dövrəsi: `apps/app/src/lib/learning.ts` (növbəti addım, test ilə), `startTest.ts`, `weak.ts`, `haptics.ts`, `src/components/TabBar.tsx`, `src/room/RoomPanel.tsx`; server `supabase/migrations/20261201000001_learning_loop.sql`.
- Server: `supabase/functions/_shared/handlers.ts` (API), `router.ts`, `live.ts`, `staff.ts`, `admin.ts`; `supabase/migrations/`.
- Deploy: `.github/workflows/`, `.github/scripts/`, `supabase/prod/base.sql`, `docs/DEPLOYMENT.md`.
- Sahibin addımları: `docs/MANAGER.md`.

## Google Play qaydalarına uyğunlaşma (2026-12-24)

Play tələblərinin yoxlanmasından sonra edilib, `main`-də deyil. Mağaza yığımı #14 (versionCode 14, `d24a0fd`) yalnız daxili test (Internal testing) üçündür; qapalı testə bu dəyişikliklərlə yığılan fayl gedir.
- **Canlı dərsin çatı gizlidir** (`config.liveChat`, sahibin qərarı): çatda şikayət və bloklama yoxdur. Serverdə də bağlıdır (`app_config.live_chat_enabled`, defolt `false`; migrasiya `20261225000002`), köhnə APK da yaza bilmir. Açmaq üçün əvvəl mesajdan şikayət yazılmalıdır.
- **Canlı dərsdən şikayət:** "Şikayət" düyməsi → iştirakçı siyahısı → ümumi şikayət vərəqi və bloklama (`live/report`: hədəf iştirakçının özüdür, şikayət dərsin adı ilə yazılır, bloklayan adamdan da olur; açıq şikayət varsa yeni qeyd ona əlavə olunur, migrasiya `20261225000003`). Şikayət etdiyin adamı, o səni bloklayıbsa da, bloklamaq olur.
- **Mövzusu olmayan fənn** (Məntiq, Dünyagörüşü) Fənlərdə və reytinq süzgəcində göstərilmir; mövzu əlavə olunanda özü görünür. "DİM tipli / DİM formatında" sözləri tətbiqdən çıxarılıb.
- **Reklam icazələri** reklamsız yığımda manifestdən çıxarılır (`app.config.js`, `EXPO_PUBLIC_ADS=1` olanda qayıdır). **Ekran paylaşma servisi** çıxarılır (`plugins/withoutScreenShareService.js`).
- **Admin otağı → Şikayətlər:** `admin/moderation/list` və `act` üçün ekran. Admin iki mərhələli qoruma (aal2) ilə girməlidir. Profil şikayəti "Tədbir görüldü" (`handled`) ilə də bağlanır. Mock E2E: şikayət → admin görür → bağlayır (`gates` ssenarisi).
- **Versiya 1.0.1** (`app.json`, `apps/app/package.json`). `min_version` hələ qaldırılmayıb: yalnız Play keçidi işləyəndən sonra, sahibin icazəsi ilə.
- **Versiya 1.0.2 (2026-12-25):** sınağı yarıda bitirəndə ekrandakı seçim də göndərilir; ilk açılış internetsizdirsə tanıtım ekranı və bildiriş (`welcome/test.tsx`); səsli dərsdə tam ekran telefonu yana çevirir (`expo-screen-orientation`, yeni native modul: telefonda yoxlanmayıb). №15 (1.0.1) yalnız daxili testdədir.
- **"Dövlət qurumu deyil" qeydi** (`NOT_GOVERNMENT`): Ayarlar → Tətbiq haqqında və şərtlər.
- **İnternetsiz açılış (2026-12-24, test auditi):** vaxtı keçmiş token oflayn yenilənə bilmirdi və tətbiq hesabdan çıxmış kimi giriş ekranını açırdı. İndi "internet yoxdur" ekranı və "Yenidən cəhd" var, internet qayıdanda hesab özü açılır (`src/lib/sessionRestore.ts`, `auth.tsx`, `_layout.tsx`). Telefonda yoxlanmayıb.
- **Hüquqi versiya 2026-12-25:** reklam cümləsi şərtlidir, Google ML Kit (QR) yazılıb. Sıra: veb → server → APK (razılıq serverdəki cari versiya ilə yazılır: server əvvəl getsə, köhnə mətnə baxan adama yeni versiya yazılar).
- Yoxlanmayıb: real telefon (canlı dərs servis çıxarılandan sonra, dərsdəki şikayət vərəqi, QR skaner), birləşmiş AAB manifesti, inteqrasiya və tam E2E.
