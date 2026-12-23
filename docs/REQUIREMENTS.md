# Karyeram Accademy — Tələblər spesifikasiyası (SRS)

Versiya 0.3 · 2026-11-04. Status sütunu: **Hazır** (kod + test var), **Qismən**, **Plan** (hələ yoxdur). Status yalnız repoda yoxlanıla bilən koda əsaslanır.

## 1. Biznes məqsədi və problem

Onlayn hazırlıq kursları quru siyahılardan ibarətdir (video, fayl, test), tələbə motivasiyanı itirir. Karyeram Accademy telefonda və kompüterdə **virtual məktəb binası** təqdim edir: zal, otaqlar, sinif, oxu zalı. İki rejim:

1. **Özünü öyrənmə otaqları:** fənn otağında konspekt, qorunan test bankı, səhvlərin təkrarı, gündəlik.
2. **Oxu zalı (canlı):** müəllim (host) səhnədə/lövhədə, iştirakçılar oturacaqlarda; video, səs, ekran paylaşma, əl qaldırma, yalnız host danışır rejimi.

İlk versiya: Azərbaycan dili, dövlət qulluğu, magistratura (Qanunvericilik, İnformatika, Azərbaycan dili). Sonra: başqa fənlər, kirayəçi müəllimlər, ümumi seminar və tədbirlər (psixoloq, stand-up, startup), başqa dillər.

## 2. Rollar

| Rol | Təsvir | V1 |
| --- | --- | --- |
| Qonaq | Qeydiyyatsız: tanıtım, pulsuz mövzu üçün qeydiyyata dəvət | Bəli |
| Tələbə | Testlər, otaqlar, canlı dərsə qoşulma, gündəlik | Bəli |
| Müəllim | Öz otağı, sual bankı, kodlar, canlı dərsin hostu, qiymət və qeyd | Bəli |
| Admin | Məzmun və istifadəçi idarəsi, audit | Bəli (minimal) |
| Valideyn, moderator, dəstək | Sonrakı mərhələ | Xeyr |

## 3. Fərziyyələr (cavab gələnə qədər təhlükəsiz seçim)

- A-1: Hesab parolsuz açılır: e-poçt OTP və telefon SMS OTP; razılıqdan sonra parol qoymaq məcburi addımdır (ADR 0018). Girişdə "kod və ya parol" seçilir; OTP qalır. Parolu olmayan köhnə hesaba təklif olunur ("Sonra", 7 gün). Bir hesaba hər ikisi bağlana bilər. (Müdir: "həm telefon, həm e-poçt".)
- A-2: SMS provayderi Supabase Auth-un dəstəklədiyi provayderlərdən biri olacaq (Twilio/Vonage/MessageBird). Lokalda sabit test kodu.
- A-3: Canlı video LiveKit (Cloud və ya öz server). Zoom/Meet SDK lisenziyası tələb olunmur.
- A-4: İlk hədəf auditoriya 18+ (dövlət qulluğu, magistratura). Yetkinlik yaşına çatmayanlar üçün qeydiyyat bloklanır, valideyn rejimi sonra.
- A-5: Ödəniş mağaza alışı ilədir (sahibin 2026-12-07 qərarı Q2, ADR 0010); mağaza hesabları açılana qədər alış düyməsi yoxdur (`app_config.store_enabled = false`). Kodla aktivləşdirmənin tələbə ekranı Dalğa 2-də çıxarılıb (hökm H2); server marşrutu `code/redeem` və müəllimin kod alətləri qalır.
- A-6: Məlumat Supabase regionunda saxlanılır. Azərbaycan qanunvericiliyi baxımından hüquqi rəy gözlənilir.

## 4. Funksional tələblər

Prioritet: M (Must), S (Should), C (Could).

### Hesab və giriş

