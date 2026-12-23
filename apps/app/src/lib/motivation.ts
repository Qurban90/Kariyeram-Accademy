/**
 * Gündəlik motivasiya pəncərəsi (ADR 0019): gündə ən çox bir dəfə, tətbiq açılanda. Ayarlardan söndürülür.
 * Başqasının nəticəsi yalnız serverin real sayı ilə yazılır (`stats/motivation`); say azdırsa ümumi mətn göstərilir.
 */
import { t } from '../i18n/az'
import { secureStorage } from './storage'

export const NUDGE_DAY_KEY = 'karyeram.nudge.day'
export const NUDGE_OFF_KEY = 'karyeram.nudge.off'
/** Bundan az say "sən də et" demək üçün zəifdir (serverdə də eyni həddir). */
export const NUDGE_MIN = 10

/** Bakı gününün sıra nömrəsi: mətnlər hər gün növbə ilə dəyişir. */
export const dayIndex = (d: Date): number => Math.floor((d.getTime() + 4 * 3600_000) / 86_400_000)
export const textOfDay = (list: readonly string[], d: Date): string => list[dayIndex(d) % list.length]!

export function nudgeText(top: { solved: number; name: string | null } | null, d: Date): string {
  const n = Math.floor(Number(top?.solved))
  return n >= NUDGE_MIN ? t.nudge.social(top?.name || t.nudge.someone, n) : textOfDay(t.nudge.daily, d)
}

/** `last`: son göstərilən gün. Heç göstərilməyibsə bu, ilk açılışdır: pəncərə çıxmır, yalnız gün yazılır. */
export function nudgeDecision(i: { last: string | null; off: boolean; today: string; doneToday: boolean }): 'show' | 'mark' | 'skip' {
  if (i.off || i.last === i.today) return 'skip'
  if (i.last === null) return 'mark'
  return i.doneToday ? 'skip' : 'show'
}

async function get(k: string): Promise<string | null> { try { return await secureStorage.getItem(k) } catch { return null } }
async function put(k: string, v: string): Promise<void> { try { await secureStorage.setItem(k, v) } catch { /* yaddaş bloklanıb */ } }

export const readNudge = async (): Promise<{ last: string | null; off: boolean }> => {
  const [last, off] = await Promise.all([get(NUDGE_DAY_KEY), get(NUDGE_OFF_KEY)])
  return { last, off: off === '1' }
}
export const markNudgeDay = (day: string): Promise<void> => put(NUDGE_DAY_KEY, day)
export const setNudgeOff = (off: boolean): Promise<void> => put(NUDGE_OFF_KEY, off ? '1' : '0')
