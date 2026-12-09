---
status: active
phase: 1
owner: orchestrator
updated: 2026-12-07
---

# Qərarlar

Format: Kontekst → Qərar → Səbəb. `sahib` = sahibin 2026-12-07 cavabı. `təklif` = orkestratorun seçimi, sahib rədd edə bilər. `açıq` = cavab gözlənir; aid olduğu iş `#blocked`. Böyük qərarlar icra olunduğu dalğada `docs/adr/`-a da yazılır (0010-dan).

Əlaqəli: [[CONTRACTS]], [[AGENT_STATE]], [[BUGS-ROOT-CAUSE]].

## Sahibin qərarları (2026-12-07, Gate 0)

### Q1 · Worker B kod yazır `sahib`
- **Qərar:** Antigravity (Gemini 4 Neon) kod yaza bilər.
- **Tətbiq:** yalnız öz worktree-sində (`kariyeram-wt/ui`), `agy --mode accept-edits`; `--dangerously-skip-permissions` heç vaxt. Commit, tip yoxlaması və testləri orkestrator edir (başsız rejimdə agy shell işlətmir). Rəy üçün `antigravity` subagenti (yalnız oxuma) olduğu kimi qalır.

### Q2 · Ödəniş mağaza vasitəsilə, kodla aktivləşdirmə ləğv olunur `sahib`
- **Kontekst:** Əvvəlki qayda (məhsul qaydası 10, ADR 0009): tətbiqdə qiymət və satış yoxdur, giriş kodla. Sahib bunu dəyişdi: ödəniş Google və Apple vasitəsilə.
- **Qərar:** Paketlər mağazanın öz ödənişi ilə satılır (Google Play Billing, Apple In-App Purchase; istifadəçi orada Google Pay / Apple Pay kartı ilə ödəyir). Tətbiqdə kodla aktivləşdirmə ekranı çıxarılır. Yeni ADR 0010, `CLAUDE.md` qayda 10 yenilənir.
- **Səbəb və nəticə:** Mağazalar rəqəmsal məzmun üçün kənar ödənişə (birbaşa kart, Apple Pay düyməsi) icazə vermir, yalnız öz ödəniş sisteminə. Server tərəfində kod cədvəlləri silinmir (mövcud abunələr itməsin).
- **Asılılıq (`#blocked`):** real alış yalnız bunlardan sonra qurulub yoxlana bilər: Google Play Console hesabı və tətbiqin daxili test trekinə yüklənməsi, Apple Developer hesabı, məhsulların (paketlərin) konsollarda yaradılması. Bax: A1.

### Q3 · Hook: yalnız motivasiya sualları, sonra giriş `sahib`
- **Qərar:** Müvəqqəti (anonim) hesab yoxdur. İlk açılışda 2–3 motivasiya sualı (hədəf, dərsə və suallara gündə nə qədər vaxt ayırmaq istəyir, hazırlıq səviyyəsi), dərhal sonra giriş/qeydiyyat.
- **Nəticə:** Cavablar telefonda saxlanır və qeydiyyatdan sonra bir çağırışla hesaba yazılır. Sual qoruması (ADR 0003) dəyişmir.
- **Dəqiqləşdirildi (A3):** hər fəndən 1 suallıq mini səviyyə testi də qeydiyyatdan **əvvəldir**.

### Q4 · Sosial: hamı görünür `sahib`
- **Qərar:** Profil və bülletendə görünmə defolt açıqdır. Ayarlardan bağlamaq olur (T9).
- **Qeyd:** Yorum istifadəçi məzmunu olduğu üçün şikayət və bloklama T7-yə daxildir (App Store qaydası 1.2). Mövcud pilot hesabları da defolt görünən olur; məxfilik siyasəti mətni bunu deməlidir (R-02).

### Q5 · Parol və biometrik giriş: Dalğa 3-də qiymətləndirilir `sahib`
- **Qərar:** Sahib e-poçt kodundan əlavə parol və ya biometrik giriş istəyir; profil redaktəsində parol sahəsi də nəzərdə tutur. Dalğa 3 kontraktı dondurulanda variantlar (parol: ADR 0005-in dəyişməsi; biometrik: `expo-local-authentication` ilə tətbiq kilidi) qiymətləndirilir və sahibə təqdim olunur.