| ID | Tələb | P | Qəbul meyarı | Status |
| --- | --- | --- | --- | --- |
| FR-001 | E-poçtla 6 rəqəmli OTP ilə qeydiyyat/giriş | M | Kod 1 dəfəlik, müddətli; yanlış kod rədd edilir | Hazır (lokal GoTrue + Mailpit inteqrasiya testi; real SMTP yoxlanmayıb) |
| FR-002 | Telefonla SMS OTP qeydiyyat/giriş | M | +994 formatı yoxlanır, kod 1 dəfəlik | Qismən (klient + lokal test nömrəsi; SMS provayderi qoşulmayıb) |
| FR-003 | Hesaba ikinci identifikator (telefon/e-poçt) bağlamaq | S | Təsdiqdən sonra hər ikisi ilə giriş | Hazır (e-poçt və telefon bağlama, kodla təsdiq; E2E: bağlanmış e-poçtla giriş) |
| FR-004 | Qeydiyyatda şərtlər və məxfilik siyasətinə razılıq, yaş təsdiqi (18+) | M | Razılıq versiyası və vaxtı bazada | Hazır (DB + UI); hüquqi mətnlər yazılmayıb (R-02) |
| FR-005 | Profil avtomatik yaradılır, tələbə nömrəsi (su nişanı) verilir | M | auth istifadəçisi yarananda profil var | Hazır |
| FR-006 | Hesab silmə (real backend prosesi) | M | Şəxsi məlumat silinir/anonimləşir, audit qalır. Dalğa 3 (S5): bütün sosial izlər, avatar faylı, istifadəçi adı (30 gün hash), canlı dərs çatı, limit açarları; başqalarının sayğacları və dost sayı düzəlir; Storage xətası silməni dayandırmır | Hazır (DB + API + UI, E2E); S5 server hazır (DB testləri 27, 28, vahid testlər; inteqrasiya yazılıb, işə salınmayıb) |
| FR-007 | Məlumat ixracı (JSON) | S | Tələbə öz məlumatını yükləyir. v2 (S5): statistika, nailiyyətlər, dostlar, bloklarım, like-larım, şərhlərim, şikayətlərim (snapshot yox), bildirişlər (90 gün), konspekt oxuları; başqasının şəxsi məlumatı yox | Hazır (DB + API + UI, E2E); v2 server hazır (DB testi 27) |
| FR-108 | Veb hesab silmə ünvanı (Google Play): `<veb>/account-delete` girişsiz açılır (HTTP 200), tətbiq adı, addımlar, nə silinir/qalır, dəstək e-poçtu (`app_config.support_email`, girişsiz oxunur), "Daxil ol və sil" → OTP → `account/delete` | M | Birbaşa açılış 200 statusu; e-poçt konfiqurasiyadan, kodda ünvan yoxdur | Server hissəsi hazır (S5: `support_email`); ekran B-dədir; `deploy-web.yml` nüsxəsi orkestratorda (DEPLOYMENT.md) |
| FR-008 | Tək aktiv cihaz, cihaz dəyişimi audit | M | Köhnə cihaz bloklanır | Hazır (DB + UI) |
| FR-009 | Bütün cihazlardan çıxış | S | Sessiyalar ləğv | Hazır (refresh tokenlər serverdə ləğv, E2E) |
| FR-010 | Qeydiyyatdan əvvəl motivasiya sualları (hədəf, gündəlik vaxt, səviyyə) və hər fəndən 1 suallıq girişsiz səviyyə testi; qeydiyyat və razılıqdan sonra bir çağırışla hesaba yazılır | M | Atlana bilir; server cavabları özü yoxlayır; idempotent; şəbəkə xətasında itki yoxdur; mövcud istifadəçi təkrar keçmir | Server hazır (DB + API, DB və vahid testlər; inteqrasiya testi yazılıb, işə salınmayıb); klient məlumat qatı hazır; ekranlar Dalğa 2 UI işində |
| FR-011 | Tətbiq turu bir dəfə avtomatik açılır, "Təkrar izlə" ilə yenidən | S | Status profildə (`tour_done_at`) və lokal açarda; şəbəkəsiz də ikinci dəfə açılmır | Server və klient məlumat qatı hazır; ekran Dalğa 2 UI işində |

### Özünü öyrənmə

