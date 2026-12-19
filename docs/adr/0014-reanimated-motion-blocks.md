# ADR 0014: Animasiya hazır bloklarla (react-native-reanimated 4)

Status: Qəbul edildi · 2026-12-19 (sahibin qərarı: "animasiyaları kodla etmə, hazır animasiya bloklarından istifadə et, dizayn daha axıcı olsun")

## Kontekst
UI 2027 P0/P1-də animasiyalar React Native-in `Animated` API-si ilə əl ilə yazılmışdı (yay, ardıcıllıq, interpolasiya). Sahib bunu
istəmədi: hərəkət hazır bloklardan qurulmalı və daha axıcı olmalıdır. Araşdırma (2026-12-19): Expo SDK 58 üçün tövsiyə olunan
kitabxana `react-native-reanimated` 4-dür (`react-native-worklets` ilə; https://docs.expo.dev/versions/v58.0.0/sdk/reanimated/).
Onun hazır giriş blokları (`FadeIn`, `FadeInDown`, `ZoomIn`, `SlideInDown`) və CSS keçid/animasiyaları var; hamısı UI axınında işləyir
və sistemin "Hərəkəti azalt" ayarına baxır. Moti (Reanimated üzərində bloklar) rəsmi olaraq Reanimated 4-ü dəstəkləmir
(https://github.com/nandorojo/moti): götürülmədi. Reanimated artıq `expo-router` vasitəsilə `node_modules`-da idi; indi tətbiqin
açıq asılılığıdır (`npx expo install`, 4.7.1 + worklets 0.13.3). Babel ayarı lazım deyil (babel-preset-expo özü qoşur).

## Qərar
- Bütün hərəkət `apps/app/src/components/Motion.tsx`-dəki bloklardan seçilir: `enter.fade/up/pop/sheet/list(i)` (giriş),
  `springCurve` (keçid əyrisi), `PULSE` və `POP` (CSS açar kadrları). Yeni blok yalnız bu faylda yaranır.
- Vəziyyət dəyişikliyi (tab lövhəsi, açar düyməsi, basıb saxla zolağı, yığcam tab bar) CSS keçidi ilə yazılır
  (`transitionProperty`, `transitionDuration`), ekrana gəliş isə giriş bloku ilə (`entering`).
- RN `Animated` yeni kodda işlənmir (yığılan başlıq da Reanimated `useScrollOffset` ilə).

## Nəticələr
- Yeni native modul: APK yenidən yığılmalı və telefonda/emulyatorda yoxlanmalıdır (CLAUDE.md, məhsul qaydası 11). Vebdə yoxlanıb.
- Vahid testlər Reanimated-i yükləmir: saf məntiq `src/lib/`-dədir (`tabBarMode`, `learning.fadeOf`).
- Kartın genişlənməsi (shared element) Reanimated 4-də hələ eksperimentaldır: götürülmədi.