### Q6 · Uzaq push sonraya `sahib`
- **Qərar:** Firebase layihəsi sonra qurulur. İndi: bildiriş ayarları serverdə saxlanır, seriya xatırlatması telefonun lokal bildirişi ilə, like/yorum/dostluq sorğusu tətbiqdaxili nişanla. Server tərəfi uzaq push-u sonradan əlavə etməyə hazır qurulur.

### Q7 · Real konspektlər və video-izahlar yüklənir `sahib`
- **Qərar:** Yükləmə aləti hazır olan kimi real məzmun istehsal bazasına yüklənir.
- **Tətbiq:** İnformatikanın mövzu PDF-ləri (`KARYERAM ACC/Informatika_Movzu_PDFleri`, 13 fayl + ayrıca 1–3-cü mövzular) Dalğa 1-də. Pulsuz mərhələdə PDF-in açılması üçün `free = true` yüklənir. Məzmun repoya yazılmır.
- **Video:** bax A2 (dərs saytının səsli dərsləri, T10).
- **Xatırlatma:** konspektin altlığında materialın müəllifi göstərilib; tətbiqdə yayımdan əvvəl müəllif icazəsi sahibin məsuliyyətidir.

### Q8 · Docker `sahib`
- **Qərar:** Sahib Docker Desktop quraşdıracaq. O vaxta qədər qapılarda inteqrasiya və E2E "işə salınmayıb" yazılır.

### S1 · Profil yuxarı sol küncdə, Paket ayrıca qalır `sahib`
- **Qərar:** Profil tab deyil: tab ekranlarının yuxarı sol küncündə dairəvi profil şəkli; toxunanda profil açılır (şəxsi məlumat, redaktə: istifadəçi adı, parol və s.). Paket profilin içində deyil. Paket alan istifadəçinin adının yanında xüsusi emblem görünür (təsdiq nişanı kimi); almayan nişansızdır.
- **Tablar (təklif):** Əsas, Fənlər, Təkrar, Bülleten, Paket (beş tab limiti daxilində). Tur addım 3-ün hədəfi yuxarı sol küncdəki profil şəklidir.

### S2 · Sosial model: iki tərəfli dostluq `sahib`
- **Qərar:** Dostluq sorğusu göndərilir, qarşı tərəf qəbul edir; dostluq iki tərəflidir. Tətbiq sosial baxımdan çox interaktiv olmalıdır.
- **Nəticə:** `Followers/Following` əvəzinə "Dostlar" sayı və siyahısı, gələn və göndərilən sorğular. Bülleten dostların nailiyyətlərini göstərir. Mövcud serverdə sosial qraf olmadığı üçün ziddiyyət yoxdur.

## Sahibin qərarları (2026-12-07, ikinci cavab)

### A1 · Paket modeli: pulsuz qalır, paket tam giriş verir `sahib`
- **Qərar:** Paket bütün suallara və konspektlərə tam giriş üçündür. Pulsuz mərhələ bağlanmır; pulsuz istifadəçinin imkanları pulludan azdır.
- **Vəziyyət:** Mağaza hesabları açılmayıb. Real alış onlarsız qurulub yoxlana bilməz, ona görə Dalğa 2-də alış düyməsi yazılmır (işləməyən düymə qadağandır). Server tərəfi (paket hüququ, `premium` nişanı, pulsuz/pullu sərhəd) qurulur; qeydiyyatdan sonrakı Paket ekranı `app_config.store_enabled = false` ikən axında göstərilmir.
- **Yoxlanıb (rəsmi səhifələr, 2026-12-07):** Azərbaycan Google Play-də həm developer, həm satıcı (merchant) qeydiyyatı üçün dəstəklənir (valyuta USD). Yeni fərdi hesabda istehsala çıxmaq üçün 12 testerlə 14 günlük qapalı test tələb olunur; daxili testdə alış sınana bilir. Apple: illik 99 USD, iki mərhələli Apple hesabı; Azərbaycanda qeydiyyat və bank hesabı səhifələrdə göstərilməyib (`yoxlanmayıb`).
- **Hələ açıq (A1b):** paketin qiyməti və müddəti (aylıq, illik); pulsuz istifadəçinin dəqiq hədləri. Orkestratorun təklifi: pulsuz = hər fənnin pulsuz işarələnmiş mövzuları və konspektləri + gündə 20 sual; paket = hamısı, mövcud gündəlik hədd (400).