| ID | Tələb | P | Qəbul meyarı | Status |
| --- | --- | --- | --- | --- |
| FR-020 | Fənn və mövzu seçimi, mövzu testi | M | Yalnız icazəli suallar | Hazır (API + UI, E2E) |
| FR-021 | 10/20/30/50/100 qarışıq sual | M | Zəif mövzular daha çox pay alır | Hazır (API + UI) |
| FR-022 | Nəticə: düz, səhv, boş, faiz, mövzu üzrə | M | Server hesablayır | Hazır (API + UI) |
| FR-023 | Hər sual üçün seçilən, düzgün variant, hər variantın izahı | M | Yalnız görülmüş suallar | Hazır (API + UI, E2E) |
| FR-024 | Tələli sualların rənglə seçilməsi (imtahanda gizli) | S | `trap` bayrağı | Hazır (API + UI) |
| FR-025 | "Yalnız səhvlərimi təkrar işlə" | M | Son cavabı səhv olanlar | Hazır (API + UI) |
| FR-026 | FSRS aralıqlı təkrar | S | Hər cavabdan sonra kart yenilənir | Hazır |
| FR-027 | Gündəlik: test nəticələri, müəllim qiymətləri, qeydlər | M | Test bitəndə avtomatik | Hazır (test avtomatik, qiymət/qeyd müəllimdən) |
| FR-028 | "Səhvlərim harada çoxdur" | S | Mövzu üzrə səhv payı | Hazır (core + UI) |
| FR-029 | Pulsuz sınaq mövzusu | M | Abunəsiz yalnız `free` mövzular | Hazır (DB + UI, E2E) |
| FR-030 | Kodla abunə aktivləşdirmə | M | Kod bir dəfəlik, hash | Server hazırdır (`code/redeem`, DB + API); tələbə üçün kod yazma ekranı **yoxdur** (Dalğa 2-də çıxarılıb: sahibin qərarı Q2, hökm H2). Tələbə tərəfində mağaza alışı ilə əvəz olunur (ADR 0010, alış hələ yazılmayıb) |
| FR-031 | Konspekt kitabxanası (şkaf) | S | İcazəli PDF/mətn | Hazır (mətn: su nişanı ilə tətbiqdə; PDF: serverdə hər səhifəyə tələbə nömrəsi vurulur, tətbiq daxilində açılır; DB + API + UI, E2E; native PDF açılışı cihazda yoxlanmayıb) |
| FR-032 | İmtahan zalı: vaxtlı DİM formatlı sınaq | S | Server vaxtı, sonda nəticə | Hazır (API + UI, taymer) |
| FR-113 | Bir neçə fəndən seçilən mövzularla qarışıq test (`/mix`; müdirin rəyi, 2026-12-22) | M | Tələbə ən azı 1, ən çox 50 mövzu seçir; hər mövzuya sual düşür; nəticədə mövzunun fənni görünür | Hazır (DB testi 47, vahid testlər, mock E2E "mix"); real serverdə yoxlanmayıb |
| FR-114 | Səsli dərslər tətbiqin içində (karyeram-ders saytı, birdəfəlik bilet) | M | Yalnız daxil olmuş və razılıq vermiş tələbə; bilet 120 s və bir dəfəlik | Hazır (DB testləri 48, 49; saytın lokal testləri); real serverdə və telefonda yoxlanmayıb |
| FR-115 | Açılış videosu (loqo, 4 s, səssiz) | S | Hər soyuq açılışda; ilk dəfə tam, ikincidən toxunanda sona keçir; video açılmasa tətbiq gözləmir | Hazır (qaydalar vahid testlə); telefonda yoxlanmayıb |
| FR-116 | Sadə Əsas ekran: fənn adı, yol, bir düymə; bütün rəqəmlər yalnız Profil → "Nəticələrim" (ADR 0019) | M | Əsasda faiz, gün və seriya yoxdur; heç bir funksiya itmir | Hazır (mock E2E, vahid testlər) |
| FR-117 | Qeydiyyat bir ekranda (ad, e-poçt, parol, razılıq), kod bir dəfə; sonra e-poçt və parol | M | Mövcud e-poçtun adı və parolu dəyişmir; hesabın varlığı açılmır | Hazır (mock E2E); real e-poçtla yoxlanmayıb |
| FR-118 | Google və Apple ilə giriş | S | Düymələr görünür, "Tezliklə"; mağaza yığımından əvvəl qoşulur və ya gizlədilir | Yalnız düymə |
| FR-119 | Gündəlik motivasiya pəncərəsi və dəyişən bildiriş mətni | S | Gündə ən çox 1; real say; ad yalnız razılıqla; ayarda söndürülür | Hazır (DB testi 52, mock E2E) |
| FR-120 | Adsız xəta, sürət və istifadə sayğacları, gündəlik xəta xəbərdarlığı (ADR 0020) | M | Şəxsi məlumat yoxdur; 90 gün | Hazır (DB testi 52, vahid testlər); canlıda işə salınmayıb |

### Oxu zalı (canlı)

