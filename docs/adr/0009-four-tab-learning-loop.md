# ADR 0009: Dörd tablı öyrənmə paneli defoltdur, 3D məktəb turu ayrıca qalır

Status: Qəbul edildi · 2026-12-01 (ADR 0008-in "3D defoltdur" hissəsini dəyişir)

## Kontekst
Sahibin 1 yanvar 2027 buraxılış planı (V1) məhsulu bir işə kilidləyir: dövlət qulluğu və magistratura üçün özünü öyrənmə. Tələbə girişdən sonra bir dəqiqədən az vaxtda ilk suala çatmalı, hər gün qayıtmağa səbəbi olmalı və nəyi təkrar edəcəyini tətbiq özü göstərməlidir. 3D dəhliz (ADR 0008) bu yolu uzadırdı və telefonda ümumiyyətlə işləmir (3D kitabxanası Android-də yüklənəndə tətbiq çökür). FSRS təkrar növbəsi serverdə hesablanırdı, amma ekranda görünmürdü.

Budaqda olan, `main`-ə çıxmamış 2.5D səhnə təklifi (`claude/blissful-goldberg-116p9n`) də bu qərarla əvəz olunur; ondan yalnız serverdəki pulsuz mərhələ bayrağı götürülüb.

## Qərar
- Tətbiq dörd tabla açılır: **Əsas** (hazırlıq, seriya, fənlər və tək "növbəti addım"), **Fənlər**, **Təkrar** (FSRS növbəsi, səhvlər, zəif mövzular), **Paket** (kodla aktivləşdirmə və hesab). Beşinci tab (Oxu zalı) V2 üçün saxlanılır; hələlik oxu zalı Əsas ekrandakı sətirdən açılır.
- Hər ekranda bir əsas əməl var və o, məzmunun altında sabit durur (`StepDock`, `Dock`): telefonu bir əllə tutan tələbənin baş barmağı çatır. Qızılı düymə yalnız bu əməldədir.
- "Növbəti addım" saf funksiya ilə seçilir (`apps/app/src/lib/learning.ts`): yarımçıq test → təkrar vaxtı çatmış suallar → yeni tələbə üçün 10 suallıq yoxlama → ən az mənimsənilmiş açıq fəndə məşq.
- Ekrandakı bütün rəqəmlər bazadan gəlir (`progress` marşrutu, `my_progress` RPC). Uydurma say, saxta təcililik və qiymət yazılmır.
- 3D məktəb gündəlik axından çıxır: yalnız vebdə, Paket tabındakı "3D məktəb turu" sətrindən açılır (`/school`). Rejim seans daxilindədir və saxlanmır; turdan çıxanda tətbiq tablara qayıdır. Telefonda 3D kodu heç vaxt yüklənmir (kinematik giriş də tənbəl yüklənir).
- Fənn otağı iki bölməlidir: "Öyrən" (dərslər və konspektlər tətbiqin içində) və "Özünü yoxla". Müəllimə zəng yalnız əlavə dəstəkdir.
- Aktiv testdə nəticə rənglə yanaşı işarə və yazı ilə göstərilir; tələbə sualdakı xətanı yerindəcə bildirir (`question/report`).
- Ödəniş: tətbiqin içində qiymət, satış düyməsi və kənar ödəniş keçidi yoxdur; giriş kodla açılır (mağaza qaydaları). Bu, sahib başqa model seçənə qədər qüvvədədir.

## Nəticələr
- `app/index.tsx` (zal) yoxdur: `/` artıq `app/(tabs)/index.tsx`-dir; 3D dəhliz `app/school.tsx`-dədir. `Door`, `SafeHall` və mərhələli açılış silinib (çökmənin səbəbi tapılıb); iz (`crumb`) və xəta ekranı qalır.
- Abunə kodu Kabinetdən Paket tabına köçüb (`code`, `redeem` testID-ləri orada).
- Veb E2E ssenarisi yeni axına uyğunlaşdırılıb, amma bu mühitdə işə salınmayıb (lokal Supabase və LiveKit lazımdır).
- Səsli dərslər üçün sxem və pleyer hələ yoxdur: mənbə fayllar gələndə onların quruluşuna görə ayrıca qərar veriləcək.
- Köhnə qayda "3D-də əlçatan olan hər şey sadə görünüşdə də olmalıdır" qüvvədədir; əksi tələb olunmur (yeni tab ekranlarının 3D qarşılığı yoxdur).
