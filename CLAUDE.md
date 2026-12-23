# Karyeram Accademy: layihə qaydaları

Azərbaycan dilində imtahan hazırlığı tətbiqi (dövlət qulluğu və magistratura). Telefon və veb. V1-in işi (buraxılış: 1 yanvar 2027) özünü öyrənmədir: dərs və konspekt → test → dərhal izah → FSRS təkrar → vaxtlı sınaq. Oxu zalı (LiveKit ilə canlı dərs) işləyir, amma V2-nin mövzusudur.

Cari vəziyyət, növbəti işlər və açıq problemlər: `docs/AI_HANDOFF.md`. İşə başlamazdan əvvəl onu oxu, işi bitirəndə yenilə. 9 tapşırıqlı yol xəritəsinin planı, kontraktları, qərarları və icra vəziyyəti: `docs/vault/` (əvvəl `AGENT_STATE.md` və `DECISIONS.md`).

## Sahib ilə ünsiyyət

- Sahib (Qurban) texniki mütəxəssis deyil. Onunla Azərbaycan dilində, qısa və sadə danış; texniki sözü bir cümlə ilə izah et.
- Nəticəni uydurma: test keçibsə rəqəmi yaz, keçməyibsə çıxışı göstər, işə salmadığını "işə salınmayıb" yaz.
- `main`-ə push, force push, budaq silmək, PR açmaq, GitHub-da şərh yazmaq üçün əvvəlcə soruş. İş budağı: `karyeram/foundation`.
- Commit mesajları Azərbaycan dilində, kiçik və məntiqi commit-lər.

## Pozulmayan məhdudiyyətlər

1. **Repo açıqdır (public).** Real sual bankı, konspekt və hər hansı sirr (`.env`, açar, token, parol) heç vaxt repoya yazılmır. `/content/` və `supabase/seed.private.sql` `.gitignore`-dadır. Repodakı demo məzmun `[DEMO]` ilə başlayır.
2. **Suallar və cavab açarları klientə birbaşa getmir.** `questions` cədvəli RLS ilə bağlıdır; tələbə sualı yalnız Edge API-dən alır, düzgün cavab yalnız cavab verildikdən sonra qayıdır (ADR-0003). Bunu zəiflədən dəyişiklik etmə.
3. **Klientdə yalnız anon açar.** `service_role` yalnız Edge Functions-dadır. İcazə yoxlamaları serverdədir (RLS + RPC), klient yalnız göstərir.
4. **Testi atlamaqla "yaşıl" etmə.** Test düşürsə səbəbini tap.
5. **Arxitekturanı yenidən qurma.** Yeni böyük qərar üçün əvvəlcə sahibdən soruş və `docs/adr/`-a ADR yaz.

## Quruluş

| Yer | Nədir |
| --- | --- |
| `apps/app` | Expo tətbiqi (React Native + veb, expo-router). Ekranlar `app/`, ortaq kod `src/` |
| `packages/core` | Saf alqoritmlər: FSRS, test yığma, qiymətləndirmə, sual analizi, CSV idxal validasiyası |
| `supabase/migrations` | Sxem, RLS, RPC (yalnız irəli; tətbiq olunmuş migrasiyanı dəyişmə, yenisini əlavə et) |
| `supabase/functions` | Edge API (`api`, Deno) və `livekit-webhook`; ortaq məntiq `_shared/` |
| `supabase/tests` | SQL testləri (psql) |
| `supabase/prod/base.sql` | İstehsal üçün fənlər və məkanlar (məzmunsuz) |
| `tests/` | İnteqrasiya, veb E2E (Playwright), yük testi |
| `.github/workflows` | `ci.yml`, `deploy-backend.yml`, `deploy-web.yml`, `android-apk.yml` |
| `docs/` | Arxitektura, tələblər, API, DB, təhlükəsizlik, testlər, deploy, ADR-lər |

Texnologiya: Expo SDK 58, React Native 0.88, React 19, TypeScript, Supabase (Postgres, Auth OTP, Realtime, Storage, Edge Functions), LiveKit, Vitest, Playwright.

## Əmrlər