| ID | Tələb | P | Qəbul meyarı | Status |
| --- | --- | --- | --- | --- |
| FR-040 | Məkanlar: sinif (məktəb) və zal (seminar), tutum | M | Məkan tipi və sahibi | Hazır (DB) |
| FR-041 | Canlı sessiya planlaşdırma: başlıq, vaxt, host, giriş qaydası | M | Host və ya admin yaradır | Hazır (API + UI forması, E2E) |
| FR-042 | Qoşulma: icazə yoxlanır, LiveKit token server tərəfindən | M | Abunəsiz/dəvətsiz qoşula bilmir | Hazır (API + UI, real LiveKit E2E) |
| FR-043 | Host: video, səs, ekran paylaşma | M | Token icazəsi | Qismən (kamera E2E-də yoxlanıb; ekran paylaşma yalnız vebdə, avtomat yoxlanmayıb) |
| FR-044 | İştirakçı əvvəlcə yalnız dinləyir | M | `canPublish=false` | Hazır (E2E) |
| FR-045 | Əl qaldırma növbəsi, host söz verir/alır | M | İcazə serverdə dəyişir | Hazır (API + UI, E2E) |
| FR-046 | "Yalnız host danışır" rejimi | M | Bütün iştirakçıların səsi bağlanır | Hazır (API + UI, E2E) |
| FR-047 | Chat | S | Uzunluq limiti, rate limit | Hazır (API + Realtime + UI, E2E) |
| FR-048 | Davamiyyət: qoşulma/ayrılma, dəqiqə | S | Webhook əsasında | Hazır (API/DB + host panelində UI, E2E) |
| FR-049 | Dərsin yazılması və şkafa düşməsi | C | Razılıqla | Plan |
| FR-050 | 3D zal/sinif: iştirakçılar oturacaqlarda, host səhnədə | S | Zəif cihazda 2D | Qismən (3D dəhliz və 3D sinif vebdə E2E ilə; lövhədə müəllim videosu yalnız vebdə; native-də yoxlanmayıb) |
| FR-052 | 3D məktəb turu (yalnız veb, defolt deyil: ADR 0009): tələbə joystiklə dəhlizdə gəzir, istədiyi fənn otağına girir, istədiyi partaya oturur, pəncərə (mövzular, test, konspekt) partada açılır | C | Paket tabından açılır; rejim saxlanmır; WebGL xətasında tablara qayıdır; yüngül rejim | Hazır vebdə (vahid testlər; E2E yeni axına görə yenilənib, işə salınmayıb). Native-də 3D modulu yüklənəndə tətbiq çökür: telefonda 3D söndürülüb və kod tənbəl yüklənir |
| NFR-010 | Native tətbiq çökəndə bərpa və diaqnostika: tutulmayan JS xətasında xəta ekranı; mərhələ izləri serverin jurnalında | M | Şəxsi məlumat göndərilmir | Yazılıb; izlər real telefonda işlədi (2026-11-16). Mərhələli açılış və ən sadə ekran səbəb tapılandan sonra silinib |
| FR-053 | 3D-də qapıdan keçid: qapı açılanda arxasındakı məkan görünür, tələbə qapıdan yeriyib keçir (girişdə və çıxışda), kəsilmə yumşaq pərdə ilə örtülür | M | Yüngül rejimdə də işləyir | Hazır vebdə (E2E) |
| FR-054 | Oxu zalı pilləli auditoriyadır (126 yer): yuxarıdan giriş, keçidlərlə eniş, istədiyin yerə oturma, pəncərədə dərslərin siyahısı; zaldakı canlı dərsin 3D görünüşü də auditoriyadır | M | Sadə görünüşdə siyahı səhifəsi | Hazır vebdə (vahid testlər + E2E) |
| FR-058 | İrəliləyiş xülasəsi: mövzu üzrə dərc olunmuş, görülmüş, son cavabı düz olan və təkrar vaxtı çatmış sual sayları | M | Yalnız saylar (sual mətni və cavab yoxdur); tələbə tokendən götürülür | Hazır (DB `my_progress` + API `progress` + UI; DB və marşrut testləri) |
| FR-059 | Sual xətası bildirişi: tələbə test zamanı sualdakı səhvi (yanlış açar, yazı xətası, anlaşılmaz mətn, köhnəlmiş qanun) bildirir; müəllim açıq bildirişləri görür və bağlayır | S | Yalnız tələbəyə göstərilmiş sual; bir tələbə bir sual üçün bir bildiriş; gündə 30 | Hazır (DB + API + test ekranı + müəllim otağı; DB və marşrut testləri; E2E işə salınmayıb) |
| FR-080 | Dörd tablı əsas naviqasiya (Əsas, Fənlər, Təkrar, Paket) və tək "növbəti addım": yarımçıq test → təkrar növbəsi → ilk 10 sual → ən zəif fəndə məşq | M | Ekranda bir əsas əməl, altda sabit; bütün rəqəmlər bazadan; girişdən ilk suala bir toxunuş | Hazır (saf məntiq vahid testlərlə; ekranlar saxta serverlə brauzerdə yoxlanıb; E2E işə salınmayıb; telefonda yoxlanmayıb) |
| FR-081 | Test nəticəsi yalnız rənglə verilmir: düz və səhv variant işarə və yazı ilə göstərilir; variant 56 px; toxunuş titrəməsi | M | WCAG 1.4.1; titrəmə yalnız telefonda, olmasa tətbiq dayanmır | Hazır vebdə (brauzerdə yoxlanıb); titrəmə telefonda yoxlanmayıb |
| FR-082 | Fənn otağı iki bölmədə: "Öyrən" (dərslər və konspektlər tətbiqin içində) və "Özünü yoxla"; boş bölmə testə yönləndirir | M | Müəllimə zəng yalnız əlavə dəstəkdir | Hazır (mətn və PDF konspekt); səsli dərs yoxdur |
| FR-051 | İştirakçını çıxarmaq/bloklamaq | M | Host/admin | Hazır (API + UI) |

### Motivasiya

| ID | Tələb | P | Qəbul meyarı | Status |
| --- | --- | --- | --- | --- |
| FR-070 | Şərəf lövhəsi (həftəlik, fənn üzrə) | S | Wilson aşağı sərhədi, min 30 cavab; yalnız razılıq verənlər, qısa ad, ID yoxdur | Hazır (DB + API + UI, E2E) |
| FR-071 | Medallar və ardıcıl günlər | C | Alqoritm | Hazır (core + gündəlik UI; son 100 test əsasında). Dalğa 3-də FR-090/FR-091 ilə əvəz olunur (server statistikası); UI keçidi B-dədir |

### Statistika və nailiyyətlər (Dalğa 3, T7/T8; CONTRACTS-WAVE-3 3, 4)

