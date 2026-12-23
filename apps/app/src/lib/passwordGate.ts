/**
 * "Parol qoy" ekranının nə vaxt açılması (ADR 0018). Qərar `gateMode`-dadır (saf), vəziyyət yaddaşda və cihazdadır.
 *   - `required`: yeni hesab (qeydiyyat indi bitib, və ya hesab `PASSWORD_REQUIRED_SINCE`-dən sonra yaranıb və parolu yoxdur).
 *   - `optional`: parolu olmayan köhnə hesab; "Sonra" 7 gün susdurur.
 *   - `reset`: girişdə "Parolu unutmusan?" seçilib, kod təsdiqlənib.
 * Parolun var/yox olması serverdəndir (`account/security`). Yoxlama arxa planda gedir, açılışı gözlətmir; bir işə salmada ən çox
 * bir dəfə. Cavab gəlməsə heç nə açılmır, növbəti açılışda soruşulur. "Var" cavabı cihazda hesab ID-si ilə saxlanır və çıxışda silinir.
 * Cihazdakı vəziyyət yalnız UX-dir: burada heç bir icazə qərarı yoxdur.
 */
import { useSyncExternalStore } from 'react'
import { secureStorage } from './storage'

export const GATE_KEY = 'karyeram.pw.state'
/** Bu vaxtdan sonra yaranan hesabda parol məcburidir (hesabın yaranma vaxtını GoTrue verir). */
export const PASSWORD_REQUIRED_SINCE = Date.parse('2026-12-22T00:00:00Z')
export const SNOOZE_MS = 7 * 24 * 60 * 60_000

export type GateMode = 'required' | 'optional' | 'reset'
export interface GateState {
  uid: string | null
  /** Cihazdakı vəziyyət oxunub. */
  loaded: boolean
  /** Parol var (server təsdiqləyib və ya indi qoyulub). */
  has: boolean
  /** Qeydiyyat bu cihazda bitib, parol addımı qalıb. */
  pending: boolean
  snoozeUntil: number
  server: 'unknown' | 'checking' | 'none' | 'failed'
  /** Bu işə salmada bir də soruşma. */
  skipped: boolean
  reset: boolean
}
export const GATE_START: GateState = { uid: null, loaded: false, has: false, pending: false, snoozeUntil: 0, server: 'unknown', skipped: false, reset: false }

// ---- Saf hissə ----

/** "Sonra" hələ qüvvədədir. Saat irəli-geri çəkilibsə 7 gündən uzun susma qəbul olunmur. */
const snoozed = (s: GateState, now: number) => s.snoozeUntil > now && s.snoozeUntil - now <= SNOOZE_MS

const isNewAccount = (createdAt: string | null | undefined) => Date.parse(createdAt ?? '') >= PASSWORD_REQUIRED_SINCE

export function gateMode(s: GateState, createdAt: string | null | undefined, now: number): GateMode | null {
  if (!s.uid || !s.loaded || s.skipped) return null
  if (!s.has && s.pending) return 'required'
  if (s.reset) return 'reset'
  if (s.has || s.server !== 'none') return null
  if (isNewAccount(createdAt)) return 'required'
  return snoozed(s, now) ? null : 'optional'
}

/** Serverdən soruşmaq lazımdırmı (açılışda, arxa planda). */
export function needsCheck(s: GateState, now: number): boolean {
  return !!s.uid && s.loaded && !s.has && !s.pending && !s.skipped && !s.reset && s.server === 'unknown' && !snoozed(s, now)
}

/** Cihazdakı dəyər; başqa hesabınkıdırsa və ya zədəlidirsə boş. */
export function parseGate(raw: string | null, uid: string): Pick<GateState, 'has' | 'pending' | 'snoozeUntil'> {
  const none = { has: false, pending: false, snoozeUntil: 0 }
  try {
    const o = JSON.parse(raw ?? '') as Record<string, unknown> | null
    if (!o || o.uid !== uid) return none
    return { has: o.has === true, pending: o.pending === true, snoozeUntil: typeof o.snoozeUntil === 'number' && Number.isFinite(o.snoozeUntil) ? o.snoozeUntil : 0 }
  } catch { return none }
}

// ---- Vəziyyət ----

