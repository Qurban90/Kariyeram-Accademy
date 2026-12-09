# ADR 0011: Girişsiz diaqnostika hovuzu

Status: Qəbul edildi · 2026-12-08 (sahibin 2026-12-07 qərarı A3; ADR 0003-ün dar istisnası)

## Kontekst
ADR 0003: sual bankı klientə birbaşa getmir; tələbə sualı yalnız girişdən sonra Edge API-dən alır, düzgün cavab yalnız cavab verildikdən sonra qayıdır.

Sahib qeydiyyatdan **əvvəl** iki şey istəyir (Q3, A3): motivasiya sualları (hədəf, gündəlik vaxt, səviyyə) və hər fəndən bir suallıq mini səviyyə testi. Məqsəd: istifadəçi tətbiqin dəyərini hesab açmadan görsün. Müvəqqəti (anonim) hesab olmayacaq (Q3). Deməli, ən azı bir neçə sual və onların cavabı girişsiz verilməlidir.

## Qərar
- Kiçik, **bilərəkdən açıq** hovuz: `questions.diagnostic = true` və dərc olunmuş suallar, fənn başına ən çox 20. Hovuzu müəllim/admin `staff/question/diagnostic` ilə seçir (audit); bankın ən dəyərli sualları ora qoyulmur.
- İki girişsiz marşrut: `public/diagnostic` (hər fəndən təsadüfi 1 sual, açarsız) və `public/diagnostic/answer` (cavabı yoxlayır, izahı qaytarır, heç nə yazmır). Hovuzdan kənar hər sual eyni `404 not_found`.
- Oxu Edge funksiyada `service_role` ilə, iki dar RPC vasitəsilə gedir. `questions` RLS-i dəyişmir: anon və tələbə `diagnostic` işarəli sualları da birbaşa oxumur.
- Variantlar saxlanmış sırada verilir (sessiyalardakı gizli permutasiya yoxdur): hovuz onsuz da açıqdır, iki marşrut arasında vəziyyət saxlanmır.
- IP üzrə limit: dəqiqədə 10, gündə 100. Xam IP saxlanmır (gündə dəyişən HMAC açarı, 2 gün).
- Cavablar telefonda saxlanır; qeydiyyat və razılıqdan sonra `onboarding/complete` ilə bir çağırışda hesaba yazılır. Server cavabları **özü yenidən yoxlayır** (klientin nəticəsinə etibar edilmir), yalnız hovuz suallarını qəbul edir, idempotentdir. Diaqnostika öyrənmə tarixçəsinə düşmür: test sessiyası, cavab sətri və FSRS kartı yaranmır.

## Nəzərdən keçirilən alternativlər
- **Anonim Supabase hesabı (`signInAnonymously`) ilə adi test axını.** ADR 0003 toxunulmaz qalardı, amma sahib müvəqqəti hesabı rədd edib (Q3). Əlavə olaraq: hər qonaq üçün `auth.users` sətri yaranır (zibil hesablar, təmizləmə işi), anonim hesabın daimiyə çevrilməsi (e-poçt bağlama) GoTrue axınını mürəkkəbləşdirir, bot hesab yaratma limiti ayrıca qurulmalıdır.
- **Səviyyə testini qeydiyyatdan sonra vermək.** Bank tam qorunur və yeni kod azdır, amma sahibin məqsədi (qeydiyyatdan əvvəl həvəsləndirmə) itir (A3 açıq şəkildə "qeydiyyatdan əvvəl" deyir).
- **Testi klientə gömülü sabit suallarla vermək.** Server lazım deyil, amma suallar hər yeniləmədə APK ilə dəyişir, repo açıq olduğu üçün real sual repoya düşərdi (qayda 1) və nəticə serverdə yoxlanmazdı.

## Nəticələr
- Hovuzdakı suallar faktiki olaraq ictimaidir (cavabı və izahı ilə): risk R-15, bilərəkdən qəbul olunub. Hovuz sualı sızarsa dövriyyədən çıxarılıb əvəzlənir.
- Yeni risklər: girişsiz endpoint-ə kütləvi sorğu (IP limiti ilə məhdudlanır), IP başlığının Supabase-də sənədləşdirilməməsi (R-16, deploydan sonra yoxlanmalıdır), ortaq IP arxasındakı qonaqların limiti birlikdə doldurması (R-17).
- `verify_jwt = true` qalır: klient girişsiz marşrutlarda `Authorization`-da anon açarı göndərir, funksiya `public/*`-u istifadəçi yoxlamasından əvvəl ayırır və bu tokeni istifadəçi saymır. Layihə yeni formatlı açara keçsə bu yenidən baxılmalıdır (DEPLOYMENT.md).
- Migrasiya `20261208000001_onboarding_diagnostic.sql`, kod `supabase/functions/_shared/public.ts`, testlər `supabase/tests/17_onboarding_diagnostic.test.sql`, `public.test.ts`.