| ID | Tələb | P | Qəbul meyarı | Status |
| --- | --- | --- | --- | --- |
| FR-090 | Server statistikası: həll olunmuş sual, düz cavab, oxuma vaxtı (server vaxtı, sual başına ≤ 5 dəq), açılmış konspekt, bitmiş test, aktiv gün, cari və ən uzun seriya (Bakı günü, yalnız cavab) | M | Telefon hesablaması əvəz olunur; imtahanda düz sayı yalnız bitəndə; köhnə istifadəçilər geriyə doldurulur | Server hazır (S2: DB testi 20, `profile/get`); UI keçidi B-dədir (progress.ts silinəcək) |
| FR-091 | Nailiyyətlər yalnız real məlumatdan: 50/200/500/1000/2500/5000 sual, 7/30/100 gün seriya, sınaq 80/90/100 % (≥ 20 sual), mövzunun tam bitməsi (≥ 10 sual) | S | Təkrarsız (DB unikal açarı); geriyə doldurulanlar bülletendə görünmür; `session/finish` qazanılanları qaytarır | Server hazır (S2); bülleten S4-də |
| FR-092 | Öz profili: kart, statistika, nailiyyətlər (`profile/get`) | M | `correct_total` yalnız özünə; köhnə seriya göstərilmir | Server hazır (S2, yalnız özü); başqasının profili S3 |

### Bülleten (Dalğa 3, T7; CONTRACTS-WAVE-3 5.3, 5.4)

| ID | Tələb | P | Qəbul meyarı | Status |
| --- | --- | --- | --- | --- |
| FR-105 | Dostların və öz nailiyyətlərinin bülleteni, ən yenidən, sonsuz sürüşmə | M | Yalnız dostlar + özü; `show_in_feed`, moderasiya, `backfill`, blok tətbiq olunur; 20-lik açar dəstli səhifə, gizli hadisə `next`-i açmır | Server hazır (S4: DB testi 24); UI B-dədir |
| FR-106 | "Təbrik et" (like): idempotent, həqiqi say | M | İstənilən vəziyyət, öz hadisəsinə yox, paralel sayğac düzdür, bildiriş birləşir | Server hazır (S4: DB testləri 24, 25) |
| FR-107 | Şərh yazmaq, oxumaq, yalnız özününkünü silmək | M | 1..300, keçid/termin süzgəci, 5/dəq, `clientId` idempotent, başqasınınkı `forbidden`, bloklananın şərhi görünmür. S3–S4 rəyi: idarə/bidi/sıfır enli simvol `bad_chars`, süzgəc NFKC + oxşar hərf skeletində, `clientId` başqa hadisə ilə `bad_clientId` | Server hazır (S4: DB testləri 24, 25; rəy: 29, 30) |
| FR-109 | Şikayət: şərh, hadisə, profil (səbəb, qeyd) | M | Görünməyən hədəf `404`, özünə `self_target`, təkrar yeni sətir yaratmır, dəqiqədə 5, gündə 20; şikayətçi şərhi/hadisəni dərhal görmür; cavab nəticəni açmır | Server hazır (S5: DB testləri 26, 28, vahid); UI B-dədir |
| FR-110 | 3 şikayətlə avtomatik gizlətmə (şərh, hadisə) | M | 3 fərqli hesaba alınan şikayətçi (≥ 72 saat, rədd tarixçəsi < 3); admin qərarından sonra təkrar yox; istifadəçiyə 24 saatda ≤ 3; profil/hesab heç vaxt; paralel şikayətdə hədd bir dəfə | Server hazır (S5: DB testləri 26, 28) |
| FR-111 | Admin moderasiyası (App Store 1.2): siyahı, gizlət/bərpa/rədd, avatar/ad/istifadəçi adı sıfırlama | M | Yalnız admin + `aal2`; eyni hədəfin açıq şikayətləri bağlanır; audit `moderation`; başqa adminin profilinə toxunulmur | Server hazır (S5: DB testi 26, vahid); admin UI bu dalğada yoxdur (əməliyyat qaydası DEPLOYMENT.md) |
| FR-112 | Məlumat ixracı v3 (öz məlumatının tamlığı) | M | + SRS kartları, sual xətası bildirişləri, öz çat mesajları, köhnə istifadəçi adları; hər bölmə ≤ 2000 sətir (ən yenidən), kəsilənlər `truncated`-da; sual mətni və cavab açarı yoxdur, başqasının UUID-si yoxdur | Server hazır (son rəy: DB testi 32) |

### Dostluq, axtarış, blok, bildiriş (Dalğa 3, T8; CONTRACTS-WAVE-3 5.3, 5.4)