let state = GATE_START
const subs = new Set<() => void>()
function put(next: GateState): void { state = next; subs.forEach((f) => f()) }

export const gateState = (): GateState => state
export function usePasswordGate(): GateState {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, gateState, gateState)
}

async function persist(): Promise<void> {
  const { uid, has, pending, snoozeUntil } = state
  try { await secureStorage.setItem(GATE_KEY, JSON.stringify({ uid, has, pending, snoozeUntil })) } catch { /* yaddaş bloklanıb: növbəti açılışda yenidən soruşulur */ }
}

/** Sessiya olanda çağırılır: bu hesabın cihazdakı vəziyyətini oxuyur. */
export async function attachPasswordGate(uid: string): Promise<void> {
  if (state.uid === uid) return
  put({ ...GATE_START, uid, reset: state.reset })
  let raw: string | null = null
  try { raw = await secureStorage.getItem(GATE_KEY) } catch { /* oxunmadı: boş sayılır */ }
  // Oxunana qədər başqa hesab gəlib və ya bu hesab üçün yeni dəyər yazılıb.
  if (state.uid !== uid || state.loaded) return
  put({ ...state, ...parseGate(raw, uid), loaded: true })
}

function mark(uid: string, patch: Partial<GateState>): Promise<void> {
  const base = state.uid === uid ? state : { ...GATE_START, uid }
  put({ ...base, loaded: true, ...patch })
  return persist()
}

/** Qeydiyyat bitir: növbəti addım parol. Razılıq göndərilməzdən ƏVVƏL yazılır ki, tətbiq arada bağlansa da addım qalsın. */
export const markPasswordPending = (uid: string) => mark(uid, { pending: true, skipped: false })
/** Parol var: serverdən gəlib, indi qoyulub və ya onunla giriş edilib. */
export const markPasswordSet = (uid: string) => mark(uid, { has: true, pending: false, snoozeUntil: 0, reset: false })
export const snoozePassword = (uid: string, now = Date.now()) => mark(uid, { snoozeUntil: now + SNOOZE_MS, skipped: true, reset: false })
/** Yalnız bu işə salma üçün keç (server cavab vermir): cihaza yazılmır. */
export function skipPasswordForNow(): void { put({ ...state, skipped: true, reset: false }) }

/**
 * "Parolu unutmusan?" axınından imtina. Köhnə hesab bu işə salmada bir də soruşulmur. Yeni hesabda isə adi yoxlama davam edir:
 * parolu yoxdursa məcburi addım açılır (yoxsa "çıx → unutdum → indi yox" ilə addımdan yan keçmək olurdu).
 */
export function declinePasswordReset(createdAt: string | null | undefined): void {
  put({ ...state, reset: false, skipped: !isNewAccount(createdAt) })
}

/** "Parolu unutmusan?": kodun təsdiqindən ƏVVƏL qoyulur (sessiya hadisəsi təsdiqin cavabından tez gəlir). */
export function setPasswordReset(on: boolean): void { put({ ...state, reset: on }) }

/** Çıxış: yaddaş və cihazdakı qeyd silinir. */
export async function clearPasswordGate(): Promise<void> {
  put(GATE_START)
  try { await secureStorage.removeItem(GATE_KEY) } catch { /* yaddaş bloklanıb */ }
}

/** Serverdən soruşur. Heç vaxt atmır; cavab gələnə qədər hesab dəyişibsə nəticə atılır. */
export async function checkPasswordOnServer(security: () => Promise<{ has_password: boolean }>): Promise<void> {
  const uid = state.uid
  if (!uid || state.server === 'checking') return
  put({ ...state, server: 'checking' })
  try {
    const r = await security()
    if (state.uid !== uid) return
    // `reset` saxlanır: sorğu gedərkən "yeni parol" istənə bilər (parolu unutdum, mövcud ünvanla qeydiyyat).
    if (r.has_password === true) { put({ ...state, server: 'unknown' }); await mark(uid, { has: true, pending: false, snoozeUntil: 0 }) }
    else put({ ...state, server: r.has_password === false ? 'none' : 'failed' })
  } catch {
    if (state.uid === uid) put({ ...state, server: 'failed' })
  }
}
