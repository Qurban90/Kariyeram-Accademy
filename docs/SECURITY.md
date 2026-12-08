# Təhlükəsizlik

Versiya 0.1 · 2026-11-04. Bu sənəd heç bir şeyin "100% təhlükəsiz" olduğunu iddia etmir. Hər nəzarət üçün necə yoxlandığı yazılıb; yoxlanmayanlar açıq qeyd olunub.

## Cihaz diaqnostikası (2026-11-16)

Native tətbiq açılış mərhələlərinin adını və tutulmayan JS xətasının mətnini Supabase-ə oxuma sorğusunun süzgəcində göndərir (`src/lib/diag.ts`); bunlar yalnız giriş jurnalında qalır. İstifadəçi ID-si, e-poçt, OTP və token göndərilmir, mətn hərf-rəqəmə qədər təmizlənir və 170 simvolla məhdudlanır. Risk: xəta mətninə təsadüfən məzmun düşə bilər; ona görə suallar və cavablar heç vaxt xəta mətninə yazılmamalıdır.

## Girişsiz diaqnostika hovuzu (Dalğa 2, 2026-12-08, ADR 0011)

Qeydiyyatdan əvvəlki mini səviyyə testi üçün iki girişsiz marşrut var (`public/diagnostic`, `public/diagnostic/answer`). Bu, ADR 0003-ün dar istisnasıdır.

- **Bilərəkdən açıq olan:** yalnız `questions.diagnostic = true` və dərc olunmuş suallar (fənn başına ən çox 20; müəllim/admin `staff/question/diagnostic` ilə seçir, audit). Bu sualların mətni, variantları, düzgün cavabı və izahı faktiki olaraq ictimaidir: hovuza bankdan "qurban verilən" sual kimi baxılmalıdır.
- **Qorunan qalan:** bankın qalanı. `questions` RLS-i dəyişməyib (anon və tələbə `diagnostic` sütununu da oxumur, DB testi 17); hovuzda olmayan, dərc olunmamış və mövcud olmayan sual eyni `404 not_found` qaytarır (ID təxmini ilə bankın varlığı yoxlanmır); `onboarding/complete` yalnız hovuz suallarını qəbul edir və cavabları serverdə yoxlayır (klientin dediyi nəticəyə etibar edilmir).
- **Skreypinq həddi:** hovuzun ölçüsü (fənn × 20) və IP limiti (dəqiqədə 10, gündə 100). Hovuzun hamısını yığmaq mümkündür; məqsəd bankın qalanını qorumaqdır, hovuzu yox.
- **IP və məxfilik:** xam IP bazada və jurnalda saxlanmır. Açar `HMAC-SHA256(RATE_LIMIT_SALT, "gün|mənbə")`-dir: sirr sabitdir və yalnız bu iş üçündür (service_role açarı təkrar işlədilmir; sirr yoxdursa marşrutlar 503 verir), mesajdakı tarix hər UTC günü dəyişir, ona görə günlər arasında eyni IP əlaqələndirilmir. DB yalnız 64 hex açar qəbul edir, sətirlər 2 gündən sonra silinir.
- **IP başlığı və saxtalaşdırma:** `x-forwarded-for`-un soldakı elementlərini klient yazır (proksilər sağa əlavə edir). Mənbə konfiqurasiya ilə seçilən **tək** başlıqdır, başlıqlar arasında keçid (kaskad) yoxdur: `CLIENT_IP_HEADER` verilibsə yalnız o; əks halda `TRUSTED_PROXY_HOPS` = N > 0 olanda yalnız `x-forwarded-for`-un sağdan N-ci elementi (`cf-connecting-ip` tamamilə nəzərə alınmır: platforma onu qoymursa klient yaza bilər və limit açarını özü seçərdi); defoltda yalnız `cf-connecting-ip`. Seçilmiş başlıq yoxdursa, zədəlidirsə və ya qlobal olmayan ünvandırsa sorğu rədd olunur (`503 ip_unavailable`): klient saxta başlıqla mənbəni seçə bilmir, infrastruktur ünvanı (RFC 1918, CGNAT, loopback, link-local, ULA) bütün qonaqları bir açara yığmır. Saxta çoxaddımlı başlıq limit açarını dəyişmir (vahid test). Ortaq açar yoxdur. **`CLIENT_IP_HEADER`-i klientin özü yaza bildiyi başlığa yönəltmək limiti tamamilə söndürür** (hər sorğu yeni açar). Supabase Edge-də hansı başlığın gəldiyi rəsmi sənəddə yoxdur (R-16).
- **IPv6:** açar ünvana yox, **/64** şəbəkəsinə bağlıdır (bir abunəçi adətən bütöv /64 alır; ünvan-ünvan saymaq limiti sonsuz yan keçməyə imkan verərdi). Kanonik forma: sıxılmış/böyük hərfli yazılış eyni açardır, IPv4-mapped IPv6 IPv4 sayılır.
- **Cədvəlin böyüməsi:** mənbə başına gündə bir sətir və gündə ən çox 20 000 yeni mənbə; bir mənbənin paralel ilk sorğuları həddi bir dəfə sayır (DB testi 18). Hədd dolanda yeni mənbələr `429` alır, köhnələr davam edir; bu, server jurnalında `rate_capacity` (izolyatda gündə bir dəfə) və admin audit jurnalında `public_rate_capacity` (gündə bir qeyd) kimi görünür. Görünəndə nə etmək: DEPLOYMENT.md, Dalğa 2, addım 3.