| ID | Tələb | P | Qəbul meyarı | Status |
| --- | --- | --- | --- | --- |
| FR-100 | Başqasının profili görünmə matrisi ilə (özü, dost, açıq, qapalı, bloklanan, görünməyən) | M | 5.4-ün hər sətri; qapalıda qısa ad və `null` statistika; görünməyən hər üç halda eyni `404` | Server hazır (S3: DB testi 21); UI B-dədir |
| FR-101 | Dəqiq axtarış: `#nömrə` və ya `@ad` | M | Prefiks yoxdur, 0 və ya 1 kart; `bad_q`; dəqiqədə 10, gündə 200 | Server hazır (S3) |
| FR-102 | İki tərəfli dostluq: sorğu, ləğv, qəbul, rədd, silmə; dostlar, gələn və göndərilən siyahıları | M | Qarşılıqlı sorğu = dostluq; rədddən 30 gün cooldown; ≤ 1000 dost, ≤ 100 cavabsız, gündə 50 sorğu; 50-lik kursorlu siyahı | Server hazır (S3: DB testləri 21, 22) |
| FR-103 | Bloklama və blok siyahısı | M | Blok dostluğu, sorğuları, bildirişləri silir; qarşılıqlı görünmə bağlanır; blokdan çıxmaq dostluğu bərpa etmir | Server hazır (S3; like/şərh təmizliyi S4) |
| FR-104 | Tətbiqdaxili bildirişlər və tab nişanı (`social/summary`) | S | Dostluq sorğusu və qəbulu; alanın ayarı tətbiq olunur; oxunma (hamısı / `upTo`) | Server hazır (S3, S4: like birləşir, şərhdə preview); uzaq push Q6 (sonra) |

### Ayarlar və profil (Dalğa 3, T9; CONTRACTS-WAVE-3)

| ID | Tələb | P | Qəbul meyarı | Status |
| --- | --- | --- | --- | --- |
| FR-095 | Ad (`display_name`) və unikal istifadəçi adı (`@ad`) | M | Ad 2..80, tələbədə rəsmi söz (`karyeram/admin/moderator`) və termin süzgəci; istifadəçi adı 3..20 kiçik latın, rəqəm, `.`/`_`, ən az bir hərf; qadağan siyahı; 14 gündə bir dəyişmə; köhnə ad 30 gün saxlanır; ad dəqiqədə 3, gündə 5 | Server hazır (S1: DB testi 19 + API vahid testləri; rəy düzəlişi DB testi 23: görünməz simvol, oxşar hərf/leet skeleti, qarışıq əlifba `name_mixed_script`, istifadəçi adı cəhdi 10/dəq, 50/gün; razılıq ekranı və qeydiyyat da yoxlanır); UI B-dədir; inteqrasiya işə salınmayıb |
| FR-096 | Avatar: şəkil seçimi, serverdə yoxlama və metadata silinməsi | S | JPEG ≤ 256 KB, 128..1024 px, kvadrata yaxın; EXIF/GPS/XMP/COM serverdə atılır; təsadüfi ad; ictimai ünvan; köhnə fayl silinir; dəqiqədə 2, gündə 10 | Server hazır (vahid testlər; real Storage-də yükləmə işə salınmayıb); UI və native modul (`expo-image-picker`) B/orkestrator |
| FR-097 | Məxfilik: qapalı profil, nailiyyətlərin bülletendə görünməsi | M | Defolt açıq (Q4), mövcud hesablar da; dəyişiklik dərhal | Ayar serverdə hazır (S1); tətbiqi (görünmə matrisi) S3/S4-də |
| FR-098 | Bildiriş ayarları serverdə (like, şərh, dostluq sorğusu, seriya xatırlatması, saat 0..23) | S | Naməlum açar atılır, tip yoxlanır, birləşdirmə | Server hazır (S1); lokal xatırlatma klientdədir (telefonda yoxlanmayıb) |
| FR-099 | Hesab təhlükəsizliyi və parol (H4, ADR 0018) | S | Yeni hesabda parol addımı atlanmır, yarımçıq qalsa həmin yerə qayıdır; server cavab verməsə istifadəçi bloklanmır. Qayda: ≥ 10 simvol, ≤ 72 bayt, latın hərfi + rəqəm, şəxsi məlumat, ardıcıllıq və məşhur parol yox; sızmış parol yoxlaması (`account/password-check`, yalnız heşin 5 simvolu). Dəyişəndə digər sessiyalar bağlanır, məktub gedir. Girişdə 5 yanlış cəhddən sonra artan gözləmə, "Parolu unutmusan?" kodla. `account/security`: parol var/yox, maskalı e-poçt/telefon | Kod hazır; vitest və mock E2E (`password`). İstehsal: Edge və Auth ayarı deploy gözləyir; real Auth ilə inteqrasiya işə salınmayıb |

### Müəllim və admin

| ID | Tələb | P | Qəbul meyarı | Status |
| --- | --- | --- | --- | --- |
| FR-060 | Kod yaratma (toplu), ləğv | M | Yalnız müəllim/admin | Hazır (yaratma, siyahı, ləğv: DB + API + UI, E2E). Qeyd: Q2/H2-dən sonra tələbənin kod yazma ekranı yoxdur; kod yalnız server marşrutu `code/redeem` ilə aktivləşir |
| FR-061 | Sual analizi: tələli, şübhəli açar, asan/çətin | S | Min 30 cavab | Hazır (core + API + müəllim otağı UI, E2E) |
| FR-062 | Sual statusu: qaralama, yoxlama, dərc, köhnəlmiş | M | Tələbə yalnız dərc olunanı görür | Hazır (DB + müəllim otağı UI, E2E) |
| FR-063 | Qiymət və qeyd gündəliyə | S | Dərhal tələbədə görünür | Hazır (tələbə № ilə; DB + API + UI, E2E) |
| FR-065 | Diaqnostika hovuzunun idarəsi (`staff/question/diagnostic`) | S | Yalnız müəllim/admin, yalnız dərc olunmuş sual, fənn başına ≤ 20, audit | Server hazır (DB + API); müəllim otağında UI yoxdur (Dalğa 2-də planlaşdırılmayıb) |
| FR-064 | Admin: istifadəçi dayandırma, audit | M | Hər əməliyyat audit-ə | Hazır (axtarış, dayandırma/bərpa GoTrue qadağası ilə, rol, audit jurnalı, texniki iş/minimum versiya; DB + API + UI, inteqrasiya + E2E) |

