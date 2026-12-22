# ADR 0017: Loqo palitrası və Əsas ekran ("fənərin işığında yol")

Status: Qəbul edildi · 2026-12-22 (sahibin qərarı; ADR 0013-ün palitra və Əsas ekran hissələrini əvəz edir, qalanı qüvvədədir)

## Kontekst
Sahib krem-qızılı palitranı (ADR 0013) bəyənmədi: qəhvəyi-qara mətn və tünd qızılı zolaq loqoya bənzəmir. Əsas ekran barədə sözü: "Tətbiq hər açılanda yol görsənir, bu yaxşıdır, amma sanki nəsə əksikdir, alt tab kimi görsənir. Əsas səhifə digərlərindən fərqlənməlidir." Loqoda müəllim tünd göy gecədə fənərlə tələbənin yolunu işıqlandırır. Backend, sual bankı və alqoritm dəyişmir; yalnız ön üz.

## Qərar
- **Palitra loqodandır** (`apps/app/src/theme.ts`): ağa yaxın krem fon (#FDFBF6), ağ kart, loqonun tünd göyü (#0D2140) ilə mətn və əsas düymə, yumşaq sarı başlıq zolağı (#F2D594) və vurğu (#ECC06B). Qəhvəyi-qara yoxdur. Qaranlıq tema yoxdur. Açar adları (`ivory`, `night`, `band`, `btn`) qalır ki, ekranlar dəyişmədən keçsin.
- **Sarı fənər işığıdır:** yalnız zolaq, irəliləyiş, seçim və vurğu. Əsas düymə tünd göydür. Qızılı mətn və ikon üçün `goldBright` (kontrast AA), bəzək üçün `gold`.
- **Tab paneli:** seçilmiş tab yumşaq sarı lövhədə tünd göy ikon və yazıdır (11:1); beş tab və `testID`-lər dəyişmir.
- **Əsas ekran digər tablardan fərqlənir.** Digər tablar açıq fonda sarı zolaqla açılır; yalnız Əsas ekranın baş hissəsi tünd göy səhnədir (`hero*`, `onHero*` tokenləri), status panelinin altına qədər uzanır, status paneli açıq yazı ilədir. Öz qabığı var (`src/components/home/HomeShell.tsx`), `Screen`-in davranışını saxlayır.
  - **Səhnə** (`home/Scene.tsx`, yalnız oxunur): profil şəkli, salamlama, imtahana qalan gün (böyük rəqəm; tarix yoxdursa "İmtahan tarixini yaz"), hazırlıq faizi, seriya, son 7 günün fəaliyyəti (gündəlikdən: hər günün işlənmiş sual sayı, bu gün vurğulanır). Aşağı kənar loqodakı təpə kimi sağa qalxır.
  - **Fənər və yol** (`home/Road.tsx`, həndəsə `src/lib/homeRoad.ts`): fənər təpədədir, şüası düz (qradiyentsiz) yarımşəffaf üçbucaqdır və "Sən buradasan" mövzusunun üstünə düşür. Yol xətti siyahı deyil: düyünlər növbə ilə solda və sağdadır, aralarında ilan kimi dönən SVG yol keçir; keçilən hissə qızılı, qalanı solğundur. Mövzu adı iki sətirdə oxunur. Fənn seçimi və "Fənnə keç" qalır.
  - **Tez keçidlər** (`home/QuickLinks.tsx`): Qarışıq test, Səsli dərslər, Səhvlərim, canlı dərs olanda Oxu zalı. Hər xanada real say və ya qısa izah; məlumatı olmayan keçid göstərilmir.
  - **Tək əsas əməl** altdakı `StepDock`-dur (məhsul qaydası 2); səhnədə düymə yoxdur.
  - **Hərəkət:** şüa bir tətbiq işləməsində bir dəfə yanır (`enter.fade`, 220 ms; "Hərəkəti azalt"da yox). Düyün basanda yüngül yaylanır. Siyahı gecikməsi yoxdur.
- **Yüngüllük:** əlavə server sorğusu yoxdur. Həftə və "Səhvlərim" yüklənmiş gündəlikdən (`src/lib/homeWeek.ts`), səsli dərs sayı yalnız keşdən oxunur. Yolda ən çox 6 düyün, SVG-də iki xətt.

## Nəticələr
- ADR 0013-dən qüvvədə qalanlar: beş tab, bir işıqlı palitra prinsipi, Hanken Grotesk, tünd əsas düymə, doğru/səhvin işarə və yazı ilə verilməsi, qradiyent/neon/kart içində kart qadağası.
- `Learn.tsx`-dəki `TopicPath` silindi (yol Əsas ekrana məxsusdur); mövcud `testID`-lər (`readiness`, `exam-date`, `streak-open`, `streak`, `path-<mövzu>`, `path-subject-<fənn>`, `door-<fənn>`, `door-live`, `next-step`, `resume-test`) qalır. Yeni: `quick-mix`, `quick-lessons`, `quick-mistakes`.
- Zolaqdakı "Canlı dərs gedir" nişanı çıxdı: canlı dərs tez keçidlərdə nişanla görünür.
- Səhnənin rəngləri `theme.contrast.test.ts`-də yoxlanmalıdır (səhnədə mətn 9:1 və yuxarı).
