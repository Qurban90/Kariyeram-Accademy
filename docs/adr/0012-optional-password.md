# ADR 0012: İxtiyari parol

Status: Qəbul edildi · 2026-12-08 (sahibin qərarı Q5, orkestratorun hökmü H4; ADR 0005-i tamamlayır, əvəz etmir)

## Kontekst
ADR 0005 girişi parolsuz etdi: e-poçt və ya SMS ilə birdəfəlik kod (OTP). Sahib kodla yanaşı parol da istəyir (Q5): hər girişdə məktub və ya SMS gözləmək yavaşdır, SMS pulludur (R-05). Biometrik giriş də istənib, amma o yeni native modul və telefon yoxlaması tələb edir (H4: sonraya).

## Qərar
- **Kod qalır, parol əlavədir.** Qeydiyyat yalnız OTP ilədir (klient `signUp` çağırmır). Parol hesab yarandıqdan sonra Ayarlarda qoyulur; girişdə "kod və ya parol" seçimi var. Ayrıca "parolu unutdum" məktubu yoxdur: OTP ilə girib yenisini qoymaq kifayətdir.
- **Edge marşrutu yoxdur:** Supabase Auth-un öz çağırışları işlədilir: `reauthenticate()` (təzə kod) → `updateUser({ password, nonce })`; `signInWithPassword({ email | phone, password })`. Serverdə yalnız `account/security` (parol var/yox, maskalı e-poçt və telefon) var.
- **Qayda:** ən az 8 simvol, hərf və rəqəm (Auth ayarı: lokal `config.toml`, istehsal Management API: `password_min_length`, `password_required_characters`, `security_update_password_require_reauthentication`; adlar rəsmi sənəddə yoxlanıb, DEPLOYMENT.md). Klient zəif parolu serverə göndərmir (`checkPassword`).
- **Parolu silmək** Supabase-in istifadəçi API-sində yoxdur: təklif olunmur.

## Müəllim və admin (MFA ilə qarşılıqlı təsir)
Parolla giriş `aal1` verir, OTP ilə eyni. `admin/*` həmişə, `staff/*` isə `staff_mfa_required` qaydası ilə `aal2` (TOTP) tələb edir (`mfaGate`, `_staff_aal_ok` dəyişmir). Yəni parol müəllim və admin üçün ikinci faktoru əvəz etmir; parol oğurlansa belə müəllim otağı TOTP-siz açılmır.

## Nəticələr
- Yeni hücum səthi: parol brute-force (GoTrue IP limiti: 5 dəqiqədə 30 giriş/qeydiyyat; sızmış parol yoxlaması HIBP Pro plandadır, yoxdur) və parolun başqa saytda təkrar istifadəsi. SECURITY.md STRIDE.
- **Qalan risk (R-20):** rəsmi sənədə görə reauthentication nonce-u yalnız sessiyası 24 saatdan köhnə istifadəçidən tələb olunur. Klient həmişə nonce istəyir, amma təzə oğurlanmış sessiya ilə `updateUser({ password })` birbaşa çağırılsa server onu buraxar. Hesab sahibi OTP ilə girib parolu dəyişə və "bütün cihazlardan çıx" edə bilər.
- **Yoxlanmayıb:** SMS ilə qeydiyyatlı istifadəçidə `reauthenticate()` və `secure_password_change`-in davranışı; Auth xəta kodlarının adları real GoTrue ilə (inteqrasiya testi Docker tələb edir).
- Geri qaytarma (H4): parol seçimi Auth ayarı və klientdə düymənin gizlədilməsi ilə söndürülür; OTP axını dəyişmir.