```bash
npm ci
```

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run db:test
```

İnteqrasiya (`npm run test:int`) və veb E2E (`npm run test:e2e`) lokal Supabase + LiveKit tələb edir: `docs/TESTING.md`. Hər dəyişiklikdən sonra ən azı `typecheck` və `test`; UI dəyişikliyində E2E.

## Kod standartları

- TypeScript strict. Şərhlər və UI mətnləri Azərbaycan dilində; bütün UI mətni `apps/app/src/i18n/az.ts`-dədir.
- Yeni tələb `docs/REQUIREMENTS.md`-də ID ilə (FR-, SEC-, PERF-) qeyd olunur; risklər `docs/SECURITY.md` reyestrində.
- E2E `testID`-lərə bağlıdır: mövcud `testID`-ləri dəyişmə, yeni interaktiv elementə `testID` ver.
- Hər interaktiv element: `accessibilityRole`, etiket, ən azı 44 px toxunma sahəsi. Kontrast WCAG AA.

## Naviqasiya (ADR 0013)

- Tətbiq beş tabla açılır (`apps/app/app/(tabs)/`, ADR 0013): Əsas, Fənlər (bilik xəritəsi), Sınaq, Təkrar, Profil.
- Əsas ekran (ADR 0017, 0019, `src/components/home/`): tünd göy başlıqda yalnız fənnin adı (toxunanda fənn siyahısı), ilan kimi dönən mövzu yolu, fənərin cari mövzuya düşən şüası və altda bir düymə ("Davam et", `homeAction`). Salam, rəqəm, faiz və tez keçid **əlavə edilmir**: bütün rəqəmlər yalnız Profildə, "Nəticələrim"dədir (`src/components/Results.tsx`); Qarışıq test, Səhvlərim və Oxu zalı Təkrarda, Səsli dərslər Fənlərdədir. Öz qabığı var (`HomeShell`), `Screen` işlənmir. Bülleten və Paket marşrutları qalır, Profildən açılır. Beşdən çox tab olmaz; hər tabda ikon və bir sözlük etiket var (`src/components/TabBar.tsx`, sürüşən fon lövhəsi). Profil həm beşinci tabdır, həm də digər tabların yuxarı sol küncündəki profil şəklindən açılır (`Screen avatar`).
- Hər ekranda bir əsas əməl var və o, altda sabit durur (`StepDock`, `Dock`). "Növbəti addım"ı saf funksiya seçir (`src/lib/learning.ts`); rəqəmlər `progress` marşrutundan gəlir.
- Test axını: `test/[session]` (üstdə qızılı zolaq `Screen top`; məşqdə cavabdan sonra rəy paneli, sınaqda palet və bitirmə təsdiqi) → `result/[session]` (bayram/sınaq nəticəsi) → `mistakes/[session]` (səhvlərə baxış). "Konspektdə oxu" keçidi `src/lib/konspekt.ts` ilə tapılır.
- Giriş (ADR 0018, 0019): `sign-in` bir ekranda "Daxil ol" (e-poçt və parol) və "Qeydiyyat" (ad, e-poçt, parol, razılıqlar; kod bir dəfə). Kod təsdiqlənəndə hər şeyi `src/lib/signUp.ts` yazır; `/onboarding` və `/set-password` yalnız ehtiyat yoldur. Qonaq birbaşa `welcome/test` mini testinə düşür. Nümunə mətnlərdə real ad yazılmır: "Ad Soyad", "ad@email.com".
- Geri dönməyən əməl (sınağı bitir, hesabı sil, ilk açılışdakı söz) `HoldButton` ilə basıb saxlamaqla təsdiqlənir.
- Testdən yarıda çıxmaq `leave-sheet` ilə təsdiqlənir (geri düyməsi də, `beforeRemove`). Motivasiya cümləsindəki hər say bazadan gəlir (`stats/today`); "başqası bitirdi" kimi saxta say yazılmır.
- "Sınaq" və "Təkrar" tabına uzun basanda qısayollar açılır; Fənlər, Təkrar, Profil başlığı sürüşdürəndə kiçilir (`Screen collapse`); axtarış `/search`-dədir (Fənlərin altındakı sətir).
- **3D məktəb 2026-12-19-da tamamilə çıxarıldı** (`three`, `@react-three/fiber`, `expo-gl` paketləri də): kətan qərarı (UI 2027). Geri qaytarmaq üçün yeni ADR lazımdır; tarixçə `git log -- apps/app/src/school3d`.

## Məhsul qaydaları (hər ekran üçün məcburi)

Bu qaydalar səthi, şablon ekranların qarşısını alır. Yeni ekran və ya komponent yazanda hamısını yoxla.

1. **Yalnız real rəqəm.** Ekrandakı hər say bazadan gəlir. Uydurma statistika ("12 400 tələbə"), saxta təcililik (geri sayan endirim) və mənbəsiz faiz yazılmır.
2. **Bir ekran, bir əsas əməl.** Qızılı düymə ekranda bir dənədir və baş barmağın çatdığı yerdədir (altda). Yuxarı hissə yalnız oxunur.
3. **Boş vəziyyət çıxılmaz olmur.** Boş siyahı nə olduğunu deyir və bir əməl təklif edir (`Empty`).
4. **Nəticə yalnız rənglə verilmir.** Düz və səhv cavab işarə və yazı ilə də göstərilir ("Düzgün cavab", "Sənin cavabın").
5. **Hər sualın izahı var.** Cavabdan dərhal sonra izah, varsa qanun maddəsi və variantların izahı göstərilir.
6. **Öyrənmə tətbiqin içindədir.** Dərs və konspekt yerinə "zəng et" kartı qoyulmur; əlaqə yalnız əlavə dəstəkdir.
7. **Girişdən ilk suala bir dəqiqədən az.** Məcburi animasiya, tur və ya əlavə addım qoyulmur. İlk açılışdakı motivasiya sualları, girişsiz mini test və 3 addımlı tur (sahibin qərarı, 2026-12-07) hər addımda "Keç" ilə atlanır; ilk sual qeydiyyatdan əvvəl gəlir. İstisna: telefonda 4 saniyəlik açılış videosu (sahibin qərarı, 2026-12-22, ADR 0016); ikinci açılışdan toxunanda keçir, tətbiq onun arxasında yüklənir.
8. **Kart içində kart, qradiyent bəzək və neon rəng yoxdur.** Sıx siyahı `Group` + `ListRow` ilə, incə xətlərlə ayrılır.
9. **Toxunma hədəfi:** ən azı 44 px; əsas düymə və cavab variantı 54–56, tab 48-dən az olmur.
10. **Ödəniş yalnız mağazanın öz sistemi ilə olacaq** (Google Play Billing, Apple In-App Purchase; ADR 0010, sahibin qərarı 2026-12-07). Mağaza alışı qurulana qədər tətbiqdə qiymət və alış düyməsi göstərilmir; kənar ödəniş keçidi heç vaxt qoyulmur. Tələbə üçün kod yazma sahəsi çıxarılıb (server marşrutu və müəllim otağındakı kod alətləri qalır). Pulsuz istifadə qalır, paket tam giriş verir.
11. **Android-də yoxlanmamış veb effekti əsas axına qoyma.** Yeni native kitabxananı çağırış anında və qorunaraq yüklə (nümunə: `src/lib/haptics.ts`).

## Dizayn sistemi (dəyişmə, genişləndir)

- Mənbə: `apps/app/src/theme.ts`. Bir işıqlı palitra (ADR 0017, loqo palitrası): ağa yaxın krem fon, ağ kart, loqonun tünd göyü ilə mətn və əsas düymə (`ivory`, `btn`), yumşaq sarı başlıq zolağı (`band`) və vurğu (`accent`). Qəhvəyi-qara yoxdur. Palitra bir obyektdir: `colors` (köhnə `roomColors` adı silinib). Sarı fənər işığıdır: yalnız zolaq, irəliləyiş, seçim və vurğu. Tünd göy səhnə (`hero*`, `onHero*`) yalnız Əsas ekranın baş hissəsidir. Fənn rəngi: `subjectColor`.
- Komponentlər yalnız `apps/app/src/components/ui.tsx`-dən: `Screen` (`tab`, `dock`), `Section`, `Card`, `Group`, `ListRow`, `SelectRow`, `Sheet` (modal), `Button`, `Chip`, `Segmented`, `Field`, `Badge`, `Stat`, `Bar`, `StepDock`, `Dock`, `Empty`. Kart içində kart qoyma.
- Figma faylı (tokenlər, komponentlər, altı ekran; ünvan və vəziyyət `docs/AI_HANDOFF.md`-də) koddan sonra gəlir: mənbə həmişə `theme.ts` və `ui.tsx`-dir.
- Rəng: komponent daxilində `usePalette()`, stil cədvəli `useSheet(makeStyles)`. Sabit hex yazma.
- Mətn: `react-native`-in `Text`-i yox, `src/components/Text.tsx` (şrift çəkisini düzgün fayla çevirir). Şrift: yalnız Hanken Grotesk (başlıqlar qalın); Fraunces işlənmir.
- İkon: emoji yox, `Icon` (`src/components/Icon.tsx`).
- Animasiya: əl ilə yazılmır, hazır bloklardan (`src/components/Motion.tsx`, react-native-reanimated 4, ADR 0014): giriş bloku `entering={enter.list(i)}`, vəziyyət dəyişikliyi CSS keçidi. RN `Animated` yeni kodda işlənmir.
- Ad hər yerdə "Karyeram Accademy" (iki C, loqodakı kimi).

## İşin gedişi (addım-addım)

Bu bölmə görülən işlərin sıra ilə qısa xülasəsidir ki, yeni sessiya (başqa model də ola bilər) haradan davam edəcəyini bilsin. Təfərrüat, rəqəmlər və açıq problemlər `docs/AI_HANDOFF.md`-dədir; ikisi ziddiyyət təşkil etsə, kodu və git tarixçəsini əsas götür və hər iki faylı düzəlt.

### Hazırkı vəziyyət (2026-12-02)

- **Kod:** dörd tablı öyrənmə paneli, yeni test ekranı, irəliləyiş xülasəsi və sual xətası bildirişi `main`-dədir (pull request #1, `16a8ffe`). İş budağında `main`-də olmayan commit-lər var (test düzəlişləri, idxal qaydası `0bc6fe9`, sənədlər): yeni pull request sahibin icazəsi ilə. Lokal yoxlama (2026-12-02, sahibin kompüteri): tip yoxlaması və vahid testlər (151) keçir.
- **Server (istehsal):** yenidir (2026-12-02, `deploy-backend` #5): 19/19 migrasiya, yeni API marşrutları. Müəllim otağı sahib TOTP qoşana qədər açılmır.
- **Veb:** yenidir (2026-12-02, `deploy-web` #5), giriş ekranı açılır; girişdən sonrası AI tərəfindən yoxlanmayıb.
- **Android:** çökmənin səbəbi 3D modulunun telefonda yüklənməsidir. Telefonda 3D söndürülüb və 3D kodu ekranlara yalnız tənbəl yüklənir. 2026-12-02-də `main`-dən yeni APK yığıldı (`android-apk` #10, debug imza, "pilot" buraxılışında); telefonda yoxlanmayıb.
- **Məzmun:** bazada 2 220 sual: Qanunvericilik 2 181 (20 mövzu, 2026-12-02-də sahibin saytından köçürülüb), İnformatika 39. Səsli dərslər (14) köçürülməyib.

### Görülən işlər, sıra ilə

1. **Baza (11-03, 11-04).** Köhnə "Pillə" tətbiqi silindi, təməl yazıldı: alqoritmlər (`packages/core`), qorunan sual bankı və Edge API, giriş (OTP), fənn otaqları, test, gündəlik, canlı dərs (LiveKit), müəllim və admin otaqları, sənədlər və ADR-lər.
2. **Yenidən yoxlama və dizayn (11-12).** `karyeram/foundation` `main` oldu. Bütün test qatları işə salındı. Loqoya uyğun dizayn sistemi: gecə palitrası, işıqlı sinif palitrası, `ui.tsx` komponentləri, Fraunces + Hanken Grotesk, SVG ikonlar. Ad hər yerdə "Karyeram Accademy" oldu.
3. **Təhvil sənədləri (11-15).** Bu fayl və `docs/AI_HANDOFF.md` yaradıldı.
4. **Pilot infrastrukturu (11-15).** GitHub Actions axınları: `deploy-backend.yml` (migrasiyalar, əsas məlumat, Auth ayarları, funksiyalar), `deploy-web.yml` (GitHub Pages), `android-apk.yml` (APK, "pilot" buraxılışına yüklənir). Hamısı əl ilə işə salınır (`workflow_dispatch`, `main`-dən). Çıxan və düzəldilən xətalar: olmayan `adaptive-icon.png`, R8 addımında dayanma (R8 söndürüldü), Supabase tokeninin formatı, `db push` üçün `--remote`.
5. **Server və məzmun (11-15).** Supabase layihəsi yerləşdirildi (Frankfurt, pulsuz plan), SMTP qoşuldu. Sahibin Drive qovluğundan 247 sual yükləndi (İnformatika 39, Konstitusiya 106 + 102); alətlər `scripts/content/law_parse.py` və `scripts/import-questions-api.mts`. Məzmun repoya yazılmır. Sahibin hesabı (tələbə № 1) admin edildi.
6. **3D gəzinti (11-15).** Sahibin prototipi (claude.ai artefaktı "Karyeram Academy") əsasında: dəhlizdə joystiklə gəzinti, qapıdan sinfə giriş, istədiyin partaya oturma, partada açılan pəncərə. 3D vebdə defolt oldu (ADR 0008).
7. **Qapıdan keçid və auditoriya (11-16).** Sahibin rəyi ilə: divarlarda qapı yerləri açıldı, qapı açılanda arxasında o tayın öz interyeri görünür və tələbə yeriyib keçir; oxu zalı 126 yerlik pilləli auditoriya oldu.
8. **Telefon sınağı və çökmə (11-16).** Sahib APK-nı quraşdırdı; qeydiyyat və kod işlədi, ondan sonra tətbiq bağlandı.
   - Birinci fərziyyə "3D donur" idi və **yanlış çıxdı**: native-də defolt sadə görünüş edildi (`af8190f`), amma o yığım da eyni yerdə bağlandı.
   - Server jurnalı və baza göstərdi: kod təsdiqi, profil, cihaz qeydi və zal ekranının bütün sorğuları uğurludur (200); yenidən açanda da eyni. Yəni giriş, sessiya, şəbəkə, server sağlamdır; çökmə `app/index.tsx` məlumatla çəkiləndə olur.
   - Statik analiz (RN-in Android qradiyent mənbələri, auth axını, sorğular, Hermes-də olmayan API-lər) konkret səbəb vermədi.
   - Diaqnostika əlavə olundu (`src/lib/diag.ts`): mərhələ izləri, JS xətası ekranı, mərhələli açılış, ən sadə ekran (`SafeHall`). Yığım `7d0351e`.
   - **Səbəb tapıldı.** İki işə salmanın izi eynidir: sadə zal normal açılır və sabit qalır, sahib 3D sınaq düyməsinə basır, dərhal `js_fatal: undefined is not a function` (yükləmə zamanı, `loadModuleImplementation`). İlk APK-nın çökməsi də budur (orada 3D defolt idi). Əvvəlki "3D-siz yığım da çökdü" nəticəsi əsassız idi (jurnal köhnə APK-dan ola bilərdi): bu sətirdəki ilk fərziyyə ("3D donur") səbəbin yerini düz tapmışdı, mexanizmi (donma) yox.
   - Düzəliş: native-də 3D söndürüldü (`view3dSupported`).
9. **Kinematik giriş və pulsuz mərhələ (11-20).** `main`-ə avtomatik 3D giriş (`Cinema`) və "hələlik pulsuz" əlavə olundu; serverdə təhlükəsizlik sərtləşdirməsi yazıldı (`20261120000001`), amma istehsala tətbiq olunmadı.
10. **V1 planı və dörd tab (12-01).** Sahibin buraxılış planına görə: iş budağındakı çökmə düzəlişi birləşdirildi, pulsuz mərhələ serverə keçdi (`app_config.free_access`), dörd tablı panel, "növbəti addım", yeni test ekranı, `progress` və `question/report` marşrutları, müəllim otağında bildirişlər (ADR 0009). Tapılan gizli xətalar: otaq ekranı `Cinema` vasitəsilə 3D kitabxanasını telefonda birbaşa yükləyirdi (yeni APK açılışda çökərdi); su nişanı qatı telefon brauzerində səhifəni enləndirirdi.

11. **Məzmun və deploy (12-02, sahibin kompüterindən).** Sahibin saytından 2 181 Qanunvericilik sualı bazaya köçürüldü (20 mövzu; 5 təkrar atıldı, köhnə 25 Konstitusiya sualının korlanmış mətni düzəldi). İdxal qaydası: təkrar = eyni mətn və eyni variantlar (köhnə qayda ümumi mətnli 56 sualı atardı). Sonra sıra ilə server, veb və APK deploy edildi.

### Növbəti addım (buradan davam et)

1. ~~`main`-ə birləşdirmə~~ (12-01) → ~~`deploy-backend`~~ → ~~`deploy-web`~~ → ~~`android-apk`~~ (hamısı 12-02-də uğurlu; təfərrüat `docs/AI_HANDOFF.md`, "Pilot"). İndi: sahib Kabinetdən iki mərhələli qorumanı (TOTP) qoşur, yoxsa müəllim otağı açılmır. Sahib yeni APK-nı telefonda yoxlayır: giriş, Əsas ekran, "növbəti addım" ilə test, izah, nəticə, Təkrar, Paket. `js_fatal` gəlməməlidir; `home_data` izi görünməlidir. İş budağındakı commit-lər üçün pull request (sahibin icazəsi ilə).
2. İzləri oxumaq (bulud sessiyasında Supabase Management API-nin açarı proksi tərəfindən əlavə olunur, başlıqda yer tutucu yazılır):

```bash
NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node -e '
const u=new URL("https://api.supabase.com/v1/projects/ccnwynpcjqtilngounvd/analytics/endpoints/logs");
u.searchParams.set("sql","select timestamp, event_message from logs where event_message like \x27%diag%\x27 order by timestamp limit 400");
u.searchParams.set("iso_timestamp_start","2026-11-16T13:40:00Z");u.searchParams.set("iso_timestamp_end","2026-11-18T00:00:00Z");
fetch(u,{headers:{Authorization:"Bearer sbp_placeholder"}}).then(async r=>{const j=JSON.parse(await r.text());for(const x of j.result){const m=x.event_message.match(/message=eq\.(diag[^ ]*)/);if(m)console.log(x.timestamp.slice(11,23),decodeURIComponent(m[1]).split("|").slice(1).join(" | "))}})'
```

   SQL-də dırnaq tək olmalıdır (`'%diag%'`; qoşa dırnaq identifikator sayılır). Sorğular arasında 6+ saniyə gözlə (429). Cədvəl `logs`-dur, `select *` qadağandır. İz formatı: `diag|yığım|işə salma|sıra|mərhələ|təfərrüat`.
3. İz mərhələləri: `app_start`, `session_restore`, `otp_verify_*`, `profile_ok`, `home_data`, `device_claim_*`, `js_fatal/js_stack`, `gl_*`. `js_fatal` varsa səbəb JS xətasıdır, mətn izdədir. Mərhələli açılış və ən sadə ekran silinib (səbəb tapılıb); köhnə APK-ların izində `hall_*` və `stage_next_N` görünə bilər.
4. Telefonda hələ açılmayıb: fənn otağı, test, nəticə, konspekt, gündəlik, kabinet, canlı dərs. Hər birini sahibdən ayrı-ayrı yoxlat.
5. Məzmun: Qanunvericiliyin sualları köçürülüb (12-02, üsul `docs/AI_HANDOFF.md`, "Məzmun"). Qalır: 14 səsli dərs (`Karyeram_Sayt/public/_p/*/lesson.bin`, yalnız sahibin kompüterində; sxem fayllar görüləndən sonra), İnformatikanın qalan mövzuları, digər fənlər.
6. Qalan V1 işləri: səsli dərs pleyeri, hüquqi mətnlər (R-02), mağaza hesabları, Sentry/telemetriya, Google Play qapalı testi (14 gün şərti).
7. Native 3D-ni geri qaytarmaq istəsən: `docs/AI_HANDOFF.md`, "Android-də 3D çökür" bəndi.

### Bulud sessiyasının məhdudiyyətləri

- Docker bu mühitdə həmişə olmur (2026-12-01-də işləyirdi: `dockerd` əl ilə qaldırılır): olmayanda lokal Supabase qalxmır, inteqrasiya və veb E2E işə salınmır (DB testləri lokal Postgres ilə işləyir). İşə salmadığını "işə salınmayıb" yaz. E2E-də brauzer: `E2E_CHROMIUM=/opt/pw-browsers/chromium`.
- Android emulyatoru işə salmaq olmur (KVM yoxdur, `dl.google.com` bağlıdır). Telefonda yoxlamanı yalnız sahib edə bilər; "telefonda işləyir" demə, sahib təsdiqləməyibsə.
- Şəbəkə mühitin ayarından asılıdır. 2026-12-01-dən `kariyeram-accademy` mühitində şəbəkə tam açıqdır: `ccnwynpcjqtilngounvd.supabase.co`, `qurban90.github.io` və `www.figma.com` açılır; əvvəl yalnız Management API (`api.supabase.com`) əlçatan idi. Mühitin quraşdırma skripti yeni sessiyada `npm ci` edir.
- Lokal test steki hər sessiyada (bəzən sessiya ortasında da) sönür, yenidən qaldırmaq lazımdır:

```bash
(nohup dockerd > /tmp/dockerd.log 2>&1 &); sleep 5; SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN=local-dummy npx supabase start -x studio,logflare,vector,imgproxy,supavisor,postgres-meta
```

```bash
docker run -d --name lk --network supabase_network_karyeram -p 7880:7880 livekit/livekit-server:v1.9.11 --dev --bind 0.0.0.0
```

```bash
nohup npx supabase functions serve --env-file supabase/functions/.env.local > /tmp/functions.log 2>&1 &
```

- GitHub əməliyyatları `gh api` ilədir (yalnız REST). APK yığımı 22–30 dəqiqə, veb deploy 2 dəqiqə çəkir.
- Veb E2E proqram renderində gedir: bir dəfə "3D məktəb: joystiklə dəhlizdə gəzinti" addımı səbəbi bilinmədən düşüb, təkrar qaçışlarda keçib. Düşsə `FAIL.png`-ə və brauzer xətalarına bax, kor-koranə təkrar etmə.

### Təkrarlanmamalı səhvlər

- Cihazda yoxlanmamış fərziyyəni səbəb kimi təqdim etmə və jurnaldakı vaxtı hansı APK-ya aid olduğunu yoxlamadan nəticəyə çevirmə. Bir dəfə köhnə APK-nın izini yeni APK-nın izi sandım və səhv nəticə çıxartdım; sahibin vaxtı və 30 dəqiqəlik yığım dövrü itdi. Əvvəl sübut (cihaz izi, yığım nömrəsi ilə), sonra düzəliş.
- Shell-də sənəd yazanda dırnaqsız heredoc (`<<EOF`) işlətmə: əks dırnaq içindəki mətn əmr kimi icra olunur və fayl korlanır. `<<'EOF'` yaz.
- Dəhliz və sinif ekranları eyni vaxtda yaddaşda qalır: `testID`-lər ekranlar arasında təkrarlanmamalıdır.
- Animasiyanın sonunda çağırılan funksiya köhnə render-in dəyərlərini görür: orada React vəziyyətinə yox, canlı obyektə (`walker.mode`) bax.
- Hər `main` push-u və hər yığım üçün sahibdən ayrıca icazə al; əvvəlki icazə növbətiyə keçmir.