### A2 · "Video-izahlar" dərs saytındakı səsli interaktiv dərslərdir `sahib`
- **Qərar:** `karyeram-ders.karyeram.workers.dev` saytındakı dərslər tətbiqə gətirilir.
- **Nəticə:** Bunlar video faylı deyil, səsli addım-addım HTML dərslərdir (mənbə sahibin kompüterində). Tətbiqdə göstərmək üçün yeni dərs növü, saxlama yeri və pleyer lazımdır: ayrıca tapşırıq **T10 (Səsli dərslər)**.
- **Kəşf (2026-12-07, yalnız oxuma):** 14 dərs var: İnformatika 11 (`inf`, `hw`, `sw`, `os`, `kb`, `net`, `ed`, `w11`, `wd`, `xl`, `pp`), Qanunvericilik 3 (`dl`, `rz`, `mh`). Cəmi təxminən 140 MB, 1 908 fayl, ən böyük fayl 1 MB-dan kiçik. Mənbə və yığım skriptləri `KARYERAM ACC/Windows11_Ders/`, yerləşdirilən sayt `KARYERAM ACC/Karyeram_Sayt/`. Üç fərqli pleyer var; səs yalnız yığılmış variantda oxunur (orijinal HTML brauzerin öz səsindən istifadə edir). Saytda giriş şəxsi kodla, fayllar ortaq açarla şifrələnib.
- **Variantlar (`açıq`, sahib seçir):**
  - **(A) Dərslər saytda qalır, tətbiq qısa müddətli bilet verir.** Tətbiq serveri girişi yoxlayıb 60 saniyəlik bilet verir, sayt onu qəbul edib dərsi açır. Telefonda dərs sistem brauzerində açılır (yeni native modul lazım deyil), vebdə tətbiqin içində. Təxminən 2–3 gün. Saytın yenidən yerləşdirilməsini sahib edir. Mənfi: telefonda dərs tətbiqdən kənarda açılır.
  - **(B) Dərslər Supabase-in qapalı saxlama yerinə köçür, tətbiqin içində WebView ilə açılır.** Tək giriş modeli, sayt sonra bağlana bilər. Yeni native modul (`react-native-webview`) və yeni APK tələb edir. Təxminən 1–2 həftə. 140 MB pulsuz 1 GB-a sığır; aylıq trafik həddi yoxlanmayıb.
  - **(C) Dərslərin tətbiqin öz pleyerinə çevrilməsi.** Həftələrlə iş; sadələşdirilmiş variant animasiyaları itirir.
- **Tövsiyə:** əvvəl (A), WebView əlavə olunanda (B)-yə keçid. İlk dilim: bir İnformatika dərsi (`inf`) fənn otağının "Öyrən" bölməsindən açılır.
- **Risklər:** 109 Wikimedia fotosundan 3-ü GPL/GFDL lisenziyalıdır (çıxarılmalıdır), müəllif sətri natamamdır; səs sahibin ElevenLabs klonudur (kommersiya istifadəsi icazəsi yoxlanmayıb); dərslər real telefonda yoxlanmayıb; sirr faylları (`gizli/`) və dərs mənbələri repoya yazılmır.

