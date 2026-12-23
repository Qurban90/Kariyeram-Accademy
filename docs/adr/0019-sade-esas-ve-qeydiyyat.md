# ADR 0019: Sadə Əsas, rəqəmlər bir yerdə, qeydiyyat bir ekranda

Status: Qəbul edildi · 2026-12-23 (sahibin qərarı; ADR 0013, 0017 və 0018-i qismən dəyişir)

## Kontekst
Sahibin və müdirin rəyi: tələbə tətbiqi açanda hər yerdə yazı, rəqəm və analiz görür, nə edəcəyini anlamır. Qeydiyyat da çaşdırır: əvvəl e-poçt, sonra kod soruşulur, parolun mənası görünmür.

## Qərar
**Əsas ekran.** Yalnız: fənnin adı (toxunanda fənn siyahısı, `subject-pick` → `subject-sheet`), mövzu yolu, fənərin cari mövzuya düşən işığı və bir düymə, "Davam et". Salam, profil şəkli, gün, faiz, seriya, həftə və tez keçidlər çıxıb. Funksiya silinməyib: Qarışıq test, Səhvlərim və Oxu zalı Təkrardadır, Səsli dərslər Fənlərdədir. Düyməni `homeAction` seçir: görünən fənnin yarımçıq testi → cari mövzu → məşq. Digər tabların dizaynı dəyişmir.

**Rəqəmlər yalnız Profildə**, "Nəticələrim" (`Results.tsx`): imtahana qalan gün, hazırlıq, seriya, son 7 gün, ümumi saylar; Gündəlik və Şərəf lövhəsi də oradadır. Yolun altındakı saylar və Təkrardakı zəif mövzuların faizləri çıxıb.

**Nəticə ekranı.** Testdən sonra: bal, "Səhvlərimə bax", "Növbəti mövzu". Tam analiz keçmiş test Gündəlikdən açılanda qalır (`from=diary`).

**Xatırlatma.** Gündə ən çox bir dəfə, tətbiq açılanda kiçik pəncərə (`MotivationSheet`): bu gün test varsa, ayarda söndürülübsə və ilk açılışda çıxmır. Telefon bildirişinin mətni hər gün dəyişir. "… bu gün 34 sual həll etdi" yalnız real saydır (`motivation_today`, ən azı 10 cavab); ad yalnız Şərəf lövhəsinə razılıq vermiş tələbənindir, başqa halda "Bir tələbə".

**İlk giriş.** Açılış videosu → dərhal mini test (yuxarıda "Hesabım var") → nəticə və "Qeydiyyatdan keç". Beş qarşılama sualı çıxıb; imtahan tarixi "Nəticələrim"də yazılır.

**Giriş və qeydiyyat bir ekranda iki rejimdir** (`sign-in.tsx`). Qeydiyyat: ad, e-poçt, parol, razılıqlar; kod bir dəfə gəlir. Kod təsdiqlənəndən sonra `completeSignUp` (`signUp.ts`) razılığı, cihazı və parolu yazır. Giriş: e-poçt və parol; "Kodla daxil ol" ehtiyat yoldur.
- E-poçt artıq qeydiyyatdadırsa ad və parol dəyişmir: kod düzgündürsə hesaba girir və yeni parol təklif olunur. Əvvəlcədən "bu e-poçt var" yazılmır, yoxsa kənar adam hesabın varlığını öyrənərdi.
- Addımlardan biri alınmasa istifadəçi köhnə `/onboarding` və ya `/set-password` ekranına düşür və səbəbi görür: həmin ekranlar ehtiyat kimi qalır.
- Yazılan parol yalnız yaddaşdadır, cihaza yazılmır.

**Google və Apple düymələri** görünür, basanda "Tezliklə" çıxır (`SocialLogin.tsx`). Mağaza işləməyən düyməyə görə tətbiqi qaytara bilər: **mağaza yığımından əvvəl** ya qoşulmalı, ya da `EXPO_PUBLIC_SOCIAL_LOGIN=off` ilə gizlədilməlidir.

## Nəticələr
- Yeni paket yoxdur. Yeni server marşrutu: `stats/motivation` (migrasiya `20261223000001`). Server köhnədirsə pəncərə ümumi mətn göstərir.
- Serverdən gələn uzaq bildiriş (push) yoxdur: Firebase hesabı lazımdır, Google girişi ilə birlikdə ediləcək.
- **Yoxlanmayıb:** real telefon, real e-poçtla qeydiyyat.
