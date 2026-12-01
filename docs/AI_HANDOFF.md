# AI təhvil sənədi

Son yeniləmə: 2026-12-01. Dəyişməyən qaydalar `CLAUDE.md`-dədir; burada yalnız vəziyyət, qərarlar və növbəti işlər var. İşi bitirəndə bu faylı yenilə, köhnəlmiş sətirləri sil.

## Budaqlar

- `main`: buraxılış budağı. V1 işləri (dörd tab, yeni server marşrutları) 2026-12-01-də pull request #1 ilə birləşdirilib (`16a8ffe`, sahib özü birləşdirib). `karyeram/foundation`: əvvəlki iş budağı (çökmə düzəlişi; `main`-dədir). `claude/optimistic-keller-f0ke0o`: bulud sessiyasının iş budağı; birləşdirmədən sonrakı commit-lər (test düzəlişləri, sənədlər) yeni pull request ilə gedir. Bulud sessiyası `main`-ə birbaşa push edə bilmir: birləşdirməni sahib təsdiqləyir. Deploy axınları (`deploy-backend`, `deploy-web`, `android-apk`) bu sıra ilə işə salınmalıdır (2026-12-01-də hələ işə salınmayıb): köhnə veb və köhnə APK yeni serverlə işləmir (`test_sessions.question_ids` sütunu klientə bağlanır).
- `claude/blissful-goldberg-116p9n`: 2.5D səhnə təklifi. ADR 0009 ilə əvəz olunub; ondan yalnız pulsuz mərhələ migrasiyası (`6d005f8`) götürülüb. Sahib silinməsinə icazə verib (2026-12-01), amma bulud sessiyası budaq silə bilmir (git və API 403 qaytarır): sahib GitHub-da özü silməlidir. Son commit: `39c0c656a32625c1921c120020c19fbea0c83ec3` (lazım olsa bu nömrədən bərpa olunur).
- "Pillə" adlı budaq GitHub-da yoxdur (köhnə tətbiq yalnız git tarixçəsindədir). `main`-ə push üçün sahibdən icazə al.

## Hazır olanlar (testlə təsdiqlənib)

Son yoxlama 2026-12-01, lokal mühit: tip yoxlaması xətasız; vahid testlər 150/150 (23 fayl); DB testləri 15 fayl, 359 yoxlama, hamısı keçdi (yeni: `15_learning_loop`, 25 yoxlama). İnteqrasiya testləri 12/12 və veb E2E 34/34 (lokal Supabase + LiveKit, Docker ilə; E2E iki ardıcıl qaçışda). Yeni ekranlar əlavə olaraq saxta serverlə brauzerdə (390×844, telefon rejimi) açılıb. İnteqrasiya testləri ilk qaçışda 3 yerdə düşdü: səbəb məhsul xətası yox, köhnə test şərtləri idi (testlər `free_access = false` və `staff_mfa_required = false` defoltuna güvənirdi, migrasiyalar isə ikisini də `true` edir); testlər indi bayraqları özləri qoyur və yeni defoltları ayrıca yoxlayır. Native kod yolu heç bir testlə yoxlanmır.

- Dörd tab (ADR 0009): Əsas (hazırlıq, seriya, fənlər, altda tək "növbəti addım"), Fənlər, Təkrar (FSRS növbəsi, səhvlərim, zəif mövzular, gündəlik, şərəf lövhəsi), Paket (kodla aktivləşdirmə, hesab, vebdə 3D tur).
- Test ekranı: nəticə işarə və yazı ilə ("Düzgün cavab", "Sənin cavabın"), 56 px variantlar, toxunuş titrəməsi (yalnız telefonda), altda sabit düymələr, "Xəta bildir" pəncərəsi. Müəllim otağında "Sual bildirişləri" tabı.
- Fənn otağı: "Öyrən" (konspekt şkafı geri qayıtdı, boşdursa testə yönləndirir) və "Özünü yoxla"; "Başla" düyməsi altda sabitdir; mövzu sətrində "N sualdan M-i düz".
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
| Server (Supabase, pulsuz plan, Frankfurt) | **Köhnədir (2026-12-01-də yoxlanıb): bazada 16 migrasiya var, repoda 19.** `20261120000001_security_hardening`, `20261121000001_free_access`, `20261201000001_learning_loop` və yeni funksiya kodu tətbiq olunmayıb; `test_sessions.total` sütunu və `progress` marşrutu yoxdur, yəni yeni tətbiq bu serverlə işləməz. `deploy-backend.yml` işə salınmalıdır. Əvvəlki vəziyyət: `deploy-backend.yml` uğurlu. Management API ilə yoxlanıb: 16 migrasiya, 5 fənn, 6 məkan, cron işi, storage bucket, Auth-da SMTP və OTP şablonları, TOTP aktiv, iki funksiya ACTIVE |
| Veb | `deploy-web.yml` uğurlu: https://qurban90.github.io/Kariyeram-Accademy/ . Sahib 2026-11-15-də real e-poçt kodu ilə qeydiyyatdan keçdi və razılıqları verdi (bazada təsdiqlənib). AI səhifəni özü aça bilmir (şəbəkə məhdudiyyəti), ona görə görünüş yalnız sahibin sözü ilə təsdiqlənir |
| E-poçt kodu | SMTP (Gmail) işləyir: sahibin qeydiyyatı real kodla keçdi |
| Android APK | Yığım işləyir (R8 kiçiltməsi söndürülüb: 2-ci cəhd R8 addımında dayanmışdı, dəqiq xəta oxunmayıb). "pilot" buraxılışındakı fayl 2026-11-16 13:46 UTC yığımıdır (`7d0351e`). **Bu fayl 3D düyməsinə basılanda çökür** (aşağıda "Android-də 3D çökür"); 3D-nin telefonda söndürülməsi iş budağındadır, `main`-ə hələ çıxmayıb və yeni APK yığılmayıb. 3D-yə basmadan istifadə edəndə giriş, zal, otaqlar cihaz izlərinə görə açılır, amma fənn otağı, test və nəticə ekranlarının telefonda açıldığı hələ izlə təsdiqlənməyib |
| İlk admin | Sahibin hesabı (tələbə № 1) SQL ilə admin edilib. Admin otağı TOTP tələb edir: sahib Kabinetdən iki mərhələli qorumanı qoşmalıdır |
| LiveKit | Sirlər funksiyalara yazılıb; real dərs sınanmayıb. Webhook LiveKit panelində hələ təyin olunmayıb (davamiyyət üçün) |
| `APP_ORIGINS` | Dəyişən təyin olunmayıbsa CORS hər mənbəyə açıqdır (R-08); deploy jurnalındakı xəbərdarlığa bax |