### A3 · Motivasiya sualları və səviyyə testi qeydiyyatdan əvvəl `sahib`
- **Qərar:** Hər ikisi qeydiyyatdan əvvəldir (müştərini həvəsləndirmək üçün). Müvəqqəti hesab yoxdur (Q3).
- **Texniki həll (orkestratorun seçimi):** kiçik, bilərəkdən açıq "diaqnostika hovuzu". Girişsiz iki marşrut: biri hər fəndən 1 sual verir (cavab açarı olmadan), ikincisi cavabı yoxlayıb izahı qaytarır. Cavablar telefonda saxlanır; qeydiyyatdan sonra bir çağırışla hesaba yazılır və server onları özü yenidən yoxlayır (klientin dediyi nəticəyə etibar edilmir).
- **Səbəb və nəticə:** ADR 0003-ün dar istisnasıdır (yeni ADR 0011): yalnız `diagnostic` işarəli suallar girişsiz verilir; qalan bank bağlı qalır. Hovuzdakı suallar faktiki olaraq açıqdır, ona görə kiçik saxlanır (fənn başına 10–20 sual) və IP üzrə limitlənir. Hovuza hansı sualların düşəcəyini sahib və ya müəllim seçir.

## Orkestratorun hökmləri (2026-12-08)

Sahib 2026-12-08-də "gözləmə, Dalğa 2 və 3-ü tamamla" dedi. Cavabı gəlməmiş suallar üçün aşağıdakı hökmlərlə işlənir; hər biri sonradan dəyişdirilə bilər. Format: hökm, səbəb, səhv çıxsa nəyə başa gəlir.

- **H1 · Su nişanı test ekranından hər yerdə çıxır** (vebdə də). Səbəb: sahibin ilkin tələbi; risk `docs/SECURITY.md` R-09-da Kritik kimi yazılıb. Səhv çıxsa: test ekranına bir sətir geri qayıdır.
- **H2 · Dalğa 2 giriş qaydalarını dəyişmir.** `app_config.free_access` olduğu kimi qalır; pulsuz/pullu sərhəd mağaza alışı ilə birlikdə açılacaq. `store_enabled = false` ikən qeydiyyatdan sonrakı Paket ekranı göstərilmir. Paket tabı: cari vəziyyət və pulsuz/paket müqayisəsi, alış düyməsi yoxdur. Tələbə üçün kod yazma sahəsi çıxarılır (sahibin qərarı Q2); server marşrutu və müəllim otağındakı kod alətləri qalır. Səhv çıxsa: kod sahəsi bir komponentdir, geri qaytarılır.
- **H3 · Dalğa 2-də dörd tab qalır** (Əsas, Fənlər, Təkrar, Paket) və yuxarı sol küncə profil şəkli gəlir; beşinci tab (Bülleten) Dalğa 3-də əlavə olunur. Səbəb: boş tab göstərilmir.
- **H4 · Giriş üsulu (Q5): ixtiyari parol.** Dalğa 3-də Ayarlarda "Parol təyin et / dəyiş" və girişdə "kod və ya parol" seçimi; kodla giriş qalır. Biometrik giriş sonraya (yeni native modul, telefonda yoxlama tələb edir). ADR 0005-i tamamlayan yeni ADR yazılır. Səhv çıxsa: parol seçimi Auth ayarı ilə söndürülür.
- **H5 · T10 (səsli dərslər) Dalğa 2–3-ə daxil deyil**; sahibin A/B seçimini gözləyir.
- **H6 · Dalğa 3-ün native modulları** (kamera, mübadilə buferi, şəkil seçici, lokal bildiriş) çağırış anında və qorunaraq yüklənir (`src/lib/haptics.ts` nümunəsi); yeni APK və telefon yoxlaması olmadan "işləyir" deyilmir.
- **H8 · "Turu təkrar izlə" server xətasını göstərmir.** `resetTour()` gözlənilir (yarış bağlanıb), amma server sorğusu uğursuz olsa tur yenə lokal açılır və xəta yazılmır. Səbəb: nəticə zərərsizdir (server bayrağı "bitib" qalır, başqa cihazda tur avtomatik açılmır). Səhv çıxsa: `resetTour` uğuru qaytarar, düymə xəta göstərər.
- **H9 · Son yeddi xırda UI düzəlişini Claude işçisi yazır (2026-12-09).** Antigravity CLI Google girişini yenidən tələb etdi ("Authentication required"), bunu yalnız sahib edə bilər. Gözləməmək üçün yalnız bu hazır tapşırıqlı yeddi bənd (W3-PC-fix 7, 9–14) Claude Sonnet işçisinə verildi; qalan bütün UI kodu Gemini-nindir. Səbəb: sahibin "gözləmə, tamamla" göstərişi və Q1-dəki ehtiyat variant. Səhv çıxsa: bu iki commit geri alınır və sahib `agy`-yə daxil olandan sonra Gemini yenidən yazır.
- **H7 · Commit-lər lokal qalır**; push, PR, istehsal migrasiyası, deploy və APK hər qapıda sahibdən soruşulur. Diaqnostika hovuzuna sualların işarələnməsi (istehsal məlumatı) sahibin icazəsi ilə.

