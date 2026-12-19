/**
 * Hərəkət dili (sahibin qərarı 2026-12-19: animasiya əl ilə yazılmır, hazır bloklardan qurulur; ADR 0014).
 * Mənbə: react-native-reanimated 4 (Expo SDK 58-in tövsiyə etdiyi versiya). İki növ blok işlənir:
 *  - Layout Animations (giriş blokları): `FadeIn`, `FadeInDown`, `ZoomIn`, `SlideInDown` — element ekrana gələndə.
 *  - CSS keçid və animasiyaları (`transitionProperty`, `animationName`) — vəziyyət dəyişəndə (tab lövhəsi, açar, nəbz).
 * Hər ikisi UI axınında işləyir və sistemin "Hərəkəti azalt" ayarına özü baxır (ReduceMotion.System).
 * Yeni animasiya lazım olsa əvvəl buradakı bloklardan biri seçilir; yeni blok da yalnız bu faylda yaranır.
 */
import { FadeIn, FadeInDown, FadeInUp, SlideInDown, ZoomIn, cubicBezier } from 'react-native-reanimated'

/**
 * Giriş blokları. Hər çağırış yeni nüsxə qaytarır (Reanimated qurucuları dəyişkəndir: paylaşılan nüsxəyə `.delay()`
 * yazmaq başqa ekranları da dəyişərdi). `list(i)`: siyahının i-ci elementi qısa gecikmə ilə süzülür (ən çox 8 addım).
 */
export const enter = {
  fade: (delay = 0) => FadeIn.delay(delay).duration(220),
  up: (delay = 0) => FadeInUp.delay(delay).springify().damping(18),
  pop: (delay = 0) => ZoomIn.delay(delay).springify().damping(14).stiffness(180),
  sheet: () => SlideInDown.springify().damping(20).stiffness(190),
  list: (i: number) => FadeInDown.delay(Math.min(i, 8) * 55).springify().damping(18),
}

/** Yaylı keçid əyrisi (azca "aşıb qayıdır"): tab lövhəsi və açar düyməsi. */
export const springCurve = cubicBezier(0.22, 1.0, 0.36, 1.12)

/** Təsdiq nəbzi: element bir dəfə yüngül böyüyüb qayıdır ("Cavab qeydə alındı", "İşarələndi"). */
export const PULSE = {
  from: { transform: [{ scale: 1 }] },
  '45%': { transform: [{ scale: 1.1 }] },
  to: { transform: [{ scale: 1 }] },
}

/** Seçilən tab ikonunun kiçik sıçrayışı. */
export const POP = {
  from: { transform: [{ scale: 1 }] },
  '40%': { transform: [{ scale: 1.18 }] },
  to: { transform: [{ scale: 1 }] },
}