## 5. Qeyri-funksional tələblər

| ID | Tələb | Ölçü | Status |
| --- | --- | --- | --- |
| NFR-001 | Platformalar: Android, iOS, veb bir kod bazası | Expo | Qismən (veb build + E2E; native build yoxlanmayıb) |
| NFR-002 | Dil: Azərbaycan (i18n strukturu ilə) | Bütün mətnlər bir yerdə | Hazır (apps/app/src/i18n/az.ts; yalnız konfiqurasiya xətası mətni config.ts-dədir) |
| NFR-003 | Zəif cihaz dəstəyi: 3D söndürülə bilir | 2D rejim | Hazır (defolt 3D, menyudan sadə görünüş və yüngül rejim; WebGL xətasında avtomatik 2D) |
| PERF-001 | API p95 < 400 ms (normal yük) | Yük skripti | Lokal ölçülüb: 50 tələbəyə qədər qarşılanır, 100-də yox (PERFORMANCE.md); istehsalda ölçülməyib |
| PERF-002 | 500 eyni vaxtlı istifadəçi (test və gündəlik) | Yük skripti | Lokal tavan ~140 sorğu/san (100 tələbə tam uğurlu); 500 istehsalda ölçülməlidir |
| PERF-003 | Canlı sinifdə 30–50 iştirakçı | LiveKit SFU | Ölçülməyib |
| SEC-001 | Tələbə sual cədvəlini birbaşa oxuya bilmir | RLS testi | Hazır |
| SEC-002 | Cavab açarı klientə yalnız cavabdan sonra | DB testi | Hazır |
| SEC-003 | Bütün RPC-lər yalnız service_role | DB testi | Hazır |
| SEC-004 | Gündəlik sual limiti, sürət aşkarlama | DB testi | Hazır |
| SEC-005 | LiveKit icazələri yalnız serverdə | Vitest | Hazır |
| SEC-006 | Webhook imzası və təkrar qorunması | Vitest | Hazır |
| SEC-007 | Sirlər repoda yoxdur, CI-də secret scanning | gitleaks | Hazır (gitignore; gitleaks GitHub Actions-da hər push-da işləyir. Yanlış həyəcanlar `.gitleaksignore`-da izahla saxlanır) |
| SEC-009 | Müəllim/admin üçün iki mərhələli qoruma (TOTP) | Supabase Auth MFA, aal2 | Hazır (admin/* məcburi; müəllim üçün qoşubsa və ya admin məcburi edibsə; API + RLS + UI; inteqrasiya + E2E) |
| SEC-010 | Girişsiz marşrutlar yalnız diaqnostika hovuzunu verir; bankın qalanı bağlı qalır | DB testi (RLS + RPC) | Hazır (DB testi 17) |
| SEC-011 | Girişsiz marşrutlarda IP limiti (dəqiqədə 10, gündə 100), sui-istifadədə fail-closed | DB + vahid test | Hazır kodda; istehsalda IP başlığı yoxlanmayıb (R-16) |
| SEC-012 | Avatar faylında metadata (EXIF/GPS/XMP) qalmır; fayl adı istifadəçini göstərmir; bucket siyahısı bağlıdır | Vitest (`jpeg.test.ts`), DB testi 19 | Hazır kodda (şəkil deşifrə olunmur; real Storage-də yoxlanmayıb) |
| SEC-014 | İmtahan ortasında heç bir sayğac cavabın düzlüyünü göstərmir | DB testi 20 | Hazır (S2) |
| SEC-013 | Yeni sosial cədvəllər klientə bağlıdır (RLS, siyasət yox), bütün yeni RPC-lər yalnız service_role | DB testi 19 | Hazır (S1 cədvəlləri) |
| SEC-015 | Sosial cavablarda daxili UUID yoxdur; blok iki istiqamətdə görünməni, axtarışı, sorğunu və bildirişi bağlayır; dostluq yazıları yarışsızdır | DB testləri 21, 22 | Hazır (S3) |
| SEC-017 | Moderasiyadan sui-istifadə: razılaşmış kiçik qrup istifadəçini susdura bilmir (yalnız şərh/hadisə, hesab yaşı, rədd tarixçəsi, admin qərarı, 24 saat həddi); şikayət hədəfin varlığını açmır | DB testləri 26, 28 | Hazır (S5) |
| SEC-018 | Hesab silmə tamlığı: silinən istifadəçiyə istinad edən hər cədvəl silinir və ya anonimləşir (matris DATABASE.md), başqalarının sayğacları/dost sayı/ixracı təmizdir; Storage xətası silməni bloklamır, yetim fayl süpürülür; MFA qoşmuş hesab `aal2` ilə, yeganə admin silinmir | DB testləri 27, 28, vahid | Hazır (S5); GoTrue sessiya silinməsi və real Storage işə salınmayıb |
| SEC-019 | Ad icazə siyahısı (NFKC) və şərh simvol qaydası: görünməz/bidi/oxşar hərflə təqlid və süzgəcdən yan keçmə bağlıdır; blok yarışı və blokla cooldown sıfırlanması yoxdur | DB testləri 23, 29, 30 | Hazır (S3–S4 rəyi) |
| SEC-020 | Silinmiş hesabın şəxsi izi qalmır: istifadəçi haqqında audit mətni `[silinib]`, silinən adminin `detail.by` null, `live_events` identity yox, şikayət qeydi null, istifadəçi adı yalnız server sirri ilə HMAC (30 gün); qalanlar SECURITY.md 4a cədvəlindədir və ümumi sütun skanının icazə siyahısı ilə eynidir; iki admin eyni anda silə bilmir (biri `last_admin`) | DB testləri 32, 33, 27 | Hazır (son rəy) |
| SEC-021 | Təqlid və süzgəc: kiril yazılışlı rəsmi ad (fonetik transliterasiya), söz sərhədində rol sözləri; şərhdə struktur keçid süzgəci (istənilən `host.tld`, nöqtə variantları, "dot/nöqtə") və diakritiksiz/bölünmüş/kiril termin yazılışı | DB testi 31 | Hazır (son rəy); qalıqlar R-30 |
| SEC-016 | Bülletendə IDOR yoxdur (başqasının şərhini silmək, görünməyən hadisəyə like/şərh), sayğaclar paralel yazıda düzdür, səhifələmə gizli hadisəni sızdırmır | DB testləri 24, 25 | Hazır (S4) |
| SEC-008 | Android ekran şəkli qadağası, iOS aşkarlama | expo-screen-capture | Qismən (kod var; native cihazda yoxlanmayıb) |
| PRIV-001 | Minimal məlumat: ad, e-poçt və/və ya telefon | Sxem | Hazır |
| PRIV-002 | Silinmə və ixrac | DB testi | Hazır |
| PRIV-003 | Razılıq versiyaları saxlanılır | DB | Hazır |
| PRIV-004 | Xam IP saxlanmır: limit açarı gündə dəyişən HMAC, 2 gün saxlanır | DB testi (yalnız 64 hex açar qəbul olunur) | Hazır |
| TEST-001 | Alqoritm vahid testləri | Vitest | Hazır |
| TEST-002 | DB/RLS testləri real Postgres-də | psql | Hazır |
| TEST-003 | Lokal Supabase ilə end-to-end API testi | supabase start | Hazır (11 inteqrasiya testi) |
| TEST-004 | Brauzerdə tətbiq E2E (real stek) | Playwright | Hazır (33 addım) |
| TEST-005 | Native cihazlarda E2E | Maestro/Detox | Plan |
| NFR-005 | Köhnə klientin məcburi yenilənməsi və texniki iş rejimi | `app_config`, `x-app-version` | Hazır (DB + API + UI, inteqrasiya testi) |
| NFR-006 | Məlumat saxlama siyasəti (avtomatik təmizləmə) | pg_cron | Hazır (DB testi; istehsalda cron işi yoxlanmalıdır) |
| NFR-004 | Əlçatanlıq: toxunma sahəsi ≥ 44, ARIA rolları və vəziyyətləri, azaldılmış hərəkət | Ekran oxuyucu ilə yoxlama | Qismən (kod; ekran oxuyucu ilə yoxlanmayıb) |

## 6. Kritik ssenarilər və istisnalar

- Tələbə testin ortasında tətbiqi bağlayır: sessiya aktiv qalır, kursor serverdədir, davam edir.
- İkinci telefondan giriş: köhnə cihaz növbəti sorğuda `device_not_active` alır.
- Gündəlik limit doldu: aydın mesaj, sabah davam.
- İnternet kəsildi: cavab göndərilmədisə yenidən göndərilir (idempotent deyil: server növbəni yoxlayır, təkrar cavab `out_of_order` qaytarır və klient növbəti suala keçir).
- Canlı dərsdə host çıxdı: otaq açıq qalır, iştirakçılara bildiriş.
- Webhook təkrar gəldi: hadisə ID-si ilə bir dəfə işlənir.

## 7. Açıq suallar

1. Telefon üçün SMS provayderi və büdcə.
2. Supabase regionu və məlumat qanunu.
3. Yazılan dərslərin saxlanma müddəti.
4. "Accademy" yazılışı (kodda brend adı konfiqurasiyadadır).
