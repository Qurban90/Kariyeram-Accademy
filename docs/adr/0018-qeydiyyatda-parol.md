# ADR 0018: Qeydiyyatda parol addımı və parol siyasəti

Status: Qəbul edildi · 2026-12-22 (ADR 0012-ni tamamlayır: "parol yalnız Ayarlarda, istəyə bağlı" bəndi dəyişir, qalanı qüvvədədir)

## Kontekst
Girişdə "Parolla giriş" düyməsi var, amma tətbiq qeydiyyatda parol qoydurmurdu: Ayarlarda özü qoymayan istifadəçi üçün bu düymə işləmirdi. Parol siyasəti də zəif idi (8 simvol, sızmış parol yoxlaması yox).

## Qərar
**Nə vaxt soruşulur** (`passwordGate.ts`, Gate `app/_layout.tsx`)
- Yeni hesab: OTP → razılıq → **parol (atlanmır)** → Əsas. Razılıqdan əvvəl cihazda hesab ID-si ilə `pending` yazılır, tətbiq bağlansa da addım qalır. Qeyd itsə (başqa telefon) server "parol yoxdur" deyəndə `created_at` ≥ 2026-12-22 olan hesabda addım yenə məcburidir.
- Köhnə hesab: eyni ekran "Sonra" ilə (7 gün, cihazda).
- Parolun var/yox olması yalnız serverdəndir (`account/security`), arxa planda, işə salmada ən çox bir dəfə. "Var" cavabı cihazda saxlanır, çıxışda silinir. Cavab yoxdursa **istifadəçi bloklanmır**; məcburi addımda da şəbəkə və ya server xətasında "İndilik davam et" çıxır.
- Gec gələn cavab başlanmış testi kəsmir: addım yalnız tablarda açılır.
- "Parolu unutmusan?": kodla giriş, sonra həmin ekran.

Bu, UX qaydasıdır, icazə həddi deyil: birbaşa API ilə parolsuz hesab işlədilə bilər və bu, əvvəlki OTP modelindən zəif deyil.

**Qayda** (`passwordPolicy.ts`): ≥ 10 simvol, ≤ 72 bayt, ASCII hərf + rəqəm (server də bunları yoxlayır); ad, e-poçtun yerli hissəsi, telefon, "karyeram", ardıcıl və təkrar simvollar, məşhur parollar yalnız klientdə. Qayda girişdə işləmir: köhnə 8 simvolluq parol keçərlidir.

**Sızmış parol** (`passwordBreach.ts`, `account/password-check`): Supabase-in öz HIBP yoxlaması Pro plandadır. SHA-1 cihazda hesablanır, serverə 5 simvol gedir, server HIBP cavabını (doldurma ilə) olduğu kimi qaytarır. Klient birbaşa HIBP-yə getmir ki, istifadəçinin IP-si üçüncü tərəfə düşməsin. Fail-open: xidmət işləməsə qeydiyyat dayanmır.

**Təsdiq kodu.** GoTrue 24 saatdan təzə sessiyadan nonce istəmir, ona görə qeydiyyatda kod soruşulmur; `reauthentication_needed` gəlsə forma kod sahəsini açır. Mövcud parolu Ayarlarda dəyişmək əvvəlki kimi kodla başlayır.

**Sonra:** digər sessiyalar bağlanır. GoTrue bunu parol dəyişəndə özü edir; `signOut({ scope: 'others' })` təsdiqdir və nəticəsi istifadəçiyə yazılır. "Parolunuz dəyişdi" məktubu Auth ayarında qoşulur.

**Giriş:** 5 yanlış cəhddən sonra 30, 60, 120… s (ən çox 15 dəq) gözləmə və kodla giriş təklifi. `user_banned`, `email_not_confirmed` və bənzərləri `invalid_credentials` kimi göstərilir: GoTrue `user_banned`-i paroldan əvvəl yoxlayır, yəni hesabın varlığını açardı.

## Rədd edilən variantlar
- `security_update_password_require_current_password`: GoTrue yalnız "recovery" sessiyasını istisna edir, OTP sessiyasını yox. "Unutdum → kod → yeni parol" yolu bağlanardı.
- `/token` IP həddini azaltmaq: həmin hədd (`rate_limit_token_refresh`) token yeniləmə ilə ortaqdır, mobil operatorun bir IP-sindəki abunəçilər hesabdan çıxardı. ADR 0012-dəki "5 dəqiqədə 30" rəqəmi parolla girişə aid deyil: həqiqi hədd 150/IP-dir.
- Parolun gövdəsini Edge-ə göndərib orada yoxlamaq: parolu görən yerlərin sayı artardı.

## Nəticələr
- Yeni marşrut `_user_rate` sayğacından (`pw_check`) istifadə edir, migrasiya yoxdur.
- Hesab üzrə server tərəfi giriş kilidi yoxdur; gözləmə yalnız bu cihazdadır (SECURITY.md).
- **Yoxlanmayıb:** real GoTrue ilə (inteqrasiya Docker istəyir); SMS hesabında `reauthenticate()`; bildiriş məktubunun real göndərilməsi. Supabase pulsuz planda, öz SMTP-si olmayan yeni layihələrdə şablonları API ilə dəyişməyə icazə vermir: SMTP sirləri olmadan `auth-config.mjs` rədd cavabı ala bilər.

## Mənbələr (2026-12-22 oxunub)
Supabase "Password security" və "Rate limits" sənədləri; Management API OpenAPI (`api.supabase.com/api/v1-json`); GoTrue mənbəyi (`internal/api/user.go`, `token.go`, `password.go`); Have I Been Pwned API v3 "range".