## 1. Qorunan aktivlər

| Aktiv | Niyə dəyərlidir |
| --- | --- |
| Sual bankı (sual, variant, cavab açarı, izahlar) | Şirkətin əsas intellektual mülkiyyəti; sızsa biznes dəyəri düşür |
| Şəxsi məlumat (ad, telefon, e-poçt, test tarixçəsi) | Qanuni öhdəlik, etibar |
| Abunə kodları | Birbaşa gəlir |
| Canlı dərs (görüntü, səs, chat) | Ödənişli məzmun və iştirakçıların məxfiliyi |
| `service_role` açarı, LiveKit API sirri, SMS provayder tokeni | Bütün sistemə tam giriş |

## 2. Etibar sərhədləri

1. Tətbiq (etibarsız: istifadəçi istənilən sorğunu göndərə bilər).
2. Edge API (etibarlı: JWT-ni GoTrue-da yoxlayır, istifadəçi ID-sini tokendən götürür).
3. Postgres (etibarlı: RLS + yalnız `service_role` icra edə bilən RPC-lər).
4. LiveKit (etibarlı: yalnız serverin imzaladığı tokenlərə inanır).

## 3. STRIDE

| Təhdid | Ssenari | Nəzarət | Yoxlama |
| --- | --- | --- | --- |
| **S**poofing | Başqasının adından sorğu | JWT GoTrue `/auth/v1/user` ilə yoxlanır; istifadəçi ID-si gövdədən götürülmür | Vitest (IDOR testi), inteqrasiya (401) |
| S | Saxta LiveKit tokeni | Token yalnız serverdə HS256 ilə imzalanır | İnteqrasiya: saxta token real LiveKit-də rədd olunur |
| S | Saxta webhook | JWT imzası, gövdənin sha256-sı, 300 san. təzəlik | Vitest |
| S | OTP-ni təxmin etmək | GoTrue rate limit, 6 rəqəm, müddət | GoTrue-nun öz nəzarəti; bizdə yük testi edilməyib |
| **T**ampering | Cavabı dəyişmək, başqa suala cavab | `submit_answer` növbəni və sualın görülməsini yoxlayır; cavab serverdə hesablanır | DB testləri |
| T | Öz rolunu metadata ilə qaldırmaq | `canUpdateOwnMetadata=false`; rol DB-də | Vitest |
| T | Variant sırasını əzbərləmək | Hər sessiyada `_perm` ilə qarışdırma | DB testi |
| **R**epudiation | "Mən etməmişəm" | `audit_events`: cihaz dəyişimi, kod səhvi, dayandırma, ban, silinmə, ekran şəkli siqnalı | DB testləri |
| **I**nformation disclosure | Sual bankını birbaşa oxumaq | `questions` üçün tələbə RLS siyasəti yoxdur; RPC-lər `authenticated` üçün bağlıdır | İnteqrasiya: REST `[]` qaytarır, birbaşa RPC rədd olunur |
| I | Cavab açarı sualla gəlir | `next_question` açarı qaytarmır; E2E səhifədə `answer_index` axtarır | DB + E2E |
| I | İmtahanda nəticəni əvvəlcədən görmək | İmtahanda `submit_answer` yalnız `accepted` qaytarır | DB testi |
| I | Bankı skreypinq (avtomat) | Gündəlik limit (Bakı günü), sürət medianı < 1.5 san → 1 saat dayandırma, bir aktiv sessiya, tək cihaz | DB testləri |
| I | Ekran şəkli ilə sızma | Android: FLAG_SECURE; iOS: aşkarlanma + audit; su nişanı (`student_no`) nəticə baxışında və konspektdə. **İstisna (D-02, 2026-12-07):** aktiv test ekranında su nişanı yoxdur. Vebdə ekran qoruması və aşkarlanma yoxdur (R-09) | **Native cihazda yoxlanmayıb** (yalnız kod) |
| I | Ödənişli konspekti abunəsiz oxumaq | Gövdə klientə bağlı cədvəldə; `library_open` icazə yoxlayır; PDF şəxsi bucket-də, yalnız 5 dəq imzalı URL | DB + E2E (imzasız URL rədd) |
| T | Yükləmə yolu ilə başqa fayla yazmaq | Yolu server (müəllim otağı) və ya toplu idxal aləti (`scripts/import-library.mts`, yalnız sahibin Supabase CLI girişi ilə) yaradır; hər iki halda `staff_library_add` `<fənn>/<uuid>.pdf` formatını tələb edir | DB testi (09, 16) |
| I | Başqasının chat/iştirakçı məlumatı | RLS: yalnız iştirakçı və host | İnteqrasiya + E2E (Realtime) |
| I | Sirlərin repoya düşməsi | `.env*` gitignore, CI-də gitleaks | gitleaks GitHub Actions-da hər push-da işləyir (2026-11-12: tapılan yeganə hal RFC 6238 açıq test açarıdır, `.gitleaksignore`-da) |
| **D**enial of service | Böyük gövdə | 64 KB limit | Kod |
| D | Chat spam | 10 saniyədə 5 mesaj, 500 simvol | DB testi |
| D | Boş test sessiyaları ilə DB-ni doldurmaq | Saatda ən çox 60 sessiya | DB testi |
| D | PDF açılışı ilə server CPU-sunu yormaq (hər açılışda su nişanı) | Tələbəyə gündə 200 açılış, fayl ≤ 15 MB | DB testi |
| I | Konspekt PDF-inin imzalı keçidlə ötürülməsi | Keçid yoxdur: fayl yalnız Edge-dən, su nişanı ilə | E2E (storage sorğusu olmadığı yoxlanır) |
| D | Kod brute-force | Saatda 10 yanlış cəhd | DB testi |
| D | API-yə kütləvi sorğu | Supabase platforma limitləri; girişli marşrutlarda ayrıca IP rate limit **yoxdur** (istifadəçi üzrə limitlər var) | Risk R-06 |
| D | Girişsiz `public/*` marşrutlarına kütləvi sorğu | IP üzrə dəqiqədə 10, gündə 100 (rədd olunan da sayılır, fail-closed); gövdə ≤ 4 KB; limit funksiyası xəta versə fail-open + jurnal | DB testi 17, vitest, inteqrasiya (işə salınmayıb) |
| I | Girişsiz marşrutla bankın qalanını oxumaq | Yalnız `diagnostic` + dərc olunmuş sual; başqa ID eyni `404`; `questions` RLS dəyişməyib | DB testi 17 |
| T | Onboarding-də saxta səviyyə nəticəsi | Server cavabları özü yoxlayır; yalnız hovuz sualları, ≤ 10, təkrarsız; idempotent (ilk yazılan qalır) | DB testi 17, vitest |
| E | Tələbə hovuzu dəyişir | `staff_set_question_diagnostic` yalnız müəllim/admin, MFA qaydası, audit | DB testi 17 |
| **E**levation of privilege | Tələbə canlı dərs yaradır, söz götürür | `live_create_session`, `live_set_role` yalnız host/admin; NULL sahib boşluğu bağlanıb | DB testləri |
| E | Köməkçi host başqasını köməkçi edir | Yalnız əsas host | DB testi |
| E | Müəllim cavab açarını REST ilə iz qoymadan dəyişir | Müəllimə `questions` yalnız oxumaq üçün açıqdır; status dəyişikliyi audit ilə RPC-dən | DB testi |
| T | İmtahan vaxtı bitəndən sonra cavab | `submit_answer` vaxtı yoxlayır (+5 san.), sessiyanı bağlayır | DB testi |
| E | Müəllim başqasının məkanında dərs yaradır | Məkan sahibi və ya admin | DB testi |
| S | Oğurlanmış OTP/sessiya ilə müəllim və ya admin kimi işləmək | TOTP MFA: admin/* həmişə aal2, MFA qoşmuş müəllimin staff/* və sual bankı (RLS, məhdudlaşdırıcı siyasət) aal2 | İnteqrasiya (real GoTrue) + E2E + DB testi |
| E | Ələ keçirilmiş admin digər adminləri bloklayır və ya özünə admin yaradır | Admin özünə və başqa adminə toxuna bilmir; admin rolu API ilə verilmir (yalnız DB sahibi) | DB testi |
| E | Dayandırılmış müəllim kod yaradır, sual dərc edir | `is_staff` dayandırılmışı istisna edir | DB testi |
| S | Dayandırılmış istifadəçi köhnə tokenlə davam edir | GoTrue qadağası: köhnə access token dərhal 401, refresh və yeni giriş bloklanır (`user_banned`) | İnteqrasiya testi (real GoTrue) |
| I | Admin axtarışı ilə əlaqə məlumatlarının toplu çıxarılması | Maskalı e-poçt/telefon, ən çox 20 nəticə, LIKE simvolları qaçırılır | DB testi |
| R | Admin əməliyyatı inkar olunur | Hər admin əməliyyatı audit-də, `detail.by` ilə | DB testi |
| D | Köhnə klient yeni API ilə səhv işləyir | `x-app-version` + `app_config.min_version` → `426 upgrade_required` | İnteqrasiya testi |
| I | Avatar ilə EXIF/GPS (yer, kamera, vaxt), XMP, miniatür sızması (Dalğa 3) | Server faylı seqment ağ siyahısı ilə yenidən yığır: APP0–APP15 və COM atılır, təmiz JFIF yazılır, EOI-dan sonra bayt rədd (`packages/core/src/jpeg.ts`); fayl adı təsadüfi `a/<uuid>.jpg`, istifadəçi ID-si yoxdur; `storage.objects` siyahısı bağlıdır | Vitest (`jpeg.test.ts`, `settings.test.ts`); şəkil deşifrə olunmur: entropiya məlumatında gizlədilmiş bayt aşkarlanmır (qalan risk) |
| D | Avatar yükləmə ilə Storage-i doldurmaq | Gövdə ≤ 400 KB yalnız bu marşrutda, fayl ≤ 256 KB (Edge + bucket həddi), dəqiqədə 2 / gündə 10 (`_user_rate`); rədd olunan yükləmənin faylı dərhal silinir | Vitest, DB testi 19. Limit RPC-də yükləmədən SONRA yoxlanır: limitdəki istifadəçinin hər cəhdi bir yükləmə + silmədir (qalan risk, kiçik) |
| S | Təqlid: "admin", "karyeram" istifadəçi adı və ya adı, başqasının köhnə adını tutmaq | Qadağan siyahı və alt sətirlər; rəy düzəlişindən (`20261209000004`) sonra "skelet" müqayisəsi: kiril/yunan oxşar hərflər latına, Azərbaycan hərfləri əsas latına, leet (0/1/3/4/5), `rn` → `m`, durğu/boşluq ayırıcı (≤ 3 hərflik hissələr birləşir), rol sözləri (`admin`, `moderator`, `support`, `dəstək`, `teacher`, `müəllim`, `staff`, `official`, `karyeram`, `kariyeram`, `accademy`); adda görünməz/idarə simvolları (Cc, Cf, bidi, şəxsi istifadə) və latın + kiril/yunan qarışığı rədd; eyni yoxlama razılıq ekranında və qeydiyyatda (user_metadata); istifadəçi adı cəhdi limiti (oracle); `moderation_terms`, 30 günlük `username_holds`, server `role` nişanı | DB testləri 19, 23. Qalan: oxşarlıq siyahısı kiçikdir (bütün Unicode "confusables" deyil); Unicode-da təyin olunmamış kod nöqtələri ayrıca yoxlanmır; durğu ilə 4+ hərflik hissələrə bölünmüş söz (`Kary.eram`) tutulmur; `rəsmi` yalnız dəqiq istifadəçi adı kimi qadağandır (Rəsmiyyə adı) |
| E | Oğurlanmış sessiya ilə parol qoyub hesabı tutmaq (H4) | Klient parolu yalnız `reauthenticate()` nonce-u ilə dəyişir. Təkrar təsdiq ayarı lokal `config.toml`-da (`[auth.email] secure_password_change = true`) və istehsalda deploy skriptində (`auth-config.mjs`: `security_update_password_require_reauthentication: true`, 2026-12-08 commit `b7ce546`) qurulub; istehsalda yalnız növbəti `deploy-backend` qaçışından sonra qüvvəyə minir. Server tərəfində GoTrue e-poçt kodunu yalnız 24 saatdan köhnə sessiyadan tələb edir. Müəllim və admin üçün `aal2` (TOTP) dəyişmir | **Qalan risk R-20:** rəsmi sənədə görə nonce yalnız sessiyası 24 saatdan köhnə istifadəçidən tələb olunur; təzə oğurlanmış sessiya `updateUser({password})`-u nonce-suz çağıra bilər. İnteqrasiyada yoxlanmayıb |
| S | Parol brute-force | GoTrue `sign_in_sign_ups` (5 dəq-də 30/IP), min 8, hərf + rəqəm | GoTrue-nun nəzarəti; HIBP (sızmış parol) Pro plandadır, yoxdur |
| I | İmtahan ortasında profil sayğacından (`correct_total`) cavabın düzlüyünü bilmək | İmtahanda `correct_total` cavab anında artmır, yalnız `finish_session`-da (atılmış imtahanın düzləri heç sayılmır); `answered_total` düzlüyü göstərmir; `profile/get` başqasına `correct_total` vermir | DB testi 20 (20 cavab ərzində və sonuncu cavabdan sonra dəyişmir, bitəndə +18) |
| T | Statistikanı və nailiyyəti şişirtmək (təkrar göndəriş, paralel sessiya) | Sayğaclar yalnız serverdə, cavab qəbul olunanda; təkrar göndəriş `out_of_order` ilə daha əvvəl qayıdır; `feed_events` unikal açarı; klient yaza bilmir | DB testi 20 |
| T | Klient profilini birbaşa dəyişir (istifadəçi adı, məxfilik) | `profiles` üçün UPDATE siyasəti yoxdur; yazı yalnız `settings_*` RPC-ləri ilə; check-lər DB-də | DB testi 19 (authenticated rolu ilə UPDATE 0 sətir) |
| I | Ardıcıl `student_no` ilə kartları və münasibətləri yığmaq (enumerasiya, S3) | Dəqiq axtarış (prefiks yox), görünməyən/olmayan eyni cavab (`not_found` / `result: null`); nömrə ilə hədəf həll edən bütün marşrutlar (`profile/get`, `friend/request/cancel/remove`) bir limitdə (dəqiqədə 20, gündə 500), axtarış 10/200, blok 10/50 | DB testi 21 (limitlər, eyni cavab) |
| I | Qapalı profildən sızma (say, dost siyahısı, axtarış, bildiriş, tab nişanı) | Qapalıda `stats/milestones/friends_count = null`, qısa ad; dost siyahısı yalnız özünə; axtarış qısa adlı kart; bildiriş kartı canlı `_card` ilə; `social/summary` yalnız öz sayları | DB testi 21 (matris, mətn yoxlaması) |
| I | Daxili UUID-in klientə düşməsi (IDOR hazırlığı) | Bütün sosial RPC-lər yalnız `no` qəbul edir və qaytarır | DB testi 21 (bütün cavablarda profil ID-si axtarılır) |
| S | Başqasına saxta bildiriş yazmaq | `notifications` klientə bağlıdır; yalnız `_notify` (service_role), aktor tokendən, blok və alanın ayarı yoxlanır | DB testi 21 |
| T | Dostluq sorğusunun vəziyyət maşınını yarışla pozmaq (iki sətir, qəbul olunmuş ləğv) | Cütə bir sətir (PK + `user_a < user_b`), cüt kilidi altında ardıcıl yazı | DB testi 22 (paralel sessiyalar) |
| D | Bloklanmış istifadəçinin sorğu/bildirişlə təqibi | Blok sorğu, dostluq və bildirişləri silir; bloklayana sorğu `not_found`; rədddən 30 gün `request_cooldown`; cavabsız ≤ 100, gündə 50 | DB testi 21, 22 |
| T | IDOR: başqasının şərhini silmək, görünməyən hadisəyə like/şərh (dost olmayan, gizli, `show_in_feed = false`, bloklayan, təxmin edilmiş id) | Aktor tokendən; silmə yalnız `user_id = p_user` (`forbidden`); hər yazı və oxuda `_can_see_event`, görünməyən → eyni `not_found`; görünmə yoxlamasından əvvəl limit | DB testi 24 |
| T | Paralel like/unlike və şərhlə sayğacı pozmaq | Sayğac yalnız trigger-lə, hadisə sətrinin kilidi altında; like cavabı həqiqi say; `clientId` unikal | DB testi 25 (paralel sessiyalar) |
| I | Bülleten səhifələməsi ilə gizli hadisənin varlığını bilmək (`next`/kursor) | `next` yalnız növbəti görünən hadisədən; gizli hadisə id-si ilə kursor boş səhifə verir | DB testi 24 |
| D | Şərh/like seli, şərhdə keçid və təhqir | Şərh 5/dəq, 200/gün; like 60/1000; keçid və termin süzgəci; blok qarşılıqlı like/şərhləri silir | DB testi 24 |

## 4. Risk reyestri

| ID | Risk | Ehtimal | Təsir | Səviyyə | Plan |
| --- | --- | --- | --- | --- | --- |
| R-01 | Sual bankı başqa telefonla ekrandan çəkilərək köçürülür | Yüksək | Yüksək | **Kritik** | Tam qarşısı alınmır. Su nişanı mənbəni göstərir, limitlər həcmi azaldır, müqavilədə cərimə bəndi (hüquqi). **Dəyişiklik (2026-12-07, sahibin qərarı, D-02):** aktiv test ekranında (`app/test/[session].tsx`) su nişanı artıq göstərilmir; nəticə baxışında və konspekt ekranında qalır, ekran qoruması (`expo-screen-capture`) dəyişmir. Nəticə: sual ekranının şəklində tələbə nömrəsi olmur, sızan şəklin mənbəyini nömrə ilə tapmaq mümkün deyil |
| R-02 | Hüquqi mətnlər (şərtlər, məxfilik) hələ yazılmayıb, amma razılıq toplanır | Yüksək | Yüksək | **Kritik** | İstehsala çıxmazdan əvvəl hüquqşünas mətnləri yazmalı, versiya `legal_documents`-ə əlavə olunmalı. Bu, buraxılış bloklayıcısıdır |
| R-03 | Məlumatın saxlanma yeri qanuna uyğun deyil | Orta | Yüksək | **Yüksək** | Hüquqi rəy; Supabase regionu buna görə seçiləcək |
| R-04 | Native build-lər (iOS/Android) heç vaxt işə salınmayıb | Yüksək | Yüksək | **Yüksək** | EAS development build, real cihazda yoxlama (ekran qoruması, LiveKit, SecureStore) |
| R-05 | SMS provayderi qoşulmayıb, SMS dəyəri və çatdırılma | Orta | Yüksək | **Yüksək** | Provayder seçimi (müdir), sınaq, e-poçt alternativ kimi qalır |
| R-06 | Girişli marşrutlarda IP səviyyəsində rate limit yoxdur (girişsiz `public/*`-da var, 2026-12-08) | Orta | Orta | Orta | Supabase/edge limitləri ölçülməli, lazım olsa WAF |
| R-07 | Yük testi yalnız lokal edilib (PERF-001..003, bax PERFORMANCE.md) | Yüksək | Orta | Orta | k6 skriptləri, LiveKit Cloud yük testi |
| R-08 | ~~`APP_ORIGINS` boşdursa CORS `*`~~ | Orta | Aşağı | **Bağlanıb (2026-11-20)** | `APP_ORIGINS` təyin olunmayıbsa `Access-Control-Allow-Origin` başlığı heç göndərilmir (native tətbiq CORS istəmir); naməlum origin də cavabsız qalır. Veb üçün istehsalda `APP_ORIGINS` təyin edilməlidir (DEPLOYMENT.md) |
| R-09 | Vebdə aktiv test ekranında nə ekran qoruması, nə su nişanı var | Yüksək | Yüksək | **Kritik** | Vebdə ekran qoruması texniki olaraq mümkün deyil və ekran şəkli aşkarlanmır (`ScreenGuard` vebdə işləmir, audit-ə siqnal getmir). 2026-12-07-dən (D-02, sahibin qərarı) aktiv test ekranında su nişanı da yoxdur: vebdə sualın ekran şəkli həm asandır, həm də anonimdir. **Səviyyə Orta → Kritik (2026-12-07):** təsir Orta → Yüksək, çünki su nişanı sızan şəklin mənbəyini göstərən yeganə vasitə idi; aktiv (sual bankı) və təhdid R-01 ilə eynidir, vebdə isə çəkmək ondan da asandır. Vebdə qalan tədbirlər həcmi azaldır, şəkli və mənbəni yox: sual serverdən bir-bir gəlir, cavab açarı yalnız cavabdan sonra (ADR-0003); gündəlik sual limiti (defolt 400); sürət yoxlaması (median < 1.5 san → 1 saat dayandırma), bir aktiv sessiya, tək cihaz; audit və `question_views` (kim hansı sualı nə vaxt görüb, 35 gün). **Sahibin qərarı gözlənilir:** su nişanını yalnız vebdə test ekranında saxlamaq, testi vebdə bağlamaq və ya riski qəbul etmək |
| R-10 | Asılılıq zəiflikləri (npm) | Orta | Orta | Orta | 2026-11-04 `npm audit --omit=dev`: 6 orta (glob/minimatch, Expo build alətlərində, işləyən tətbiqdə deyil). Avtomatik düzəliş Expo-nu köhnə versiyaya endirir, ona görə Expo yeniləmələri izlənir. Dependabot (plan) |
| R-12 | Vebdə sessiya tokeni `localStorage`-dadır (XSS olarsa oğurlana bilər) | Aşağı | Yüksək | Orta | Üçüncü tərəf skript yoxdur; istehsalda CSP başlığı; native-də SecureStore |
| R-13 | PDF konspekt endirilib yayıla bilər | Orta | Orta | Aşağı | **Azaldılıb (2026-11-04):** fayla birbaşa ünvan verilmir; server hər açılışda hər səhifəyə və metadataya tələbə nömrəsi və tarixi yazır (sızan nüsxənin mənbəyi görünür). Qalan risk: su nişanını PDF redaktoru ilə silmək mümkündür (gizli, görünməz nişan — plan) |
| R-11 | Müəllim/admin hesabının ələ keçirilməsi | Aşağı | Yüksək | Aşağı | **Azaldılıb (2026-11-04, gücləndirilib 2026-11-20):** TOTP MFA. `admin/*` həmişə aal2; `staff_mfa_required` **defolt açıqdır** və konfiqurasiya oxunmasa belə fail-closed (true) qalır — bütün müəllimlərin `staff/*` marşrutları və sual bankının birbaşa oxunması (RLS) aal2 tələb edir; yalnız admin söndürə bilər. Admin digər adminlərə toxuna bilmir, hər əməliyyat audit-dədir. Qalan: bərpa kodları yoxdur (telefon itərsə admin faktoru DB-dən silməlidir) |
| R-15 | Diaqnostika hovuzu ictimaidir (girişsiz oxunur, cavabı və izahı ilə) | Yüksək | Aşağı | Orta | Bilərəkdən qəbul olunub (ADR 0011). Hovuz kiçik saxlanır (fənn başına ≤ 20), sualları müəllim seçir; hovuza bankın ən dəyərli sualları qoyulmur. Sızan hovuz sualı dövriyyədən çıxarılıb yenisi ilə əvəzlənə bilər |
| R-16 | Girişsiz marşrutlarda IP-nin gəldiyi başlıq Supabase-də rəsmi sənədlə təsdiqlənməyib | Orta | Orta | Orta | Kod yalnız qlobal ünvanı qəbul edir və konfiqurasiya ilə seçilən TƏK başlığı oxuyur (`CLIENT_IP_HEADER`; yoxdursa `TRUSTED_PROXY_HOPS` > 0 olanda yalnız `x-forwarded-for`-un sağdan N-ci elementi, `cf-connecting-ip` nəzərə alınmır; defoltda yalnız `cf-connecting-ip`); kaskad yoxdur; zədəli/xüsusi/olmayan dəyər 503 verir; `x-forwarded-for` rejimində `client_ip_source`, IP tapılmayanda `client_ip_missing` gündə bir dəfə jurnala yazılır. Qalan risk: platforma `cf-connecting-ip`-ni klientdən gələn kimi ötürürsə, limit onu dəyişməklə yan keçilər, seçilmiş qlobal IP isə (məs. məktəbin NAT-ı) bloklana bilər. Deploydan əvvəlki saxtalaşdırma testi: DEPLOYMENT.md, Dalğa 2, addım 3 |
| R-17 | Ortaq IP (mobil operator CGNAT-ın xarici ünvanı, universitet şəbəkəsi) və ya ortaq IPv6 /64 arxasındakı qonaqlar gündəlik 100 limitini birlikdə doldurur; gündəlik 20 000 yeni mənbə həddi dolanda bütün yeni qonaqlar günün sonuna qədər rədd olunur | Orta | Aşağı | Aşağı | Limit yalnız qeydiyyatdan əvvəlki testə aiddir: test atlanıb qeydiyyata keçmək olur (klient `rate_limited`-də testi ötürür və cavab yoxlamasını avtomatik təkrar etmir). Hədd dolması jurnalda (`rate_capacity`) və audit-də (`public_rate_capacity`) görünür; lazım olsa `p_max_keys` və limitlər `public_rate_take` parametrlərində dəyişdirilir (yeni migrasiya) |
| R-18 | Ardıcıl `student_no` ilə istifadəçi kartlarının yığılması (enumerasiya; kontraktda "R-15", nömrə məşğul olduğu üçün R-18) | Orta | Aşağı | Orta | S3-dən qüvvədədir: dəqiq axtarış (prefiks yox), `profile/get` başqası üçün dəqiqədə 20 / gündə 500, axtarış 10 / 200; blok və yoxluq eyni cavab. Pulsuz hesabla gündə 500 kart; kart Q4 üzrə ictimaidir |
| R-19 | Uyğunsuz avatar şəkli (kontraktda "R-16", nömrə məşğul olduğu üçün R-19) | Orta | Orta | Orta | Avtomatik məzmun yoxlaması yoxdur; şikayət (S5) → admin `clear_avatar`. Ünvanı bilən faylı dəyişənə qədər aça bilər; avatar dəyişəndə və hesab silinəndə köhnə fayl silinir (silmə uğursuz olsa yalnız jurnal: yetim fayl qala bilər) |
| R-20 | Təzə (< 24 saat) oğurlanmış sessiya ilə reauthentication nonce-u olmadan parol qoymaq (H4, ADR 0012) | Aşağı | Yüksək | Orta | Klient həmişə nonce tələb edir, amma server qaydası yalnız 24 saatdan köhnə sessiyaya tətbiq olunur (Supabase sənədi). Parol OTP-ni əvəz etmir: hesab sahibi OTP ilə girib parolu dəyişə bilər; "bütün cihazlardan çıx" sessiyaları ləğv edir. Variant: `security_update_password_require_current_password` (parolu olmayan istifadəçidə davranışı yoxlanmayıb) |
| R-21 | Blok statusunun dolayı bilinməsi: bloklanan istifadəçi bloklayanın kartını görməsə də, eyni nömrə əvvəl görünüb sonra `not_found` olursa bloklandığını təxmin edə bilər | Orta | Aşağı | Aşağı | Bilərəkdən qəbul olunub (kontrakt 5.4): "yoxdur", "razılıq verməyib" və "bloklayıb" eyni cavabdır; bloklananın blok cəhdi də `not_found`-dur. Tam gizlətmə mümkün deyil |
| R-22 | Rədd olunan sorğunun göndərəni 30 gün ərzində `request_cooldown` alaraq rədd edildiyini bilir | Yüksək | Aşağı | Aşağı | Kontraktın seçimi (təcavüzə qarşı); alternativ (göndərənə `outgoing` göstərmək) sorğu siyahısını yalançı edərdi |
| R-23 | Avatar JPEG-inin cədvəl seqmentləri (DQT/DHT/DRI) və skan baytları struktur yoxlanmadan köçürülür: xüsusi qurulmuş fayl başqa istifadəçilərin telefonundakı şəkil dekoderinə yönəlmiş pozuq cədvəl və ya əlavə məlumat daşıya bilər | Aşağı | Orta | Orta | Qəbul olunmuş qalıq risk (rəy, 2026-12-08). EXIF/GPS/XMP/COM silinməsi dürüst fayllar üçün işləyir (`jpeg.test.ts`); EOI-dən sonrakı baytlar rədd olunur. Növbəti addım (izləmə): cədvəllərin struktur yoxlaması (DQT 64/128 bayt, DHT say cəmi ≤ 256) və ya serverdə yenidən kodlaşdırma (təmiz JS kodek; Edge CPU dəyəri ölçülməli) |
| R-24 | Like bildirişinin `count`-u like/unlike/like təkrarı ilə şişə bilər (eyni istifadəçinin təkrar like-ı oxunmamış bildirişdə yenidən sayılır) | Orta | Aşağı | Aşağı | Like limiti (60/dəq) ilə məhduddur; sayğac (`like_count`) düzdür, yalnız bildiriş mətnindəki say təxminidir |
| R-14 | Dayandırılmış istifadəçi PostgREST ilə öz məlumatını oxumağa davam edir (JWT yerli yoxlanır, ≤ 1 saat) | Orta | Aşağı | Aşağı | Yazma əməliyyatlarının hamısı Edge API-dən keçir və dərhal bağlanır; yalnız öz məlumatı oxunur |

## 5. Sirlər

| Sir | Harada | Kim görür |
| --- | --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge Function mühiti (Supabase avtomatik verir) | Yalnız server |
| Variant permutasiya sirri | DB: `private.perm_secret` (sxemə heç bir klient rolunun icazəsi yoxdur; yalnız `_perm` SECURITY DEFINER oxuyur) | Yalnız server |
| `LIVEKIT_API_KEY/SECRET` | `supabase secrets set` | Yalnız server |
| SMS provayder tokeni | Supabase Auth ayarları | Yalnız Supabase |
| `CLIENT_IP_HEADER`, `TRUSTED_PROXY_HOPS` (sir deyil, konfiqurasiya) | `supabase secrets set` | Yalnız server; yanlış dəyər limiti söndürə bilər (DEPLOYMENT.md) |
| `RATE_LIMIT_SALT` (**məcburi**, ≥ 32 simvol) | `supabase secrets set` (DEPLOYMENT.md, Dalğa 2); yoxdursa `public/*` 503 verir, başqa açara keçid yoxdur | Yalnız server |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Tətbiq paketi | **İctimai** (sir deyil, RLS qoruyur) |

Repoda heç bir real sir yoxdur. Lokal test açarları (`devkey/secret`, Supabase lokal açarları) yalnız lokal stek üçündür.

## 6. Hadisəyə reaksiya (qısa)

1. Sızma şübhəsi: `audit_events`-də `client_screenshot`, `suspended_pace`, `device_replaced` axtar. Su nişanındakı nömrə ilə tələbəni tapmaq yalnız nəticə baxışı və konspekt ekranlarının şəkillərində mümkündür; aktiv test ekranında su nişanı yoxdur (D-02). Belə şəkildə namizədləri `question_views`-dan (həmin sualı kim, nə vaxt görüb; 35 gün saxlanır) daralt.
2. Sir sızıbsa: dərhal rotasiya (Supabase panel, LiveKit panel), sonra `supabase secrets set`, funksiyaları yenidən deploy.
3. Hesab bloklama: **Admin otağı → İstifadəçilər → Dayandır** (səbəb məcburidir, audit-ə yazılır; GoTrue qadağası ilə dərhal qüvvəyə minir). Canlı dərsdə `live/ban`.
4. Kütləvi problem (məs. məlumat sızması, səhv buraxılış): **Admin otağı → Tətbiq → Texniki iş rejimi** bütün API-ni bağlayır (ixrac/silmə istisna); köhnə tətbiq versiyası üçün minimum versiyanı qaldırın.
