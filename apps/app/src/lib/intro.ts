/**
 * Açılış videosu (`assets/intro.mp4`, 4 s, three.js-də 3D səhnə kimi çəkilib): gecə → müəllim fənəri yandırır → tələbəyə yol işıqlanır → səhər açılır → ad yazılır → CC parıldayır.
 * Sahibin qərarı (2026-12-22, ADR 0016): hər soyuq açılışda göstərilir; ilk dəfə tam, ikinci açılışdan toxunanda sona keçir.
 * Burada yalnız saf qaydalar var; görünüş `components/IntroPlayer.tsx`-dədir.
 */
export const INTRO_KEY = 'karyeram.intro.seen'
export const INTRO_MS = 4_000
/** Toxunanda keçilən yer (saniyə): tam loqo olan son kadrlar. */
export const INTRO_END_S = 3.9
/** Keçəndən sonra loqo bu qədər görünür, sonra tətbiq açılır. */
export const SKIP_HOLD_MS = 220
export const FADE_MS = 260
/** Video bu müddətdə başlamasa (zəif cihaz, kodek xətası) tətbiq gözləmədən açılır. */
export const START_TIMEOUT_MS = 2_500
/** Sistemin splash ekranı və videonun ilk kadrı ilə eyni rəng: aradakı keçid görünmür. `app.json` → `expo-splash-screen`. */
export const INTRO_BG = '#080E16'

export type IntroPhase = 'waiting' | 'playing' | 'skipped' | 'leaving'
export type IntroEvent = 'started' | 'ended' | 'tap' | 'failed' | 'timeout' | 'held'

/** Video göstərilsinmi. Üfüqi ekranda şaquli video loqonu kəsərdi; "Hərəkəti azalt" açıqdırsa animasiya göstərilmir. */
export function shouldPlayIntro(o: { played: boolean; available: boolean; reduceMotion: boolean; width: number; height: number }): boolean {
  return !o.played && o.available && !o.reduceMotion && o.height >= o.width
}

/** `canSkip`: bu cihazda video əvvəl ən azı bir dəfə göstərilib. */
export function introNext(phase: IntroPhase, event: IntroEvent, canSkip: boolean): IntroPhase {
  if (phase === 'leaving') return phase
  if (event === 'failed' || event === 'timeout' || event === 'ended') return 'leaving'
  if (event === 'held') return phase === 'skipped' ? 'leaving' : phase
  if (event === 'tap') return canSkip && phase !== 'skipped' ? 'skipped' : phase
  return phase === 'waiting' ? 'playing' : phase
}

/** Vəziyyətin ən uzun müddəti: bitəndə `timeout` (və ya `held`) gəlir, yəni tətbiq heç vaxt videonun arxasında qalmır. */
export function introLimitMs(phase: IntroPhase): number | null {
  if (phase === 'waiting') return START_TIMEOUT_MS
  if (phase === 'playing') return INTRO_MS + 1_200
  if (phase === 'skipped') return SKIP_HOLD_MS
  return null
}
