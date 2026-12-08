/**
 * Qonaq (girişsiz) vəziyyəti: hook cavabları, mini səviyyə testinin cavabları, qarşılama bayrağı (T4).
 * Hamısı telefonda `secureStorage`-dadır; hesaba yalnız razılıqdan sonra `onboarding/complete` ilə yazılır.
 *
 * Axın: /welcome (hook, "Keç") → girişsiz test (`publicDiagnostic`, `publicDiagnosticAnswer`) → nəticə → /sign-in (OTP)
 * → /onboarding (razılıq, `account/consent`) → `finishOnboarding()` → Paket (yalnız `store_enabled`) → Əsas.
 *
 * Nə vaxt sinxronizasiya: `onboarding/complete` razılıq tələb edir, ona görə `account/consent` UĞURLU olandan
 * DƏRHAL sonra `finishOnboarding()` çağırılır (razılıqdan əvvəl çağırış `consent_required` alardı). Açılışda isə
 * profil yükləndikdən sonra `reconcileGuest(profile)`: onboarding artıq yazılıbsa (köhnə hesabla giriş) lokal məlumat
 * atılır; razılıq var, onboarding yoxdursa (əvvəlki cəhd şəbəkədə qalıb) təkrar göndərilir.
 */
import { ApiFailure, completeOnboarding, type DailyMinutes, type Goal, type GuestAnswer, type GuestHooks, type OnboardingResult, type StudyLevel } from './api'
import { secureStorage } from './storage'

export const HOOKS_KEY = 'karyeram.hooks'
export const DIAG_KEY = 'karyeram.diag'
export const WELCOME_KEY = 'karyeram.welcome.seen'

/** Saxlanmış hook cavabları: marşrut gövdəsi + yazılma vaxtı. */
export type StoredHooks = GuestHooks & { at: string }
/** Saxlanmış test cavabları (ən çoxu 10, sual təkrarlanmır). */
export interface GuestDiag { items: GuestAnswer[]; at: string }
export interface GuestState { hooks: StoredHooks | null; diag: GuestDiag | null; welcomeSeen: boolean }

const MAX_ANSWERS = 10
/** Serverin bir cavab üçün qəbul etdiyi ən böyük vaxt (complete_onboarding: 7 rəqəm). */
const MAX_MS = 9_999_999
// Hook dəyərləri: api.ts-dəki tiplərlə eyni; Edge `_shared/onboarding.ts` və DB `complete_onboarding` də eyni siyahını yoxlayır.
const GOALS: readonly Goal[] = ['dq', 'magistr', 'both']
const MINUTES: readonly DailyMinutes[] = [10, 20, 40]
const LEVELS: readonly StudyLevel[] = ['new', 'some', 'strong']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ---- Saf hissə ----

function json(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null
  try {
    const v: unknown = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch { return null }
}

const isDate = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v))

function answer(v: unknown): GuestAnswer | null {
  if (!v || typeof v !== 'object') return null
  const { question, chosen, ms } = v as Record<string, unknown>
  if (typeof question !== 'string' || !UUID.test(question)) return null
  if (chosen !== null && !(Number.isInteger(chosen) && (chosen as number) >= 0 && (chosen as number) <= 5)) return null
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return null
  return { question, chosen: chosen as number | null, ms }
}

/** `karyeram.hooks` dəyərini yoxlayır. Zədəli, yad və ya naməlum enum: null. Heç vaxt atmır. */
export function parseHooks(raw: string | null): StoredHooks | null {
  const o = json(raw)
  if (!o) return null
  const { goal, dailyMinutes, level, at } = o
  if (!GOALS.includes(goal as Goal) || !MINUTES.includes(dailyMinutes as DailyMinutes) || !LEVELS.includes(level as StudyLevel) || !isDate(at)) return null
  return { goal: goal as Goal, dailyMinutes: dailyMinutes as DailyMinutes, level: level as StudyLevel, at }
}

/** `karyeram.diag` dəyərini yoxlayır: hər element düzgün, 10-dan çox deyil, sual təkrarlanmır. Əks halda null. */
export function parseDiag(raw: string | null): GuestDiag | null {
  const o = json(raw)
  if (!o || !Array.isArray(o.items) || !isDate(o.at) || o.items.length > MAX_ANSWERS) return null
  const items: GuestAnswer[] = []
  const seen = new Set<string>()
  for (const x of o.items) {
    const a = answer(x)
    if (!a || seen.has(a.question)) return null
    seen.add(a.question)
    items.push(a)
  }
  return { items, at: o.at }
}

/** Cavabı əlavə edir (eyni sualın cavabını əvəz edir). 10 dolubsa yeni sual, düzgün olmayan cavab nəzərə alınmır. */
export function withAnswer(diag: GuestDiag | null, a: GuestAnswer, now: Date): GuestDiag {
  const items = [...(diag?.items ?? [])]
  const ok = answer(a)
  if (ok) {
    const i = items.findIndex((x) => x.question === ok.question)
    if (i >= 0) items[i] = ok
    else if (items.length < MAX_ANSWERS) items.push(ok)
  }
  return { items, at: now.toISOString() }
}

