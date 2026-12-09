/**
 * Qonaq mini səviyyə testinin yaddaşdaxili vəziyyəti və nəticə hesablaması (saf məntiq).
 * İki ekran (/welcome/test və /welcome/result) arasında yalnız bu seans üçün paylaşılır; diskə yazılmır.
 */
import { t } from '../i18n/az'
import type { DiagnosticItem, GuestHooks } from '../lib/api'

export interface GuestVerdict {
  correct: boolean
  chosen: number | null
}

/** Cari qonaq mini testinin sualları və cavab nəticələri (yalnız yaddaşda). */
export const guestRun: { items: DiagnosticItem[]; verdicts: Map<string, GuestVerdict> } = {
  items: [],
  verdicts: new Map(),
}

/** Yeni mini test başlayanda sual siyahısını yeniləyir və əvvəlki nəticələri təmizləyir. */
export function resetGuestRun(items: DiagnosticItem[]): void {
  guestRun.items = items
  guestRun.verdicts.clear()
}

/** Cavablandırılmış sual sayını və düzgün cavabların sayını hesablayır. */
export function scoreOf(verdicts: ReadonlyMap<string, GuestVerdict>): { correct: number; answered: number } {
  let correct = 0
  for (const v of verdicts.values()) {
    if (v.correct) correct += 1
  }
  return { correct, answered: verdicts.size }
}

/** Qonağın seçimlərindən və mini test nəticəsindən fərdi cümlə qurur. */
export function personalLine(hooks: GuestHooks | null, verdicts: ReadonlyMap<string, GuestVerdict>): string {
  const { correct, answered } = scoreOf(verdicts)
  const parts: string[] = []
  if (hooks) {
    parts.push(t.guest.lineGoal(t.guest.goalPhrase[hooks.goal], t.guest.minutesPhrase[hooks.dailyMinutes]))
  }
  if (answered > 0) {
    if (correct === answered) parts.push(t.guest.lineAllRight)
    else if (correct === 0) parts.push(t.guest.lineNoneRight)
    else parts.push(t.guest.lineMixed)
  } else if (hooks) {
    parts.push(t.guest.lineLevel[hooks.level])
  }
  return parts.filter(Boolean).join(' ')
}
