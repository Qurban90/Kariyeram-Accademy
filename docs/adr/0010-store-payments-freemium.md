# ADR 0010: Mağaza ödənişi və freemium

Status: Qəbul edildi · 2026-12-08 (sahibin 2026-12-07 qərarları Q2 və A1; ADR 0009-un "Ödəniş" bəndini və `CLAUDE.md` məhsul qaydası 10-u əvəz edir)

## Kontekst
ADR 0009 və `CLAUDE.md` məhsul qaydası 10 deyirdi: tətbiqdə qiymət, satış düyməsi və kənar ödəniş keçidi yoxdur, giriş müəllimin verdiyi kodla açılır. Sahib 2026-12-07-də bu modeli dəyişdi: paketlər tətbiqin içində satılmalıdır.

Google Play və App Store rəqəmsal məzmun üçün kənar ödənişə (birbaşa kart forması, ayrıca Apple Pay / Google Pay düyməsi, sayta keçid) icazə vermir: rəqəmsal paket yalnız mağazanın öz ödəniş sistemi ilə satılır. İstifadəçi orada Google Pay və ya Apple Pay kartı ilə ödəyə bilər, amma alış mağazanın axınından keçir.

Mağaza hesabları hələ açılmayıb (Google Play Console, Apple Developer), məhsullar konsollarda yaradılmayıb. Alışı bunlarsız qurmaq və yoxlamaq mümkün deyil.

## Qərar
- Paketlər **Google Play Billing** və **Apple In-App Purchase** ilə satılır. Klient kitabxanası (`react-native-purchases` və ya `expo-iap`) alış işi başlayanda rəsmi sənədlə seçilir.
- Alışın təsdiqi yalnız serverdədir: mağaza bildirişi → Edge funksiya → `enrollments` (`source = 'store'`). Klient heç vaxt özü abunə yazmır.
- **Freemium:** pulsuz mərhələ bağlanmır. Paket bütün suallara və konspektlərə tam giriş verir; pulsuz istifadəçinin imkanları azdır. Dəqiq hədlər (pulsuz mövzular, gündəlik sual sayı) və paketin qiyməti/müddəti açıqdır (A1b).
- Tələbə üçün kod yazma ekranı tətbiqdən çıxarılır. Server tərəfi qalır: `code/redeem` marşrutu, kod cədvəlləri və müəllim otağındakı kod alətləri silinmir (mövcud abunələr itməsin).
- Alış düyməsi və qiymət mağaza hesabları açılana qədər **yazılmır** (işləməyən düymə qadağandır). Buna qədər `app_config.store_enabled = false`: qeydiyyatdan sonrakı Paket ekranı axında göstərilmir, Paket tabı yalnız cari vəziyyəti (pulsuz mərhələ və ya aktiv paket) və pulsuz/paket müqayisəsini göstərir.
- Paket nişanı (profil şəklinin yanında) aktiv `enrollments` sətrindən hesablanır; `free_access` nişan vermir.
- Dalğa 2 giriş qaydalarını dəyişmir (H2): `app_config.free_access` olduğu kimi qalır; pulsuz/pullu sərhəd mağaza alışı ilə birlikdə açılır.

## Əvəz etdikləri
- ADR 0009, "Qərar" bölməsinin son bəndi ("tətbiqin içində qiymət, satış düyməsi və kənar ödəniş keçidi yoxdur; giriş kodla açılır").
- ADR 0009-da Paket tabının təsviri ("kodla aktivləşdirmə və hesab"): kod sahəsi çıxır.
- `CLAUDE.md` məhsul qaydası 10: mağaza ödənişinə icazə verən mətnlə yenilənməlidir (sənədin sahibi orkestratordur). Kənar ödəniş keçidi qadağası qüvvədə qalır.

## Nəticələr
- Yeni asılılıqlar: mağaza hesabları, Google Play-də 12 testerlə 14 günlük qapalı test (yeni fərdi hesab üçün), Apple-ın illik haqqı. Real alış daxili test trekində sınanır; bu mühitdə yoxlana bilməz.
- Server artıq `store_enabled` bayrağını saxlayır (migrasiya `20261208000001`); alış təsdiqi marşrutu, mağaza bildirişlərinin imza yoxlaması və `enrollments.source` alış işi ilə ayrıca yazılacaq.
- Risk: mağaza komissiyası (15–30%) qiymət qərarına təsir edir; abunənin ləğvi və pulun qaytarılması mağazanın bildirişi ilə serverdə əks olunmalıdır.
