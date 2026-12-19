# ADR 0015: Reklam AdMob ilə (react-native-google-mobile-ads)

Status: Qəbul edildi · 2026-12-19 (sahibin qərarı: yayım planında "AdMob + ödənişli paketlər"; "ilk versiyada da olsun")

## Kontekst
Tətbiq pulsuzdur; gəlir planı (2026-12-19) reklam və mağaza paketləridir. Paketlər hələ qurulmayıb (məhsul qaydası 10).
Reklam 1 yanvar qapalı test versiyasında olmalıdır. Kitabxana: `react-native-google-mobile-ads` 17.6.1 (Invertase,
Google AdMob SDK üzərində; RN ≥ 0.86, New Architecture; Expo config plugin). `npx expo install` ilə quruldu.

## Qərar
- **Harada (yeniləmə, sahibin rəyi 2026-12-19: "banner veb səhifəyə oxşadı, mobil tətbiqlərdəki 30 saniyəlik video"):**
  banner YOXDUR. Tam ekran **video** reklam yalnız nəticə ekranından çıxanda, ən azı 3 test bitəndən sonra və iki reklam arası
  ən azı 8 dəqiqə (`src/lib/ads.ts`, vahid testli). **Mükafatlı video**: tələbə Əsas ekranda seriya nişanına basıb özü seçir;
  sona qədər baxanda seriya qoruyucusu qazanır (`streak/freeze`, gündə 1, əldə ən çox 2; migrasiya `20261219000002`,
  DB testi `39_streak_freeze`). Bir gün buraxılanda qoruyucu avtomatik işlənir və seriya qırılmır.
  Test, sınaq, konspekt və giriş ekranlarında reklam yoxdur. Paketi olan tələbəyə avtomatik reklam göstərilmir.
- **Məzmun:** `maxAdContentRating = PG` (təhsil tətbiqi).
- **Razılıq:** SDK-dan əvvəl Google UMP (`AdsConsent.gatherConsent`); forma yalnız tələb olunan ölkələrdə çıxır.
- **Qoruma (məhsul qaydası 11):** kitabxana çağırış anında `require` ilə yüklənir (`src/lib/adsRuntime.ts`); vebdə və
  `EXPO_PUBLIC_ADS≠1` olanda heç yüklənmir; xəta tətbiqi dayandırmır.
- **ID-lər:** sirr deyil. AdMob hesabı açılana qədər Google-un rəsmi test ID-ləri ("Test Ad"). Real ID-lər GitHub Variables:
  `ADMOB_ANDROID_APP_ID`, `ADMOB_INTERSTITIAL_ANDROID`, `ADMOB_REWARDED_ANDROID`; `ADS=0` reklamı söndürür.
- **Məlum zəiflik:** server videonun izləndiyini yoxlamır (AdMob server-side verification sonraya). Limit (gündə 1, əldə 2)
  sui-istifadəni bir qoruyucuya endirir; qoruyucu yalnız seriya göstəricisinə təsir edir, bal və girişə yox.

## Nəticələr
- Play Console: "Ads" = Yes; Data safety-də reklam ID-si, təxmini yer və diaqnostika Google ilə paylaşılır.
- R8 (store yığımı) WorkManager bazasının konstruktorunu silirdi və tətbiq açılışda çökürdü: `.github/android/proguard-rules.pro`-ya
  Room qaydası əlavə olundu. Emulyatorda (R8 yığımı) mükafatlı test videosu sona qədər oynadı və mükafat hadisəsi gəldi;
  nəticədən sonrakı tam ekran video eyni SDK ilə işləyir, amma emulyatorda göstərilməyib (3 bitmiş test lazımdır).