İlk deployda çıxan və düzəldilən xətalar: `adaptive-icon.png` yox idi; Supabase tokeninin formatı (`sbp_` ilə başlamalıdır); Supabase CLI 3-də `db push` üçün `--remote` lazımdır.

## Məzmun (repoya yazılmır)

Sahibin ayrıca saytı (Cloudflare, `karyeram-ders.karyeram.workers.dev`): Qanunvericilik üzrə 20 mövzu, 2 186 izahlı sual və 14 interaktiv səsli dərs. Sayt şəxsi kodla açılır (`/api/enter`), düzgün cavablar yalnız mövzu bitəndə gəlir və dərslər öz ikili formatındadır (`lesson.bin`), ona görə məlumat saytdan birbaşa köçürülə bilmir. Mənbə fayllar sahibin kompüterindədir (`Karyeram_Sayt/public/_q`): bulud sessiyası o qovluğa çata bilmədi. Sahib faylları verəndə suallar `scripts/import-questions-api.mts` ilə yüklənir; səsli dərslərin sxemi fayllara baxandan sonra qərarlaşdırılır. 2026-12-01-də bazada: Qanunvericilik 2 mövzu, 208 sual; İnformatika 1 mövzu, 39 sual; qalan fənlər boşdur; konspekt şkafı boşdur.

Mənbə sahibin Google Drive qovluğudur (fənlər üzrə alt qovluqlar). 2026-11-15-də baxılıb:

- İnformatika: 16 mövzu üzrə test PDF-ləri və ayrıca "test izah" PDF-ləri (hər mövzuda təxminən 50 sual; izah faylında `nömrə → hərf ona görə ki ...` formatı), konspektlər (PDF və Word).
- Qanunvericilik: 20 test PDF-i, test izahları, konspektlər. Azərbaycan dili: test, test izahı, konspekt. Dünyagörüşü: müsahibə materialları. Məntiq: boşdur.
- Test PDF-lərinin mətn çıxarışı keyfiyyətsizdir (skan): üst indekslər itir (2³⁶ → "236"), bəzi variantlar və sual mətnləri düşür, sıra qarışır. Avtomatik çevirmə etibarlı deyil. Üsul: yalnız mətni və dörd variantı tam oxunan sualı götür, cavabı izah faylı ilə (hesablama suallarında özün hesablayaraq) təsdiqlə, şübhəli sualı kənarda saxla, heç nə uydurma.
- Bazada (dərc olunub, mövzular pulsuzdur): İnformatika "İnformatikanın əsasları" 39 sual (50-dən; skan PDF, əl ilə təmizlənib); Qanunvericilik "Konstitusiya: maddə 1–23" 106 sual və "Konstitusiya: maddə 24–51" 102 sual (hamısı; cavab açarı izah faylı ilə üst-üstə düşür). Variant üzrə izah yoxdur, yalnız ümumi izah.
- Qanunvericilik PDF-ləri təmiz mətnlidir və `scripts/content/law_parse.py` ilə avtomatik çevrilir (etalon cavabı izah faylı ilə tutuşdurur, uyğun gəlməyəni atır). İdxal: `scripts/import-questions-api.mts` (Management API, HTTPS). Qalan 18 Qanunvericilik faylı eyni üsulla yüklənə bilər.
- İnformatikanın qalan 15 mövzusu skandır: hər biri əl ilə təmizlənməlidir.
- Müəllif hüququ: materialların müəllifi fayllarda göstərilib; şirkətə məxsus olduğunun yazılı təsdiqi hələ alınmayıb (`docs/MANAGER.md`).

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
- **Səsli dərs yoxdur.** Sxem (`library_items.kind = 'audio'`), imzalı ünvan və pleyer yazılmayıb: mənbə fayllar görülmədən quruluş uydurulmadı.
- **Deploydan sonra müəllim və admin otaqları TOTP tələb edəcək.** `20261120000001` `staff_mfa_required`-i `true` edir. 2026-12-01-də istehsal bazasında 1 işçi hesabı var (sahib, admin) və onun təsdiqlənmiş TOTP faktoru yoxdur: sahib Kabinetdən iki mərhələli qorumanı qoşmayınca müəllim otağı (`staff/*`, `live/create`) `mfa_required` qaytaracaq. Tələbə axınına təsiri yoxdur. İstehsalda 9 test sessiyasından 8-i yarımçıqdır: variant sırası server sirri ilə yenidən hesablandığı üçün onların davamında variantların yeri dəyişə bilər.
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