/** Saxlanmış dəyərləri `completeOnboarding` gövdəsinə çevirir. Atlanıb (və ya boşdursa): null. */
export function toOnboardingInput(hooks: StoredHooks | GuestHooks | null, diag: GuestDiag | null): { hooks: GuestHooks | null; diagnostic: GuestAnswer[] | null } {
  return {
    hooks: hooks ? { goal: hooks.goal, dailyMinutes: hooks.dailyMinutes, level: hooks.level } : null,
    diagnostic: diag && diag.items.length > 0
      ? diag.items.map((x) => ({ question: x.question, chosen: x.chosen, ms: Math.min(Math.round(x.ms), MAX_MS) }))
      : null,
  }
}

type ProfileFlags = { onboarded_at: string | null; onboarding_done_at: string | null; legacy_schema: boolean }

/**
 * Açılışda nə etmək lazımdır: 'clear' — hesabda onboarding artıq var, lokal qonaq məlumatı atılır;
 * 'sync' — razılıq var, onboarding yoxdur, göndər; 'wait' — profil yoxdur, razılıq yoxdur və ya baza köhnədir.
 */
export function guestAction(profile: ProfileFlags | null | undefined): 'clear' | 'sync' | 'wait' {
  if (!profile || profile.legacy_schema) return 'wait'
  if (profile.onboarding_done_at) return 'clear'
  return profile.onboarded_at ? 'sync' : 'wait'
}

// ---- Yaddaş (UI üçün) ----

async function get(k: string): Promise<string | null> {
  try { return await secureStorage.getItem(k) } catch { return null }
}
async function set(k: string, v: string): Promise<void> {
  try { await secureStorage.setItem(k, v) } catch { /* yaddaş bloklanıb: qonaq məlumatı itə bilər, axın dayanmır */ }
}
async function del(k: string): Promise<void> {
  try { await secureStorage.removeItem(k) } catch { /* yaddaş bloklanıb */ }
}

export async function readGuest(): Promise<GuestState> {
  const [h, d, w] = await Promise.all([get(HOOKS_KEY), get(DIAG_KEY), get(WELCOME_KEY)])
  return { hooks: parseHooks(h), diag: parseDiag(d), welcomeSeen: w === '1' }
}

/** Hook cavablarını yazır (yazılma vaxtı ilə). */
export async function saveHooks(h: GuestHooks): Promise<void> {
  await set(HOOKS_KEY, JSON.stringify({ goal: h.goal, dailyMinutes: h.dailyMinutes, level: h.level, at: new Date().toISOString() }))
}

/** Test cavabını əlavə edir; eyni sual yenidən cavablansa əvvəlkini əvəz edir. */
export async function saveDiagAnswer(a: GuestAnswer): Promise<void> {
  await set(DIAG_KEY, JSON.stringify(withAnswer(parseDiag(await get(DIAG_KEY)), a, new Date())))
}

export async function markWelcomeSeen(): Promise<void> { await set(WELCOME_KEY, '1') }
export async function isWelcomeSeen(): Promise<boolean> { return (await get(WELCOME_KEY)) === '1' }

/** Yalnız mini testin saxlanmış cavablarını (`karyeram.diag`) silir: testi yenidən başlamaq üçün. Hook cavabları və qarşılama bayrağı qalır. Heç vaxt atmır. */
export async function resetDiag(): Promise<void> {
  await del(DIAG_KEY)
}

/** Hook və test cavablarını silir. Qarşılama bayrağı qalır (qarşılama bir dəfə göstərilir). */
export async function clearGuest(): Promise<void> {
  await Promise.all([del(HOOKS_KEY), del(DIAG_KEY)])
}

let inflight: Promise<OnboardingResult | null> | null = null

/**
 * Lokal qonaq məlumatını `onboarding/complete` ilə hesaba yazır (atlanıbsa null-larla; `onboarding_done_at` yenə yazılır).
 * Uğurda hooks/diag silinir və nəticə qaytarılır; xətada açarlar qalır (növbəti açılışda `reconcileGuest` təkrarlayır)
 * və null qaytarılır. Heç vaxt atmır və özü dövrə girmir: şəbəkə təkrarı yalnız `call()`-ın öz cəhdləridir.
 * `bad_diagnostic` (məs. sual hovuzdan çıxarılıb): test cavabları atılır, bir dəfə `diagnostic: null` ilə təkrar.
 * Paralel çağırışlar bir sorğuya birləşir. Uğurdan sonra UI `refreshProfile()` çağırmalıdır.
 */
export function syncGuest(): Promise<OnboardingResult | null> {
  if (!inflight) inflight = run().finally(() => { inflight = null })
  return inflight
}

async function run(): Promise<OnboardingResult | null> {
  try {
    const g = await readGuest()
    const input = toOnboardingInput(g.hooks, g.diag)
    let out: OnboardingResult
    try {
      out = await completeOnboarding(input)
    } catch (e) {
      if (!(e instanceof ApiFailure && e.code === 'bad_diagnostic' && input.diagnostic)) throw e
      out = await completeOnboarding({ hooks: input.hooks, diagnostic: null })
    }
    await clearGuest()
    return out
  } catch {
    return null
  }
}

/** Onboarding ekranı: `account/consent` uğurlu olandan dərhal sonra bunu çağırır (= `syncGuest`). */
export const finishOnboarding = syncGuest

/** Açılışda (profil yüklənəndən sonra) bir dəfə: `guestAction` qərarını icra edir. Heç vaxt atmır. */
export async function reconcileGuest(profile: ProfileFlags | null | undefined): Promise<OnboardingResult | null> {
  const act = guestAction(profile)
  if (act === 'clear') { await clearGuest(); return null }
  if (act === 'sync') return syncGuest()
  return null
}
