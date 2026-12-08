/**
 * onboarding/complete gövdəsinin yoxlanması (Dalğa 2, T4). DB (complete_onboarding) eyni qaydaları təkrar yoxlayır və
 * cavabları özü qiymətləndirir; bu qat yanlış gövdəni bazaya çatmadan rədd edir.
 */
import { ApiError } from './errors.ts'

export interface Hooks { goal: 'dq' | 'magistr' | 'both'; dailyMinutes: 10 | 20 | 40; level: 'new' | 'some' | 'strong' }
export interface DiagAnswer { question: string; chosen: number | null; ms: number }

// Hook dəyərləri. Eyni siyahı: DB `complete_onboarding` (migrasiya 20261208000001) və klient
// `apps/app/src/lib/api.ts` + `guest.ts`. Dəyişəndə üçünü də dəyiş.
const GOALS = ['dq', 'magistr', 'both']
const MINUTES = [10, 20, 40]
const LEVELS = ['new', 'some', 'strong']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Bir sual üçün ağlabatan yuxarı hədd (DB-də də 7 rəqəm). */
const MAX_MS = 9_999_999

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** null/undefined: atlanıb. Əks halda { goal, dailyMinutes, level } (artıq sahələr atılır) və ya 400 bad_hooks. */
export function parseHooks(v: unknown): Hooks | null {
  if (v === null || v === undefined) return null
  if (!isObj(v) || !GOALS.includes(v.goal as string) || !MINUTES.includes(v.dailyMinutes as number) || !LEVELS.includes(v.level as string)) {
    throw new ApiError('bad_hooks')
  }
  return { goal: v.goal as Hooks['goal'], dailyMinutes: v.dailyMinutes as Hooks['dailyMinutes'], level: v.level as Hooks['level'] }
}

/** null/undefined: atlanıb. Əks halda ən çox 10 düzgün, təkrarsız cavab və ya 400 bad_diagnostic. */
export function parseDiagnostic(v: unknown): DiagAnswer[] | null {
  if (v === null || v === undefined) return null
  if (!Array.isArray(v) || v.length > 10) throw new ApiError('bad_diagnostic')
  const seen = new Set<string>()
  return v.map((x) => {
    if (!isObj(x) || typeof x.question !== 'string' || !UUID.test(x.question)) throw new ApiError('bad_diagnostic')
    const chosen = x.chosen
    if (chosen !== null && !(Number.isInteger(chosen) && (chosen as number) >= 0 && (chosen as number) <= 5)) throw new ApiError('bad_diagnostic')
    if (!Number.isInteger(x.ms) || (x.ms as number) < 0 || (x.ms as number) > MAX_MS) throw new ApiError('bad_diagnostic')
    const question = x.question.toLowerCase()
    if (seen.has(question)) throw new ApiError('bad_diagnostic')
    seen.add(question)
    return { question, chosen: chosen as number | null, ms: x.ms as number }
  })
}
