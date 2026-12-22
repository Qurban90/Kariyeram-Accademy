/**
 * Hərəkət dili (sahibin qərarı 2026-12-19: animasiya əl ilə yazılmır, hazır bloklardan qurulur; ADR 0014).
 * Mənbə: react-native-reanimated 4 (Expo SDK 58-in tövsiyə etdiyi versiya). İki növ blok işlənir:
 *  - Layout Animations (giriş blokları): `FadeIn`, `FadeInDown`, `ZoomIn` — element ekrana gələndə.
 *  - CSS keçid və animasiyaları (`transitionProperty`, `animationName`) — vəziyyət dəyişəndə (tab lövhəsi, açar, nəbz).
 * Hər ikisi UI axınında işləyir və sistemin "Hərəkəti azalt" ayarına özü baxır (ReduceMotion.System).
 * Yeni animasiya lazım olsa əvvəl buradakı bloklardan biri seçilir; yeni blok da yalnız bu faylda yaranır.
 *
 * Vaxt büdcəsi (ADR 0014, "Vaxt büdcəsi" bölməsi; `Motion.test.ts` qoruyur): bir giriş ≤ 180 ms, gecikmə ≤ 75 ms, yay yoxdur.
 */
import { Easing, FadeIn, FadeInDown, FadeInUp, ZoomIn, cubicBezier } from 'react-native-reanimated'
import { motion } from '../theme'

/** Bir giriş blokunun müddəti və ən böyük gecikməsi (ms). Bütün girişlər ən gec `ENTER_MS + MAX_DELAY_MS`-də bitir. */
export const ENTER_MS = 160
export const MAX_DELAY_MS = 75
/** Siyahıda qonşu elementlər arasındakı gecikmə: ən çox 3 addım. */
const STEP_MS = 25

/** `Easing.out(cubic)`-in bezier forması: Reanimated vebdə yalnız bezier əyrisini tanıyır, funksiya əyrisi xətti olurdu. */
const EASE_OUT = Easing.bezier(0.215, 0.61, 0.355, 1)
const wait = (ms: number) => Math.min(Math.max(0, ms), MAX_DELAY_MS)

/**
 * Giriş blokları. Hər çağırış yeni nüsxə qaytarır (Reanimated qurucuları dəyişkəndir: paylaşılan nüsxəyə `.delay()`
 * yazmaq başqa ekranları da dəyişərdi). Gecikmə hər blokda `MAX_DELAY_MS` ilə məhdudlaşır.
 */
export const enter = {
  fade: (delay = 0) => FadeIn.delay(wait(delay)).duration(motion.base).easing(EASE_OUT),
  up: (delay = 0) => FadeInUp.delay(wait(delay)).duration(ENTER_MS).easing(EASE_OUT),
  pop: (delay = 0) => ZoomIn.delay(wait(delay)).duration(ENTER_MS).easing(EASE_OUT),
  /** Sorğu pəncərəsi: 25 px aşağıdan qalxır. Tam ekran hündürlüyü qədər sürüşmür ki, düymələr dərhal barmağın altında olsun. */
  sheet: () => FadeInDown.duration(ENTER_MS).easing(EASE_OUT),
  list: (i: number) => FadeInDown.delay(wait(i * STEP_MS)).duration(ENTER_MS).easing(EASE_OUT),
}

/** Keçid əyrisi: tez başlayır, yumşaq dayanır, hədəfi aşmır (tab lövhəsi və açar düyməsi). Adı köhnə çağırışlar üçün qalıb. */
export const springCurve = cubicBezier(0.22, 1, 0.36, 1)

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