## Orkestratorun təklifləri (sahib rədd etməyib)

### D-01 · T1: yeni native kitabxana olmadan `təklif`
- **Kontekst:** Expo `react-native-keyboard-controller` tövsiyə edir, amma o `react-native-reanimated` tələb edir (quraşdırılmayıb) və yeni native moduldur. Android-də native modul yüklənməsi əvvəl çökməyə səbəb olub.
- **Qərar:** Əsas `KeyboardAvoidingView` (hər iki platformada `behavior="padding"`, `ScrollView`-un çölündə) + fokuslanan sahəni görünən zonaya sürüşdürmə; `Screen` komponentinə `keyboard` rejimi kimi.

### D-02 · T2: su nişanı yalnız aktiv test ekranından çıxır `sahib`
- **Qərar:** `test/[session].tsx`-də render olunmur; nəticə baxışında və konspektdə qalır. `docs/SECURITY.md` R-01 yenilənir, E2E yoxlaması tərsinə çevrilir.
- **Nəticə:** sual ekranının şəklində tələbə nömrəsi olmayacaq; ekran qoruması (`expo-screen-capture`) qalır.

### D-03 · T6: "ümumi sual sayı" ekrandan çıxır `təklif`
- **Kontekst:** "2220" kodda sabit deyil: bazadakı dərc olunmuş sualların cəmidir və üç mətndə göstərilir (`az.ts:177`, `:186`, `:193`).
- **Qərar:** Bu mətnlər bankın ümumi sayını göstərmir; tələbənin öz irəliləyişi və dəyər mətni qalır. Qəbul meyarı: UI-da bank cəmi render olunmur və `2220`/`2 220` axtarışı `apps/` altında 0 qaytarır.

### D-05 · Onboarding və tur atlana bilir `təklif`
- **Qərar:** Hook sualları üç toxunuşdur və "Keç" ilə atlanır; tur hər addımda "Keç" ilə bağlanır. `CLAUDE.md` məhsul qaydası 7 buna uyğun dəqiqləşdirilir.

### D-07 · Nailiyyətlər yalnız real məlumatdan `təklif`
- **Kontekst:** Tətbiqdə "ipucu" anlayışı yoxdur.
- **Qərar:** Nailiyyət növləri: həll olunmuş sual həddi (50, 200, 500, 1000), seriya (7, 30 gün), sınaq imtahanında 80%+, bir mövzunun tam bitməsi.

### D-08 · Unikal ID və ad `təklif`
- **Qərar:** Görünən ID mövcud tələbə nömrəsidir (`#104829` formatı, `profiles.student_no`). İstifadəçi adı (`@ad`) unikaldır, boş ola bilər. "Ad, soyad" bir sahədə qalır (`display_name`): sütunu bölmək mövcud məlumatı dəyişən migrasiya olardı.

### D-09 · Git və deploy `təklif`
- **Qərar:** İnteqrasiya budağı `karyeram/roadmap-9` (cari iş budağının ucundan). İşçilər ayrı worktree və budaqlarda. Commit-lər lokal; push, PR, istehsal migrasiyası, deploy və APK yığımı hər dəfə sahibin ayrıca icazəsi ilə. İşçi qovluqdakı 361 mərhələlənmiş `.claude/skills` silinməsinə toxunulmur.

Ləğv olunan təkliflər: D-04 (Profil tabı; S1 ilə əvəz olundu), D-06 (birtərəfli izləmə; S2 ilə əvəz olundu).
