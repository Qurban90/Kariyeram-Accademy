/**
 * Əsas ekranın səhnəsi üçün saf hesablamalar: son 7 günün fəaliyyəti və son testin səhvləri.
 * Mənbə yalnız gündəlikdir (`diary_entries`, artıq yüklənmiş keş): əlavə sorğu yoxdur, heç bir say uydurulmur.
 */
import { bakuDate } from './progress'

interface Entry { kind: string; created_at: string; payload: Record<string, unknown> }

export interface WeekDay {
  /** Bakı vaxtı ilə tarix (YYYY-MM-DD). */
  date: string
  /** Həftənin günü: 0 = bazar ertəsi … 6 = bazar. */
  weekday: number
  /** Həmin gün bitirilmiş testlərdə cavablanan sualların sayı (boş buraxılan sayılmır). */
  answered: number
  tests: number
  today: boolean
}

const DAY_MS = 86_400_000
/** Cavablanan sual: düz + səhv. Boş buraxılan sual işlənmiş sayılmır (50 suallıq sınaqda 3 cavab = 3). */
const answeredOf = (p: Record<string, unknown>): number => (typeof p.wrong === 'number' ? count(p.correct) + count(p.wrong) : count(p.total))
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)

/** Son 7 gün (bu gün sonuncudur): hər gün üçün bitirilmiş test və sual sayı. */
export function weekOf(entries: readonly Entry[], now: Date | number = new Date()): WeekDay[] {
  const today = bakuDate(now)
  const base = Date.parse(`${today}T00:00:00Z`)
  const days: WeekDay[] = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date(base - i * DAY_MS)
    days.push({ date: d.toISOString().slice(0, 10), weekday: (d.getUTCDay() + 6) % 7, answered: 0, tests: 0, today: i === 0 })
  }
  const by = new Map(days.map((d) => [d.date, d]))
  for (const e of entries) {
    if (e.kind !== 'test') continue
    const day = by.get(bakuDate(e.created_at))
    if (!day) continue
    day.tests += 1
    day.answered += answeredOf(e.payload)
  }
  return days
}

/** Həftənin xülasəsi: neçə gün işlənib və cəmi neçə sual. */
export function weekSummary(days: readonly WeekDay[]): { activeDays: number; answered: number } {
  let activeDays = 0, answered = 0
  for (const d of days) { if (d.tests > 0) activeDays += 1; answered += d.answered }
  return { activeDays, answered }
}

/**
 * Ən son bitirilmiş test, oradakı səhv və boş cavabların ayrıca sayı ("Səhvlərim" keçidi). Gündəlik yenidən köhnəyə sıralıdır.
 * Son testdə səhv yoxdursa və ya sessiya nömrəsi yoxdursa `null`: keçid göstərilmir.
 */
export function lastMistakes(entries: readonly Entry[]): { session: string; wrong: number; blank: number } | null {
  const last = entries.find((e) => e.kind === 'test')
  if (!last) return null
  const session = last.payload.session_id
  const missed = count(last.payload.total) - count(last.payload.correct)
  const wrong = typeof last.payload.wrong === 'number' ? Math.min(count(last.payload.wrong), missed) : missed
  return typeof session === 'string' && session && missed > 0 ? { session, wrong, blank: missed - wrong } : null
}
