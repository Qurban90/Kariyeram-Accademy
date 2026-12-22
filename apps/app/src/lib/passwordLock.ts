/**
 * Parolla girişdə artan gözləmə (ADR 0018): 5 uğursuz cəhddən sonra 30 s, sonra hər uğursuzluqda iki dəfə çox (60, 120…, ən çox
 * 15 dəqiqə). Bu UX qatıdır (təsadüfi təkrarı dayandırır, kodla girişi təklif edir): əsl hədd serverdədir (GoTrue, IP üzrə).
 * Cihazda yalnız say və vaxt saxlanır: e-poçt, nömrə və parol yazılmır.
 */
import { secureStorage } from './storage'

export const LOCK_KEY = 'karyeram.pw.lock'
export const FREE_ATTEMPTS = 5
const BASE_S = 30
const MAX_S = 15 * 60
/** Son uğursuzluqdan bu qədər sonra say sıfırlanır. */
const FORGET_MS = 60 * 60_000

export interface LockState { fails: number; until: number; at: number }
export const NO_LOCK: LockState = { fails: 0, until: 0, at: 0 }

/** `fails` uğursuz cəhddən sonra gözləmə (saniyə). */
export function lockSeconds(fails: number): number {
  return fails < FREE_ATTEMPTS ? 0 : Math.min(MAX_S, BASE_S * 2 ** Math.min(fails - FREE_ATTEMPTS, 10))
}

export function afterFailure(s: LockState, now: number): LockState {
  const fails = (now - s.at > FORGET_MS || now < s.at ? 0 : s.fails) + 1
  return { fails, at: now, until: now + lockSeconds(fails) * 1000 }
}

/** Qalan saniyə. Telefonun saatı geri çəkilibsə gözləmə bitmiş sayılır (yoxsa saat fərqi qədər donardı); əsl hədd serverdədir. */
export function secondsLeft(s: LockState, now: number): number {
  if (now < s.at) return 0
  return Math.max(0, Math.min(lockSeconds(s.fails), Math.ceil((s.until - now) / 1000)))
}

export function parseLock(raw: string | null): LockState {
  try {
    const o = JSON.parse(raw ?? '') as LockState
    const ok = Number.isInteger(o.fails) && o.fails >= 0 && Number.isFinite(o.until) && Number.isFinite(o.at)
    return ok ? { fails: o.fails, until: o.until, at: o.at } : NO_LOCK
  } catch { return NO_LOCK }
}

export async function readLock(): Promise<LockState> {
  try { return parseLock(await secureStorage.getItem(LOCK_KEY)) } catch { return NO_LOCK }
}
export async function saveLock(s: LockState): Promise<void> {
  try {
    if (s.fails === 0) await secureStorage.removeItem(LOCK_KEY)
    else await secureStorage.setItem(LOCK_KEY, JSON.stringify(s))
  } catch { /* yaddaş bloklanıb: gözləmə yalnız bu ekranda işləyir */ }
}
