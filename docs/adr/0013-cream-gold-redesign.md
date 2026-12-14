# ADR 0013: Krem-qızılı vizual dil və beş tab (Əsas, Fənlər, Sınaq, Təkrar, Profil)

Status: Qəbul edildi · 2026-12-14 (sahibin qərarı; ADR 0009-un tab tərkibini və `theme.ts`-in gecə palitrasını dəyişir)

## Kontekst
Sahib APK-nı sınayıb interfeysi rədd etdi: gecə fonu, qızılı düymələr, Fraunces serif və iki palitra (dəhliz gecəsi, sinif işığı) yorucu görünür, sayta (karyeram-ders) bənzəmir. Backend, sual bankı və alqoritm dəyişmir; yalnız ön üz. Dizayn kətanı: https://claude.ai/artifact/VPvfqHkWD2hmtj29EH5hhZ (səhifə "v2 · Krem-qızılı"), qərarlar və araşdırma `docs/vault/UI-2027/`.

## Qərar
- **Bir palitra, işıqlı:** krem fon (#F8F1E3), ağımtıl kart (#FFFDF8), tünd qəhvəyi mətn (#2B1F0A), qızılı başlıq zolağı (#E3B04B). Qaranlıq tema yoxdur. `colors` və `roomColors` eyni palitranı göstərir (açar adları qalır ki, ekranlar dəyişmədən keçsin).
- **Əsas düymə həmişə tünd** (#2B1F0A, mətn #FFF8EA). Qızılı düymə yoxdur: qızılı yalnız başlıq zolağı, irəliləyiş və seçim/vurğu rəngidir.
- **Şrift:** yalnız Hanken Grotesk (başlıqlar qalın). Fraunces işlənmir.
- **Tablar:** Əsas (Yol: mövzu ardıcıllığı, "sən buradasan"), Fənlər (bilik xəritəsi: kvadrat = mövzu), Sınaq (DİM rejimində sınaq, nəticələr), Təkrar, Profil. Bülleten və Paket tab deyil: Profildən açılır.
- **Doğru/səhv** rəngdən əlavə ikon və yazı ilə; səhv cavab panelində izah və qanun maddəsi qalır.
- Gradient bəzək, neon, kart içində kart yoxdur (məhsul qaydası 8 qüvvədədir).

## Nəticələr
- `CLAUDE.md`-dəki "Dizayn sistemi" bölməsi (iki palitra, Fraunces, qızılı düymə) bu ADR ilə köhnəlib; bölmə yenilənir.
- Mövcud `testID`-lər saxlanılır; `tab-feed` və `tab-pack` tab panelindən çıxır (marşrutlar qalır).
- 1-ci mərhələ: tema, komponentlər, beş tab və test ekranı. Konspekt oxu, səsli dərs pleyeri, imtahan paleti və müəllim ekranlarının yeni dizaynı növbəti mərhələdir (palitra onlara artıq keçir).
- Kətandakı "hazırlıq aralığı", liqa, dondurma kimi serverdə olmayan göstəricilər göstərilmir: ekranda yalnız real rəqəm qalır.
